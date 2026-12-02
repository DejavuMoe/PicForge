import type { InboxItem } from './store';

export async function save(blob: Blob, name: string): Promise<void> {
  const { saveAs } = await import('file-saver');
  saveAs(blob, name);
}

/** One file as it is; several as a ZIP. */
export async function saveAll(items: readonly InboxItem[]): Promise<void> {
  const outputs = items.flatMap((item) => item.result?.outputs ?? []);
  if (outputs.length === 1) return save(outputs[0].blob, outputs[0].name);
  const [{ default: JSZip }, { saveAs }] = await Promise.all([
    import('jszip'),
    import('file-saver'),
  ]);
  const zip = new JSZip();
  const used = new Set<string>();
  for (const output of outputs) {
    // Two sources may produce the same name; keep both.
    let name = output.name;
    for (let n = 2; used.has(name.toLowerCase()); n += 1)
      name = output.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    used.add(name.toLowerCase());
    zip.file(name, output.blob);
  }
  saveAs(await zip.generateAsync({ type: 'blob' }), 'picforge.zip');
}
