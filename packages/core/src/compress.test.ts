import { describe, expect, it, vi } from 'vitest';
import type { CompressSettings } from '@pic-forge/codecs';
import {
  CompressError,
  TARGET_UNREACHABLE,
  compressImage,
  compressToSize,
  type CompressDeps,
} from './compress';
import { PERMANENT_IMAGE_ERROR_PREFIX } from './processingGuards';
import { ResourceBudget } from './resourceBudget';

const settings: CompressSettings = { outputFormat: 'webp', quality: 75, advanced: {} };
const file = new File(['source'], 'photo.png', { type: 'image/png' });

function deps(overrides: Partial<CompressDeps> = {}): CompressDeps {
  return {
    processImage: vi.fn(async () => ({
      buffer: new ArrayBuffer(3),
      width: 10,
      height: 5,
      originalWidth: 20,
      originalHeight: 10,
      originalSize: 6,
      outputSize: 3,
      engine: 'compat' as const,
    })),
    readImageDimensions: async () => ({ width: 20, height: 10 }),
    validateImageDimensions: () => null,
    validateImageTarget: () => null,
    getImageSafetyLimits: () => ({ maxDimension: 100, maxPixels: 1000, maxDecodedBytes: 4000 }),
    estimateTaskCost: async () => 10,
    getBudget: (() => {
      const budget = new ResourceBudget(100);
      return () => budget;
    })(),
    ...overrides,
  };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected a rejection');
    },
    (error: unknown) => error,
  );

describe('compressImage', () => {
  it('returns a typed blob and releases its memory reservation', async () => {
    const injected = deps();
    const result = await compressImage({ id: 'a', file, settings }, injected);
    expect(result).toMatchObject({ size: 3, width: 10, height: 5, originalWidth: 20 });
    expect(result.blob.type).toBe('image/webp');
    expect(injected.getBudget().usedBytes).toBe(0);
  });

  it('marks safety and target refusals as rejected, before any encode', async () => {
    const dimension = deps({
      validateImageDimensions: () => `${PERMANENT_IMAGE_ERROR_PREFIX}: too many pixels.`,
    });
    expect(await failure(compressImage({ id: 'a', file, settings }, dimension))).toMatchObject({
      errorClass: 'input',
      rejected: true,
    });
    const target = deps({
      validateImageTarget: () => `${PERMANENT_IMAGE_ERROR_PREFIX}: target 9x9 is too large.`,
    });
    expect(await failure(compressImage({ id: 'a', file, settings }, target))).toMatchObject({
      errorClass: 'settings',
      rejected: true,
    });
    expect(dimension.processImage).not.toHaveBeenCalled();
    expect(target.processImage).not.toHaveBeenCalled();
  });

  it('classifies engine failures and frees the reservation', async () => {
    const injected = deps({
      processImage: async () => {
        throw new Error('Task timed out after 60000ms');
      },
    });
    const error = await failure(compressImage({ id: 'a', file, settings }, injected));
    expect(error).toBeInstanceOf(CompressError);
    expect(error).toMatchObject({ errorClass: 'timeout', rejected: false });
    expect(injected.getBudget().usedBytes).toBe(0);
  });

  it('abandons the task at the next step once its signal is aborted', async () => {
    const controller = new AbortController();
    const injected = deps({
      estimateTaskCost: async () => {
        controller.abort();
        return 10;
      },
    });
    const error = await failure(
      compressImage({ id: 'a', file, settings, signal: controller.signal }, injected),
    );
    expect(error).not.toBeInstanceOf(CompressError);
    expect(error).toMatchObject({ name: 'AbortError' });
    expect(injected.processImage).not.toHaveBeenCalled();
    expect(injected.getBudget().usedBytes).toBe(0);
  });
});

describe('compressToSize', () => {
  /** An encoder whose output is `quality * bytesPerQuality` bytes. */
  function sized(bytesPerQuality: number) {
    const qualities: number[] = [];
    const injected = deps({
      processImage: vi.fn(async (request) => {
        qualities.push(request.settings.quality);
        const outputSize = request.settings.quality * bytesPerQuality;
        return {
          buffer: new ArrayBuffer(outputSize),
          width: 10,
          height: 5,
          originalWidth: 20,
          originalHeight: 10,
          originalSize: 6,
          outputSize,
          engine: 'compat' as const,
        };
      }),
    });
    return { qualities, injected };
  }
  const request = { id: 'a', file, settings: { ...settings, quality: 90 } };

  it('keeps the requested quality when it already fits', async () => {
    const { qualities, injected } = sized(10);
    const result = await compressToSize(request, { targetBytes: 900 }, injected);
    expect(result).toMatchObject({ quality: 90, size: 900, attempts: 1 });
    expect(qualities).toEqual([90]);
  });

  it('finds the highest quality that fits, within the planned encodes', async () => {
    const { qualities, injected } = sized(10);
    const progress: number[] = [];
    const result = await compressToSize(
      { ...request, onProgress: (value) => progress.push(value) },
      { targetBytes: 575 },
      injected,
    );
    expect(result).toMatchObject({ quality: 57, size: 570 });
    expect(result.blob.size).toBe(570);
    expect(qualities[0]).toBe(90);
    expect(qualities.length).toBeLessThanOrEqual(8);
    expect(result.attempts).toBe(qualities.length);
    expect(Math.max(...progress)).toBeLessThanOrEqual(100);
    expect(injected.getBudget().usedBytes).toBe(0);
  });

  it('reports an unreachable target instead of going below the quality floor', async () => {
    const { qualities, injected } = sized(10);
    const error = await failure(
      compressToSize(request, { targetBytes: 150, minQuality: 20 }, injected),
    );
    expect(error).toBeInstanceOf(CompressError);
    expect(error).toMatchObject({ message: TARGET_UNREACHABLE, errorClass: 'settings' });
    expect(Math.min(...qualities)).toBe(20);
  });

  it('does not search formats whose size ignores quality', async () => {
    const { qualities, injected } = sized(10);
    const png = { ...request, settings: { ...request.settings, outputFormat: 'oxipng' as const } };
    expect(await failure(compressToSize(png, { targetBytes: 100 }, injected))).toMatchObject({
      message: TARGET_UNREACHABLE,
    });
    expect(qualities).toEqual([90]);
  });
});
