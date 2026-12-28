import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveComment } from './live.js';
import {
  LIVE_KEPT,
  LIVE_PICTURE_AGAIN_MS,
  LiveCommentOutbox,
  LivePictureGuard,
  liveKept,
  type WaitingComment,
} from './live-offline.js';

describe('LivePictureGuard', () => {
  /** Seconds of one kind of connection; returns what it says at the end. */
  const run = (g: LivePictureGuard, t: { now: number }, weak: boolean, seconds: number) => {
    let off = false;
    for (let i = 0; i < seconds; i++) off = g.step(weak, (t.now += 1_000));
    return off;
  };
  it('keeps the picture through a short dip and drops it when weak lasts', () => {
    const g = new LivePictureGuard();
    const t = { now: 0 };
    expect(run(g, t, true, 6)).toBe(false);
    expect(run(g, t, false, 2)).toBe(false);
    expect(run(g, t, true, 9)).toBe(true);
  });
  it('tries the picture again, waiting longer when it didn’t last', () => {
    const g = new LivePictureGuard();
    const t = { now: 0 };
    run(g, t, true, 9);
    expect(run(g, t, false, LIVE_PICTURE_AGAIN_MS / 1000 - 2)).toBe(true);
    expect(run(g, t, false, 3)).toBe(false);
    expect(run(g, t, true, 9)).toBe(true);
    expect(run(g, t, false, 25)).toBe(true);
    expect(run(g, t, false, 20)).toBe(false);
  });
});

describe('LiveCommentOutbox', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const setup = () => {
    let net: 'on' | 'off' | 'hangs' | 'no' = 'on';
    const tried: string[] = [];
    const sent: string[] = [];
    const box = new LiveCommentOutbox({
      send: async (c: WaitingComment) => {
        tried.push(c.clientCommentId);
        if (net === 'hangs') await new Promise(() => undefined);
        if (net === 'off') throw new Error('offline');
        if (net === 'no') throw new Error('over');
        return { commentId: c.clientCommentId, text: c.text } as LiveComment;
      },
      sent: (c) => sent.push(c.text),
      changed: () => undefined,
      refusal: (e) => ((e as Error).message === 'offline' ? null : (e as Error).message),
    });
    return { box, sent, tried, set: (n: typeof net) => (net = n) };
  };

  it('sends at once with a connection', async () => {
    const { box, sent } = setup();
    await box.say('hello', null);
    expect(sent).toEqual(['hello']);
    expect(box.waiting).toHaveLength(0);
  });
  it('keeps comments in order without one and sends each once, with the same id', async () => {
    const { box, sent, tried, set } = setup();
    set('off');
    await box.say('one', null);
    await box.say('two', null);
    expect(box.waiting.map((w) => w.text)).toEqual(['one', 'two']);
    await vi.advanceTimersByTimeAsync(7_000);
    expect(sent).toEqual([]);
    set('on');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(sent).toEqual(['one', 'two']);
    expect(new Set(tried).size).toBe(2);
    expect(box.waiting).toHaveLength(0);
  });
  it('doesn’t hold the field while an answer never comes', async () => {
    const { box, set } = setup();
    set('hangs');
    const said = box.say('slow', null);
    await vi.advanceTimersByTimeAsync(3_000);
    await said;
    expect(box.waiting).toHaveLength(1);
  });
  it('says why when the server refuses it, at once or later', async () => {
    const { box, set } = setup();
    set('no');
    await expect(box.say('bad', null)).rejects.toThrow('over');
    set('off');
    await box.say('late', null);
    set('no');
    await box.flush();
    expect(box.waiting[0]!.refused).toBe('over');
    box.drop(box.waiting[0]!.clientCommentId);
    expect(box.waiting).toHaveLength(0);
  });
});

it('keeps each plan of a list, and no open broadcast', () => {
  const e = { eventId: 'e1' };
  expect(liveKept('/events?tab=mine', { items: [e] }).map(([p]) => p)).toEqual([
    '/events?tab=mine',
    '/events/e1',
  ]);
  expect(liveKept('/setup', { current: { liveId: 'x' } })[0]![1]).toEqual({ current: null });
  expect(liveKept('/explore', {})).toEqual([]);
});

it('keeps your lists, never who is on air', () => {
  for (const p of ['/events', '/events?tab=mine', '/rooms/x/posts', '/mine', '/setup'])
    expect(LIVE_KEPT.test(p), p).toBe(true);
  for (const p of ['', '?filter=all', '/explore', '/0198/comments', '/0198/viewers'])
    expect(LIVE_KEPT.test(p), p).toBe(false);
});
