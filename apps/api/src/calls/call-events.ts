import type { CallEventType } from '@sampledge/contracts';
import type { TenantDb } from '../database/tenant-db.js';

const PERSON_TYPES: CallEventType[] = [
  'person.joined',
  'person.rejoined',
  'person.dropped',
  'person.left',
  'person.declined',
];

/**
 * Notes one step in a call's activity history (call details timeline). Never throws: the
 * history must not break the call itself.
 */
export async function noteCallEvent(
  db: TenantDb,
  tenantId: string,
  callId: string,
  type: CallEventType,
  userId: string | null,
  data: Record<string, unknown> = {},
  name: string | null = null,
): Promise<void> {
  try {
    const t = db.for(tenantId);
    // The app and the media server can both report the same step (a reload is seen by the
    // page's own "leaving" and, seconds later, by the media server): note it once.
    if (userId && type.startsWith('person.')) {
      const last = await t.call_events.findOne(
        { callId, userId, type: { $in: PERSON_TYPES } },
        { sort: { at: -1 }, projection: { type: 1 } },
      );
      if (last?.type === type) return;
    }
    await t.call_events.insertOne({ callId, at: new Date(), type, userId, name, data });
  } catch {
    // best effort
  }
}
