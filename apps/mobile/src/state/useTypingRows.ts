import { TYPING_TTL_MS, typingLabel, type TypingActivity } from '@sampledge/contracts';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from './AppProvider';

type Typers = Map<string, Map<string, { until: number; activity?: TypingActivity }>>;

/** Without entries that ran out; the same object back when none did. */
export function liveTypers(t: Typers, now: number): Typers {
  let changed = false;
  const next: Typers = new Map();
  for (const [chat, people] of t) {
    const live = new Map([...people].filter(([, p]) => p.until > now));
    if (live.size !== people.size) changed = true;
    if (live.size) next.set(chat, live.size === people.size ? people : live);
  }
  return changed ? next : t;
}

/**
 * The chat list's "Typing…" line: chat id → words, for chats where someone is writing now.
 * Changes only when someone starts or stops, so a quiet list is never redrawn.
 */
export function useTypingRows(
  selfId: string,
  nameOf: (id: string) => string,
): (conversationId: string, direct: boolean) => string | undefined {
  const engine = useApp().workspace?.engine;
  const [typers, setTypers] = useState<Typers>(new Map());
  useEffect(() => {
    if (!engine) return;
    const off = engine.onTyping((e) => {
      if (e.userId === selfId) return;
      setTypers((t) => {
        const people = new Map(t.get(e.conversationId));
        if (e.typing)
          people.set(e.userId, { until: Date.now() + TYPING_TTL_MS, activity: e.activity });
        else if (!people.delete(e.userId)) return t;
        return new Map(t).set(e.conversationId, people);
      });
    });
    return () => {
      off();
      setTypers(new Map());
    };
  }, [engine, selfId]);
  const someone = [...typers.values()].some((p) => p.size > 0);
  useEffect(() => {
    if (!someone) return;
    const t = setInterval(() => setTypers((x) => liveTypers(x, Date.now())), 1000);
    return () => clearInterval(t);
  }, [someone]);
  return useMemo(
    () => (conversationId, direct) => {
      const people = typers.get(conversationId);
      if (!people?.size) return undefined;
      return typingLabel(
        [...people.keys()].map((id) => nameOf(id).split(' ')[0] ?? ''),
        { direct, activity: [...people.values()][0]?.activity },
      );
    },
    [typers, nameOf],
  );
}
