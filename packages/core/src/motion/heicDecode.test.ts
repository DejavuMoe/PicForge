import { describe, expect, it } from 'vitest';
import { classifyImageError } from '../processingGuards';
import { isHeic } from './heicDecode';

const container = (brand: string, name: string, type = '') =>
  new File([new Uint8Array([0, 0, 0, 24]), 'ftyp', brand, 'padding-bytes'], name, { type });

describe('isHeic', () => {
  it('recognises HEIC by its major brand whatever the file is called', async () => {
    expect(await isHeic(container('heic', 'IMG_0001.HEIC'))).toBe(true);
    expect(await isHeic(container('heix', 'renamed.jpg', 'image/jpeg'))).toBe(true);
  });

  it('takes a generic HEIF brand only with a HEIC name or type', async () => {
    expect(await isHeic(container('mif1', 'photo.heic'))).toBe(true);
    expect(await isHeic(container('mif1', 'photo', 'image/heif'))).toBe(true);
    expect(await isHeic(container('mif1', 'photo.avif', 'image/avif'))).toBe(false);
  });

  it('leaves AVIF, other containers and short files to the browser decoder', async () => {
    expect(await isHeic(container('avif', 'photo.avif'))).toBe(false);
    expect(await isHeic(container('isom', 'clip.heic'))).toBe(false);
    expect(await isHeic(new File(['ÿØÿ'], 'photo.heic'))).toBe(false);
    expect(await isHeic(new File([new Uint8Array(32)], 'photo.heic'))).toBe(false);
  });
});

describe('HEIC compression errors', () => {
  it('are input faults, never retried', () => {
    for (const code of ['invalidHeic', 'tooManyPixels', 'tooLarge', 'colorProfile'])
      expect(classifyImageError(`HEIC: ${code}`)).toBe('input');
  });
});
