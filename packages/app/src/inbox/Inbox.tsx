import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { OutputFormat } from '@pic-forge/codecs';
import { describeExif, readExif, type ExifSummary } from '@pic-forge/core/metadata';
import {
  collectDroppedFiles,
  compressionRatio,
  formatFileSize,
  formatSizeChange,
} from '../utils/fileUtils';
import { useBlobUrl } from './useBlobUrl';
import { AgentGuide } from './AgentGuide';
import { registerAgentTools } from './agentTools';
import { Footer, Mark, Preferences, UpdateNotice } from './Chrome';
import { save, saveAll } from './download';
import { Halo, Leaving, markDrop, Refining, still, useReveal } from './Motion';
import { inbox, retryable, useInbox, type InboxItem, type Recipe } from './store';
import { canSaveToFolder, onFilesOpened, saveToFolder, takeSharedFiles } from './system';
import './inbox.css';

const FORMATS: ReadonlyArray<[OutputFormat, string]> = [
  ['mozjpeg', 'JPEG'],
  ['webp', 'WebP'],
  ['avif', 'AVIF'],
  ['oxipng', 'PNG'],
];
const SCALES = [100, 75, 50, 25];
const METADATA = ['none', 'withoutLocation', 'all'] as const;
const LIVE_VIDEO = ['balanced', 'quality', 'compact'] as const;
const LIMITS = [null, 200 * 1024, 500 * 1024, 1024 * 1024];
const sizeLabel = (bytes: number) => formatFileSize(bytes).replace('.0', '');
const formatLabel = (format: OutputFormat) => FORMATS.find(([id]) => id === format)![1];

const shownBytes = (item: InboxItem) =>
  item.shown?.outputs.reduce((sum, output) => sum + output.blob.size, 0) ?? 0;
/** The output to show as a picture: a compressed image, or a converted still. */
const pictureOf = (item: InboxItem) =>
  item.shown?.outputs.find((output) => output.role !== 'video')?.blob;
const isLarger = (item: InboxItem) =>
  item.state === 'done' && item.kind === 'image' && shownBytes(item) > item.bytes;

/**
 * What a card says about its item. While new settings are being applied the
 * previous outcome stays, so numbers change once instead of blinking away.
 */
function useStatusText(): (item: InboxItem) => string {
  const { t } = useTranslation();
  return (item) => {
    if (!item.shown) return t(`inbox.state.${item.state}`);
    if (item.kind === 'motion') return t('inbox.unchanged');
    if (item.kind === 'pair') return t('inbox.joined');
    return formatSizeChange(compressionRatio(item.bytes, shownBytes(item)));
  };
}

/**
 * A whole number typed freely: applied on blur or Enter, abandoned on Escape.
 * An empty field clears the value.
 */
function NumberField({
  value,
  min,
  max,
  label,
  placeholder,
  onCommit,
}: {
  value: number | null;
  min: number;
  max: number;
  label: string;
  placeholder: string;
  onCommit: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const parsed = Math.round(Number(draft));
    const next =
      draft.trim() && Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : null;
    if (next !== value) onCommit(next);
  };
  return (
    <input
      className="nx-num"
      type="text"
      inputMode="numeric"
      aria-label={label}
      placeholder={placeholder}
      value={draft ?? value ?? ''}
      onChange={(event) => setDraft(event.target.value.replace(/\D/g, '').slice(0, 5))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
        if (event.key === 'Escape' && draft !== null) {
          // Only the edit is abandoned; the menu stays open.
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          setDraft(null);
        }
      }}
    />
  );
}

const ICONS = {
  close: 'M5 5l10 10M15 5 5 15',
  download: 'M10 3.5v9M6.25 9l3.75 3.75L13.75 9M4 16.25h12',
  previous: 'M12 4.5 6.5 10l5.5 5.5',
  next: 'M8 4.5l5.5 5.5L8 15.5',
  add: 'M10 4.25v11.5M4.25 10h11.5',
  folder:
    'M2.75 6.25a1.5 1.5 0 0 1 1.5-1.5h3.1l1.6 1.75h6.8a1.5 1.5 0 0 1 1.5 1.5v6.25a1.5 1.5 0 0 1-1.5 1.5H4.25a1.5 1.5 0 0 1-1.5-1.5zM10 9.25v4M8.25 11.6 10 13.35l1.75-1.75',
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="nx-glyph" viewBox="0 0 20 20" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Card({ item, onOpen }: { item: InboxItem; onOpen: () => void }) {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const result = useBlobUrl(item.preview ? undefined : pictureOf(item));
  const picture = item.preview ?? result;
  const busy = item.state === 'queued' || item.state === 'running';
  // Only an item's first result arrives by refinement; a redo keeps the old one in view.
  // Items without a preview arrive from their first result, and only that one.
  const arriving = useRef(!item.shown);
  const first = useRef<string | undefined>(undefined);
  if (arriving.current && picture && !first.current) first.current = picture;
  const card = useRef<HTMLDivElement>(null);
  useReveal(card);
  const [leaving, setLeaving] = useState(false);
  return (
    <div
      ref={card}
      className="nx-card"
      data-item={item.id}
      data-leaving={leaving || undefined}
      data-busy={busy || undefined}
      data-stale={item.stale || undefined}
    >
      <button type="button" className="nx-open" onClick={onOpen}>
        <span className="nx-pic">
          {picture && <img src={picture} alt="" loading="lazy" decoding="async" />}
          {item.kind !== 'image' && <span className="nx-kind">{t(`inbox.kind.${item.kind}`)}</span>}
          {picture && picture === first.current && !leaving && (
            <Refining src={picture} progress={item.progress} done={!busy} />
          )}
          {picture && leaving && <Leaving src={picture} onDone={() => inbox.remove(item.id)} />}
          <span className="nx-bar" data-on={item.state === 'running' || undefined}>
            <i style={{ transform: `scaleX(${item.state === 'running' ? item.progress : 0})` }} />
          </span>
        </span>
        <span className="nx-cap">
          <b className="nx-cut">{item.name}</b>
          <span className="nx-stat" data-tone={isLarger(item) ? 'larger' : item.state}>
            <span>{formatFileSize(item.shown ? shownBytes(item) : item.bytes)}</span>
            <em>{statusText(item)}</em>
          </span>
        </span>
      </button>
      <span className="nx-acts">
        {item.result && (
          <button
            type="button"
            className="nx-act"
            aria-label={`${t('inbox.download')}: ${item.name}`}
            title={t('inbox.download')}
            onClick={() => void saveAll([item])}
          >
            <Icon name="download" />
          </button>
        )}
        <button
          type="button"
          className="nx-act"
          aria-label={`${t('inbox.remove')}: ${item.name}`}
          title={t('inbox.remove')}
          onClick={(event) => {
            // A key press removes at once; a click sees the card leave.
            if (event.detail === 0 || !picture || still()) inbox.remove(item.id);
            else setLeaving(true);
          }}
        >
          <Icon name="close" />
        </button>
      </span>
    </div>
  );
}

/**
 * Two ways to judge a result. Fitted: both pictures under a divider that
 * slides. Actual size: one image pixel per CSS pixel, dragged to look around,
 * with the original shown for as long as its button is held.
 */
function Compare({
  before,
  after,
  size,
  labels,
}: {
  before: string;
  after: string;
  /** Pixel size of the result, when known; needed for the actual-size view. */
  size?: { width: number; height: number };
  labels: [ReactNode, ReactNode];
}) {
  const { t } = useTranslation();
  const [split, setSplit] = useState(50);
  const [actual, setActual] = useState(false);
  const [peek, setPeek] = useState(false);
  const [at, setAt] = useState({ x: 50, y: 50 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const modes = size && (
    <div className="nx-zoomer nx-seg" role="group">
      <button type="button" aria-pressed={!actual} onClick={() => setActual(false)}>
        {t('inbox.fit')}
      </button>
      <button type="button" aria-pressed={actual} onClick={() => setActual(true)}>
        100%
      </button>
    </div>
  );
  if (actual && size)
    return (
      <>
        <div
          className="nx-actual"
          style={{
            // The original is drawn at the result's size, so the two line up.
            backgroundImage: `url("${peek ? before : after}")`,
            backgroundSize: `${size.width}px ${size.height}px`,
            backgroundPosition: `${at.x}% ${at.y}%`,
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const box = event.currentTarget.getBoundingClientRect();
            // Percentages position the overflow, so a pixel of drag is worth more of them.
            const step = (delta: number, picture: number, frame: number) =>
              picture > frame ? (delta / (picture - frame)) * 100 : 0;
            const dx = step(drag.current.x - event.clientX, size.width, box.width);
            const dy = step(drag.current.y - event.clientY, size.height, box.height);
            drag.current = { x: event.clientX, y: event.clientY };
            setAt((now) => ({
              x: Math.min(100, Math.max(0, now.x + dx)),
              y: Math.min(100, Math.max(0, now.y + dy)),
            }));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <span className="nx-tag nx-tag-l">{labels[peek ? 0 : 1]}</span>
          <button
            type="button"
            className="nx-peek"
            aria-pressed={peek}
            onPointerDown={(event) => {
              event.stopPropagation();
              setPeek(true);
            }}
            onPointerUp={() => setPeek(false)}
            onPointerLeave={() => setPeek(false)}
            onKeyDown={(event) => (event.key === ' ' || event.key === 'Enter') && setPeek(true)}
            onKeyUp={() => setPeek(false)}
            onBlur={() => setPeek(false)}
          >
            {t('inbox.holdOriginal')}
          </button>
        </div>
        {modes}
      </>
    );
  return (
    <>
      <div className="nx-cmp">
        <img src={before} alt="" />
        <img src={after} alt="" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />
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
      {/* On the stage, not in the curtain: a narrow portrait would clip them. */}
      <span className="nx-tag nx-tag-l">{labels[0]}</span>
      <span className="nx-tag nx-tag-r">{labels[1]}</span>
      {modes}
    </>
  );
}

/** What the camera recorded in the source, read once per file. */
function useExif(file: File | undefined): ExifSummary | null {
  const [summary, setSummary] = useState<ExifSummary | null>(null);
  useEffect(() => {
    let current = true;
    setSummary(null);
    if (file)
      void readExif(file).then((exif) => {
        const described = exif && describeExif(exif);
        if (current && described && Object.keys(described).length) setSummary(described);
      });
    return () => {
      current = false;
    };
  }, [file]);
  return summary;
}

const trim = (value: number, digits: number) => String(Number(value.toFixed(digits)));

function Recorded({
  summary,
  keeping,
  outcome,
}: {
  summary: ExifSummary;
  keeping: Recipe['metadata'];
  outcome?: string;
}) {
  const { t } = useTranslation();
  const { make, model, lens, taken, exposureTime, fNumber, iso, focalLength, location } = summary;
  const camera = model && make && !model.startsWith(make) ? `${make} ${model}` : (model ?? make);
  // A figure and its unit never part across lines.
  const exposure = [
    exposureTime &&
      (exposureTime < 1
        ? `1/${Math.round(1 / exposureTime)}\u00a0s`
        : `${trim(exposureTime, 1)}\u00a0s`),
    fNumber && `f/${trim(fNumber, 1)}`,
    iso && `ISO\u00a0${iso}`,
    focalLength && `${trim(focalLength, 1)}\u00a0mm`,
  ].filter(Boolean);
  const rows: [string, string][] = [];
  if (camera) rows.push([t('inbox.exif.camera'), camera]);
  if (lens) rows.push([t('inbox.exif.lens'), lens]);
  if (exposure.length) rows.push([t('inbox.exif.exposure'), exposure.join(' · ')]);
  if (taken) rows.push([t('inbox.exif.taken'), taken]);
  if (location)
    rows.push([
      t('inbox.exif.location'),
      `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`,
    ]);
  if (!rows.length) return null;
  const fate =
    outcome === 'unsupported'
      ? 'unsupported'
      : keeping === 'none'
        ? 'none'
        : location && keeping === 'withoutLocation'
          ? 'withoutLocation'
          : 'all';
  return (
    <div className="nx-exif">
      <span className="nx-lab">{t('inbox.exif.title')}</span>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="nx-meta">{t(`inbox.exif.fate.${fate}`)}</p>
    </div>
  );
}

/**
 * A short clip with one control: the picture itself plays and pauses it. Until
 * the video knows its size, the still stands in for it, so nothing jumps.
 */
function Clip({ src, poster }: { src: string; poster?: string }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [sized, setSized] = useState(false);
  useEffect(() => setSized(false), [src]);
  return (
    <button
      type="button"
      className="nx-clip"
      data-sized={sized || undefined}
      aria-label={t(playing ? 'preview.pause' : 'preview.play')}
      onClick={() => {
        if (playing) video.current?.pause();
        else void video.current?.play().catch(() => undefined);
      }}
    >
      {poster && !sized && <img src={poster} alt="" />}
      <video
        ref={video}
        src={src}
        loop
        playsInline
        onLoadedMetadata={() => setSized(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {!playing && (
        <span className="nx-play" aria-hidden>
          <svg viewBox="0 0 20 20">
            <path d="M7 4.5v11l9-5.5z" />
          </svg>
        </span>
      )}
    </button>
  );
}

function Detail({
  item,
  recipeFormat,
  keeping,
  onClose,
  onStep,
}: {
  item: InboxItem;
  recipeFormat: OutputFormat;
  keeping: Recipe['metadata'];
  onClose: () => void;
  /** Present when there is another item to move to. */
  onStep?: (delta: number) => void;
}) {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const close = useRef<HTMLButtonElement>(null);
  const result = useBlobUrl(pictureOf(item));
  const clip = useBlobUrl(item.shown?.outputs.find((output) => output.role === 'video')?.blob);
  const [showClip, setShowClip] = useState(false);
  const recorded = useExif(item.kind === 'image' ? item.inputs[0] : undefined);
  useEffect(() => {
    inbox.prioritize(item.id);
    return () => inbox.prioritize(null);
  }, [item.id]);
  const shown = useRef(item.id);
  shown.current = item.id;
  useEffect(() => {
    // Everything behind the dialog is out of reach until it closes; focus then
    // returns to the card of the item shown last.
    const behind = [...document.querySelectorAll<HTMLElement>('.nx > :not(.nx-veil, .nx-update)')];
    for (const element of behind) element.inert = true;
    close.current?.focus();
    return () => {
      for (const element of behind) element.inert = false;
      document.querySelector<HTMLElement>(`[data-item="${shown.current}"] .nx-open`)?.focus();
    };
  }, []);

  const busy = item.state === 'queued' || item.state === 'running';
  const format = item.custom ?? recipeFormat;
  const error = item.error
    ? t(`inbox.errors.${item.error.code.replace('.', '_')}`, {
        defaultValue: t('inbox.errors.generic'),
      })
    : null;
  return (
    <div className="nx-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="nx-modal"
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          // Tab goes round inside the dialog instead of out to the browser.
          const stops = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input, [href]',
            ),
          ];
          const edge = stops.at(event.shiftKey ? 0 : -1);
          if (document.activeElement !== edge) return;
          event.preventDefault();
          stops.at(event.shiftKey ? -1 : 0)?.focus();
        }}
      >
        <div
          className="nx-shot"
          data-stale={item.stale || undefined}
          data-media={item.kind !== 'image' || undefined}
        >
          {clip && (
            <div className="nx-view nx-seg" role="group">
              <button type="button" aria-pressed={!showClip} onClick={() => setShowClip(false)}>
                {t('workbench.photo')}
              </button>
              <button type="button" aria-pressed={showClip} onClick={() => setShowClip(true)}>
                {t('workbench.video')}
              </button>
            </div>
          )}
          {clip && showClip ? (
            <Clip src={clip} poster={result ?? item.preview} />
          ) : item.kind === 'image' && item.preview && result ? (
            <Compare
              before={item.preview}
              after={result}
              size={(() => {
                const picture = item.shown?.outputs[0];
                return picture?.width && picture.height
                  ? { width: picture.width, height: picture.height }
                  : undefined;
              })()}
              labels={[
                <>
                  {t('inbox.original')} <b>{formatFileSize(item.bytes)}</b>
                </>,
                <>
                  {t('inbox.result')} <b>{formatFileSize(shownBytes(item))}</b>
                </>,
              ]}
            />
          ) : (
            (result ?? item.preview) && (
              <img className="nx-still" src={result ?? item.preview} alt="" />
            )
          )}
          {onStep && (
            <>
              <button
                type="button"
                className="nx-nav nx-nav-l"
                aria-label={t('inbox.previous')}
                onClick={() => onStep(-1)}
              >
                <Icon name="previous" />
              </button>
              <button
                type="button"
                className="nx-nav nx-nav-r"
                aria-label={t('inbox.next')}
                onClick={() => onStep(1)}
              >
                <Icon name="next" />
              </button>
            </>
          )}
        </div>
        <div className="nx-info">
          <div className="nx-head">
            <h2>{item.name}</h2>
            <p className="nx-meta">{t(`inbox.kind.${item.kind}`)}</p>
          </div>
          <div
            className="nx-big"
            data-tone={isLarger(item) ? 'larger' : item.state}
            data-kind={item.kind}
            data-busy={busy || undefined}
          >
            <b>
              {item.shown && (item.kind === 'motion' || item.kind === 'pair')
                ? formatFileSize(shownBytes(item))
                : statusText(item)}
            </b>
            <small>
              {busy
                ? t(`inbox.state.${item.state}`)
                : !item.shown
                  ? formatFileSize(item.bytes)
                  : item.kind === 'motion'
                    ? t('inbox.unchanged')
                    : item.kind === 'pair'
                      ? t('inbox.joined')
                      : `${formatFileSize(item.bytes)} → ${formatFileSize(shownBytes(item))}`}
            </small>
            {item.kind === 'image' && (
              // The result against the original: the track is the source's size.
              <span className="nx-meter" aria-hidden="true">
                <i
                  style={{
                    transform: `scaleX(${item.shown ? Math.min(1, shownBytes(item) / Math.max(1, item.bytes)) : 0})`,
                  }}
                />
              </span>
            )}
          </div>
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
          {item.kind === 'image' && (
            <div className="nx-sec">
              <span className="nx-lab">
                {t('inbox.itemFormat')}
                {item.custom && (
                  <button
                    type="button"
                    className="nx-link"
                    onClick={() => inbox.setCustom(item.id, null)}
                  >
                    {t('inbox.followBatch')}
                  </button>
                )}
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
          {item.live && (
            <div className="nx-sec">
              <span className="nx-lab">
                {t('inbox.liveOutput')}
                {item.liveOwn && (
                  <button
                    type="button"
                    className="nx-link"
                    onClick={() => inbox.setLive(item.id, null)}
                  >
                    {t('inbox.followInbox')}
                  </button>
                )}
              </span>
              <div className="nx-seg" role="group">
                {(['files', 'motion'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={mode === item.live}
                    onClick={() => inbox.setLive(item.id, mode)}
                  >
                    {t(`inbox.live.${mode}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {item.shown && (
            <div className="nx-sec">
              {item.shown.outputs.map((output) => (
                <div className="nx-file" key={output.role}>
                  <span className="nx-cut">{output.name}</span>
                  <b>{formatFileSize(output.blob.size)}</b>
                  <button
                    type="button"
                    className="nx-btn"
                    disabled={item.stale}
                    onClick={() => void save(output.blob, output.name)}
                  >
                    {t('inbox.download')}
                  </button>
                </div>
              ))}
              {item.shown.diagnostics.attempts && Number(item.shown.diagnostics.attempts) > 1 && (
                <p className="nx-meta nx-after">
                  {t('inbox.fitted', { quality: item.shown.diagnostics.quality })}
                </p>
              )}
            </div>
          )}
          {recorded && (
            <Recorded
              summary={recorded}
              keeping={keeping}
              outcome={item.shown?.diagnostics.metadata}
            />
          )}
          <button
            type="button"
            className="nx-link nx-remove"
            onClick={() => {
              onClose();
              inbox.remove(item.id);
            }}
          >
            {t('inbox.remove')}
          </button>
        </div>
        <button
          type="button"
          className="nx-x"
          ref={close}
          aria-label={t('inbox.close')}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}

/**
 * Asks once more before emptying the inbox; the question goes away on its own.
 * The question is the inbox's, so the brand can raise it too.
 */
function ClearButton({
  count,
  asking,
  onAsking,
  ref,
}: {
  count: number;
  asking: boolean;
  onAsking: (asking: boolean) => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => onAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking, onAsking]);
  return (
    <button
      ref={ref}
      type="button"
      className="nx-quiet"
      data-asking={asking || undefined}
      onBlur={() => onAsking(false)}
      onClick={() => {
        if (!asking) return onAsking(true);
        onAsking(false);
        inbox.clear();
      }}
    >
      {asking ? t('inbox.clearConfirm', { count }) : t('inbox.clear')}
    </button>
  );
}

export default function Inbox() {
  const { t } = useTranslation();
  const { items, recipe, rejected } = useInbox();
  const [open, setOpen] = useState<string | null>(null);
  const [menu, setMenu] = useState<'format' | 'quality' | 'size' | 'live' | null>(null);
  const [quality, setQuality] = useState(recipe.quality);
  // While files are dragged over the page: how many (0 if the browser does not say); else false.
  const [dragging, setDragging] = useState<number | false>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [asking, setAsking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const latest = useRef(items);
  latest.current = items;
  const opened = items.find((item) => item.id === open);
  // A question about items that are gone is not carried over to the next ones.
  if (asking && items.length === 0) setAsking(false);

  const add = useCallback((files: File[]) => {
    if (!files.length) return;
    // The guide belongs to the empty inbox, whose footer opened it.
    setGuide(false);
    void inbox.add(files);
  }, []);
  const closeDetail = useCallback(() => setOpen(null), []);
  const closeGuide = useCallback(() => setGuide(false), []);
  const step = useCallback((delta: number) => {
    setOpen((current) => {
      const list = latest.current;
      const index = list.findIndex((item) => item.id === current);
      return index < 0 ? current : list[(index + delta + list.length) % list.length].id;
    });
  }, []);

  useEffect(() => {
    onFilesOpened(add);
    void takeSharedFiles().then(add);
  }, [add]);

  useEffect(() => registerAgentTools(), []);
  // The slider keeps its own value while dragged; a change from elsewhere moves it.
  useEffect(() => setQuality(recipe.quality), [recipe.quality]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    document.title = 'PicForge';
    const paste = (event: ClipboardEvent) => add([...(event.clipboardData?.files ?? [])]);
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
        closeDetail();
        closeGuide();
      } else if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        !(event.target instanceof HTMLInputElement)
      )
        step(event.key === 'ArrowLeft' ? -1 : 1);
    };
    document.addEventListener('paste', paste);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('paste', paste);
      document.removeEventListener('keydown', key);
    };
  }, [add, closeDetail, closeGuide, step]);

  useEffect(() => {
    if (!rejected) return;
    const timer = setTimeout(() => inbox.dismissRejected(), 5000);
    return () => clearTimeout(timer);
  }, [rejected]);

  const done = items.filter((item) => item.state === 'done');
  const busy = items.some((item) => item.state === 'queued' || item.state === 'running');
  const stalled = busy ? 0 : items.filter(retryable).length;
  const saved = done.reduce((sum, item) => sum + Math.max(0, item.bytes - shownBytes(item)), 0);
  const lossless = recipe.format === 'oxipng';
  const hasImages = items.some((item) => item.kind === 'image');
  const hasLive = items.some((item) => item.kind === 'live');
  const over = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging([...event.dataTransfer.items].filter((entry) => entry.kind === 'file').length);
  };
  const dropLabel =
    dragging === false
      ? undefined
      : dragging > 1
        ? t('inbox.dropCount', { count: dragging })
        : t('inbox.dropHere');
  const toggle = (name: NonNullable<typeof menu>) => setMenu(menu === name ? null : name);
  // The brand leads home: the empty inbox at the top of the page. Emptying a
  // full inbox is the Clear button's question, asked once, so the brand raises
  // it there instead of discarding results unasked. Modified clicks stay links.
  const home = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    setOpen(null);
    setMenu(null);
    setGuide(false);
    window.scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
    if (items.length === 0) return;
    setAsking(true);
    clearButton.current?.focus({ preventScroll: true });
  };

  return (
    <div
      className="nx"
      data-empty={items.length === 0 || undefined}
      onDragEnter={over}
      onDragOver={over}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(false);
        markDrop(event.clientX, event.clientY);
        void collectDroppedFiles(event.dataTransfer).then(add);
      }}
      onPointerDown={(event) => {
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
        <a href="/" className="nx-brand" aria-label="PicForge" onClick={home}>
          <Mark />
          <span>PicForge</span>
        </a>
        {items.length > 0 && (
          <h1 className="nx-read" data-state={busy ? 'busy' : saved > 0 ? 'saved' : undefined}>
            <span className="nx-cut">
              <span className="nx-read-count">{t('inbox.count', { count: items.length })}</span>
              {busy ? (
                <span className="nx-read-tail">
                  · {t('inbox.working', { done: done.length, total: items.length })}
                </span>
              ) : (
                saved > 0 && (
                  <strong className="nx-read-tail">
                    · {t('inbox.saved', { size: formatFileSize(saved) })}
                  </strong>
                )
              )}
            </span>
          </h1>
        )}
        {stalled > 0 && (
          <button type="button" className="nx-quiet" onClick={() => inbox.retryAll()}>
            {t('inbox.retryAll', { count: stalled })}
          </button>
        )}
        {items.length > 0 && (
          <ClearButton
            ref={clearButton}
            count={items.length}
            asking={asking}
            onAsking={setAsking}
          />
        )}
        <Preferences />
      </header>

      {items.length === 0 ? (
        <main className="nx-empty">
          <div
            className="nx-zone"
            data-over={dropLabel ? true : undefined}
            onClick={() => picker.current?.click()}
          >
            {/* A viewfinder's corners: they close in on hover and lock on while a file is held over the page. */}
            <span className="nx-reticle" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="nx-zone-icon">
              <Icon name="add" />
            </span>
            <h1>{dropLabel ?? t('inbox.emptyTitle')}</h1>
            <p>{t('inbox.emptyBody')}</p>
            <button type="button" className="nx-go">
              {t('inbox.choose')}
            </button>
            <small className="nx-spec">
              {t('inbox.formats')
                .split('·')
                .map((format) => (
                  <span key={format}>{format.trim()}</span>
                ))}
            </small>
          </div>
          <Footer onAgentGuide={() => setGuide(true)} />
        </main>
      ) : (
        <main className="nx-grid">
          {items.map((item) => (
            <Card key={item.id} item={item} onOpen={() => setOpen(item.id)} />
          ))}
        </main>
      )}

      {(rejected > 0 || notice) && (
        <p className="nx-toast" role="status">
          {rejected > 0 ? t('inbox.rejected', { count: rejected }) : notice}
        </p>
      )}

      {items.length > 0 && (
        <div className="nx-dock">
          {!hasImages && !hasLive && <span className="nx-plain">{t('inbox.noSettings')}</span>}
          {hasImages && (
            <>
              <div className="nx-tool" data-open={menu === 'format' || undefined}>
                <button
                  type="button"
                  className="nx-chip"
                  aria-expanded={menu === 'format'}
                  onClick={() => toggle('format')}
                >
                  <small>{t('inbox.format')}</small>
                  <span className="nx-val" data-of="format">
                    {formatLabel(recipe.format)}
                  </span>
                </button>
                <div className="nx-pop nx-fpop">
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
                  <span className="nx-lab">{t('inbox.metadata')}</span>
                  <div className="nx-seg" role="group">
                    {METADATA.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={mode === recipe.metadata}
                        onClick={() => inbox.setRecipe({ metadata: mode })}
                      >
                        {t(`inbox.keep.${mode}`)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="nx-tool" data-open={menu === 'quality' || undefined}>
                <button
                  type="button"
                  className="nx-chip"
                  aria-expanded={menu === 'quality'}
                  disabled={lossless}
                  onClick={() => toggle('quality')}
                >
                  <small>{t('inbox.quality')}</small>
                  <span className="nx-val" data-of="quality">
                    {lossless ? '—' : quality}
                  </span>
                </button>
                <div className="nx-pop nx-qpop">
                  <input
                    className="nx-slide"
                    type="range"
                    min={1}
                    max={100}
                    value={quality}
                    aria-label={t('inbox.quality')}
                    // Where the thumb's centre sits along the track, 0 to 1.
                    style={{ '--pos': (quality - 1) / 99 } as React.CSSProperties}
                    onChange={(event) => setQuality(Number(event.target.value))}
                    onPointerUp={() => inbox.setRecipe({ quality })}
                    onKeyUp={() => inbox.setRecipe({ quality })}
                  />
                  <output>{quality}</output>
                  <span className="nx-ends">
                    <span>{t('inbox.qualityLow')}</span>
                    <span>{t('inbox.qualityHigh')}</span>
                  </span>
                </div>
              </div>
              <div className="nx-tool" data-open={menu === 'size' || undefined}>
                <button
                  type="button"
                  className="nx-chip"
                  aria-expanded={menu === 'size'}
                  onClick={() => toggle('size')}
                >
                  <small>{t('inbox.size')}</small>
                  <span className="nx-val" data-of="size">
                    {recipe.maxSide
                      ? `≤ ${recipe.maxSide} px`
                      : recipe.scale === 100
                        ? t('inbox.sizeOriginal')
                        : `${recipe.scale}%`}
                    {recipe.targetBytes ? ` · ≤ ${sizeLabel(recipe.targetBytes)}` : ''}
                  </span>
                </button>
                <div className="nx-pop nx-spop">
                  <span className="nx-lab">{t('inbox.scale')}</span>
                  <div className="nx-seg" role="group">
                    {SCALES.map((scale) => (
                      <button
                        key={scale}
                        type="button"
                        aria-pressed={!recipe.maxSide && scale === recipe.scale}
                        onClick={() => inbox.setRecipe({ scale, maxSide: null })}
                      >
                        {scale === 100 ? t('inbox.sizeOriginal') : `${scale}%`}
                      </button>
                    ))}
                  </div>
                  <label className="nx-row">
                    <span>{t('inbox.maxSide')}</span>
                    <NumberField
                      value={recipe.maxSide}
                      min={16}
                      max={16384}
                      label={t('inbox.maxSide')}
                      placeholder={t('inbox.maxSideAny')}
                      onCommit={(maxSide) => inbox.setRecipe({ maxSide, scale: 100 })}
                    />
                    <span>px</span>
                  </label>
                  <span className="nx-lab">{t('inbox.limit')}</span>
                  <div className="nx-seg" role="group">
                    {LIMITS.map((bytes) => (
                      <button
                        key={bytes ?? 0}
                        type="button"
                        aria-pressed={bytes === recipe.targetBytes}
                        disabled={lossless && bytes !== null}
                        onClick={() => inbox.setRecipe({ targetBytes: bytes })}
                      >
                        {bytes ? sizeLabel(bytes) : t('inbox.noLimit')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
          {hasLive && (
            <div className="nx-tool" data-open={menu === 'live' || undefined}>
              <button
                type="button"
                className="nx-chip"
                aria-expanded={menu === 'live'}
                onClick={() => toggle('live')}
              >
                <small>{t('inbox.kind.live')}</small>
                <span className="nx-val">{t(`inbox.live.${recipe.liveBecomes}`)}</span>
              </button>
              <div className="nx-pop nx-spop">
                <span className="nx-lab">{t('inbox.liveOutput')}</span>
                <div className="nx-seg" role="group">
                  {(['files', 'motion'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={mode === recipe.liveBecomes}
                      onClick={() => inbox.setRecipe({ liveBecomes: mode })}
                    >
                      {t(`inbox.live.${mode}`)}
                    </button>
                  ))}
                </div>
                <span className="nx-lab">{t('inbox.liveVideo')}</span>
                <div className="nx-seg" role="group">
                  {LIVE_VIDEO.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={preset === recipe.liveVideo}
                      onClick={() => inbox.setRecipe({ liveVideo: preset })}
                    >
                      {t(`inbox.video.${preset}`)}
                    </button>
                  ))}
                </div>
                <span className="nx-lab">{t('inbox.liveFps')}</span>
                <div className="nx-seg" role="group">
                  {(['source', '30'] as const).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      aria-pressed={fps === recipe.liveFps}
                      onClick={() => inbox.setRecipe({ liveFps: fps })}
                    >
                      {fps === 'source' ? t('inbox.fpsSource') : '30 fps'}
                    </button>
                  ))}
                </div>
                <span className="nx-lab">{t('inbox.liveSound')}</span>
                <div className="nx-seg" role="group">
                  {[true, false].map((sound) => (
                    <button
                      key={String(sound)}
                      type="button"
                      aria-pressed={sound === recipe.liveSound}
                      onClick={() => inbox.setRecipe({ liveSound: sound })}
                    >
                      {t(sound ? 'inbox.soundKeep' : 'inbox.soundRemove')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          <span className="nx-sep" />
          <button type="button" className="nx-chip nx-add" onClick={() => picker.current?.click()}>
            <Icon name="add" />
            {t('inbox.add')}
          </button>
          {/* Both labels are laid out, so the dock keeps its width when they swap. */}
          <button
            type="button"
            className="nx-go"
            data-busy={busy || undefined}
            disabled={!busy && !done.length}
            onClick={() => (busy ? inbox.cancelAll() : void saveAll(done))}
          >
            <span aria-hidden={busy}>{t('inbox.downloadAll', { count: done.length })}</span>
            <span aria-hidden={!busy}>{t('inbox.cancel')}</span>
          </button>
          {canSaveToFolder && (
            <button
              type="button"
              className="nx-icon nx-folder"
              aria-label={t('inbox.saveToFolder')}
              title={t('inbox.saveToFolder')}
              disabled={busy || !done.length}
              onClick={() =>
                void saveToFolder(done.flatMap((item) => item.result?.outputs ?? [])).then(
                  (count) => count && setNotice(t('inbox.savedToFolder', { count })),
                  () => setNotice(t('inbox.saveFailed')),
                )
              }
            >
              <Icon name="folder" />
            </button>
          )}
        </div>
      )}

      {opened && (
        <Detail
          item={opened}
          recipeFormat={recipe.format}
          keeping={recipe.metadata}
          onClose={closeDetail}
          onStep={items.length > 1 ? step : undefined}
        />
      )}
      {guide && items.length === 0 && <AgentGuide onClose={closeGuide} />}
      <UpdateNotice />
      {dropLabel && (
        <>
          <Halo />
          <div className="nx-drop">
            <svg aria-hidden="true">
              <rect x="1" y="1" rx="21" />
            </svg>
            {items.length > 0 && <span>{dropLabel}</span>}
          </div>
        </>
      )}
    </div>
  );
}
