import type { AvatarFigure, AvatarShot } from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

/**
 * Pictures of 3D avatars on the phone. The phone can't draw them itself: the page /avatar-view
 * does, out of sight (components/avatar/AvatarPainter.tsx). Each picture is asked for once; when
 * the page can't be reached or the phone has no 3D, people see the drawn avatar instead.
 */
const KEEP = 250;
/** After a failure the drawn avatars stay this long before the page is tried again. */
const REST_MS = 60_000;
/** Nothing heard for this long: the page didn't load, or the phone stopped it. */
const SILENCE_MS = 40_000;

const known = new Map<string, AvatarFigure>();
const wanted = new Map<string, AvatarShot>();
const missed = new Set<string>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
let retryAt = 0;
let send: ((id: string, shot: AvatarShot) => void) | null = null;
let quiet: ReturnType<typeof setTimeout> | null = null;

function listen() {
  if (quiet) clearTimeout(quiet);
  quiet = wanted.size ? setTimeout(() => failPictures(), SILENCE_MS) : null;
}
function want(id: string, shot: AvatarShot) {
  if (known.has(id) || wanted.has(id)) return;
  if (missed.has(id) && Date.now() < retryAt) return;
  if (Date.now() < retryAt) {
    missed.add(id);
    return changed();
  }
  missed.delete(id);
  wanted.set(id, shot);
  send?.(id, shot);
  listen();
  changed();
}

/** The page is ready: everything asked for so far goes to it. */
export function paintWith(tell: (id: string, shot: AvatarShot) => void) {
  send = tell;
  wanted.forEach((shot, id) => tell(id, shot));
  listen();
}
export function gotPicture(id: string, figure: AvatarFigure | null) {
  if (!wanted.delete(id)) return;
  if (figure) {
    known.set(id, figure);
    if (known.size > KEEP) known.delete(known.keys().next().value!);
  } else missed.add(id);
  listen();
  changed();
}
/** The page is gone. `forGood`: this phone has no 3D, so it isn't asked again. */
export function failPictures(forGood = false) {
  send = null;
  retryAt = forGood ? Infinity : Date.now() + REST_MS;
  for (const id of wanted.keys()) missed.add(id);
  wanted.clear();
  listen();
  changed();
}
/** The page was closed because nobody needed it. */
export function restPictures() {
  send = null;
}
/** Another person signs in: nothing of the last one stays. */
export function forgetPictures() {
  known.clear();
  wanted.clear();
  missed.clear();
  retryAt = 0;
  restPictures();
  listen();
}

export const usePicturesWanted = () => useSyncExternalStore(subscribe, () => wanted.size > 0);

/** The picture for this shot; undefined while it is drawn, null for a drawn (2D) avatar. */
export function useAvatarPicture(shot: AvatarShot | null): AvatarFigure | null | undefined {
  const id = useMemo(() => (shot ? JSON.stringify(shot) : null), [shot]);
  useEffect(() => {
    if (id) want(id, JSON.parse(id) as AvatarShot);
  }, [id]);
  return useSyncExternalStore(
    subscribe,
    useCallback(() => (id ? (known.get(id) ?? (missed.has(id) ? null : undefined)) : null), [id]),
  );
}
