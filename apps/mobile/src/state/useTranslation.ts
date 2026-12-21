import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_TRANSLATION_PREFS,
  type MessageTranslation,
  type TranslationPrefs,
  type TranslationStatus,
} from '@sampledge/contracts';
import { useWorkspace } from './AppProvider';

/**
 * Inline message translation (docs/translation.md): your preferences (live from every device,
 * saved offline) and whether an admin set up translation.
 */
export function useTranslationPrefs(): {
  prefs: TranslationPrefs;
  status: TranslationStatus | null;
  save: (next: TranslationPrefs) => void;
} {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<TranslationPrefs>(DEFAULT_TRANSLATION_PREFS);
  const [status, setStatus] = useState<TranslationStatus | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([engine.getTranslationPrefs(), engine.getTranslationStatus()]).then(
      ([p, s]) => {
        if (!live) return;
        setPrefs(p);
        setStatus(s);
      },
    );
    const off = engine.events.on('translation', (e) => {
      setPrefs(e.prefs);
      setStatus(e.status);
    });
    return () => {
      live = false;
      off();
    };
  }, [engine]);
  const save = useCallback(
    (next: TranslationPrefs) => void engine.setTranslationPrefs(next),
    [engine],
  );
  return { prefs, status, save };
}

export type TranslationView = { text: string } & (
  | { state: 'loading' }
  | { state: 'done'; result: MessageTranslation; showing: 'translation' | 'original' }
  | { state: 'error'; message: string }
);

/** A friendly sentence for a failed translation (the original always stays). */
export function translationErrorText(e: unknown): string {
  const err = e as { error?: { code?: string; message?: string }; message?: string };
  if (err?.error?.code === 'RATE_LIMITED') return 'Too many translations at once. Try again soon.';
  if (err?.error?.message) return err.error.message;
  return 'Couldn’t translate this message. Check your connection and try again.';
}

/**
 * Per-message translations for one chat: translate (duplicate taps share one request), switch
 * between translation and original, hide. Kept in memory only.
 */
export function useMessageTranslations(target: string) {
  const { engine } = useWorkspace();
  const [views, setViews] = useState<Map<string, TranslationView>>(() => new Map());
  const inflight = useRef(new Map<string, Promise<void>>());
  useEffect(() => setViews(new Map()), [target]);
  const set = useCallback(
    (id: string, v: TranslationView | null) =>
      setViews((prev) => {
        const n = new Map(prev);
        if (v) n.set(id, v);
        else n.delete(id);
        return n;
      }),
    [],
  );
  const translate = useCallback(
    (messageId: string, text: string) => {
      const key = `${messageId}|${target}|${text}`;
      const running = inflight.current.get(key);
      if (running) return running;
      set(messageId, { state: 'loading', text });
      const job = engine
        .translateMessage(messageId, target)
        .then((result) => set(messageId, { state: 'done', result, showing: 'translation', text }))
        .catch((e: unknown) =>
          set(messageId, { state: 'error', message: translationErrorText(e), text }),
        )
        .finally(() => inflight.current.delete(key));
      inflight.current.set(key, job);
      return job;
    },
    [engine, set, target],
  );
  const toggleOriginal = useCallback(
    (messageId: string) =>
      setViews((prev) => {
        const v = prev.get(messageId);
        if (v?.state !== 'done') return prev;
        return new Map(prev).set(messageId, {
          ...v,
          showing: v.showing === 'translation' ? 'original' : 'translation',
        });
      }),
    [],
  );
  const hide = useCallback((messageId: string) => set(messageId, null), [set]);
  return { views, translate, toggleOriginal, hide };
}
