/**
 * Compression detail: the selected image judged against its result.
 *
 * One `StageView` decides what the stage shows; until the visitor picks one, the
 * default follows the result (split for same-size, side by side when resized, the
 * slider on phones). Both comparisons share zoom and pan. View controls sit above the
 * stage and never on the image.
 */

import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { FiAlertTriangle } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { TextButton } from '../../../components/ui/Button';
import { PHONE_QUERY, toggleFullscreen, useMediaQuery } from '../../../components/ui/media';
import { useFileStore } from '../../../stores/fileStore';
import { useSettingsStore } from '../../../stores/settingsStore';
import type { ImageFile } from '../../../types';
import { isResultExportable } from '../../../utils/exportManifest';
import { compressionRatio, formatFileSize } from '../../../utils/fileUtils';
import { PREVIEW_TEST_IDS } from '../../../utils/previewLayers';
import { resolveStageView, type StageView } from '../../../utils/previewUtils';
import {
  SideBySideCompareView,
  SingleImageView,
  SliderCompareView,
  type ImageMeta,
} from './CompareViews';
import { errorMessage } from './errorMessage';
import { usePreviewViewport } from './usePreviewViewport';
import { ViewBar } from './ViewBar';

/** The processing state, shown above the stage rather than over the image. */
function StageNotice({ file, hasResult }: { file: ImageFile; hasResult: boolean }) {
  const { t } = useTranslation();
  switch (file.status) {
    case 'error':
      return (
        <div className="pf-notice is-error" role="alert">
          <FiAlertTriangle aria-hidden />
          <p>{errorMessage(file, t)}</p>
          <TextButton onClick={() => useFileStore.getState().retryFile(file.id)}>
            {t('tooltips.retryImage')}
          </TextButton>
          {file.error && !file.error.startsWith('Animation: ') && (
            <details>
              <summary>{t('workbench.errorDetails')}</summary>
              <p>{file.error}</p>
            </details>
          )}
        </div>
      );
    case 'cancelled':
      return (
        <div className="pf-notice" role="status">
          <p>{t('status.cancelled')}</p>
          <TextButton onClick={() => useFileStore.getState().retryFile(file.id)}>
            {t('tooltips.retryImage')}
          </TextButton>
        </div>
      );
    case 'pending':
    case 'processing':
      if (hasResult) return null;
      return (
        <div className="pf-notice" role="status">
          <span className="pf-spinner" aria-hidden />
          <p>
            {file.result
              ? t('workbench.updating')
              : file.status === 'processing'
                ? `${t('preview.compressing')} ${file.progress}%`
                : t('status.pending')}
          </p>
        </div>
      );
    case 'done':
      return null;
    default: {
      const unreachable: never = file.status;
      return unreachable;
    }
  }
}

export function Preview({ file }: { file: ImageFile }) {
  const { t } = useTranslation();
  const globalSettings = useSettingsStore((s) => s.settings);
  const isMobile = useMediaQuery(PHONE_QUERY);
  const stageRef = useRef<HTMLDivElement>(null);
  // The visitor's explicit view; it carries across files while they review a batch.
  const [chosenView, setChosenView] = useState<StageView | null>(null);
  const {
    containerRef,
    viewport,
    sliderPos,
    setSliderPos,
    isInteracting,
    setZoomLevel,
    resetViewport,
    handleInspectPointerDown,
    handleSliderComparePointerDown,
  } = usePreviewViewport({
    fileId: file.id,
    outputWidth: file.outputMeta?.outputWidth,
    outputHeight: file.outputMeta?.outputHeight,
  });

  const hasResult = isResultExportable(file, globalSettings);
  const meta = file.outputMeta;
  const view = resolveStageView(chosenView, {
    hasResult,
    hasDimensionChange:
      !!meta &&
      (meta.originalWidth !== meta.outputWidth || meta.originalHeight !== meta.outputHeight),
    isMobile,
  });

  const originalMeta = useMemo<ImageMeta>(
    () => ({
      label: t('preview.original'),
      src: file.previewUrl,
      size: formatFileSize(file.originalSize),
      dimensions: meta ? `${meta.originalWidth} × ${meta.originalHeight}` : undefined,
    }),
    [file.previewUrl, file.originalSize, meta, t],
  );
  const outputMeta = useMemo<ImageMeta | null>(() => {
    if (!file.result || !hasResult) return null;
    return {
      label: t('preview.compressed'),
      src: file.result.previewUrl,
      size: formatFileSize(file.result.size),
      dimensions: meta ? `${meta.outputWidth} × ${meta.outputHeight}` : undefined,
      ratio: compressionRatio(file.originalSize, file.result.size),
    };
  }, [file.result, file.originalSize, hasResult, meta, t]);

  // The fitted-image geometry the mat labels use; the result view reads the output size.
  const shown = view === 'result' && meta ? 'output' : 'original';
  const aspect = (width?: number, height?: number) =>
    width && height ? width / Math.max(1, height) : 1.5;
  const stageStyle = {
    '--preview-pan-x': `${viewport.panX}px`,
    '--preview-pan-y': `${viewport.panY}px`,
    '--preview-zoom': `${viewport.zoom}`,
    '--pf-source-width': `${(shown === 'output' ? meta?.outputWidth : meta?.originalWidth) ?? 100000}px`,
    '--pf-source-aspect':
      shown === 'output'
        ? aspect(meta?.outputWidth, meta?.outputHeight)
        : aspect(meta?.originalWidth, meta?.originalHeight),
    '--pf-result-width': `${meta?.outputWidth ?? meta?.originalWidth ?? 100000}px`,
    '--pf-result-aspect': aspect(meta?.outputWidth, meta?.outputHeight),
    // Phones size the stage to the source, so switching views never moves the page.
    '--pf-stage-aspect': aspect(meta?.originalWidth, meta?.originalHeight),
    cursor: viewport.zoom > 1 ? 'grab' : view === 'slider' ? 'col-resize' : 'zoom-in',
    touchAction: viewport.zoom > 1 ? 'none' : 'pan-y',
  } as CSSProperties;

  return (
    <div className="pf-preview" data-view={view}>
      <StageNotice file={file} hasResult={hasResult} />
      <div ref={stageRef} className="pf-viewer">
        <ViewBar
          view={view}
          hasResult={hasResult}
          zoom={viewport.zoom}
          showFullscreen
          onView={setChosenView}
          onSetZoom={setZoomLevel}
          onResetZoom={resetViewport}
          onFullscreen={() => toggleFullscreen(stageRef.current)}
        />
        <div
          ref={containerRef}
          data-testid={PREVIEW_TEST_IDS.viewport}
          className="pf-preview-viewport pf-stage-scope"
          data-zoomed={viewport.zoom > 1}
          style={stageStyle}
        >
          {view === 'sideBySide' && outputMeta ? (
            <SideBySideCompareView
              original={originalMeta}
              output={outputMeta}
              isPanning={isInteracting}
              onPointerDown={handleInspectPointerDown}
            />
          ) : view === 'slider' && outputMeta ? (
            <SliderCompareView
              original={originalMeta}
              output={outputMeta}
              sliderPos={sliderPos}
              onSliderChange={setSliderPos}
              isPanning={isInteracting}
              onPointerDown={handleSliderComparePointerDown}
            />
          ) : (
            <SingleImageView
              image={view === 'result' && outputMeta ? outputMeta : originalMeta}
              isPanning={isInteracting}
              onPointerDown={handleInspectPointerDown}
            />
          )}
        </div>
      </div>
    </div>
  );
}
