'use client';
import * as React from 'react';

/**
 * Endless movement (floating shapes, twinkling stars, shines) rests while it is out of sight, in
 * every section, also in ones made later. The box around the moving thing is watched, not the
 * thing itself, which may move out of view on its own. Styles: `[data-rest]` in globals.css.
 */
export function MotionRest() {
  React.useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const moving = new WeakMap<Element, Set<Element>>();
    const known = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list) {
          const all = moving.get(e.target);
          if (!all) continue;
          if (!e.target.isConnected) {
            io.unobserve(e.target);
            moving.delete(e.target);
            for (const el of all) known.delete(el);
            continue;
          }
          for (const el of all) el.toggleAttribute('data-rest', !e.isIntersecting);
        }
      },
      { rootMargin: '160px' },
    );
    const box = (el: Element) => {
      let p = el.parentElement;
      while (p && !(p.clientWidth && p.clientHeight)) p = p.parentElement;
      return p;
    };
    const started = (e: AnimationEvent) => {
      const el = e.target;
      if (!(el instanceof Element) || known.has(el)) return;
      if (
        !getComputedStyle(el, e.pseudoElement || null).animationIterationCount.includes('infinite')
      )
        return;
      const p = box(el);
      if (!p || p === document.body) return;
      known.add(el);
      const all = moving.get(p);
      if (all) {
        all.add(el);
        io.unobserve(p); // asked anew, so the newcomer hears where its box is
      } else moving.set(p, new Set([el]));
      io.observe(p);
    };
    document.addEventListener('animationstart', started, true);
    return () => {
      document.removeEventListener('animationstart', started, true);
      io.disconnect();
      document.querySelectorAll('[data-rest]').forEach((el) => el.removeAttribute('data-rest'));
    };
  }, []);
  return null;
}
