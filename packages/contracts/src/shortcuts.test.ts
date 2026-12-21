import { describe, expect, it } from 'vitest';
import {
  SHORTCUT_ACTIONS,
  ShortcutPrefsSchema,
  comboFromEvent,
  comboLabel,
  findShortcutConflicts,
  normalizeCombo,
  reservedReason,
  resolveShortcuts,
} from './shortcuts.js';

const ev = (
  key: string,
  code: string,
  m: Partial<Record<'ctrl' | 'meta' | 'alt' | 'shift', boolean>> = {},
) => ({
  key,
  code,
  ctrlKey: !!m.ctrl,
  metaKey: !!m.meta,
  altKey: !!m.alt,
  shiftKey: !!m.shift,
});

describe('shortcuts', () => {
  it('tidies combos and refuses broken ones', () => {
    expect(normalizeCombo('shift+mod+f')).toBe('Mod+Shift+F');
    expect(normalizeCombo('alt+up')).toBe('Alt+ArrowUp');
    expect(normalizeCombo('Shift+?')).toBe('?');
    expect(normalizeCombo('Mod++')).toBe('Mod++');
    expect(normalizeCombo(' ')).toBe('Space');
    expect(normalizeCombo('Mod+Shift')).toBeNull();
    expect(normalizeCombo('A+B')).toBeNull();
    expect(normalizeCombo('Alt+Banana')).toBeNull();
  });

  it('reads key presses the same way on Windows and Mac', () => {
    expect(comboFromEvent(ev('f', 'KeyF', { ctrl: true, shift: true }), false)).toBe('Mod+Shift+F');
    expect(comboFromEvent(ev('F', 'KeyF', { meta: true, shift: true }), true)).toBe('Mod+Shift+F');
    // Option+M types "µ" on a Mac: the physical key still counts.
    expect(comboFromEvent(ev('µ', 'KeyM', { alt: true }), true)).toBe('Alt+M');
    expect(comboFromEvent(ev('?', 'Slash', { shift: true }), false)).toBe('?');
    expect(comboFromEvent(ev(' ', 'Space'), false)).toBe('Space');
    expect(comboFromEvent(ev('Shift', 'ShiftLeft', { shift: true }), false)).toBeNull();
    // The Windows key belongs to the system.
    expect(comboFromEvent(ev('d', 'KeyD', { meta: true }), false)).toBeNull();
  });

  it('never takes browser, system or accessibility keys', () => {
    for (const c of [
      'Mod+W',
      'Mod+T',
      'Mod+R',
      'F5',
      'Tab',
      'Alt+ArrowLeft',
      'Mod+2',
      'Ctrl+Alt+N',
      'Mod+C',
    ])
      expect(reservedReason(c), c).not.toBeNull();
    for (const c of ['Alt+G', 'P', 'Mod+K', 'Shift+R', '?'])
      expect(reservedReason(c), c).toBeNull();
  });

  it('ships defaults that are usable and clash-free', () => {
    for (const a of SHORTCUT_ACTIONS)
      if (a.default && !('fixed' in a)) expect(reservedReason(a.default), a.id).toBeNull();
    expect(new Set(SHORTCUT_ACTIONS.map((a) => a.id)).size).toBe(SHORTCUT_ACTIONS.length);
    expect(findShortcutConflicts(resolveShortcuts(null)).filter((c) => c.kind === 'clash')).toEqual(
      [],
    );
  });

  it('layers your keys and a game category profile over the defaults', () => {
    const prefs = ShortcutPrefsSchema.parse({
      bindings: { 'game.pause': 'Space', 'app.games': null },
      profiles: { brain: { 'game.pause': 'Shift+Space', 'game.hint': '/' } },
    });
    const all = resolveShortcuts(prefs);
    expect(all['game.pause']).toBe('Space');
    expect(all['app.games']).toBeNull();
    expect(all['game.hint']).toBe('H');
    const brain = resolveShortcuts(prefs, 'brain');
    expect(brain['game.pause']).toBe('Shift+Space');
    expect(brain['game.hint']).toBe('/');
    // Pause on Space clashes with "Select item" in All games, not in the brain profile.
    expect(findShortcutConflicts(all)).toContainEqual({
      combo: 'Space',
      actions: ['game.pause', 'game.select'],
      kind: 'clash',
    });
    expect(findShortcutConflicts(brain).some((c) => c.kind === 'clash')).toBe(false);
  });

  it('refuses reserved keys, unknown actions and app keys in a game profile', () => {
    expect(ShortcutPrefsSchema.safeParse({ bindings: { 'app.chat': 'Mod+W' } }).success).toBe(
      false,
    );
    expect(ShortcutPrefsSchema.safeParse({ bindings: { 'app.nope': 'P' } }).success).toBe(false);
    expect(
      ShortcutPrefsSchema.safeParse({ profiles: { brain: { 'app.chat': 'P' } } }).success,
    ).toBe(false);
    expect(ShortcutPrefsSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(ShortcutPrefsSchema.parse({ bindings: { 'app.chat': 'alt+shift+m' } }).bindings).toEqual(
      {
        'app.chat': 'Alt+Shift+M',
      },
    );
  });

  it('lets actions of different places share a key, and ignores turned-off ones', () => {
    const prefs = ShortcutPrefsSchema.parse({
      bindings: { 'call.mute': 'Alt+Shift+F', 'app.markAllRead': 'Alt+Shift+F' },
    });
    const keys = resolveShortcuts(prefs);
    const c = findShortcutConflicts(keys).find((x) => x.combo === 'Alt+Shift+F')!;
    // chat.search (chat) + call.mute (call) alone would be fine; the place-less one clashes.
    expect(c.kind).toBe('clash');
    expect(
      findShortcutConflicts(keys, ['app.markAllRead']).some((x) => x.combo === 'Alt+Shift+F'),
    ).toBe(false);
    expect(ShortcutPrefsSchema.safeParse({ off: ['text.copy'] }).success).toBe(false);
    expect(ShortcutPrefsSchema.safeParse({ bindings: { 'text.copy': 'P' } }).success).toBe(false);
    expect(ShortcutPrefsSchema.parse({ off: ['app.games'] })).toMatchObject({
      off: ['app.games'],
      toasts: true,
      tips: true,
    });
  });

  it('labels keys for the computer in use', () => {
    expect(comboLabel('Mod+Shift+F', true)).toEqual(['⌘', '⇧', 'F']);
    expect(comboLabel('Mod+Shift+F', false)).toEqual(['Ctrl', 'Shift', 'F']);
    expect(comboLabel('Alt+ArrowDown', false)).toEqual(['Alt', '↓']);
  });
});
