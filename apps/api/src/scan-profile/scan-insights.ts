import { Injectable } from '@nestjs/common';
import type { ShareChannel, VisitSource } from '@sampledge/contracts';

/**
 * The one place Scan Profile hands its events to the personal Insights dashboard
 * (InsightsService, docs/insights.md). Scan Profile keeps its own `scan_events` for the QR
 * insights screen either way; this bridge adds them to the wider Insights once that service is
 * in the app. Agreed mapping:
 * - visit        → kind 'profile.visit', subjectType 'profile', meta { network: source }
 * - share        → kind 'profile.link_click', meta { link: 'share:<channel>' }
 * - contactSaved → kind 'profile.link_click', meta { link: 'vcard' }
 * Connection requests are already counted by the Network (connection.request_received).
 * Every method must never throw.
 */
@Injectable()
export class ScanInsightsBridge {
  async visit(
    _tenantId: string,
    _ownerId: string,
    _source: VisitSource,
    _visitor: string | null,
  ): Promise<void> {}
  async share(_tenantId: string, _ownerId: string, _channel: ShareChannel): Promise<void> {}
  async contactSaved(_tenantId: string, _ownerId: string): Promise<void> {}
}
