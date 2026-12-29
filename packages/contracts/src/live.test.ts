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
import {
  LiveReactionSchema,
  liveAlertWanted,
  liveCommentParts,
  liveCommentShown,
  liveMentions,
  liveMilestones,
  liveReactionOf,
  liveTopReactions,
} from './live-social.js';

const base = {
  clientLiveId: '0190a0a0-0000-7000-8000-000000000000',
  title: 'Hello',
  category: 'social',
  audience: 'public',
};
const c = (id: string, at: string) => ({ commentId: id, createdAt: at }) as LiveComment;

describe('Vibe Live (docs/vibelive.md)', () => {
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
  it('takes any emoji as a reaction, and only an emoji', () => {
    expect(liveReactionOf('❤️')).toBe('heart');
    expect(LiveReactionSchema.safeParse('🦄').success).toBe(true);
    expect(LiveReactionSchema.safeParse('buy now').success).toBe(false);
    expect(liveTopReactions({ heart: 2, fire: 5, clap: 0 })).toEqual([
      ['fire', 5],
      ['heart', 2],
    ]);
  });
  it('finds the people named in a comment, not mail addresses', () => {
    expect(liveMentions('Hi @Meera.iyer, and @kabir! write a@b.com')).toEqual([
      'meera.iyer',
      'kabir',
    ]);
    expect(liveCommentParts('Hi @kabir.')).toEqual([
      { text: 'Hi ', handle: null },
      { text: '@kabir', handle: 'kabir' },
      { text: '.', handle: null },
    ]);
  });
  it('filters comments', () => {
    const by = { me: { userId: 'me', handle: 'Asha' }, moderatorIds: ['mod'] };
    const said = (from: string, more: Partial<LiveComment> = {}) =>
      ({ text: 'hello', author: { userId: from }, isHost: false, ...more }) as LiveComment;
    expect(liveCommentShown(said('mod'), 'host', by)).toBe(true);
    expect(liveCommentShown(said('x'), 'host', by)).toBe(false);
    expect(liveCommentShown(said('x', { text: 'well said @asha' }), 'you', by)).toBe(true);
    expect(liveCommentShown(said('me', { text: '@asha' }), 'you', by)).toBe(false);
    expect(liveCommentShown(said('x'), 'media', by)).toBe(false);
  });
  it('tells about a broadcast only as each person chose', () => {
    const why = { known: true, asked: false };
    expect(liveAlertWanted({ alerts: 'known', bell: 'default' }, why)).toBe(true);
    expect(liveAlertWanted({ alerts: 'known', bell: 'off' }, why)).toBe(false);
    expect(liveAlertWanted({ alerts: 'off', bell: 'on' }, why)).toBe(true);
    expect(liveAlertWanted({ alerts: 'chosen', bell: 'default' }, why)).toBe(false);
    expect(liveAlertWanted({ alerts: 'off', bell: 'off' }, { known: false, asked: true })).toBe(
      true,
    );
  });
  it('celebrates the highest step that was really reached', () => {
    const none = {
      uniqueViewers: 0,
      peakViewers: 0,
      reactionTotal: 0,
      comments: 0,
      newFollowers: 0,
      durationSeconds: 5,
    };
    expect(liveMilestones(none)).toEqual([]);
    const got = liveMilestones({ ...none, uniqueViewers: 60 }).filter((m) => m.kind === 'viewers');
    expect(got.map((m) => m.step)).toEqual([50]);
  });
});
