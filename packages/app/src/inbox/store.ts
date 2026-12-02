/**
 * The inbox behind the board: a core session plus what only the interface
 * knows about each item (its kind, a preview, whether it has its own format).
 *
 * The batch recipe applies to every image that has no format of its own;
 * changing it re-queues those items through the session, which abandons any
 * attempt already in flight.
 */

import { useSyncExternalStore } from 'react';
import type { OutputFormat } from '@pic-forge/codecs';
import type { JobResult, Operation } from '@pic-forge/core/job';
import { getMainPipelineConcurrency } from '@pic-forge/core/processingGuards';
import { createSession, type SessionItem } from '@pic-forge/core/session';
import { classifyFiles, type InboxKind } from './classify';

export interface Recipe {
  format: OutputFormat;
  quality: number;
  /** Output size as a percentage of the source; 100 keeps the original size. */
  scale: number;
  /** Longest side in pixels, never enlarging; replaces `scale` when set. */
  maxSide: number | null;
  /** Largest acceptable output per image in bytes, or `null` for no limit. */
  targetBytes: number | null;
  /** Exif carried into compressed images. */
  metadata: 'none' | 'withoutLocation' | 'all';
}

export interface InboxItem extends SessionItem {
  kind: InboxKind;
  name: string;
  /** Total size of the source files. */
  bytes: number;
  /** A source the browser can show directly, when there is one. */
  preview?: string;
  /** Set when this image does not follow the batch format. */
  custom?: OutputFormat;
  /** A Live Photo with both halves: what it becomes. */
  live?: 'files' | 'motion';
  /**
   * What to show: the result, or, while new settings are being applied, the
   * previous one, so the board does not blank out on every change.
   */
  shown?: JobResult;
  /** `shown` belongs to earlier settings; it is not offered for download. */
  stale: boolean;
}

interface Meta {
  kind: InboxKind;
  name: string;
  bytes: number;
  preview?: string;
  custom?: OutputFormat;
  live?: 'files' | 'motion';
  last?: JobResult;
}

export interface InboxState {
  items: readonly InboxItem[];
  recipe: Recipe;
  /** Files of the last addition that nothing here can process. */
  rejected: number;
}

const SHOWABLE = /\.(jpe?g|a?png|webp|avif|gif|bmp|svg)$/i;

const session = createSession({ concurrency: getMainPipelineConcurrency(), settleMs: 300 });
const meta = new Map<string, Meta>();
const listeners = new Set<() => void>();
let recipe: Recipe = {
  format: 'mozjpeg',
  quality: 75,
  scale: 100,
  maxSide: null,
  targetBytes: null,
  metadata: 'none',
};
let rejected = 0;
let state: InboxState = { items: [], recipe, rejected };

function publish(): void {
  state = {
    items: session.items().flatMap((item) => {
      const extra = meta.get(item.id);
      if (!extra) return [];
      if (item.result) extra.last = item.result;
      else if (item.state === 'error' || item.state === 'cancelled') delete extra.last;
      const { last, ...rest } = extra;
      return [{ ...item, ...rest, shown: item.result ?? last, stale: !item.result && !!last }];
    }),
    recipe,
    rejected,
  };
  for (const listener of [...listeners]) listener();
}
session.subscribe(publish);

function operationFor(kind: InboxKind, format: OutputFormat): Operation {
  if (kind === 'motion') return { type: 'motion.extract' };
  if (kind === 'live') return { type: 'live.convert' };
  return {
    type: 'compress',
    settings: {
      outputFormat: format,
      quality: recipe.quality,
      resize: {
        enabled: recipe.maxSide !== null || recipe.scale < 100,
        mode: recipe.maxSide === null ? 'percentage' : 'absolute',
        percentage: recipe.scale,
        maxWidth: recipe.maxSide ?? 1920,
        maxHeight: recipe.maxSide ?? 1080,
        method: 'contain',
      },
    },
    ...(recipe.metadata === 'none' ? {} : { keepMetadata: recipe.metadata }),
    // A lossless format has no quality to lower, so a byte limit cannot apply to it.
    ...(recipe.targetBytes && format !== 'oxipng' ? { targetBytes: recipe.targetBytes } : {}),
  };
}

/** A bad input fails the same way every time; anything else may succeed on a retry. */
export const retryable = (item: SessionItem) =>
  item.state === 'cancelled' || (item.state === 'error' && item.error?.class !== 'input');

export const inbox = {
  async add(files: readonly File[]): Promise<void> {
    const classified = await classifyFiles(files);
    rejected = classified.rejected;
    for (const entry of classified.entries) {
      const shown = entry.inputs.find((file) => SHOWABLE.test(file.name));
      const id = session.add(entry.inputs, operationFor(entry.kind, recipe.format));
      meta.set(id, {
        kind: entry.kind,
        name: entry.name,
        bytes: entry.inputs.reduce((sum, file) => sum + file.size, 0),
        preview: shown && URL.createObjectURL(shown),
        ...(entry.kind === 'live' && entry.inputs.length === 2 ? { live: 'files' as const } : {}),
      });
    }
    publish();
  },

  setRecipe(patch: Partial<Recipe>): void {
    recipe = { ...recipe, ...patch };
    for (const [id, extra] of meta) {
      if (extra.kind !== 'image') continue;
      // A format-only change leaves images with their own format untouched.
      if (extra.custom && Object.keys(patch).every((key) => key === 'format')) continue;
      session.setOperation(id, operationFor('image', extra.custom ?? recipe.format));
    }
    publish();
  },

  /** Give one image its own format, or `null` to follow the batch again. */
  setCustom(id: string, format: OutputFormat | null): void {
    const extra = meta.get(id);
    if (!extra || extra.kind !== 'image') return;
    if (format) extra.custom = format;
    else delete extra.custom;
    session.setOperation(id, operationFor('image', extra.custom ?? recipe.format));
    publish();
  },

  /** Forget the count of unsupported files once it has been shown. */
  dismissRejected(): void {
    if (!rejected) return;
    rejected = 0;
    publish();
  },

  /** Choose what a paired Live Photo becomes: two files, or one Motion Photo. */
  setLive(id: string, live: 'files' | 'motion'): void {
    const extra = meta.get(id);
    if (!extra?.live || extra.live === live) return;
    extra.live = live;
    session.setOperation(id, { type: live === 'motion' ? 'live.motion' : 'live.convert' });
    publish();
  },

  retry: (id: string) => session.retry(id),

  /** Run again everything that was cancelled or failed for a reason a retry can fix. */
  retryAll(): void {
    for (const item of session.items()) if (retryable(item)) session.retry(item.id);
  },
  cancelAll: () => session.cancelAll(),

  remove(id: string): void {
    const extra = meta.get(id);
    if (extra?.preview) URL.revokeObjectURL(extra.preview);
    meta.delete(id);
    session.remove(id);
  },

  /** Empty the inbox. */
  clear(): void {
    for (const extra of meta.values()) if (extra.preview) URL.revokeObjectURL(extra.preview);
    meta.clear();
    session.clear();
  },

  prioritize: (id: string | null) => session.prioritize(id),

  /** The current state, for callers outside React. */
  snapshot: (): InboxState => state,
  /** Resolves once nothing is waiting or running. */
  idle: () => session.idle(),
};

export function useInbox(): InboxState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
