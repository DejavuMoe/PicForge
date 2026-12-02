/**
 * What the compression stage shows. One value replaces the former pair of a view
 * and a compare mode, so a pressed key and the rendered stage can never disagree.
 */
export type StageView = 'original' | 'slider' | 'sideBySide' | 'result';

interface StageContext {
  hasResult: boolean;
  hasDimensionChange: boolean;
  isMobile: boolean;
}

/**
 * Same-size results open in the split slider for a quick quality check; resized results
 * open side by side on wider screens. Phones keep the full-size slider.
 */
export function defaultStageView({
  hasResult,
  hasDimensionChange,
  isMobile,
}: StageContext): StageView {
  if (!hasResult) return 'original';
  if (isMobile) return 'slider';
  return hasDimensionChange ? 'sideBySide' : 'slider';
}

/**
 * The view to render: the visitor's explicit choice once there is a result to compare,
 * otherwise the default. Without a result only the original exists.
 */
export function resolveStageView(chosen: StageView | null, context: StageContext): StageView {
  if (!context.hasResult) return 'original';
  return chosen ?? defaultStageView(context);
}
