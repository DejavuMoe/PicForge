import { FiAlertTriangle, FiArrowRight } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Detail } from '../../components/workbench/Detail';
import type { MediaItem } from '@pic-forge/core/motion/media';
import { itemError, itemOutput, itemProgress, thumbSource, type Job } from './jobs';
import { OutputPreview } from './OutputPreview';
import { Thumbnail } from './Thumbnail';

/** Source files and the format each becomes; none when the item cannot convert. */
function routesOf(item: MediaItem, android: boolean): Array<[File, string]> {
  if (item.issue) return [];
  if (android) return item.image ? [[item.image, 'JPG + MP4']] : [];
  return [
    ...(item.image ? [[item.image, 'JPG'] as [File, string]] : []),
    ...(item.video ? [[item.video, 'MP4'] as [File, string]] : []),
  ];
}

/** One item in the shared detail stage, with its original output/player behavior. */
export function MotionViewer({
  android,
  item,
  job,
  index,
  total,
  active,
  returnTo,
  canRetry,
  retryDisabled,
  onRetry,
  onPrev,
  onNext,
  onClose,
}: {
  android: boolean;
  item: MediaItem;
  job?: Job;
  index: number;
  total: number;
  active: boolean;
  returnTo: HTMLElement | null;
  canRetry: boolean;
  retryDisabled: boolean;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const error = itemError(item, job);
  const output = itemOutput(job);
  const progress = itemProgress(job);
  return (
    <Detail
      title={item.name}
      index={index}
      total={total}
      onPrev={onPrev}
      onNext={onNext}
      onClose={onClose}
      returnTo={returnTo}
    >
      {output ? (
        <OutputPreview key={item.id} output={output} name={item.name} active={active} />
      ) : (
        <div className="pf-motion-waiting pf-stage-scope">
          <Thumbnail blob={thumbSource(item, job)} large />
          {error ? (
            <div
              className={error === 'cancelled' ? 'pf-notice' : 'pf-notice is-error'}
              role={error === 'cancelled' ? 'status' : 'alert'}
            >
              {error !== 'cancelled' && <FiAlertTriangle aria-hidden />}
              <p>
                {t(`motion.errors.${error}`, { defaultValue: t('motion.errors.engineFailed') })}
              </p>
              {canRetry && (
                <Button size="sm" disabled={retryDisabled} onClick={onRetry}>
                  {t('workbench.retryUnfinished')}
                </Button>
              )}
            </div>
          ) : (
            <p className="pf-motion-state" role="status">
              {progress !== undefined ? (
                <>
                  <span className="pf-spinner" aria-hidden />
                  {t('motion.processing')} {Math.round(progress)}%
                </>
              ) : (
                t('motion.queued')
              )}
            </p>
          )}
          <ul className="pf-routes">
            {routesOf(item, android).map(([file, format]) => (
              <li key={file.name}>
                <span>{file.name}</span>
                <FiArrowRight aria-hidden />
                <span className="pf-sr-only">→</span>
                <strong>{format}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Detail>
  );
}
