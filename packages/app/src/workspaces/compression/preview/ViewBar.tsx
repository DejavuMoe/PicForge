import { FiMaximize, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { IconButton } from '../../../components/ui/IconButton';
import { Select } from '../../../components/ui/Select';
import { PREVIEW_TEST_IDS } from '../../../utils/previewLayers';
import type { StageView } from '../../../utils/previewUtils';

const VIEWS: ReadonlyArray<{ view: StageView; labelKey: string; titleKey?: string }> = [
  { view: 'original', labelKey: 'workbench.original' },
  { view: 'slider', labelKey: 'preview.views.split', titleKey: 'preview.modes.slider' },
  {
    view: 'sideBySide',
    labelKey: 'preview.views.sideBySide',
    titleKey: 'preview.modes.sideBySide',
  },
  { view: 'result', labelKey: 'workbench.result' },
];

/** One switch for what the stage shows, then zoom and fullscreen. It sits above the image. */
export function ViewBar({
  view,
  hasResult,
  zoom,
  showFullscreen,
  onView,
  onSetZoom,
  onResetZoom,
  onFullscreen,
}: {
  view: StageView;
  hasResult: boolean;
  zoom: number;
  showFullscreen: boolean;
  onView: (view: StageView) => void;
  onSetZoom: (zoom: number) => void;
  onResetZoom: () => void;
  onFullscreen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="pf-viewer-bar">
      <div
        className="pf-segmented is-sm pf-view-switch"
        role="group"
        aria-label={t('preview.compareMode')}
        data-testid={PREVIEW_TEST_IDS.toolbarLayer}
      >
        {VIEWS.map((option) => (
          <button
            key={option.view}
            type="button"
            aria-pressed={view === option.view}
            data-tooltip={option.titleKey && t(option.titleKey)}
            disabled={option.view !== 'original' && !hasResult}
            onClick={() => onView(option.view)}
          >
            {t(option.labelKey)}
          </button>
        ))}
      </div>
      <div className="pf-zoom-controls">
        <IconButton
          size="sm"
          label={t('preview.zoomOut')}
          disabled={zoom <= 1}
          icon={<FiZoomOut aria-hidden />}
          onClick={() => onSetZoom(Math.max(1, zoom / 1.5))}
        />
        <ZoomLevel zoom={zoom} onSetZoom={onSetZoom} onResetZoom={onResetZoom} />
        <IconButton
          size="sm"
          label={t('preview.zoomIn')}
          disabled={zoom >= 4}
          icon={<FiZoomIn aria-hidden />}
          onClick={() => onSetZoom(Math.min(4, zoom * 1.5))}
        />
        {showFullscreen && (
          <IconButton
            size="sm"
            label={t('preview.fullscreen')}
            disabled={!document.fullscreenEnabled}
            icon={<FiMaximize aria-hidden />}
            onClick={onFullscreen}
          />
        )}
      </div>
    </div>
  );
}

function ZoomLevel({
  zoom,
  onSetZoom,
  onResetZoom,
}: {
  zoom: number;
  onSetZoom: (zoom: number) => void;
  onResetZoom: () => void;
}) {
  const { t } = useTranslation();
  const levels = [...new Set([1, 1.5, 2, 3, 4, zoom])].sort((a, b) => a - b);
  return (
    <Select
      variant="quiet"
      className="pf-zoom-select"
      aria-label={t('preview.zoomLevel')}
      value={zoom}
      onValueChange={(value) => (Number(value) === 1 ? onResetZoom() : onSetZoom(Number(value)))}
    >
      {levels.map((level) => (
        <option key={level} value={level}>
          {level === 1 ? t('preview.zoom.fit') : `${Math.round(level * 100)}%`}
        </option>
      ))}
    </Select>
  );
}
