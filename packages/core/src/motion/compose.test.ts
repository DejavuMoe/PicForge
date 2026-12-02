import { describe, expect, it } from 'vitest';
import { composeMotionPhoto, planJpegHeader } from './compose';
import { splitMotionPhoto } from './media';

const text = (value: string) => [...value].map((char) => char.charCodeAt(0));
const segment = (marker: number, payload: number[]) => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];
const box = (type: string, payload: number[]) => {
  const size = 8 + payload.length;
  return [
    size >>> 24,
    (size >> 16) & 0xff,
    (size >> 8) & 0xff,
    size & 0xff,
    ...text(type),
    ...payload,
  ];
};

const JFIF = segment(0xe0, [...text('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const EXIF = segment(0xe1, [...text('Exif\0\0'), 1, 2, 3, 4]);
const XMP = (body: string) => segment(0xe1, text(`http://ns.adobe.com/xap/1.0/\0${body}`));
const ICC = segment(0xe2, [...text('ICC_PROFILE\0'), 1, 1, 9, 9]);
const SCAN = [0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0x33, 0xff, 0xd9];

const jpeg = (...segments: number[][]) =>
  new Blob([new Uint8Array([0xff, 0xd8, ...segments.flat(), ...SCAN])], { type: 'image/jpeg' });
const mp4 = (brand = 'mp42') =>
  new Blob(
    [
      new Uint8Array([
        ...box('ftyp', [...text(brand), 0, 0, 0, 0, ...text('isom')]),
        ...box('moov', [1, 2, 3]),
        ...box('mdat', [4, 5, 6, 7]),
      ]),
    ],
    { type: 'video/mp4' },
  );
const bytes = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: Error) => error.message,
  );

describe('composeMotionPhoto', () => {
  it('places the XMP after JFIF and Exif and appends the video unchanged', async () => {
    const still = jpeg(JFIF, EXIF, ICC);
    const video = mp4();
    const motion = await composeMotionPhoto(still, video, { presentationTimestampUs: 500_000 });
    const out = await bytes(motion);
    const source = await bytes(still);
    const lead = 2 + JFIF.length + EXIF.length;

    expect(out.slice(0, lead)).toEqual(source.slice(0, lead));
    expect(out.slice(lead, lead + 2)).toEqual([0xff, 0xe1]);
    const xmpLength = (out[lead + 2] << 8) | out[lead + 3];
    const xmp = String.fromCharCode(...out.slice(lead + 4, lead + 2 + xmpLength));
    expect(xmp.startsWith('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta')).toBe(true);
    expect(xmp).toContain('GCamera:MotionPhoto="1"');
    expect(xmp).toContain('GCamera:MotionPhotoPresentationTimestampUs="500000"');
    expect(xmp).toContain(`Item:Semantic="MotionPhoto"\n              Item:Length="${video.size}"`);
    // Everything after the inserted segment is the rest of the still, then the video.
    expect(out.slice(lead + 2 + xmpLength)).toEqual([
      ...source.slice(lead),
      ...(await bytes(video)),
    ]);
    expect(motion.type).toBe('image/jpeg');
  });

  it('round-trips through the Motion Photo extractor', async () => {
    const video = mp4();
    const motion = await composeMotionPhoto(jpeg(JFIF), video);
    const split = splitMotionPhoto(await motion.arrayBuffer(), motion);
    expect(await bytes(split.video!)).toEqual(await bytes(video));
    expect(split.image!.size).toBe(motion.size - video.size);
    const bytesOf = await split.image!.arrayBuffer();
    // The extracted still now declares a Motion Photo, so composing it again is refused.
    expect(() => planJpegHeader(new Uint8Array(bytesOf))).toThrow('alreadyMotion');
  });

  it('replaces existing XMP and keeps the other segments', async () => {
    const old = XMP('<x:xmpmeta>rating</x:xmpmeta>');
    const still = jpeg(JFIF, old, ICC);
    const out = await bytes(await composeMotionPhoto(still, mp4()));
    const asText = String.fromCharCode(...out);
    expect(asText).not.toContain('rating');
    expect(asText.match(/ns\.adobe\.com\/xap/g)).toHaveLength(1);
    expect(asText).toContain('ICC_PROFILE');
    expect(asText).toContain('MotionPhotoPresentationTimestampUs="-1"');
  });

  it('refuses inputs it cannot join correctly', async () => {
    const video = mp4();
    expect(await failure(composeMotionPhoto(new Blob(['PNG']), video))).toBe('unsupported');
    expect(await failure(composeMotionPhoto(jpeg(JFIF), new Blob(['not a video'])))).toBe(
      'unsupported',
    );
    expect(await failure(composeMotionPhoto(jpeg(JFIF), mp4('qt  ')))).toBe('unsupported');
    expect(
      await failure(composeMotionPhoto(jpeg(XMP('<x GCamera:MotionPhoto="1"/>')), video)),
    ).toBe('alreadyMotion');
    expect(await failure(composeMotionPhoto(jpeg(segment(0xe2, text('MPF\0MM'))), video))).toBe(
      'multiPicture',
    );
    expect(
      await failure(composeMotionPhoto(jpeg(JFIF), video, { presentationTimestampUs: 1.5 })),
    ).toBe('invalidSettings');
  });
});
