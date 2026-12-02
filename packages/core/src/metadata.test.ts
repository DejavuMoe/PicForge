import { describe, expect, it } from 'vitest';
import { describeExif, embedExif, filterExif, readExif } from './metadata';

type Value = string | number[] | [number, number][] | Uint8Array;
interface Tag {
  tag: number;
  type: number;
  value: Value;
}

const chars = (value: string) => [...value].map((char) => char.charCodeAt(0));

/** A TIFF with IFD0, optional Exif and GPS directories and a thumbnail directory. */
function tiff(little: boolean, ifd0: Tag[], exif: Tag[] = [], gps: Tag[] = []): Uint8Array {
  const u16 = (value: number) => (little ? [value & 255, value >> 8] : [value >> 8, value & 255]);
  const u32 = (value: number) => {
    const out = [value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >>> 24) & 255];
    return little ? out : out.reverse();
  };
  const encode = ({ type, value }: Tag): [number, number[]] => {
    if (typeof value === 'string') return [value.length + 1, [...chars(value), 0]];
    if (value instanceof Uint8Array) return [value.length, [...value]];
    if (type === 3) return [value.length, (value as number[]).flatMap(u16)];
    if (type === 4) return [value.length, (value as number[]).flatMap(u32)];
    return [
      value.length,
      (value as [number, number][]).flatMap(([n, d]) => [...u32(n), ...u32(d)]),
    ];
  };
  const directory = (tags: Tag[], at: number, next = 0): number[] => {
    const head: number[] = [...u16(tags.length)];
    const data: number[] = [];
    const dataAt = at + 6 + tags.length * 12;
    for (const tag of [...tags].sort((a, b) => a.tag - b.tag)) {
      const [count, raw] = encode(tag);
      head.push(...u16(tag.tag), ...u16(tag.type), ...u32(count));
      if (raw.length <= 4) head.push(...raw, ...Array<number>(4 - raw.length).fill(0));
      else {
        head.push(...u32(dataAt + data.length));
        data.push(...raw, ...(raw.length & 1 ? [0] : []));
      }
    }
    return [...head, ...u32(next), ...data];
  };
  const size = (tags: Tag[]) => directory(tags, 0).length;
  const all = [...ifd0];
  const exifAt = 8 + size(ifd0) + (exif.length ? 12 : 0) + (gps.length ? 12 : 0);
  const gpsAt = exifAt + (exif.length ? size(exif) : 0);
  const thumbAt = gpsAt + (gps.length ? size(gps) : 0);
  if (exif.length) all.push({ tag: 0x8769, type: 4, value: [exifAt] });
  if (gps.length) all.push({ tag: 0x8825, type: 4, value: [gpsAt] });
  return Uint8Array.from([
    ...(little ? [0x49, 0x49] : [0x4d, 0x4d]),
    ...u16(42),
    ...u32(8),
    ...directory(all, 8, thumbAt),
    ...(exif.length ? directory(exif, exifAt) : []),
    ...(gps.length ? directory(gps, gpsAt) : []),
    ...directory([{ tag: 0x0201, type: 4, value: [0] }], thumbAt),
  ]);
}

const camera = (little: boolean) =>
  tiff(
    little,
    [
      { tag: 0x010f, type: 2, value: 'Acme' },
      { tag: 0x0110, type: 2, value: 'Pocket 7' },
      { tag: 0x0112, type: 3, value: [6] },
      { tag: 0x02bc, type: 1, value: new Uint8Array(40) },
    ],
    [
      { tag: 0x829a, type: 5, value: [[1, 250]] },
      { tag: 0x829d, type: 5, value: [[18, 10]] },
      { tag: 0x8827, type: 3, value: [320] },
      { tag: 0x9003, type: 2, value: '2026:03:04 05:06:07' },
      { tag: 0x920a, type: 5, value: [[26, 1]] },
      { tag: 0x927c, type: 7, value: new Uint8Array(64).fill(7) },
      { tag: 0xa002, type: 4, value: [4000] },
      { tag: 0xa434, type: 2, value: 'Wide 26mm' },
    ],
    [
      { tag: 1, type: 2, value: 'N' },
      {
        tag: 2,
        type: 5,
        value: [
          [48, 1],
          [51, 1],
          [30, 1],
        ],
      },
      { tag: 3, type: 2, value: 'W' },
      {
        tag: 4,
        type: 5,
        value: [
          [2, 1],
          [21, 1],
          [0, 1],
        ],
      },
      { tag: 5, type: 1, value: new Uint8Array([0]) },
      { tag: 6, type: 5, value: [[35, 1]] },
    ],
  );

const jpeg = (exif?: Uint8Array) => {
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const length = (exif?.length ?? 0) + 8;
  const app1 = exif ? [0xff, 0xe1, length >> 8, length & 255, ...chars('Exif\0\0'), ...exif] : [];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...app1, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
};
const png = () => {
  const bytes = new Uint8Array(8 + 25 + 12);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...chars('IHDR')]);
  bytes.set([0, 0, 0, 0, ...chars('IEND'), 0xae, 0x42, 0x60, 0x82], 33);
  return bytes;
};
/** 320 × 240; the lossless one declares alpha. */
const webp = (kind: 'VP8 ' | 'VP8L') => {
  const payload =
    kind === 'VP8 '
      ? [0, 0, 0, 0x9d, 0x01, 0x2a, 0x40, 0x01, 0xf0, 0x00]
      : [0x2f, 0x3f, 0xc1, 0x3b, 0x10, 0];
  return Uint8Array.from([
    ...chars('RIFF'),
    12 + payload.length,
    0,
    0,
    0,
    ...chars('WEBP'),
    ...chars(kind),
    payload.length,
    0,
    0,
    0,
    ...payload,
  ]);
};
const blob = (bytes: Uint8Array) => new Blob([bytes as BlobPart]);

describe('metadata', () => {
  it.each([true, false])('describes a camera block (little endian: %s)', (little) => {
    expect(describeExif(camera(little))).toEqual({
      make: 'Acme',
      model: 'Pocket 7',
      lens: 'Wide 26mm',
      taken: '2026-03-04 05:06:07',
      exposureTime: 1 / 250,
      fNumber: 1.8,
      iso: 320,
      focalLength: 26,
      location: { latitude: 48 + 51 / 60 + 30 / 3600, longitude: -(2 + 21 / 60), altitude: 35 },
    });
  });

  it.each([true, false])('keeps what still describes the picture (little: %s)', (little) => {
    const source = camera(little);
    const kept = filterExif(source, { location: false })!;
    const { location, ...rest } = describeExif(source);
    expect(location).toBeDefined();
    expect(describeExif(kept)).toEqual(rest);
    expect(kept.length).toBeLessThan(source.length - 100);
    // Neither the maker note nor the embedded XMP came along.
    expect(String.fromCharCode(...kept)).not.toContain('\x07\x07\x07\x07\x07');
    const view = new DataView(kept.buffer);
    const count = view.getUint16(8, little);
    const tags = Array.from({ length: count }, (_, i) => view.getUint16(10 + i * 12, little));
    expect(tags).toEqual([...tags].sort((a, b) => a - b));
    expect(tags).not.toContain(0x02bc);
    // Upright, and no thumbnail directory follows.
    expect(view.getUint16(10 + tags.indexOf(0x0112) * 12 + 8, little)).toBe(1);
    expect(view.getUint32(10 + count * 12, little)).toBe(0);

    const withLocation = filterExif(source, { location: true })!;
    expect(describeExif(withLocation)).toEqual(describeExif(source));
    // Rebuilding a rebuilt block changes nothing.
    expect(filterExif(withLocation, { location: true })).toEqual(withLocation);
  });

  it('returns nothing for a block with nothing to keep, or not a TIFF', () => {
    expect(filterExif(tiff(true, []), { location: true })).toBeUndefined();
    expect(filterExif(new Uint8Array(40), { location: true })).toBeUndefined();
    expect(describeExif(Uint8Array.from([0x49, 0x49, 42, 0, 255, 255, 255, 255]))).toEqual({});
  });

  it('reads back what it embeds in JPEG, PNG and WebP', async () => {
    const kept = filterExif(camera(true), { location: true })!;
    expect(await readExif(blob(jpeg(camera(false))))).toEqual(camera(false));
    expect(await readExif(blob(jpeg()))).toBeUndefined();

    const inJpeg = embedExif(jpeg(), 'mozjpeg', kept)!;
    const length = kept.length + 8;
    expect([...inJpeg.subarray(20, 24)]).toEqual([0xff, 0xe1, length >> 8, length & 255]);
    expect([...inJpeg.subarray(-9)]).toEqual([...jpeg().subarray(-9)]);
    expect(await readExif(blob(inJpeg))).toEqual(kept);

    const inPng = embedExif(png(), 'oxipng', kept)!;
    expect(inPng.length).toBe(png().length + 12 + kept.length);
    expect(await readExif(blob(inPng))).toEqual(kept);

    for (const kind of ['VP8 ', 'VP8L'] as const) {
      const inWebp = embedExif(webp(kind), 'webp', kept)!;
      expect(new DataView(inWebp.buffer).getUint32(4, true)).toBe(inWebp.length - 8);
      expect(String.fromCharCode(...inWebp.subarray(12, 16))).toBe('VP8X');
      expect(inWebp[20]).toBe(kind === 'VP8L' ? 0x18 : 0x08);
      expect([inWebp[24] | (inWebp[25] << 8), inWebp[27] | (inWebp[28] << 8)]).toEqual([319, 239]);
      expect(await readExif(blob(inWebp))).toEqual(kept);
      // Already extended and carrying Exif: left alone.
      expect(embedExif(inWebp, 'webp', kept)).toBeUndefined();
    }
    expect(embedExif(jpeg(), 'avif', kept)).toBeUndefined();
    expect(embedExif(png(), 'mozjpeg', kept)).toBeUndefined();
  });
});

describe('Exif in AVIF', () => {
  const u32 = (value: number) => [
    value >>> 24,
    (value >> 16) & 255,
    (value >> 8) & 255,
    value & 255,
  ];
  const box = (name: string, body: number[]) => [...u32(8 + body.length), ...chars(name), ...body];
  /** The smallest file with the boxes an encoder writes: one item, stored in `mdat`. */
  const avif = (references: boolean) => {
    const ftyp = box('ftyp', [...chars('avif'), 0, 0, 0, 0, ...chars('avifmif1')]);
    const meta = (dataAt: number) =>
      box('meta', [
        ...[0, 0, 0, 0],
        ...box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...chars('pict'), ...Array<number>(13).fill(0)]),
        ...box('pitm', [0, 0, 0, 0, 0, 1]),
        ...box('iloc', [0, 0, 0, 0, 0x44, 0, 0, 1, 0, 1, 0, 0, 0, 1, ...u32(dataAt), ...u32(5)]),
        ...box('iinf', [
          0,
          0,
          0,
          0,
          0,
          1,
          ...box('infe', [2, 0, 0, 0, 0, 1, 0, 0, ...chars('av01'), 0]),
        ]),
        ...(references ? box('iref', [0, 0, 0, 0]) : []),
      ]);
    const dataAt = ftyp.length + meta(0).length + 8;
    return Uint8Array.from([...ftyp, ...meta(dataAt), ...box('mdat', chars('HELLO'))]);
  };
  const find = (bytes: Uint8Array, text: string) => String.fromCharCode(...bytes).indexOf(text);

  it.each([false, true])(
    'adds an item and moves what lies behind (iref present: %s)',
    async (references) => {
      const kept = filterExif(camera(true), { location: true })!;
      const source = avif(references);
      const out = embedExif(source, 'avif', kept)!;
      expect(await readExif(blob(out))).toEqual(kept);
      // The picture's bytes moved, and its location moved with them.
      const view = new DataView(out.buffer);
      const iloc = find(out, 'iloc') + 4;
      expect(view.getUint16(iloc + 6)).toBe(2);
      const pictureAt = view.getUint32(iloc + 14);
      expect(String.fromCharCode(...out.subarray(pictureAt, pictureAt + 5))).toBe('HELLO');
      expect(pictureAt).toBeGreaterThan(
        new DataView(source.buffer).getUint32(find(source, 'iloc') + 18),
      );
      // One reference, from the new item to the picture.
      const cdsc = find(out, 'cdsc') + 4;
      expect([view.getUint16(cdsc), view.getUint16(cdsc + 2), view.getUint16(cdsc + 4)]).toEqual([
        2, 1, 1,
      ]);
      // Every box still ends where the next begins.
      let at = 0;
      while (at < out.length) at += view.getUint32(at);
      expect(at).toBe(out.length);
      // A file that already has Exif is left alone.
      expect(embedExif(out, 'avif', kept)).toBeUndefined();
    },
  );

  it('leaves a file it does not understand as it was', () => {
    const kept = filterExif(camera(true), { location: true })!;
    expect(embedExif(avif(false).subarray(0, 60), 'avif', kept)).toBeUndefined();
    expect(embedExif(jpeg(), 'avif', kept)).toBeUndefined();
  });
});
