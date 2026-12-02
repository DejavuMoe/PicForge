/**
 * Add an Exif item to an encoded AVIF (or any HEIF with a top-level `meta`).
 *
 * The item needs an entry in three boxes of `meta` — `iinf` (it exists), `iloc`
 * (where its bytes are) and `iref` (it describes the primary image) — and its
 * bytes, which go into a new `mdat` at the end of the file. `meta` grows, so
 * every location stored as a file offset behind it moves by the same amount.
 * Anything this code does not recognise makes it return `undefined`, and the
 * caller keeps the file as it was.
 */

interface Box {
  type: string;
  start: number;
  /** First byte after the header. */
  data: number;
  end: number;
}

const type = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Box[] = [];
  for (let at = from; at + 8 <= to;) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(at + 8));
      header = 16;
    } else if (size === 0) size = to - at;
    if (size < header || at + size > to) throw new Error('box');
    out.push({ type: type(bytes, at + 4), start: at, data: at + header, end: at + size });
    at += size;
  }
  return out;
}

class Writer {
  private parts: Uint8Array[] = [];
  length = 0;
  bytes(part: Uint8Array): this {
    this.parts.push(part);
    this.length += part.length;
    return this;
  }
  uint(value: number, size: number): this {
    const out = new Uint8Array(size);
    for (let i = size - 1, rest = value; i >= 0; i -= 1, rest = Math.floor(rest / 256))
      out[i] = rest % 256;
    return this.bytes(out);
  }
  text(value: string): this {
    return this.bytes(Uint8Array.from(value, (char) => char.charCodeAt(0)));
  }
  done(): Uint8Array {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

const box = (name: string, body: Uint8Array) =>
  new Writer()
    .uint(8 + body.length, 4)
    .text(name)
    .bytes(body)
    .done();

const fits = (value: number, size: number) => size >= 6 || value < 2 ** (8 * size);

export function exifIntoAvif(image: Uint8Array, tiff: Uint8Array): Uint8Array | undefined {
  try {
    return rewrite(image, tiff);
  } catch {
    return undefined;
  }
}

function rewrite(image: Uint8Array, tiff: Uint8Array): Uint8Array | undefined {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const read = (at: number, size: number) => {
    let value = 0;
    for (let i = 0; i < size; i += 1) value = value * 256 + image[at + i];
    return value;
  };
  const top = boxes(image, 0, image.length);
  const meta = top.find((candidate) => candidate.type === 'meta');
  // A sequence keeps sample offsets in `moov`, which this does not rewrite.
  if (top[0]?.type !== 'ftyp' || !meta || top.some((candidate) => candidate.type === 'moov'))
    return undefined;
  const children = boxes(image, meta.data + 4, meta.end);
  const child = (name: string) => children.find((candidate) => candidate.type === name);
  const [iinf, iloc, pitm, iref] = [child('iinf'), child('iloc'), child('pitm'), child('iref')];
  if (!iinf || !iloc || !pitm) return undefined;

  const primary =
    image[pitm.data] === 0 ? view.getUint16(pitm.data + 4) : view.getUint32(pitm.data + 4);

  // iinf: every item's id, and the shape of the entries already there.
  const infoCountSize = image[iinf.data] === 0 ? 2 : 4;
  const infos = boxes(image, iinf.data + 4 + infoCountSize, iinf.end);
  if (!infos.length || infos.some((entry) => entry.type !== 'infe')) return undefined;
  const infoVersion = image[infos[0].data];
  if (infoVersion !== 2 && infoVersion !== 3) return undefined;
  const idSize = infoVersion === 2 ? 2 : 4;
  let id = 0;
  for (const entry of infos) {
    const version = image[entry.data];
    if (version !== 2 && version !== 3) return undefined;
    if (type(image, entry.data + (version === 2 ? 8 : 10)) === 'Exif') return undefined;
    id = Math.max(id, read(entry.data + 4, version === 2 ? 2 : 4));
  }
  id += 1;

  // iloc: the layout of its fields.
  const locVersion = image[iloc.data];
  if (locVersion > 2) return undefined;
  const offsetSize = image[iloc.data + 4] >> 4;
  const lengthSize = image[iloc.data + 4] & 15;
  const baseSize = image[iloc.data + 5] >> 4;
  const indexSize = locVersion ? image[iloc.data + 5] & 15 : 0;
  const locIdSize = locVersion < 2 ? 2 : 4;
  const refIdSize = iref && image[iref.data] === 1 ? 4 : 2;
  if (
    !lengthSize ||
    !(offsetSize || baseSize) ||
    !fits(id, Math.min(idSize, locIdSize, refIdSize)) ||
    !fits(primary, refIdSize)
  )
    return undefined;

  const info = box(
    'infe',
    new Writer().uint(infoVersion, 1).uint(0, 3).uint(id, idSize).uint(0, 2).text('Exif\0').done(),
  );
  const reference = box(
    'cdsc',
    new Writer().uint(id, refIdSize).uint(1, 2).uint(primary, refIdSize).done(),
  );
  const location =
    locIdSize + (locVersion ? 2 : 0) + 2 + baseSize + 2 + indexSize + offsetSize + lengthSize;
  const growth = info.length + location + (iref ? reference.length : 12 + reference.length);
  // The payload: four bytes saying the TIFF starts right after them, then the TIFF.
  const payloadAt = image.length + growth + 8;
  const payloadLength = 4 + tiff.length;
  if (!fits(payloadAt, offsetSize || baseSize) || !fits(payloadLength, lengthSize))
    return undefined;

  // iloc again: copy it, moving every file offset that lies behind `meta`.
  const moved = (value: number) => (value >= meta.end ? value + growth : value);
  const loc = new Writer().bytes(image.subarray(iloc.data, iloc.data + 6));
  let at = iloc.data + 6;
  const count = read(at, locIdSize);
  loc.uint(count + 1, locIdSize);
  at += locIdSize;
  for (let i = 0; i < count; i += 1) {
    loc.bytes(image.subarray(at, at + locIdSize));
    at += locIdSize;
    const inFile = locVersion === 0 || (view.getUint16(at) & 15) === 0;
    if (locVersion) {
      loc.bytes(image.subarray(at, at + 2));
      at += 2;
    }
    loc.bytes(image.subarray(at, at + 2));
    at += 2;
    const base = read(at, baseSize);
    at += baseSize;
    // A base of zero leaves the positions to the extents; otherwise the base carries them.
    const viaBase = inFile && base > 0;
    const newBase = viaBase ? moved(base) : base;
    if (!fits(newBase, baseSize || 8)) return undefined;
    loc.uint(newBase, baseSize);
    const extents = view.getUint16(at);
    loc.uint(extents, 2);
    at += 2;
    for (let extent = 0; extent < extents; extent += 1) {
      loc.bytes(image.subarray(at, at + indexSize));
      at += indexSize;
      const offset = read(at, offsetSize);
      at += offsetSize;
      const newOffset = inFile && !viaBase ? moved(offset) : offset;
      if (inFile && !viaBase && !offsetSize) return undefined;
      if (!fits(newOffset, offsetSize || 8)) return undefined;
      loc.uint(newOffset, offsetSize);
      loc.bytes(image.subarray(at, at + lengthSize));
      at += lengthSize;
    }
  }
  if (at !== iloc.end) return undefined;
  loc.uint(id, locIdSize);
  if (locVersion) loc.uint(0, 2);
  loc
    .uint(0, 2)
    .uint(offsetSize ? 0 : payloadAt, baseSize)
    .uint(1, 2)
    .uint(0, indexSize);
  if (offsetSize) loc.uint(payloadAt, offsetSize);
  loc.uint(payloadLength, lengthSize);

  const inf = new Writer()
    .bytes(image.subarray(iinf.data, iinf.data + 4))
    .uint(read(iinf.data + 4, infoCountSize) + 1, infoCountSize)
    .bytes(image.subarray(iinf.data + 4 + infoCountSize, iinf.end))
    .bytes(info)
    .done();
  const ref = iref
    ? new Writer().bytes(image.subarray(iref.data, iref.end)).bytes(reference).done()
    : new Writer().uint(0, 4).bytes(reference).done();

  const body = new Writer().bytes(image.subarray(meta.data, meta.data + 4));
  for (const part of children) {
    if (part === iinf) body.bytes(box('iinf', inf));
    else if (part === iloc) body.bytes(box('iloc', loc.done()));
    else if (part === iref) body.bytes(box('iref', ref));
    else body.bytes(image.subarray(part.start, part.end));
  }
  if (!iref) body.bytes(box('iref', ref));
  const rebuilt = box('meta', body.done());
  if (rebuilt.length - (meta.end - meta.start) !== growth) return undefined;

  return new Writer()
    .bytes(image.subarray(0, meta.start))
    .bytes(rebuilt)
    .bytes(image.subarray(meta.end))
    .bytes(box('mdat', new Writer().uint(0, 4).bytes(tiff).done()))
    .done();
}
