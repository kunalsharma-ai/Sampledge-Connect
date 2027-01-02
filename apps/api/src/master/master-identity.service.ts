import { Inject, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { SampledgeAccounts } from '../auth/sampledge-accounts.service.js';
import { API_PREFIX } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';

const person = { issuer: z.string().min(1).max(300), sub: z.string().min(1).max(255) };
export const IdentityFind = z.object({
  ...person,
  email: z.string().trim().toLowerCase().email().max(254).nullable(),
});
export const IdentityState = z.object({
  ...person,
  active: z.boolean(),
  at: z.iso.datetime().transform((s) => new Date(s)),
});

/** One Sampledge account, for the Master Console (docs/sampledge-account.md). */
@Injectable()
export class MasterIdentity {
  constructor(
    private readonly sampledge: SampledgeAccounts,
    private readonly acting: MasterActing,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** For the manifest. */
  addresses() {
    const web = new URL(this.sampledge.startUrl).origin;
    const api = (this.cfg.PUBLIC_API_URL ?? `${web}${API_PREFIX}`).replace(/\/+$/, '');
    return {
      startUrl: this.sampledge.startUrl,
      backchannelUrl: `${api}/v1/auth/sampledge/backchannel-logout`,
    };
  }

  async find(body: z.infer<typeof IdentityFind>) {
    return {
      accounts: await this.sampledge.find({
        issuer: body.issuer,
        subject: body.sub,
        email: body.email,
      }),
    };
  }

  async state(ctx: MasterContext, body: z.infer<typeof IdentityState>) {
    const r = await this.sampledge.setState(
      { issuer: body.issuer, subject: body.sub },
      body.active,
      body.at,
    );
    if (r.changed) {
      const a = await this.acting.for(ctx);
      const entry = {
        ctx: a.own,
        action: r.active ? 'platform.person_reactivated' : 'platform.person_suspended',
      };
      if (!r.people.length)
        await a.audit.record({
          ...entry,
          target: { type: 'person', id: body.sub, label: 'Sampledge account without an account here' }, // prettier-ignore
        });
      for (const p of r.people)
        await a.audit.record({
          ...entry,
          tenantId: p.tenantId,
          target: { type: 'person', id: p.userId, label: p.name },
        });
    }
    return { ok: true as const, accounts: r.people.length };
  }
}
