/**
 * The in-page headless API: `window.picforge`. It runs the same jobs as the
 * interface, on the same Worker pool and memory budget, without touching the
 * interface's queue. Everything stays in the page; nothing is uploaded.
 *
 * A caller passes File objects and receives Blobs:
 *
 *   const { outputs } = await picforge.run({
 *     operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
 *     inputs: [file],
 *   });
 *
 * Failures reject with an error carrying a stable `code` and a `class`
 * (`input`, `settings`, `runtime`, `timeout`); an aborted `signal` rejects with
 * an `AbortError`. The engines load on first use.
 */

import type { Job, JobResult, RunOptions } from '@pic-forge/core/job';
import type { ExifSummary } from '@pic-forge/core/metadata';

export interface OperationInfo {
  type: Job['operation']['type'];
  summary: string;
  inputs: string;
  /** Fields of `operation.settings`. */
  settings?: Record<string, string>;
  /** Other fields of `operation`. */
  options?: Record<string, string>;
}

export interface PicForgeApi {
  readonly version: string;
  /** What `run` accepts, for callers discovering the API at runtime. */
  readonly operations: readonly OperationInfo[];
  run(job: Job, options?: RunOptions): Promise<JobResult>;
  /** What the camera recorded in an image file; an empty object when there is nothing. */
  inspect(file: Blob): Promise<ExifSummary>;
}

const operations: readonly OperationInfo[] = [
  {
    type: 'compress',
    summary:
      'Re-encode one image, optionally resized. Metadata is stripped unless keepMetadata is set.',
    inputs:
      'One image file (JPEG, PNG, WebP, AVIF, HEIC, GIF, BMP, SVG). Animated GIF/APNG need WebP output.',
    settings: {
      outputFormat: "'mozjpeg' (JPEG, default) | 'webp' | 'avif' | 'oxipng' (PNG, lossless)",
      quality: '0–100, default 75; ignored by oxipng',
      resize:
        "{ enabled, mode: 'absolute' | 'percentage', maxWidth, maxHeight, percentage, method: 'contain' | 'cover' | 'stretch' }; contain never upscales",
      advanced: 'Encoder options of the chosen format; other keys are dropped',
    },
    options: {
      targetBytes:
        'Largest output in bytes: the highest quality that fits is used, never above settings.quality',
      minQuality: 'Lowest quality the size search may use, default 10',
      keepMetadata:
        "'none' (default) | 'withoutLocation' | 'all': Exif carried into the output (not into an animation); diagnostics.metadata is 'kept', 'absent' or 'unsupported'",
    },
  },
  {
    type: 'motion.extract',
    summary: 'Split an Android Motion Photo into its original JPEG and MP4 bytes.',
    inputs: 'One Motion Photo JPEG.',
  },
  {
    type: 'motion.compose',
    summary:
      'Join a JPEG and an MP4 into one Google Motion Photo. Neither is re-encoded; the JPEG keeps everything except its XMP.',
    inputs:
      'One JPEG still and one MP4 video. A JPEG that is already a Motion Photo or has an MPF index is refused.',
    options: {
      presentationTimestampUs: 'Video time of the still in microseconds; -1 (default) is unset',
    },
  },
  {
    type: 'live.motion',
    summary: 'Turn an iOS Live Photo into one Google Motion Photo: convert, then join.',
    inputs: 'Exactly one HEIC/HEIF/JPEG still and one MOV/MP4 video.',
    options: {
      settings: 'The settings of live.convert',
      presentationTimestampUs: 'Video time of the still in microseconds; -1 (default) is unset',
    },
  },
  {
    type: 'live.convert',
    summary: 'Convert an iOS Live Photo to an sRGB JPEG and an H.264/AAC MP4.',
    inputs: 'A HEIC/HEIF/JPEG still, a MOV/MP4 video, or one of each.',
    settings: {
      preset: "'balanced' (default) | 'quality' | 'compact'",
      fps: "'source' (default, keeps frame timestamps) | '30'",
      quality: 'JPEG quality 0–100, default 85',
      audio: 'boolean, default true',
    },
  },
];

declare global {
  interface Window {
    picforge?: PicForgeApi;
  }
}

export function installHeadlessApi(): void {
  window.picforge = Object.freeze({
    version: __APP_VERSION__,
    operations,
    // Loaded on demand so the engines stay out of the first paint.
    run: async (job: Job, options?: RunOptions) =>
      (await import('@pic-forge/core/job')).runJob(job, options),
    inspect: async (file: Blob) => {
      const { describeExif, readExif } = await import('@pic-forge/core/metadata');
      const exif = await readExif(file);
      return exif ? describeExif(exif) : {};
    },
  });
}
