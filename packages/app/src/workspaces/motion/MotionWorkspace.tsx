import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveAs } from 'file-saver';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ImportPrompt } from '../../components/workbench/ImportPrompt';
import { Workspace } from '../../components/workbench/Workspace';
import { useInbox } from '../../hooks/useInbox';
import { useImageNavigation, showImage, forgetImage } from '../../hooks/useImageNavigation';
import { readLivePhotoIdentifier } from '@pic-forge/core/motion/appleIdentifier';
import {
  defaultMotionSettings,
  groupMedia,
  type MediaOutput,
  type MotionSettings,
} from '@pic-forge/core/motion/media';
import { JobError, runJob } from '@pic-forge/core/job';
import {
  itemOutput,
  summarizeMotionBatch,
  type Job,
  type MotionActivity,
  type MotionNotice,
} from './jobs';
import { MotionControls } from './MotionControls';
import { MotionPanel } from './MotionPanel';
import { MotionGallery } from './MotionGallery';
import { MotionViewer } from './MotionViewer';

const MAX_FILES = 100;

export default function MotionWorkspace({
  android,
  active = true,
  incoming,
  onIncomingTaken,
}: {
  android: boolean;
  active?: boolean;
  /** Files routed by the app-level drop handler; taken once. */
  incoming?: File[];
  onIncomingTaken?: () => void;
}) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<File[]>([]);
  const [settings, setSettings] = useState<MotionSettings>(defaultMotionSettings);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [activity, setActivity] = useState<MotionActivity>('idle');
  const [notice, setNotice] = useState<MotionNotice | null>(null);
  const openId = useImageNavigation(active);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // Apple content identifiers read from added iOS files; pairing waits for them.
  const [identifiers, setIdentifiers] = useState<ReadonlyMap<File, string | undefined>>(
    () => new Map(),
  );
  const [scanning, setScanning] = useState(0);
  // The synchronous guard against a second run; `activity` is its rendered mirror.
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Folder drops resolve asynchronously; check limits against the latest queue.
  const filesRef = useRef(files);
  filesRef.current = files;
  const items = groupMedia(files, android, android ? undefined : identifiers);
  const batch = summarizeMotionBatch(items, jobs, activity);
  useEffect(() => () => controller.current?.abort(), []);
  const openIndex = items.findIndex((item) => item.id === openId);
  const opened = items[openIndex];
  useEffect(() => {
    if (openId && !opened) forgetImage();
  }, [openId, opened]);

  // Android results retain file slices; iOS retains newly encoded output in memory.
  const batchMegabytes = android ? 1024 : 256;
  const add = (incoming: File[]) => {
    if (batch.locked || incoming.length === 0) return;
    const queued = filesRef.current;
    if (
      queued.length + incoming.length > MAX_FILES ||
      [...queued, ...incoming].reduce((sum, file) => sum + file.size, 0) >
        batchMegabytes * 1024 * 1024
    ) {
      setNotice('batchLimit');
      return;
    }
    filesRef.current = [...queued, ...incoming];
    setFiles((previous) => [...previous, ...incoming]);
    setJobs({});
    setNotice(null);
    if (android) return;
    setScanning((count) => count + 1);
    void Promise.all(
      incoming.map(async (file) => [file, await readLivePhotoIdentifier(file)] as const),
    )
      .then((entries) =>
        setIdentifiers((previous) => {
          const next = new Map(previous);
          for (const [file, identifier] of entries) next.set(file, identifier);
          return next;
        }),
      )
      .finally(() => setScanning((count) => count - 1));
  };
  useInbox(incoming, onIncomingTaken, add);

  const setJob = (id: string, job: Job) => setJobs((previous) => ({ ...previous, [id]: job }));
  const run = async () => {
    if (controller.current || scanning > 0 || activity !== 'idle') return;
    const current = new AbortController();
    controller.current = current;
    setActivity('running');
    setNotice(null);
    try {
      // One job at a time bounds WASM memory; add concurrency only after device benchmarks.
      for (const item of items) {
        if (current.signal.aborted) break;
        if (item.issue || jobs[item.id]?.status === 'done') continue;
        setJob(item.id, { status: 'processing', progress: 0 });
        try {
          const result = await runJob(
            {
              operation: android ? { type: 'motion.extract' } : { type: 'live.convert', settings },
              inputs: [item.image, item.video].filter((file) => file !== undefined),
            },
            {
              signal: current.signal,
              onProgress: (ratio) => {
                if (!current.signal.aborted)
                  setJob(item.id, { status: 'processing', progress: ratio * 100 });
              },
            },
          );
          current.signal.throwIfAborted();
          const blob = (role: 'still' | 'video') =>
            result.outputs.find((output) => output.role === role)?.blob;
          const output: MediaOutput = { image: blob('still'), video: blob('video') };
          setJob(item.id, { status: 'done', output });
        } catch (error) {
          const key = current.signal.aborted
            ? 'cancelled'
            : error instanceof JobError
              ? error.code
              : 'engineFailed';
          if (!current.signal.aborted) console.warn(`[PicForge] ${item.name} failed`, error);
          setJob(item.id, { status: 'error', error: key });
        }
      }
    } finally {
      controller.current = null;
      setActivity('idle');
    }
  };

  const exportZip = async () => {
    if (activity !== 'idle') return;
    setActivity('exporting');
    setNotice(null);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const manifest: object[] = [];
      items.forEach((item, index) => {
        const output = itemOutput(jobs[item.id]);
        if (!output) return;
        const base =
          item.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+$/, '_') || 'photo';
        const directory = `${String(index + 1).padStart(3, '0')}-${base}`;
        if (output.image) zip.file(`${directory}/${base}.jpg`, output.image);
        if (output.video) zip.file(`${directory}/${base}.mp4`, output.video);
        manifest.push({ name: item.name, directory, image: !!output.image, video: !!output.video });
      });
      zip.file(
        'picforge-manifest.json',
        JSON.stringify(
          {
            tool: android ? 'android' : 'ios',
            settings: android ? null : settings,
            items: manifest,
          },
          null,
          2,
        ),
      );
      saveAs(
        await zip.generateAsync({ type: 'blob', compression: 'STORE' }),
        'picforge-motion.zip',
      );
    } catch {
      setNotice('exportFailed');
    } finally {
      setActivity('idle');
    }
  };

  const clearQueue = () => {
    setFiles([]);
    if (openId) forgetImage();
    setConfirmClear(false);
    setJobs({});
    setIdentifiers(new Map());
    setNotice(null);
  };
  const openInput = () => input.current?.click();
  const tool = android ? 'android' : 'ios';

  return (
    <div className="pf-motion-workspace" data-tool={tool}>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={android ? '.jpg,.jpeg' : '.heic,.heif,.mov,.jpg,.jpeg,.mp4'}
        onChange={(event) => {
          add(Array.from(event.target.files ?? []));
          event.target.value = '';
        }}
      />
      <Workspace
        title={`${t('workbench.pairs')} · ${items.length}`}
        onAdd={openInput}
        addDisabled={batch.locked}
        notice={notice && t(`motion.errors.${notice}`, { maxMB: batchMegabytes })}
        gallery={
          <>
            <MotionGallery
              android={android}
              items={items}
              jobs={jobs}
              onOpen={(id, element) => {
                returnTo.current = element;
                showImage(id);
              }}
            />
          </>
        }
        panel={
          <MotionPanel
            android={android}
            batch={batch}
            scanning={scanning > 0}
            settings={
              <MotionControls
                android={android}
                settings={settings}
                onSettings={setSettings}
                locked={batch.locked}
                running={activity === 'running'}
              />
            }
            onRun={run}
            onCancel={() => controller.current?.abort()}
            onExport={exportZip}
            onClear={() => setConfirmClear(true)}
          />
        }
        detail={
          opened && (
            <MotionViewer
              android={android}
              item={opened}
              job={jobs[opened.id]}
              index={openIndex}
              total={items.length}
              active={active}
              returnTo={returnTo.current}
              canRetry={activity === 'idle' && !opened.issue && jobs[opened.id]?.status === 'error'}
              retryDisabled={scanning > 0}
              onRetry={run}
              onPrev={() => showImage(items[openIndex - 1]?.id ?? opened.id)}
              onNext={() => showImage(items[openIndex + 1]?.id ?? opened.id)}
              onClose={() => history.back()}
            />
          )
        }
        empty={
          !items.length && (
            <ImportPrompt tool={tool} onChoose={openInput}>
              {notice && (
                <p className="pf-field-error" role="alert">
                  {t(`motion.errors.${notice}`, { maxMB: batchMegabytes })}
                </p>
              )}
            </ImportPrompt>
          )
        }
      />
      {confirmClear && (
        <ConfirmDialog
          danger
          title={t('dialog.clearTitle')}
          body={t('dialog.clearBody')}
          onCancel={() => setConfirmClear(false)}
          onConfirm={clearQueue}
        />
      )}
    </div>
  );
}
