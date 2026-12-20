'use client';
import * as React from 'react';
import {
  ALL_GAMES_PROFILE,
  DEFAULT_SHORTCUT_PREFS,
  SHORTCUT_ACTIONS,
  ShortcutPrefsSchema,
  comboFromEvent,
  resolveShortcuts,
  shortcutAction,
  shortcutScope,
  type ShortcutActionId,
  type ShortcutPrefs,
  type ShortcutPrefsState,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Keyboard shortcuts (docs/shortcuts.md). One key listener for the whole page dispatches a key
 * press to the action it is assigned to; screens say what each action does with `useShortcut`.
 *
 *   useShortcut('game.pause', () => togglePause());
 *   useShortcut('game.hint', () => (canHint ? showHint() : false)); // false = not handled here
 *
 * Rules the listener keeps for everyone:
 * - Nothing fires while you type in a text box, except app keys with Ctrl/⌘, or Alt outside a Mac
 *   (they type no character there). Game keys never fire there.
 * - Enter and Space on a focused button, link or tab still press it (keyboard-only use), outside a game.
 * - While a dialog is open only "Close" and keys inside that dialog run.
 * - The newest screen that registered an action wins (a game's "?" opens its own key list).
 * - Browser, system and screen-reader keys can't be assigned at all (contracts/shortcuts.ts).
 */

// ── Store: your saved changes (this device's copy, kept in step with the account)

const LOCAL_KEY = 'sampconnect.shortcuts';
const ACTION_KEY = 'my-shortcuts';
type Listener = () => void;
const store = {
  prefs: readLocal(),
  profile: ALL_GAMES_PROFILE,
  listeners: new Set<Listener>(),
  set(p: Partial<{ prefs: ShortcutPrefs; profile: string }>) {
    Object.assign(this, p);
    resolvedCache = null;
    for (const l of this.listeners) l();
  },
};
let resolvedCache: Record<ShortcutActionId, string | null> | null = null;
const resolved = () => (resolvedCache ??= resolveShortcuts(store.prefs, store.profile));
const subscribe = (l: Listener) => {
  store.listeners.add(l);
  return () => store.listeners.delete(l);
};

function readLocal(): ShortcutPrefs {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_KEY) : null;
    const r = raw ? ShortcutPrefsSchema.safeParse(JSON.parse(raw)) : null;
    return r?.success ? r.data : DEFAULT_SHORTCUT_PREFS;
  } catch {
    return DEFAULT_SHORTCUT_PREFS;
  }
}
function setPrefs(prefs: ShortcutPrefs) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode */
  }
  store.set({ prefs });
}

/** True on a Mac/iPad keyboard (⌘ is Mod). */
export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
      navigator.platform ??
      navigator.userAgent,
  );

/** Your saved shortcut changes and the keys in effect (game keys for the open game's category). */
export function useShortcutPrefs() {
  const prefs = React.useSyncExternalStore(
    subscribe,
    () => store.prefs,
    () => DEFAULT_SHORTCUT_PREFS,
  );
  const profile = React.useSyncExternalStore(
    subscribe,
    () => store.profile,
    () => ALL_GAMES_PROFILE,
  );
  return { prefs, profile };
}

/** The key assigned to an action right now (null: none). */
export function useShortcutKey(id: ShortcutActionId): string | null {
  return React.useSyncExternalStore(
    subscribe,
    () => (store.prefs.enabled && !store.prefs.off.includes(id) ? resolved()[id] : null),
    () => SHORTCUT_ACTIONS.find((a) => a.id === id)?.default ?? null,
  );
}

/** Your shortcut settings right now, outside React. */
export const getShortcutPrefs = () => store.prefs;

/** The key assigned to an action right now, outside React (tooltips). */
export function shortcutKeyNow(id: ShortcutActionId): string | null {
  return store.prefs.enabled && !store.prefs.off.includes(id) ? resolved()[id] : null;
}

/**
 * Keeps this device's shortcuts in step with the account: loads them, follows changes from your
 * other devices (`shortcuts:changed`) and returns `save`, which applies at once and queues the
 * change for the server (works offline). Mount once per signed-in account screen.
 */
export function useShortcutSync() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const online = state.online;
  const apply = React.useCallback((raw: unknown) => {
    const r = ShortcutPrefsSchema.safeParse(raw);
    if (r.success) setPrefs(r.data);
  }, []);
  const refresh = React.useCallback(async () => {
    try {
      // A change still waiting to be sent wins over the server's older copy.
      if (await db.actions.get(ACTION_KEY)) return;
      const r = await apiRequest<ShortcutPrefsState>('GET', '/v1/me/shortcuts', {
        token: await getAccessToken(),
      });
      if (await db.actions.get(ACTION_KEY)) return;
      apply(r.prefs);
    } catch {
      /* offline: keep this device's copy */
    }
  }, [apply, db, getAccessToken]);
  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['shortcuts', 'reconnected'], (e) => {
    if (e.type === 'shortcuts') apply(e.prefs);
    else void refresh();
  });
  return React.useCallback(
    (next: ShortcutPrefs) => {
      setPrefs(next);
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/shortcuts',
        body: next,
        label: 'Change keyboard shortcuts',
      });
    },
    [engine],
  );
}

/** While a game is open: use your keys for its category ("brain", "casual"…). */
export function useGameShortcutProfile(category: string | null | undefined) {
  React.useEffect(() => {
    if (!category) return;
    store.set({ profile: category });
    return () => store.set({ profile: ALL_GAMES_PROFILE });
  }, [category]);
}

// ── Dispatch

type Handler = (e: KeyboardEvent) => boolean | void;
interface Entry {
  id: ShortcutActionId;
  handler: React.RefObject<Handler>;
  enabled: React.RefObject<boolean>;
  /** False when there is nothing to act on right now (no such button on screen). */
  available?: () => boolean;
  seq: number;
}
const entries: Entry[] = [];
/** Keys a screen wants as typed (a word game's letters): the shortcut gives way. */
const claims = new Set<React.RefObject<(e: KeyboardEvent) => boolean>>();
let seq = 0;
let installed = false;

const EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/;
const NON_TEXT_INPUT = /^(button|checkbox|radio|range|color|file|submit|reset|image)$/;
function isTyping(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (!EDITABLE.test(el.tagName)) return false;
  return !(el instanceof HTMLInputElement && NON_TEXT_INPUT.test(el.type));
}
const PRESSABLE =
  'button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [role="link"]';
const DIALOGS =
  '[role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"], [role="alertdialog"], [role="menu"]';
const anyDialog = () => !!document.querySelector(DIALOGS);
/** A modal dialog other than the one holding the focus. */
function blockingDialog(target: Element | null): boolean {
  const open = document.querySelectorAll(DIALOGS);
  for (const d of open) if (!(target && d.contains(target))) return true;
  return open.length > 0 && !target;
}
/** Every open dialog is a call screen (the ringing call is one): call keys still work there. */
function onlyCallDialogs(): boolean {
  return [...document.querySelectorAll(DIALOGS)].every((d) => d.closest('[data-call-surface]'));
}

function onKeyDown(e: KeyboardEvent) {
  if (!e.isTrusted || e.defaultPrevented || e.isComposing) return;
  if (e.repeat && !/^Arrow/.test(e.key)) return;
  if (!store.prefs.enabled) return;
  const combo = comboFromEvent(e, isMac());
  if (!combo) return;
  const target = (e.target as Element | null) ?? document.activeElement;
  // The key recorder in Settings takes every key itself.
  if (target?.closest?.('[data-shortcut-recorder]')) return;
  const typing = isTyping(target);
  // In a text box only app keys that can't type a character run: Ctrl/⌘ ones, and Alt ones
  // except on a Mac (Option+letter types é, µ…). The chat box is focused most of the time.
  const typingSafe = combo.startsWith('Mod+') || (combo.startsWith('Alt+') && !isMac());
  const keys = resolved();
  const off = store.prefs.off;
  const matching = (Object.keys(keys) as ShortcutActionId[]).filter(
    (id) => keys[id] === combo && !off.includes(id),
  );
  if (!matching.length) return;
  const inGame = !!(target as HTMLElement | null)?.closest?.('[data-game-surface]');
  const bare = combo === 'Enter' || combo === 'Space';
  // Candidates newest first; a game's own keys before the app's while you play.
  const candidates = entries
    .filter(
      (x) => matching.includes(x.id) && x.enabled.current !== false && (x.available?.() ?? true),
    )
    .sort((a, b) => {
      const ga = shortcutScope(a.id) === 'game' ? 1 : 0;
      const gb = shortcutScope(b.id) === 'game' ? 1 : 0;
      return gb - ga || b.seq - a.seq;
    });
  for (const c of candidates) {
    const scope = shortcutScope(c.id);
    if (typing && (scope === 'game' || !typingSafe)) continue;
    if (bare && !inGame && target?.closest?.(PRESSABLE)) continue;
    // Escape on "Close" is the browser's and each dialog's own; we leave it alone.
    if (c.id === 'app.close' && combo === 'Escape') return;
    const action = shortcutAction(c.id);
    if (
      c.id !== 'app.close' &&
      blockingDialog(target) &&
      !(action?.where === 'call' && onlyCallDialogs())
    )
      continue;
    // A game never acts behind a dialog or menu, even one you are working in.
    if (scope === 'game' && !inGame && anyDialog()) continue;
    if (scope === 'game') {
      let claimed = false;
      for (const cl of claims) if (cl.current?.(e)) claimed = true;
      if (claimed) return;
    }
    // Ending or removing something never happens on a stray key: ask first.
    if (action?.danger) {
      e.preventDefault();
      e.stopPropagation();
      askToRun(c.id, combo, () => {
        if (c.handler.current?.(e) !== false) confirmRan(c.id, combo);
      });
      return;
    }
    const r = c.handler.current?.(e);
    if (r === false) continue;
    e.preventDefault();
    e.stopPropagation();
    if (!action?.quiet) confirmRan(c.id, combo);
    return;
  }
}

function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Capture: runs before the page's own key handlers, which then see `defaultPrevented`.
  window.addEventListener('keydown', onKeyDown, { capture: true });
}

/**
 * Runs `handler` when the person presses the key assigned to `id` (Settings → Keyboard
 * shortcuts). Return false from the handler to let the key through (nothing to do here now).
 * `enabled: false` pauses it (a hidden screen).
 */
export function useShortcut(
  id: ShortcutActionId,
  handler: Handler,
  opts: { enabled?: boolean; available?: () => boolean } = {},
) {
  const available = opts.available;
  useShortcutMap([id], (_id, e) => handler(e), {
    enabled: opts.enabled,
    available: available ? () => available() : undefined,
  });
}

// ── Keys that press a button on screen

/** The visible, enabled control a screen marked with `data-shortcut="<id>"`. */
export function shortcutTarget(id: ShortcutActionId): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-shortcut~="${id}"]`)) {
    if (!el.getClientRects().length) continue; // hidden (the other account, a closed panel)
    if (getComputedStyle(el).visibility === 'hidden') continue; // a minimized call screen
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue;
    return el;
  }
  return null;
}

/**
 * Actions that press a button the screen shows: `<button data-shortcut="app.newHere">`. The key
 * works only while such a button is on screen and enabled, so it follows each person's
 * permissions (no button, no key) and is listed only where it works. Text boxes get the focus.
 */
export function useButtonShortcuts(ids: readonly ShortcutActionId[], enabled = true) {
  useShortcutMap(
    ids,
    (id) => {
      const el = shortcutTarget(id);
      if (!el) return false;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        el.focus();
        el.select?.();
      } else if (el.isContentEditable) el.focus();
      else el.click();
    },
    { enabled, available: (id) => !!shortcutTarget(id) },
  );
}

/** Whether pressing this action's key does something right now (for the key list). */
export function shortcutWorksNow(id: ShortcutActionId): boolean {
  return entries.some(
    (e) => e.id === id && e.enabled.current !== false && (e.available?.() ?? true),
  );
}

// ── Keys whose meaning depends on where the focus is

/** The form holding the focus, if it has a save/submit button you could press. */
function focusedForm(): HTMLFormElement | null {
  const f = document.activeElement?.closest?.('form') ?? null;
  const btn = f?.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
  return f && btn && !btn.disabled && btn.getClientRects().length ? f : null;
}
/** Ctrl/⌘ + S: the form you are in, or the screen's own Save button. */
export const canSaveHere = () => !!focusedForm() || !!shortcutTarget('app.save');
export function saveHere(): boolean | void {
  const f = focusedForm();
  if (f) return void f.requestSubmit();
  const el = shortcutTarget('app.save');
  if (!el) return false;
  el.click();
}
/** Ctrl/⌘ + Enter: send the form you are typing in (a comment, a post, a dialog). */
export const canSubmitHere = () => !!focusedForm();
export function submitHere(): boolean | void {
  const f = focusedForm();
  if (!f) return false;
  f.requestSubmit();
}

/** Next/previous chat in the open chat list (the one marked as current). */
export function stepChat(by: 1 | -1): boolean | void {
  const list = document.querySelector('aside[aria-label="Conversations"]');
  if (!list || !list.getClientRects().length) return false;
  const items = [...list.querySelectorAll<HTMLElement>('[data-conversation-item]')].filter(
    (el) => el.getClientRects().length,
  );
  if (!items.length) return false;
  const at = items.findIndex((el) => el.getAttribute('aria-current') === 'true');
  const next = items[at < 0 ? 0 : (at + by + items.length) % items.length]!;
  next.click();
  next.scrollIntoView({ block: 'nearest' });
}

// ── Confirmation: "it ran" pop-up, and asking before anything that ends or removes

export interface ShortcutNotice {
  id: ShortcutActionId;
  combo: string;
  at: number;
}
const noticeStore = {
  ran: null as ShortcutNotice | null,
  ask: null as (ShortcutNotice & { run: () => void }) | null,
  listeners: new Set<Listener>(),
  emit() {
    for (const l of this.listeners) l();
  },
};
function confirmRan(id: ShortcutActionId, combo: string) {
  if (!store.prefs.toasts) return;
  noticeStore.ran = { id, combo, at: Date.now() };
  noticeStore.emit();
}
function askToRun(id: ShortcutActionId, combo: string, run: () => void) {
  noticeStore.ask = { id, combo, at: Date.now(), run };
  noticeStore.emit();
}
const subscribeNotices = (l: Listener) => {
  noticeStore.listeners.add(l);
  return () => noticeStore.listeners.delete(l);
};
/** The last shortcut that ran (for the small pop-up). */
export function useShortcutRan() {
  return React.useSyncExternalStore(
    subscribeNotices,
    () => noticeStore.ran,
    () => null,
  );
}
/** A shortcut waiting for "Yes" (it ends or removes something). */
export function useShortcutAsk(): [
  (ShortcutNotice & { run: () => void }) | null,
  (yes: boolean) => void,
] {
  const ask = React.useSyncExternalStore(
    subscribeNotices,
    () => noticeStore.ask,
    () => null,
  );
  const answer = React.useCallback((yes: boolean) => {
    const a = noticeStore.ask;
    noticeStore.ask = null;
    noticeStore.emit();
    if (yes && a) a.run();
  }, []);
  return [ask, answer];
}

/**
 * Several actions with one handler, told which action it is (a game's moves). `ids` should be a
 * constant list.
 */
export function useShortcutMap(
  ids: readonly ShortcutActionId[],
  handler: (id: ShortcutActionId, e: KeyboardEvent) => boolean | void,
  opts: { enabled?: boolean; available?: (id: ShortcutActionId) => boolean } = {},
) {
  const av = React.useRef(opts.available);
  av.current = opts.available;
  const h = React.useRef(handler);
  h.current = handler;
  const en = React.useRef(opts.enabled ?? true);
  en.current = opts.enabled ?? true;
  const key = ids.join(',');
  React.useEffect(() => {
    install();
    const mine: Entry[] = key.split(',').map((id) => ({
      id: id as ShortcutActionId,
      handler: { current: (e: KeyboardEvent) => h.current(id as ShortcutActionId, e) },
      enabled: en,
      available: () => av.current?.(id as ShortcutActionId) ?? true,
      seq: ++seq,
    }));
    entries.push(...mine);
    store.set({});
    return () => {
      for (const m of mine) entries.splice(entries.indexOf(m), 1);
      store.set({});
    };
  }, [key]);
  // The help panel lists what is on screen: tell it when a screen turns its keys on or off.
  const enabled = opts.enabled ?? true;
  React.useEffect(() => store.set({}), [enabled]);
}

/**
 * A screen that wants some keys as typed (a word game's letters): while `claim(e)` is true, the
 * game shortcuts give way and the key reaches the screen's own listener.
 */
export function useShortcutClaim(claim: (e: KeyboardEvent) => boolean) {
  const ref = React.useRef(claim);
  ref.current = claim;
  React.useEffect(() => {
    install();
    claims.add(ref);
    return () => void claims.delete(ref);
  }, []);
}

/** Actions that something on screen handles right now (for the help panel). */
export function useActiveShortcuts(): Set<ShortcutActionId> {
  const ids = React.useSyncExternalStore(
    subscribe,
    () => activeKey(),
    () => '',
  );
  return React.useMemo(() => new Set(ids.split(',').filter(Boolean) as ShortcutActionId[]), [ids]);
}
const activeKey = () =>
  [...new Set(entries.filter((e) => e.enabled.current !== false).map((e) => e.id))]
    .sort()
    .join(',');

// ── Small shared pieces

/** Full screen for an element (or the page), on and off. */
export function toggleFullscreen(el?: Element | null) {
  if (typeof document === 'undefined') return;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void (el ?? document.documentElement).requestFullscreen?.().catch(() => undefined);
}

/** Closes the dialog or menu on top, as Escape would. */
export function closeTopLayer() {
  const el = document.activeElement ?? document.body;
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
}

// Game sound on/off for this device (games read it with useGameMuted).
const MUTE_KEY = 'sampconnect.games.muted';
const muteStore = {
  on: typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1',
  listeners: new Set<Listener>(),
};
/** Game sounds muted on this device, and a toggle ("Mute / unmute sound", M by default). */
export function useGameMuted(): [boolean, () => void] {
  const on = React.useSyncExternalStore(
    (l) => {
      muteStore.listeners.add(l);
      return () => muteStore.listeners.delete(l);
    },
    () => muteStore.on,
    () => false,
  );
  const toggle = React.useCallback(() => {
    muteStore.on = !muteStore.on;
    try {
      localStorage.setItem(MUTE_KEY, muteStore.on ? '1' : '0');
    } catch {
      /* private mode */
    }
    for (const l of muteStore.listeners) l();
  }, []);
  return [on, toggle];
}

// The keyboard-shortcut list (opened with "?" or from a game).
const helpStore = { open: false as false | 'app' | 'game', listeners: new Set<Listener>() };
export function openShortcutHelp(where: 'app' | 'game' = 'app') {
  helpStore.open = where;
  for (const l of helpStore.listeners) l();
}
export function useShortcutHelp(): [false | 'app' | 'game', (o: false | 'app' | 'game') => void] {
  const open = React.useSyncExternalStore(
    (l) => {
      helpStore.listeners.add(l);
      return () => helpStore.listeners.delete(l);
    },
    () => helpStore.open,
    () => false as const,
  );
  return [
    open,
    (o) =>
      o ? openShortcutHelp(o) : ((helpStore.open = false), helpStore.listeners.forEach((l) => l())),
  ];
}
