'use client';
import * as React from 'react';
import {
  DEFAULT_TRANSLATION_PREFS,
  TranslationPrefsSchema,
  type MessageTranslation,
  type TranslationPrefs,
  type TranslationPrefsState,
  type TranslationStatus,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Inline message translation (docs/translation.md). Your preferences live on the account and
 * follow you to every device (`translation:changed`, queued offline like any other change).
 * Translations are only a view: kept in memory on this device, never written as a message.
 */

// ── Your preferences (this device's copy, kept in step with the account)

const LOCAL_KEY = 'sampconnect.translation';
const ACTION_KEY = 'my-translation';
type Listener = () => void;
const listeners = new Set<Listener>();
let prefs: TranslationPrefs = readLocal();
let status: TranslationStatus | null = null;
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function readLocal(): TranslationPrefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_KEY) : null;
    const r = raw ? TranslationPrefsSchema.safeParse(JSON.parse(raw)) : null;
    return r?.success ? r.data : DEFAULT_TRANSLATION_PREFS;
  } catch {
    return DEFAULT_TRANSLATION_PREFS;
  }
}
function setPrefs(next: TranslationPrefs) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  prefs = next;
  emit();
}

export function useTranslationPrefs(): TranslationPrefs {
  return React.useSyncExternalStore(
    subscribe,
    () => prefs,
    () => DEFAULT_TRANSLATION_PREFS,
  );
}

/** Whether an admin set up a translation server (null while unknown). */
export function useTranslationStatus(): TranslationStatus | null {
  return React.useSyncExternalStore(
    subscribe,
    () => status,
    () => null,
  );
}

/**
 * Keeps this device's translation preferences and the server status in step with the account
 * and returns `save` (applies at once, queued for the server, works offline). Mount once per
 * signed-in account screen; Settings → Translation uses it too.
 */
export function useTranslationSync() {
  const { db, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const apply = React.useCallback((raw: unknown) => {
    const r = TranslationPrefsSchema.safeParse(raw);
    if (r.success) setPrefs(r.data);
  }, []);
  const refresh = React.useCallback(async () => {
    try {
      const token = await getAccessToken();
      const s = await apiRequest<TranslationStatus>('GET', '/v1/translation/status', { token });
      status = s;
      emit();
      // A change still waiting to be sent wins over the server's older copy.
      if (await db.actions.get(ACTION_KEY)) return;
      const r = await apiRequest<TranslationPrefsState>('GET', '/v1/me/translation', { token });
      if (await db.actions.get(ACTION_KEY)) return;
      apply(r.prefs);
    } catch {
      /* offline: keep this device's copy */
    }
  }, [apply, db, getAccessToken]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['translation', 'reconnected'], (e) => {
    if (e.type === 'translation') apply(e.prefs);
    else void refresh();
  });
  return useSaveTranslationPrefs();
}

/** Saves your translation preferences: applies at once, queued for the server (works offline). */
export function useSaveTranslationPrefs() {
  const { engine } = useEngine();
  return React.useCallback(
    (next: TranslationPrefs) => {
      setPrefs(next);
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/translation',
        body: next,
        label: 'Change translation settings',
      });
    },
    [engine],
  );
}

// ── Translating messages

const cache = new Map<string, MessageTranslation>();
const inflight = new Map<string, Promise<MessageTranslation>>();

/**
 * One message into one language. Same message, text and target = one request: answers are kept
 * in memory for this page and duplicate clicks share the request in flight.
 */
export function requestTranslation(
  token: string | null,
  messageId: string,
  text: string,
  target: string,
): Promise<MessageTranslation> {
  const key = `${messageId}|${target}|${text.length}|${hash(text)}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const running = inflight.get(key);
  if (running) return running;
  const job = apiRequest<MessageTranslation>('POST', `/v1/translation/messages/${messageId}`, {
    token,
    body: { targetLanguage: target },
  })
    .then((r) => {
      cache.set(key, r);
      return r;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/** A friendly sentence for a failed translation (the original is always kept). */
export function translationErrorText(e: unknown): string {
  if (e instanceof ApiFailure) {
    if (e.error.code === 'RATE_LIMITED')
      return 'Too many translations at once. Try again in a moment.';
    if (e.status === 0 || e.timedOut)
      return 'You seem to be offline. Try again when you’re connected.';
    return e.error.message;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine)
    return 'You seem to be offline. Try again when you’re connected.';
  return 'Couldn’t translate this message. Try again.';
}

export type TranslationView =
  | { state: 'loading' }
  | { state: 'done'; result: MessageTranslation; showing: 'translation' | 'original' }
  | { state: 'error'; message: string };

/**
 * Per-message translation state for a chat: translate, show original / translation, hide.
 * Keyed by message id; a message whose text changed (edit) is translated again.
 */
export function useMessageTranslations(target: string) {
  const { getAccessToken } = useAuth();
  const [views, setViews] = React.useState<Map<string, TranslationView & { text: string }>>(
    () => new Map(),
  );
  const set = React.useCallback(
    (id: string, v: (TranslationView & { text: string }) | null) =>
      setViews((prev) => {
        const n = new Map(prev);
        if (v) n.set(id, v);
        else n.delete(id);
        return n;
      }),
    [],
  );
  // Your language changed: earlier translations are into the old one, so start over.
  React.useEffect(() => setViews(new Map()), [target]);
  const translate = React.useCallback(
    async (messageId: string, text: string) => {
      set(messageId, { state: 'loading', text });
      try {
        const result = await requestTranslation(await getAccessToken(), messageId, text, target);
        set(messageId, { state: 'done', result, showing: 'translation', text });
      } catch (e) {
        set(messageId, { state: 'error', message: translationErrorText(e), text });
      }
    },
    [getAccessToken, set, target],
  );
  const toggleOriginal = React.useCallback(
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
  const hide = React.useCallback((messageId: string) => set(messageId, null), [set]);
  return { views, translate, toggleOriginal, hide };
}
