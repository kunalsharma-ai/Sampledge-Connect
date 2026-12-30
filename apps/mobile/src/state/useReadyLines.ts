import {
  READY_LINES,
  readyGroupsFor,
  readyLang,
  readyPage,
  type ReadyLang,
  type ReadyLibrary,
  type ReadyLine,
  type ReadyPlace,
} from '@sampledge/contracts';
import { useI18n } from '@sampledge/i18n/react';
import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from './AppProvider';
import { useNet } from './useNetwork';

/**
 * The ready-made messages (docs/ready-messages.md), as on the web: the copy on this phone at once,
 * then the server's. Before the first answer the ones that come with the app.
 */
export function useReadyLines(): readonly ReadyLine[] {
  return useNet<ReadyLibrary>('/v1/me/ready-lines').data?.lines ?? READY_LINES;
}

const LANG_KEY = 'readyLang';
/** English or Hindi: the language of the app, until somebody picks the other one here. */
export function useReadyLang(): [ReadyLang, (l: ReadyLang) => void] {
  const { store } = useWorkspace();
  const { language } = useI18n();
  const [picked, setPicked] = useState<ReadyLang | null>(null);
  useEffect(() => {
    let live = true;
    void store.getSetting(LANG_KEY).then((v) => {
      if (live && (v === 'en' || v === 'hi')) setPicked(v);
    });
    return () => {
      live = false;
    };
  }, [store]);
  return [
    picked ?? readyLang(language),
    (l) => {
      setPicked(l);
      void store.setSetting(LANG_KEY, l);
    },
  ];
}

/** The groups of a place, the one that is open, and its lines, a few at a time. */
export function useReadyPicker(place: ReadyPlace, size: number, first?: string) {
  const lines = useReadyLines();
  const [lang, setLang] = useReadyLang();
  // The server leaves work talk out for whoever does not get it.
  const groups = readyGroupsFor(place, lines, false);
  const [picked, setPicked] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const group =
    groups.find((g) => g.id === picked) ?? groups.find((g) => g.id === first) ?? groups[0] ?? null;
  const all = group ? lines.filter((l) => l.group === group.id) : [];
  return {
    lines,
    lang,
    setLang,
    groups,
    group,
    shown: readyPage(all, turn, size),
    more: all.length > size,
    others: () => setTurn((n) => n + 1),
    open: (id: string) => {
      setPicked(id);
      setTurn(0);
    },
  };
}

/** One press sends once: the next one counts when the first is done and a moment has passed. */
export function useSendOnce(send: (text: string) => unknown) {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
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
