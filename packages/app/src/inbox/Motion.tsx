import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawHalo, drawRefinement, prepareRefinement } from './dither';

export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

/** Load `src` and dither it for `element`'s size; `undefined` if it cannot be shown. */
async function prepareFor(element: HTMLCanvasElement, src: string) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.round(element.clientWidth * ratio);
  const height = Math.round(element.clientHeight * ratio);
  if (!width || !height) return undefined;
  const picture = new Image();
  picture.src = src;
  try {
    await picture.decode();
  } catch {
    return undefined;
  }
  element.width = width;
  element.height = height;
  // The one-bit levels are a positive print in both themes: shadows in the
  // dither's ink, highlights on its paper.
  const prepared = prepareRefinement(
    picture,
    width,
    height,
    colour(element, '--nx-dither-ink'),
    colour(element, '--nx-dither-paper'),
  );
  const context = element.getContext('2d')!;
  return (p: number) => drawRefinement(context, prepared, width, height, p);
}

/**
 * Over a card's picture until its first result has arrived. Waiting, it is
 * the coarsest level and still; working, it refines as `progress` advances;
 * done, it is gone. Progress is followed, never invented: it is only kept from
 * jumping, so a fast job still takes half a second to arrive. Nothing is drawn
 * for a card off screen, and a card that finishes there simply shows its result.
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
  const kick = useRef<() => void>(() => undefined);
  const [gone, setGone] = useState(still);

  useEffect(() => kick.current(), [progress, done]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    let shown = 0;
    let last = 0;
    let draw: ((p: number) => void) | undefined;
    let seen = false;
    let ended = false;
    const tick = (now: number) => {
      frame = 0;
      const step = last ? (now - last) / 500 : 0;
      last = now;
      shown = Math.min(target.current, shown + step);
      draw?.(shown);
      if (shown >= 1) setGone(true);
      else if (shown < target.current) frame = requestAnimationFrame(tick);
      // Held at the job's progress: no frames until it moves again.
      else last = 0;
    };
    kick.current = () => {
      if (draw) {
        if (!frame) frame = requestAnimationFrame(tick);
      } else if (!seen && target.current >= 1) setGone(true);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        seen = true;
        void prepareFor(element, src).then((prepared) => {
          if (ended) return;
          if (!prepared) return setGone(true);
          draw = prepared;
          draw(0);
          frame = requestAnimationFrame(tick);
        });
      },
      { rootMargin: '160px' },
    );
    observer.observe(element);
    return () => {
      ended = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
      kick.current = () => undefined;
    };
  }, [src]);

  return gone ? null : <canvas ref={canvas} className="nx-refine" aria-hidden="true" />;
}

/**
 * Removal plays the arrival backwards and faster: the picture coarsens from
 * the bottom up in a quarter second, the card fades, then `onDone`.
 */
export function Leaving({ src, onDone }: { src: string; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const finish = useRef(onDone);
  finish.current = onDone;
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    let ended = false;
    const fade = () => {
      const card = element.closest('.nx-card');
      if (!card) return finish.current();
      card
        .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' })
        .finished.then(
          () => !ended && finish.current(),
          () => undefined,
        );
    };
    void prepareFor(element, src).then((draw) => {
      if (ended) return;
      if (!draw) return fade();
      let start = 0;
      const tick = (now: number) => {
        start ||= now;
        const p = Math.max(0, 1 - (now - start) / 260);
        draw(p);
        if (p > 0) frame = requestAnimationFrame(tick);
        else fade();
      };
      frame = requestAnimationFrame(tick);
    });
    return () => {
      ended = true;
      cancelAnimationFrame(frame);
    };
  }, [src]);
  return <canvas ref={canvas} className="nx-refine" data-leaving aria-hidden="true" />;
}

let drop: { x: number; y: number; at: number } | undefined;

/** Remember where files were dropped, so the cards they become open from there. */
export function markDrop(x: number, y: number): void {
  drop = { x, y, at: performance.now() };
}

/**
 * A card made from a drop opens as a circle from the point of its edge nearest
 * to where the files landed, later the farther it is, so the drop spreads
 * across the board. Its place is held from the start; only what is drawn changes.
 */
export function useReveal(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !drop || performance.now() - drop.at > 3000 || still()) return;
    const box = element.getBoundingClientRect();
    const x = Math.min(box.width, Math.max(0, drop.x - box.left));
    const y = Math.min(box.height, Math.max(0, drop.y - box.top));
    const distance = Math.hypot(drop.x - box.left - x, drop.y - box.top - y);
    const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y));
    element.style.animation = 'none';
    element.animate(
      [
        { clipPath: `circle(0px at ${x}px ${y}px)` },
        { clipPath: `circle(${radius}px at ${x}px ${y}px)` },
      ],
      {
        duration: 220,
        delay: Math.min(260, distance * 0.35),
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        fill: 'backwards',
      },
    );
  }, [ref]);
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
