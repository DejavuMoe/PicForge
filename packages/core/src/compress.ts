/**
 * One image through the compression pipeline: read and check its dimensions,
 * check the resize target, reserve the estimated peak memory, then encode.
 *
 * The caller owns queueing, retries and staleness: abort `signal` to abandon a
 * task at any step. Nothing here retries or falls back; the engine does its own
 * decode fallback from the original File.
 */

import type { CompressSettings, OutputFormat } from '@pic-forge/codecs';
import {
  inspectAnimation,
  resolveResizeGeometry,
  type ImageEngine,
  type ImageEngineKind,
} from '@pic-forge/worker';
import {
  classifyImageError,
  getImageSafetyLimits,
  readImageDimensions,
  validateImageDimensions,
  validateImageTarget,
  type ImageDimensions,
  type ImageErrorClass,
} from './processingGuards';
import { isHeic } from './motion/heicDecode';
import { imageProcessor } from './processingPool';
import {
  estimateAnimationCost,
  estimateCompressionCost,
  estimateHeicCost,
  getProcessingBudget,
  type ResourceBudget,
} from './resourceBudget';

export const OUTPUT_MIME: Record<OutputFormat, string> = {
  mozjpeg: 'image/jpeg',
  webp: 'image/webp',
  oxipng: 'image/png',
  avif: 'image/avif',
};

/** Estimated peak bytes of one task, from normalized source dimensions and its settings. */
export async function estimateTaskCost(
  file: File,
  dimensions: ImageDimensions,
  settings: CompressSettings,
): Promise<number> {
  const geometry = settings.resize?.enabled
    ? resolveResizeGeometry(dimensions.width, dimensions.height, settings.resize)
    : { targetWidth: dimensions.width, targetHeight: dimensions.height };
  const target = { width: geometry.targetWidth, height: geometry.targetHeight };
  const animation = await inspectAnimation(file).catch(() => null);
  if (animation) return estimateAnimationCost(file.size, target);
  const compression = estimateCompressionCost(dimensions, target, settings.outputFormat);
  // The HEIC decode Worker exits before the encode starts, so the larger stage counts.
  return (await isHeic(file).catch(() => false))
    ? Math.max(estimateHeicCost(file.size, dimensions.width * dimensions.height), compression)
    : compression;
}

export interface CompressDeps {
  processImage: ImageEngine['process'];
  readImageDimensions: typeof readImageDimensions;
  validateImageDimensions: typeof validateImageDimensions;
  validateImageTarget: typeof validateImageTarget;
  getImageSafetyLimits: typeof getImageSafetyLimits;
  estimateTaskCost: typeof estimateTaskCost;
  getBudget: () => ResourceBudget;
}

export const defaultCompressDeps: CompressDeps = {
  processImage: imageProcessor.process,
  readImageDimensions,
  validateImageDimensions,
  validateImageTarget,
  getImageSafetyLimits,
  estimateTaskCost,
  getBudget: getProcessingBudget,
};

export interface CompressedImage {
  blob: Blob;
  size: number;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  engine: ImageEngineKind;
}

export class CompressError extends Error {
  constructor(
    message: string,
    readonly errorClass: ImageErrorClass,
    /** A safety or resize-target check refused the task; repeating it cannot help. */
    readonly rejected = false,
  ) {
    super(message);
    this.name = 'CompressError';
  }
}

export interface CompressRequest {
  /** Identifies the task to the engine, for per-task cancellation. */
  id: string;
  file: File;
  settings: CompressSettings;
  signal?: AbortSignal;
  /** Encoder progress, 0–100. */
  onProgress?: (progress: number) => void;
}

/**
 * Resolves with the encoded image, rejects with a `CompressError`, or rejects
 * with an `AbortError` when the signal is aborted.
 */
export async function compressImage(
  request: CompressRequest,
  deps: CompressDeps = defaultCompressDeps,
): Promise<CompressedImage> {
  const { id, file, settings, signal, onProgress } = request;
  let phase: 'preflight' | 'process' = 'preflight';
  let release: (() => void) | undefined;
  try {
    signal?.throwIfAborted();
    const dimensions = await deps.readImageDimensions(file);
    signal?.throwIfAborted();

    const limits = deps.getImageSafetyLimits();
    const dimensionError = deps.validateImageDimensions(dimensions, limits);
    if (dimensionError) throw new CompressError(dimensionError, 'input', true);
    const targetError = deps.validateImageTarget(dimensions, settings.resize, limits);
    if (targetError) throw new CompressError(targetError, classifyImageError(targetError), true);

    const cost = await deps.estimateTaskCost(file, dimensions, settings);
    phase = 'process';
    signal?.throwIfAborted();
    release = await deps.getBudget().acquire(cost, signal);
    signal?.throwIfAborted();
    const result = await deps.processImage({ id, source: file, settings, onProgress }, signal);
    signal?.throwIfAborted();
    return {
      blob: new Blob([result.buffer], {
        type: OUTPUT_MIME[settings.outputFormat] ?? 'application/octet-stream',
      }),
      size: result.outputSize,
      width: result.width,
      height: result.height,
      originalWidth: result.originalWidth,
      originalHeight: result.originalHeight,
      engine: result.engine,
    };
  } catch (error) {
    if (error instanceof CompressError) throw error;
    if (signal?.aborted) throw signal.reason ?? new DOMException('Cancelled', 'AbortError');
    if (error instanceof Error && error.name === 'AbortError') throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new CompressError(message, classifyImageError(message, phase));
  } finally {
    release?.();
  }
}

export interface SizeTarget {
  /** Largest acceptable output, in bytes. */
  targetBytes: number;
  /** Lowest quality the search may use; below it the target counts as unreachable. */
  minQuality?: number;
}

export interface SizedImage extends CompressedImage {
  /** The quality that produced this output. */
  quality: number;
  /** Encodes spent finding it. */
  attempts: number;
}

export const DEFAULT_MIN_QUALITY = 10;
/** The message of the error raised when no allowed quality meets the target. */
export const TARGET_UNREACHABLE = 'Target size: unreachable';

/** Whether quality has no effect on the output size for these settings. */
function isLossless(settings: CompressSettings): boolean {
  return (
    settings.outputFormat === 'oxipng' ||
    (settings.outputFormat === 'webp' &&
      !!(settings.advanced as { lossless?: number } | undefined)?.lossless)
  );
}

/**
 * The highest quality, no higher than `settings.quality`, whose output fits
 * `targetBytes`. The requested quality is tried first, so a file that already
 * fits costs one encode; otherwise a binary search over the qualities below it
 * takes at most seven more. Each attempt is a full `compressImage`, with its own
 * checks and memory reservation.
 *
 * Rejects with a settings-class `CompressError` (`TARGET_UNREACHABLE`) when even
 * `minQuality`, or a lossless format, exceeds the target: a smaller resize target
 * or another format is needed.
 */
export async function compressToSize(
  request: CompressRequest,
  target: SizeTarget,
  deps: CompressDeps = defaultCompressDeps,
): Promise<SizedImage> {
  const { settings, onProgress } = request;
  const ceiling = Math.round(settings.quality);
  const floor = Math.min(
    ceiling,
    Math.max(0, Math.round(target.minQuality ?? DEFAULT_MIN_QUALITY)),
  );
  const searchable = !isLossless(settings) && floor < ceiling;
  const planned = searchable ? 1 + Math.ceil(Math.log2(ceiling - floor + 1)) : 1;
  let attempts = 0;
  const encode = async (quality: number) => {
    const done = attempts;
    attempts += 1;
    return compressImage(
      {
        ...request,
        id: `${request.id}#${attempts}`,
        settings: { ...settings, quality },
        onProgress: (progress) =>
          onProgress?.(Math.min(100, ((done + progress / 100) / planned) * 100)),
      },
      deps,
    );
  };

  const first = await encode(ceiling);
  if (first.size <= target.targetBytes) return { ...first, quality: ceiling, attempts };

  let best: SizedImage | undefined;
  let [low, high] = [floor, ceiling - 1];
  while (searchable && low <= high) {
    const quality = Math.floor((low + high) / 2);
    const image = await encode(quality);
    if (image.size <= target.targetBytes) {
      best = { ...image, quality, attempts };
      low = quality + 1;
    } else {
      high = quality - 1;
    }
  }
  if (!best) throw new CompressError(TARGET_UNREACHABLE, 'settings', true);
  return { ...best, attempts };
}
