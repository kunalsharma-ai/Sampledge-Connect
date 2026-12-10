import { DEFAULT_CHAT_PREFS, type ChatPrefs, type Reminder } from '@sampledge/contracts';
import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from './AppProvider';

/**
 * Archived Chats setting ("Keep chats archived" or restore on new messages). Read from this
 * phone at once; changes made on any device arrive live (docs/chat-spaces.md).
 */
export function useChatPrefs(): ChatPrefs {
  const { engine } = useWorkspace();
  const [prefs, setPrefs] = useState<ChatPrefs>(DEFAULT_CHAT_PREFS);
  useEffect(() => {
    let alive = true;
    const load = () => void engine.getChatPrefs().then((p) => alive && setPrefs(p));
    load();
    const off = engine.events.on('chatSpaces', (e) => e.area === 'prefs' && load());
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  return prefs;
}

/** Your reminders still to come (cached; ones set offline included). */
export function useReminders(): {
  reminders: Reminder[];
  byMessage: ReadonlyMap<string, Reminder>;
} {
  const { engine } = useWorkspace();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void engine.reminders().then((r) => alive && setReminders(r));
    load();
    const off = engine.events.on('chatSpaces', (e) => e.area === 'reminders' && load());
    return () => {
      alive = false;
      off();
    };
  }, [engine]);
  const byMessage = useMemo(
    () =>
      new Map(
        reminders.filter((r) => r.status === 'scheduled').map((r) => [r.messageId, r] as const),
      ),
    [reminders],
  );
  return { reminders, byMessage };
}

/** "in 25 min", "today 18:00", "Fri 9:00", "12 Jan 9:00". */
export function formatRemindAt(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const diff = d.getTime() - now.getTime();
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (diff > 0 && diff < 60 * 60_000) return `in ${Math.max(1, Math.round(diff / 60_000))} min`;
  if (d.toDateString() === now.toDateString()) return `today ${hm}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow ${hm}`;
  if (Math.abs(diff) < 6 * 86_400_000)
    return `${d.toLocaleDateString([], { weekday: 'short' })} ${hm}`;
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${hm}`;
}
