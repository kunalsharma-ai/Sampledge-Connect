import { z } from 'zod';

/**
 * Keyboard shortcuts & controls (docs/shortcuts.md). One registry of actions with their default
 * keys, used by web (and any app with a hardware keyboard). A person's changes are saved as
 * overrides on their account (`/v1/me/shortcuts`, synced live with `shortcuts:changed`), so a
 * default improved later reaches everyone who never changed that action.
 *
 * Combos are written as modifiers then a key, joined by `+`: `Mod+Shift+F`, `Alt+M`, `P`,
 * `ArrowUp`, `Space`, `?`. `Mod` is Ctrl on Windows/Linux and ⌘ on a Mac, so one saved value
 * works on every computer. Letters and digits are matched by their physical key (so Option on a
 * Mac, which types special characters, still works).
 */

export const SHORTCUT_SCOPES = ['app', 'game'] as const;
export type ShortcutScope = (typeof SHORTCUT_SCOPES)[number];

export const SHORTCUT_GROUPS = [
  { id: 'app-go', scope: 'app', label: 'Go to' },
  { id: 'app-do', scope: 'app', label: 'Anywhere' },
  { id: 'app-here', scope: 'app', label: 'On the screen you are on' },
  { id: 'app-chat', scope: 'app', label: 'Chats and channels' },
  { id: 'app-call', scope: 'app', label: 'Voice and video calls' },
  { id: 'app-text', scope: 'app', label: 'Typing (your browser’s own keys)' },
  { id: 'game-control', scope: 'game', label: 'Game controls' },
  { id: 'game-move', scope: 'game', label: 'Moving and pieces' },
] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]['id'];

export interface ShortcutAction {
  id: string;
  label: string;
  hint: string;
  group: ShortcutGroup;
  /** The key out of the box; null = not assigned until the person picks one. */
  default: string | null;
  /**
   * Game actions only: the key a game's own key map uses for this action (games-scene `keys`),
   * so a game written for the arrow keys follows the person's choice.
   */
  sceneKey?: string;
  /**
   * Where the action works: 'chat' (a chat is open), 'call' (in or ringing a call). Two actions
   * of different places may share a key; a place-less action works everywhere.
   */
  where?: 'chat' | 'call';
  /** Ends or removes something: the key asks first. */
  danger?: boolean;
  /** No "done" pop-up (moves, Close, the key list itself). */
  quiet?: boolean;
  /** The browser's own key, listed for reference: it can't be changed or turned off here. */
  fixed?: boolean;
}

const go = <const I extends string>(id: I, label: string, hint: string, key: string) => ({
  id,
  label,
  hint,
  group: 'app-go' as const,
  default: key,
});
const text = <const I extends string>(id: I, label: string, hint: string, key: string) => ({
  id,
  label,
  hint,
  group: 'app-text' as const,
  default: key,
  fixed: true,
  quiet: true,
});

export const SHORTCUT_ACTIONS = [
  // ── App: go to (only sections you may open; the others' keys do nothing)
  go('app.chat', 'Open chats', 'Messages', 'Alt+M'),
  go('app.notifications', 'Open notifications', 'The bell', 'Alt+A'),
  go('app.contacts', 'Open contacts', 'Contacts', 'Alt+C'),
  go('app.calls', 'Open calls', 'Call history', 'Alt+L'),
  go('app.calendar', 'Open calendar', 'Calendar & Meetings', 'Alt+K'),
  go('app.tasks', 'Open tasks', 'Tasks', 'Alt+J'),
  go('app.files', 'Open Vault', 'Your documents and received files', 'Alt+I'),
  go('app.feed', 'Open feed', 'Posts from people you follow', 'Alt+P'),
  go('app.people', 'Open people', 'Find and connect with people', 'Alt+O'),
  go('app.games', 'Open games', 'Games hub', 'Alt+G'),
  go('app.apps', 'Open My Applications', 'Your other Samp apps', 'Alt+Y'),
  go('app.profile', 'Open my profile', 'Your profile', 'Alt+U'),
  go('app.settings', 'Open settings', 'Settings', 'Alt+,'),
  go('app.help', 'Open help', 'Help center and guides', 'Alt+Q'),
  go('app.nextSection', 'Next section', 'The next entry in the menu', 'Alt+ArrowDown'),
  go('app.prevSection', 'Previous section', 'The entry above in the menu', 'Alt+ArrowUp'),
  go('app.switchSide', 'Switch Work | Connect', 'The menu switch at the top', 'Alt+W'),
  // ── App: anywhere
  {
    id: 'app.newMessage',
    label: 'New message',
    hint: 'Start a chat with someone',
    group: 'app-do',
    default: 'Alt+N',
  },
  {
    id: 'app.search',
    label: 'Search everything',
    hint: 'Messages, people, files and more',
    group: 'app-do',
    default: 'Mod+Shift+F',
  },
  {
    id: 'app.palette',
    label: 'Quick switcher',
    hint: 'Jump to a chat, person or action',
    group: 'app-do',
    default: 'Mod+K',
  },
  {
    id: 'app.shortcuts',
    label: 'Keyboard shortcuts',
    hint: 'Everything you can press, here',
    group: 'app-do',
    default: 'Mod+/',
    quiet: true,
  },
  {
    id: 'app.shortcutsQuick',
    label: 'Keyboard shortcuts (quick key)',
    hint: 'The same list with one key',
    group: 'app-do',
    default: '?',
    quiet: true,
  },
  {
    id: 'app.fullscreen',
    label: 'Full screen',
    hint: 'Turn full screen on or off',
    group: 'app-do',
    default: 'Alt+Enter',
  },
  {
    id: 'app.close',
    label: 'Close window or dialog',
    hint: 'The one on top',
    group: 'app-do',
    default: 'Escape',
    quiet: true,
  },
  // ── App: on the screen you are on
  {
    id: 'app.newHere',
    label: 'New item here',
    hint: 'New task, meeting, post, contact, upload… on the screen you are on',
    group: 'app-here',
    default: 'Alt+Shift+N',
  },
  {
    id: 'app.findHere',
    label: 'Search this screen',
    hint: 'Jumps to the search or filter box of the screen you are on',
    group: 'app-here',
    default: '/',
    quiet: true,
  },
  {
    id: 'app.markAllRead',
    label: 'Mark all as read',
    hint: 'Notifications',
    group: 'app-here',
    default: 'Alt+Shift+K',
  },
  {
    id: 'app.save',
    label: 'Save',
    hint: 'Saves the form you are filling in',
    group: 'app-here',
    default: 'Mod+S',
  },
  {
    id: 'app.submit',
    label: 'Send or submit',
    hint: 'Sends the form you are typing in',
    group: 'app-here',
    default: 'Mod+Enter',
  },
  // ── Chats (while a chat is open)
  {
    id: 'chat.write',
    label: 'Write a message',
    hint: 'Puts the cursor in the message box',
    group: 'app-chat',
    default: 'Alt+Shift+R',
    where: 'chat',
    quiet: true,
  },
  {
    id: 'chat.search',
    label: 'Search in this chat',
    hint: 'Find words in the open chat',
    group: 'app-chat',
    default: 'Alt+Shift+F',
    where: 'chat',
  },
  {
    id: 'chat.attach',
    label: 'Add photos, videos or files',
    hint: 'Opens the file picker',
    group: 'app-chat',
    default: 'Alt+Shift+U',
    where: 'chat',
  },
  {
    id: 'chat.voice',
    label: 'Voice call',
    hint: 'Calls the open chat',
    group: 'app-chat',
    default: 'Alt+Shift+A',
    where: 'chat',
  },
  {
    id: 'chat.video',
    label: 'Video call',
    hint: 'Video calls the open chat',
    group: 'app-chat',
    default: 'Alt+Shift+V',
    where: 'chat',
  },
  {
    id: 'chat.info',
    label: 'Chat details',
    hint: 'Profile or group info',
    group: 'app-chat',
    default: 'Alt+Shift+I',
    where: 'chat',
  },
  {
    id: 'chat.next',
    label: 'Next chat',
    hint: 'The chat below in the list',
    group: 'app-chat',
    default: 'Alt+Shift+ArrowDown',
    where: 'chat',
    quiet: true,
  },
  {
    id: 'chat.prev',
    label: 'Previous chat',
    hint: 'The chat above in the list',
    group: 'app-chat',
    default: 'Alt+Shift+ArrowUp',
    where: 'chat',
    quiet: true,
  },
  // ── Calls (in a call, or while one rings)
  {
    id: 'call.accept',
    label: 'Answer a call',
    hint: 'While it rings',
    group: 'app-call',
    default: 'Alt+Shift+Y',
    where: 'call',
  },
  {
    id: 'call.decline',
    label: 'Decline a call',
    hint: 'While it rings',
    group: 'app-call',
    default: 'Alt+Shift+X',
    where: 'call',
    danger: true,
  },
  {
    id: 'call.mute',
    label: 'Mute / unmute microphone',
    hint: 'In a call',
    group: 'app-call',
    default: 'Alt+Shift+M',
    where: 'call',
  },
  {
    id: 'call.camera',
    label: 'Camera on / off',
    hint: 'In a call',
    group: 'app-call',
    default: 'Alt+Shift+O',
    where: 'call',
  },
  {
    id: 'call.hand',
    label: 'Raise / lower hand',
    hint: 'In a call',
    group: 'app-call',
    default: 'Alt+Shift+H',
    where: 'call',
  },
  {
    id: 'call.share',
    label: 'Share screen',
    hint: 'Opens the share menu',
    group: 'app-call',
    default: 'Alt+Shift+S',
    where: 'call',
  },
  {
    id: 'call.leave',
    label: 'Leave call',
    hint: 'Asks first',
    group: 'app-call',
    default: 'Alt+Shift+E',
    where: 'call',
    danger: true,
  },
  // ── Typing: the browser's own keys, listed so people know they work everywhere
  text('text.copy', 'Copy', 'Selected text', 'Mod+C'),
  text('text.cut', 'Cut', 'Selected text', 'Mod+X'),
  text('text.paste', 'Paste', 'Into the box you are typing in', 'Mod+V'),
  text('text.undo', 'Undo typing', 'In the box you are typing in', 'Mod+Z'),
  text('text.selectAll', 'Select all', 'In the box you are typing in', 'Mod+A'),
  text('text.find', 'Find on page', 'Your browser’s find', 'Mod+F'),
  text('text.print', 'Print', 'Your browser’s print', 'Mod+P'),
  // ── Games: controls
  {
    id: 'game.pause',
    label: 'Start / pause',
    hint: 'Pause and carry on',
    group: 'game-control',
    default: 'P',
  },
  {
    id: 'game.resume',
    label: 'Resume',
    hint: 'Only while paused',
    group: 'game-control',
    default: 'Shift+P',
  },
  {
    id: 'game.restart',
    label: 'Restart',
    hint: 'Asks first if you have played',
    group: 'game-control',
    default: 'Shift+R',
  },
  {
    id: 'game.exit',
    label: 'Exit game',
    hint: 'Progress is kept',
    group: 'game-control',
    default: 'Escape',
  },
  {
    id: 'game.undo',
    label: 'Undo move',
    hint: 'Where the game allows it',
    group: 'game-control',
    default: 'Mod+Z',
  },
  {
    id: 'game.hint',
    label: 'Use a hint',
    hint: 'Where the game has hints',
    group: 'game-control',
    default: 'H',
  },
  {
    id: 'game.fullscreen',
    label: 'Full screen',
    hint: 'The game fills the screen',
    group: 'game-control',
    default: 'F',
  },
  {
    id: 'game.mute',
    label: 'Mute / unmute sound',
    hint: 'Game sounds',
    group: 'game-control',
    default: 'M',
  },
  {
    id: 'game.instructions',
    label: 'How to play',
    hint: 'Open the instructions',
    group: 'game-control',
    default: 'I',
  },
  // ── Games: moving and pieces
  {
    id: 'game.up',
    label: 'Move up',
    hint: '',
    group: 'game-move',
    default: 'ArrowUp',
    sceneKey: 'ArrowUp',
  },
  {
    id: 'game.down',
    label: 'Move down',
    hint: '',
    group: 'game-move',
    default: 'ArrowDown',
    sceneKey: 'ArrowDown',
  },
  {
    id: 'game.left',
    label: 'Move left',
    hint: '',
    group: 'game-move',
    default: 'ArrowLeft',
    sceneKey: 'ArrowLeft',
  },
  {
    id: 'game.right',
    label: 'Move right',
    hint: '',
    group: 'game-move',
    default: 'ArrowRight',
    sceneKey: 'ArrowRight',
  },
  {
    id: 'game.rotate',
    label: 'Rotate piece',
    hint: 'Puzzle and block pieces',
    group: 'game-move',
    default: 'R',
    sceneKey: 'r',
  },
  {
    id: 'game.drop',
    label: 'Drop piece',
    hint: 'Place or drop the piece',
    group: 'game-move',
    default: 'D',
    sceneKey: ' ',
  },
  {
    id: 'game.select',
    label: 'Select item',
    hint: 'Pick up, roll, tap',
    group: 'game-move',
    default: 'Space',
    sceneKey: ' ',
  },
  {
    id: 'game.confirm',
    label: 'Confirm',
    hint: 'Submit, OK',
    group: 'game-move',
    default: 'Enter',
    sceneKey: 'Enter',
  },
] as const satisfies readonly ShortcutAction[];

export type ShortcutActionId = (typeof SHORTCUT_ACTIONS)[number]['id'];
export type GameShortcutId = Extract<ShortcutActionId, `game.${string}`>;
export type AppShortcutId = Extract<ShortcutActionId, `app.${string}`>;

const BY_ID = new Map<string, ShortcutAction>(SHORTCUT_ACTIONS.map((a) => [a.id, a]));
export const shortcutAction = (id: string): ShortcutAction | undefined => BY_ID.get(id);
export const shortcutScope = (id: string): ShortcutScope =>
  id.startsWith('game.') ? 'game' : 'app';
export const isShortcutActionId = (id: string): id is ShortcutActionId => BY_ID.has(id);

// ── Combos

export const SHORTCUT_MODIFIERS = ['Mod', 'Ctrl', 'Alt', 'Shift'] as const;
type Modifier = (typeof SHORTCUT_MODIFIERS)[number];

/** Named keys a combo may end with (besides letters, digits and single punctuation). */
const NAMED_KEYS = new Set([
  'Space',
  'Enter',
  'Escape',
  'Backspace',
  'Delete',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Insert',
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
]);
const PUNCT = /^[`\-=[\]\\;',./?!@#$%^&*()_+{}|:"<>~]$/;

/** Tidies a combo (`shift+mod+f` → `Mod+Shift+F`); null when it is not a valid combo. */
export function normalizeCombo(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  // `+` itself is a key ("Shift++"), so split carefully.
  const parts = raw === '+' ? ['+'] : raw.replace(/\+\+$/, '+PLUS').split('+');
  const mods = new Set<Modifier>();
  let key: string | null = null;
  for (const p0 of parts) {
    const p = p0 === 'PLUS' ? '+' : p0 === ' ' ? ' ' : p0.trim();
    if (!p) return null;
    const lower = p.toLowerCase();
    const mod =
      lower === 'mod' || lower === 'cmdorctrl'
        ? 'Mod'
        : lower === 'ctrl' || lower === 'control'
          ? 'Ctrl'
          : lower === 'alt' || lower === 'option'
            ? 'Alt'
            : lower === 'shift'
              ? 'Shift'
              : null;
    if (mod) {
      if (key) return null; // modifiers come first
      mods.add(mod);
      continue;
    }
    if (key) return null; // one key only
    key = keyName(p);
    if (!key) return null;
  }
  if (!key) return null;
  // A punctuation character already says whether Shift was held ("?" is Shift+/).
  if (PUNCT.test(key)) mods.delete('Shift');
  return [...SHORTCUT_MODIFIERS.filter((m) => mods.has(m)), key].join('+');
}

function keyName(p: string): string | null {
  if (p.length === 1) {
    if (/[a-z]/i.test(p)) return p.toUpperCase();
    if (/[0-9]/.test(p)) return p;
    if (p === ' ') return 'Space';
    return PUNCT.test(p) ? p : null;
  }
  const alias: Record<string, string> = {
    esc: 'Escape',
    escape: 'Escape',
    space: 'Space',
    spacebar: 'Space',
    enter: 'Enter',
    return: 'Enter',
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    del: 'Delete',
  };
  const a = alias[p.toLowerCase()];
  if (a) return a;
  for (const k of NAMED_KEYS) if (k.toLowerCase() === p.toLowerCase()) return k;
  return null;
}

/** The parts of a keyboard event a combo needs (KeyboardEvent fits). */
export interface KeyLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * The combo a key press makes, or null for a lone modifier, the Windows key and keys we don't
 * bind. `mac` decides whether ⌘ or Ctrl is `Mod`.
 */
export function comboFromEvent(e: KeyLike, mac: boolean): string | null {
  if (['Control', 'Meta', 'Alt', 'Shift', 'AltGraph', 'CapsLock', 'OS', 'Dead'].includes(e.key))
    return null;
  // The Windows / Super key belongs to the system.
  if (!mac && e.metaKey) return null;
  const mods: string[] = [];
  if (mac ? e.metaKey : e.ctrlKey) mods.push('Mod');
  if (mac && e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  // Physical letters and digits (Option on a Mac types "µ" for M; a keyboard layout may differ).
  const code = e.code ?? '';
  let key: string | null = null;
  let m = /^Key([A-Z])$/.exec(code);
  if (m) key = m[1]!;
  else if ((m = /^(?:Digit|Numpad)([0-9])$/.exec(code))) key = m[1]!;
  else if (code === 'Space') key = 'Space';
  else if (code === 'Comma' && e.altKey) key = ',';
  else key = keyName(e.key);
  if (!key) return null;
  return normalizeCombo([...mods, key].join('+'));
}

// ── Keys we never take

/**
 * Browser, operating system and accessibility keys a shortcut may never use: closing or opening
 * tabs and windows, reload, address bar, find, print, zoom, copy/paste, developer tools, back
 * and forward, Tab focus moves, screen readers (Ctrl+Alt / ⌘+Option), AltGr typing, function keys.
 */
const RESERVED = new Set(
  [
    'Tab',
    'Shift+Tab',
    'Mod+Tab',
    'Mod+Shift+Tab',
    'Ctrl+Tab',
    'Ctrl+Shift+Tab',
    'Alt+Tab',
    'Alt+Shift+Tab',
    'Mod+W',
    'Mod+Shift+W',
    'Mod+T',
    'Mod+Shift+T',
    'Mod+N',
    'Mod+Shift+N',
    'Mod+Q',
    'Mod+R',
    'Mod+Shift+R',
    'Mod+L',
    'Mod+P',
    'Mod+O',
    'Mod+F',
    'Mod+G',
    'Mod+Shift+G',
    'Mod+H',
    'Mod+M',
    'Mod+J',
    'Mod+D',
    'Mod+E',
    'Mod+U',
    'Mod+Y',
    'Mod+A',
    'Mod+C',
    'Mod+V',
    'Mod+X',
    'Mod+Shift+V',
    'Mod+Shift+Z',
    'Mod+Shift+I',
    'Mod+Shift+J',
    'Mod+Shift+C',
    'Mod+Shift+B',
    'Mod+Shift+O',
    'Mod+Shift+Delete',
    'Mod+Shift+3',
    'Mod+Shift+4',
    'Mod+Shift+5',
    'Mod+0',
    'Mod+=',
    'Mod+-',
    'Mod++',
    'Mod+`',
    'Mod+,',
    'Mod+Space',
    'Ctrl+Space',
    'Mod+ArrowLeft',
    'Mod+ArrowRight',
    'Mod+ArrowUp',
    'Mod+ArrowDown',
    'Ctrl+ArrowLeft',
    'Ctrl+ArrowRight',
    'Ctrl+ArrowUp',
    'Ctrl+ArrowDown',
    'Alt+ArrowLeft',
    'Alt+ArrowRight',
    'Alt+Home',
    'Alt+Space',
    'Alt+D',
    'Alt+E',
    'Alt+F',
    'Alt+F4',
    'Insert',
    'Mod+Insert',
    'Shift+Insert',
  ].map((c) => normalizeCombo(c)!),
);

/** Why a combo can't be used, or null when it can. */
export function reservedReason(combo: string): string | null {
  const c = normalizeCombo(combo);
  if (!c) return 'Not a key we can use';
  const parts = c.split('+');
  const key = parts[parts.length - 1]!;
  const mods = parts.slice(0, -1);
  if (RESERVED.has(c)) return 'Your browser or computer uses this key';
  if (/^F\d+$/.test(key)) return 'Function keys belong to your browser and computer';
  if (/^[1-9]$/.test(key) && mods.length === 1 && (mods[0] === 'Mod' || mods[0] === 'Alt'))
    return 'Your browser uses this to switch tabs';
  if ((mods.includes('Mod') || mods.includes('Ctrl')) && mods.includes('Alt'))
    return 'Screen readers and typing (AltGr) use Ctrl+Alt';
  if (mods.includes('Mod') && mods.includes('Ctrl'))
    return 'Screen readers and your computer use this mix';
  return null;
}

// ── Saved preferences

const Combo = z
  .string()
  .max(40)
  .transform((s, ctx) => {
    const c = normalizeCombo(s);
    if (!c) {
      ctx.addIssue({ code: 'custom', message: 'Not a valid shortcut' });
      return z.NEVER;
    }
    const why = reservedReason(c);
    if (why) {
      ctx.addIssue({ code: 'custom', message: why });
      return z.NEVER;
    }
    return c;
  });

/** Every key of a record is a known action (of the game scope when `gameOnly`). */
const knownActions = (gameOnly: boolean) => (r: Record<string, unknown>, ctx: z.RefinementCtx) => {
  for (const k of Object.keys(r))
    if (
      !isShortcutActionId(k) ||
      shortcutAction(k)?.fixed ||
      (gameOnly && shortcutScope(k) !== 'game')
    )
      ctx.addIssue({ code: 'custom', message: `Unknown shortcut: ${k}`, path: [k] });
};
/** A game-category profile id (games-hub HUB_CATEGORIES, or one the Games section adds). */
export const ShortcutProfileIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/);

/** Your changes from the defaults. A key = this combo; null = removed (no key). */
export const ShortcutPrefsSchema = z
  .object({
    /** Off: no shortcuts at all on this account (screen keys still work). */
    enabled: z.boolean().default(true),
    /** Shortcuts turned off one by one (their key is kept for when they're turned back on). */
    off: z
      .array(z.string().max(40))
      .max(200)
      .default([])
      .superRefine((ids, ctx) => {
        for (const id of ids)
          if (!isShortcutActionId(id) || shortcutAction(id)?.fixed)
            ctx.addIssue({ code: 'custom', message: `Unknown shortcut: ${id}` });
      }),
    /** A small "done" pop-up when a shortcut runs. */
    toasts: z.boolean().default(true),
    /** Shortcut tips the first time you open a screen. */
    tips: z.boolean().default(true),
    bindings: z
      .record(z.string().max(40), Combo.nullable())
      .superRefine(knownActions(false))
      .default({}),
    /** Per game category: game keys that differ from "All games". */
    profiles: z
      .record(
        ShortcutProfileIdSchema,
        z.record(z.string().max(40), Combo.nullable()).superRefine(knownActions(true)),
      )
      .default({})
      .refine((p) => Object.keys(p).length <= 24, 'Too many profiles'),
  })
  .strict();
export type ShortcutPrefs = z.output<typeof ShortcutPrefsSchema>;
export type ShortcutPrefsInput = z.input<typeof ShortcutPrefsSchema>;

export const DEFAULT_SHORTCUT_PREFS: ShortcutPrefs = {
  enabled: true,
  off: [],
  toasts: true,
  tips: true,
  bindings: {},
  profiles: {},
};

/** GET/PUT /v1/me/shortcuts. */
export interface ShortcutPrefsState {
  prefs: ShortcutPrefs;
}

/** The profile that holds the keys shared by every game. */
export const ALL_GAMES_PROFILE = 'all';

/**
 * Every action's key in effect: the default, then your own change, then (for game actions)
 * your change for this game category.
 */
export function resolveShortcuts(
  prefs: ShortcutPrefs | null | undefined,
  profile: string = ALL_GAMES_PROFILE,
): Record<ShortcutActionId, string | null> {
  const p = prefs ?? DEFAULT_SHORTCUT_PREFS;
  const out = {} as Record<ShortcutActionId, string | null>;
  const prof = profile !== ALL_GAMES_PROFILE ? p.profiles[profile] : undefined;
  for (const a of SHORTCUT_ACTIONS) {
    let v: string | null = a.default;
    if ('fixed' in a && a.fixed) {
      out[a.id] = v;
      continue;
    }
    if (Object.hasOwn(p.bindings, a.id)) v = p.bindings[a.id] ?? null;
    if (prof && a.id.startsWith('game.') && Object.hasOwn(prof, a.id)) v = prof[a.id] ?? null;
    out[a.id] = v;
  }
  return out;
}

export interface ShortcutConflict {
  combo: string;
  actions: ShortcutActionId[];
  /**
   * 'clash': two actions that work at the same time share the key (only one would run).
   * 'game-wins': an app key that a game key also uses; while you play, the game's wins.
   */
  kind: 'clash' | 'game-wins';
}

/** Keys used by more than one action in the same place. */
export function findShortcutConflicts(
  resolved: Record<ShortcutActionId, string | null>,
  off: readonly string[] = [],
): ShortcutConflict[] {
  const by = new Map<string, ShortcutActionId[]>();
  for (const [id, c] of Object.entries(resolved) as [ShortcutActionId, string | null][]) {
    if (!c || off.includes(id) || shortcutAction(id)?.fixed) continue;
    by.set(c, [...(by.get(c) ?? []), id]);
  }
  const out: ShortcutConflict[] = [];
  for (const [combo, ids] of by) {
    if (ids.length < 2) continue;
    const app = ids.filter((i) => shortcutScope(i) === 'app');
    const game = ids.filter((i) => shortcutScope(i) === 'game');
    // App actions of different places ("in a chat", "in a call") may share a key.
    const appClash = app.some((a, i) =>
      app.some((b, j) => {
        if (i >= j) return false;
        const wa = shortcutAction(a)?.where;
        const wb = shortcutAction(b)?.where;
        return !wa || !wb || wa === wb;
      }),
    );
    // Close (app) and Exit game share Esc by design: both "leave what's on top".
    const benign =
      app.length === 1 && game.length === 1 && app[0] === 'app.close' && game[0] === 'game.exit';
    if (appClash || game.length > 1) out.push({ combo, actions: ids, kind: 'clash' });
    else if (app.length && game.length && !benign)
      out.push({ combo, actions: ids, kind: 'game-wins' });
  }
  return out;
}

/** Whether a shortcut runs: shortcuts on, this one not turned off, and it has a key. */
export function isShortcutOn(prefs: ShortcutPrefs | null | undefined, id: string): boolean {
  const p = prefs ?? DEFAULT_SHORTCUT_PREFS;
  return p.enabled && !p.off.includes(id);
}

/** The same combo written for the other kind of computer (Windows/Linux ↔ Mac). */
export function comboForPlatforms(combo: string | null): { pc: string[]; mac: string[] } {
  return { pc: comboLabel(combo, false), mac: comboLabel(combo, true) };
}

/** How a combo reads on this computer: `Mod+Shift+F` → `Ctrl Shift F` or `⌘ ⇧ F`. */
export function comboLabel(combo: string | null, mac: boolean): string[] {
  if (!combo) return [];
  const c = normalizeCombo(combo) ?? combo;
  const parts = c === '+' ? ['+'] : c.replace(/\+\+$/, '+PLUS').split('+');
  return parts.map((p) => {
    if (p === 'PLUS') return '+';
    if (p === 'Mod') return mac ? '⌘' : 'Ctrl';
    if (p === 'Ctrl') return mac ? '⌃' : 'Ctrl';
    if (p === 'Alt') return mac ? '⌥' : 'Alt';
    if (p === 'Shift') return mac ? '⇧' : 'Shift';
    return (
      (
        {
          ArrowUp: '↑',
          ArrowDown: '↓',
          ArrowLeft: '←',
          ArrowRight: '→',
          Escape: 'Esc',
          Enter: mac ? '↩' : 'Enter',
          Backspace: '⌫',
        } as Record<string, string>
      )[p] ?? p
    );
  });
}
