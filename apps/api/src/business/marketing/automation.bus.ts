import { Injectable, Logger } from '@nestjs/common';
import type {
  BroadcastChannel,
  ConnectorProvider,
  LifecycleStage,
  WorkflowTriggerType,
} from '@sampledge/contracts';

export interface AutomationEvent {
  tenantId: string;
  /** wrote: any message of theirs, also in the middle of a conversation. */
  type:
    | Exclude<
        WorkflowTriggerType,
        'inactive' | 'manual' | 'joined' | 'connected' | 'date' | 'yearly_date'
      >
    | 'contact_deleted'
    /** Only for other systems (docs/support-tickets.md). */
    | 'ticket_made'
    | 'ticket_changed'
    | 'wrote';
  /** CRM contact, person of the network or customer of the inbox (automation.subjects.ts). */
  contactId: string;
  source?: string;
  lifecycle?: LifecycleStage | string;
  tag?: string;
  stageId?: string;
  broadcastId?: string | null;
  channel?: BroadcastChannel;
  /** Conversations: the channel they came by. */
  provider?: ConnectorProvider;
  botId?: string;
  /** The words on the button they pressed. */
  answer?: string;
  orderStatus?: string;
  bookingStatus?: string;
  /** "Booking 7, Haircut", said in the log. */
  booking?: string;
  level?: string;
  /** What they gave: 5 of 5, and whether that is good or bad. */
  score?: string;
  mood?: 'top' | 'low' | 'middle';
  /** "Order 12 (₹1,200)", said in the log. */
  order?: string;
  /** The enquiry form they sent. */
  form?: string;
  /** The record it is about, for other systems (docs/business-integrations.md). */
  recordId?: string;
}

type Listener = (e: AutomationEvent) => Promise<void>;

/**
 * What happened in the CRM and Broadcasts, for Automation (docs/automation.md). Has no
 * dependencies, so the CRM and the senders can tell it things without import cycles. Events are
 * handled after the caller's request finishes; a failing listener never fails the caller.
 */
@Injectable()
export class AutomationBus {
  private readonly log = new Logger('Automation');
  private listener: Listener | null = null;
  private readonly others: Listener[] = [];
  private chain: Promise<void> = Promise.resolve();

  listen(fn: Listener) {
    this.listener = fn;
  }

  /** Gets everything, also what nobody in the CRM did (`contactId` is empty then). */
  also(fn: Listener) {
    this.others.push(fn);
  }

  emit(e: AutomationEvent) {
    for (const other of this.others)
      void other(e).catch((err) => this.log.warn(`event ${e.type}: ${String(err)}`));
    const fn = this.listener;
    if (!fn || !e.contactId) return;
    // One at a time, in order: a contact's "added" is handled before its "tag added".
    this.chain = this.chain
      .then(() => fn(e))
      .catch((err) => this.log.warn(`event ${e.type}: ${String(err)}`));
  }

  /** Tests: wait until every event so far has been handled. */
  idle(): Promise<void> {
    return this.chain;
  }
}
