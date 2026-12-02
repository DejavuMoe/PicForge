/**
 * Auto-compress runtime: debounce, bounded concurrency, cancel/retry, and
 * task-epoch checks around engine execution and store write-back.
 *
 * Scheduling: up to getMainPipelineConcurrency() tasks run at once, each after
 * reserving its estimated peak memory in the page-wide budget, so small images
 * use every encoder Worker while large ones run alone. The selected image is
 * taken first, including when a settings change requeues it mid-batch.
 *
 * The React hook is a thin subscriber around this controller.
 */

import {
  CompressError,
  compressImage,
  defaultCompressDeps,
  type CompressDeps,
} from '@pic-forge/core/compress';
import type { CompressSettings } from '@pic-forge/codecs';
import { useFileStore } from '../stores/fileStore';
import { useSettingsStore } from '../stores/settingsStore';
import type { ImageFile } from '../types';
import { getEffectiveSettings, getSettingsHash } from '../utils/settingsUtils';
import {
  classifyImageError,
  getMainPipelineConcurrency,
  isPermanentImageError,
} from '@pic-forge/core/processingGuards';
import { abortAllProcessing } from '@pic-forge/core/processingPool';

export const AUTO_COMPRESS_DEBOUNCE_MS = 300;
const MAX_RETRIES = 2;

export interface AutoCompressDeps extends CompressDeps {
  getMainPipelineConcurrency: typeof getMainPipelineConcurrency;
  isPermanentImageError: typeof isPermanentImageError;
  debounceMs: number;
  maxRetries: number;
}

const defaultDeps: AutoCompressDeps = {
  ...defaultCompressDeps,
  getMainPipelineConcurrency,
  isPermanentImageError,
  debounceMs: AUTO_COMPRESS_DEBOUNCE_MS,
  maxRetries: MAX_RETRIES,
};

export function isAutoCompressCandidate(
  file: ImageFile,
  retryCount: Map<string, number>,
  maxRetries: number,
  isPermanent: (error?: string) => boolean,
): boolean {
  if (file.status === 'pending') return true;
  if (file.status === 'cancelled' || file.status === 'done' || file.status === 'processing') {
    return false;
  }
  if (file.status === 'error') {
    const permanent = file.errorClass ? file.errorClass !== 'runtime' : isPermanent(file.error);
    if (permanent) return false;
    const count = retryCount.get(file.id) ?? 0;
    return count < maxRetries;
  }
  return false;
}

export function isTaskCurrent(fileId: string, epoch: number, settingsHash?: string): boolean {
  const file = useFileStore.getState().getFile(fileId);
  if (!file) return false;
  if ((file.taskEpoch ?? 0) !== epoch) return false;
  if (file.status === 'cancelled') return false;
  if (settingsHash !== undefined) {
    const currentHash = getSettingsHash(
      getEffectiveSettings(file, useSettingsStore.getState().settings),
    );
    if (currentHash !== settingsHash) return false;
  }
  return true;
}

export function createAutoCompressController(partialDeps: Partial<AutoCompressDeps> = {}) {
  const deps = { ...defaultDeps, ...partialDeps };
  const retryCount = new Map<string, number>();
  /** Files whose task is running in this controller, across overlapping runs. */
  const inFlight = new Set<string>();
  /**
   * Pending files a run skipped because a stale task for them was still in flight
   * (for example Cancel all, then Retry before the old decode finished). They are
   * rescheduled when that task ends, because a stale task writes nothing back.
   */
  const deferred = new Set<string>();
  let priorityId: string | null = null;
  let processing = false;
  let needsReprocess = false;
  let runGeneration = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  function clearDebounce() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  function setError(id: string, error: string, errorClass: ImageFile['errorClass']) {
    useFileStore.getState().updateFile(id, { status: 'error', progress: 0, error, errorClass });
  }

  async function processQueued(
    id: string,
    batchGeneration: number,
    started: Map<string, number>,
  ): Promise<void> {
    const current = useFileStore.getState().getFile(id);
    if (!current || (current.status !== 'pending' && current.status !== 'error')) return;

    const settings: CompressSettings = getEffectiveSettings(
      current,
      useSettingsStore.getState().settings,
    );
    const settingsHash = getSettingsHash(settings);
    const epoch = current.taskEpoch ?? 0;
    started.set(id, epoch);
    inFlight.add(id);

    // The task is abandoned as soon as it stops being the file's current one: a
    // newer epoch, changed settings, cancellation, removal or a superseded run.
    const isCurrent = () => isTaskCurrent(id, epoch, settingsHash);
    const abort = new AbortController();
    const watch = () => {
      if (batchGeneration !== runGeneration || !isCurrent()) abort.abort();
    };
    const unsubscribe = [useFileStore.subscribe(watch), useSettingsStore.subscribe(watch)];

    try {
      const result = await compressImage(
        {
          id,
          file: current.file,
          settings,
          signal: abort.signal,
          onProgress: (progress) => {
            if (!isCurrent()) return;
            useFileStore.getState().updateFile(id, { status: 'processing', progress });
          },
        },
        deps,
      );
      if (batchGeneration !== runGeneration || !isCurrent()) return;
      useFileStore.getState().updateFile(id, {
        status: 'done',
        progress: 100,
        lastProcessedSettingsHash: settingsHash,
        result: {
          blob: result.blob,
          size: result.size,
          previewUrl: URL.createObjectURL(result.blob),
        },
        outputMeta: {
          originalWidth: result.originalWidth,
          originalHeight: result.originalHeight,
          outputWidth: result.width,
          outputHeight: result.height,
          settingsHash,
        },
      });
      retryCount.delete(id);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof CompressError) {
        if (error.rejected) retryCount.set(id, deps.maxRetries);
        setError(id, error.message, error.errorClass);
      } else if (error instanceof Error && error.name === 'AbortError') {
        useFileStore.getState().updateFile(id, {
          status: 'cancelled',
          progress: 0,
          error: undefined,
          errorClass: undefined,
        });
      } else {
        const message = error instanceof Error ? error.message : String(error);
        setError(id, message, classifyImageError(message));
      }
    } finally {
      for (const stop of unsubscribe) stop();
      inFlight.delete(id);
      if (deferred.delete(id)) schedule();
    }
  }

  async function processAllPending(batchGeneration: number): Promise<void> {
    const queue = useFileStore
      .getState()
      .files.filter((file) => {
        if (batchGeneration !== runGeneration) return false;
        if (
          !isAutoCompressCandidate(file, retryCount, deps.maxRetries, deps.isPermanentImageError)
        ) {
          return false;
        }
        if (file.status === 'error') {
          retryCount.set(file.id, (retryCount.get(file.id) ?? 0) + 1);
        }
        return true;
      })
      .map((file) => file.id);

    if (queue.length === 0) return;
    const started = new Map<string, number>();

    // The selected file goes first. It may also re-enter once a settings change has
    // given it a new epoch, instead of waiting for the rest of this batch.
    const next = (): string | undefined => {
      const selected = priorityId ? useFileStore.getState().getFile(priorityId) : undefined;
      if (
        selected &&
        selected.status === 'pending' &&
        started.get(selected.id) !== (selected.taskEpoch ?? 0)
      ) {
        if (!inFlight.has(selected.id)) {
          const index = queue.indexOf(selected.id);
          if (index !== -1) queue.splice(index, 1);
          return selected.id;
        }
        deferred.add(selected.id);
      }
      while (queue.length > 0) {
        const id = queue.shift()!;
        if (!inFlight.has(id)) return id;
        deferred.add(id);
      }
      return undefined;
    };

    const runner = async () => {
      for (let id = next(); id !== undefined; id = next()) {
        if (batchGeneration !== runGeneration) return;
        await processQueued(id, batchGeneration, started);
      }
    };
    const limit = Math.max(1, Math.floor(deps.getMainPipelineConcurrency()));
    await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, runner));
  }

  async function run(): Promise<void> {
    const gen = ++runGeneration;
    processing = true;
    needsReprocess = false;

    await processAllPending(gen);

    if (gen !== runGeneration) return;

    processing = false;
    if (needsReprocess) {
      needsReprocess = false;
      await run();
    }
  }

  function schedule(): void {
    const pendingFiles = useFileStore
      .getState()
      .files.filter((file) =>
        isAutoCompressCandidate(file, retryCount, deps.maxRetries, deps.isPermanentImageError),
      );
    if (pendingFiles.length === 0) return;

    if (processing) {
      needsReprocess = true;
      return;
    }

    clearDebounce();
    debounceTimer = setTimeout(() => {
      void run();
    }, deps.debounceMs);
  }

  function abortAll(): void {
    runGeneration += 1;
    processing = false;
    needsReprocess = false;
    clearDebounce();
    useFileStore.getState().cancelIncompleteFiles();
    abortAllProcessing();
  }

  return {
    schedule,
    abortAll,
    clearDebounce,
    /** Prefer this file (the one the user is viewing) when choosing the next task. */
    setPriority: (id: string | null) => {
      priorityId = id;
    },
    processAllPending: () => processAllPending(runGeneration),
    run,
    retryCount,
    isProcessing: () => processing,
  };
}
