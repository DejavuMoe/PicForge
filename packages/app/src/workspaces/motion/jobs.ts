import type { MediaItem, MediaOutput } from '@pic-forge/core/motion/media';
import type { GlyphStatus } from '../../components/ui/StatusGlyph';

/**
 * One conversion attempt for an item. A job exists only once processing started; an
 * item without one is queued. Each state carries exactly the data it can have.
 * Cancellation is recorded as the error key `cancelled`, not as a failure.
 */
export type Job =
  | { status: 'processing'; progress: number }
  | { status: 'done'; output: MediaOutput }
  | { status: 'error'; error: string };

/** What the workspace is doing as a whole. Running and exporting exclude each other. */
export type MotionActivity = 'idle' | 'running' | 'exporting';

/** A batch-level message: a rejected addition or a failed ZIP. */
export type MotionNotice = 'batchLimit' | 'exportFailed';

/**
 * The batch as the action bar presents it.
 * - `ready`: nothing converted yet and something to convert.
 * - `blocked`: every item has a grouping issue; only clearing helps.
 * - `running` / `exporting`: work in progress.
 * - `partial`: some results exist and some items can still be retried.
 * - `complete`: every convertible item has a result.
 */
export type MotionBatchStage =
  'ready' | 'blocked' | 'running' | 'exporting' | 'partial' | 'complete';

export interface MotionBatch {
  stage: MotionBatchStage;
  total: number;
  done: number;
  failed: number;
  /** Convertible items without a result: queued, failed or cancelled. */
  pending: number;
  /** No files can be added: work is running or results would be mixed with new input. */
  locked: boolean;
  /** Share of the batch finished, counting the live item's progress. */
  progress: number;
}

export function summarizeMotionBatch(
  items: readonly MediaItem[],
  jobs: Readonly<Record<string, Job>>,
  activity: MotionActivity,
): MotionBatch {
  let done = 0;
  let failed = 0;
  let pending = 0;
  let live = 0;
  for (const item of items) {
    const job = jobs[item.id];
    if (job?.status === 'done') done += 1;
    else if (!item.issue) pending += 1;
    if (item.issue || (job?.status === 'error' && job.error !== 'cancelled')) failed += 1;
    if (job?.status === 'processing') live = job.progress / 100;
  }
  const total = items.length;
  const stage: MotionBatchStage =
    activity !== 'idle'
      ? activity
      : done > 0
        ? pending > 0
          ? 'partial'
          : 'complete'
        : pending > 0
          ? 'ready'
          : 'blocked';
  return {
    stage,
    total,
    done,
    failed,
    pending,
    locked: activity !== 'idle' || done > 0,
    progress: total ? Math.min(1, (done + live) / total) : 0,
  };
}

/** Grouping issues and job errors share one key space; cancellation is not a failure. */
export function itemError(item: MediaItem, job?: Job): string | undefined {
  return item.issue ?? (job?.status === 'error' ? job.error : undefined);
}

export function itemOutput(job?: Job): MediaOutput | undefined {
  return job?.status === 'done' ? job.output : undefined;
}

export function itemProgress(job?: Job): number | undefined {
  return job?.status === 'processing' ? job.progress : undefined;
}

export function itemGlyph(item: MediaItem, job?: Job): GlyphStatus {
  const error = itemError(item, job);
  if (error === 'cancelled') return 'cancelled';
  if (error) return 'error';
  return job?.status === 'processing' ? 'processing' : job?.status === 'done' ? 'done' : 'pending';
}

/** Label key for an item's state, shared by the list row and the detail view. */
export function itemStatusKey(item: MediaItem, job?: Job): string {
  const error = itemError(item, job);
  if (error) return error === 'cancelled' ? 'status.cancelled' : 'motion.error';
  return `motion.${job?.status ?? 'queued'}`;
}

/** Label key for what a Live Photo item holds; none for a file that is neither half. */
export function itemKindKey(item: MediaItem): string | undefined {
  if (item.image && item.video) return 'motion.pair';
  if (item.image) return 'motion.still';
  if (item.video) return 'motion.video';
  return undefined;
}

/** Bytes of the source files an item was made from. */
export function itemSourceBytes(item: MediaItem): number {
  return (item.image?.size ?? 0) + (item.video?.size ?? 0);
}

/** A still to show for an item before (or instead of) its converted output. */
export function thumbSource(item: MediaItem, job?: Job): Blob | undefined {
  return (
    itemOutput(job)?.image ??
    (item.image && /\.jpe?g$/i.test(item.image.name) ? item.image : undefined)
  );
}
