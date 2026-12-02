/**
 * Turns dropped files into inbox entries: what each file (or pair of files) is,
 * and therefore which operation it gets by default.
 *
 * - A video, alone or with a still of the same Live Photo, is a Live Photo.
 * - A JPEG with an MP4 of the same name is a pair to join into a Motion Photo:
 *   both are already in the formats a Motion Photo holds, so nothing is re-encoded.
 * - A JPEG that declares an embedded video is a Motion Photo.
 * - Every other image, including a lone HEIC, is an image to compress.
 */

import { readLivePhotoIdentifier } from '@pic-forge/core/motion/appleIdentifier';
import { groupMedia } from '@pic-forge/core/motion/media';
import { hasMotionPhotoMarker } from '../utils/routeFiles';

export type InboxKind = 'image' | 'live' | 'motion' | 'pair';

export interface InboxEntry {
  kind: InboxKind;
  /** Shown as the item's title. */
  name: string;
  inputs: File[];
}

export interface Classified {
  entries: InboxEntry[];
  /** Files nothing here can process. */
  rejected: number;
}

const VIDEO = /\.(mov|mp4)$/i;
const HEIC = /\.hei[cf]$/i;
const JPEG = /\.jpe?g$/i;
const IMAGE = /\.(jpe?g|a?png|webp|avif|gif|bmp|svg|hei[cf])$/i;
/** Motion photo declarations live in the XMP packet near the start of the file. */
const MOTION_HEAD_BYTES = 256 * 1024;

const isVideo = (file: File) => VIDEO.test(file.name) || /^video\/(quicktime|mp4)$/.test(file.type);
const isImage = (file: File) => IMAGE.test(file.name) || /^image\//.test(file.type);

async function isMotionPhoto(file: File): Promise<boolean> {
  if (!JPEG.test(file.name) && file.type !== 'image/jpeg') return false;
  try {
    return hasMotionPhotoMarker(
      new Uint8Array(await file.slice(0, MOTION_HEAD_BYTES).arrayBuffer()),
    );
  } catch {
    return false;
  }
}

export async function classifyFiles(
  files: readonly File[],
  readIdentifier: (file: File) => Promise<string | undefined> = readLivePhotoIdentifier,
): Promise<Classified> {
  const entries: InboxEntry[] = [];
  let rejected = 0;
  const loose: File[] = [];

  // Only stills that could belong to a Live Photo take part in pairing.
  const videos = files.filter(isVideo);
  const partners = videos.length
    ? files.filter((file) => !isVideo(file) && (HEIC.test(file.name) || JPEG.test(file.name)))
    : [];
  const candidates = [...partners, ...videos];
  const identifiers = new Map<File, string | undefined>(
    await Promise.all(
      candidates.map(
        async (file) => [file, await readIdentifier(file).catch(() => undefined)] as const,
      ),
    ),
  );
  const paired = new Set<File>();
  for (const item of groupMedia(candidates, false, identifiers)) {
    if (!item.video) continue;
    if (item.issue) {
      // An ambiguous or mismatched group is not guessed at.
      rejected += 1;
      paired.add(item.video);
      continue;
    }
    paired.add(item.video);
    if (item.image) paired.add(item.image);
    entries.push({
      kind:
        item.image && JPEG.test(item.image.name) && /\.mp4$/i.test(item.video.name)
          ? 'pair'
          : 'live',
      name: item.name,
      inputs: item.image ? [item.image, item.video] : [item.video],
    });
  }
  for (const file of files) if (!paired.has(file)) loose.push(file);

  const motion = await Promise.all(loose.map(isMotionPhoto));
  loose.forEach((file, index) => {
    if (motion[index]) entries.push({ kind: 'motion', name: file.name, inputs: [file] });
    else if (isImage(file)) entries.push({ kind: 'image', name: file.name, inputs: [file] });
    else rejected += 1;
  });
  return { entries, rejected };
}
