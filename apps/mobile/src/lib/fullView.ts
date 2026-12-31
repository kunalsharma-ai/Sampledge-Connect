/** Games in full view or normal view on this phone, for every game (docs/games-hub.md → Full view and normal). */
import { useCallback, useSyncExternalStore } from 'react';
import { secureStorage } from '../db/secureStorage';

const KEY = 'sc.games.screen';
let full = false;
const waiting = new Set<() => void>();
const tell = () => waiting.forEach((f) => f());
void secureStorage
  .get(KEY)
  .then((v) => {
    if (v !== 'full') return;
    full = true;
    tell();
  })
  .catch(() => {});

const listen = (f: () => void) => {
  waiting.add(f);
  return () => void waiting.delete(f);
};
const read = () => full;

export function setFullView(on: boolean) {
  if (on === full) return;
  full = on;
  tell();
  void secureStorage.set(KEY, on ? 'full' : 'normal').catch(() => {});
}

export function useFullView(): [boolean, (on: boolean) => void] {
  return [
    useSyncExternalStore(listen, read, read),
    useCallback((on: boolean) => setFullView(on), []),
  ];
}
