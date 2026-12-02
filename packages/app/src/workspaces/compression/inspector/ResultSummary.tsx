import { FiArrowRight } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { SizeDelta } from '../../../components/ui/SizeDelta';
import { useSettingsStore } from '../../../stores/settingsStore';
import { FORMAT_OPTIONS, type ImageFile } from '../../../types';
import { isResultExportable } from '../../../utils/exportManifest';
import { compressionRatio, formatFileSize } from '../../../utils/fileUtils';
import { getEffectiveSettings } from '../../../utils/settingsUtils';

const SOURCE_FORMATS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/apng': 'APNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
  'image/gif': 'GIF',
  'image/bmp': 'BMP',
  'image/svg+xml': 'SVG',
};
export function sourceFormat(file: File) {
  return SOURCE_FORMATS[file.type] ?? file.name.split('.').pop()?.toUpperCase() ?? '';
}

/**
 * The readout: the measured change as the headline, the two sizes it came from, and
 * the download. Before a result exists it says so instead of showing a figure.
 */
export function ResultSummary({ file }: { file: ImageFile }) {
  const { t } = useTranslation();
  const global = useSettingsStore((state) => state.settings);
  const result = isResultExportable(file, global) ? file.result : undefined;
  const outputLabel = FORMAT_OPTIONS.find(
    (option) => option.value === getEffectiveSettings(file, global).outputFormat,
  )?.label;
  const saving = result ? compressionRatio(file.originalSize, result.size) : undefined;
  const meta = file.outputMeta;
  return (
    <section className="pf-readout" aria-label={t('workbench.result')}>
      {saving !== undefined ? (
        <SizeDelta
          className="pf-readout-delta"
          saving={saving}
          label={saving === 0 ? t('progress.noChange') : undefined}
        />
      ) : (
        <p className="pf-readout-pending">
          {file.status === 'error' ? t('status.error') : t('workbench.notReady')}
        </p>
      )}
      <dl className="pf-readout-sizes">
        <div>
          <dt>{t('workbench.original')}</dt>
          <dd className="pf-readout-size">{formatFileSize(file.originalSize)}</dd>
          <dd className="pf-readout-meta">
            {sourceFormat(file.file)}
            {meta && ` ${meta.originalWidth} × ${meta.originalHeight}`}
          </dd>
        </div>
        <FiArrowRight className="pf-readout-arrow" aria-hidden />
        <div>
          <dt>{t('workbench.result')}</dt>
          <dd className="pf-readout-size">{result ? formatFileSize(result.size) : '—'}</dd>
          <dd className="pf-readout-meta">
            {result
              ? `${outputLabel}${meta ? ` ${meta.outputWidth} × ${meta.outputHeight}` : ''}`
              : ' '}
          </dd>
        </div>
      </dl>
    </section>
  );
}
