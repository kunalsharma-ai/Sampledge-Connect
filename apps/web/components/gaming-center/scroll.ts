import * as React from 'react';

/** A screen inside opens at its top; going back to the shelves shows them where they were left. */
export function useKeptScroll<T extends HTMLElement>(page: string, home: string) {
  const box = React.useRef<T>(null);
  const at = React.useRef(0);
  const isHome = React.useRef(true);
  isHome.current = page === home;
  React.useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = page === home ? at.current : 0;
  }, [page, home]);
  const onScroll = React.useCallback((e: React.UIEvent<HTMLElement>) => {
    if (isHome.current && e.target === e.currentTarget) at.current = e.currentTarget.scrollTop;
  }, []);
  return { ref: box, onScroll };
}
