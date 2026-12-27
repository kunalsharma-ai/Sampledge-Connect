import { describe, expect, it } from 'vitest';
import {
  CreateLiveSchema,
  DEFAULT_LIVE_SETTINGS,
  liveBlockedWord,
  liveCount,
  liveDuration,
  livePeakMbps,
  liveQualitiesUpTo,
  mergeLiveComments,
  type LiveComment,
} from './live.js';

const base = {
  clientLiveId: '0190a0a0-0000-7000-8000-000000000000',
  title: 'Hello',
  category: 'social',
  audience: 'public',
};
const c = (id: string, at: string) => ({ commentId: id, createdAt: at }) as LiveComment;

describe('VibeLive (docs/vibelive.md)', () => {
  it('needs a group or people when the audience is one', () => {
    expect(CreateLiveSchema.safeParse(base).success).toBe(true);
    expect(CreateLiveSchema.safeParse({ ...base, audience: 'group' }).success).toBe(false);
    expect(CreateLiveSchema.safeParse({ ...base, audience: 'private' }).success).toBe(false);
    expect(
      CreateLiveSchema.safeParse({ ...base, audience: 'private', invitedUserIds: ['u1'] }).success,
    ).toBe(true);
    expect(CreateLiveSchema.safeParse({ ...base, title: '  ' }).success).toBe(false);
  });
  it('starts with safe limits', () => {
    expect(DEFAULT_LIVE_SETTINGS).toMatchObject({
      maxConcurrent: 3,
      maxViewers: 100,
      maxQuality: '720p',
      recording: false,
    });
    expect(livePeakMbps(DEFAULT_LIVE_SETTINGS)).toBe(758);
    expect(liveQualitiesUpTo('720p')).toEqual(['480p', '720p']);
  });
  it('finds blocked words as whole words, in any script', () => {
    expect(liveBlockedWord('You SPAM, me?', ['spam'])).toBe('spam');
    expect(liveBlockedWord('spammer', ['spam'])).toBeNull();
    expect(liveBlockedWord('यह बुरा है', ['बुरा'])).toBe('बुरा');
    expect(liveBlockedWord('buy now!!', ['buy now'])).toBe('buy now');
  });
  it('writes times and counts', () => {
    expect([liveDuration(65), liveDuration(3725)]).toEqual(['01:05', '1:02:05']);
    expect([liveCount(999), liveCount(1000), liveCount(1290)]).toEqual(['999', '1K', '1.2K']);
  });
  it('keeps comments in order, once, and not forever', () => {
    const got = mergeLiveComments([c('b', '2'), c('a', '1')], [c('b', '2'), c('d', '4')], 2);
    expect(got.map((x) => x.commentId)).toEqual(['b', 'd']);
  });
});
