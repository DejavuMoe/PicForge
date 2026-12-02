import { animationEngine } from './animation/engine';
import { createHeicImageEngine } from './heicImageEngine';
import { isHeic } from './motion/heicDecode';
/**
 * Lazy singleton WorkerPool for the compression pipeline.
 *
 * The pool is created on first encode. Abort helpers no-op when no pool exists
 * so store tests and pre-enqueue cancel/remove do not construct Workers.
 */

import { WorkerPool, createCompatImageEngine, createImageProcessor } from '@pic-forge/worker';

let pool: WorkerPool | null = null;

export function getPool(): WorkerPool {
  if (!pool) pool = new WorkerPool();
  return pool;
}

export function abortFileProcessing(id: string): void {
  pool?.abortTask(id);
}

export function abortAllProcessing(): void {
  pool?.abortAll();
}

export function setPoolForTests(next: WorkerPool | null): void {
  if (pool && pool !== next) {
    pool.destroy();
  }
  pool = next;
}

// Session lifetime.
const browserDecoded = createImageProcessor(createCompatImageEngine(getPool), animationEngine);
const heicEngine = createHeicImageEngine(getPool);

/** HEIC goes to its own decoder; everything else to the animation/Compat router. */
export const imageProcessor: Pick<typeof browserDecoded, 'process'> = {
  async process(request, signal) {
    signal?.throwIfAborted();
    return (await isHeic(request.source))
      ? heicEngine.process(request, signal)
      : browserDecoded.process(request, signal);
  },
};
