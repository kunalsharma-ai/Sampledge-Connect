'use client';
import * as React from 'react';
import {
  READY_LINES,
  readyGroup,
  readyLang,
  type ReadyLang,
  type ReadyLibrary,
  type ReadyLine,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { isConnect } from './connect-mode';

/**
 * The ready-made messages of this person (docs/ready-messages.md): one copy per page, kept on this
 * device for the next start and for when the server can't be reached.
 */
const FRESH_MS = 5 * 60_000;
type Slot = { lines: ReadyLine[]; at: number; asking: Promise<void> | null };
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
const keyOf = (userId: string) => `sc.readyLines.${userId}`;

/** Before the first answer: what comes with SampConnect, without work talk for panel members. */
const builtIn = () =>
  isConnect() ? READY_LINES.filter((l) => !readyGroup(l.group)?.work) : [...READY_LINES];

function slotOf(userId: string): Slot {
  let s = slots.get(userId);
  if (!s) {
    let lines: ReadyLine[] | null = null;
    try {
      const kept = JSON.parse(localStorage.getItem(keyOf(userId)) ?? 'null') as unknown;
      if (Array.isArray(kept) && kept.length) lines = kept as ReadyLine[];
    } catch {
      /* storage blocked */
    }
    slots.set(userId, (s = { lines: lines ?? builtIn(), at: 0, asking: null }));
  }
  return s;
}

/** `on`: something shows them now (nothing is asked for before that). */
export function useReadyLines(on = true): ReadyLine[] {
  const { session, getAccessToken } = useAuth();
  const userId = session?.user.userId ?? '';
  const [, redraw] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    listeners.add(redraw);
    return () => void listeners.delete(redraw);
  }, []);
  React.useEffect(() => {
    if (!on || !userId) return;
    const s = slotOf(userId);
    if (s.asking || Date.now() - s.at < FRESH_MS) return;
    s.asking = (async () => {
      try {
        const r = await apiRequest<ReadyLibrary>('GET', '/v1/me/ready-lines', {
          token: await getAccessToken(),
        });
        s.lines = r.lines;
        s.at = Date.now();
        listeners.forEach((l) => l());
        localStorage.setItem(keyOf(userId), JSON.stringify(r.lines));
      } catch {
        /* offline: keep the copy */
      } finally {
        s.asking = null;
      }
    })();
  }, [on, userId, getAccessToken]);
  return userId && typeof window !== 'undefined' ? slotOf(userId).lines : [];
}

const LANG_KEY = 'sc.readyLang';
/** English or Hindi: the language of the app, until somebody picks the other one here. */
export function useReadyLang(): [ReadyLang, (l: ReadyLang) => void] {
  const { language } = useI18n();
  const [picked, setPicked] = React.useState<ReadyLang | null>(() => {
    try {
      const v = localStorage.getItem(LANG_KEY);
      return v === 'en' || v === 'hi' ? v : null;
    } catch {
      return null;
    }
  });
  const pick = (l: ReadyLang) => {
    setPicked(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* storage blocked */
    }
  };
  return [picked ?? readyLang(language), pick];
}

/** One press sends once: the next one counts when the first is done and a moment has passed. */
export function useSendOnce(send: (text: string) => unknown) {
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false);
  const fire = async (text: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await send(text);
    } finally {
      setTimeout(() => {
        lock.current = false;
        setBusy(false);
      }, 800);
    }
  };
  return { busy, fire: (text: string) => void fire(text) };
}
