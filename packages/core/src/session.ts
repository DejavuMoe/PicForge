/**
 * A session is the queue behind an inbox: items, each one operation over its
 * input files, run through `runJob` with bounded concurrency.
 *
 * Rules carried over from the compression scheduler:
 * - The prioritized item (the one being viewed) runs first.
 * - Each attempt belongs to an epoch. Changing an item's operation, cancelling,
 *   retrying or removing it starts a new epoch and aborts the attempt in flight;
 *   an attempt from an older epoch never publishes a result, an error or progress.
 * - Only `runtime` failures are retried automatically, a bounded number of times.
 *   `input` failures stay; `settings` and `timeout` failures run again when the
 *   operation changes or on an explicit retry.
 * - Cancellation is a state of its own, never a failure, and never retried.
 *
 * Memory is bounded inside the engines by the page-wide budget. This layer bounds
 * how many jobs are in flight, and runs media conversions one at a time.
 */

import { JobError, runJob, type JobErrorClass, type JobResult, type Operation } from './job';

export type ItemState = 'queued' | 'running' | 'done' | 'error' | 'cancelled';

/** An immutable snapshot; a change replaces the object. */
export interface SessionItem {
  readonly id: string;
  readonly inputs: readonly File[];
  readonly operation: Operation;
  readonly state: ItemState;
  /** Share of the current attempt finished, 0 to 1. */
  readonly progress: number;
  /** Present only in `done`, and always produced by the current operation. */
  readonly result?: JobResult;
  /** Present only in `error`. */
  readonly error?: { readonly code: string; readonly class: JobErrorClass };
}

export interface SessionOptions {
  run?: typeof runJob;
  /** Jobs in flight at once. Media conversions additionally run one at a time. */
  concurrency?: number;
  /** Automatic retries of a `runtime` failure. */
  maxRetries?: number;
  /** Quiet time after an operation change before the item runs, for slider drags. */
  settleMs?: number;
}

interface Entry {
  item: SessionItem;
  epoch: number;
  retries: number;
  readyAt: number;
  controller?: AbortController;
}

/** Conversions that load FFmpeg or a video pipeline; byte-level operations are light. */
const isHeavy = (operation: Operation) =>
  operation.type === 'live.convert' || operation.type === 'live.motion';

export function createSession(options: SessionOptions = {}) {
  const run = options.run ?? runJob;
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? 1));
  const maxRetries = options.maxRetries ?? 2;
  const settleMs = options.settleMs ?? 0;

  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  const idleWaiters: (() => void)[] = [];
  let snapshot: readonly SessionItem[] = [];
  let priority: string | null = null;
  let nextId = 0;
  let inFlight = 0;
  let heavyInFlight = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function publish(): void {
    snapshot = [...entries.values()].map((entry) => entry.item);
    for (const listener of [...listeners]) listener();
    if (inFlight === 0 && !snapshot.some((item) => item.state === 'queued'))
      for (const resolve of idleWaiters.splice(0)) resolve();
  }

  /** Replace an item's snapshot; `result` and `error` are dropped unless given. */
  function set(entry: Entry, change: Partial<SessionItem>): void {
    const { id, inputs, operation, state, progress } = entry.item;
    entry.item = { id, inputs, operation, state, progress, ...change };
  }

  /** End the current epoch: abort its attempt and make its outcome unpublishable. */
  function supersede(entry: Entry): void {
    entry.epoch += 1;
    entry.controller?.abort();
    entry.controller = undefined;
  }

  function queue(entry: Entry, change: Partial<SessionItem> = {}, settle = false): void {
    supersede(entry);
    entry.retries = 0;
    entry.readyAt = settle ? Date.now() + settleMs : 0;
    set(entry, { ...change, state: 'queued', progress: 0 });
  }

  function runnable(entry: Entry | undefined, now: number): entry is Entry {
    return (
      !!entry &&
      entry.item.state === 'queued' &&
      entry.readyAt <= now &&
      !(isHeavy(entry.item.operation) && heavyInFlight > 0)
    );
  }

  function pump(): void {
    clearTimeout(timer);
    timer = undefined;
    const now = Date.now();
    while (inFlight < concurrency) {
      const preferred = priority ? entries.get(priority) : undefined;
      const next = runnable(preferred, now)
        ? preferred
        : [...entries.values()].find((entry) => runnable(entry, now));
      if (!next) break;
      start(next);
    }
    // Wake up when the earliest settling item becomes runnable.
    let wake = Infinity;
    for (const entry of entries.values())
      if (entry.item.state === 'queued' && entry.readyAt > now)
        wake = Math.min(wake, entry.readyAt);
    if (wake !== Infinity) timer = setTimeout(pump, wake - now);
  }

  function start(entry: Entry): void {
    const { id, inputs, operation } = entry.item;
    const epoch = entry.epoch;
    const heavy = isHeavy(operation);
    const controller = new AbortController();
    const current = () => entries.get(id) === entry && entry.epoch === epoch;
    entry.controller = controller;
    inFlight += 1;
    if (heavy) heavyInFlight += 1;
    set(entry, { state: 'running', progress: 0 });

    void run(
      { operation, inputs },
      {
        signal: controller.signal,
        onProgress: (ratio) => {
          if (!current() || ratio <= entry.item.progress) return;
          set(entry, { progress: ratio });
          publish();
        },
      },
    )
      .then(
        (result) => {
          if (current()) set(entry, { state: 'done', progress: 1, result });
        },
        (error: unknown) => {
          if (!current()) return;
          if (error instanceof Error && error.name === 'AbortError') {
            set(entry, { state: 'cancelled', progress: 0 });
            return;
          }
          const failure =
            error instanceof JobError
              ? { code: error.code, class: error.class }
              : { code: 'engineFailed', class: 'runtime' as const };
          if (failure.class === 'runtime' && entry.retries < maxRetries) {
            entry.retries += 1;
            entry.epoch += 1;
            set(entry, { state: 'queued', progress: 0 });
          } else {
            set(entry, { state: 'error', progress: 0, error: failure });
          }
        },
      )
      .finally(() => {
        if (entry.controller === controller) entry.controller = undefined;
        inFlight -= 1;
        if (heavy) heavyInFlight -= 1;
        pump();
        publish();
      });
  }

  function change(id: string, apply: (entry: Entry) => void): void {
    const entry = entries.get(id);
    if (!entry) return;
    apply(entry);
    pump();
    publish();
  }

  return {
    /** The items in insertion order. The array is replaced whenever anything changes. */
    items: (): readonly SessionItem[] => snapshot,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    add(inputs: readonly File[], operation: Operation): string {
      const id = `item-${(nextId += 1)}`;
      entries.set(id, {
        item: { id, inputs, operation, state: 'queued', progress: 0 },
        epoch: 0,
        retries: 0,
        readyAt: 0,
      });
      pump();
      publish();
      return id;
    },

    /** Run the item again with a new operation; any attempt in flight is abandoned. */
    setOperation(id: string, operation: Operation): void {
      change(id, (entry) => queue(entry, { operation }, true));
    },

    /** Run a failed or cancelled item again. */
    retry(id: string): void {
      change(id, (entry) => {
        if (entry.item.state === 'error' || entry.item.state === 'cancelled') queue(entry);
      });
    },

    cancel(id: string): void {
      change(id, (entry) => {
        if (entry.item.state !== 'queued' && entry.item.state !== 'running') return;
        supersede(entry);
        set(entry, { state: 'cancelled', progress: 0 });
      });
    },

    cancelAll(): void {
      for (const entry of entries.values()) {
        if (entry.item.state !== 'queued' && entry.item.state !== 'running') continue;
        supersede(entry);
        set(entry, { state: 'cancelled', progress: 0 });
      }
      pump();
      publish();
    },

    remove(id: string): void {
      change(id, (entry) => {
        supersede(entry);
        entries.delete(id);
        if (priority === id) priority = null;
      });
    },

    clear(): void {
      for (const entry of entries.values()) supersede(entry);
      entries.clear();
      priority = null;
      pump();
      publish();
    },

    /** Prefer this item (the one being viewed) when choosing what runs next. */
    prioritize(id: string | null): void {
      priority = id;
    },

    /** Resolves once nothing is queued or running. */
    idle(): Promise<void> {
      if (inFlight === 0 && !snapshot.some((item) => item.state === 'queued'))
        return Promise.resolve();
      return new Promise((resolve) => idleWaiters.push(resolve));
    },
  };
}

export type Session = ReturnType<typeof createSession>;
