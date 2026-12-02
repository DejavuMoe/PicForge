import { describe, expect, it } from 'vitest';
import { groupMedia } from '@pic-forge/core/motion/media';
import { itemGlyph, itemKindKey, itemStatusKey, summarizeMotionBatch } from './jobs';

const file = (name: string) => new File([new Uint8Array(4)], name);

describe('itemKindKey', () => {
  it('names a pair, a lone still and a lone video', () => {
    const [pair] = groupMedia([file('IMG_1.HEIC'), file('IMG_1.MOV')], false);
    const [still] = groupMedia([file('IMG_2.HEIC')], false);
    const [video] = groupMedia([file('IMG_3.MOV')], false);
    expect(itemKindKey(pair)).toBe('motion.pair');
    expect(itemKindKey(still)).toBe('motion.still');
    expect(itemKindKey(video)).toBe('motion.video');
  });

  it('does not call an unsupported sidecar a video', () => {
    const items = groupMedia([file('IMG_1.HEIC'), file('IMG_1.MOV'), file('IMG_1.AAE')], false);
    const sidecar = items.find((item) => item.issue === 'unsupported')!;
    expect(itemKindKey(sidecar)).toBeUndefined();
    expect(itemGlyph(sidecar)).toBe('error');
    expect(itemStatusKey(sidecar)).toBe('motion.error');
  });
});

describe('summarizeMotionBatch', () => {
  const items = groupMedia([file('A.jpg'), file('B.jpg'), file('C.jpg')], true);
  const [a, b, c] = items;
  const output = { image: new Blob(['x']) };

  it('is ready before anything ran and unlocked', () => {
    const batch = summarizeMotionBatch(items, {}, 'idle');
    expect(batch).toMatchObject({ stage: 'ready', done: 0, pending: 3, failed: 0, locked: false });
  });

  it('reports running work with the live item counted towards progress', () => {
    const batch = summarizeMotionBatch(
      items,
      { [a.id]: { status: 'done', output }, [b.id]: { status: 'processing', progress: 50 } },
      'running',
    );
    expect(batch.stage).toBe('running');
    expect(batch.locked).toBe(true);
    expect(batch.progress).toBeCloseTo(0.5);
  });

  it('separates a partial batch from a complete one', () => {
    const partial = summarizeMotionBatch(
      items,
      {
        [a.id]: { status: 'done', output },
        [b.id]: { status: 'error', error: 'engineFailed' },
        [c.id]: { status: 'error', error: 'cancelled' },
      },
      'idle',
    );
    // A cancelled item is retryable but is not a failure.
    expect(partial).toMatchObject({
      stage: 'partial',
      done: 1,
      pending: 2,
      failed: 1,
      locked: true,
    });
    const done = Object.fromEntries(
      items.map((item) => [item.id, { status: 'done', output } as const]),
    );
    expect(summarizeMotionBatch(items, done, 'idle').stage).toBe('complete');
  });

  it('is blocked when nothing is convertible, and complete despite issues once the rest is done', () => {
    const issues = groupMedia([file('IMG_1.HEIC'), file('IMG_1.AAE')], false).filter(
      (item) => item.issue,
    );
    expect(summarizeMotionBatch(issues, {}, 'idle').stage).toBe('blocked');
    const mixed = groupMedia([file('IMG_2.HEIC'), file('IMG_2.AAE')], false);
    const convertible = mixed.find((item) => !item.issue)!;
    const batch = summarizeMotionBatch(
      mixed,
      { [convertible.id]: { status: 'done', output } },
      'idle',
    );
    expect(batch).toMatchObject({ stage: 'complete', failed: 1 });
  });

  it('lets exporting take precedence and keeps the queue locked', () => {
    const done = Object.fromEntries(
      items.map((item) => [item.id, { status: 'done', output } as const]),
    );
    expect(summarizeMotionBatch(items, done, 'exporting')).toMatchObject({
      stage: 'exporting',
      locked: true,
    });
  });
});
