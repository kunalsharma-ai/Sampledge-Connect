import { describe, expect, it } from 'vitest';
import { threadCounts, threadReplies, threadSummaries } from './threads.js';
import { inMainChat, threadReplyOf } from './messages.js';

const m = (id: string, parent: string | null = null, deletedAt: string | null = null) => ({
  messageId: id,
  replyToMessageId: parent,
  deletedAt,
});

describe('threads', () => {
  const msgs = [m('a'), m('b', 'a'), m('c', 'b'), m('d', 'a'), m('e'), m('f', 'a', '2026-01-01')];

  it('collects nested replies under a root, oldest first', () => {
    expect(threadReplies(msgs, 'a').map((x) => x.messageId)).toEqual(['b', 'c', 'd', 'f']);
    expect(threadReplies(msgs, 'b').map((x) => x.messageId)).toEqual(['c']);
    expect(threadReplies(msgs, 'e')).toEqual([]);
  });

  it('counts live replies for every ancestor', () => {
    const c = threadCounts(msgs);
    expect(c.get('a')).toBe(3);
    expect(c.get('b')).toBe(1);
    expect(c.has('e')).toBe(false);
  });

  it('survives reply cycles', () => {
    expect(threadCounts([m('x', 'y'), m('y', 'x')]).get('x')).toBe(1);
    expect(threadReplies([m('x', 'y'), m('y', 'x')], 'z')).toEqual([]);
  });

  it('summarises repliers newest first and the last reply time', () => {
    const r = (id: string, parent: string | null, who: string, at: string) => ({
      messageId: id,
      replyToMessageId: parent,
      deletedAt: null,
      senderId: who,
      createdAt: at,
    });
    const s = threadSummaries([
      r('root', null, 'u1', '2026-01-01T10:00:00Z'),
      r('r1', 'root', 'u2', '2026-01-01T10:01:00Z'),
      r('r2', 'r1', 'u3', '2026-01-01T10:02:00Z'),
      r('r3', 'root', 'u2', '2026-01-01T10:03:00Z'),
    ]).get('root')!;
    expect(s.count).toBe(3);
    expect(s.people).toEqual(['u2', 'u3']);
    expect(s.lastAt).toBe('2026-01-01T10:03:00Z');
  });

  it('reads the reply link through parentOf (phone names it replyTo)', () => {
    const p = (id: string, replyTo: string | null) => ({ messageId: id, replyTo });
    const list = [p('a', null), p('b', 'a'), p('c', 'b')];
    expect(threadReplies(list, 'a', (x) => x.replyTo).map((x) => x.messageId)).toEqual(['b', 'c']);
  });

  it('keeps thread replies out of the main chat unless also sent there', () => {
    expect(inMainChat({ metadata: {} })).toBe(true);
    expect(inMainChat({ metadata: { thread: { rootId: 'r' } } })).toBe(false);
    expect(inMainChat({ metadata: { thread: { rootId: 'r', alsoInChat: true } } })).toBe(true);
    expect(threadReplyOf({ metadata: { thread: { rootId: 'r' } } })).toEqual({
      rootId: 'r',
      alsoInChat: false,
    });
    expect(threadReplyOf({ metadata: { thread: 'junk' } })).toBeNull();
  });
});
