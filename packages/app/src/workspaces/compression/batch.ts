import type { CompressSettings } from '@pic-forge/codecs';
import type { ImageFile } from '../../types';
import { isResultExportable } from '../../utils/exportManifest';
import { compressionRatio } from '../../utils/fileUtils';

/** The compression queue as the batch bar presents it. */
export interface CompressionBatch {
  total: number;
  /** Results that match current settings and can be downloaded. */
  exportable: ImageFile[];
  failed: number;
  /** Finished one way or another: done, failed or cancelled. */
  finished: number;
  /** Some image is waiting or being encoded. */
  working: boolean;
  sourceBytes: number;
  resultBytes: number;
  /** Signed percentage saved across the exportable results. */
  saving: number;
}

export function summarizeCompressionBatch(
  files: readonly ImageFile[],
  settings: CompressSettings,
): CompressionBatch {
  const exportable = files.filter((file) => isResultExportable(file, settings));
  const sourceBytes = exportable.reduce((sum, file) => sum + file.originalSize, 0);
  const resultBytes = exportable.reduce((sum, file) => sum + (file.result?.size ?? 0), 0);
  return {
    total: files.length,
    exportable,
    failed: files.filter((file) => file.status === 'error').length,
    finished: files.filter((file) => ['done', 'error', 'cancelled'].includes(file.status)).length,
    working: files.some((file) => file.status === 'pending' || file.status === 'processing'),
    sourceBytes,
    resultBytes,
    saving: compressionRatio(sourceBytes, resultBytes),
  };
}

/** Exporting is one task at a time; a failure stays visible until the next attempt. */
export type ExportState = 'idle' | 'packing' | 'failed';
