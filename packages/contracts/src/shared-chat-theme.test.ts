import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CHAT_THEME_POLICY,
  SHARED_CHAT_THEME_CHOICE,
  mineWithShared,
  resolveChatThemeChoice,
  shareableChatTheme,
  type ChatThemeState,
  type SharedChatTheme,
} from './chat-themes.js';

const base: Pick<ChatThemeState, 'themeId' | 'policy' | 'perChat' | 'mine'> = {
  themeId: 'graphite',
  policy: DEFAULT_CHAT_THEME_POLICY,
  perChat: {},
  mine: [],
};
const shared: SharedChatTheme = {
  name: 'Aurora',
  background: { kind: 'preset', presetId: 'aurora' },
  bubbles: {},
  setBy: 'u1',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('shared chat theme', () => {
  it('shows the shared theme over your all-chats theme', () => {
    expect(resolveChatThemeChoice(base, 'c1', shared)).toBe(SHARED_CHAT_THEME_CHOICE);
    expect(resolveChatThemeChoice(base, 'c1', null)).toBe('graphite');
  });
  it('your own theme for that chat still wins', () => {
    expect(resolveChatThemeChoice({ ...base, perChat: { c1: 'evergreen' } }, 'c1', shared)).toBe(
      'evergreen',
    );
  });
  it('is skipped when the organization does not offer it', () => {
    const policy = { ...DEFAULT_CHAT_THEME_POLICY, allowed: ['graphite' as const] };
    expect(resolveChatThemeChoice({ ...base, policy }, 'c1', shared)).toBe('graphite');
  });
  it('is skipped for pictures when pictures are off', () => {
    const pic: SharedChatTheme = {
      ...shared,
      background: { kind: 'image', imageId: 'a'.repeat(32), adjust: {} as never },
    };
    const policy = { ...DEFAULT_CHAT_THEME_POLICY, allowCustomImages: false };
    expect(resolveChatThemeChoice({ ...base, policy }, 'c1', pic)).toBe('graphite');
  });
  it('turns choices into shareable definitions', () => {
    expect(shareableChatTheme('aurora', [])).toEqual({
      name: 'Aurora',
      background: { kind: 'preset', presetId: 'aurora' },
      bubbles: {},
    });
    const mine = mineWithShared([], shared);
    expect(mine).toHaveLength(1);
    expect(shareableChatTheme('my:nope1234', [])).toBeNull();
  });
});
