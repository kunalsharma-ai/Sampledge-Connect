import { createHash, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { Inject, Injectable } from '@nestjs/common';
import type { Collection, Db } from 'mongodb';
import type { IntegrationValues } from '@sampledge/contracts';
import { z } from 'zod';
import { SocialProviderDirectory, basicAuth } from '../auth/social-providers.js';
import { SOCIAL_PROVIDER_DEF, parseManualProviders } from '../auth/social-settings.js';
import { SocialService } from '../auth/social.service.js';
import { AppError } from '../common/errors.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MONGO_DB } from '../database/database.module.js';
import type { UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { isPrivateAddress } from '../link-previews/safe-fetch.js';
import { MASTER_USER } from './acting-as.js';
import { MasterActing } from './master-acting.service.js';
import type { MasterContext } from './master-operators.js';

const PLATFORM = { tenantId: null };
const ID = SOCIAL_PROVIDER_DEF.id;
const printable = /^[\x21-\x7e]*$/;
const MORE = 'More ways to sign in';

export const OidcSave = z.object({
  baseVersion: z.string().min(1).max(200),
  settings: z.object({
    enabled: z.boolean(),
    issuer: z.string().trim().max(300).url(),
    clientId: z.string().min(1).max(200).regex(printable),
    clientSecret: z.string().min(1).max(500).regex(printable).optional(),
    buttons: z
      .array(
        z.object({
          id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/),
          // Commas separate the buttons where SampConnect keeps them.
          name: z
            .string()
            .trim()
            .min(1)
            .max(40)
            .regex(/^[^\r\n<>",]*$/),
        }),
      )
      .max(12),
    newAccounts: z.enum(['off', 'approval', 'create']),
  }),
});

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const sameIssuer = (a: string | null, b: string) =>
  a?.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/**
 * SampConnect's social sign-in settings for the Master Console: the same record as
 * Console → Social sign-in (docs/master-console.md → Sign-in providers). People keep signing in
 * exactly as docs/social-login.md says; this only reads, saves and checks the connection.
 */
@Injectable()
export class MasterOidc {
  private readonly saved: Collection<{ tenantId: string | null; providerId: string }>;

  constructor(
    private readonly acting: MasterActing,
    private readonly social: SocialService,
    private readonly directory: SocialProviderDirectory,
    private readonly settings: IntegrationSettingsService,
    private readonly db: TenantDb,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    this.saved = mongo.collection('integration_settings');
  }

  private async now() {
    const [eff, views] = await Promise.all([
      this.settings.get(null, ID),
      this.settings.list(PLATFORM),
    ]);
    const v: IntegrationValues = eff?.values ?? {};
    return {
      eff,
      view: views.find((x) => x.provider.id === ID)!,
      issuer: text(v.issuer),
      clientId: eff ? text(v.clientId) : null,
      secret: text(v.clientSecret),
      // Without settings the buttons are typed in the Master Console.
      typed: !eff || v.listSource === 'manual',
      other: text(v.otherLabel),
      values: v,
    };
  }

  async status(ctx: MasterContext) {
    const a = await this.acting.for(ctx);
    const [n, screen, overview, events] = await Promise.all([
      this.now(),
      this.social.publicProviders(),
      a.use(this.social).overview(a.own, false),
      this.db.socialAuthEvents
        .find({ result: { $in: ['success', 'signup', 'failure'] } })
        .sort({ at: -1 })
        .limit(20)
        .toArray(),
    ]);
    const buttons = n.typed
      ? parseManualProviders(String(n.values.manualProviders ?? ''))
      : screen.providers;
    return {
      version: n.view.saved
        ? createHash('sha256').update(n.view.saved.updatedAt).digest('hex').slice(0, 24)
        : '0',
      live:
        screen.enabled && (screen.sampledge || screen.providers.length > 0 || !!screen.otherLabel),
      enabled: !!n.eff?.enabled,
      source: n.eff ? 'saved' : 'none',
      locked: null,
      issuer: n.issuer,
      clientId: n.clientId,
      hasSecret: !!n.secret,
      buttons: buttons.slice(0, 12).map((b) => ({ id: b.id, name: b.name.slice(0, 40) })),
      buttonsFromServer: !n.typed,
      newAccounts: n.eff && n.values.allowSignUp === false ? 'off' : 'create',
      newAccountChoices: [
        {
          value: 'off',
          label: 'Only people who have an account',
          description:
            'One Sampledge account for every application: an account with the same confirmed email is connected at the first sign-in. Somebody without an account is sent to the Sampledge website.',
        },
        {
          value: 'create',
          label: 'Create an account at once',
          description:
            'A free personal account, after the person accepts the terms. Company workspaces are still set up with New client or by signing up.',
        },
      ],
      redirectUris: [overview.redirectUri],
      lastTest: n.view.lastTest
        ? {
            at: n.view.lastTest.testedAt,
            ok: n.view.lastTest.ok,
            message: n.view.lastTest.message.slice(0, 500),
          }
        : null,
      recent: await this.recent(events),
    };
  }

  private async recent(
    events: Awaited<ReturnType<ReturnType<TenantDb['socialAuthEvents']['find']>['toArray']>>,
  ) {
    const users = await this.db.raw
      .collection<UserDoc>('users')
      .find({ _id: { $in: events.flatMap((e) => e.userId ?? []) } }, { projection: { email: 1 } })
      .toArray();
    const email = new Map(users.map((u) => [u._id, u.email]));
    return events.map((e) => ({
      at: e.at.toISOString(),
      email: (e.userId && email.get(e.userId)) || null,
      button: e.provider?.slice(0, 64) ?? null,
      result:
        e.result === 'signup'
          ? 'account-created'
          : e.result === 'success'
            ? 'signed-in'
            : 'refused',
      detail: e.reason?.slice(0, 500) ?? null,
    }));
  }

  /** On a live server: https, and nothing inside SampConnect's own network. */
  private async reachable(issuer: string): Promise<string | null> {
    if (this.cfg.NODE_ENV !== 'production') return null;
    if (!issuer.startsWith('https://')) return 'The address must start with https://';
    try {
      const u = new URL(issuer);
      const found = await lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true });
      return found.some((f) => isPrivateAddress(f.address))
        ? 'This address is inside a private network.'
        : null;
    } catch {
      return 'This address was not found.';
    }
  }

  async save(ctx: MasterContext, body: z.infer<typeof OidcSave>) {
    const answer = async (
      outcome: 'applied' | 'refused' | 'conflict',
      message?: string,
      fields?: Record<string, string>,
    ) => ({ outcome, message, fields, status: await this.status(ctx) });
    const before = await this.status(ctx);
    if (body.baseVersion !== before.version)
      return answer('conflict', 'The sign-in settings were changed in the meantime.');
    const n = await this.now();
    const s = body.settings;
    if (s.newAccounts === 'approval')
      return answer('refused', 'SampConnect has no approval for personal accounts.');
    const moved = !sameIssuer(n.issuer, s.issuer);
    if (!s.clientSecret && (moved || n.clientId !== s.clientId))
      return answer('refused', 'The client secret is needed.', {
        clientSecret: n.secret
          ? 'Enter the secret again, because the server or client ID is different.'
          : 'Enter the client secret.',
      });
    const problem = moved ? await this.reachable(s.issuer) : null;
    if (problem) return answer('refused', problem, { issuer: problem });

    const a = await this.acting.for(ctx);
    const values = {
      issuer: s.issuer,
      clientId: s.clientId,
      allowSignUp: s.newAccounts === 'create',
      // The server of the one Sampledge account (docs/sampledge-account.md).
      sampledge: s.newAccounts === 'off',
      ...(s.clientSecret ? { clientSecret: s.clientSecret } : {}),
      // A list read from the OIDC server is changed there.
      ...(n.typed
        ? {
            listSource: 'manual',
            manualProviders: s.buttons.map((b) => `${b.id}:${b.name}`).join(', '),
            // No buttons means one general button: our own, or the one for the Sampledge account.
            ...(s.newAccounts === 'off'
              ? n.other === MORE
                ? { otherLabel: '' }
                : {}
              : !s.buttons.length && !n.other
                ? { otherLabel: MORE }
                : {}),
          }
        : {}),
    };
    try {
      await this.settings.save(PLATFORM, ID, { enabled: s.enabled, values }, MASTER_USER);
    } catch (e) {
      if (e instanceof AppError && e.status < 500) return answer('refused', e.message);
      throw e;
    }
    await a.audit.record({
      ctx: a.own,
      action: 'platform.integration_saved',
      target: { type: 'integration', id: ID, label: 'Social sign-in' },
      // Names of the fields only: never their values.
      metadata: { enabled: s.enabled, fields: Object.keys(values) },
    });
    return answer('applied');
  }

  async test(ctx: MasterContext) {
    const n = await this.now();
    const answer = async (ok: boolean, message: string) => {
      if (n.view.saved)
        await this.saved.updateOne(
          { ...PLATFORM, providerId: ID },
          {
            $set: {
              lastTest: { ok, message, testedAt: new Date().toISOString(), latencyMs: null },
            },
          },
        );
      return { ok, message, status: await this.status(ctx) };
    };
    if (!n.issuer || !n.clientId) return answer(false, 'Save the settings first.');
    const problem = await this.reachable(n.issuer);
    if (problem) return answer(false, problem);
    try {
      const d = await this.directory.discover(n.issuer, true);
      const keys = (await (await get(d.jwks_uri)).json()) as { keys?: unknown[] };
      if (!keys.keys?.length)
        return answer(false, 'The OIDC server was found, but it shows no signing keys.');
      const { redirectUris } = await this.status(ctx);
      // A made-up code: "no such code" proves that the client ID and secret were accepted.
      const r = await fetch(d.token_endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
          ...(n.secret ? { authorization: basicAuth(n.clientId, n.secret) } : {}),
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: randomBytes(16).toString('hex'),
          redirect_uri: redirectUris[0]!,
          code_verifier: randomBytes(32).toString('base64url'),
          ...(n.secret ? {} : { client_id: n.clientId }),
        }),
        signal: AbortSignal.timeout(6_000),
      });
      const { error } = (await r.json().catch(() => ({}))) as { error?: string };
      if (error === 'invalid_client' || error === 'unauthorized_client' || r.status === 401)
        return answer(false, 'The OIDC server did not accept the client ID or the client secret.');
      if (error !== 'invalid_grant')
        return answer(false, 'The OIDC server was found, but it answered in an unexpected way.');
    } catch (e) {
      // Only SampConnect's own sentences are passed on.
      return answer(
        false,
        e instanceof AppError && !e.message.startsWith('Couldn’t reach')
          ? e.message.slice(0, 500)
          : 'The OIDC server did not answer.',
      );
    }
    const a = await this.acting.for(ctx);
    const { listError } = n.eff?.enabled
      ? await a.use(this.social).overview(a.own, true)
      : { listError: null };
    return answer(
      true,
      listError
        ? 'The OIDC server accepted the client ID and secret, but the list of buttons could not be read from it.'
        : 'The OIDC server accepted the client ID and secret.',
    );
  }
}

const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(5_000) });
