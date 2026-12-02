import { useRef, useState } from 'react';
import { FiDownload, FiTrash2 } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import type { CompressSettings } from '@pic-forge/codecs';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SizeDelta } from '../../components/ui/SizeDelta';
import { Switch } from '../../components/ui/Switch';
import { Panel } from '../../components/workbench/Panel';
import { useFileStore } from '../../stores/fileStore';
import { useSettingsStore } from '../../stores/settingsStore';
import type { ImageFile } from '../../types';
import {
  createExportManifest,
  createZipName,
  getOutputName,
  isResultExportable,
} from '../../utils/exportManifest';
import { formatFileSize } from '../../utils/fileUtils';
import { applyPresetSettings, cloneSettings } from '../../utils/settingsUtils';
import { summarizeCompressionBatch, type ExportState } from './batch';
import { ResultSummary } from './inspector/ResultSummary';
import { PresetList, SettingsFields } from './inspector/SettingsFields';

/** Snapshot the files and settings before any async import or ZIP work. */
async function exportResults(files: ImageFile[], settings: CompressSettings) {
  const { saveAs } = await import('file-saver');
  if (files.length === 1) {
    saveAs(files[0].result!.blob, getOutputName(files[0], settings));
    return;
  }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const date = new Date();
  const manifest = createExportManifest(files, settings, __APP_VERSION__, date);
  for (const entry of manifest.files) {
    const file = files.find((item) => item.id === entry.sourceId);
    if (file?.result) zip.file(entry.outputName, file.result.blob);
  }
  zip.file('picforge-manifest.json', JSON.stringify(manifest, null, 2));
  saveAs(await zip.generateAsync({ type: 'blob' }), createZipName(date));
}

export function CompressionPanel({
  file,
  onCancel,
}: {
  file: ImageFile | null;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const files = useFileStore((state) => state.files);
  const global = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.updateSettings);
  const replace = useSettingsStore((state) => state.replaceSettings);
  const reset = useSettingsStore((state) => state.resetToDefaults);
  const store = useFileStore.getState;
  const [exportState, setExportState] = useState<ExportState>('idle');
  const packing = useRef(false);
  const [confirm, setConfirm] = useState<'clear' | 'reset' | null>(null);
  const custom = file?.settingsMode === 'custom' ? file.customSettings : undefined;
  const settings = custom ?? global;
  const batch = summarizeCompressionBatch(file ? [file] : files, global);
  const download = async () => {
    if (packing.current) return;
    const currentSettings = cloneSettings(useSettingsStore.getState().settings);
    const current = store().files.filter(
      (item) => (!file || item.id === file.id) && isResultExportable(item, currentSettings),
    );
    if (!current.length) return;
    packing.current = true;
    setExportState('packing');
    try {
      await exportResults(current, currentSettings);
      setExportState('idle');
    } catch (error) {
      console.error('Failed to export results:', error);
      setExportState('failed');
    } finally {
      packing.current = false;
    }
  };
  const retryable = (file ? [file] : files).filter(
    (item) => item.status === 'error' || item.status === 'cancelled',
  );
  const status = batch.working
    ? t('dock.working', { done: batch.finished, total: batch.total })
    : batch.exportable.length
      ? formatFileSize(batch.resultBytes)
      : t('workbench.notReady');
  return (
    <>
      <Panel
        summary={
          <>
            <strong>{status}</strong>
            {batch.exportable.length > 0 && <SizeDelta saving={batch.saving} />}
          </>
        }
        action={
          <Button
            block
            variant="primary"
            size="lg"
            icon={<FiDownload aria-hidden />}
            className={file ? 'pf-download-current' : 'pf-export-button'}
            disabled={!batch.exportable.length || exportState === 'packing'}
            onClick={download}
          >
            {exportState === 'packing'
              ? t('actions.packing')
              : file
                ? t('workbench.downloadCurrent')
                : t('workbench.downloadAll', { count: batch.exportable.length })}
          </Button>
        }
      >
        <div className="pf-panel-heading">
          {t(file ? 'workbench.thisImage' : 'workbench.allImages')}
        </div>
        {file ? (
          <ResultSummary file={file} />
        ) : (
          <section className="pf-batch-readout" aria-label={t('workbench.result')}>
            {batch.exportable.length > 0 ? (
              <>
                <SizeDelta className="pf-readout-delta" saving={batch.saving} />
                <p>
                  {formatFileSize(batch.sourceBytes)} <span aria-hidden>→</span>{' '}
                  <strong>{formatFileSize(batch.resultBytes)}</strong>
                </p>
                <div className="pf-byte-bar" aria-hidden>
                  <span
                    style={{
                      width: `${Math.min(100, (batch.resultBytes / Math.max(1, batch.sourceBytes)) * 100)}%`,
                    }}
                  />
                </div>
              </>
            ) : (
              <p className="pf-readout-pending">
                {t(batch.working ? 'preview.compressing' : 'workbench.notReady')}
              </p>
            )}
            {batch.exportable.length < batch.total && (
              <p className="pf-field-hint">
                {t('workbench.completedCount', {
                  done: batch.exportable.length,
                  total: batch.total,
                })}
              </p>
            )}
          </section>
        )}
        {batch.working && (
          <div className="pf-panel-progress" role="status">
            <span className="pf-spinner" aria-hidden />
            <span>{t('dock.working', { done: batch.finished, total: batch.total })}</span>
            <Button variant="quiet" onClick={file ? () => store().cancelFile(file.id) : onCancel}>
              {t('workbench.cancelProcessing')}
            </Button>
          </div>
        )}
        {retryable.length > 0 && (
          <div className="pf-panel-retry">
            <p className="pf-field-error">
              {t(batch.failed ? 'progress.failed' : 'workbench.cancelledCount', {
                count: batch.failed || retryable.length,
              })}
            </p>
            <Button onClick={() => retryable.forEach((item) => store().retryFile(item.id))}>
              {t('workbench.retryUnfinished')}
            </Button>
          </div>
        )}
        {exportState === 'failed' && (
          <p className="pf-field-error" role="alert">
            {t('motion.errors.exportFailed')}
          </p>
        )}
        {file ? (
          <div className="pf-settings-scope">
            <div className="pf-field-row">
              <span className="pf-field-label">{t('viewer.ownSettings')}</span>
              <Switch
                checked={!!custom}
                label={t('viewer.ownSettings')}
                onChange={(on) =>
                  on
                    ? store().setFileCustomSettings(file.id, cloneSettings(global))
                    : store().resetFileToGlobal(file.id, global)
                }
              />
            </div>
            <p className="pf-field-hint">
              {t(custom ? 'workbench.customHint' : 'workbench.followsGlobal')}
            </p>
          </div>
        ) : (
          <p className="pf-scope-hint pf-field-hint">{t('workbench.globalHint')}</p>
        )}
        <fieldset disabled={!!file && !custom} className="pf-form">
          <PresetList
            settings={settings}
            onApply={(preset) =>
              file
                ? store().setFileCustomSettings(
                    file.id,
                    applyPresetSettings(settings, preset.settings),
                  )
                : replace(applyPresetSettings(settings, preset.settings))
            }
          />
          <SettingsFields
            settings={settings}
            updateSettings={
              file ? (partial) => store().updateFileCustomSettings(file.id, partial) : update
            }
            idPrefix={file ? `pf-file-${file.id}` : 'pf-batch'}
          />
        </fieldset>
        <div className="pf-panel-secondary">
          {file ? (
            <Button
              variant="quiet"
              icon={<FiTrash2 aria-hidden />}
              onClick={() => store().removeFile(file.id)}
            >
              {t('tooltips.removeImage')}
            </Button>
          ) : (
            <>
              <Button variant="quiet" onClick={() => setConfirm('reset')}>
                {t('actions.resetDefaults')}
              </Button>
              <Button
                variant="quiet"
                disabled={exportState === 'packing'}
                onClick={() => setConfirm('clear')}
              >
                {t('actions.clearAll')}
              </Button>
            </>
          )}
        </div>
      </Panel>
      {confirm && (
        <ConfirmDialog
          danger={confirm === 'clear'}
          title={t(confirm === 'clear' ? 'dialog.clearTitle' : 'dialog.resetTitle')}
          body={t(confirm === 'clear' ? 'dialog.clearBody' : 'workbench.resetBody')}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            if (confirm === 'clear') store().clearAll();
            else reset();
            setConfirm(null);
          }}
        />
      )}
    </>
  );
}
