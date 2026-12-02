import { describe, expect, it } from 'vitest';
import { defaultStageView, resolveStageView } from './previewUtils';

const desktop = { hasResult: true, hasDimensionChange: false, isMobile: false };

describe('defaultStageView', () => {
  it('shows the original before a result exists', () => {
    expect(defaultStageView({ ...desktop, hasResult: false })).toBe('original');
  });

  it('splits same-size results and puts resized results side by side', () => {
    expect(defaultStageView(desktop)).toBe('slider');
    expect(defaultStageView({ ...desktop, hasDimensionChange: true })).toBe('sideBySide');
  });

  it('keeps the full-size slider on phones', () => {
    expect(defaultStageView({ ...desktop, hasDimensionChange: true, isMobile: true })).toBe(
      'slider',
    );
  });
});

describe('resolveStageView', () => {
  it('follows the default until the visitor chooses', () => {
    expect(resolveStageView(null, desktop)).toBe('slider');
    expect(resolveStageView('result', desktop)).toBe('result');
  });

  it('never offers a comparison without a result, whatever was chosen', () => {
    for (const chosen of ['slider', 'sideBySide', 'result', 'original', null] as const)
      expect(resolveStageView(chosen, { ...desktop, hasResult: false })).toBe('original');
  });
});
