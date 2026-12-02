import { saveAs } from 'file-saver';
import { useEffect, useState } from 'react';
import { FiDownload, FiImage } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';
import { PhotoPreview, StillFallback } from '../../components/media/PhotoPreview';
import { VideoPlayer } from '../../components/media/VideoPlayer';
import { Button } from '../../components/ui/Button';
import type { MediaOutput } from '@pic-forge/core/motion/media';
import { formatFileSize } from '../../utils/fileUtils';
import { useBlobUrl } from './useBlobUrl';

/** One converted file: its kind, format and real size, and its own download. */
function OutputCaption({ blob, name, image }: { blob: Blob; name: string; image: boolean }) {
  const { t } = useTranslation();
  return (
    <figcaption className="pf-output-caption">
      <span className="pf-output-kind">{t(image ? 'workbench.photo' : 'workbench.video')}</span>
      <span className="pf-output-size">
        {image ? 'JPG' : 'MP4'}, {formatFileSize(blob.size)}
      </span>
      <Button
        size="sm"
        icon={<FiDownload aria-hidden />}
        onClick={() => saveAs(blob, `${name}.${image ? 'jpg' : 'mp4'}`)}
      >
        {t(image ? 'workbench.downloadJpg' : 'workbench.downloadMp4')}
      </Button>
    </figcaption>
  );
}

/** The converted pair side by side (stacked on phones), each with its own download. */
export function OutputPreview({
  output,
  name,
  active = true,
}: {
  output: MediaOutput;
  name: string;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const image = useBlobUrl(output.image);
  const video = useBlobUrl(output.video);
  const [previewFailed, setPreviewFailed] = useState(false);
  useEffect(() => setPreviewFailed(false), [output.video]);
  return (
    <div className="pf-motion-output">
      {output.image && (
        <figure className="pf-motion-media-pane" data-kind="image">
          {image ? (
            <PhotoPreview
              key={image}
              src={image}
              label={`${name} — ${t('workbench.photo')}`}
              active={active}
            />
          ) : (
            <div className="pf-motion-media-frame" />
          )}
          <OutputCaption blob={output.image} name={name} image />
        </figure>
      )}
      {output.video && (
        <figure className="pf-motion-media-pane" data-kind="video">
          {previewFailed && image ? (
            <StillFallback
              key={image}
              src={image}
              label={name}
              note={t('motion.previewUnavailable')}
              active={active}
            />
          ) : (
            <div className="pf-motion-media-frame">
              {video && !previewFailed ? (
                <VideoPlayer
                  key={video}
                  src={video}
                  poster={image}
                  label={`${name} — ${t('workbench.video')}`}
                  active={active}
                  onError={() => setPreviewFailed(true)}
                />
              ) : (
                <FiImage className="pf-media-placeholder" aria-hidden />
              )}
              {previewFailed && (
                <p className="pf-motion-preview-note" role="status">
                  {t('motion.previewUnavailable')}
                </p>
              )}
            </div>
          )}
          <OutputCaption blob={output.video} name={name} image={false} />
        </figure>
      )}
    </div>
  );
}
