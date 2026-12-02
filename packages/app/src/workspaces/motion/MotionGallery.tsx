import { FiCheck } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { Grid, Tile, type TileState } from '../../components/workbench/Grid';
import type { MediaItem } from '@pic-forge/core/motion/media';
import { formatFileSize } from '../../utils/fileUtils';
import {
  itemError,
  itemKindKey,
  itemOutput,
  itemProgress,
  itemSourceBytes,
  thumbSource,
  type Job,
} from './jobs';
import { Thumbnail } from './Thumbnail';

function cardState(item: MediaItem, job?: Job): TileState {
  const error = itemError(item, job);
  if (error === 'cancelled') return 'cancelled';
  if (error) return 'failed';
  if (itemProgress(job) !== undefined) return 'working';
  return itemOutput(job) ? 'done' : 'queued';
}

/** The media batch: each item's still, what it is, and what it became. */
export function MotionGallery({
  android,
  items,
  jobs,
  onOpen,
}: {
  android: boolean;
  items: MediaItem[];
  jobs: Record<string, Job>;
  onOpen: (id: string, element: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  return (
    <Grid testId="motion-list">
      {items.map((item) => {
        const job = jobs[item.id];
        const state = cardState(item, job);
        const output = itemOutput(job);
        const error = itemError(item, job);
        const kind = itemKindKey(item);
        return (
          <Tile
            key={item.id}
            id={item.id}
            name={item.name}
            state={state}
            progress={itemProgress(job)}
            onOpen={(element) => onOpen(item.id, element)}
            picture={<Thumbnail blob={thumbSource(item, job)} />}
            mark={output && <FiCheck className="pf-tile-check" aria-hidden />}
            meta={
              state === 'failed' ? (
                <span>
                  {t(`motion.errors.${error}`, { defaultValue: t('motion.errors.engineFailed') })}
                </span>
              ) : output ? (
                [
                  output.image && `JPG ${formatFileSize(output.image.size)}`,
                  output.video && `MP4 ${formatFileSize(output.video.size)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              ) : state === 'working' ? (
                `${Math.round(itemProgress(job) ?? 0)}%`
              ) : state === 'cancelled' ? (
                t('status.cancelled')
              ) : (
                [android ? null : kind && t(kind), formatFileSize(itemSourceBytes(item))]
                  .filter(Boolean)
                  .join(' · ')
              )
            }
          />
        );
      })}
    </Grid>
  );
}
