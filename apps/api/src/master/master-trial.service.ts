import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Collection, Db } from 'mongodb';
import { z } from 'zod';
import { COMPANY_SIZES, featureModule, featureModuleLabel } from '@sampledge/contracts';
import { SampledgeAccounts } from '../auth/sampledge-accounts.service.js';
import { AppError } from '../common/errors.js';
import { MONGO_DB } from '../database/database.module.js';
import type { BillingPlanDoc, UserDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { FeatureControlService } from '../entitlements/feature-control.service.js';
import { resolveAll, resolveFeature } from '../entitlements/resolve.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { slugify } from '../meetings/booking.service.js';
import { OrgPurgeWorker } from '../platform/org-purge.worker.js';
import { PlatformService } from '../platform/platform.service.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageQuotaService } from '../storage/storage-quota.service.js';
import { StorageService } from '../storage/storage.service.js';
import { MasterActing } from './master-acting.service.js';
import { MasterEmail } from './master-email.service.js';
import type { MasterContext } from './master-operators.js';
import { GB } from './section-words.js';

const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/);
export const TrialSave = z.object({
  baseVersion: z.string().min(1).max(200),
  settings: z.object({
    days: z.number().int().min(1).max(365),
    plan: z.string().min(1).max(200).nullable(),
    features: z.record(key, z.boolean()),
    limits: z.record(key, z.number().nullable()),
  }),
});
export const TrialStart = z.object({
  id: z.string().min(8).max(150),
  company: z.string().trim().min(2).max(120),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().max(40).nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  source: z.string().max(120),
  /** The common registration form, by field key. What SampConnect has a place for is used. */
  answers: z.record(z.string().max(40), z.unknown()).default({}),
  /** They have a Sampledge account, so the email is confirmed and there is no password to choose. */
  identity: z
    .object({ issuer: z.string().min(1).max(300), sub: z.string().min(1).max(255) })
    .optional(),
});

/** What the Master Console chose. Anything absent follows the plan and SampConnect's defaults. */
interface OfferDoc {
  _id: 'trial';
  days?: number;
  planId?: string | null;
  features?: Record<string, boolean>;
  limits?: { users?: number; storageGb?: number | null };
  updatedAt?: Date;
  updatedBy?: string;
}
type Started = { outcome: 'started'; client: { id: string; name: string }; endsAt: string };
interface TrialDoc {
  _id: string;
  startedAt: Date;
  /** The address of the organization being made, so a start that broke off can be cleaned up. */
  slug: string | null;
  result: Started | null;
}

const DAYS = 14;
const USERS = 10;
const MAX_USERS = 100_000;
const MAX_GB = 100_000;
/** A start takes seconds. After this long without an answer, its server stopped halfway. */
const LOST_MS = 2 * 60_000;
/** The Master Console gives up waiting after 10 seconds and asks again. */
const WAIT_MS = 8_000;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wait = () => new AppError('UNAVAILABLE', 'This trial is being started. Ask again shortly.');

/**
 * Free trials asked for on a website (docs/master-console.md → Free trials). The organization is
 * made by the Console's own "New client", so the same rules apply. Public sign-up is untouched.
 */
@Injectable()
export class MasterTrial {
  private readonly log = new Logger('MasterTrial');
  private readonly offers: Collection<OfferDoc>;
  private readonly trials: Collection<TrialDoc>;

  constructor(
    private readonly acting: MasterActing,
    private readonly db: TenantDb,
    private readonly platform: PlatformService,
    private readonly control: FeatureControlService,
    private readonly entitlements: EntitlementsService,
    private readonly storage: StorageService,
    private readonly quota: StorageQuotaService,
    private readonly invitations: InvitationsService,
    private readonly purge: OrgPurgeWorker,
    private readonly sampledge: SampledgeAccounts,
    private readonly email: MasterEmail,
    @Inject(MONGO_DB) mongo: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.offers = mongo.collection<OfferDoc>('master_settings');
    this.trials = mongo.collection<TrialDoc>('master_trials');
  }

  // ─── what a trial includes ────────────────────────────────────────────────

  private plans() {
    return this.db.billingPlans
      .find({ active: true, audience: { $in: ['workspace', null] } } as never)
      .sort({ sortOrder: 1 })
      .limit(100)
      .toArray();
  }

  /** The offer with every gap filled in. */
  private async read(saved?: OfferDoc | null) {
    const [offer, plans, catalogue, defaults] = await Promise.all([
      saved === undefined ? this.offers.findOne({ _id: 'trial' }) : saved,
      this.plans(),
      this.entitlements.catalogue(),
      this.quota.defaults(),
    ]);
    const plan = offer?.planId
      ? (plans.find((p) => p._id === offer.planId) ?? null)
      : (plans.find((p) => p.isDefault) ?? plans[0] ?? null);
    const choices = offer?.features ?? {};
    const layers = {
      plan: plan?.rules ?? {},
      addOns: [],
      platform: [
        Object.fromEntries(
          Object.entries(choices).map(([k, on]) => [
            k,
            { access: on ? 'on' : 'off', limits: [], allow: null },
          ]),
        ),
      ],
      workspace: [],
    };
    const rules = resolveAll(catalogue, layers);
    const usersMax = plan?.limits.seats ?? MAX_USERS;
    return {
      offer,
      plans,
      plan,
      days: offer?.days ?? (plan?.trialDays || DAYS),
      choices,
      // Only what SampConnect's server itself refuses when it is not included.
      features: catalogue
        .filter((f) => f.enforcement === 'server' && f.audiences.includes('workspace'))
        .map((f) => ({
          key: f.key,
          label: f.label,
          group: featureModuleLabel(featureModule(f)),
          included: rules[f.key]!.access === 'on',
          fixed: f.rollout === 'off' || f.rollout === 'locked',
          byPlan: resolveFeature(f, { ...layers, platform: [] }).access === 'on',
          needs: (f.dependsOn ?? []).filter((d) => rules[d] && rules[d].access !== 'on'),
        })),
      users: Math.min(offer?.limits?.users ?? USERS, usersMax),
      usersMax,
      storageGb:
        offer?.limits?.storageGb !== undefined
          ? offer.limits.storageGb
          : defaults.workspaceBytes === null
            ? null
            : Math.round((defaults.workspaceBytes / GB) * 100) / 100,
    };
  }

  private async blocked(plan: BillingPlanDoc | null, chosen: boolean): Promise<string | null> {
    if (!plan)
      return chosen
        ? 'The plan for trials is no longer available. Choose another one.'
        : 'SampConnect has no active plan for organizations yet. Create one first.';
    return this.email.cannotInvite();
  }

  async status() {
    const o = await this.read();
    const shown = {
      blocked: await this.blocked(o.plan, !!o.offer?.planId),
      appliesTo: 'new' as const,
      days: o.days,
      plan: o.plan?._id ?? null,
      plans: o.plans.map((p) => ({ value: p._id, label: p.name })),
      features: o.features.map(({ byPlan: _, needs: __, ...f }) => f),
      limits: [
        { key: 'users', label: 'User places', value: o.users, min: 1, max: o.usersMax, fixed: false }, // prettier-ignore
        { key: 'storageGb', label: 'Storage (GB)', value: o.storageGb, min: 1, max: MAX_GB, fixed: false }, // prettier-ignore
      ],
    };
    const version = createHash('sha256')
      .update(JSON.stringify([shown, o.offer?.updatedAt]))
      .digest('hex')
      .slice(0, 24);
    return { version, ...shown };
  }

  async save(ctx: MasterContext, body: z.infer<typeof TrialSave>) {
    const before = await this.status();
    const answer = async (
      outcome: 'applied' | 'refused' | 'conflict',
      message?: string,
      fields?: Record<string, string>,
    ) => ({ outcome, message, fields, status: await this.status() });
    if (body.baseVersion !== before.version)
      return answer('conflict', 'The trial was changed in the meantime.');

    const n = body.settings;
    const wrong: Record<string, string> = {};
    const now = await this.read();
    const plan = n.plan === null ? now.plan : now.plans.find((p) => p._id === n.plan);
    if (!plan) wrong.plan = 'Choose an active plan for organizations.';
    const { users, storageGb } = n.limits;
    const most = plan?.limits.seats ?? MAX_USERS;
    for (const k of Object.keys(n.limits))
      if (k !== 'users' && k !== 'storageGb') wrong[k] = 'SampConnect has no such limit.';
    if (users !== undefined && !(Number.isInteger(users) && users! >= 1 && users! <= most))
      wrong.users = `Enter a whole number from 1 to ${most}.`;
    if (storageGb != null && !(storageGb >= 1 && storageGb <= MAX_GB))
      wrong.storageGb = `Enter 1 to ${MAX_GB} GB, or leave it empty for no limit.`;

    // Worked out on the new plan, so a choice that equals the plan follows the plan from then on.
    const next: OfferDoc = {
      _id: 'trial',
      days: n.days,
      planId: plan?._id ?? null,
      features: { ...now.choices, ...n.features },
      limits: {
        ...now.offer?.limits,
        ...(typeof users === 'number' ? { users } : {}),
        ...(storageGb !== undefined ? { storageGb } : {}),
      },
    };
    const then = await this.read(next);
    const byKey = new Map(then.features.map((f) => [f.key, f]));
    const labels = new Map(then.features.map((f) => [f.key, f.label]));
    for (const [k, on] of Object.entries(n.features)) {
      const f = byKey.get(k);
      if (!f) wrong[k] = 'SampConnect has no such feature.';
      else if (f.fixed && on !== f.included)
        wrong[k] = 'Switched off for everybody under Features.';
      else if (on && !f.included)
        wrong[k] =
          `Needs ${f.needs.map((d) => labels.get(d) ?? d).join(' and ') || 'another feature'}.`;
    }
    if (Object.keys(wrong).length) return answer('refused', 'Some of these can’t be saved.', wrong);
    for (const f of then.features)
      if (next.features![f.key] === f.byPlan) delete next.features![f.key];

    const { _id, ...set } = { ...next, updatedAt: new Date(), updatedBy: ctx.actor.name };
    // The same record the version was worked out from, or somebody else was quicker.
    const same = { _id, updatedAt: now.offer?.updatedAt ?? { $exists: false } };
    const saved = await this.offers
      .updateOne(same as never, { $set: set }, { upsert: !now.offer })
      .catch((e: { code?: number }) => {
        if (e.code === 11000) return null;
        throw e;
      });
    if (!saved || (!saved.matchedCount && !saved.upsertedCount))
      return answer('conflict', 'The trial was changed in the meantime.');

    const after = await this.status();
    const a = await this.acting.for(ctx);
    const words = (s: typeof after) => ({
      days: s.days,
      plan: s.plans.find((p) => p.value === s.plan)?.label ?? null,
      users: s.limits[0]!.value,
      storageGb: s.limits[1]!.value,
    });
    const switched = (to: boolean) =>
      after.features
        .filter((f, i) => f.included === to && before.features[i]?.included === !to)
        .map((f) => f.label);
    await a.audit.record({
      ctx: a.own,
      action: 'platform.plan_trial_offer_changed',
      target: { type: 'plan', id: after.plan ?? '', label: 'Free trials from the website' },
      metadata: {
        ...words(after),
        before: words(before),
        featuresAdded: switched(true),
        featuresRemoved: switched(false),
      },
    });
    return { outcome: 'applied' as const, status: after };
  }

  // ─── starting one ─────────────────────────────────────────────────────────

  /** Whoever gets this starts the trial; anyone else gets the answer, or has to ask again. */
  private async claim(id: string, email: string): Promise<Started | null> {
    const until = Date.now() + WAIT_MS;
    for (;;) {
      const mine = await this.trials
        .insertOne({ _id: id, startedAt: new Date(), slug: null, result: null })
        .then(
          () => true,
          (e: { code?: number }) => {
            if (e.code === 11000) return false;
            throw e;
          },
        );
      if (mine) return null;
      const d = await this.trials.findOne({ _id: id });
      if (d?.result) return d.result;
      if (d && d.startedAt < new Date(Date.now() - LOST_MS)) {
        const taken = await this.trials.findOneAndUpdate(
          { _id: id, result: null, startedAt: d.startedAt },
          { $set: { startedAt: new Date() } },
          { returnDocument: 'before' },
        );
        if (taken) {
          const made = await this.leftover(taken, email);
          // It broke off after the invitation: the trial is there, only its answer was lost.
          if (made?.invited) return this.finish(id, made.tenantId);
          if (made) await this.undo(made.tenantId, taken.slug!);
          return null;
        }
      }
      if (Date.now() > until) throw wait();
      await pause(300);
    }
  }

  /** What an earlier start with this id left behind, recognised by address, time and who it is for. */
  private async leftover(d: Pick<TrialDoc, 'slug' | 'startedAt'>, email: string) {
    if (!d.slug) return null;
    const t = await this.db.tenants.findOne({ slug: d.slug, createdAt: { $gte: d.startedAt } });
    // With another owner it is somebody else's, who took the address in that very moment.
    if (!t || !(await this.db.for(t._id).users.findOne({ email }))) return null;
    const invitation = await this.db.raw
      .collection<{ tenantId: string; lastSentAt: Date | null }>('account_invitations')
      .findOne({ tenantId: t._id });
    return { tenantId: t._id, invited: !!invitation?.lastSentAt };
  }

  /** Nothing of an organization that was made seconds ago stays when a later step fails. */
  private async undo(tenantId: string, slug: string) {
    await this.purge.erase(tenantId);
    this.log.warn(`Removed ${slug} again: its free trial could not be set up completely`);
  }

  private async finish(id: string, tenantId: string): Promise<Started> {
    const [t, sub] = await Promise.all([
      this.db.tenants.findOne({ _id: tenantId }),
      this.db.for(tenantId).billing_subscriptions.findOne({}),
    ]);
    const result: Started = {
      outcome: 'started',
      client: { id: tenantId, name: t!.name },
      endsAt: sub!.currentPeriodEnd!.toISOString(),
    };
    await this.trials.updateOne({ _id: id }, { $set: { result } });
    return result;
  }

  private async freeSlug(company: string) {
    const base = slugify(company)
      .slice(0, 36)
      .replace(/^-+|-+$/g, '');
    // A name in another script has nothing to make an address of.
    const first =
      /[a-z0-9]{2}/i.test(company) && base.length >= 3 ? base : `team-${randomUUID().slice(0, 6)}`;
    const taken = await this.db.tenants.findOne({ slug: first }, { projection: { _id: 1 } });
    return taken ? `${first}-${randomUUID().slice(0, 6)}` : first;
  }

  async start(ctx: MasterContext, req: z.infer<typeof TrialStart>) {
    const before = await this.claim(req.id, req.email);
    if (before) return before;
    // Two requests for one address at the same moment must not both find it free.
    const lock = `master:trial:${createHash('sha256').update(req.email).digest('hex')}`;
    let slug: string | null = null;
    let locked = false;
    const began = new Date();
    try {
      locked = (await this.redis.set(lock, req.id, 'PX', LOST_MS, 'NX')) === 'OK';
      if (!locked) throw wait();
      const known = await this.db.raw
        .collection<UserDoc>('users')
        .findOne({ email: req.email }, { projection: { _id: 1 } });
      if (known) {
        await this.trials.deleteOne({ _id: req.id });
        return { outcome: 'exists' as const, message: 'This email already has an account.' };
      }
      if (req.identity) {
        await this.sampledge.assertIssuer(req.identity.issuer);
        await this.sampledge.assertActive({
          issuer: req.identity.issuer,
          subject: req.identity.sub,
        });
      }
      const o = await this.read();
      const blocked = await this.blocked(o.plan, !!o.offer?.planId);
      if (blocked) throw new AppError('CONFLICT', blocked);

      slug = await this.freeSlug(req.company);
      await this.trials.updateOne({ _id: req.id }, { $set: { slug } });
      const tenantId = await this.make(ctx, req, slug, o);
      return await this.finish(req.id, tenantId);
    } catch (e) {
      const made = await this.leftover({ startedAt: began, slug }, req.email);
      if (made?.invited) return this.finish(req.id, made.tenantId);
      if (made) await this.undo(made.tenantId, slug!);
      await this.trials.deleteOne({ _id: req.id });
      if (e instanceof AppError && e.status < 500 && e.status !== 429)
        return { outcome: 'refused' as const, message: e.message.slice(0, 500) };
      throw e;
    } finally {
      if (locked) await this.redis.del(lock).catch(() => undefined);
    }
  }

  /** The organization, then what differs from its plan, and the invitation last of all. */
  private async make(
    ctx: MasterContext,
    req: z.infer<typeof TrialStart>,
    slug: string,
    o: Awaited<ReturnType<MasterTrial['read']>>,
  ): Promise<string> {
    const a = await this.acting.for(ctx, { unnamed: true });
    // The form can change any day, so an answer that does not fit is left out, never refused.
    const said = (k: string, max: number) => {
      const v = req.answers[k];
      return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;
    };
    const size = said('companySize', 20)?.replace('1001+', '1000+');
    const made = await a.use(this.platform).createClient(
      a.own,
      {
        company: {
          name: req.company,
          slug,
          country: req.country,
          website: said('website', 200),
          industry: said('industry', 80),
          size: COMPANY_SIZES.find((x) => x === size) ?? null,
          notes: `Free trial, asked for on ${req.source}`,
        },
        owner: {
          name: req.name,
          email: req.email,
          phone: req.phone && req.phone.length <= 32 ? req.phone : null,
          title: said('designation', 120),
        },
        plan: { planId: o.plan!._id, seats: o.users, interval: 'month', trialDays: o.days },
        sendInvite: false,
      },
      null,
    );
    const tenantId = made.org.tenantId;
    for (const on of [true, false]) {
      const keys = Object.keys(o.choices).filter((k) => o.choices[k] === on);
      if (keys.length)
        await a.use(this.control).bulk(
          a.own,
          {
            keys,
            target: { kind: 'clients', ids: [tenantId] },
            access: on ? 'on' : 'off',
            note: 'What a free trial includes',
          },
          null,
        );
    }
    const gb = o.offer?.limits?.storageGb;
    if (gb !== undefined)
      await this.storage.setCapacity(
        tenantId,
        { capacityBytes: gb === null ? null : Math.round(gb * GB) },
        a.own.userId,
      );
    await a.audit.record({
      ctx: a.own,
      action: 'platform.org_trial_started',
      tenantId,
      target: { type: 'tenant', id: tenantId, label: req.company },
      metadata: {
        source: req.source,
        plan: o.plan!.name,
        days: o.days,
        seats: o.users,
        storageGb: o.storageGb,
      },
    });
    const { userId } = (await this.db.for(tenantId).memberships.findOne({ role: 'owner' }))!;
    const invitation = {
      tenantId,
      userId,
      invitedBy: { userId: null, name: 'The SampConnect team' },
    };
    if (!req.identity) await this.invitations.create(invitation);
    else {
      await this.sampledge.link(
        tenantId,
        userId,
        { issuer: req.identity.issuer, subject: req.identity.sub, email: req.email },
        'trial',
        { ip: null, userAgent: null },
      );
      await this.db.for(tenantId).users.updateOne(
        { _id: userId },
        {
          $set: {
            passwordUnset: true,
            pendingInvite: false,
            mustChangePassword: false,
            emailVerifiedAt: new Date(),
          },
        },
      );
      await this.invitations.welcome({ ...invitation, link: this.sampledge.startUrl });
    }
    return tenantId;
  }
}
