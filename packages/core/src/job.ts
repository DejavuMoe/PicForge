/**
 * The job contract: one operation applied to its input files, yielding output
 * files. The interface and the headless API are both clients of `runJob`.
 *
 * A job has exactly one terminal outcome: it resolves with a `JobResult`, rejects
 * with a `JobError` (a stable code and a class), or rejects with an `AbortError`
 * when its signal is aborted. Cancellation is never reported as a failure.
 *
 * Jobs share the page-wide memory budget, Worker pool and FFmpeg lane with every
 * other client, so concurrent jobs queue rather than overcommit. New operations
 * join the `Operation` union.
 */

import type { CompressSettings, OutputFormat } from '@pic-forge/codecs';
import { CompressError, TARGET_UNREACHABLE, compressImage, compressToSize } from './compress';
import { embedExif, exifOverhead, filterExif, readExif } from './metadata';
import { readLivePhotoIdentifier } from './motion/appleIdentifier';
import { composeMotionPhoto } from './motion/compose';
import { defaultMotionSettings, type MediaItem, type MotionSettings } from './motion/media';
import { processMedia } from './motion/processor';
import { defaultCompressSettings, mergeSettings } from './settings';

export type Operation =
  /** One image → JPEG, WebP, AVIF or PNG, optionally resized. Animated GIF/APNG need WebP. */
  | {
      type: 'compress';
      settings?: Partial<CompressSettings>;
      /**
       * Largest acceptable output in bytes. The highest quality that fits is used,
       * never above `settings.quality` nor below `minQuality` (default 10).
       */
      targetBytes?: number;
      minQuality?: number;
      /**
       * Exif carried into the output: nothing (default), everything that still
       * describes the picture, or the same without its location. An animated
       * output cannot carry it; `diagnostics.metadata` says what happened.
       */
      keepMetadata?: 'none' | 'withoutLocation' | 'all';
    }
  /** Android Motion Photo → the original JPEG and MP4 bytes, without re-encoding. */
  | { type: 'motion.extract' }
  /**
   * A JPEG and an MP4 → one Google Motion Photo, without re-encoding either.
   * `presentationTimestampUs` is the video time of the still; -1 (default) is unset.
   */
  | { type: 'motion.compose'; presentationTimestampUs?: number }
  /** iOS Live Photo (HEIC/JPEG still and/or MOV/MP4 video) → sRGB JPEG and H.264 MP4. */
  | { type: 'live.convert'; settings?: Partial<MotionSettings> }
  /**
   * iOS Live Photo (one still and one video) → one Google Motion Photo: the
   * conversion of `live.convert`, then the join of `motion.compose`.
   */
  | {
      type: 'live.motion';
      settings?: Partial<MotionSettings>;
      presentationTimestampUs?: number;
    };

export interface Job {
  operation: Operation;
  /**
   * `compress`: one image. `motion.extract`: one JPEG.
   * `motion.compose`: one JPEG and one MP4.
   * `live.convert`: at most one still and one video.
   * `live.motion`: exactly one still and one video.
   */
  inputs: readonly File[];
}

export interface JobOutput {
  role: 'image' | 'still' | 'video' | 'motion';
  /** Suggested file name, derived from the matching input. */
  name: string;
  blob: Blob;
  /** Pixel dimensions, where the operation knows them. */
  width?: number;
  height?: number;
}

export interface JobResult {
  outputs: JobOutput[];
  /** How the result was produced (engine, decoder, pairing); not part of the output contract. */
  diagnostics: Record<string, string>;
}

/** `input` and `settings` need a different request; `runtime` and `timeout` may succeed on retry. */
export type JobErrorClass = 'input' | 'settings' | 'runtime' | 'timeout';

const ERROR_CLASSES: Record<string, JobErrorClass> = {
  unsupported: 'input',
  ambiguous: 'input',
  mismatch: 'input',
  invalidMotion: 'input',
  invalidHeic: 'input',
  tooManyPixels: 'input',
  tooLarge: 'input',
  colorProfile: 'input',
  alreadyMotion: 'input',
  multiPicture: 'input',
  imageLimit: 'input',
  invalidSettings: 'settings',
  resizeTarget: 'settings',
  targetUnreachable: 'settings',
  timeout: 'timeout',
  engineFailed: 'runtime',
  videoFailed: 'runtime',
};

export class JobError extends Error {
  readonly class: JobErrorClass;

  constructor(
    /** Stable identifier; clients translate it or branch on it. */
    readonly code: string,
    /** The engine error this was classified from, for logs. */
    readonly cause?: unknown,
    errorClass?: JobErrorClass,
  ) {
    super(code);
    this.name = 'JobError';
    this.class = errorClass ?? ERROR_CLASSES[code] ?? 'runtime';
  }
}

export interface RunOptions {
  signal?: AbortSignal;
  /** Monotonic share of the job finished, from 0 to 1. */
  onProgress?: (ratio: number) => void;
}

const STILL = /\.(heic|heif|jpe?g)$/i;
const JPEG = /\.jpe?g$/i;
const VIDEO = /\.(mov|mp4)$/i;
const EXTENSION: Record<OutputFormat, string> = {
  mozjpeg: 'jpg',
  webp: 'webp',
  oxipng: 'png',
  avif: 'avif',
};

const baseName = (file: File) => file.name.replace(/\.[^.]+$/, '');

/** Engine failures become a known code; anything unrecognised is an engine fault. */
function toJobError(error: unknown): JobError {
  if (error instanceof JobError) return error;
  if (error instanceof CompressError) {
    const code = error.message.startsWith('Animation: ')
      ? `animation.${error.message.slice('Animation: '.length)}`
      : error.message.startsWith('HEIC: ')
        ? error.message.slice('HEIC: '.length)
        : error.message === TARGET_UNREACHABLE
          ? 'targetUnreachable'
          : error.rejected
            ? error.errorClass === 'settings'
              ? 'resizeTarget'
              : 'imageLimit'
            : error.errorClass === 'timeout'
              ? 'timeout'
              : 'engineFailed';
    return new JobError(code, error, error.errorClass);
  }
  const message = error instanceof Error ? error.message : '';
  return new JobError(message in ERROR_CLASSES ? message : 'engineFailed', error);
}

let compressions = 0;

async function compress(
  inputs: readonly File[],
  operation: Extract<Operation, { type: 'compress' }>,
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<JobResult> {
  if (inputs.length !== 1) throw new JobError(inputs.length ? 'ambiguous' : 'unsupported');
  const { targetBytes, minQuality, keepMetadata = 'none' } = operation;
  const settings = mergeSettings(defaultCompressSettings, operation.settings ?? {});
  const positive = (value: unknown) => typeof value === 'number' && value > 0 && isFinite(value);
  if (
    !(settings.outputFormat in EXTENSION) ||
    !Number.isFinite(settings.quality) ||
    (targetBytes !== undefined && !positive(targetBytes)) ||
    (minQuality !== undefined && !(typeof minQuality === 'number' && minQuality >= 0)) ||
    !['none', 'withoutLocation', 'all'].includes(keepMetadata)
  )
    throw new JobError('invalidSettings');
  // Read before encoding, so a size limit leaves room for what will be added.
  const source = keepMetadata === 'none' ? undefined : await readExif(inputs[0]);
  const exif = source && filterExif(source, { location: keepMetadata === 'all' });
  signal.throwIfAborted();
  const request = {
    id: `job-${(compressions += 1)}`,
    file: inputs[0],
    settings,
    signal,
    onProgress: progress,
  };
  const sized =
    targetBytes === undefined
      ? undefined
      : await compressToSize(request, {
          targetBytes: Math.max(1, targetBytes - (exif ? exifOverhead(exif) : 0)),
          minQuality,
        });
  const image = sized ?? (await compressImage(request));
  let blob = image.blob;
  let metadata: string | undefined;
  if (keepMetadata !== 'none') {
    const merged = exif
      ? embedExif(new Uint8Array(await blob.arrayBuffer()), settings.outputFormat, exif)
      : undefined;
    if (merged) blob = new Blob([merged as BlobPart], { type: blob.type });
    metadata = merged ? 'kept' : exif ? 'unsupported' : 'absent';
  }
  return {
    outputs: [
      {
        role: 'image',
        name: `${baseName(inputs[0])}.${EXTENSION[settings.outputFormat]}`,
        blob,
        width: image.width,
        height: image.height,
      },
    ],
    diagnostics: {
      engine: image.engine,
      sourceSize: `${image.originalWidth}x${image.originalHeight}`,
      ...(sized ? { quality: String(sized.quality), attempts: String(sized.attempts) } : {}),
      ...(metadata ? { metadata } : {}),
    },
  };
}

const MAX_COMPOSE_BYTES = 100 * 1024 * 1024;

async function compose(
  inputs: readonly File[],
  operation: Extract<Operation, { type: 'motion.compose' }>,
): Promise<JobResult> {
  const stills = inputs.filter((file) => JPEG.test(file.name) || file.type === 'image/jpeg');
  const videos = inputs.filter((file) => /\.mp4$/i.test(file.name) || file.type === 'video/mp4');
  if (inputs.length === 0 || stills.length + videos.length !== inputs.length)
    throw new JobError('unsupported');
  if (stills.length !== 1 || videos.length !== 1)
    throw new JobError(inputs.length > 2 ? 'ambiguous' : 'unsupported');
  if (inputs.some((file) => file.size > MAX_COMPOSE_BYTES)) throw new JobError('tooLarge');
  const blob = await composeMotionPhoto(stills[0], videos[0], {
    presentationTimestampUs: operation.presentationTimestampUs,
  });
  return {
    outputs: [{ role: 'motion', name: `${baseName(stills[0])}.MP.jpg`, blob }],
    diagnostics: { videoBytes: String(videos[0].size) },
  };
}

async function livePhotoItem(inputs: readonly File[]): Promise<{
  item: MediaItem;
  pairing?: 'verified' | 'unverified';
}> {
  const stills = inputs.filter((file) => STILL.test(file.name));
  const videos = inputs.filter((file) => VIDEO.test(file.name));
  if (inputs.length === 0 || stills.length + videos.length !== inputs.length)
    throw new JobError('unsupported');
  if (stills.length > 1 || videos.length > 1) throw new JobError('ambiguous');
  const [image, video] = [stills[0], videos[0]];
  const item: MediaItem = { id: '0', name: baseName(image ?? video), image, video };
  if (!image || !video) return { item };
  // A pair is verified only when both halves carry Apple's content identifier.
  const [still, movie] = await Promise.all([
    readLivePhotoIdentifier(image),
    readLivePhotoIdentifier(video),
  ]);
  if (still && movie && still !== movie) throw new JobError('mismatch');
  return { item, pairing: still && movie ? 'verified' : 'unverified' };
}

async function media(
  operation: Extract<Operation, { type: 'motion.extract' | 'live.convert' }>,
  inputs: readonly File[],
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<JobResult> {
  const diagnostics: Record<string, string> = {};
  let item: MediaItem;
  if (operation.type === 'motion.extract') {
    if (inputs.length !== 1) throw new JobError(inputs.length ? 'ambiguous' : 'unsupported');
    if (!JPEG.test(inputs[0].name)) throw new JobError('unsupported');
    item = { id: '0', name: baseName(inputs[0]), image: inputs[0] };
  } else {
    const live = await livePhotoItem(inputs);
    signal.throwIfAborted();
    item = live.item;
    if (live.pairing) diagnostics.pairing = live.pairing;
  }
  const output = await processMedia(
    item,
    operation.type === 'motion.extract',
    { ...defaultMotionSettings, ...(operation.type === 'live.convert' ? operation.settings : {}) },
    signal,
    progress,
  );
  const outputs: JobOutput[] = [];
  if (output.image)
    outputs.push({
      role: 'still',
      name: `${baseName(item.image ?? item.video!)}.jpg`,
      blob: output.image,
    });
  if (output.video)
    outputs.push({
      role: 'video',
      name: `${baseName(item.video ?? item.image!)}.mp4`,
      blob: output.video,
    });
  if (output.videoEngine) diagnostics.videoEngine = output.videoEngine;
  if (output.imageDecoder) diagnostics.imageDecoder = output.imageDecoder;
  return { outputs, diagnostics };
}

async function liveMotion(
  inputs: readonly File[],
  operation: Extract<Operation, { type: 'live.motion' }>,
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<JobResult> {
  // Both halves are required: refuse before any conversion starts.
  if (
    inputs.filter((file) => STILL.test(file.name)).length !== 1 ||
    inputs.filter((file) => VIDEO.test(file.name)).length !== 1 ||
    inputs.length !== 2
  )
    throw new JobError('unsupported');
  const converted = await media(
    { type: 'live.convert', settings: operation.settings },
    inputs,
    signal,
    (percent) => progress(percent * 0.96),
  );
  signal.throwIfAborted();
  const still = converted.outputs.find((output) => output.role === 'still');
  const video = converted.outputs.find((output) => output.role === 'video');
  if (!still || !video) throw new JobError('engineFailed');
  const blob = await composeMotionPhoto(still.blob, video.blob, {
    presentationTimestampUs: operation.presentationTimestampUs,
  });
  return {
    outputs: [{ role: 'motion', name: still.name.replace(/\.jpg$/, '.MP.jpg'), blob }],
    diagnostics: { ...converted.diagnostics, videoBytes: String(video.blob.size) },
  };
}

export async function runJob(job: Job, options: RunOptions = {}): Promise<JobResult> {
  const { operation, inputs } = job;
  const signal = options.signal ?? new AbortController().signal;
  const progress = (percent: number) =>
    options.onProgress?.(Math.min(1, Math.max(0, percent / 100)));
  try {
    signal.throwIfAborted();
    if (!Array.isArray(inputs) || inputs.some((input) => !(input instanceof File)))
      throw new JobError('unsupported');
    let result: JobResult;
    switch (operation?.type) {
      case 'compress':
        result = await compress(inputs, operation, signal, progress);
        break;
      case 'motion.compose':
        result = await compose(inputs, operation);
        break;
      case 'motion.extract':
      case 'live.convert':
        result = await media(operation, inputs, signal, progress);
        break;
      case 'live.motion':
        result = await liveMotion(inputs, operation, signal, progress);
        break;
      default:
        throw new JobError('invalidSettings');
    }
    signal.throwIfAborted();
    options.onProgress?.(1);
    return result;
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === 'AbortError'))
      throw options.signal?.reason ?? new DOMException('Cancelled', 'AbortError');
    throw toJobError(error);
  }
}
