import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./motion/processor', () => ({ processMedia: vi.fn() }));
vi.mock('./compress', () => ({ CompressError: class extends Error {}, compressImage: vi.fn() }));

const { JobError } = await import('./job');
const { createSession } = await import('./session');
type Job = import('./job').Job;
type JobResult = import('./job').JobResult;
type RunOptions = import('./job').RunOptions;
type Operation = import('./job').Operation;

interface Call {
  job: Job;
  options: RunOptions;
  resolve: (result?: JobResult) => void;
  reject: (error: unknown) => void;
}

/** A `run` whose attempts are finished by the test. */
function harness() {
  const calls: Call[] = [];
  const run = (job: Job, options: RunOptions = {}) =>
    new Promise<JobResult>((resolve, reject) => {
      calls.push({
        job,
        options,
        resolve: (result = { outputs: [], diagnostics: {} }) => resolve(result),
        reject,
      });
    });
  return { calls, run };
}

const file = (name: string) => new File(['x'], name);
const compress = (quality = 75): Operation => ({ type: 'compress', settings: { quality } });
const convert: Operation = { type: 'live.convert' };
/** Let settled promises and their `finally` handlers run. */
const flush = async () => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
};
const names = (calls: Call[]) => calls.map((call) => call.job.inputs[0].name);

afterEach(() => vi.useRealTimers());

describe('session', () => {
  it('runs up to the concurrency limit in order, taking the prioritized item first', async () => {
    const { calls, run } = harness();
    const session = createSession({ run, concurrency: 2 });
    session.add([file('a')], compress());
    session.add([file('b')], compress());
    session.add([file('c')], compress());
    const d = session.add([file('d')], compress());
    expect(names(calls)).toEqual(['a', 'b']);
    expect(session.items().map((item) => item.state)).toEqual([
      'running',
      'running',
      'queued',
      'queued',
    ]);

    session.prioritize(d);
    calls[0].resolve();
    await flush();
    expect(names(calls)).toEqual(['a', 'b', 'd']);
    expect(session.items()[0].state).toBe('done');

    calls[1].resolve();
    calls[2].resolve();
    await flush();
    calls[3].resolve();
    await session.idle();
    expect(session.items().every((item) => item.state === 'done')).toBe(true);
  });

  it('runs media conversions one at a time without holding back compression', async () => {
    const { calls, run } = harness();
    const session = createSession({ run, concurrency: 3 });
    session.add([file('live-1.mov')], convert);
    session.add([file('live-2.mov')], convert);
    session.add([file('photo.png')], compress());
    expect(names(calls)).toEqual(['live-1.mov', 'photo.png']);
    calls[0].resolve();
    await flush();
    expect(names(calls)).toEqual(['live-1.mov', 'photo.png', 'live-2.mov']);
  });

  it('abandons the attempt in flight when the operation changes', async () => {
    const { calls, run } = harness();
    const session = createSession({ run });
    const id = session.add([file('a')], compress(75));
    calls[0].options.onProgress?.(0.5);
    expect(session.items()[0].progress).toBe(0.5);

    session.setOperation(id, compress(40));
    expect(calls[0].options.signal?.aborted).toBe(true);
    // Late progress and a late result from the old attempt are not published.
    calls[0].options.onProgress?.(0.9);
    calls[0].resolve({ outputs: [], diagnostics: { stale: 'yes' } });
    await flush();
    expect(session.items()[0]).toMatchObject({ state: 'running', progress: 0 });
    expect(session.items()[0].result).toBeUndefined();
    expect(calls[1].job.operation).toEqual(compress(40));

    calls[1].resolve({ outputs: [], diagnostics: { fresh: 'yes' } });
    await session.idle();
    expect(session.items()[0]).toMatchObject({
      state: 'done',
      progress: 1,
      result: { diagnostics: { fresh: 'yes' } },
    });
  });

  it('waits for the settle time after an operation change', async () => {
    vi.useFakeTimers();
    const { calls, run } = harness();
    const session = createSession({ run, settleMs: 300 });
    const id = session.add([file('a')], compress(75));
    expect(calls).toHaveLength(1);
    session.setOperation(id, compress(60));
    // The abandoned attempt keeps its slot until the engine actually stops.
    calls[0].reject(new DOMException('Cancelled', 'AbortError'));
    await flush();
    vi.advanceTimersByTime(200);
    session.setOperation(id, compress(50));
    vi.advanceTimersByTime(299);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].job.operation).toEqual(compress(50));
  });

  it('retries runtime failures a bounded number of times and nothing else', async () => {
    const { calls, run } = harness();
    const session = createSession({ run, maxRetries: 2 });
    session.add([file('flaky')], compress());
    for (const attempt of [0, 1, 2]) {
      expect(calls).toHaveLength(attempt + 1);
      calls[attempt].reject(new JobError('engineFailed'));
      await flush();
    }
    expect(calls).toHaveLength(3);
    expect(session.items()[0]).toMatchObject({
      state: 'error',
      error: { code: 'engineFailed', class: 'runtime' },
    });

    const bad = session.add([file('huge')], compress());
    calls[3].reject(new JobError('imageLimit'));
    await session.idle();
    expect(calls).toHaveLength(4);
    expect(session.items()[1].error).toEqual({ code: 'imageLimit', class: 'input' });

    // A settings failure runs again once the operation changes, with fresh retries.
    const target = session.add([file('wide')], compress());
    calls[4].reject(new JobError('resizeTarget'));
    await flush();
    expect(session.items()[2].state).toBe('error');
    session.setOperation(target, compress(50));
    expect(calls).toHaveLength(6);
    calls[5].resolve();
    await session.idle();
    expect(session.items()[2].state).toBe('done');
    expect(session.items()[2].error).toBeUndefined();
    expect(session.items()[1].id).toBe(bad);
  });

  it('treats an unclassified rejection as a retryable engine failure', async () => {
    const { calls, run } = harness();
    const session = createSession({ run, maxRetries: 0 });
    session.add([file('a')], compress());
    calls[0].reject(new TypeError('boom'));
    await session.idle();
    expect(session.items()[0].error).toEqual({ code: 'engineFailed', class: 'runtime' });
  });

  it('records cancellation as its own state and runs again only on retry', async () => {
    const { calls, run } = harness();
    const session = createSession({ run, concurrency: 1 });
    const a = session.add([file('a')], compress());
    const b = session.add([file('b')], compress());
    session.cancelAll();
    expect(calls[0].options.signal?.aborted).toBe(true);
    expect(session.items().map((item) => item.state)).toEqual(['cancelled', 'cancelled']);

    // The aborted engine rejects late; the item stays cancelled and is not retried.
    calls[0].reject(new DOMException('Cancelled', 'AbortError'));
    await session.idle();
    expect(calls).toHaveLength(1);
    expect(session.items()[0].state).toBe('cancelled');
    expect(session.items()[0].error).toBeUndefined();

    session.retry(b);
    expect(names(calls)).toEqual(['a', 'b']);
    session.cancel(b);
    session.retry(a);
    session.retry(b);
    calls[1].reject(new DOMException('Cancelled', 'AbortError'));
    await flush();
    calls.slice(2).forEach((call) => call.resolve());
    await flush();
    calls.slice(3).forEach((call) => call.resolve());
    await session.idle();
    expect(session.items().map((item) => item.state)).toEqual(['done', 'done']);
  });

  it('drops removed items, including one in flight', async () => {
    const { calls, run } = harness();
    const session = createSession({ run });
    const a = session.add([file('a')], compress());
    session.add([file('b')], compress());
    session.remove(a);
    expect(calls[0].options.signal?.aborted).toBe(true);
    expect(session.items().map((item) => item.inputs[0].name)).toEqual(['b']);
    calls[0].resolve();
    await flush();
    expect(names(calls)).toEqual(['a', 'b']);
    session.clear();
    expect(session.items()).toEqual([]);
    calls[1].resolve();
    await session.idle();
    expect(session.items()).toEqual([]);
  });

  it('notifies subscribers with replaced snapshots', async () => {
    const { calls, run } = harness();
    const session = createSession({ run });
    const seen: (readonly unknown[])[] = [];
    const unsubscribe = session.subscribe(() => seen.push(session.items()));
    session.add([file('a')], compress());
    const before = session.items();
    calls[0].options.onProgress?.(0.25);
    expect(session.items()).not.toBe(before);
    expect(before[0].progress).toBe(0);
    calls[0].resolve();
    await session.idle();
    unsubscribe();
    const count = seen.length;
    session.clear();
    expect(seen).toHaveLength(count);
    expect(new Set(seen).size).toBe(count);
  });
});
