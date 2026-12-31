import * as React from 'react';

let io: IntersectionObserver | null = null;
const told = new WeakMap<Element, (near: boolean) => void>();

/** Whether a box is on the screen or about to be. One observer for all of them. */
export function useNear<T extends Element>() {
  const [near, setNear] = React.useState(false);
  const ref = React.useRef<T>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') return setNear(true);
    io ??= new IntersectionObserver(
      (list) => list.forEach((e) => told.get(e.target)?.(e.isIntersecting)),
      { rootMargin: '400px' },
    );
    told.set(el, setNear);
    io.observe(el);
    return () => {
      io?.unobserve(el);
      told.delete(el);
    };
  }, []);
  return [ref, near] as const;
}
