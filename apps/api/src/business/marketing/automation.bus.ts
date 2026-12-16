import { Injectable, Logger } from '@nestjs/common';
import type { BroadcastChannel, LifecycleStage, WorkflowTriggerType } from '@sampledge/contracts';

export interface AutomationEvent {
  tenantId: string;
  type: Exclude<WorkflowTriggerType, 'inactive' | 'manual'> | 'contact_deleted';
  contactId: string;
  source?: string;
  lifecycle?: LifecycleStage | string;
  tag?: string;
  stageId?: string;
  broadcastId?: string | null;
  channel?: BroadcastChannel;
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
  private chain: Promise<void> = Promise.resolve();

  listen(fn: Listener) {
    this.listener = fn;
  }

  emit(e: AutomationEvent) {
    const fn = this.listener;
    if (!fn) return;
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
