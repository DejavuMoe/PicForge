import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { OutputFormat } from '@pic-forge/codecs';
import {
  collectDroppedFiles,
  compressionRatio,
  formatFileSize,
  formatSizeChange,
} from '../utils/fileUtils';
import { useBlobUrl } from '../workspaces/motion/useBlobUrl';
import { inbox, useInbox, type InboxItem } from './store';
import './inbox.css';

const FORMATS: ReadonlyArray<[OutputFormat, string]> = [
  ['mozjpeg', 'JPEG'],
  ['webp', 'WebP'],
  ['avif', 'AVIF'],
  ['oxipng', 'PNG'],
];
const formatLabel = (format: OutputFormat) => FORMATS.find(([id]) => id === format)![1];

const resultBytes = (item: InboxItem) =>
  item.result?.outputs.reduce((sum, output) => sum + output.blob.size, 0) ?? 0;
/** The output to show as a picture: a compressed image, or a converted still. */
const pictureOf = (item: InboxItem) =>
  item.result?.outputs.find((output) => output.role === 'image' || output.role === 'still')?.blob;
const isLarger = (item: InboxItem) => item.state === 'done' && resultBytes(item) > item.bytes;

function useStatusText(): (item: InboxItem) => string {
  const { t } = useTranslation();
  return (item) => {
    if (item.state === 'queued') return t('inbox.state.queued');
    if (item.state === 'running') return t('inbox.state.running');
    if (item.state === 'error') return t('inbox.state.error');
    if (item.state === 'cancelled') return t('inbox.state.cancelled');
    if (item.kind === 'motion') return t('inbox.unchanged');
    return formatSizeChange(compressionRatio(item.bytes, resultBytes(item)));
  };
}

async function save(blob: Blob, name: string): Promise<void> {
  const { saveAs } = await import('file-saver');
  saveAs(blob, name);
}

async function saveAll(items: readonly InboxItem[]): Promise<void> {
  const outputs = items.flatMap((item) => item.result?.outputs ?? []);
  if (outputs.length === 1) return save(outputs[0].blob, outputs[0].name);
  const [{ default: JSZip }, { saveAs }] = await Promise.all([
    import('jszip'),
    import('file-saver'),
  ]);
  const zip = new JSZip();
  const used = new Set<string>();
  for (const output of outputs) {
    // Two sources may produce the same name; keep both.
    let name = output.name;
    for (let n = 2; used.has(name.toLowerCase()); n += 1)
      name = output.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    used.add(name.toLowerCase());
    zip.file(name, output.blob);
  }
  saveAs(await zip.generateAsync({ type: 'blob' }), 'picforge.zip');
}

function Card({ item, onOpen }: { item: InboxItem; onOpen: () => void }) {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const result = useBlobUrl(item.preview ? undefined : pictureOf(item));
  const picture = item.preview ?? result;
  const tone = isLarger(item) ? 'larger' : item.state;
  return (
    <button type="button" className="nx-card" onClick={onOpen} data-item={item.id}>
      <span className="nx-pic">
        {picture && <img src={picture} alt="" loading="lazy" decoding="async" />}
        {item.kind !== 'image' && <span className="nx-kind">{t(`inbox.kind.${item.kind}`)}</span>}
        {item.state === 'running' && (
          <span className="nx-bar">
            <i style={{ transform: `scaleX(${item.progress})` }} />
          </span>
        )}
      </span>
      <span className="nx-cap">
        <b className="nx-cut">{item.name}</b>
        <span className="nx-stat" data-tone={tone}>
          <span>{formatFileSize(item.state === 'done' ? resultBytes(item) : item.bytes)}</span>
          <em>{statusText(item)}</em>
        </span>
      </span>
    </button>
  );
}

function Compare({
  before,
  after,
  labels,
}: {
  before: string;
  after: string;
  labels: [ReactNode, ReactNode];
}) {
  const { t } = useTranslation();
  const [split, setSplit] = useState(50);
  return (
    <div className="nx-cmp">
      <img src={before} alt="" />
      <img src={after} alt="" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
      <span className="nx-tag nx-tag-l">{labels[0]}</span>
      <span className="nx-tag nx-tag-r">{labels[1]}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        aria-label={t('inbox.compare')}
        onChange={(event) => setSplit(Number(event.target.value))}
      />
      <span className="nx-line" style={{ left: `${split}%` }}>
        <span className="nx-knob" />
      </span>
    </div>
  );
}

function Detail({
  item,
  recipeFormat,
  onClose,
}: {
  item: InboxItem;
  recipeFormat: OutputFormat;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const close = useRef<HTMLButtonElement>(null);
  const result = useBlobUrl(pictureOf(item));
  useEffect(() => {
    close.current?.focus();
    inbox.prioritize(item.id);
    return () => inbox.prioritize(null);
  }, [item.id]);

  const done = item.state === 'done';
  const format = item.custom ?? recipeFormat;
  const error = item.error
    ? t(`inbox.errors.${item.error.code.replace('.', '_')}`, {
        defaultValue: t('inbox.errors.generic'),
      })
    : null;
  return (
    <div className="nx-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="nx-modal" role="dialog" aria-modal="true" aria-label={item.name}>
        <div className="nx-shot">
          {item.preview && result && done ? (
            <Compare
              before={item.preview}
              after={result}
              labels={[
                <>
                  {t('inbox.original')} <b>{formatFileSize(item.bytes)}</b>
                </>,
                <>
                  {t('inbox.result')} <b>{formatFileSize(resultBytes(item))}</b>
                </>,
              ]}
            />
          ) : (
            (result ?? item.preview) && (
              <img className="nx-still" src={result ?? item.preview} alt="" />
            )
          )}
        </div>
        <div className="nx-info">
          <div>
            <h2>{item.name}</h2>
            <p className="nx-meta">{t(`inbox.kind.${item.kind}`)}</p>
          </div>
          <div className="nx-big" data-tone={isLarger(item) ? 'larger' : item.state}>
            {statusText(item)}
            <small>
              {done
                ? `${formatFileSize(item.bytes)} → ${formatFileSize(resultBytes(item))}`
                : formatFileSize(item.bytes)}
            </small>
          </div>
          {item.kind === 'image' && (
            <div>
              <span className="nx-lab">
                {t('inbox.itemFormat')} ({t(item.custom ? 'inbox.ownFormat' : 'inbox.followsBatch')}
                )
              </span>
              <div className="nx-seg" role="group">
                {FORMATS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={id === format}
                    onClick={() => inbox.setCustom(item.id, id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {item.custom && (
            <button
              type="button"
              className="nx-link"
              onClick={() => inbox.setCustom(item.id, null)}
            >
              {t('inbox.followBatch')}
            </button>
          )}
          {error && (
            <p className="nx-note" role="alert">
              {error}{' '}
              {item.error?.code === 'animation.format' ? (
                <button
                  type="button"
                  className="nx-link"
                  onClick={() => inbox.setCustom(item.id, 'webp')}
                >
                  {t('inbox.useWebp')}
                </button>
              ) : (
                item.error?.class !== 'input' && (
                  <button type="button" className="nx-link" onClick={() => inbox.retry(item.id)}>
                    {t('inbox.retry')}
                  </button>
                )
              )}
            </p>
          )}
          {item.state === 'cancelled' && (
            <button type="button" className="nx-link" onClick={() => inbox.retry(item.id)}>
              {t('inbox.retry')}
            </button>
          )}
          {item.result && (
            <div>
              {item.result.outputs.map((output) => (
                <div className="nx-file" key={output.name}>
                  <span className="nx-cut">{output.name}</span>
                  <b>{formatFileSize(output.blob.size)}</b>
                  <button
                    type="button"
                    className="nx-btn"
                    onClick={() => void save(output.blob, output.name)}
                  >
                    {t('inbox.download')}
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            className="nx-link"
            onClick={() => {
              onClose();
              inbox.remove(item.id);
            }}
          >
            {t('inbox.remove')}
          </button>
          <button type="button" className="nx-close" ref={close} onClick={onClose}>
            {t('inbox.done')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Inbox() {
  const { t } = useTranslation();
  const { items, recipe, rejected } = useInbox();
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<'format' | 'quality' | null>(null);
  const [quality, setQuality] = useState(recipe.quality);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const opened = items.find((item) => item.id === open);

  const add = useCallback((files: File[]) => {
    if (files.length) void inbox.add(files);
  }, []);
  const closeDetail = useCallback(() => {
    setOpen(null);
    opener.current?.focus();
  }, []);

  useEffect(() => {
    document.title = 'PicForge';
    const paste = (event: ClipboardEvent) => add([...(event.clipboardData?.files ?? [])]);
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenu(null);
      setOpen((current) => {
        if (current) opener.current?.focus();
        return null;
      });
    };
    document.addEventListener('paste', paste);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('paste', paste);
      document.removeEventListener('keydown', key);
    };
  }, [add]);

  useEffect(() => {
    if (!rejected) return;
    const timer = setTimeout(() => inbox.dismissRejected(), 5000);
    return () => clearTimeout(timer);
  }, [rejected]);

  const done = items.filter((item) => item.state === 'done');
  const busy = items.some((item) => item.state === 'queued' || item.state === 'running');
  const saved = done.reduce((sum, item) => sum + Math.max(0, item.bytes - resultBytes(item)), 0);
  const lossless = recipe.format === 'oxipng';
  const over = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging(true);
  };

  return (
    <div
      className="nx"
      onDragEnter={over}
      onDragOver={over}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(false);
        void collectDroppedFiles(event.dataTransfer).then(add);
      }}
      onClick={(event) => {
        if (menu && !(event.target as Element).closest('.nx-tool')) setMenu(null);
      }}
    >
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        data-testid="inbox-file-input"
        onChange={(event) => {
          add([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      <header className="nx-top">
        <b>PicForge</b>
        {items.length > 0 && (
          <h1>
            {t('inbox.count', { count: items.length })}
            {busy ? (
              <> · {t('inbox.working', { done: done.length, total: items.length })}</>
            ) : (
              saved > 0 && <strong> · {t('inbox.saved', { size: formatFileSize(saved) })}</strong>
            )}
          </h1>
        )}
        <span className="nx-local">{t('inbox.local')}</span>
      </header>

      {items.length === 0 ? (
        <main className="nx-empty">
          <h1>{t('inbox.emptyTitle')}</h1>
          <p>{t('inbox.emptyBody')}</p>
          <button type="button" className="nx-go" onClick={() => picker.current?.click()}>
            {t('inbox.choose')}
          </button>
          <small>{t('inbox.formats')}</small>
        </main>
      ) : (
        <main className="nx-grid">
          {items.map((item) => (
            <Card
              key={item.id}
              item={item}
              onOpen={() => {
                opener.current = document.activeElement as HTMLElement;
                setOpen(item.id);
              }}
            />
          ))}
        </main>
      )}

      {rejected > 0 && (
        <p className="nx-toast" role="status">
          {t('inbox.rejected', { count: rejected })}
        </p>
      )}

      {items.length > 0 && (
        <div className="nx-dock">
          <div className="nx-tool" data-open={menu === 'format' || undefined}>
            <button
              type="button"
              className="nx-chip"
              aria-expanded={menu === 'format'}
              onClick={() => setMenu(menu === 'format' ? null : 'format')}
            >
              <small>{t('inbox.format')}</small>
              {formatLabel(recipe.format)}
            </button>
            <div className="nx-pop">
              {FORMATS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="nx-opt"
                  aria-pressed={id === recipe.format}
                  onClick={() => {
                    inbox.setRecipe({ format: id });
                    setMenu(null);
                  }}
                >
                  {label}
                  <small>{t(`inbox.formatHint.${id}`)}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="nx-tool" data-open={menu === 'quality' || undefined}>
            <button
              type="button"
              className="nx-chip"
              aria-expanded={menu === 'quality'}
              disabled={lossless}
              onClick={() => setMenu(menu === 'quality' ? null : 'quality')}
            >
              <small>{t('inbox.quality')}</small>
              {lossless ? '—' : quality}
            </button>
            <div className="nx-pop nx-qpop">
              <input
                className="nx-slide"
                type="range"
                min={1}
                max={100}
                value={quality}
                aria-label={t('inbox.quality')}
                style={{ '--pos': `${quality}%` } as React.CSSProperties}
                onChange={(event) => setQuality(Number(event.target.value))}
                onPointerUp={() => inbox.setRecipe({ quality })}
                onKeyUp={() => inbox.setRecipe({ quality })}
              />
              <output>{quality}</output>
            </div>
          </div>
          <span className="nx-sep" />
          <button type="button" className="nx-chip" onClick={() => picker.current?.click()}>
            {t('inbox.add')}
          </button>
          {busy ? (
            <button type="button" className="nx-go" data-busy onClick={() => inbox.cancelAll()}>
              {t('inbox.cancel')}
            </button>
          ) : (
            <button
              type="button"
              className="nx-go"
              disabled={!done.length}
              onClick={() => void saveAll(done)}
            >
              {t('inbox.downloadAll', { count: done.length })}
            </button>
          )}
        </div>
      )}

      {opened && <Detail item={opened} recipeFormat={recipe.format} onClose={closeDetail} />}
      {dragging && <div className="nx-drop">{t('inbox.dropHere')}</div>}
    </div>
  );
}
