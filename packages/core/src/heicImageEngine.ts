/**
 * HEIC as a compression source. Browsers other than Safari cannot decode it, so
 * the Live Photo decoder (a browser decode where it is qualified, otherwise the
 * pinned libheif) produces sRGB pixels, resized in its Worker with the shared
 * geometry and downscale, and the compression Worker pool encodes them.
 *
 * The decode Worker has exited before the encode starts. Input faults carry the
 * `HEIC: ` prefix so they are classified like other unusable sources.
 */

import type { ImageEngine, TaskCallbacks, WorkerPool } from '@pic-forge/worker';
import { embedIccProfile } from './motion/colorProfile';
import { decodeHeic, inspectHeic } from './motion/heicDecode';

export const HEIC_ERROR_PREFIX = 'HEIC: ';
export const MAX_HEIC_SOURCE_BYTES = 100 * 1024 * 1024;
const INPUT_FAULTS = new Set(['invalidHeic', 'tooManyPixels']);

const inputFault = (code: string) => new Error(`${HEIC_ERROR_PREFIX}${code}`);

export function createHeicImageEngine(getPool: () => WorkerPool): ImageEngine {
  return {
    kind: 'heic',
    supports: ({ settings }) =>
      ['mozjpeg', 'webp', 'avif', 'oxipng'].includes(settings.outputFormat),
    async process({ id, source, settings, onProgress }, outer) {
      const signal = outer ?? new AbortController().signal;
      signal.throwIfAborted();
      onProgress?.(0);
      if (source.size > MAX_HEIC_SOURCE_BYTES) throw inputFault('tooLarge');
      const buffer = await source.arrayBuffer();
      signal.throwIfAborted();

      let decoded: Awaited<ReturnType<typeof decodeHeic>>;
      try {
        const { color, native } = inspectHeic(buffer);
        decoded = await decodeHeic({ buffer, color, native, resize: settings.resize }, signal);
      } catch (error) {
        signal.throwIfAborted();
        const message = error instanceof Error ? error.message : '';
        if (INPUT_FAULTS.has(message)) throw inputFault(message);
        // The pool's wording, so a decode watchdog is classified as a timeout.
        if (message === 'timeout') throw new Error('Task timed out after HEIC decode');
        throw error;
      }
      signal.throwIfAborted();
      // A LUT-only profile is not converted; only JPEG output can carry it instead.
      if (decoded.icc && settings.outputFormat !== 'mozjpeg') throw inputFault('colorProfile');
      onProgress?.(50);

      const pool = getPool();
      const encoded = await new Promise<ArrayBuffer>((resolve, reject) => {
        const abort = () => {
          pool.abortTask(id);
          reject(signal.reason ?? new DOMException('Task cancelled', 'AbortError'));
        };
        const cleanup = () => signal.removeEventListener('abort', abort);
        signal.addEventListener('abort', abort, { once: true });
        const callbacks: TaskCallbacks = {
          onProgress: (_id, progress) => {
            if (!signal.aborted) onProgress?.(50 + progress / 2);
          },
          onResult: (_id, output) => {
            cleanup();
            resolve(output);
          },
          onError: (_id, message) => {
            cleanup();
            reject(
              message === 'Task cancelled' || message === 'Task aborted'
                ? new DOMException(message, 'AbortError')
                : new Error(message),
            );
          },
        };
        try {
          signal.throwIfAborted();
          pool.enqueue(
            id,
            decoded.rgba,
            decoded.width,
            decoded.height,
            source.size,
            settings,
            callbacks,
            { input: 'rgba' },
          );
        } catch (error) {
          cleanup();
          reject(error);
        }
      });
      signal.throwIfAborted();
      const output = decoded.icc ? embedIccProfile(encoded, decoded.icc) : encoded;
      return {
        buffer: output,
        width: decoded.width,
        height: decoded.height,
        originalWidth: decoded.originalWidth,
        originalHeight: decoded.originalHeight,
        originalSize: source.size,
        outputSize: output.byteLength,
        engine: 'heic',
      };
    },
  };
}
