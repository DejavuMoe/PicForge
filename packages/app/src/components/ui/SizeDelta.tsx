import { formatSizeChange } from '../../utils/fileUtils';

export type SizeTrend = 'smaller' | 'larger' | 'same';

export function sizeTrend(savingPercent: number): SizeTrend {
  return savingPercent > 0 ? 'smaller' : savingPercent < 0 ? 'larger' : 'same';
}

/**
 * A measured size change as a signed percentage ("−41%"). Fern marks a saving, alert a
 * larger file; colour is never the only signal because the sign is always shown.
 */
export function SizeDelta({
  saving,
  label,
  className,
}: {
  saving: number;
  /** Replaces the compact figure with a sentence, e.g. "41% smaller". */
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={className ? `pf-delta ${className}` : 'pf-delta'}
      data-trend={sizeTrend(saving)}
    >
      {label ?? formatSizeChange(saving)}
    </span>
  );
}
