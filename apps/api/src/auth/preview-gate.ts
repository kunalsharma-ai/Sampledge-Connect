import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { PREVIEW_MINUTES, PREVIEW_PRIVATE, PREVIEW_READ_ONLY } from '@sampledge/contracts';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { REDIS } from '../redis/redis.module.js';
import { previewAreasKey, previewKey, type StoredPreview } from './preview.js';

/**
 * What a preview may open: how the app is set up for this person, never what people wrote,
 * recorded, uploaded or planned. Anything not listed here is refused.
 */
const AREAS: { path: string; exact?: boolean; label: string | null }[] = [
  // What the app loads to draw itself (not worth an audit entry of its own).
  { path: '/v1/me', exact: true, label: null },
  { path: '/v1/me/entitlements', label: null },
  { path: '/v1/me/appearance', label: null },
  { path: '/v1/me/icons', label: null },
  { path: '/v1/me/language', label: null },
  { path: '/v1/me/shortcuts', label: null },
  { path: '/v1/me/partner-circle', label: null },
  { path: '/v1/branding', label: null },
  { path: '/v1/system', label: null },
  { path: '/v1/workspace/access', label: null },
  { path: '/v1/file-sharing', label: null },
  { path: '/v1/auth/session-policy', label: 'Sign-in rules' },
  { path: '/v1/users', label: 'People' },
  { path: '/v1/admin', label: 'Settings' },
  { path: '/v1/me/integrations', label: 'Integrations' },
  { path: '/v1/integrations', label: 'Integrations' },
  { path: '/v1/apps', label: 'Apps' },
  { path: '/v1/billing', label: 'Billing' },
  { path: '/v1/analytics', label: 'Analytics' },
  { path: '/v1/storage/me', label: 'Storage' },
];

/** Inside those areas, what is still someone's own: whom they chat with, their file names. */
const PERSONAL = /^\/v1\/(admin\/people\/[^/]+\/chats|storage\/me\/files)(\/|$)/;

const PRIVATE = new AppError(
  'FORBIDDEN',
  'A preview never shows messages, files, calls, calendars or anything else that is private.',
  { reason: PREVIEW_PRIVATE },
);

/** Holds SampConnect's preview to reading what it may, and logs each part that is opened. */
@Injectable()
export class PreviewGate {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly audit: PlatformAudit,
  ) {}

  async check(ctx: TenantContext, method: string, url: string): Promise<void> {
    const path = url.split('?')[0]!.replace(/^\/api(?=\/)/, '');
    if (method === 'POST' && path === '/v1/auth/preview/end') return;
    if (method !== 'GET' && method !== 'HEAD')
      throw new AppError('FORBIDDEN', 'This is a preview: you can look, but not change anything.', {
        reason: PREVIEW_READ_ONLY,
      });
    const area = AREAS.filter(
      (a) => path === a.path || (!a.exact && path.startsWith(`${a.path}/`)),
    );
    if (!area.length || PERSONAL.test(path)) throw PRIVATE;
    const { label } = area[0]!;
    if (!label) return;
    const id = ctx.preview!.id;
    const key = previewAreasKey(id);
    if (!(await this.redis.sadd(key, label))) return;
    await this.redis.expire(key, PREVIEW_MINUTES * 60);
    const raw = await this.redis.get(previewKey(id));
    if (!raw) return;
    const p = JSON.parse(raw) as StoredPreview;
    await this.audit.record({
      ctx: p.by,
      action: 'platform.support_preview_viewed',
      tenantId: p.tenantId,
      target: { type: 'person', id: p.userId, label: `${label}, as ${p.userName}` },
      metadata: { area: label, name: p.userName },
      orgAction: 'tenant.preview_viewed',
    });
  }
}
