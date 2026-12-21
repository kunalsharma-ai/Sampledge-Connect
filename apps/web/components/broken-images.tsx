'use client';
import * as React from 'react';

/**
 * One app-wide guard for pictures that can't load (deleted file, wrong address, offline): the
 * browser's broken-image icon and alt text never show. A failed `<img>` gets `data-broken` and
 * is hidden in place (globals.css), so whatever sits behind it (initials, a gradient, a tile
 * colour) shows and the layout doesn't jump. A later successful load clears the mark.
 * People's photos use `Avatar`, which swaps to initials itself (docs/profiles.md).
 */
export function BrokenImages() {
  React.useEffect(() => {
    const mark = (img: HTMLImageElement) => img.setAttribute('data-broken', '');
    const onError = (e: Event) => {
      if (e.target instanceof HTMLImageElement) mark(e.target);
    };
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement) e.target.removeAttribute('data-broken');
    };
    // Load/error don't bubble: listen in the capture phase to see every picture.
    document.addEventListener('error', onError, true);
    document.addEventListener('load', onLoad, true);
    // Pictures that already failed before this ran.
    for (const img of Array.from(document.images))
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) mark(img);
    return () => {
      document.removeEventListener('error', onError, true);
      document.removeEventListener('load', onLoad, true);
    };
  }, []);
  return null;
}
