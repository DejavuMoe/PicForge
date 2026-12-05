/**
 * The picture as its own progress indicator: it arrives as coarse one-bit
 * blocks and is refined, level by level from the top down, until it is the
 * picture. The scan follows the job's real progress and stops when it stops.
 * The same ordered dither draws the halo under a dragged file.
 *
 * After the "dither upload" study: one visual language for every state, no
 * spinner, and nothing that moves on its own.
 */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

type Rgb = [number, number, number];

/** Where each level starts on the progress scale; the last one is the picture itself. */
const BANDS = [0, 0.06, 0.24, 0.46, 0.7];
/** Blocks across the picture, colours and quantisation of the four dithered levels. */
const LEVELS = [
  { cols: 14, mode: 'ink', steps: 2 },
  { cols: 24, mode: 'ink', steps: 2 },
  { cols: 38, mode: 'grey', steps: 4 },
  { cols: 60, mode: 'colour', steps: 3 },
] as const;

export interface Refinement {
  levels: HTMLCanvasElement[];
  picture: CanvasImageSource;
  /** Source rectangle of the picture that covers the frame. */
  crop: [number, number, number, number];
}

/** Dither `picture`, cropped to cover a `width` × `height` frame, once per level. */
export function prepareRefinement(
  picture: HTMLImageElement,
  width: number,
  height: number,
  ink: Rgb,
  paper: Rgb,
): Refinement {
  const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight);
  const [sw, sh] = [width / scale, height / scale];
  const crop: Refinement['crop'] = [
    (picture.naturalWidth - sw) / 2,
    (picture.naturalHeight - sh) / 2,
    sw,
    sh,
  ];
  const levels = LEVELS.map(({ cols, mode, steps }) => {
    const rows = Math.max(1, Math.round((cols * height) / width));
    const canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    // Drawing small averages each block.
    context.drawImage(picture, ...crop, 0, 0, cols, rows);
    const image = context.getImageData(0, 0, cols, rows);
    const data = image.data;
    const quantise = (value: number, threshold: number) =>
      Math.min(
        1,
        Math.max(0, Math.round((value + (threshold - 0.5) / steps) * (steps - 1)) / (steps - 1)),
      );
    for (let y = 0; y < rows; y += 1)
      for (let x = 0; x < cols; x += 1) {
        const at = (y * cols + x) * 4;
        const threshold = BAYER[(y & 3) * 4 + (x & 3)];
        if (mode === 'colour') {
          for (let c = 0; c < 3; c += 1)
            data[at + c] = quantise(data[at + c] / 255, threshold) * 255;
          continue;
        }
        const light = quantise(
          (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]) / 255,
          threshold,
        );
        for (let c = 0; c < 3; c += 1) data[at + c] = ink[c] + (paper[c] - ink[c]) * light;
      }
    context.putImageData(image, 0, 0);
    return canvas;
  });
  return { levels, picture, crop };
}

/** Draw the state at progress `p` (0 to 1) into a `width` × `height` context. */
export function drawRefinement(
  context: CanvasRenderingContext2D,
  { levels, picture, crop }: Refinement,
  width: number,
  height: number,
  p: number,
): void {
  let level = 0;
  while (level + 1 < BANDS.length && p >= BANDS[level + 1]) level += 1;
  const end = BANDS[level + 1] ?? 1;
  const y = Math.round(((p - BANDS[level]) / (end - BANDS[level])) * height);
  const draw = (index: number, from: number, to: number) => {
    if (to <= from) return;
    context.save();
    context.beginPath();
    context.rect(0, from, width, to - from);
    context.clip();
    if (index >= levels.length) {
      context.imageSmoothingEnabled = true;
      context.drawImage(picture, ...crop, 0, 0, width, height);
    } else {
      context.imageSmoothingEnabled = false;
      context.drawImage(levels[Math.max(0, index)], 0, 0, width, height);
    }
    context.restore();
  };
  // Above the line is the new level; below it, the one before.
  draw(level, y, height);
  draw(level + 1, 0, y);
  if (y > 0 && y < height && level < levels.length) {
    // The line does not paint a colour: it brightens what is under it, leaning
    // towards the accent, so it reads on shadows and highlights alike.
    context.globalCompositeOperation = 'lighter';
    context.fillStyle = 'rgb(54 66 14)';
    context.fillRect(0, y - 1, width, 2);
    context.globalCompositeOperation = 'source-over';
  }
}

/**
 * A radial field of small squares on a 4 px grid, dense at the centre and
 * thinning outwards: the squares are all one size, the dither decides how many.
 */
export function drawHalo(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  strength: number,
  colour: string,
): void {
  const [grid, size, radius] = [4, 2.5, 110];
  context.fillStyle = colour;
  const [left, top] = [Math.floor((x - radius) / grid), Math.floor((y - radius) / grid)];
  const span = Math.ceil((radius * 2) / grid);
  for (let iy = top; iy <= top + span; iy += 1)
    for (let ix = left; ix <= left + span; ix += 1) {
      const distance = Math.hypot(ix * grid - x, iy * grid - y) / radius;
      if (distance >= 1) continue;
      const density = (1 - distance) ** 1.6 * strength;
      if (BAYER[(iy & 3) * 4 + (ix & 3)] < density)
        context.fillRect(ix * grid, iy * grid, size, size);
    }
}
