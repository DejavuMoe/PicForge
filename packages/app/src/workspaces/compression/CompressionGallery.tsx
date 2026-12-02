import { FiRefreshCw, FiX } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { IconButton } from '../../components/ui/IconButton';
import { SizeDelta } from '../../components/ui/SizeDelta';
import { Grid, Tile } from '../../components/workbench/Grid';
import { useFileStore } from '../../stores/fileStore';
import { useSettingsStore } from '../../stores/settingsStore';
import type { ImageFile } from '../../types';
import { isResultExportable } from '../../utils/exportManifest';
import { compressionRatio, formatFileSize } from '../../utils/fileUtils';
import { errorMessage } from './preview/errorMessage';

function cardState(file: ImageFile, exportable: boolean) {
  if (exportable) return 'done';
  switch (file.status) {
    case 'processing':
      return 'working';
    case 'error':
      return 'failed';
    case 'cancelled':
      return 'cancelled';
    case 'pending':
    case 'done':
      // A done file whose settings changed since is waiting for its new result.
      return 'queued';
    default: {
      const unreachable: never = file.status;
      return unreachable;
    }
  }
}

/** Fixed square crops keep every file recognizable, whatever its byte savings. */
export function CompressionGallery({
  onOpen,
}: {
  onOpen: (file: ImageFile, element: HTMLButtonElement) => void;
}) {
  const { t } = useTranslation();
  const files = useFileStore((s) => s.files);
  const settings = useSettingsStore((s) => s.settings);
  return (
    <Grid>
      {files.map((file) => {
        const exportable = isResultExportable(file, settings);
        const result = exportable ? file.result : undefined;
        const state = cardState(file, exportable);
        return (
          <Tile
            key={file.id}
            id={file.id}
            name={file.file.name}
            state={state}
            progress={file.progress}
            onOpen={(element) => onOpen(file, element)}
            picture={
              <img
                src={result?.previewUrl ?? file.previewUrl}
                alt=""
                draggable={false}
                loading="lazy"
                decoding="async"
              />
            }
            mark={result && <SizeDelta saving={compressionRatio(file.originalSize, result.size)} />}
            meta={
              state === 'failed' ? (
                <span>{errorMessage(file, t)}</span>
              ) : result ? (
                <>
                  <span className="pf-tile-source">{formatFileSize(file.originalSize)} → </span>
                  {formatFileSize(result.size)}
                </>
              ) : state === 'working' ? (
                `${file.progress}%`
              ) : state === 'cancelled' ? (
                t('status.cancelled')
              ) : (
                formatFileSize(file.originalSize)
              )
            }
            action={
              state === 'failed' || state === 'cancelled' ? (
                <IconButton
                  size="sm"
                  label={t('tooltips.retryImage')}
                  icon={<FiRefreshCw aria-hidden />}
                  onClick={() => useFileStore.getState().retryFile(file.id)}
                />
              ) : (
                <IconButton
                  size="sm"
                  label={t('tooltips.removeImage')}
                  icon={<FiX aria-hidden />}
                  onClick={() => useFileStore.getState().removeFile(file.id)}
                />
              )
            }
          />
        );
      })}
    </Grid>
  );
}
