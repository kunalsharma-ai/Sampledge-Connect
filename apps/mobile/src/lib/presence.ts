import { PRESENCE_LABEL, type PresenceView } from '@sampledge/contracts';

/** The badge's spoken label ("In a call" while busy in a call). */
export function presenceLabelOf(v: Pick<PresenceView, 'status' | 'inCall'>): string | null {
  if (!v.status) return null;
  return v.inCall && (v.status === 'busy' || v.status === 'available')
    ? 'In a call'
    : PRESENCE_LABEL[v.status];
}
