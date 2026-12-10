import { describe, expect, it } from 'vitest';
import {
  APP_ICONS,
  APPEARANCE_PRESETS,
  AppearancePatchSchema,
  AppearanceSchema,
  CHAT_THEMES,
  ChatThemeChoiceSchema,
  applyChatThemeChange,
  chatThemeChangeRequest,
  effectiveAppearanceMode,
  msUntilScheduleSwitch,
  resolveChatThemeChoice,
  type ChatThemeState,
  type CustomChatTheme,
} from './index.js';

const now = '2026-12-10T00:00:00.000Z';
const mine: CustomChatTheme = {
  id: 'abcdefgh1',
  name: 'Mine',
  background: { kind: 'solid', color: '#112233' },
  bubbles: {},
  createdAt: now,
  updatedAt: now,
};
const base: ChatThemeState = {
  themeId: null,
  policy: { defaultThemeId: 'default', allowed: null },
  effective: 'default',
  perChat: {},
  mine: [],
  favourites: [],
};

describe('chat theme changes', () => {
  it('library ids are unique and every one is a valid choice', () => {
    const ids = CHAT_THEMES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(113);
    for (const id of ids) expect(ChatThemeChoiceSchema.safeParse(id).success).toBe(true);
    expect(ChatThemeChoiceSchema.safeParse('my:abcdefgh1').success).toBe(true);
    expect(ChatThemeChoiceSchema.safeParse('my:../x').success).toBe(false);
  });

  it('a chat theme wins over all chats, and deleting your theme clears its uses', () => {
    let s = applyChatThemeChange(base, { op: 'saveMine', theme: mine });
    s = applyChatThemeChange(s, { op: 'all', themeId: 'grad-sunset' });
    s = applyChatThemeChange(s, { op: 'chat', conversationId: 'conv-1', themeId: 'my:abcdefgh1' });
    s = applyChatThemeChange(s, { op: 'favourites', favourites: ['my:abcdefgh1'] });
    expect(resolveChatThemeChoice(s, 'conv-1')).toBe('my:abcdefgh1');
    expect(resolveChatThemeChoice(s, 'conv-2')).toBe('grad-sunset');
    s = applyChatThemeChange(s, { op: 'deleteMine', id: 'abcdefgh1' });
    expect(s.perChat).toEqual({});
    expect(s.favourites).toEqual([]);
    expect(resolveChatThemeChoice(s, 'conv-1')).toBe('grad-sunset');
    s = applyChatThemeChange(s, { op: 'chat', conversationId: 'conv-3', themeId: 'emoji-hearts' });
    s = applyChatThemeChange(s, { op: 'resetChats' });
    expect(s.perChat).toEqual({});
  });

  it('a theme the organization stopped offering falls back', () => {
    const s = {
      ...base,
      themeId: 'grad-sunset' as const,
      policy: { defaultThemeId: 'graphite' as const, allowed: ['graphite' as const] },
    };
    expect(resolveChatThemeChoice(s)).toBe('graphite');
  });

  it('each change maps to one request, keyed so a later change replaces an unsent one', () => {
    expect(chatThemeChangeRequest({ op: 'all', themeId: 'grad-sunset' })).toMatchObject({
      key: 'my-chat-theme',
      method: 'PUT',
      path: '/v1/me/chat-theme',
    });
    expect(
      chatThemeChangeRequest({ op: 'chat', conversationId: 'c1', themeId: null }),
    ).toMatchObject({ key: 'my-chat-theme:chat:c1', method: 'DELETE' });
    expect(chatThemeChangeRequest({ op: 'saveMine', theme: mine })).toMatchObject({
      key: 'my-chat-theme:mine:abcdefgh1',
      method: 'PUT',
      path: '/v1/me/chat-themes/abcdefgh1',
    });
    expect(chatThemeChangeRequest({ op: 'resetChats' }).method).toBe('DELETE');
  });
});

describe('appearance settings', () => {
  it('accepts every preset and partial updates with nulls', () => {
    for (const p of APPEARANCE_PRESETS)
      expect(
        AppearanceSchema.safeParse({ palette: p.palette, mode: p.mode, presetId: p.id }).success,
        p.id,
      ).toBe(true);
    expect(AppearancePatchSchema.safeParse({ fontSize: 'large', schedule: null }).success).toBe(
      true,
    );
    expect(AppearancePatchSchema.safeParse({ fontSize: 'huge' }).success).toBe(false);
  });

  it('a schedule decides light or dark by the clock, also across midnight', () => {
    const a = { mode: 'dark' as const, schedule: { light: '07:00', dark: '19:00' } };
    expect(effectiveAppearanceMode(a, true, new Date(2026, 0, 1, 12))).toBe('light');
    expect(effectiveAppearanceMode(a, false, new Date(2026, 0, 1, 22))).toBe('dark');
    expect(effectiveAppearanceMode({ mode: 'system' }, true)).toBe('dark');
    const ms = msUntilScheduleSwitch(a, new Date(2026, 0, 1, 18, 0, 0, 0))!;
    expect(Math.round(ms / 60000)).toBe(60);
  });

  it('app icons: unique ids, PascalCase native names, original is the default icon', () => {
    const ids = APP_ICONS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(APP_ICONS.find((i) => i.id === 'original')?.native).toBeNull();
    for (const i of APP_ICONS.filter((x) => x.native)) expect(i.native).toMatch(/^[A-Z][A-Za-z]+$/);
  });
});
