import type { ResizeOptions } from '@pic-forge/codecs';
import { browserDecodeMatches } from './colorProfile';
import { readHeifInfo, type HeifColor } from './heif';
import type { HeicWorkerRequest, HeicWorkerResponse } from './heicWorker';

export const MAX_HEIC_PIXELS = 50_000_000;
/** Pixels assumed when a HEIC declares no size; the decoder still enforces the limit. */
const UNKNOWN_HEIC_PIXELS = 24_000_000;
const HEIC_DECODE_TIMEOUT_MS = 120_000;

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx']);

/** Whether a file is HEIC, by its major brand, or by name/type for generic HEIF brands. */
export async function isHeic(source: Blob): Promise<boolean> {
  const head = new Uint8Array(await source.slice(0, 12).arrayBuffer());
  if (head.length < 12 || String.fromCharCode(...head.subarray(4, 8)) !== 'ftyp') return false;
  const brand = String.fromCharCode(...head.subarray(8, 12));
  if (HEIC_BRANDS.has(brand)) return true;
  const name = (source as Partial<File>).name ?? '';
  return (
    (brand === 'mif1' || brand === 'msf1') &&
    (/\.hei[cf]$/i.test(name) || /^image\/hei[cf]$/.test(source.type))
  );
}

/**
 * Diagnostics for comparing decoders on one device:
 * `localStorage['picforge.heicDecoder'] = 'libheif'` skips the browser decoder.
 */
function browserHeicAllowed(): boolean {
  try {
    return localStorage.getItem('picforge.heicDecoder') !== 'libheif';
  } catch {
    return true;
  }
}

export interface HeicInspection {
  color?: HeifColor;
  /** Display size to hold a browser decode to; absent when only libheif may decode. */
  native?: { width: number; height: number };
  /** What a conforming decoder displays (after clap/irot), when the file declares it. */
  display?: { width: number; height: number };
  /** Declared pixel count, or a typical camera size when the file declares none. */
  pixels: number;
}

/** Read what decoding needs from the container; throws `tooManyPixels` over the limit. */
export function inspectHeic(buffer: ArrayBuffer): HeicInspection {
  const info = readHeifInfo(new Uint8Array(buffer));
  const declared = info?.width && info?.height ? info.width * info.height : undefined;
  if (declared !== undefined && declared > MAX_HEIC_PIXELS) throw new Error('tooManyPixels');
  // The browser decoder is used only where its sRGB conversion matches ours and
  // its result can be checked against the declared display size.
  const native =
    info?.display && browserDecodeMatches(info.color) && browserHeicAllowed()
      ? info.display
      : undefined;
  return {
    color: info?.color,
    native,
    display: info?.display,
    pixels: declared ?? UNKNOWN_HEIC_PIXELS,
  };
}

/**
 * Decode in a dedicated Worker that is terminated as soon as it answers, so the
 * decoder's memory is gone before anything encodes. `request.buffer` is transferred.
 */
export function decodeHeic(
  request: {
    buffer: ArrayBuffer;
    color?: HeifColor;
    native?: HeicWorkerRequest['native'];
    /** Resize in the Worker, with the compression pipeline's geometry and downscale. */
    resize?: ResizeOptions;
  },
  signal: AbortSignal,
) {
  return new Promise<Extract<HeicWorkerResponse, { rgba: ArrayBuffer }>>((resolve, reject) => {
    const worker = new Worker(new URL('./heicWorker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      finish();
      reject(new Error('timeout'));
    }, HEIC_DECODE_TIMEOUT_MS);
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<HeicWorkerResponse>) => {
      finish();
      if ('error' in data) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = () => {
      finish();
      reject(new Error('engineFailed'));
    };
    const message: HeicWorkerRequest = request;
    worker.postMessage(message, [request.buffer]);
  });
}
