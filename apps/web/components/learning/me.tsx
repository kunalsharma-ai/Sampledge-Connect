'use client';
import * as React from 'react';
import {
  EMPTY_LEARN_ME,
  learnItemKey,
  type LearnItem,
  type LearnMe,
  type LearnPrefs,
} from '@sampledge/contracts';
import { localDay } from '@/lib/games-hub';

/**
 * A person's own part of the Learning Hub (docs/learning-hub.md → Yours). Signed in, it lives on
 * the server and follows them to every device; without an account, saved things and the list of
 * what was opened stay in this browser and nothing is scored.
 */
export type LearnCall = <T>(method: string, path: string, body?: unknown) => Promise<T>;
interface Mine {
  me: LearnMe;
  /** Signed in: rounds are marked by the server and counted. */
  call: LearnCall | null;
  ready: boolean;
  has: (i: Pick<LearnItem, 'kind' | 'id'>) => boolean;
  toggle: (i: LearnItem) => void;
  /** Opened something: for "Recently explored" and badges. */
  visit: (i: LearnItem) => void;
  prefs: (p: Partial<LearnPrefs>) => void;
  lesson: (path: string, lesson: string) => void;
  clearRecent: () => void;
  reload: () => void;
}
const MineContext = React.createContext<Mine | null>(null);
export function useMine(): Mine {
  const m = React.useContext(MineContext);
  if (!m) throw new Error('useMine needs LearnMine');
  return m;
}

const KEY = 'sc.learn.me';
const kept = (): LearnMe => {
  try {
    return { ...EMPTY_LEARN_ME, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object) };
  } catch {
    return EMPTY_LEARN_ME;
  }
};

export function LearnMine({
  call,
  children,
}: {
  call: LearnCall | null;
  children: React.ReactNode;
}) {
  const [me, setMe] = React.useState<LearnMe>(EMPTY_LEARN_ME);
  const [ready, setReady] = React.useState(false);
  const latest = React.useRef(me);
  latest.current = me;
  const load = React.useCallback(() => {
    if (!call) {
      setMe(kept());
      return setReady(true);
    }
    call<LearnMe>('GET', `/v1/learning/me?day=${localDay()}`).then(
      (m) => {
        setMe(m);
        setReady(true);
      },
      () => setReady(true),
    );
  }, [call]);
  React.useEffect(load, [load]);

  const mine = React.useMemo<Mine>(() => {
    /** At once on screen, then on the server; put right if the server says no. */
    const change = (next: LearnMe, method: string, path: string, body?: unknown) => {
      latest.current = next;
      setMe(next);
      if (call) void call(method, path, body).catch(load);
      else
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          // A private window: kept until the page closes.
        }
    };
    const same = (a: Pick<LearnItem, 'kind' | 'id'>) => (b: Pick<LearnItem, 'kind' | 'id'>) =>
      learnItemKey(a) === learnItemKey(b);
    return {
      me,
      call,
      ready,
      has: (i) => me.saved.some(same(i)),
      toggle: (i) => {
        const m = latest.current;
        if (m.saved.some(same(i)))
          change(
            { ...m, saved: m.saved.filter((x) => !same(i)(x)) },
            'DELETE',
            `/v1/learning/me/saved/${encodeURIComponent(learnItemKey(i))}`,
          );
        else
          change(
            { ...m, saved: [{ ...i, at: new Date().toISOString() }, ...m.saved] },
            'POST',
            '/v1/learning/me/saved',
            i,
          );
      },
      visit: (i) => {
        const m = latest.current;
        if (!m.prefs.history || (m.recent[0] && same(i)(m.recent[0]))) return;
        const recent = [
          { ...i, at: new Date().toISOString() },
          ...m.recent.filter((x) => !same(i)(x)),
        ].slice(0, 24);
        change({ ...m, recent }, 'POST', '/v1/learning/me/recent', i);
      },
      prefs: (p) => {
        const m = latest.current;
        change(
          {
            ...m,
            prefs: { ...m.prefs, ...p },
            recent: p.history === false ? [] : m.recent,
          },
          'PATCH',
          '/v1/learning/me/prefs',
          p,
        );
      },
      lesson: (path, lesson) => {
        const m = latest.current;
        const done = m.paths[path] ?? [];
        if (done.includes(lesson)) return;
        change({ ...m, paths: { ...m.paths, [path]: [...done, lesson] } }, 'POST', '/v1/learning/me/lessons', { path, lesson }); // prettier-ignore
      },
      clearRecent: () =>
        change({ ...latest.current, recent: [] }, 'DELETE', '/v1/learning/me/recent'),
      reload: load,
    };
  }, [me, call, ready, load]);
  return <MineContext.Provider value={mine}>{children}</MineContext.Provider>;
}
