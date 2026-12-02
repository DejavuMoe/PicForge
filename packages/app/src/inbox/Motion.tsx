import { useEffect, useRef, useState } from 'react';
import { drawHalo, drawRefinement, prepareRefinement, type Refinement } from './dither';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function colour(element: Element, name: string): [number, number, number] {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  element.append(probe);
  const [r, g, b] = getComputedStyle(probe)
    .color.match(/[\d.]+/g)!
    .map(Number);
  probe.remove();
  return [r, g, b];
}

/**
 * Over a card's picture while its first result is being made: the picture
 * refines from coarse blocks as `progress` advances, and is gone once it has
 * arrived. Progress is followed, never invented; it is only kept from jumping.
 */
export function Refining({
  src,
  progress,
  done,
}: {
  src: string;
  progress: number;
  done: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(0);
  target.current = done ? 1 : progress;
  const [gone, setGone] = useState(still);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    let shown = 0;
    let last = 0;
    let prepared: Refinement | undefined;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(element.clientWidth * ratio);
    const height = Math.round(element.clientHeight * ratio);
    element.width = width;
    element.height = height;
    const context = element.getContext('2d')!;
    const picture = new Image();
    const tick = (now: number) => {
      // A full pass takes at least half a second, so a fast job is still seen arriving.
      const step = last ? (now - last) / 500 : 0;
      last = now;
      shown = Math.min(target.current, shown + step);
      if (prepared) drawRefinement(context, prepared, width, height, shown);
      if (shown >= 1) setGone(true);
      else frame = requestAnimationFrame(tick);
    };
    picture.onload = () => {
      prepared = prepareRefinement(
        picture,
        width,
        height,
        colour(element, '--nx-ink'),
        colour(element, '--nx-sunk'),
      );
      frame = requestAnimationFrame(tick);
    };
    picture.onerror = () => setGone(true);
    picture.src = src;
    return () => cancelAnimationFrame(frame);
  }, [src]);

  return gone ? null : <canvas ref={canvas} className="nx-refine" aria-hidden="true" />;
}

/** While a file is dragged over the page: a halo of squares under the pointer. */
export function Halo() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element || still()) return;
    const context = element.getContext('2d')!;
    const ratio = window.devicePixelRatio || 1;
    element.width = window.innerWidth * ratio;
    element.height = window.innerHeight * ratio;
    context.scale(ratio, ratio);
    const ink = getComputedStyle(element).color;
    let at: { x: number; y: number } | undefined;
    let goal = at;
    let strength = 0;
    let frame = 0;
    const move = (event: DragEvent) => {
      goal = { x: event.clientX, y: event.clientY };
      at ??= goal;
    };
    const tick = () => {
      if (at && goal) {
        // Follows the pointer with a little weight, and grows in over a quarter second.
        at = { x: at.x + (goal.x - at.x) * 0.3, y: at.y + (goal.y - at.y) * 0.3 };
        strength = Math.min(1, strength + 1 / 15);
        context.clearRect(0, 0, window.innerWidth, window.innerHeight);
        drawHalo(context, at.x, at.y, strength, ink);
      }
      frame = requestAnimationFrame(tick);
    };
    document.addEventListener('dragover', move);
    frame = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener('dragover', move);
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={canvas} className="nx-halo" aria-hidden="true" />;
}
