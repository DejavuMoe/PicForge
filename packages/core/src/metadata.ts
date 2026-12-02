/**
 * Exif: find it in a source file, describe it, reduce it to what may be kept,
 * and place it in an encoded output.
 *
 * Outputs are re-encoded pixels, already upright and in sRGB, so a kept block is
 * rebuilt rather than copied: orientation becomes "normal", and the thumbnail,
 * maker note, pixel dimensions and embedded XMP/IPTC/ICC blobs are dropped (they
 * describe the source file, or cannot be moved safely). Location is kept only
 * on request.
 */

import type { OutputFormat } from '@pic-forge/codecs';
import { exifIntoAvif } from './metadataAvif';
import { findHeifMetaEnd, readHeifInfo } from './motion/heif';

/** Bytes of a TIFF structure, starting at its byte-order mark. */
export type Exif = Uint8Array;

export interface ExifSummary {
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  /** Local capture time as recorded, `YYYY-MM-DD HH:MM:SS`. */
  taken?: string;
  /** Seconds. */
  exposureTime?: number;
  fNumber?: number;
  iso?: number;
  /** Millimetres. */
  focalLength?: number;
  location?: { latitude: number; longitude: number; altitude?: number };
}

const MAX_SCAN = 512 * 1024;
const MAX_EXIF = 1024 * 1024;
/** Largest block a JPEG APP1 segment can carry after its `Exif\0\0` prefix. */
const MAX_KEPT = 65_527;
const MAX_ENTRIES = 512;
/** Bytes per value for TIFF types 1–13. */
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];

const EXIF_POINTER = 0x8769;
const GPS_POINTER = 0x8825;
/** IFD0 tags that locate or carry data this rebuild does not move. */
const DROP_IFD0 = new Set([
  0x0111, 0x0117, 0x0201, 0x0202, 0x02bc, 0x83bb, 0x8649, 0x8773, 0xc4a5, 0xa005,
]);
/** Exif tags tied to the source file: maker note, pixel size, interoperability. */
const DROP_EXIF = new Set([0x927c, 0xa002, 0xa003, 0xa005]);

const slice = async (file: Blob, start: number, end: number) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer());
const text = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** The Exif block of a JPEG, PNG, WebP, HEIC or AVIF file, if it has one. */
export async function readExif(file: Blob): Promise<Exif | undefined> {
  try {
    const head = await slice(file, 0, Math.min(file.size, MAX_SCAN));
    const found =
      head[0] === 0xff && head[1] === 0xd8
        ? fromJpeg(head)
        : text(head, 1, 3) === 'PNG'
          ? fromPng(head)
          : text(head, 0, 4) === 'RIFF' && text(head, 8, 4) === 'WEBP'
            ? await fromWebp(file, head)
            : text(head, 4, 4) === 'ftyp'
              ? await fromHeif(file)
              : undefined;
    return found && isTiff(found) && found.length <= MAX_EXIF ? found : undefined;
  } catch {
    // Unreadable metadata is the same as none.
    return undefined;
  }
}

const isTiff = (bytes: Uint8Array) =>
  bytes.length >= 8 && (text(bytes, 0, 2) === 'II' || text(bytes, 0, 2) === 'MM');

function fromJpeg(head: Uint8Array): Exif | undefined {
  for (let at = 2; at + 4 <= head.length;) {
    if (head[at] !== 0xff) return undefined;
    const marker = head[at + 1];
    if (marker === 0xda || marker === 0xd9) return undefined;
    const length = (head[at + 2] << 8) | head[at + 3];
    if (length < 2) return undefined;
    if (marker === 0xe1 && text(head, at + 4, 6) === 'Exif\0\0')
      return head.slice(at + 10, at + 2 + length);
    at += 2 + length;
  }
  return undefined;
}

function fromPng(head: Uint8Array): Exif | undefined {
  const view = new DataView(head.buffer);
  for (let at = 8; at + 12 <= head.length;) {
    const length = view.getUint32(at);
    const type = text(head, at + 4, 4);
    if (type === 'eXIf') return head.slice(at + 8, at + 8 + length);
    if (type === 'IDAT' || type === 'IEND') return undefined;
    at += 12 + length;
  }
  return undefined;
}

async function fromWebp(file: Blob, head: Uint8Array): Promise<Exif | undefined> {
  // Exif follows the image data, so walk chunk headers through the file.
  if (text(head, 12, 4) !== 'VP8X' || !(head[20] & 0x08)) return undefined;
  for (let at = 12, count = 0; at + 8 <= file.size && count < 4096; count += 1) {
    const header = await slice(file, at, at + 8);
    const length = new DataView(header.buffer).getUint32(4, true);
    if (text(header, 0, 4) === 'EXIF') {
      const payload = await slice(file, at + 8, at + 8 + Math.min(length, MAX_EXIF + 6));
      return text(payload, 0, 6) === 'Exif\0\0' ? payload.subarray(6) : payload;
    }
    at += 8 + length + (length & 1);
  }
  return undefined;
}

async function fromHeif(file: Blob): Promise<Exif | undefined> {
  const metaEnd = await findHeifMetaEnd(file);
  if (!metaEnd) return undefined;
  const exif = readHeifInfo(await slice(file, 0, metaEnd), file.size)?.exif;
  if (!exif || exif.length < 12 || exif.length > MAX_EXIF) return undefined;
  const payload = await slice(file, exif.offset, exif.offset + exif.length);
  // Item payload: a 4-byte offset to the TIFF header, then the TIFF data.
  const start = 4 + new DataView(payload.buffer).getUint32(0);
  return start < payload.length ? payload.subarray(start) : undefined;
}

const even = (length: number) => length + (length & 1);

interface Entry {
  tag: number;
  type: number;
  count: number;
  /** The value bytes, in the block's byte order. */
  data: Uint8Array;
}

interface Parsed {
  little: boolean;
  ifd0: Entry[];
  exif: Entry[];
  gps: Entry[];
}

function parse(tiff: Exif): Parsed | undefined {
  if (!isTiff(tiff)) return undefined;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = tiff[0] === 0x49;
  if (view.getUint16(2, little) !== 42) return undefined;
  const directory = (at: number): Entry[] => {
    const entries: Entry[] = [];
    if (at < 8 || at + 2 > tiff.length) return entries;
    const count = Math.min(view.getUint16(at, little), MAX_ENTRIES);
    for (let i = 0; i < count; i += 1) {
      const entry = at + 2 + i * 12;
      if (entry + 12 > tiff.length) break;
      const type = view.getUint16(entry + 2, little);
      const values = view.getUint32(entry + 4, little);
      const size = (TYPE_SIZE[type] ?? 0) * values;
      if (!size || size > tiff.length) continue;
      const start = size <= 4 ? entry + 8 : view.getUint32(entry + 8, little);
      if (start + size > tiff.length) continue;
      entries.push({
        tag: view.getUint16(entry, little),
        type,
        count: values,
        data: tiff.subarray(start, start + size),
      });
    }
    return entries;
  };
  const pointer = (entries: Entry[], tag: number) => {
    const entry = entries.find((candidate) => candidate.tag === tag);
    return entry && entry.data.length === 4
      ? new DataView(entry.data.buffer, entry.data.byteOffset, 4).getUint32(0, little)
      : 0;
  };
  const ifd0 = directory(view.getUint32(4, little));
  return {
    little,
    ifd0,
    exif: directory(pointer(ifd0, EXIF_POINTER)),
    gps: directory(pointer(ifd0, GPS_POINTER)),
  };
}

/** The fields worth showing; anything unreadable is simply absent. */
export function describeExif(tiff: Exif): ExifSummary {
  const parsed = parse(tiff);
  if (!parsed) return {};
  const { little } = parsed;
  const find = (entries: Entry[], tag: number) => entries.find((entry) => entry.tag === tag);
  const string = (entry?: Entry) => {
    if (entry?.type !== 2) return undefined;
    const value = new TextDecoder().decode(entry.data).split('\0')[0].trim();
    return value || undefined;
  };
  const numbers = (entry?: Entry): number[] => {
    if (!entry) return [];
    const view = new DataView(entry.data.buffer, entry.data.byteOffset, entry.data.byteLength);
    const out: number[] = [];
    for (let i = 0; i < entry.count; i += 1) {
      if (entry.type === 3) out.push(view.getUint16(i * 2, little));
      else if (entry.type === 4) out.push(view.getUint32(i * 4, little));
      else if (entry.type === 5)
        out.push(view.getUint32(i * 8, little) / view.getUint32(i * 8 + 4, little));
      else if (entry.type === 10)
        out.push(view.getInt32(i * 8, little) / view.getInt32(i * 8 + 4, little));
      else if (entry.type === 1) out.push(entry.data[i]);
    }
    return out;
  };
  const number = (entry?: Entry) => {
    const [value] = numbers(entry);
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  const degrees = (value?: Entry, reference?: Entry, negative = 'S') => {
    const [d, m = 0, s = 0] = numbers(value);
    const result = d + m / 60 + s / 3600;
    if (!value || !Number.isFinite(result)) return undefined;
    return string(reference) === negative ? -result : result;
  };

  const taken = string(find(parsed.exif, 0x9003))?.match(
    /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})/,
  );
  const latitude = degrees(find(parsed.gps, 2), find(parsed.gps, 1), 'S');
  const longitude = degrees(find(parsed.gps, 4), find(parsed.gps, 3), 'W');
  const altitude = numbers(find(parsed.gps, 6))[0];
  const below = numbers(find(parsed.gps, 5))[0] === 1;
  const summary: ExifSummary = {
    make: string(find(parsed.ifd0, 0x010f)),
    model: string(find(parsed.ifd0, 0x0110)),
    software: string(find(parsed.ifd0, 0x0131)),
    lens: string(find(parsed.exif, 0xa434)),
    taken: taken ? `${taken[1]}-${taken[2]}-${taken[3]} ${taken[4]}` : undefined,
    exposureTime: number(find(parsed.exif, 0x829a)),
    fNumber: number(find(parsed.exif, 0x829d)),
    iso: number(find(parsed.exif, 0x8827)),
    focalLength: number(find(parsed.exif, 0x920a)),
    location:
      latitude !== undefined && longitude !== undefined && (latitude !== 0 || longitude !== 0)
        ? {
            latitude,
            longitude,
            ...(Number.isFinite(altitude) ? { altitude: below ? -altitude : altitude } : {}),
          }
        : undefined,
  };
  for (const key of Object.keys(summary) as (keyof ExifSummary)[])
    if (summary[key] === undefined) delete summary[key];
  return summary;
}

/**
 * Rebuild a block for a re-encoded output. Returns `undefined` when nothing is
 * left to keep or the result would not fit a JPEG segment.
 */
export function filterExif(tiff: Exif, options: { location: boolean }): Exif | undefined {
  const parsed = parse(tiff);
  if (!parsed) return undefined;
  const { little } = parsed;
  const long = (tag: number, value: number): Entry => {
    const data = new Uint8Array(4);
    new DataView(data.buffer).setUint32(0, value, little);
    return { tag, type: 4, count: 1, data };
  };
  const short = (tag: number, value: number): Entry => {
    const data = new Uint8Array(2);
    new DataView(data.buffer).setUint16(0, value, little);
    return { tag, type: 3, count: 1, data };
  };
  const pointers = new Set([EXIF_POINTER, GPS_POINTER]);
  const ifd0 = parsed.ifd0.filter(
    (entry) => !pointers.has(entry.tag) && !DROP_IFD0.has(entry.tag) && entry.tag !== 0x0112,
  );
  const exif = parsed.exif.filter((entry) => !DROP_EXIF.has(entry.tag));
  const gps = options.location ? parsed.gps : [];
  if (!ifd0.length && !exif.length && !gps.length) return undefined;

  // The pixels are upright after re-encoding.
  ifd0.push(short(0x0112, 1));
  const size = (entries: Entry[]) =>
    6 +
    entries.length * 12 +
    entries.reduce((sum, entry) => sum + (entry.data.length > 4 ? even(entry.data.length) : 0), 0);
  // Pointer entries are fixed-size, so the layout is known before they are filled in.
  const ifd0Size = size(ifd0) + (exif.length ? 12 : 0) + (gps.length ? 12 : 0);
  const exifAt = 8 + ifd0Size + (ifd0Size & 1);
  const exifSize = exif.length ? size(exif) : 0;
  const gpsAt = exifAt + exifSize + (exifSize & 1);
  const total = gpsAt + (gps.length ? size(gps) : 0);
  if (total > MAX_KEPT) return undefined;
  if (exif.length) ifd0.push(long(EXIF_POINTER, exifAt));
  if (gps.length) ifd0.push(long(GPS_POINTER, gpsAt));

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d]);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  const write = (entries: Entry[], at: number) => {
    entries.sort((a, b) => a.tag - b.tag);
    view.setUint16(at, entries.length, little);
    let data = at + 6 + entries.length * 12;
    entries.forEach((entry, index) => {
      const head = at + 2 + index * 12;
      view.setUint16(head, entry.tag, little);
      view.setUint16(head + 2, entry.type, little);
      view.setUint32(head + 4, entry.count, little);
      if (entry.data.length <= 4) out.set(entry.data, head + 8);
      else {
        view.setUint32(head + 8, data, little);
        out.set(entry.data, data);
        data += even(entry.data.length);
      }
    });
  };
  write(ifd0, 8);
  if (exif.length) write(exif, exifAt);
  if (gps.length) write(gps, gpsAt);
  return out;
}

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const ascii = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));

function intoJpeg(image: Uint8Array, tiff: Exif): Uint8Array | undefined {
  if (image[0] !== 0xff || image[1] !== 0xd8 || tiff.length > MAX_KEPT) return undefined;
  // After a leading JFIF segment, where readers expect it.
  let at = 2;
  if (image[2] === 0xff && image[3] === 0xe0) at += 2 + ((image[4] << 8) | image[5]);
  const length = tiff.length + 8;
  return join([
    image.subarray(0, at),
    Uint8Array.of(0xff, 0xe1, length >> 8, length & 0xff),
    ascii('Exif\0\0'),
    tiff,
    image.subarray(at),
  ]);
}

function intoPng(image: Uint8Array, tiff: Exif): Uint8Array | undefined {
  // Signature (8) + IHDR chunk (25): the new chunk goes straight after.
  if (text(image, 1, 3) !== 'PNG' || text(image, 12, 4) !== 'IHDR') return undefined;
  const chunk = new Uint8Array(12 + tiff.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, tiff.length);
  chunk.set(ascii('eXIf'), 4);
  chunk.set(tiff, 8);
  view.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
  return join([image.subarray(0, 33), chunk, image.subarray(33)]);
}

function intoWebp(image: Uint8Array, tiff: Exif): Uint8Array | undefined {
  if (text(image, 0, 4) !== 'RIFF' || text(image, 8, 4) !== 'WEBP') return undefined;
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const kind = text(image, 12, 4);
  let header: Uint8Array;
  let body: Uint8Array;
  if (kind === 'VP8X') {
    // Animations are left alone, and so is a file that already carries Exif.
    if (image[20] & 0x0a) return undefined;
    header = image.slice(12, 30);
    header[8] |= 0x08;
    body = image.subarray(30);
  } else {
    let width: number;
    let height: number;
    let alpha = false;
    if (kind === 'VP8 ' && image[23] === 0x9d && image[24] === 0x01 && image[25] === 0x2a) {
      width = view.getUint16(26, true) & 0x3fff;
      height = view.getUint16(28, true) & 0x3fff;
    } else if (kind === 'VP8L' && image[20] === 0x2f) {
      const bits = view.getUint32(21, true);
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
      alpha = !!((bits >>> 28) & 1);
    } else return undefined;
    header = new Uint8Array(18);
    header.set(ascii('VP8X'));
    header[4] = 10;
    header[8] = 0x08 | (alpha ? 0x10 : 0);
    header.set([(width - 1) & 0xff, ((width - 1) >> 8) & 0xff, ((width - 1) >> 16) & 0xff], 12);
    header.set([(height - 1) & 0xff, ((height - 1) >> 8) & 0xff, ((height - 1) >> 16) & 0xff], 15);
    body = image.subarray(12);
  }
  const chunk = new Uint8Array(8 + tiff.length + (tiff.length & 1));
  chunk.set(ascii('EXIF'));
  new DataView(chunk.buffer).setUint32(4, tiff.length, true);
  chunk.set(tiff, 8);
  const out = join([image.subarray(0, 12), header, body, chunk]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}

/**
 * The encoded image with the block added, or `undefined` when this output
 * cannot carry it (animations, or an unexpected file structure).
 */
export function embedExif(
  image: Uint8Array,
  format: OutputFormat,
  tiff: Exif,
): Uint8Array | undefined {
  if (format === 'mozjpeg') return intoJpeg(image, tiff);
  if (format === 'oxipng') return intoPng(image, tiff);
  if (format === 'webp') return intoWebp(image, tiff);
  if (format === 'avif') return exifIntoAvif(image, tiff);
  return undefined;
}

/** Bytes an output grows by when the block is embedded, at most. */
export const exifOverhead = (tiff: Exif) => tiff.length + 96;
