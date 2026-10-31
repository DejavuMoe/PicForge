// PicForge redesign prototype, "Mist & Fern".
// Tool index home; per-tool workspace with a file list and a detail view.
// Wide containers show list and detail side by side; narrow ones navigate
// between them. All processing, downloads and ZIP export are simulated.

import {
  IMAGE_FILES, ANDROID_ITEMS, IOS_ITEMS,
  drawScene, degrade, canvasUrl, estimateImage, estimateIos,
} from './fixtures.js';

/* ---------------------------------------------------------------- copy -- */
// Strings come from packages/app/src/i18n/locales/en.json unless marked draft.
const T = {
  tools: { compression: 'Compress', android: 'Motion Photo', ios: 'Live Photo' },
  toolTitle: { compression: 'Image compression', android: 'Android Motion Photos', ios: 'iOS Live Photos' },
  entry: {
    title: 'Image tools',
    summary: 'Compress images, extract Motion Photos and convert Live Photos.',
    compression: 'Batch compression, format conversion and resizing.',
    android: 'Separate the original photo and video.',
    ios: 'Convert HEIC and MOV to JPG and MP4.',
    privacy: 'Files stay on this device. Originals are unchanged.',
  },
  dropTitle: { compression: 'Add images', android: 'Add original files', ios: 'Add original files' },
  dropHint: {
    compression: 'Drop or paste images here.',
    android: 'Use the original JPG from your camera.',
    ios: 'Add HEIC and MOV together, or convert a single photo or video.',
  },
  formats: {
    compression: 'JPEG, PNG / APNG, WebP, AVIF, GIF, BMP',
    android: 'JPG',
    ios: 'HEIC, MOV, JPG, MP4',
  },
  choose: 'Choose files',
  add: 'Add',
  files: 'Files',
  pairs: 'File groups',
  original: 'Original',
  result: 'Result',
  notReady: 'No result yet',
  status: { pending: 'Pending', done: 'Done', error: 'Error', cancelled: 'Cancelled' },
  mstatus: { queued: 'Queued', processing: 'Processing…', done: 'Completed', error: 'Failed' },
  completed: (d, t) => `${d} / ${t} completed`,
  smaller: (p) => `${p}% smaller`,
  larger: (p) => `${p}% larger`,
  noChange: 'No change',
  downloadZip: (n) => `Download ZIP (${n})`,
  zip: 'Download ZIP',
  packing: 'Creating ZIP…',
  exporting: 'Packing…',
  clearAll: 'Clear all',
  clearQueue: 'Clear queue',
  newBatch: 'New batch',
  cancelProcessing: 'Cancel processing',
  cancel: 'Cancel',
  confirm: 'Confirm',
  retry: 'Retry',
  remove: 'Remove',
  download: 'Download',
  downloadThis: 'Download this image',
  downloadJpg: 'Download JPG',
  downloadMp4: 'Download MP4',
  start: 'Process batch',
  retryUnfinished: 'Retry remaining files',
  reset: 'Reset',
  settings: 'Output settings',
  conversion: 'Conversion settings',
  applyTo: 'Apply to',
  allImages: 'All images',
  thisImage: 'This image',
  custom: 'Custom',
  globalHint: 'Images with separate settings are excluded.',
  customHint: 'This image has separate settings.',
  presets: 'Presets',
  format: 'Format',
  quality: 'Quality',
  qualityHint: 'Lower quality makes smaller files. Compare before downloading.',
  losslessHint: 'PNG is lossless; quality does not apply.',
  resize: 'Resize',
  pixels: 'Pixels',
  percentage: 'Percentage',
  maxWidth: 'Max width',
  maxHeight: 'Max height',
  width: 'Width',
  height: 'Height',
  method: 'Resize method',
  fit: { contain: 'Fit within bounds', cover: 'Center crop', stretch: 'Stretch' },
  containHint: 'Keep proportions. Do not enlarge.',
  advanced: 'Advanced settings',
  adv: {
    progressive: ['Progressive', 'Display JPEG in successive passes.'],
    chroma: ['Color sampling', '4:4:4 retains more color detail; 4:2:0 usually produces smaller files.'],
    trellis: ['Trellis', 'Additional JPEG optimization; takes longer.'],
    lossless: ['Lossless', 'Preserve decoded pixels without lossy encoding.'],
    method: ['Method', '0 prioritizes speed; 6 prioritizes file size.'],
    alpha: ['Alpha compression', 'Compress the transparency channel.'],
    interlace: ['Interlace', 'Display PNG in successive passes.'],
    speed: ['Encoding speed', '0 prioritizes compression; 10 prioritizes speed.'],
  },
  views: { original: 'Original', split: 'Split', two: 'Side by side', result: 'Result' }, // split/two: draft short labels
  viewTitles: { original: 'Original', split: 'Slider compare', two: 'Two-image compare', result: 'Result' },
  compareMode: 'Compare mode',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', fitZoom: 'Fit', fullscreen: 'Toggle fullscreen', photoFullscreen: 'Toggle photo fullscreen',
  previous: 'Previous', next: 'Next', back: 'Back to files', close: 'Close', // close: draft
  updating: 'Updating result. The original is shown until it is ready.',
  processing: 'Processing…',
  errors: {
    processingFailed: 'Could not process this image. Retry or add another file.',
    animationFormat: 'Select WebP to preserve this animation. Other output formats are not supported for animations.',
    invalidMotion: 'No embedded video found. Use the original camera file; shared copies may have lost the video.',
    mismatch: 'This photo and video belong to different Live Photos (their Apple identifiers differ). Remove one, or choose the matching pair.',
    cancelled: 'Cancelled. You can retry this item.',
  },
  kinds: { motion: 'Motion Photo', pair: 'Live Photo pair', still: 'Still image', video: 'Video only' },
  lossless: 'Original JPG + MP4 · no re-encoding',
  androidNote: 'Original JPG and MP4 bytes are preserved. Video playback depends on the source codec.',
  iosNote: 'Output is converted to sRGB and does not preserve HEIC metadata, HDR or auxiliary images. Limit: 100 MB per file and 50 MP per HEIC.',
  offline: 'Conversion engines must load and cache before offline use.',
  pairing: "Pairs use Apple's Live Photo identifier when both files contain it, otherwise matching filenames. Add the photo and video together. Single files are supported; duplicate names must be resolved.",
  pairingHelp: 'Formats and limits',
  lockedHint: 'Download your results before clearing this batch to add more files.',
  preset: 'Video preset',
  vpresets: { balanced: 'Balanced · 1920px', quality: 'Higher quality · 1920px', compact: 'Smaller files · 1280px' },
  fps: 'Video frame rate',
  sourceFps: 'Preserve source timing',
  jpegQuality: 'JPEG quality',
  audio: 'Keep audio',
  photo: 'Photo',
  video: 'Video',
  play: 'Play', pause: 'Pause', mute: 'Mute preview', unmute: 'Unmute preview', seek: 'Playback position', videoControls: 'Video playback',
  dialogClear: ['Clear all files?', 'Remove all files and results from this list. Original files are unchanged.'],
  dialogReset: ['Reset to defaults?', 'Reset batch settings. Separate image settings are kept.'],
  language: 'Language',
  theme: 'Toggle color mode',
  toolsNav: 'Tools',
  home: 'PicForge home',
  local: 'Local processing',
  sponsor: 'Sponsored by Riven Cloud',
  batchProgress: 'Batch progress',
  selectHint: 'Select an image to preview',
  unsupportedTitle: 'Browser not supported',
  unsupportedBody: 'This browser is missing required features. Update it or try another browser.',
  updateReady: 'An update is ready. Download your results before refreshing.',
  refresh: 'Refresh',
};

const FORMATS = [
  { id: 'mozjpeg', label: 'JPEG', note: 'For photos. No transparency; opens everywhere.' },
  { id: 'webp', label: 'WebP', note: 'Keeps transparency and animation.' },
  { id: 'oxipng', label: 'PNG', note: 'Lossless. Keeps transparency.' },
  { id: 'avif', label: 'AVIF', note: 'Keeps transparency. Slowest to encode.' },
];
const PRESETS = [
  { id: 'balanced', label: 'Balanced', desc: 'WebP · Quality 75', s: { format: 'webp', quality: 75, advanced: { method: 4, alpha_compression: 1 } } },
  { id: 'web-photo', label: 'Web Photo', desc: 'JPEG · Quality 80', s: { format: 'mozjpeg', quality: 80, advanced: { progressive: true, chroma_subsample: 2 } } },
  { id: 'lossless', label: 'Lossless', desc: 'PNG · Lossless', s: { format: 'oxipng', quality: 100, advanced: { interlace: false } } },
  { id: 'high-compress', label: 'High Compression', desc: 'AVIF · Quality 50', s: { format: 'avif', quality: 50, advanced: { speed: 6, subsample: 1 } } },
];
const LANGS = [['en', 'English'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['ja', '日本語'], ['ko', '한국어']];
const TOOLS = ['compression', 'android', 'ios'];
const SRC_FORMAT = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP', gif: 'GIF' };

/* --------------------------------------------------------------- state -- */
const defaultGlobal = () => ({
  format: 'mozjpeg', quality: 75,
  resize: { enabled: false, mode: 'absolute', maxWidth: 1920, maxHeight: 1080, percentage: 50, method: 'contain' },
  advanced: {},
});
const clone = (o) => JSON.parse(JSON.stringify(o));
const newMotion = (android) => ({
  android, items: [], jobs: {}, queue: [], running: false, exporting: false, sel: null,
  settings: { preset: 'balanced', fps: 'source', quality: 85, audio: true },
  playing: false, t: 0, muted: true,
});
const S = {
  tool: 'home',
  theme: null,
  lang: 'en',
  compress: { files: [], sel: null, global: defaultGlobal(), view: 'split', split: 50, zoom: 1, zipping: false },
  android: newMotion(true),
  ios: newMotion(false),
  pane: 'list', // narrow containers: 'list' | 'detail'
  panel: null, // 'more' settings panel
  advOpen: false,
  unsupported: false,
  update: false,
  dialog: null,
};

/* ------------------------------------------------------------- helpers -- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bytes = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const dims = (w, h) => `${w} × ${h}`;
const clock = (s) => `0:${(Math.floor(s * 10) / 10).toFixed(1).padStart(4, '0')}`;
const log = (msg) => { const el = document.getElementById('review-log'); if (el) el.textContent = `Simulated: ${msg}`; };

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  retry: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  github: '<path d="M9 19c-4 1.5-4-2-6-2.5m12 5v-3.5a3 3 0 0 0-.8-2.3c2.7-.3 5.6-1.3 5.6-6a4.6 4.6 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6 0C6.6 2.9 5.6 3.2 5.6 3.2a4.3 4.3 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.2 9.6c0 4.6 2.8 5.7 5.5 6a3 3 0 0 0-.8 2.3V22"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 0 1 0 6"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  zin: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.3-4.3M11 8v6M8 11h6"/>',
  zout: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.3-4.3M8 11h6"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6"/>',
  alert: '<path d="M12 4 2.5 20h19L12 4zM12 10v4M12 17v.5"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

function btn(label, action, o = {}) {
  const cls = ['btn', o.kind ? `btn-${o.kind}` : '', o.cls ?? ''].join(' ').trim();
  const attrs = Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const aria = o.iconOnly ? ` aria-label="${esc(label)}" title="${esc(label)}"` : '';
  const content = `${o.icon ? icon(o.icon) : ''}${o.iconOnly ? '' : `<span>${esc(label)}</span>`}`;
  return `<button type="button" class="${cls}" data-a="${action}"${attrs}${aria}${o.disabled ? ' disabled' : ''}${o.pressed != null ? ` aria-pressed="${o.pressed}"` : ''}${o.expanded != null ? ` aria-expanded="${o.expanded}"` : ''}>${content}</button>`;
}

/* ------------------------------------------------------ fixture images -- */
const IMG = {};
const RESULT = new Map();
let homeArt = null;
async function prepareImages() {
  for (const item of [...IMAGE_FILES, ...ANDROID_ITEMS, ...IOS_ITEMS]) {
    const k = Math.min(1, 1400 / Math.max(item.w, item.h));
    const canvas = drawScene(item, Math.round(item.w * k), Math.round(item.h * k));
    IMG[item.id] = { canvas, url: await canvasUrl(canvas, item.alpha) };
  }
  const dune = IMG.c1.canvas;
  homeArt = { degraded: await canvasUrl(degrade(dune, { format: 'mozjpeg', quality: 30 }), false) };
}
function resultUrl(f) {
  if (!f.result) return null;
  const s = effective(f);
  const key = `${f.id}|${s.format}|${Math.round(s.quality / 5)}`;
  const hit = RESULT.get(key);
  if (hit && hit !== 'pending') return hit;
  if (!hit && IMG[f.id]) {
    RESULT.set(key, 'pending');
    const c = degrade(IMG[f.id].canvas, { format: s.format, quality: s.quality, alpha: f.alpha });
    canvasUrl(c, f.alpha && s.format !== 'mozjpeg').then((u) => { RESULT.set(key, u); render(); });
  }
  return IMG[f.id]?.url;
}

/* --------------------------------------------------- compression model -- */
const C = () => S.compress;
const selFile = () => C().files.find((f) => f.id === C().sel) ?? null;
const effective = (f) => f.custom ?? C().global;

function loadImages() {
  C().files = IMAGE_FILES.map((f) => ({ ...f, status: 'pending', progress: 0, custom: null, result: null, error: null }));
  C().sel = C().files[0].id;
  S.pane = 'list';
  ensureTicker();
}
function requeue(list) { list.forEach((f) => { f.status = 'pending'; f.progress = 0; f.error = null; }); ensureTicker(); }
function settingsTarget(forceGlobal = false) {
  const f = selFile();
  return !forceGlobal && f?.custom ? { s: f.custom, files: [f] } : { s: C().global, files: C().files.filter((x) => !x.custom) };
}
let editScope = 'global'; // which settings an edit applies to: 'global' | 'image'
function patchSettings(fn) {
  const { s, files } = settingsTarget(editScope === 'global');
  fn(s);
  requeue(files);
}
function summary() {
  const fs = C().files;
  const done = fs.filter((f) => f.status === 'done');
  return {
    total: fs.length,
    done: done.length,
    busy: fs.some((f) => f.status === 'processing' || f.status === 'pending'),
    failed: fs.filter((f) => f.status === 'error').length,
    before: done.reduce((a, f) => a + f.size, 0),
    after: done.reduce((a, f) => a + f.result.size, 0),
  };
}
function delta(before, after) {
  const p = Math.round((1 - after / before) * 100);
  if (p === 0) return { text: T.noChange, short: '0%', cls: 'flat' };
  return p > 0 ? { text: T.smaller(p), short: `−${p}%`, cls: 'good' } : { text: T.larger(-p), short: `+${-p}%`, cls: 'bad' };
}

/* -------------------------------------------------------- motion model -- */
const M = (tool = S.tool) => (tool === 'android' ? S.android : S.ios);
function loadMotion(m) {
  m.items = (m.android ? ANDROID_ITEMS : IOS_ITEMS).map((x) => ({ ...x, kind: x.kind ?? 'motion' }));
  m.jobs = {};
  m.sel = m.items[0].id;
  S.pane = 'list';
}
const mDone = (m) => m.items.filter((i) => m.jobs[i.id]?.status === 'done').length;
const mLocked = (m) => m.running || m.exporting || mDone(m) > 0;
function mRun(m) {
  m.queue = m.items.filter((i) => !i.issue && m.jobs[i.id]?.status !== 'done').map((i) => i.id);
  m.queue.forEach((id) => { m.jobs[id] = { status: 'queued', progress: 0 }; });
  m.running = m.queue.length > 0;
  ensureTicker();
}
function mOutputs(m, item) {
  if (m.android) return { jpg: item.jpg, mp4: item.mp4, w: item.w, h: item.h, vw: item.w > item.h ? 1920 : 1440, vh: item.w > item.h ? 1440 : 1920 };
  const e = estimateIos(item, m.settings);
  return { jpg: e.jpg, mp4: e.mp4, w: item.w, h: item.h, vw: e.vw, vh: e.vh };
}
const itemSize = (m, item) => (m.android ? item.size : item.files.reduce((a, [, s]) => a + s, 0));
const itemFiles = (item) => (item.files ? item.files.map(([n]) => n.split('.').pop()).join(' + ') : 'JPG');

/* -------------------------------------------------------------- ticker -- */
let timer = null;
function ensureTicker() { if (!timer) timer = setInterval(tick, 110); }
function tick() {
  let active = false;
  const c = C();
  const processing = c.files.filter((f) => f.status === 'processing');
  const pending = c.files.filter((f) => f.status === 'pending').sort((a) => (a.id === c.sel ? -1 : 0));
  while (processing.length < 2 && pending.length) { const f = pending.shift(); f.status = 'processing'; f.progress = 0; processing.push(f); }
  for (const f of processing) {
    active = true;
    f.progress = Math.min(100, f.progress + 6 + Math.random() * 10);
    if (f.progress >= 100) {
      const r = estimateImage(f, effective(f));
      if (r.error) { f.status = 'error'; f.error = r.error; f.result = null; } else { f.status = 'done'; f.result = r; }
    }
  }
  for (const m of [S.android, S.ios]) {
    if (!m.running) continue;
    active = true;
    const id = m.queue[0];
    if (!id) { m.running = false; continue; }
    const job = m.jobs[id];
    job.status = 'processing';
    job.progress = Math.min(100, job.progress + 4 + Math.random() * 7);
    if (job.progress >= 100) {
      const item = m.items.find((i) => i.id === id);
      m.jobs[id] = item.fails ? { status: 'error', progress: 0, error: item.fails } : { status: 'done', progress: 100, out: mOutputs(m, item) };
      m.queue.shift();
      if (!m.queue.length) m.running = false;
    }
  }
  if (!active) { clearInterval(timer); timer = null; }
  render();
}

/* ----------------------------------------------------------- the shell -- */
function logo() {
  return `<button type="button" class="logo" data-a="home" aria-label="${T.home}">
    <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" class="logo-tile"/><path class="logo-p" d="M10.5 8h8a6.5 6.5 0 0 1 0 13H14.5v3h-4z"/><path class="logo-play" d="M15 11.6v6l4.6-3z"/></svg>
    <span>PicForge</span></button>`;
}
function prefs() {
  const dark = currentTheme() === 'dark';
  return `<div class="prefs">
    <label class="lang"><span class="sr">${T.language}</span><select data-set="lang" aria-label="${T.language}">${LANGS.map(([v, l]) => `<option value="${v}"${S.lang === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    ${btn(T.theme, 'theme', { kind: 'icon', icon: dark ? 'sun' : 'moon', iconOnly: true })}
    <a class="btn btn-icon" href="https://github.com/DejavuMoe/PicForge" target="_blank" rel="noreferrer" aria-label="GitHub" title="GitHub">${icon('github')}</a>
  </div>`;
}
function footer() {
  return `<footer class="foot">
    <a href="https://blog.dejavu.moe/" target="_blank" rel="noreferrer">© 2026 DejavuMoe</a>
    <span class="foot-mid"><i class="dot"></i>${T.local}<span class="foot-ver">v0.20.0</span></span>
    <a href="https://sa.net/?ref=https://picforge.de" target="_blank" rel="noreferrer">${T.sponsor}</a></footer>`;
}

/* ---------------------------------------------------------------- home -- */
function tileArt(t) {
  const u = (id) => IMG[id]?.url ?? '';
  if (t === 'compression') {
    return `<div class="art art-compress"><img src="${u('c1')}" alt=""><img class="art-half" src="${homeArt?.degraded ?? ''}" alt=""><i class="art-line"></i></div>`;
  }
  if (t === 'android') {
    return `<div class="art art-motion"><img src="${u('a1')}" alt=""><span class="art-strip">${[0, 1, 2, 3].map((n) => `<img src="${u('a1')}" alt="" style="object-position:${20 + n * 20}% 50%">`).join('')}</span></div>`;
  }
  return `<div class="art art-live"><span class="art-card art-back"><img src="${u('i3')}" alt=""></span><span class="art-card art-front"><img src="${u('i1')}" alt=""><i class="art-play"></i></span></div>`;
}
function home() {
  const tiles = TOOLS.map((t) => {
    const n = t === 'compression' ? C().files.length : M(t).items.length;
    return `<button type="button" class="tile" data-a="tool" data-v="${t}">
      ${tileArt(t)}
      <span class="tile-text"><span class="tile-name">${T.toolTitle[t]}</span>
      <span class="tile-desc">${T.entry[t]}</span>
      ${n ? `<span class="tile-count">${n} ${t === 'compression' ? T.files : T.pairs}</span>` : ''}</span></button>`;
  }).join('');
  return `<div class="page page-home">
    <header class="bar">${logo()}${prefs()}</header>
    <main class="home" id="main">
      <div class="home-head"><h1>${T.entry.title}</h1><p>${T.entry.summary}</p></div>
      <div class="tiles">${tiles}</div>
      <p class="home-note"><i class="dot"></i>${T.entry.privacy}</p>
    </main>
    ${footer()}
  </div>`;
}

/* ----------------------------------------------------------- workspace -- */
function workspace() {
  const tool = S.tool;
  const isC = tool === 'compression';
  const m = isC ? null : M(tool);
  const list = isC ? C().files : m.items;
  const empty = !list.length;
  const blocked = isC && S.unsupported;
  const sel = isC ? selFile() : m.items.find((i) => i.id === m.sel);
  const addDisabled = !isC && mLocked(m);
  const tabs = TOOLS.map((t) => {
    const n = t === 'compression' ? C().files.length : M(t).items.length;
    return `<button type="button" class="tab" data-a="tool" data-v="${t}"${tool === t ? ' aria-current="page"' : ''}>${T.tools[t]}${n ? `<span class="tab-n">${n}</span>` : ''}</button>`;
  }).join('');
  let body;
  if (blocked) body = `<div class="state">${stateCard('alert', T.unsupportedTitle, T.unsupportedBody, '<p class="state-meta">Missing: OffscreenCanvas, WebAssembly</p>')}</div>`;
  else if (empty) body = dropArea(tool);
  else {
    const rows = list.map((x) => (isC ? rowC(x) : rowM(m, x))).join('');
    body = `<div class="split" data-pane="${S.pane}">
      <section class="listpane" aria-label="${isC ? T.files : T.pairs}">
        ${isC ? controlsC() : controlsM(m)}
        <div class="rows" role="list" data-scroll="rows" data-drop="${tool}">${rows}</div>
        ${isC ? batchC() : batchM(m)}
      </section>
      <section class="detailpane" aria-label="${sel ? esc(sel.name) : T.selectHint}" data-scroll="detail">
        ${sel ? detailHead(list, sel) + (isC ? detailC(sel) : detailM(m, sel)) : `<p class="muted pad">${T.selectHint}</p>`}
      </section>
    </div>`;
  }
  return `<div class="page page-ws" data-tool="${tool}">
    <header class="bar">
      ${logo()}
      <nav class="tabs" aria-label="${T.toolsNav}">${tabs}</nav>
      <span class="bar-end">${blocked ? '' : btn(T.add, 'add', { kind: 'primary', icon: 'plus', data: { v: tool }, disabled: addDisabled, cls: 'bar-add' })}${prefs()}</span>
    </header>
    <h1 class="sr">${T.toolTitle[tool]}</h1>
    <main class="ws" id="main">${body}</main>
    ${empty || blocked ? footer() : ''}
  </div>`;
}
function stateCard(ic, title, body, extra = '') {
  return `<div class="state-card" role="alert"><span class="state-ic">${icon(ic)}</span><h2>${title}</h2><p>${body}</p>${extra}</div>`;
}
function dropArea(tool) {
  return `<div class="drop" data-drop="${tool}">
    <div class="drop-art" aria-hidden="true"><span></span><span></span><span></span></div>
    <h2>${T.dropTitle[tool]}</h2>
    <p>${T.dropHint[tool]}</p>
    ${btn(T.choose, 'add', { kind: 'primary', data: { v: tool } })}
    <p class="drop-formats">${T.formats[tool]}</p>
  </div>`;
}

/* ------------------------------------------------- compression: list -- */
function rowC(f) {
  const c = C();
  const ready = f.status === 'done';
  const d = ready ? delta(f.size, f.result.size) : null;
  const sub = `${SRC_FORMAT[f.type]}, ${dims(f.w, f.h)}`;
  let end;
  if (ready) end = `<span class="size"><span>${bytes(f.size)}</span><span class="size-to">${bytes(f.result.size)}</span></span><span class="gain gain-${d.cls}">${d.short}</span>`;
  else if (f.status === 'processing') end = `<span class="size"><span>${bytes(f.size)}</span><span class="size-to muted">${Math.round(f.progress)}%</span></span><span class="gain"></span>`;
  else if (f.status === 'error') end = `<span class="size"><span>${bytes(f.size)}</span></span>${btn(T.retry, 'retry', { kind: 'link', data: { id: f.id } })}`;
  else end = `<span class="size"><span>${bytes(f.size)}</span><span class="size-to muted">${f.status === 'cancelled' ? T.status.cancelled : T.status.pending}</span></span><span class="gain"></span>`;
  return `<div class="row${f.id === c.sel ? ' is-sel' : ''}${f.status === 'error' ? ' is-bad' : ''}" role="listitem">
    <button type="button" class="row-hit" data-a="sel" data-id="${f.id}" aria-label="${esc(f.name)}"${f.id === c.sel ? ' aria-current="true"' : ''}></button>
    <span class="thumb${f.alpha ? ' thumb-alpha' : ''}">${IMG[f.id] ? `<img src="${ready ? resultUrl(f) : IMG[f.id].url}" alt="">` : ''}</span>
    <span class="row-main"><span class="row-name">${esc(f.name)}</span>
      <span class="row-sub">${f.status === 'error' ? `<span class="t-bad">${T.errors[f.error]}</span>` : `${sub}${f.custom ? `<span class="custom-mark">${T.custom}</span>` : ''}`}</span></span>
    <span class="row-end">${end}</span>
    <span class="row-act">${ready ? btn(T.download, 'dl', { kind: 'icon', icon: 'download', iconOnly: true, data: { id: f.id } }) : ''}${btn(T.remove, 'remove', { kind: 'icon', icon: 'x', iconOnly: true, data: { id: f.id }, cls: 'row-remove' })}</span>
    ${f.status === 'processing' ? `<i class="row-progress" style="width:${f.progress}%"></i>` : ''}
  </div>`;
}
function controlsC() {
  const g = C().global;
  const png = g.format === 'oxipng';
  const r = g.resize;
  const more = S.panel === 'more';
  return `<div class="controls">
    <div class="seg seg-format" role="radiogroup" aria-label="${T.format}">${FORMATS.map((x) => `<button type="button" role="radio" aria-checked="${g.format === x.id}" data-a="gformat" data-v="${x.id}">${x.label}</button>`).join('')}</div>
    <label class="q${png ? ' is-off' : ''}"><span>${T.quality}</span>
      <input class="range" type="range" min="0" max="100" value="${png ? 100 : g.quality}" data-set="gquality" data-k="gq" style="--v:${png ? 100 : g.quality}%" aria-label="${T.quality}"${png ? ' disabled' : ''}>
      <output class="q-val">${png ? '—' : g.quality}</output></label>
    ${btn(T.settings, 'panel', { kind: 'ghost', icon: 'sliders', expanded: more, cls: 'more-btn', data: { v: 'more' } })}
    ${r.enabled ? `<span class="controls-note">${T.resize}: ${r.mode === 'percentage' ? `${r.percentage}%` : `${r.maxWidth} × ${r.maxHeight}`}</span>` : ''}
  </div>
  ${more ? `<div class="scrim scrim-panel" data-a="panel-close"></div><div class="panel" role="dialog" aria-label="${T.settings}">
    <div class="panel-head"><h2>${T.settings}</h2>${btn(T.close, 'panel-close', { kind: 'icon', icon: 'x', iconOnly: true })}</div>
    <div class="panel-body" data-scroll="panel">${withScope('global', () => settingsForm(['presets', 'format', 'quality', 'resize', 'advanced', 'reset']))}</div></div>` : ''}`;
}
function batchC() {
  const s = summary();
  const d = s.done ? delta(s.before, s.after) : null;
  return `<div class="batch" role="region" aria-label="${T.batchProgress}">
    <div class="batch-text"><strong>${T.completed(s.done, s.total)}</strong>
      ${d ? `<span>${bytes(s.before)} <span class="muted">to</span> ${bytes(s.after)} <span class="gain-${d.cls}">${d.text}</span></span>` : ''}
      ${s.failed ? `<span class="t-bad">${s.failed} failed</span>` : ''}</div>
    <div class="batch-actions">
      ${s.busy ? btn(T.cancelProcessing, 'cancel-all', { kind: 'quiet' }) : ''}${btn(T.clearAll, 'clear', { kind: 'quiet', data: { v: 'compression' } })}
      ${btn(C().zipping ? T.packing : T.downloadZip(s.done), 'zip', { kind: 'primary', icon: 'download', disabled: !s.done || C().zipping, data: { v: 'compression' } })}
    </div>
    ${s.busy ? `<i class="batch-progress" style="width:${(s.done / s.total) * 100}%"></i>` : ''}
  </div>`;
}

/* ----------------------------------------------- compression: detail -- */
function detailHead(list, sel) {
  const i = list.indexOf(sel);
  return `<div class="dhead">
    ${btn(T.back, 'back', { kind: 'quiet', icon: 'left', cls: 'dhead-back' })}
    <span class="dhead-name">${esc(sel.name)}</span>
    <span class="dhead-nav">${btn(T.previous, 'prev', { kind: 'icon', icon: 'left', iconOnly: true, disabled: i === 0 })}<span class="dhead-i">${i + 1} / ${list.length}</span>${btn(T.next, 'next', { kind: 'icon', icon: 'right', iconOnly: true, disabled: i === list.length - 1 })}</span>
  </div>`;
}
function detailC(f) {
  const ready = f.status === 'done';
  const d = ready ? delta(f.size, f.result.size) : null;
  const fmt = FORMATS.find((x) => x.id === effective(f).format).label;
  return `${viewer(f)}
  <div class="facts">
    <div class="fact"><span class="fact-k">${T.original}</span><span class="fact-v">${bytes(f.size)}</span><span class="fact-s">${SRC_FORMAT[f.type]}, ${dims(f.w, f.h)}</span></div>
    <div class="fact"><span class="fact-k">${T.result}</span><span class="fact-v">${ready ? bytes(f.result.size) : '—'}</span><span class="fact-s">${ready ? `${fmt}, ${dims(f.result.w, f.result.h)}` : f.status === 'error' ? T.status.error : T.notReady}</span></div>
    <div class="fact fact-gain">${ready ? `<span class="gain-big gain-${d.cls}">${d.text}</span>` : ''}
      ${btn(T.downloadThis, 'dl', { kind: 'primary', icon: 'download', data: { id: f.id }, disabled: !ready })}</div>
  </div>
  <div class="scope">
    <div class="scope-head"><span class="label">${T.applyTo}</span>
      <div class="seg" role="radiogroup" aria-label="${T.applyTo}">
        <button type="button" role="radio" aria-checked="${!f.custom}" data-a="scope" data-v="all">${T.allImages}</button>
        <button type="button" role="radio" aria-checked="${!!f.custom}" data-a="scope" data-v="this">${T.thisImage}</button>
      </div></div>
    <p class="hint">${f.custom ? T.customHint : T.globalHint}</p>
    ${f.custom ? `<div class="scope-form">${withScope('image', () => settingsForm(['presets', 'format', 'quality', 'resize', 'advanced']))}</div>` : ''}
  </div>`;
}
function viewer(f) {
  const c = C();
  const orig = IMG[f.id]?.url;
  const ready = f.status === 'done';
  const res = ready ? resultUrl(f) : null;
  const mode = ready ? c.view : 'original';
  const z = c.zoom;
  const alpha = f.alpha && (effective(f).format !== 'mozjpeg' || !ready);
  let body;
  if (mode === 'two') {
    body = `<div class="two"><figure><img src="${orig}" alt="${T.original}" style="--z:${z}"><figcaption>${T.original}</figcaption></figure><figure><img src="${res}" alt="${T.result}" style="--z:${z}"><figcaption>${T.result}</figcaption></figure></div>`;
  } else {
    body = `<div class="frame" data-split-area><div class="zoomer" style="--z:${z}">
      <img src="${mode === 'result' ? res : orig}" alt="${mode === 'result' ? T.result : T.original}" draggable="false">
      ${mode === 'split' ? `<img class="split-top" src="${res}" alt="${T.result}" style="clip-path:inset(0 0 0 ${c.split}%)" draggable="false">
        <div class="split-handle" style="left:${c.split}%"><span class="split-knob" role="slider" tabindex="0" aria-label="${T.viewTitles.split}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(c.split)}" data-k="split-knob"></span></div>
        <span class="split-tag split-tag-l">${T.original}</span><span class="split-tag split-tag-r">${T.result}</span>` : ''}
    </div></div>`;
  }
  const note = f.status === 'error'
    ? `<div class="stage-note is-bad" role="alert">${icon('alert')}<span>${T.errors[f.error]}</span>${btn(T.retry, 'retry', { kind: 'small', data: { id: f.id } })}</div>`
    : !ready ? `<div class="stage-note" role="status"><span class="spinner"></span><span>${f.result ? T.updating : T.processing}</span></div>` : '';
  return `<div class="viewer">
    <div class="viewbar">
      <div class="seg seg-small" role="radiogroup" aria-label="${T.compareMode}">${['original', 'split', 'two', 'result'].map((v) => `<button type="button" role="radio" aria-checked="${mode === v}" title="${T.viewTitles[v]}" data-a="view" data-v="${v}"${ready ? '' : ' disabled'}>${T.views[v]}</button>`).join('')}</div>
      <div class="zoom">
        ${btn(T.zoomOut, 'zoom', { kind: 'icon', icon: 'zout', iconOnly: true, data: { v: 'out' }, disabled: z <= 1 })}
        <button type="button" class="btn btn-icon zoom-val" data-a="zoom" data-v="fit" title="${T.fitZoom}">${z === 1 ? T.fitZoom : `${z * 100}%`}</button>
        ${btn(T.zoomIn, 'zoom', { kind: 'icon', icon: 'zin', iconOnly: true, data: { v: 'in' }, disabled: z >= 4 })}
        ${btn(T.fullscreen, 'fullscreen', { kind: 'icon', icon: 'expand', iconOnly: true })}
      </div>
    </div>
    <div class="stage${alpha ? ' is-alpha' : ''}" data-stage>${body}${note}</div>
  </div>`;
}

/* ------------------------------------------------------- settings form -- */
function withScope(scope, fn) {
  const keep = editScope;
  editScope = scope;
  try { return fn().replaceAll('data-a="', `data-scope="${scope}" data-a="`).replaceAll('data-set="', `data-scope="${scope}" data-set="`); } finally { editScope = keep; }
}
function sw(key, on, label) {
  return `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-a="adv" data-v="${key}"><i></i></button>`;
}
function sel(key, value, options, label) {
  return `<select class="select" data-set="${key}" aria-label="${esc(label)}">${options.map(([v, l]) => `<option value="${v}"${String(value) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
function opt([label, hint], control) {
  return `<div class="opt"><span class="opt-text"><span class="label">${label}</span><span class="hint">${hint}</span></span>${control}</div>`;
}
function settingsForm(parts) {
  const { s } = settingsTarget(editScope === 'global');
  const out = [];
  if (parts.includes('presets')) {
    out.push(`<div class="fld"><span class="label">${T.presets}</span><div class="presets">${PRESETS.map((p) => {
      const on = p.s.format === s.format && p.s.quality === s.quality;
      return `<button type="button" class="preset" data-a="preset" data-v="${p.id}" aria-pressed="${on}"><span>${p.label}</span><span class="preset-d">${p.desc}</span></button>`;
    }).join('')}</div></div>`);
  }
  if (parts.includes('format')) {
    out.push(`<div class="fld"><span class="label">${T.format}</span>
      <div class="seg seg-fill" role="radiogroup" aria-label="${T.format}">${FORMATS.map((x) => `<button type="button" role="radio" aria-checked="${s.format === x.id}" data-a="format" data-v="${x.id}">${x.label}</button>`).join('')}</div>
      <p class="hint">${FORMATS.find((x) => x.id === s.format).note}</p></div>`);
  }
  if (parts.includes('quality')) {
    const png = s.format === 'oxipng';
    const v = png ? 100 : s.quality;
    out.push(`<div class="fld${png ? ' is-off' : ''}"><div class="fld-row"><span class="label">${T.quality}</span>
      <input class="num" type="number" min="0" max="100" value="${v}" data-set="quality" aria-label="Quality value"${png ? ' disabled' : ''}></div>
      <input class="range" type="range" min="0" max="100" value="${v}" data-set="quality" style="--v:${v}%" aria-label="${T.quality}"${png ? ' disabled' : ''}>
      <p class="hint">${png ? T.losslessHint : T.qualityHint}</p></div>`);
  }
  if (parts.includes('resize')) {
    const r = s.resize;
    let body = '';
    if (r.enabled) {
      body = `<div class="seg seg-fill" role="radiogroup" aria-label="${T.resize}">
        <button type="button" role="radio" aria-checked="${r.mode === 'absolute'}" data-a="rmode" data-v="absolute">${T.pixels}</button>
        <button type="button" role="radio" aria-checked="${r.mode === 'percentage'}" data-a="rmode" data-v="percentage">${T.percentage}</button></div>`;
      if (r.mode === 'absolute') {
        const contain = r.method === 'contain';
        body += `<div class="pair">
          <label class="mini"><span class="label">${contain ? T.maxWidth : T.width}</span><input class="num num-wide" type="number" min="1" value="${r.maxWidth}" data-set="maxWidth"></label>
          <label class="mini"><span class="label">${contain ? T.maxHeight : T.height}</span><input class="num num-wide" type="number" min="1" value="${r.maxHeight}" data-set="maxHeight"></label></div>
          <label class="mini"><span class="label">${T.method}</span>${sel('method', r.method, Object.entries(T.fit), T.method)}</label>
          ${contain ? `<p class="hint">${T.containHint}</p>` : ''}`;
      } else {
        body += `<div class="fld-row"><span class="label">${T.percentage}</span><input class="num" type="number" min="1" max="100" value="${r.percentage}" data-set="percentage" aria-label="${T.percentage}"></div>
          <input class="range" type="range" min="1" max="100" value="${r.percentage}" data-set="percentage" style="--v:${r.percentage}%" aria-label="${T.percentage}">`;
      }
    }
    out.push(`<div class="fld"><div class="fld-row"><span class="label">${T.resize}</span>${sw('resize', r.enabled, T.resize)}</div>${body}</div>`);
  }
  if (parts.includes('advanced')) {
    const a = s.advanced;
    let rows = '';
    if (s.format === 'mozjpeg') rows = opt(T.adv.progressive, sw('progressive', a.progressive ?? true, T.adv.progressive[0]))
      + opt(T.adv.chroma, sel('chroma_subsample', a.chroma_subsample ?? 2, [[1, '4:4:4'], [2, '4:2:0']], T.adv.chroma[0]))
      + opt(T.adv.trellis, sw('trellis_multipass', a.trellis_multipass ?? false, T.adv.trellis[0]));
    if (s.format === 'webp') rows = opt(T.adv.lossless, sw('lossless', a.lossless === 1, T.adv.lossless[0]))
      + opt(T.adv.method, sel('webp_method', a.method ?? 4, [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n]), T.adv.method[0]))
      + opt(T.adv.alpha, sw('alpha_compression', (a.alpha_compression ?? 1) === 1, T.adv.alpha[0]));
    if (s.format === 'oxipng') rows = opt(T.adv.interlace, sw('interlace', a.interlace ?? false, T.adv.interlace[0]));
    if (s.format === 'avif') rows = opt(T.adv.speed, sel('speed', a.speed ?? 6, [...Array(11).keys()].map((n) => [n, n]), T.adv.speed[0]))
      + opt(T.adv.chroma, sel('subsample', a.subsample ?? 1, [[3, '4:4:4'], [1, '4:2:0']], T.adv.chroma[0]));
    out.push(`<details class="adv"${S.advOpen ? ' open' : ''} data-adv><summary><span class="label">${T.advanced}</span></summary><div>${rows}</div></details>`);
  }
  if (parts.includes('reset')) out.push(`<div class="fld-end">${btn(T.reset, 'reset', { kind: 'quiet' })}</div>`);
  return out.join('');
}

/* ------------------------------------------------------ motion: views -- */
function rowM(m, item) {
  const j = m.jobs[item.id];
  const out = j?.status === 'done' ? j.out : null;
  const err = item.issue ?? (j?.status === 'error' ? j.error : null);
  let end;
  if (out) end = `<span class="size">${out.jpg ? `<span>JPG ${bytes(out.jpg)}</span>` : ''}${out.mp4 ? `<span class="size-to">MP4 ${bytes(out.mp4)}</span>` : ''}</span><span class="gain gain-good">${icon('check')}</span>`;
  else if (j?.status === 'processing') end = `<span class="size"><span>${bytes(itemSize(m, item))}</span><span class="size-to muted">${Math.round(j.progress)}%</span></span><span class="gain"></span>`;
  else if (err) end = `<span class="size"><span>${bytes(itemSize(m, item))}</span><span class="size-to t-bad">${T.mstatus.error}</span></span><span class="gain"></span>`;
  else end = `<span class="size"><span>${bytes(itemSize(m, item))}</span><span class="size-to muted">${T.mstatus.queued}</span></span><span class="gain"></span>`;
  return `<div class="row${item.id === m.sel ? ' is-sel' : ''}${err ? ' is-bad' : ''}" role="listitem">
    <button type="button" class="row-hit" data-a="sel" data-id="${item.id}" aria-label="${esc(item.name)}"${item.id === m.sel ? ' aria-current="true"' : ''}></button>
    <span class="thumb">${IMG[item.id] ? `<img src="${IMG[item.id].url}" alt="">` : ''}</span>
    <span class="row-main"><span class="row-name">${esc(item.name)}</span>
      <span class="row-sub">${err ? `<span class="t-bad">${T.errors[err]}</span>` : `${T.kinds[item.kind]}, ${itemFiles(item)}`}</span></span>
    <span class="row-end">${end}</span>
    <span class="row-act">${out ? btn(T.download, 'dl', { kind: 'icon', icon: 'download', iconOnly: true, data: { id: item.id } }) : ''}</span>
    ${j?.status === 'processing' ? `<i class="row-progress" style="width:${j.progress}%"></i>` : ''}
  </div>`;
}
function controlsM(m) {
  if (m.android) return `<div class="controls controls-text"><span>${T.lossless}</span></div>`;
  const s = m.settings;
  const locked = mLocked(m);
  const more = S.panel === 'more';
  return `<div class="controls">
    <span class="controls-sum">${T.vpresets[s.preset]}, ${s.fps === 'source' ? T.sourceFps : '30 fps'}, ${T.jpegQuality} ${s.quality}${s.audio ? '' : ''}</span>
    ${btn(T.conversion, 'panel', { kind: 'ghost', icon: 'sliders', expanded: more, cls: 'more-btn', data: { v: 'more' } })}
  </div>
  ${more ? `<div class="scrim scrim-panel" data-a="panel-close"></div><div class="panel" role="dialog" aria-label="${T.conversion}">
    <div class="panel-head"><h2>${T.conversion}</h2>${btn(T.close, 'panel-close', { kind: 'icon', icon: 'x', iconOnly: true })}</div>
    <div class="panel-body">
      <fieldset class="mset"${locked ? ' disabled' : ''}>
        <label class="mini"><span class="label">${T.preset}</span>${sel('vpreset', s.preset, Object.entries(T.vpresets), T.preset)}</label>
        <label class="mini"><span class="label">${T.fps}</span>${sel('fps', s.fps, [['source', T.sourceFps], ['30', '30 fps']], T.fps)}</label>
        <div class="fld"><div class="fld-row"><span class="label">${T.jpegQuality}</span><input class="num" type="number" min="1" max="100" value="${s.quality}" data-set="mquality" aria-label="${T.jpegQuality}"></div>
          <input class="range" type="range" min="1" max="100" value="${s.quality}" data-set="mquality" style="--v:${s.quality}%" aria-label="${T.jpegQuality}"></div>
        <div class="fld-row"><span class="label">${T.audio}</span><button type="button" class="switch" role="switch" aria-checked="${s.audio}" aria-label="${T.audio}" data-a="maudio"${locked ? ' disabled' : ''}><i></i></button></div>
      </fieldset>
      ${locked && !m.running ? `<p class="hint">${T.lockedHint}</p>` : ''}
      <details class="adv"><summary><span class="label">${T.pairingHelp}</span></summary><div><p class="hint">${T.pairing}</p><p class="hint">${T.iosNote}</p><p class="hint">${T.offline}</p></div></details>
    </div></div>` : ''}`;
}
function batchM(m) {
  const total = m.items.length;
  const done = mDone(m);
  const failed = m.items.filter((i) => i.issue || m.jobs[i.id]?.status === 'error').length;
  const pending = m.items.filter((i) => !i.issue && m.jobs[i.id]?.status !== 'done').length;
  const allDone = pending === 0 && done > 0;
  const started = Object.keys(m.jobs).length > 0;
  const live = m.queue.length ? (m.jobs[m.queue[0]]?.progress ?? 0) : 0;
  let primary;
  if (m.running) primary = btn(T.cancel, 'mcancel', { kind: 'ghost' });
  else if (allDone) primary = btn(m.exporting ? T.exporting : T.zip, 'zip', { kind: 'primary', icon: 'download', disabled: m.exporting, data: { v: S.tool } });
  else primary = btn(started && done ? T.retryUnfinished : T.start, 'run', { kind: 'primary' });
  return `<div class="batch" role="region" aria-label="${T.batchProgress}">
    <div class="batch-text"><strong>${T.completed(done, total)}</strong>${failed ? `<span class="t-bad">${failed} failed</span>` : ''}</div>
    <div class="batch-actions">
      ${allDone ? btn(T.newBatch, 'clear', { kind: 'quiet', data: { v: S.tool } }) : btn(T.clearQueue, 'clear', { kind: 'quiet', disabled: m.running || m.exporting, data: { v: S.tool } })}
      ${primary}
    </div>
    ${m.running ? `<i class="batch-progress" style="width:${((done + live / 100) / total) * 100}%"></i>` : ''}
  </div>`;
}
function detailM(m, item) {
  const j = m.jobs[item.id];
  const done = j?.status === 'done';
  const out = done ? j.out : null;
  const errKey = item.issue ?? (j?.status === 'error' ? j.error : null);
  const hasVideo = m.android || item.kind !== 'still';
  const ar = (item.w / item.h).toFixed(4);
  const dur = item.dur ?? 3;
  const photo = `<figure class="media" style="--ar:${ar}">
    <div class="media-stage" style="aspect-ratio:${item.w}/${item.h}"><img src="${IMG[item.id]?.url ?? ''}" alt="">
      ${btn(T.photoFullscreen, 'fullscreen', { kind: 'icon', icon: 'expand', iconOnly: true, cls: 'media-fs' })}</div>
    <figcaption class="media-cap"><span class="media-k">${T.photo}</span><span class="media-v">${out ? `${dims(out.w, out.h)}, ${bytes(out.jpg)}` : dims(item.w, item.h)}</span>
      ${btn(T.downloadJpg, 'dl', { kind: 'small', icon: 'download', disabled: !done, data: { id: item.id } })}</figcaption></figure>`;
  const video = hasVideo ? `<figure class="media" style="--ar:${ar}">
    <div class="media-stage${m.playing && done ? ' playing' : ''}" style="aspect-ratio:${item.w}/${item.h}"><img src="${IMG[item.id]?.url ?? ''}" alt="">
    <div class="dock" role="group" aria-label="${T.videoControls}">
      ${btn(m.playing ? T.pause : T.play, 'play', { kind: 'icon', icon: m.playing ? 'pause' : 'play', iconOnly: true, disabled: !done })}
      <span class="dock-time" data-play-time>${clock(m.t)} / ${clock(dur)}</span>
      <input class="range dock-seek" type="range" min="0" max="${dur}" step="0.05" value="${m.t}" data-set="seek" aria-label="${T.seek}" style="--v:${(m.t / dur) * 100}%"${done ? '' : ' disabled'} data-play-seek>
      ${btn(m.muted ? T.unmute : T.mute, 'mute', { kind: 'icon', icon: m.muted ? 'mute' : 'vol', iconOnly: true, disabled: !done })}
      ${btn(T.fullscreen, 'fullscreen', { kind: 'icon', icon: 'expand', iconOnly: true, disabled: !done })}
    </div></div>
    <figcaption class="media-cap"><span class="media-k">${T.video}</span><span class="media-v">${out ? `${dims(out.vw, out.vh)}, ${bytes(out.mp4)}` : `${dur.toFixed(1)} s`}</span>
      ${btn(T.downloadMp4, 'dl', { kind: 'small', icon: 'download', disabled: !done, data: { id: item.id } })}</figcaption></figure>` : '';
  const note = errKey
    ? `<div class="inline-note is-bad" role="alert">${icon('alert')}<span>${T.errors[errKey] ?? T.errors.processingFailed}</span>${!item.issue && !m.running ? btn(T.retry, 'run', { kind: 'small' }) : ''}</div>`
    : j?.status === 'processing' ? `<div class="inline-note" role="status"><span class="spinner"></span><span>${T.mstatus.processing} ${Math.round(j.progress)}%</span></div>` : '';
  return `<div class="mdetail">
    <p class="mdetail-sub">${T.kinds[item.kind]}, ${itemFiles(item)}, ${bytes(itemSize(m, item))}</p>
    ${note}
    <div class="medias${hasVideo ? ' medias-2' : ''}">${photo}${video}</div>
    ${m.android ? `<p class="hint">${T.androidNote}</p>` : ''}
  </div>`;
}

/* ---------------------------------------------------- overlays, toasts -- */
function dialog() {
  if (!S.dialog) return '';
  const [title, body] = S.dialog.copy;
  return `<div class="scrim scrim-top"></div><div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-b">
    <h2 id="dlg-t">${title}</h2><p id="dlg-b">${body}</p>
    <div class="dialog-actions">${btn(T.cancel, 'dialog-cancel', { kind: 'ghost' })}${btn(T.confirm, 'dialog-ok', { kind: S.dialog.danger ? 'danger' : 'primary' })}</div></div>`;
}
function toast() {
  if (!S.update) return '';
  return `<div class="toast" role="status"><span>${T.updateReady}</span>${btn(T.refresh, 'refresh', { kind: 'small' })}</div>`;
}

/* -------------------------------------------------------------- render -- */
const app = document.getElementById('app');
let deferred = false;
let dragging = false;
function currentTheme() { return S.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
function render() {
  const a = document.activeElement;
  if (dragging || (a && a.matches?.('input[type=number]') && app.contains(a))) { deferred = true; return; }
  deferred = false;
  const focusKey = a?.dataset?.k ?? (a?.dataset?.a ? `${a.dataset.a}|${a.dataset.v ?? ''}|${a.dataset.id ?? ''}` : null);
  const scrolls = {};
  app.querySelectorAll('[data-scroll]').forEach((el) => { scrolls[el.dataset.scroll] = el.scrollTop; });
  const present = new Set(['.panel', '.dialog', '.scrim', '.toast'].filter((s) => app.querySelector(s)));
  document.documentElement.dataset.theme = currentTheme();
  app.dataset.screenId = S.tool;
  app.innerHTML = (S.tool === 'home' ? home() : workspace()) + dialog() + toast();
  present.forEach((s) => app.querySelectorAll(s).forEach((el) => el.classList.add('no-anim')));
  app.querySelectorAll('[data-scroll]').forEach((el) => { if (scrolls[el.dataset.scroll] != null) el.scrollTop = scrolls[el.dataset.scroll]; });
  if (focusKey && !app.contains(a)) {
    const [act, v, id] = focusKey.split('|');
    const el = app.querySelector(`[data-k="${focusKey}"]`) ?? (act ? app.querySelector(`[data-a="${act}"]${v ? `[data-v="${v}"]` : ''}${id ? `[data-id="${id}"]` : ''}`) : null);
    el?.focus({ preventScroll: true });
  }
  syncReview();
}

/* ------------------------------------------------------------- actions -- */
function selectList() {
  return S.tool === 'compression'
    ? { list: C().files, get: () => C().sel, set: (id) => { C().sel = id; } }
    : { list: M().items, get: () => M().sel, set: (id) => { const m = M(); m.sel = id; m.playing = false; m.t = 0; } };
}
function openTool(t) { S.tool = t; S.panel = null; S.pane = 'list'; }
const actions = {
  tool: (el) => openTool(el.dataset.v),
  home: () => openTool('home'),
  theme: () => { S.theme = currentTheme() === 'dark' ? 'light' : 'dark'; },
  add: (el) => { const t = el.dataset.v; if (t === 'compression') loadImages(); else loadMotion(M(t)); log('files loaded from synthetic fixtures'); },
  sel: (el) => { selectList().set(el.dataset.id); S.pane = 'detail'; C().zoom = 1; },
  back: () => { S.pane = 'list'; },
  prev: () => { const s = selectList(); const i = s.list.findIndex((x) => x.id === s.get()); if (i > 0) s.set(s.list[i - 1].id); },
  next: () => { const s = selectList(); const i = s.list.findIndex((x) => x.id === s.get()); if (i < s.list.length - 1) s.set(s.list[i + 1].id); },
  view: (el) => { C().view = el.dataset.v; },
  zoom: (el) => { const c = C(); c.zoom = el.dataset.v === 'fit' ? 1 : el.dataset.v === 'in' ? Math.min(4, c.zoom * 2) : Math.max(1, c.zoom / 2); },
  fullscreen: (el) => { el.closest('.viewer, .media')?.querySelector('[data-stage], .media-stage')?.requestFullscreen?.().catch(() => {}); },
  retry: (el) => { const f = C().files.find((x) => x.id === el.dataset.id); if (f) requeue([f]); },
  remove: (el) => { const c = C(); c.files = c.files.filter((x) => x.id !== el.dataset.id); if (c.sel === el.dataset.id) { c.sel = c.files[0]?.id ?? null; S.pane = 'list'; } },
  'cancel-all': () => { C().files.forEach((f) => { if (f.status === 'processing' || f.status === 'pending') { f.status = 'cancelled'; f.progress = 0; } }); },
  zip: (el) => {
    const t = el.dataset.v;
    const o = t === 'compression' ? C() : M(t);
    const key = t === 'compression' ? 'zipping' : 'exporting';
    o[key] = true;
    setTimeout(() => { o[key] = false; log('ZIP export, no file is created'); render(); }, 1100);
  },
  clear: (el) => { S.dialog = { copy: T.dialogClear, danger: true, run: () => { const t = el.dataset.v; if (t === 'compression') { C().files = []; C().sel = null; } else { const m = M(t); Object.assign(m, newMotion(m.android), { settings: m.settings }); } S.pane = 'list'; } }; },
  reset: () => { S.dialog = { copy: T.dialogReset, danger: false, run: () => { C().global = defaultGlobal(); requeue(C().files.filter((f) => !f.custom)); } }; },
  'dialog-ok': () => { S.dialog.run(); S.dialog = null; },
  'dialog-cancel': () => { S.dialog = null; },
  dl: () => log('download, no file is created'),
  preset: (el) => { const p = PRESETS.find((x) => x.id === el.dataset.v); patchSettings((s) => { s.format = p.s.format; s.quality = p.s.quality; s.advanced = clone(p.s.advanced); }); },
  format: () => {}, // handled with scope below
  gformat: (el) => { const g = C().global; g.format = el.dataset.v; g.advanced = {}; requeue(C().files.filter((f) => !f.custom)); },
  scope: (el) => {
    const f = selFile();
    if (!f) return;
    if (el.dataset.v === 'this' && !f.custom) f.custom = clone(C().global);
    else if (el.dataset.v === 'all' && f.custom) { f.custom = null; requeue([f]); }
  },
  rmode: (el) => patchSettings((s) => { s.resize.mode = el.dataset.v; }),
  adv: (el) => {
    const k = el.dataset.v;
    if (k === 'resize') return patchSettings((s) => { s.resize.enabled = !s.resize.enabled; });
    patchSettings((s) => {
      const a = s.advanced;
      if (k === 'lossless' || k === 'alpha_compression') a[k] = (a[k] ?? (k === 'alpha_compression' ? 1 : 0)) === 1 ? 0 : 1;
      else a[k] = !(a[k] ?? (k === 'progressive'));
    });
  },
  run: () => mRun(M()),
  mcancel: () => { const m = M(); const id = m.queue[0]; if (id) m.jobs[id] = { status: 'error', progress: 0, error: 'cancelled' }; m.queue.slice(1).forEach((x) => delete m.jobs[x]); m.queue = []; m.running = false; },
  maudio: () => { M().settings.audio = !M().settings.audio; },
  play: () => { const m = M(); m.playing = !m.playing; if (m.playing) startPlayback(m); },
  mute: () => { M().muted = !M().muted; },
  panel: (el) => { S.panel = S.panel === el.dataset.v ? null : el.dataset.v; },
  'panel-close': () => { S.panel = null; },
  refresh: () => { S.update = false; log('reload, the page is not reloaded'); },
};
actions.format = (el) => patchSettings((s) => { s.format = el.dataset.v; s.advanced = {}; });
function startPlayback(m) {
  const item = m.items.find((i) => i.id === m.sel);
  const dur = item?.dur ?? 3;
  const id = setInterval(() => {
    if (!m.playing) return clearInterval(id);
    m.t = m.t + 0.1 >= dur ? 0 : m.t + 0.1;
    const time = app.querySelector('[data-play-time]');
    const seek = app.querySelector('[data-play-seek]');
    if (time) time.textContent = `${clock(m.t)} / ${clock(dur)}`;
    if (seek) { seek.value = m.t; seek.style.setProperty('--v', `${(m.t / dur) * 100}%`); }
  }, 100);
}

/* -------------------------------------------------------------- events -- */
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled || !app.contains(el)) return;
  const fn = actions[el.dataset.a];
  if (!fn) return;
  editScope = el.dataset.scope ?? 'global';
  fn(el);
  editScope = 'global';
  render();
});
app.addEventListener('toggle', (e) => { if (e.target.matches?.('[data-adv]')) S.advOpen = e.target.open; }, true);

function applySetting(el, commit) {
  const k = el.dataset.set;
  const v = el.value;
  const num = Number(v);
  if (k === 'lang') { S.lang = v; log('the prototype is English only'); return true; }
  if (k === 'seek') { M().t = num; el.style.setProperty('--v', `${(num / el.max) * 100}%`); return false; }
  if (el.type === 'range') {
    el.style.setProperty('--v', `${((num - el.min) / (el.max - el.min)) * 100}%`);
    const pair = el.closest('.fld, .q')?.querySelector('input[type=number], output');
    if (pair) { if (pair.tagName === 'INPUT') pair.value = v; else pair.textContent = v; }
  }
  if (!commit) return false;
  editScope = el.dataset.scope ?? 'global';
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(n || lo)));
  let changed = true;
  switch (k) {
    case 'quality': patchSettings((s) => { s.quality = clamp(num, 0, 100); }); break;
    case 'gquality': C().global.quality = clamp(num, 0, 100); requeue(C().files.filter((f) => !f.custom)); break;
    case 'maxWidth': case 'maxHeight': patchSettings((s) => { s.resize[k] = clamp(num, 1, 16384); }); break;
    case 'percentage': patchSettings((s) => { s.resize.percentage = clamp(num, 1, 100); }); break;
    case 'method': patchSettings((s) => { s.resize.method = v; }); break;
    case 'chroma_subsample': case 'speed': case 'subsample': patchSettings((s) => { s.advanced[k] = num; }); break;
    case 'webp_method': patchSettings((s) => { s.advanced.method = num; }); break;
    case 'vpreset': M().settings.preset = v; break;
    case 'fps': M().settings.fps = v; break;
    case 'mquality': M().settings.quality = clamp(num, 1, 100); break;
    default: changed = false;
  }
  editScope = 'global';
  return changed;
}
app.addEventListener('input', (e) => { if (e.target.dataset?.set) applySetting(e.target, false); });
app.addEventListener('change', (e) => {
  const el = e.target;
  if (!el.dataset?.set || el.type === 'number') return;
  if (applySetting(el, true)) render();
});
app.addEventListener('keydown', (e) => {
  const el = e.target;
  if (el.matches?.('input[type=number]')) {
    if (e.key === 'Enter') { applySetting(el, true); el.blur(); render(); }
    if (e.key === 'Escape') { el.value = el.defaultValue; el.blur(); }
  }
  if (el.matches?.('.split-knob') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    C().split = Math.max(0, Math.min(100, C().split + (e.key === 'ArrowLeft' ? -5 : 5)));
    render();
  }
});
app.addEventListener('focusout', (e) => {
  const el = e.target;
  if (el.matches?.('input[type=number]') && el.value !== el.defaultValue) applySetting(el, true);
  setTimeout(() => { if (deferred) render(); });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (S.dialog) S.dialog = null;
    else if (S.panel) S.panel = null;
    else if (S.pane === 'detail') S.pane = 'list';
    else return;
    render();
    return;
  }
  if (S.tool !== 'home' && !e.target.matches?.('input, select, textarea, [role=slider]') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    (e.key === 'ArrowUp' ? actions.prev : actions.next)();
    render();
  }
});
app.addEventListener('pointerdown', (e) => {
  if (e.target.matches?.('input[type=range]')) dragging = true;
  const area = e.target.closest('[data-split-area]');
  if (!area || C().view !== 'split' || e.target.closest('button')) return;
  dragging = true;
  const move = (ev) => {
    const r = area.querySelector('.zoomer').getBoundingClientRect();
    C().split = Math.max(0, Math.min(100, ((ev.clientX - r.left) / r.width) * 100));
    const top = area.querySelector('.split-top');
    const handle = area.querySelector('.split-handle');
    if (top) top.style.clipPath = `inset(0 0 0 ${C().split}%)`;
    if (handle) handle.style.left = `${C().split}%`;
  };
  move(e);
  area.setPointerCapture(e.pointerId);
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerup', () => { area.removeEventListener('pointermove', move); dragging = false; render(); }, { once: true });
});
window.addEventListener('pointerup', () => { if (dragging) { dragging = false; setTimeout(render); } });
app.addEventListener('dragover', (e) => { const z = e.target.closest('[data-drop]'); if (z) { e.preventDefault(); z.classList.add('is-over'); } });
app.addEventListener('dragleave', (e) => e.target.closest('[data-drop]')?.classList.remove('is-over'));
app.addEventListener('drop', (e) => {
  const z = e.target.closest('[data-drop]');
  if (!z) return;
  e.preventDefault();
  if (z.dataset.drop !== 'compression' && mLocked(M(z.dataset.drop))) return;
  actions.add({ dataset: { v: z.dataset.drop } });
  render();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());

/* --------------------------------------------------------- review bar -- */
// Review chrome sits outside #app and is not product content.
const review = document.getElementById('review');
function syncReview() {
  review.querySelectorAll('[data-st]').forEach((b) => b.setAttribute('aria-pressed', String(!!S[b.dataset.st])));
  review.querySelectorAll('[data-vp]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vp === (document.body.dataset.vp ?? 'full'))));
}
review.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.st) S[b.dataset.st] = !S[b.dataset.st];
  if (b.dataset.vp) document.body.dataset.vp = b.dataset.vp;
  if (b.dataset.fx === 'load') { loadImages(); loadMotion(S.android); loadMotion(S.ios); log('all fixtures loaded'); }
  if (b.dataset.fx === 'empty') { C().files = []; C().sel = null; Object.assign(S.android, newMotion(true)); Object.assign(S.ios, newMotion(false)); S.pane = 'list'; }
  if (b.dataset.fx === 'done') {
    loadImages();
    C().files.forEach((f) => { const r = estimateImage(f, effective(f)); if (r.error) { f.status = 'error'; f.error = r.error; } else { f.status = 'done'; f.result = r; f.progress = 100; } });
    for (const m of [S.android, S.ios]) {
      loadMotion(m);
      m.items.forEach((i) => { if (!i.issue) m.jobs[i.id] = i.fails ? { status: 'error', progress: 0, error: i.fails } : { status: 'done', progress: 100, out: mOutputs(m, i) }; });
    }
    log('completed batches from synthetic fixtures');
  }
  render();
});

app.innerHTML = '<div class="boot"><span class="spinner"></span></div>';
prepareImages().then(render);
