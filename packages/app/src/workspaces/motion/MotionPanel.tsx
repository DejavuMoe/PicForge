import type { ReactNode } from 'react';
import { FiDownload } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Panel } from '../../components/workbench/Panel';
import type { MotionBatch } from './jobs';

/** The media batch keeps one primary action in the same place as compression. */
export function MotionPanel({
  android,
  batch,
  scanning,
  settings,
  onRun,
  onCancel,
  onExport,
  onClear,
}: {
  android: boolean;
  batch: MotionBatch;
  scanning: boolean;
  settings: ReactNode;
  onRun: () => void;
  onCancel: () => void;
  onExport: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  let action: ReactNode;
  switch (batch.stage) {
    case 'ready':
      action = (
        <Button block size="lg" variant="primary" disabled={scanning} onClick={onRun}>
          {t(
            batch.failed
              ? 'workbench.retryUnfinished'
              : android
                ? 'workbench.extractFiles'
                : 'motion.start',
          )}
        </Button>
      );
      break;
    case 'blocked':
      action = (
        <Button block size="lg" onClick={onClear}>
          {t('motion.clear')}
        </Button>
      );
      break;
    case 'running':
      action = (
        <Button block size="lg" onClick={onCancel}>
          {t('workbench.cancelProcessing')}
        </Button>
      );
      break;
    case 'partial':
    case 'exporting':
    case 'complete':
      action = (
        <Button
          block
          size="lg"
          variant="primary"
          className="pf-export-button"
          icon={<FiDownload aria-hidden />}
          disabled={batch.stage === 'exporting'}
          onClick={onExport}
        >
          {t(batch.stage === 'exporting' ? 'motion.exporting' : 'workbench.exportCompleted')}
        </Button>
      );
      break;
    default: {
      const unreachable: never = batch.stage;
      throw new Error(`Unknown batch stage ${String(unreachable)}`);
    }
  }
  const status = scanning
    ? t('motion.loading')
    : batch.stage === 'ready'
      ? t('dock.ready', { count: batch.pending })
      : t('motion.count', { done: batch.done, total: batch.total });
  return (
    <Panel label={t('workbench.batchActions')} summary={<strong>{status}</strong>} action={action}>
      <h2 className="pf-panel-heading">{t('workbench.batchActions')}</h2>
      <div className="pf-batch-readout" role="status">
        <p>{status}</p>
        {batch.stage === 'running' && (
          <div className="pf-byte-bar" aria-hidden>
            <span style={{ width: `${batch.progress * 100}%` }} />
          </div>
        )}
        {batch.failed > 0 && (
          <p className="pf-field-error">{t('progress.failed', { count: batch.failed })}</p>
        )}
      </div>
      {settings}
      <div className="pf-panel-secondary">
        {batch.stage === 'partial' && (
          <Button disabled={scanning} onClick={onRun}>
            {t('workbench.retryUnfinished')}
          </Button>
        )}
        {batch.stage !== 'blocked' && (
          <Button
            variant="quiet"
            disabled={batch.stage === 'running' || batch.stage === 'exporting' || scanning}
            onClick={onClear}
          >
            {t('motion.clear')}
          </Button>
        )}
      </div>
    </Panel>
  );
}
