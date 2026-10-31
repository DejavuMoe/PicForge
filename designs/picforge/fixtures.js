// Synthetic fixtures for the PicForge redesign prototype.
// Every image is drawn procedurally; no personal media is used.

export const MB = 1_000_000;

export const IMAGE_FILES = [
  { id: 'c1', name: 'dune-ridge.jpg', type: 'jpeg', w: 4032, h: 3024, size: 6_214_000, scene: 'dune', seed: 3 },
  { id: 'c2', name: 'harbor-dusk.png', type: 'png', w: 2880, h: 1920, size: 9_830_000, scene: 'dusk', seed: 7 },
  { id: 'c3', name: 'logo-mark.png', type: 'png', w: 1024, h: 1024, size: 412_000, scene: 'logo', alpha: true },
  { id: 'c4', name: 'canyon-wall.webp', type: 'webp', w: 3000, h: 2000, size: 3_120_000, scene: 'canyon', seed: 11 },
  { id: 'c5', name: 'loop.gif', type: 'gif', w: 800, h: 600, size: 2_480_000, scene: 'loop', animated: true },
  { id: 'c6', name: 'scan-0419.jpg', type: 'jpeg', w: 2480, h: 3508, size: 1_960_000, scene: 'paper', broken: true },
];

export const ANDROID_ITEMS = [
  { id: 'a1', name: 'PXL_20260412_081530.MP.jpg', size: 4_812_000, w: 4080, h: 3072, jpg: 3_905_000, mp4: 907_000, dur: 2.9, scene: 'coast', seed: 5 },
  { id: 'a2', name: 'PXL_20260413_174402.MP.jpg', size: 5_140_000, w: 3072, h: 4080, jpg: 4_088_000, mp4: 1_052_000, dur: 3.1, scene: 'forest', seed: 9 },
  { id: 'a3', name: 'IMG_20260415_shared.jpg', size: 1_204_000, w: 1600, h: 1200, scene: 'dusk', seed: 2, fails: 'invalidMotion' },
];

export const IOS_ITEMS = [
  { id: 'i1', name: 'IMG_4127', kind: 'pair', verified: true, files: [['IMG_4127.HEIC', 2_140_000], ['IMG_4127.MOV', 3_420_000]], w: 4032, h: 3024, dur: 2.8, scene: 'city', seed: 4 },
  { id: 'i2', name: 'IMG_4130', kind: 'pair', verified: false, files: [['IMG_4130.HEIC', 1_980_000], ['IMG_4130.MOV', 3_010_000]], w: 3024, h: 4032, dur: 2.6, scene: 'bloom', seed: 8 },
  { id: 'i3', name: 'IMG_4133', kind: 'still', files: [['IMG_4133.HEIC', 2_460_000]], w: 4032, h: 3024, scene: 'dune', seed: 13 },
  { id: 'i4', name: 'IMG_4140', kind: 'pair', issue: 'mismatch', files: [['IMG_4140.HEIC', 2_020_000], ['IMG_4140.MOV', 2_880_000]], w: 4032, h: 3024, scene: 'canyon', seed: 6 },
];

const PALETTES = {
  dune: { sky: ['#9cc4e4', '#f3e3c7'], sun: '#fff4d6', layers: ['#e8b97a', '#d89a5b', '#c27c43', '#9c5a2c'] },
  dusk: { sky: ['#2b2350', '#f08a5d'], sun: '#ffd28a', layers: ['#5b3a64', '#3d2a4d', '#24203a', '#141226'] },
  canyon: { sky: ['#7fb0d8', '#f6d2a8'], sun: '#fff1d0', layers: ['#d3734a', '#b5532f', '#8f3c22', '#5e2716'] },
  coast: { sky: ['#6aa6d6', '#dceaf2'], sun: '#ffffff', layers: ['#8fb7c4', '#4f8ca0', '#2f6478', '#1c3f4d'] },
  forest: { sky: ['#a9c8b8', '#eef1df'], sun: '#fffbe8', layers: ['#7fa07a', '#557a55', '#36573c', '#1e3526'] },
  city: { sky: ['#1d2b4a', '#c9776a'], sun: '#ffd9a0', layers: ['#3a3f5c', '#2b2f47', '#1d2034', '#111322'] },
  bloom: { sky: ['#f3c6d3', '#fff3e6'], sun: '#ffffff', layers: ['#e598b0', '#c96a8c', '#8f4766', '#55283f'] },
  paper: { sky: ['#ecebe6', '#dddbd3'], sun: '#ffffff', layers: ['#cfcdc4', '#c2c0b6', '#b4b1a6', '#a5a296'] },
};

function rng(seed) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function drawLandscape(ctx, w, h, pal, seed) {
  const r = rng(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, pal.sky[0]);
  sky.addColorStop(1, pal.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const sx = w * (0.25 + r() * 0.5);
  const sy = h * (0.22 + r() * 0.15);
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, w * 0.28);
  glow.addColorStop(0, pal.sun);
  glow.addColorStop(0.12, pal.sun);
  glow.addColorStop(0.13, 'rgba(255,255,255,0.35)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  pal.layers.forEach((color, i) => {
    const base = h * (0.48 + i * 0.13);
    const a1 = h * (0.05 + r() * 0.06);
    const f1 = 1.2 + r() * 2.5;
    const p1 = r() * 6.28;
    const a2 = h * 0.015;
    const f2 = 7 + r() * 6;
    const g = ctx.createLinearGradient(0, base - a1, 0, h);
    g.addColorStop(0, color);
    g.addColorStop(1, pal.layers[Math.min(i + 1, pal.layers.length - 1)]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) {
      const t = x / w;
      ctx.lineTo(x, base + Math.sin(t * f1 * 6.28 + p1) * a1 + Math.sin(t * f2 * 6.28) * a2);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    // fine ripples
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      const off = base + 14 + k * 9;
      for (let x = 0; x <= w; x += 6) {
        const t = x / w;
        ctx.lineTo(x, off + Math.sin(t * f1 * 6.28 + p1) * a1 * 0.9 + Math.sin(t * 40 + k) * 1.5);
      }
      ctx.stroke();
    }
  });
}

function drawLogo(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const c = w / 2;
  ctx.fillStyle = '#1f6feb';
  ctx.beginPath();
  ctx.arc(c, c, w * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd33d';
  ctx.beginPath();
  ctx.moveTo(c - w * 0.12, c - w * 0.17);
  ctx.lineTo(c + w * 0.18, c);
  ctx.lineTo(c - w * 0.12, c + w * 0.17);
  ctx.closePath();
  ctx.fill();
}

function drawLoop(ctx, w, h) {
  ctx.fillStyle = '#101418';
  ctx.fillRect(0, 0, w, h);
  const colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#b980f0'];
  colors.forEach((col, i) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w * 0.035;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * (0.08 + i * 0.07), i * 0.9, i * 0.9 + 4.2);
    ctx.stroke();
  });
}

function drawPaper(ctx, w, h) {
  ctx.fillStyle = '#efeee9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c9c7bf';
  for (let i = 0; i < 18; i++) ctx.fillRect(w * 0.12, h * (0.12 + i * 0.04), w * (0.5 + ((i * 37) % 30) / 100), h * 0.012);
}

/** Draws a fixture scene into a canvas of the given preview size. */
export function drawScene(item, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (item.scene === 'logo') drawLogo(ctx, w, h);
  else if (item.scene === 'loop') drawLoop(ctx, w, h);
  else if (item.scene === 'paper') drawPaper(ctx, w, h);
  else drawLandscape(ctx, w, h, PALETTES[item.scene], item.seed ?? 1);
  return canvas;
}

/** Simulated lossy look: posterize and soften according to format/quality. */
export function degrade(canvas, { format, quality, alpha }) {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  if (alpha && format === 'mozjpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  if (format === 'avif' && quality < 60) ctx.filter = `blur(${((60 - quality) / 40).toFixed(2)}px)`;
  ctx.drawImage(canvas, 0, 0);
  ctx.filter = 'none';
  if (format === 'oxipng') return out;
  const levels = Math.round(6 + (quality / 100) ** 1.5 * 58);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  const step = 255 / (levels - 1);
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i] / step) * step;
    d[i + 1] = Math.round(d[i + 1] / step) * step;
    d[i + 2] = Math.round(d[i + 2] / step) * step;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

export function canvasUrl(canvas, alpha) {
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(URL.createObjectURL(blob)), alpha ? 'image/png' : 'image/jpeg', 0.92),
  );
}

/** Deterministic size model used only to make the prototype's numbers plausible. */
export function estimateImage(file, s) {
  if (file.broken) return { error: 'processingFailed' };
  if (file.animated && s.format !== 'webp') return { error: 'animationFormat' };
  const { w, h } = outputDims(file, s.resize);
  const q = s.quality / 100;
  let bpp;
  switch (s.format) {
    case 'mozjpeg': bpp = 0.05 + 0.55 * q ** 2.2; break;
    case 'webp': bpp = s.advanced?.lossless === 1 ? 1.1 : 0.035 + 0.42 * q ** 2.3; break;
    case 'avif': bpp = 0.02 + 0.3 * q ** 2.4; break;
    default: bpp = file.type === 'png' ? 1.6 : 1.9;
  }
  if (file.alpha) bpp *= 0.35;
  if (file.animated) bpp *= 0.9;
  return { size: Math.max(1200, Math.round(w * h * bpp)), w, h };
}

export function outputDims(file, r) {
  if (!r?.enabled) return { w: file.w, h: file.h };
  if (r.mode === 'percentage') return { w: Math.round((file.w * r.percentage) / 100), h: Math.round((file.h * r.percentage) / 100) };
  if (r.method === 'contain') {
    const k = Math.min(1, r.maxWidth / file.w, r.maxHeight / file.h);
    return { w: Math.round(file.w * k), h: Math.round(file.h * k) };
  }
  return { w: r.maxWidth, h: r.maxHeight };
}

export function estimateIos(item, settings) {
  const long = settings.preset === 'compact' ? 1280 : 1920;
  const bitrate = settings.preset === 'quality' ? 1.35 : settings.preset === 'compact' ? 0.55 : 1;
  const heic = item.files[0][1];
  const jpg = Math.round(heic * (0.55 + (settings.quality / 100) ** 2 * 0.6));
  const mov = item.files[1]?.[1];
  const mp4 = mov ? Math.round(mov * 0.48 * bitrate * (settings.audio ? 1 : 0.94)) : 0;
  const scale = Math.min(1, long / Math.max(item.w, item.h));
  return { jpg, mp4, vw: Math.round(item.w * scale), vh: Math.round(item.h * scale) };
}
