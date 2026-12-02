/**
 * Routes dropped files to the tool that can use them, so the visitor never has to
 * choose a tool before dropping. Decisions are cheap and conservative:
 * - HEIC/HEIF, MOV and MP4 are Live Photo halves (iOS);
 * - a JPEG whose XMP header declares a Google/Samsung motion photo goes to Android;
 * - every other image goes to compression; anything else is left out.
 * A wrong guess costs nothing: the visitor can switch tools and the file stays put.
 */

export type RoutedTool = 'compression' | 'android' | 'ios';
export type RoutedFiles = Record<RoutedTool, File[]>;

/** Motion photo declarations live in the XMP packet near the start of the file. */
const MOTION_HEAD_BYTES = 256 * 1024;
const MOTION_MARKERS = ['MotionPhoto', 'MicroVideo'];

const LIVE_EXTENSION = /\.(heic|heif|mov|mp4)$/i;
const JPEG_EXTENSION = /\.jpe?g$/i;

export function isLivePhotoPart(file: File): boolean {
  return (
    LIVE_EXTENSION.test(file.name) || /^(image\/hei[cf]|video\/(quicktime|mp4))$/.test(file.type)
  );
}

export function hasMotionPhotoMarker(head: Uint8Array): boolean {
  // Latin-1 keeps every byte as one character, so markers match at their byte offset.
  let text = '';
  for (let offset = 0; offset < head.length; offset += 8192)
    text += String.fromCharCode(...head.subarray(offset, offset + 8192));
  return MOTION_MARKERS.some((marker) => text.includes(marker));
}

async function isMotionPhoto(file: File): Promise<boolean> {
  if (!JPEG_EXTENSION.test(file.name) && file.type !== 'image/jpeg') return false;
  try {
    return hasMotionPhotoMarker(
      new Uint8Array(await file.slice(0, MOTION_HEAD_BYTES).arrayBuffer()),
    );
  } catch {
    return false;
  }
}

export async function routeFiles(
  files: readonly File[],
  isImage: (file: File) => boolean,
): Promise<RoutedFiles> {
  const routed: RoutedFiles = { compression: [], android: [], ios: [] };
  const kinds = await Promise.all(
    files.map(async (file): Promise<RoutedTool | null> => {
      if (isLivePhotoPart(file)) return 'ios';
      if (await isMotionPhoto(file)) return 'android';
      return isImage(file) ? 'compression' : null;
    }),
  );
  kinds.forEach((kind, index) => {
    if (kind) routed[kind].push(files[index]);
  });
  return routed;
}

/** The tool to open after routing: the one that received the most files. */
export function primaryTool(routed: RoutedFiles): RoutedTool | null {
  const ranked = (['compression', 'ios', 'android'] as const)
    .filter((tool) => routed[tool].length > 0)
    .sort((a, b) => routed[b].length - routed[a].length);
  return ranked[0] ?? null;
}
