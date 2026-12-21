import { describe, expect, it } from 'vitest';
import {
  AVATAR_STATUSES,
  avatarStatusSticker,
  avatarStatusUntil,
  presenceAvatarStatus,
  shownAvatarStatus,
} from './avatar-status.js';
import { AVATAR_STARTERS } from './avatar.js';
import { renderAvatarSvg } from './avatar-art.js';

describe('status avatars', () => {
  it('draws every status from a library reaction, captioned with the status', () => {
    expect(AVATAR_STATUSES).toHaveLength(10);
    for (const s of AVATAR_STATUSES) {
      const st = avatarStatusSticker(s.id);
      expect(st, s.id).not.toBeNull();
      expect(st!.caption).toBe(s.label);
      expect(renderAvatarSvg(AVATAR_STARTERS[0]!.spec, { sticker: st })).toContain(s.label);
    }
    expect(avatarStatusSticker('dnd')!.expression).toBe('neutral');
    expect(avatarStatusSticker('nope')).toBeNull();
  });

  it('follows the presence badge only when nothing is picked and the person allows it', () => {
    expect(presenceAvatarStatus({ status: 'available', inCall: true })).toBe('meeting');
    expect(presenceAvatarStatus({ status: 'brb', inCall: false })).toBe('away');
    expect(presenceAvatarStatus({ status: 'offline', inCall: false })).toBeNull();
    expect(presenceAvatarStatus(null)).toBeNull();
    const p = { status: 'dnd' as const, inCall: false };
    expect(shownAvatarStatus({ status: 'leave', statusFromPresence: true }, p)).toBe('leave');
    expect(shownAvatarStatus({ status: null, statusFromPresence: true }, p)).toBe('dnd');
    expect(shownAvatarStatus({ status: null, statusFromPresence: false }, p)).toBeNull();
    expect(shownAvatarStatus(null, p)).toBeNull();
  });

  it('works out when a picked status ends', () => {
    const now = new Date('2026-12-21T10:00:00Z');
    expect(avatarStatusUntil('none', now)).toBeNull();
    expect(avatarStatusUntil('1h', now)).toBe('2026-12-21T11:00:00.000Z');
    const today = new Date(avatarStatusUntil('today', now)!);
    expect(today.getTime()).toBeGreaterThan(now.getTime());
    expect(today.getTime() - now.getTime()).toBeLessThanOrEqual(86_400_000);
  });
});
