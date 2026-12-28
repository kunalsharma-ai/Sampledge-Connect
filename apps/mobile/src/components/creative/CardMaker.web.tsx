import { forwardRef, useImperativeHandle } from 'react';
import type { Maker } from './CardMaker';

/** The phone app in a browser can't hold our maker page; the web app makes files itself. */
export const CardMaker = forwardRef<Maker>(function CardMaker(_, ref) {
  useImperativeHandle(ref, () => ({
    make: () => Promise.reject(new Error('Pictures and videos are made in the phone or web app.')),
  }));
  return null;
});
