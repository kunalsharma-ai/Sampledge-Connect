import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_SITE_SETTINGS,
  SaveSiteSettingsSchema,
  SiteSettingsSchema,
  type SiteAdmin,
  type SiteLive,
  type SiteSettings,
} from '@sampledge/contracts';
import { HelpService } from '../business/tickets/help.service.js';
import { WebchatService } from '../business/support/webchat.service.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { PlatformSettingDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';

const TTL_MS = 10_000;
type Row = Pick<PlatformSettingDoc, 'site' | 'updatedAt' | 'updatedBy'> | null;

/** Settings of the public website (docs/public-site.md → Settings). */
@Injectable()
export class SiteService {
  private cache: { at: number; live: Promise<SiteLive> } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly chats: WebchatService,
    private readonly help: HelpService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** What everybody may read. Other servers follow within seconds. */
  live(): Promise<SiteLive> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.live;
    const live = this.row().then((r) => this.view(r));
    this.cache = { at: Date.now(), live };
    live.catch(() => (this.cache = null));
    return live;
  }

  async admin(ctx: TenantContext, ip: string): Promise<SiteAdmin> {
    await this.admins.assert(ctx, 'integrations.manage');
    return this.adminView(await this.row(), ip);
  }

  async save(ctx: TenantContext, body: unknown, ip: string): Promise<SiteAdmin> {
    await this.admins.assert(ctx, 'integrations.manage');
    const { rev, settings } = parse(SaveSiteSettingsSchema, body);
    const before = this.view(await this.row()).settings;
    const row = {
      site: { rev: rev + 1, settings },
      updatedAt: new Date(),
      updatedBy: ctx.userId,
    };
    const mine = { _id: 'site' as const };
    const done = rev
      ? (await this.db.platformSettings.updateOne({ ...mine, 'site.rev': rev }, { $set: row })).matchedCount // prettier-ignore
      : await this.db.platformSettings.insertOne({ ...mine, ...row } as PlatformSettingDoc).then(
          () => 1,
          (e: { code?: number }) => {
            if (e.code === 11000) return 0;
            throw e;
          },
        );
    if (!done)
      throw new AppError('CONFLICT', 'Somebody else changed the website. Load the page again first', { reason: 'site_changed' }); // prettier-ignore
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.site_settings_changed',
      metadata: { fields: changes(before, settings) },
      ip,
    });
    return this.adminView(row, ip);
  }

  private row(): Promise<Row> {
    return this.db.platformSettings.findOne(
      { _id: 'site' },
      { projection: { site: 1, updatedAt: 1, updatedBy: 1 } },
    );
  }

  private view(row: Row): SiteLive {
    const r = SiteSettingsSchema.safeParse(row?.site?.settings ?? {});
    return {
      settings: r.success ? r.data : DEFAULT_SITE_SETTINGS,
      origin: this.cfg.PUBLIC_WEB_URL ? new URL(this.cfg.PUBLIC_WEB_URL).origin : '',
    };
  }

  private async adminView(row: Row, ip: string): Promise<SiteAdmin> {
    const live = this.view(row);
    const { chatKey, desk } = live.settings.support;
    const by = row?.updatedBy;
    const [chat, page, who] = await Promise.all([
      chatKey ? this.chats.config(chatKey, ip).then((c) => c.businessName, gone) : null,
      desk ? this.help.page(desk, ip).then((p) => p.business.name, gone) : null,
      by ? this.db.raw.collection<{ _id: string; displayName: string }>('users').findOne({ _id: by }, { projection: { displayName: 1 } }) : null, // prettier-ignore
    ]);
    return {
      ...live,
      rev: row?.site?.rev ?? 0,
      savedAt: row?.updatedAt.toISOString() ?? null,
      savedBy: who?.displayName ?? null,
      chat: chatKey ? { ok: !!chat, name: chat } : null,
      desk: desk ? { ok: !!page, name: page } : null,
    };
  }
}

const gone = () => null;

/** One line in the audit log for every part that changed. */
function changes(a: SiteSettings, b: SiteSettings) {
  const flat = (s: SiteSettings) =>
    Object.entries(s).flatMap(([part, of]) =>
      Object.entries(of).map(([k, v]) => [`${part}.${k}`, v] as const),
    );
  const old = new Map<string, unknown>(flat(a));
  const now = new Map<string, unknown>(flat(b));
  return [...new Set([...old.keys(), ...now.keys()])]
    .filter((k) => JSON.stringify(old.get(k)) !== JSON.stringify(now.get(k)))
    .map((k) => ({ field: k, label: k, before: cut(old.get(k)), after: cut(now.get(k)) }));
}
const cut = (v: unknown) =>
  v === undefined ? null : (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 300);
