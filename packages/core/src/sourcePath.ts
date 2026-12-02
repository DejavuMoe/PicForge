/** Relative paths of files read from dropped folders (File.webkitRelativePath stays empty). */
const droppedPaths = new WeakMap<File, string>();

/** Record the folder-relative path of a file the caller read from a dropped folder. */
export function setRelativePath(file: File, path: string): void {
  droppedPaths.set(file, path);
}

/** Folder-relative path of a picked or dropped file, falling back to its name. */
export function getRelativePath(file: File): string {
  return file.webkitRelativePath || droppedPaths.get(file) || file.name;
}
