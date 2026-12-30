'use client';
import * as React from 'react';

/**
 * A page that turns like paper (docs/learning-hub.md → The book in the hand). The page that is on
 * the screen is copied, only what can be seen of it, and cut into upright strips that hang on one
 * another; the strip at the spine leads and the free edge follows, so the paper bends. The real page
 * is already underneath, so nothing waits for the movement and nothing is read from the copy.
 */
const MS = 820;
const STEPS = 14;
/** 1: the free edge is on the right, as in English; -1: a book that is read from right to left. */
type Side = 1 | -1;
export interface Turn {
  /** On to the next page, or back to the one before. */
  d: 1 | -1;
  rtl: boolean;
}

/** What can be seen of `sheet` inside `box`, as an element of the same size and look. */
function copy(sheet: HTMLElement, box: DOMRect) {
  const r = sheet.getBoundingClientRect();
  const top = Math.max(r.top, box.top);
  const left = Math.max(r.left, box.left);
  const w = Math.min(r.right, box.right) - left;
  const h = Math.min(r.bottom, box.bottom) - top;
  if (w < 40 || h < 40) return null;
  const seen = (e: Element) => {
    const b = e.getBoundingClientRect();
    return b.bottom > top - 40 && b.top < top + h + 40;
  };
  // Containers are copied empty; what stands in them is laid where it is now.
  const shell = sheet.cloneNode(false) as HTMLElement;
  Object.assign(shell.style, { position: 'absolute', margin: '0', left: `${r.left - left}px`, top: `${r.top - top}px`, width: `${r.width}px`, height: `${r.height}px`, maxWidth: 'none' }); // prettier-ignore
  const lay = (from: Element, to: HTMLElement) => {
    for (const e of from.children) {
      if (!(e instanceof HTMLElement) || !seen(e)) continue;
      if (e.hasAttribute('data-leaf-in')) {
        const inner = e.cloneNode(false) as HTMLElement;
        inner.style.position = 'static';
        to.append(inner);
        lay(e, inner);
        continue;
      }
      const b = e.getBoundingClientRect();
      const one = e.cloneNode(true) as HTMLElement;
      Object.assign(one.style, { position: 'absolute', margin: '0', left: `${b.left - r.left}px`, top: `${b.top - r.top}px`, width: `${b.width}px`, height: `${b.height}px` }); // prettier-ignore
      to.append(one);
    }
  };
  lay(sheet, shell);
  // A copy is only a picture: no names, no keys, nothing a test or a reader could take for the page.
  for (const e of [shell, ...shell.querySelectorAll<HTMLElement>('*')])
    for (const a of ['id', 'data-testid', 'role', 'tabindex', 'data-from']) e.removeAttribute(a);
  return { shell, w, h, x: left - box.left, y: top - box.top };
}
type Copy = NonNullable<ReturnType<typeof copy>>;

const div = (cls: string) => {
  const e = document.createElement('div');
  e.className = cls;
  return e;
};
/** Angles of the strips and the shade on them at `p` of the way, 0 lying on the right, 1 gone. */
function bend(p: number, n: number, i: number) {
  const curl = Math.sin(Math.PI * p) * 92;
  // The other half of the book is not on the screen, so the page is let go once it stands up.
  const base = -148 * p - curl * 0.55;
  const step = (k: number) => ((curl * 2) / n) * (1 - k / n);
  let all = base;
  for (let k = 1; k <= i; k++) all += step(k);
  return { turn: i ? step(i) : base, dark: 0.24 * (1 - Math.abs(Math.cos((all * Math.PI) / 180))) };
}
const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;

function play(host: HTMLElement, c: Copy, side: Side, back: boolean) {
  const n = c.w < 520 ? 9 : 14;
  const stage = div('rd-leaf');
  Object.assign(stage.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` }); // prettier-ignore
  const moves: Animation[] = [];
  const time: KeyframeAnimationOptions = { duration: MS, fill: 'both', easing: 'linear', direction: back ? 'reverse' : 'normal' }; // prettier-ignore
  const at = [...Array(STEPS + 1).keys()].map((k) => ease(k / STEPS));
  let hang: HTMLElement = stage;
  const wide = c.w / n;
  for (let i = 0; i < n; i++) {
    const strip = div('rd-strip');
    strip.style.width = `${wide}px`;
    strip.style[side > 0 ? 'left' : 'right'] = i ? `${wide}px` : '0';
    strip.style.transformOrigin = side > 0 ? '0 50%' : '100% 50%';
    const front = div('rd-front');
    const body = c.shell.cloneNode(true) as HTMLElement;
    const slide = div('rd-slide');
    Object.assign(slide.style, { width: `${c.w}px`, height: `${c.h}px`, left: `${side > 0 ? -i * wide : -(n - 1 - i) * wide}px` }); // prettier-ignore
    slide.append(body);
    const [shade, dim] = [div('rd-dim'), div('rd-dim')];
    front.append(slide, shade);
    const rear = div('rd-back');
    rear.append(dim);
    strip.append(front, rear);
    const frames = at.map((p) => bend(p, n, i));
    moves.push(strip.animate(frames.map((f) => ({ transform: `rotateY(${(f.turn * side).toFixed(2)}deg)` })), time)); // prettier-ignore
    for (const s of [shade, dim])
      moves.push(
        s.animate(
          frames.map((f) => ({ opacity: f.dark.toFixed(3) })),
          time,
        ),
      );
    hang.append(strip);
    hang = strip;
  }
  // The shadow the paper throws on the page below, and the way out of sight.
  const cast = div('rd-cast');
  cast.dataset.side = side > 0 ? 'right' : 'left';
  Object.assign(cast.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` }); // prettier-ignore
  moves.push(cast.animate(at.map((p) => ({ opacity: Math.sin(Math.PI * Math.min(1, p * 1.05)).toFixed(3), transform: `scaleX(${(1.15 - p * 0.95).toFixed(3)})` })), time)); // prettier-ignore
  // Not on the paper itself: something see-through would lie flat.
  const air = div('rd-air');
  air.append(stage);
  moves.push(air.animate([{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], time));
  host.append(cast, air);
  return moves;
}

/**
 * `turn` moves the page and shows it as paper. `move` must put the new page on the screen; `ready`
 * says when it is there (a new chapter may still be on its way).
 */
export function useLeaf(on: boolean, box: React.RefObject<HTMLElement | null>) {
  const host = React.useRef<HTMLDivElement>(null);
  const end = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => end.current?.(), []);
  const turn = React.useCallback(
    ({ d, rtl }: Turn, move: () => void, ready: () => boolean = () => true) => {
      end.current?.();
      const [h, b] = [host.current, box.current];
      const find = () => b?.querySelector<HTMLElement>('[data-leaf]') ?? null;
      const sheet = find();
      const old = on && h && b && sheet ? copy(sheet, b.getBoundingClientRect()) : null;
      if (!old) return move();
      const side: Side = rtl ? -1 : 1;
      let moves: Animation[] = [];
      let frame = 0;
      let live = true;
      const stop = () => {
        if (!live) return;
        live = false;
        cancelAnimationFrame(frame);
        for (const m of moves) m.cancel();
        h!.replaceChildren();
        end.current = null;
      };
      end.current = stop;
      const start = (c: Copy, back: boolean) => {
        moves = play(h!, c, side, back);
        void moves[0]!.finished.then(stop, () => undefined);
      };
      if (d > 0) {
        start(old, false);
        return move();
      }
      // Going back, the old page stays where it is until the one before lies on it.
      const still = div('rd-still');
      Object.assign(still.style, { left: `${old.x}px`, top: `${old.y}px`, width: `${old.w}px`, height: `${old.h}px` }); // prettier-ignore
      still.append(old.shell);
      h!.replaceChildren(still);
      move();
      const until = performance.now() + 1500;
      const wait = () => {
        const next = ready() ? find() : null;
        const c = next && copy(next, b!.getBoundingClientRect());
        if (c) start(c, true);
        else if (performance.now() > until) stop();
        else frame = requestAnimationFrame(wait);
      };
      // One frame, so that the browser has scrolled and React has drawn.
      frame = requestAnimationFrame(wait);
    },
    [on, box],
  );
  return { turn, host };
}
