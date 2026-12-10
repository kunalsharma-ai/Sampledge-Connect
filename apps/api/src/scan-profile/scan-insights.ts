import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { ShareChannel, VisitSource } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { InsightsService } from '../insights/insights.service.js';

/**
 * The one place Scan Profile hands its events to the personal Insights dashboard
 * (InsightsService, docs/insights.md). Scan Profile keeps its own `scan_events` for the QR
 * insights screen either way; this adds them to the wider Insights. Mapping agreed with the
 * Analytics thread:
 * - visit        → kind 'profile.visit', subjectType 'profile', meta { network: source }
 * - share        → kind 'profile.link_click', meta { link: 'share:<channel>' }
 * - contactSaved → kind 'profile.link_click', meta { link: 'vcard' }
 * Connection requests are already counted by the Network (connection.request_received).
 * Insights belong to the person's Network identity, so a work card is counted for the network
 * profile it is linked to; a work person who never joined the Network is skipped.
 * Every method never throws.
 */
@Injectable()
export class ScanInsightsBridge {
  private readonly log = new Logger('ScanInsightsBridge');

  constructor(private readonly insights: InsightsService) {}

  /** The owner's Network user id, or null when they have none (not linked, suspended). */
  private async owner(tenantId: string, userId: string): Promise<string | null> {
    try {
      const { ownerId } = await this.insights.ownerFor({ tenantId, userId } as TenantContext);
      return ownerId;
    } catch {
      return null;
    }
  }

  /** `visitor` is Scan Profile's hashed visitor id (null for Do Not Track visitors). */
  async visit(
    tenantId: string,
    userId: string,
    source: VisitSource,
    visitor: string | null,
  ): Promise<void> {
    try {
      const ownerId = await this.owner(tenantId, userId);
      if (!ownerId) return;
      await this.insights.record({
        kind: 'profile.visit',
        ownerId,
        actorId: null,
        subjectType: 'profile',
        subjectId: ownerId,
        // profile.visit is deduped per visitor per 30 minutes by the service.
        key: visitor ? `qrv:${visitor}` : `qrv:${randomUUID()}`,
        meta: { network: source },
      });
    } catch (e) {
      this.log.warn(`visit: ${(e as Error).message}`);
    }
  }

  async share(tenantId: string, userId: string, channel: ShareChannel): Promise<void> {
    await this.linkClick(tenantId, userId, `share:${channel}`);
  }

  async contactSaved(tenantId: string, userId: string): Promise<void> {
    await this.linkClick(tenantId, userId, 'vcard');
  }

  private async linkClick(tenantId: string, userId: string, link: string): Promise<void> {
    try {
      const ownerId = await this.owner(tenantId, userId);
      if (!ownerId) return;
      await this.insights.record({
        kind: 'profile.link_click',
        ownerId,
        actorId: null,
        subjectType: 'profile',
        subjectId: ownerId,
        key: `qr:${randomUUID()}`,
        meta: { link },
      });
    } catch (e) {
      this.log.warn(`${link}: ${(e as Error).message}`);
    }
  }
}
