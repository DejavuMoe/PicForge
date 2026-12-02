/** Image-compression workspace; shared navigation and file routing live in App. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from '../../components/shell/ErrorBoundary';
import { StateCard } from '../../components/ui/StateCard';
import { Detail } from '../../components/workbench/Detail';
import { ImportPrompt } from '../../components/workbench/ImportPrompt';
import { Workspace } from '../../components/workbench/Workspace';
import { useAutoCompress } from '../../hooks/useAutoCompress';
import { useInbox } from '../../hooks/useInbox';
import { useImageNavigation, showImage, forgetImage } from '../../hooks/useImageNavigation';
import { useFileStore } from '../../stores/fileStore';
import { getMissingBrowserFeatures } from '../../utils/browserSupport';
import { isSupportedImage } from '../../utils/fileUtils';
import { CompressionPanel } from './CompressionPanel';
import { CompressionGallery } from './CompressionGallery';
import { Preview } from './preview/Preview';

export default function CompressionWorkspace({
  active,
  incoming,
  onIncomingTaken,
}: {
  active: boolean;
  incoming?: File[];
  onIncomingTaken?: () => void;
}) {
  const { t } = useTranslation();
  const files = useFileStore((s) => s.files);
  const addFiles = useFileStore((s) => s.addFiles);
  const openId = useImageNavigation(active);
  const [rejected, setRejected] = useState(false);
  const [missingFeatures] = useState(() => getMissingBrowserFeatures());
  const input = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const openIndex = files.findIndex((file) => file.id === openId);
  const openFile = files[openIndex] ?? null;
  const { abortAll } = useAutoCompress(openFile?.id ?? files[0]?.id ?? null);
  useEffect(() => {
    if (openId && !openFile) forgetImage();
  }, [openId, openFile]);
  const addChecked = useCallback(
    (incomingFiles: File[]) => {
      if (!incomingFiles.length) return;
      const supported = incomingFiles.filter(isSupportedImage);
      if (supported.length) addFiles(supported);
      setRejected(!supported.length);
    },
    [addFiles],
  );
  useInbox(incoming, onIncomingTaken, addChecked);
  useEffect(() => {
    if (!active || missingFeatures.length) return;
    const paste = (event: ClipboardEvent) => {
      const pasted = Array.from(event.clipboardData?.items ?? [])
        .filter((item) => item.kind === 'file')
        .map((item) => item.getAsFile())
        .filter((file): file is File => !!file);
      if (!pasted.length) return;
      event.preventDefault();
      addChecked(pasted);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [active, addChecked, missingFeatures.length]);
  const browse = () => input.current?.click();
  if (missingFeatures.length)
    return (
      <main className="pf-empty-workspace" data-testid="app-main">
        <StateCard
          testId="unsupported-browser"
          title={t('compat.unsupportedTitle')}
          body={t('compat.unsupportedBody')}
          detail={t('compat.missingFeatures', { features: missingFeatures.join(', ') })}
        />
      </main>
    );
  return (
    <ErrorBoundary>
      <div className="pf-app" data-testid="app-root">
        <input
          ref={input}
          hidden
          type="file"
          multiple
          accept="image/*"
          data-testid="add-file-input"
          onChange={(event) => {
            addChecked(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
        <Workspace
          title={t('workbench.imageCount', { count: files.length })}
          onAdd={browse}
          notice={rejected && t('toast.unsupported')}
          gallery={
            <CompressionGallery
              onOpen={(file, element) => {
                returnTo.current = element;
                showImage(file.id);
              }}
            />
          }
          detail={
            openFile && (
              <Detail
                title={openFile.file.name}
                index={openIndex}
                total={files.length}
                returnTo={returnTo.current}
                onPrev={() => showImage(files[openIndex - 1]?.id ?? openFile.id)}
                onNext={() => showImage(files[openIndex + 1]?.id ?? openFile.id)}
                onClose={() => history.back()}
              >
                <Preview file={openFile} />
              </Detail>
            )
          }
          panel={
            <CompressionPanel key={openFile?.id ?? 'batch'} file={openFile} onCancel={abortAll} />
          }
          empty={
            !files.length && (
              <ImportPrompt tool="compression" onChoose={browse}>
                {rejected && (
                  <p className="pf-field-error" role="status">
                    {t('toast.unsupported')}
                  </p>
                )}
              </ImportPrompt>
            )
          }
        />
      </div>
    </ErrorBoundary>
  );
}
