import { Injectable, Logger } from '@nestjs/common';
import type { CalendarBlockDoc, MeetingDoc } from '../database/documents.js';

export type MeetingChangeKind = 'created' | 'updated' | 'cancelled';

export interface MeetingChange {
  tenantId: string;
  kind: MeetingChangeKind;
  meeting: MeetingDoc;
  /** sampforce: applied from SampForce's own PUT/DELETE, so it is never sent back. */
  changedBy: 'sampconnect' | 'sampforce';
  before?: MeetingDoc;
}

/**
 * Meeting changes, for the calendar sync. MeetingsService emits; the SampForce sync listens.
 * A plain in-process bus keeps MeetingsService free of a dependency on the sync.
 */
@Injectable()
export class CalendarBus {
  private readonly log = new Logger('CalendarBus');
  private readonly meetingListeners = new Set<(c: MeetingChange) => Promise<void> | void>();
  private readonly busyListeners = new Set<
    (tenantId: string, userIds: (string | null)[]) => void
  >();

  onMeeting(fn: (c: MeetingChange) => Promise<void> | void) {
    this.meetingListeners.add(fn);
    return () => this.meetingListeners.delete(fn);
  }

  private readonly blockListeners = new Set<
    (tenantId: string, kind: 'saved' | 'deleted', block: CalendarBlockDoc) => Promise<void> | void
  >();

  /** A busy block someone made in SampConnect was saved or deleted (not SampForce's own). */
  onBlock(
    fn: (
      tenantId: string,
      kind: 'saved' | 'deleted',
      block: CalendarBlockDoc,
    ) => Promise<void> | void,
  ) {
    this.blockListeners.add(fn);
    return () => this.blockListeners.delete(fn);
  }

  blockChanged(tenantId: string, kind: 'saved' | 'deleted', block: CalendarBlockDoc) {
    for (const fn of this.blockListeners)
      void Promise.resolve()
        .then(() => fn(tenantId, kind, block))
        .catch((e) => this.log.warn(`block listener failed: ${String(e)}`));
  }

  onBusy(fn: (tenantId: string, userIds: (string | null)[]) => void) {
    this.busyListeners.add(fn);
    return () => this.busyListeners.delete(fn);
  }

  emit(c: MeetingChange) {
    for (const fn of this.meetingListeners)
      void Promise.resolve()
        .then(() => fn(c))
        .catch((e) => this.log.warn(`meeting listener failed: ${String(e)}`));
  }

  /** Someone's busy time changed without a meeting (a block, a holiday). null = company. */
  busyChanged(tenantId: string, userIds: (string | null)[]) {
    for (const fn of this.busyListeners) {
      try {
        fn(tenantId, userIds);
      } catch (e) {
        this.log.warn(`busy listener failed: ${String(e)}`);
      }
    }
  }
}
