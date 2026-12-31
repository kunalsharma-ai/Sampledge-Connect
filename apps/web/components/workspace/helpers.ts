import { toApiUrl } from '@/lib/config';
import { guestSenderName, partnerAppName } from '@sampledge/contracts';
import type { Conversation } from '@sampledge/contracts';
import type { DirectoryEntry } from '@/lib/engine';
import { getActive, personal, t } from '@sampledge/i18n';

export function conversationTitle(
  c: Conversation,
  me: string,
  dir: Map<string, DirectoryEntry>,
): string {
  // Rename for me: your own name for the chat wins everywhere you see it.
  if (c.myNickname) return c.myNickname;
  if (c.business) return c.business.name;
  if (c.kind === 'dm') {
    const other = c.memberIds.find((id) => id !== me);
    return (other && dir.get(other)?.displayName) || t('Chat');
  }
  if (c.name) return c.name;
  const names = c.memberIds
    .filter((id) => id !== me)
    .map((id) => dir.get(id)?.displayName?.split(' ')[0] ?? t('Someone'));
  return names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '');
}

/**
 * A chat's name with the Samp app it belongs to ("Meera Shah · SampForce"), for places that list or name chats one by
 * one: the same person has a separate chat in each app (docs/app-chats.md).
 */
export function chatLabel(c: Conversation, me: string, dir: Map<string, DirectoryEntry>): string {
  const title = conversationTitle(c, me, dir);
  if (c.app) return `${title} · ${partnerAppName(c.app)}`;
  return c.kind === 'dm' && c.sharedApps?.length ? `${title} · SampConnect` : title;
}

/** Absolute URL of a profile photo path from the API (`/v1/avatars/...`), or null. */
export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  try {
    return toApiUrl(path);
  } catch {
    return null;
  }
}

/** A member's profile photo, or null for initials. */
export function avatarOf(id: string | null | undefined, dir: Map<string, DirectoryEntry>) {
  return id ? avatarUrl(dir.get(id)?.avatarUrl) : null;
}

export function nameOf(id: string, dir: Map<string, DirectoryEntry>): string {
  return dir.get(id)?.displayName ?? t('Unknown member');
}

/** A message's sender: a member's name, or "Name (guest)" for an external meeting guest. */
export function senderNameOf(
  m: { senderId: string; metadata?: Record<string, unknown> },
  dir: Map<string, DirectoryEntry>,
): string {
  const guest = guestSenderName(m);
  return guest ? t('{name} (guest)', { name: guest }) : nameOf(m.senderId, dir);
}

/** Formats in the chosen language (see @sampledge/i18n), cached per locale. */
const fmtCache = new Map<string, { time: Intl.DateTimeFormat; day: Intl.DateTimeFormat }>();
function fmts() {
  const locale = getActive().locale;
  let f = fmtCache.get(locale);
  if (!f) {
    f = {
      time: new Intl.DateTimeFormat(locale, personal({ hour: 'numeric', minute: '2-digit' })),
      day: new Intl.DateTimeFormat(
        locale,
        personal({ weekday: 'long', month: 'short', day: 'numeric' }),
      ),
    };
    fmtCache.set(locale, f);
  }
  return f;
}

export const formatTime = (iso: string) => fmts().time.format(new Date(iso));

export function formatDay(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t('Today');
  if (d.toDateString() === yest.toDateString()) return t('Yesterday');
  return fmts().day.format(d);
}

export function relativeShort(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - Date.parse(iso);
  if (diff < 60_000) return t('now');
  if (diff < 3_600_000) return t('{n}m', { n: Math.floor(diff / 60_000) });
  if (diff < 86_400_000) return t('{n}h', { n: Math.floor(diff / 3_600_000) });
  return t('{n}d', { n: Math.floor(diff / 86_400_000) });
}

/**
 * Side padding shared by the messages and the message box: a small gutter, growing on very wide
 * screens (full-screen chat) so both stay centred at a readable width and line up with each other.
 */
export const CHAT_GUTTER =
  'px-[max(1rem,calc((100%-1120px)/2))] sm:px-[max(1.5rem,calc((100%-1120px)/2))]';
