import type { MuteState } from '../shared/ipc';

/** Tray wording for the synced mute (null when not muted). */
export function muteLabel(m: MuteState, now = new Date()): string | null {
  if (!m.until) return null;
  const until = new Date(m.until);
  if (until.getTime() <= now.getTime()) return null;
  if (m.forever) return 'Muted until you turn it back on';
  const sameDay = until.toDateString() === now.toDateString();
  const time = until.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `Muted until ${sameDay ? time : `${until.toLocaleDateString()} ${time}`}`;
}

export function unreadLabel(n: number): string {
  return n === 0 ? 'No unread messages' : `${n > 999 ? '999+' : n} unread`;
}
