/**
 * Where the installed app meets the system: files opened with it, files shared
 * to it, and results written straight into a folder. Each capability is used
 * only where the browser has it; nothing here leaves the device.
 */

interface LaunchParams {
  readonly files?: readonly FileSystemFileHandle[];
}
interface PickerWindow {
  launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
  showDirectoryPicker?: (options: {
    id: string;
    mode: 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}
const host = window as unknown as PickerWindow;

/** Must match `SHARE_CACHE` in `public/sw.js`. */
const SHARE_CACHE = 'picforge-share';

/** Files the system opened the app with ("Open with", file association). */
export function onFilesOpened(add: (files: File[]) => void): void {
  host.launchQueue?.setConsumer((params) => {
    if (!params.files?.length) return;
    void Promise.all(params.files.map((handle) => handle.getFile())).then(add, () => undefined);
  });
}

/**
 * Files another app shared to this one. The service worker receives the share
 * and parks the files in a cache of their own; they are taken out once, here.
 */
export async function takeSharedFiles(): Promise<File[]> {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('shared') || !('caches' in window)) return [];
  url.searchParams.delete('shared');
  window.history.replaceState(window.history.state, '', url);
  try {
    const cache = await caches.open(SHARE_CACHE);
    const files: File[] = [];
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const name = decodeURIComponent(response.headers.get('X-Name') ?? 'shared');
      files.push(
        new File([await response.blob()], name, {
          type: response.headers.get('Content-Type') ?? '',
          lastModified: Number(response.headers.get('X-Modified')) || Date.now(),
        }),
      );
    }
    await caches.delete(SHARE_CACHE);
    return files;
  } catch {
    return [];
  }
}

export const canSaveToFolder = typeof host.showDirectoryPicker === 'function';

/** `name`, or `name (2)`, `name (3)`… — the first that `taken` does not hold. */
export async function freeName(
  name: string,
  taken: (candidate: string) => boolean | Promise<boolean>,
): Promise<string> {
  let candidate = name;
  for (let n = 2; await taken(candidate); n += 1)
    candidate = name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
  return candidate;
}

/**
 * Write each output into a folder the user picks. Nothing already there is
 * overwritten: a taken name gets a number. Resolves with the number written, or
 * `null` when the picker was dismissed.
 */
export async function saveToFolder(
  outputs: readonly { name: string; blob: Blob }[],
): Promise<number | null> {
  let folder: FileSystemDirectoryHandle;
  try {
    folder = await host.showDirectoryPicker!({ id: 'picforge-results', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
  const exists = (name: string) =>
    folder.getFileHandle(name).then(
      () => true,
      () => false,
    );
  for (const output of outputs) {
    const handle = await folder.getFileHandle(await freeName(output.name, exists), {
      create: true,
    });
    const writable = await handle.createWritable();
    try {
      await writable.write(output.blob);
    } finally {
      await writable.close();
    }
  }
  return outputs.length;
}
