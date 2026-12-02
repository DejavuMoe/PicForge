import { describe, expect, it } from 'vitest';
import { hasMotionPhotoMarker, primaryTool, routeFiles } from './routeFiles';

const encoder = new TextEncoder();
const isImage = (file: File) => file.type.startsWith('image/');
const jpeg = (name: string, xmp = '') =>
  new File([new Uint8Array([0xff, 0xd8]), encoder.encode(xmp)], name, { type: 'image/jpeg' });

describe('routeFiles', () => {
  it('sends Live Photo halves to iOS, motion photos to Android and images to compression', async () => {
    const files = [
      new File([], 'IMG_1.HEIC'),
      new File([], 'IMG_1.MOV', { type: 'video/quicktime' }),
      jpeg('PXL_1.MP.jpg', '<x:xmpmeta GCamera:MotionPhoto="1">'),
      jpeg('photo.jpg', '<x:xmpmeta>'),
      new File([], 'logo.png', { type: 'image/png' }),
      new File([], 'notes.txt', { type: 'text/plain' }),
    ];
    const routed = await routeFiles(files, isImage);
    expect(routed.ios.map((file) => file.name)).toEqual(['IMG_1.HEIC', 'IMG_1.MOV']);
    expect(routed.android.map((file) => file.name)).toEqual(['PXL_1.MP.jpg']);
    expect(routed.compression.map((file) => file.name)).toEqual(['photo.jpg', 'logo.png']);
    expect(primaryTool(routed)).toBe('compression');
  });

  it('recognises the older MicroVideo declaration and nothing else', () => {
    expect(hasMotionPhotoMarker(encoder.encode('GCamera:MicroVideo="1"'))).toBe(true);
    expect(hasMotionPhotoMarker(encoder.encode('Motion photo'))).toBe(false);
  });

  it('opens nothing when no file is usable', async () => {
    expect(primaryTool(await routeFiles([new File([], 'a.txt')], isImage))).toBeNull();
  });
});
