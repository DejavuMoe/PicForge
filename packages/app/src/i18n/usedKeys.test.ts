import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import en from './locales/en.json';

const SOURCE = fileURLToPath(new URL('..', import.meta.url));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

function message(key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
      en,
    );
}

/**
 * Every literal message key in the source must exist in the English catalogue (the
 * locale test then guarantees the other four). Dynamic keys are built from literal
 * prefixes and are covered by the catalogue shape instead.
 */
describe('message keys used in source', () => {
  it('all resolve to an English string', () => {
    const missing: string[] = [];
    const pattern =
      /\b(?:t|i18n\.t)\(\s*'([\w.]+)'|\b(?:labelKey|titleKey|descriptionKey):\s*'([\w.]+)'/g;
    for (const file of sourceFiles(SOURCE)) {
      for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
        const key = match[1] ?? match[2];
        if (typeof message(key) !== 'string') missing.push(`${key} (${file.slice(SOURCE.length)})`);
      }
    }
    expect(missing).toEqual([]);
  });
});
