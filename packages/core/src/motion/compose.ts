/**
 * Build a Google Motion Photo (format 1.0): a JPEG whose XMP declares the motion
 * photo and its container directory, followed by the MP4 bytes. Readers locate
 * the video from the end of the file by its declared length.
 *
 * Neither input is re-encoded. The still's existing XMP is replaced, because a
 * JPEG carries one XMP packet; every other segment and the image data are kept
 * byte for byte, and so is the video.
 */

const XMP_NAMESPACE = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXTENSION_NAMESPACE = 'http://ns.adobe.com/xmp/extension/\0';
/** A JPEG segment payload is at most 65533 bytes after its two-byte length. */
const MAX_SEGMENT_PAYLOAD = 65_533;
const MAX_HEADER_SEGMENTS = 256;

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, Math.min(bytes.length, start + length)));

export function motionPhotoXmp(videoBytes: number, presentationTimestampUs: number): string {
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="PicForge">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
        xmlns:GCamera="http://ns.google.com/photos/1.0/camera/"
        xmlns:Container="http://ns.google.com/photos/1.0/container/"
        xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
      GCamera:MotionPhoto="1"
      GCamera:MotionPhotoVersion="1"
      GCamera:MotionPhotoPresentationTimestampUs="${presentationTimestampUs}">
      <Container:Directory>
        <rdf:Seq>
          <rdf:li rdf:parseType="Resource">
            <Container:Item
              Item:Mime="image/jpeg"
              Item:Semantic="Primary"
              Item:Length="0"
              Item:Padding="0"/>
          </rdf:li>
          <rdf:li rdf:parseType="Resource">
            <Container:Item
              Item:Mime="video/mp4"
              Item:Semantic="MotionPhoto"
              Item:Length="${videoBytes}"
              Item:Padding="0"/>
          </rdf:li>
        </rdf:Seq>
      </Container:Directory>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>`;
}

interface HeaderPlan {
  /** Where the new XMP segment goes: after the leading JFIF/Exif segments. */
  insertAt: number;
  /** Byte ranges of existing XMP segments, which are left out. */
  dropped: Array<[start: number, end: number]>;
}

/**
 * Walk the segments before the image data. Throws `unsupported` for something
 * that is not a JPEG, `alreadyMotion` for a still that already declares a motion
 * photo and `multiPicture` for one with an MPF index, whose offsets to further
 * images (a gain map, for example) would no longer hold.
 */
export function planJpegHeader(bytes: Uint8Array): HeaderPlan {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('unsupported');
  const dropped: HeaderPlan['dropped'] = [];
  let insertAt = 2;
  let leading = true;
  let at = 2;
  for (let count = 0; count < MAX_HEADER_SEGMENTS; count += 1) {
    if (at + 4 > bytes.length || bytes[at] !== 0xff) throw new Error('unsupported');
    const marker = bytes[at + 1];
    // Start of scan: the image data follows.
    if (marker === 0xda) return { insertAt, dropped };
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw new Error('unsupported');
    const payload = at + 4;
    const isExif = marker === 0xe1 && ascii(bytes, payload, 6) === 'Exif\0\0';
    const isXmp =
      marker === 0xe1 &&
      (ascii(bytes, payload, XMP_NAMESPACE.length) === XMP_NAMESPACE ||
        ascii(bytes, payload, XMP_EXTENSION_NAMESPACE.length) === XMP_EXTENSION_NAMESPACE);
    if (isXmp) {
      const packet = new TextDecoder('latin1').decode(bytes.subarray(payload, end));
      if (/GCamera:(MotionPhoto|MicroVideo)=/.test(packet)) throw new Error('alreadyMotion');
      dropped.push([at, end]);
    } else if (marker === 0xe2 && ascii(bytes, payload, 4) === 'MPF\0') {
      throw new Error('multiPicture');
    }
    if (leading && (marker === 0xe0 || isExif)) insertAt = end;
    else leading = false;
    at = end;
  }
  throw new Error('unsupported');
}

export interface ComposeOptions {
  /** Video time of the still, in microseconds; -1 leaves the choice to the viewer. */
  presentationTimestampUs?: number;
}

/** Resolves with the Motion Photo; throws an `Error` whose message is a job error code. */
export async function composeMotionPhoto(
  still: Blob,
  video: Blob,
  options: ComposeOptions = {},
): Promise<Blob> {
  const timestamp = options.presentationTimestampUs ?? -1;
  if (!Number.isInteger(timestamp) || timestamp < -1) throw new Error('invalidSettings');

  // An MP4 starts with a file-type box; a QuickTime movie is not a Motion Photo video.
  const head = new Uint8Array(await video.slice(0, 12).arrayBuffer());
  if (head.length < 12 || ascii(head, 4, 4) !== 'ftyp' || ascii(head, 8, 4) === 'qt  ')
    throw new Error('unsupported');

  const bytes = new Uint8Array(await still.arrayBuffer());
  const { insertAt, dropped } = planJpegHeader(bytes);
  const payload = new TextEncoder().encode(XMP_NAMESPACE + motionPhotoXmp(video.size, timestamp));
  if (payload.length > MAX_SEGMENT_PAYLOAD) throw new Error('unsupported');
  const segment = new Uint8Array(4 + payload.length);
  segment.set([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]);
  segment.set(payload, 4);

  // The still is assembled from slices of the original Blob, never a second copy.
  const parts: BlobPart[] = [still.slice(0, insertAt), segment];
  let from = insertAt;
  for (const [start, end] of dropped) {
    if (start > from) parts.push(still.slice(from, start));
    from = Math.max(from, end);
  }
  parts.push(still.slice(from), video);
  return new Blob(parts, { type: 'image/jpeg' });
}
