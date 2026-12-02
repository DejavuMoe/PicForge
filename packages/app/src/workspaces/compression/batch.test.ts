import { describe, expect, it } from 'vitest';
import type { CompressSettings } from '@pic-forge/codecs';
import type { FileStatus, ImageFile } from '../../types';
import { getSettingsHash } from '../../utils/settingsUtils';
import { summarizeCompressionBatch } from './batch';

const settings: CompressSettings = { outputFormat: 'webp', quality: 75 };

function image(id: string, status: FileStatus, size = 1000, resultSize?: number): ImageFile {
  return {
    id,
    file: new File([new Uint8Array(1)], `${id}.png`, { type: 'image/png' }),
    originalSize: size,
    status,
    settingsMode: 'global',
    progress: 0,
    previewUrl: '',
    ...(resultSize !== undefined && {
      result: { blob: new Blob(), size: resultSize, previewUrl: '' },
      lastProcessedSettingsHash: getSettingsHash(settings),
    }),
  };
}

describe('summarizeCompressionBatch', () => {
  it('totals only results that match the current settings', () => {
    const batch = summarizeCompressionBatch(
      [image('a', 'done', 1000, 400), image('b', 'done', 1000, 600), image('c', 'pending')],
      settings,
    );
    expect(batch.exportable.map((file) => file.id)).toEqual(['a', 'b']);
    expect(batch).toMatchObject({
      sourceBytes: 2000,
      resultBytes: 1000,
      saving: 50,
      working: true,
    });
  });

  it('drops a result made with settings that have since changed', () => {
    const batch = summarizeCompressionBatch([image('a', 'done', 1000, 400)], {
      ...settings,
      quality: 50,
    });
    expect(batch.exportable).toHaveLength(0);
    expect(batch.saving).toBe(0);
  });

  it('counts failures and finished work separately from cancellations', () => {
    const batch = summarizeCompressionBatch(
      [image('a', 'error'), image('b', 'cancelled'), image('c', 'done', 1000, 1200)],
      settings,
    );
    expect(batch).toMatchObject({ failed: 1, finished: 3, working: false, saving: -20 });
  });
});
