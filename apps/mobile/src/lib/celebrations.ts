import type { Notification } from '@sampledge/contracts';
import { router } from 'expo-router';

/** Celebration notification kinds (no conversation). */
export const isCelebrationKind = (kind: string) =>
  kind === 'achievement' || kind.startsWith('birthday_');

/**
 * Opens what a birthday or achievement notification is about: their birthday page (today and
 * tomorrow reminders), your own page (someone wished you) or your achievements. Returns false
 * for any other kind.
 */
export function openCelebrationNotification(
  n: Pick<Notification, 'kind' | 'actorId'>,
  selfId: string,
): boolean {
  if (!isCelebrationKind(n.kind)) return false;
  if (n.kind === 'achievement')
    router.push({ pathname: '/celebrations', params: { tab: 'achievements' } });
  else
    router.push({
      pathname: '/birthday/[id]',
      params: { id: n.kind === 'birthday_wish' ? selfId : n.actorId },
    });
  return true;
}
