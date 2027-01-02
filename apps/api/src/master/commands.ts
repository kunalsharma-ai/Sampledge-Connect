import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  FEATURE_ACCESS_INFO,
  FEATURE_ROLLOUT_INFO,
  PLAN_LOCK_MODE_LABEL,
  PLATFORM_ROLE_INFO,
  VOICE_PRIORITY_LABELS,
  VOICE_STATUS_LABELS,
  type OwnerInvite,
  type PlanExpiryRules,
} from '@sampledge/contracts';
import { BillingService } from '../billing/billing.service.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsAdminService } from '../entitlements/entitlements-admin.service.js';
import { FeatureControlService } from '../entitlements/feature-control.service.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';
import { ConsoleControlController } from '../platform/console-control.controller.js';
import { ConsoleOrgService } from '../platform/console-org.service.js';
import { ownerInvite } from '../platform/owner-invite.js';
import { PlatformAdminsService } from '../platform/platform-admins.service.js';
import { PlatformControlService } from '../platform/platform-control.service.js';
import { PlatformService } from '../platform/platform.service.js';
import { MaintenanceService } from '../system/maintenance.service.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import { VoiceDeskService } from '../voice/voice-desk.service.js';
import { AccountManagementService } from '../workspace-admins/account-management.service.js';
import {
  NOTE,
  WHY,
  area,
  choice,
  date,
  from,
  number,
  raw,
  text,
  yesNo,
  type Field,
  type Params,
  type Scalar,
} from './fields.js';

type Class<T> = abstract new (...args: never[]) => T;
export interface Run {
  /** One of the Console's own services, acting for this request. */
  use: <T extends object>(type: Class<T>) => T;
  ctx: TenantContext;
  /** The record, or '' for a command without one. */
  id: string;
  /** What the Master Console sent, checked against `fields`. Empty inputs are left out. */
  p: Params;
  /** What the record shows now. */
  now: Params;
  /** The command's id, for services that want one of their own. */
  once: string;
}
export interface Command {
  type: string;
  label: string;
  description?: string;
  scope: string;
  target: string | null;
  list?: string;
  fields?: Field[];
  sensitive?: boolean;
  /** Whether it makes sense for a record now. */
  when?: (now: Params) => boolean;
  /** Its text goes to a client: written as "The SampConnect team", not under a person's name. */
  unnamed?: boolean;
  /** What changes besides the inputs: [field, label, before, after]. */
  effect?: (now: Params, p: Params) => [string, string, Scalar, Scalar][];
  warn?: (now: Params, p: Params) => string[];
  /** The Console's own service makes the change and checks it. A text is shown as the result. */
  run: (r: Run) => Promise<unknown>;
}

const str = (v: Scalar | undefined) => (typeof v === 'string' ? v : '');
/** The end of a chosen day. */
const moment = (time: string) => (day: Scalar | undefined, now?: Scalar) =>
  // The form has days only: a day that was not changed keeps the time it had.
  !day ? null : str(now).startsWith(str(day)) ? str(now) : `${str(day)}T${time}Z`;
const start = moment('00:00:00.000');
const end = moment('23:59:59.000');
const cents = (v: Scalar | undefined) => (typeof v === 'number' ? Math.round(v * 100) : null);
const becomes = (to: string) => (now: Params) =>
  [['status', 'Status', now.status ?? null, to]] as [string, string, Scalar, Scalar][];
const is =
  (...states: string[]) =>
  (now: Params) =>
    states.includes(str(now.status));

const ROLES = Object.fromEntries(
  Object.entries(PLATFORM_ROLE_INFO).map(([k, v]) => [k, v.label]),
) as Record<keyof typeof PLATFORM_ROLE_INFO, string>;
const ROLLOUTS = Object.fromEntries(
  Object.entries(FEATURE_ROLLOUT_INFO).map(([k, v]) => [k, v.label]),
) as Record<keyof typeof FEATURE_ROLLOUT_INFO, string>;
const ACCESS = Object.fromEntries(
  Object.entries(FEATURE_ACCESS_INFO).map(([k, v]) => [k, v.label]),
) as Record<keyof typeof FEATURE_ACCESS_INFO, string>;
const INTERVALS = { month: 'Monthly', year: 'Yearly' };
const SUBSCRIPTION = { active: 'Active', trialing: 'Trial', past_due: 'Past due', canceled: 'Ended' }; // prettier-ignore
const AUDIENCES = { everyone: 'Everyone', work: ANNOUNCEMENT_AUDIENCE_LABELS.work, personal: ANNOUNCEMENT_AUDIENCE_LABELS.personal }; // prettier-ignore
const TONES = { info: 'Information', success: 'Good news', warning: 'Warning' };
const ORG_ROLE = { member: 'Member', admin: 'Admin', super_admin: 'Super Admin' };
const COPYING = { on: 'Only messages can be copied', off: 'Everything can be copied' };

const invited = (i: Pick<OwnerInvite, 'emailed' | 'failureReason'>, email: string) =>
  i.emailed
    ? `The invitation was emailed to ${email}.`
    : `The invitation email has not gone out yet${i.failureReason ? `: ${i.failureReason}` : ''}. The link to pass on by hand is in SampConnect's own Console.`;
const needsEnd = (p: Params) =>
  raw(SUBSCRIPTION, p.status ?? null) === 'trialing' && !p.endsOn
    ? ['Without an end date this trial never ends by itself.']
    : [];

const WHO = 'clients.write';
const PAY = 'subscriptions.write';
const PEOPLE = 'users.write';
const ADMINS = 'admins.write';
const PLANS = 'plans.write';
const FEATURES = 'features.write';
const DESK = 'tickets.write';
const SET = 'settings.write';

const COMPANY = [
  text('legalName', 'Legal name', { from: 'legalName' }),
  text('industry', 'Industry', { from: 'industry' }),
  text('country', 'Country', { help: 'Two letters, such as IN', from: 'country' }),
  text('website', 'Website', { from: 'website' }),
  area('address', 'Address', { from: 'postalAddress' }),
  text('taxId', 'Tax number', { from: 'taxId' }),
  area('notes', 'Notes', { help: 'Only the SampConnect team sees these', from: 'notes' }),
];
const planFields = [
  text('name', 'Plan name', { required: true, from: 'name' }),
  area('description', 'Description', { from: 'description' }),
  text('currency', 'Currency', { required: true, help: 'Three letters, such as INR', from: 'currency' }), // prettier-ignore
  number('monthlyPrice', 'Price per user, monthly', { required: true, min: 0, from: 'monthlyPrice' }), // prettier-ignore
  number('yearlyPrice', 'Price per user, yearly', { help: 'Leave empty for no yearly price', min: 0, from: 'yearlyPrice' }), // prettier-ignore
  number('seats', 'Users included', { help: 'Leave empty for no limit', min: 1, from: 'seats' }),
  number('storageGb', 'Storage (GB)', { help: 'Leave empty for no limit', min: 1, from: 'storageGb' }), // prettier-ignore
  number('recordingHours', 'Recording hours', { help: 'Leave empty for no limit', min: 1, from: 'recordingHours' }), // prettier-ignore
  number('trialDays', 'Trial days', { min: 0, max: 365, from: 'trialDays' }),
  area('features', 'Selling points', { help: 'One on each line', from: 'features' }),
  yesNo('public', 'Shown to clients', { from: 'public' }),
  yesNo('active', 'Can be chosen', { from: 'active' }),
];
const planBody = (p: Params, now: Params = {}) => ({
  name: p.name,
  description: str(p.description),
  currency: str(p.currency).toLowerCase(),
  monthlyPerSeat: cents(p.monthlyPrice),
  yearlyPerSeat: cents(p.yearlyPrice),
  limits: {
    seats: p.seats ?? null,
    storageGb: p.storageGb ?? null,
    recordingHours: p.recordingHours ?? null,
  },
  features: str(p.features)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean),
  trialDays: p.trialDays ?? 0,
  public: p.public ?? false,
  active: p.active ?? false,
  sortOrder: now.sortOrder ?? 0,
});
const noticeFields = [
  text('title', 'Title', { required: true, from: 'title' }),
  area('text', 'Text', { from: 'text' }),
  choice('tone', 'Kind', TONES, { required: true, from: 'tone' }),
  choice('audience', 'For', AUDIENCES, { required: true, from: 'audience' }),
  text('link', 'Read more link', { help: 'A full https:// address', from: 'link' }),
  date('startsOn', 'From', { help: 'Leave empty to start straight away', from: 'startDay' }),
  date('endsOn', 'Until', { help: 'Leave empty to show it until it is deleted', from: 'endDay' }),
  yesNo('dismissible', 'People can close it', { from: 'dismissible' }),
];
const noticeBody = (p: Params, now: Params = {}) => ({
  title: p.title,
  text: str(p.text),
  tone: raw(TONES, p.tone ?? null),
  link: p.link ?? null,
  audience: raw(AUDIENCES, p.audience ?? null),
  tenantIds: [],
  planIds: [],
  startsAt: start(p.startsOn, now.startsAt),
  endsAt: end(p.endsOn, now.endsAt),
  dismissible: p.dismissible ?? false,
});

/** People of an organization are "<organization>:<person>". */
const person = (id: string) => id.split(':') as [string, string];
const account = (
  type: string,
  label: string,
  action: string,
  c: Partial<Command> & { body?: (r: Run) => object } = {},
): Command => ({
  type: `user.${type}`,
  label,
  scope: PEOPLE,
  target: 'users',
  fields: [NOTE],
  ...c,
  run: (r) => {
    const [tenantId, userId] = person(r.id);
    return r
      .use(AccountManagementService)
      .act({ kind: 'console', ctx: r.ctx, ip: null }, tenantId, userId, {
        action,
        reason: str(r.p.reason),
        ...c.body?.(r),
      });
  },
});
/** A command on an organization whose service takes (ctx, id, body, ip). */
const org = (
  type: string,
  label: string,
  method: 'suspend' | 'reactivate' | 'archive' | 'reinstate' | 'lockdown',
  c: Partial<Command> = {},
): Command => ({
  type: `organisation.${type}`,
  label,
  scope: WHO,
  target: 'organisations',
  fields: [WHY],
  ...c,
  run: (r) =>
    r
      .use(PlatformService)
      [method](r.ctx, r.id, { clientActionId: r.once, ...r.p, reason: str(r.p.reason) }, null),
});
const subscription = (
  type: string,
  label: string,
  action: string,
  c: Partial<Command> = {},
): Command => ({
  type: `subscription.${type}`,
  label,
  scope: PAY,
  target: 'organisations',
  fields: [NOTE],
  ...c,
  run: (r) =>
    r
      .use(ConsoleOrgService)
      .subscription(r.ctx, r.id, { action, ...r.p, reason: str(r.p.reason) }, null),
});
const expiry = (
  type: string,
  label: string,
  c: Omit<Command, 'type' | 'label' | 'scope' | 'target'>,
): Command => ({ type: `expiry.${type}`, label, scope: PAY, target: 'plan-expiry', ...c });
const setting = (
  id: string,
  label: string,
  c: Omit<Command, 'type' | 'label' | 'scope' | 'target' | 'when'>,
): Command => ({
  type: `setting.${id}`,
  label,
  scope: SET,
  target: 'settings',
  when: (now) => now.key === id,
  ...c,
});
const desk = (r: Run) => ({ scope: 'platform', ctx: r.ctx, manage: false }) as const;
const hasPlan = (now: Params) => is('Active', 'Suspended', 'Locked')(now) && !!now.plan;

/**
 * Every change the Master Console can make. Each calls the service behind the same button of the
 * SampConnect Console, which checks the input and the rules; nothing is decided here.
 */
export const COMMANDS: Command[] = [
  // ── Organizations ─────────────────────────────────────────────────────────
  {
    type: 'organisation.create',
    label: 'New client',
    description: 'Creates the organization and emails its first Super Admin an invitation.',
    scope: WHO,
    target: null,
    list: 'organisations',
    unnamed: true,
    fields: [
      text('name', 'Organization', { required: true }),
      text('slug', 'Address', { required: true, help: 'Short name for signing in, such as acme-research' }), // prettier-ignore
      text('ownerName', 'Contact person', { required: true }),
      text('ownerEmail', 'Their email', { required: true, help: 'The invitation goes here' }),
      text('ownerPhone', 'Their phone'),
      from('plans', 'planId', 'Plan', { help: 'Leave empty to choose one later' }),
      number('seats', 'User places', { required: true, min: 1, max: 100_000 }),
      choice('interval', 'Billed', INTERVALS),
      number('trialDays', 'Free trial, days', { min: 0, max: 365 }),
      ...COMPANY.map(({ from: _, ...f }) => f),
    ],
    run: async ({ use, ctx, p }) => {
      // The service finds this out by writing, which a preview doesn't do.
      const slug = str(p.slug).trim().toLowerCase();
      if (await use(TenantDb).tenants.findOne({ slug }, { projection: { _id: 1 } }))
        throw new AppError('CONFLICT', 'That workspace URL is already taken');
      const made = await use(PlatformService).createClient(
        ctx,
        {
          company: { ...p, name: p.name, slug: p.slug },
          owner: { name: p.ownerName, email: p.ownerEmail, phone: p.ownerPhone },
          plan: {
            planId: p.planId ?? null,
            seats: p.seats,
            interval: raw(INTERVALS, p.interval ?? null),
            trialDays: p.trialDays,
          },
        },
        null,
      );
      return invited(made.invite, str(p.ownerEmail));
    },
  },
  {
    type: 'organisation.invite',
    label: 'Send the invitation again',
    description: 'The first Super Admin gets a new link. The old one stops working.',
    scope: WHO,
    target: 'organisations',
    when: is('Active'),
    unnamed: true,
    run: async ({ use, ctx, id }) =>
      invited(await use(PlatformService).resendOwnerInvite(ctx, id, null), 'the first Super Admin'),
  },
  {
    type: 'organisation.update',
    label: 'Edit details',
    scope: WHO,
    target: 'organisations',
    fields: [text('name', 'Organization', { required: true, from: 'name' }), ...COMPANY],
    run: ({ use, ctx, id, p }) =>
      use(PlatformService).updateClient(
        ctx,
        id,
        { ...Object.fromEntries(COMPANY.map((f) => [f.key, p[f.key] ?? null])), name: p.name },
        null,
      ),
  },
  org('suspend', 'Suspend', 'suspend', {
    description: 'Everyone in it is signed out and can’t sign in. Nothing is deleted.',
    sensitive: true,
    when: is('Active'),
    effect: becomes('Suspended'),
  }),
  org('reactivate', 'Reactivate', 'reactivate', {
    fields: [NOTE],
    when: is('Suspended'),
    effect: becomes('Active'),
  }),
  org('lockdown', 'Emergency lockdown', 'lockdown', {
    description: 'Signs everyone out at once and blocks sign-in until the lockdown is ended.',
    sensitive: true,
    fields: [WHY, yesNo('requireNewPasswords', 'Everyone chooses a new password afterwards')],
    when: is('Active', 'Suspended'),
    effect: becomes('Locked'),
  }),
  org('reinstate', 'End the lockdown or termination', 'reinstate', {
    fields: [NOTE],
    when: is('Locked', 'Terminated'),
    effect: becomes('Active'),
  }),
  {
    type: 'organisation.terminate',
    label: 'Terminate',
    description: 'Ends the client’s access and subscription. Records are kept.',
    scope: WHO,
    target: 'organisations',
    sensitive: true,
    fields: [
      text('confirmSlug', 'Type the organization’s address to confirm', { required: true }),
      WHY,
    ],
    when: is('Active', 'Suspended', 'Locked'),
    effect: becomes('Terminated'),
    run: ({ use, ctx, id, p }) => use(PlatformService).terminate(ctx, id, p, null),
  },
  org('archive', 'Move to the archive', 'archive', {
    description: 'Nobody can sign in, everything is kept, and it can be restored.',
    sensitive: true,
    fields: [NOTE],
    effect: becomes('Archived'),
  }),
  {
    type: 'organisation.restore',
    label: 'Restore',
    scope: WHO,
    target: 'archived-organisations',
    run: ({ use, ctx, id }) => use(PlatformService).restore(ctx, id, null),
    effect: () => [['archive', 'Archive', 'In the archive', 'Restored']],
  },

  // ── Subscriptions ─────────────────────────────────────────────────────────
  {
    type: 'subscription.change',
    label: 'Change plan',
    description: 'For clients that pay by invoice or bank transfer.',
    scope: PAY,
    target: 'organisations',
    when: is('Active', 'Suspended', 'Locked'),
    fields: [
      from('plans', 'planId', 'Plan', { required: true }),
      choice('status', 'Subscription', SUBSCRIPTION, { required: true, from: 'subscription' }),
      number('seats', 'User places', { required: true, min: 1, max: 100_000, from: 'seats' }),
      choice('interval', 'Billed', INTERVALS, { from: 'interval' }),
      date('endsOn', 'Ends on', { help: 'Leave empty for no end date', from: 'endDay' }),
    ],
    warn: (_, p) => needsEnd(p),
    run: ({ use, ctx, id, p, now }) =>
      use(BillingService).assign(ctx, id, {
        planId: p.planId,
        status: raw(SUBSCRIPTION, p.status ?? null),
        seats: p.seats,
        interval: raw(INTERVALS, p.interval ?? null),
        currentPeriodEnd: end(p.endsOn, now.endsOn),
      }),
  },
  subscription('extend', 'Extend the period', 'extend', {
    fields: [number('days', 'Days', { required: true, min: 1, max: 3650 }), NOTE],
    when: hasPlan,
  }),
  subscription('renew', 'Renew for one period', 'renew', { when: hasPlan }),
  subscription('trial', 'Start a trial', 'trial', {
    fields: [
      from('plans', 'planId', 'Plan', { required: true }),
      number('days', 'Days', { required: true, min: 1, max: 365 }),
      NOTE,
    ],
    when: is('Active'),
  }),
  subscription('suspend', 'Suspend the subscription', 'suspend', {
    sensitive: true,
    fields: [WHY],
    when: (now) => hasPlan(now) && now.subscription !== 'Suspended',
    effect: (now) => [['subscription', 'Subscription', now.subscription ?? null, 'Suspended']],
  }),
  subscription('resume', 'Resume the subscription', 'resume', {
    when: (now) => now.subscription === 'Suspended',
  }),
  subscription('terminate', 'End the subscription', 'terminate', {
    sensitive: true,
    fields: [WHY],
    when: hasPlan,
    effect: (now) => [['subscription', 'Subscription', now.subscription ?? null, 'Ended']],
  }),
  expiry('extend', 'Give more time', {
    description: 'Moves the end date for now. The plan itself stays as it is.',
    fields: [date('until', 'Until', { required: true })],
    effect: (now, p) => [['endsOn', 'Ends on', now.endsOn ?? null, end(p.until)]],
    run: ({ use, ctx, id, p }) =>
      use(PlanExpiryService).extend(ctx, id, { until: end(p.until) }, null),
  }),
  expiry('renew', 'Renew', {
    fields: [date('endsAt', 'New end date', { required: true })],
    effect: (now, p) => [['endsOn', 'Ends on', now.endsOn ?? null, end(p.endsAt)]],
    run: ({ use, ctx, id, p }) =>
      use(PlanExpiryService).renew(ctx, id, { endsAt: end(p.endsAt) }, null),
  }),
  expiry('unlock', 'Unlock for a while', {
    fields: [date('until', 'Until', { required: true })],
    when: (now) => now.stage === 'Locked' || now.stage === 'Grace period',
    run: ({ use, ctx, id, p }) =>
      use(PlanExpiryService).unlock(ctx, id, { until: end(p.until) }, null),
  }),
  expiry('message', 'Send a message about the plan', {
    description: 'Goes to the client’s admins in SampConnect and by email.',
    unnamed: true,
    fields: [area('text', 'Message', { required: true })],
    run: ({ use, ctx, id, p }) => use(PlanExpiryService).message(ctx, id, p, null),
  }),

  // ── Users ─────────────────────────────────────────────────────────────────
  {
    type: 'user.create',
    label: 'Add a person',
    description: 'They get an email to choose their own password.',
    scope: PEOPLE,
    target: null,
    list: 'users',
    unnamed: true,
    fields: [
      from('organisations', 'organisation', 'Organization', { required: true }),
      text('displayName', 'Name', { required: true }),
      text('email', 'Email', { required: true }),
      choice('role', 'Role', ORG_ROLE, { required: true }),
      text('title', 'Job title'),
      text('department', 'Department'),
      NOTE,
    ],
    run: async ({ use, ctx, p }) => {
      const made = await use(AccountManagementService).create(
        { kind: 'console', ctx, ip: null },
        str(p.organisation),
        { ...p, reason: str(p.reason), assign: { role: raw(ORG_ROLE, p.role ?? null) } },
      );
      return invited(ownerInvite(made.invite), str(p.email));
    },
  },
  account('update', 'Edit', 'edit', {
    fields: [
      text('displayName', 'Name', { required: true, from: 'name' }),
      text('email', 'Email', { required: true, from: 'email' }),
      text('title', 'Job title', { from: 'title' }),
      NOTE,
    ],
    body: ({ p }) => ({ displayName: p.displayName, email: p.email, title: p.title ?? null }),
  }),
  account('suspend', 'Suspend', 'suspend', {
    sensitive: true,
    when: is('Active', 'Invited'),
    effect: becomes('Suspended'),
  }),
  account('lock', 'Lock', 'lock', {
    description: 'For security: signed out and blocked, for a while or until reactivated.',
    sensitive: true,
    fields: [number('minutes', 'Minutes', { min: 5, max: 525_600, help: 'Leave empty to lock until reactivated' }), NOTE], // prettier-ignore
    when: is('Active', 'Invited'),
    effect: becomes('Locked'),
    body: ({ p }) => ({ minutes: p.minutes ?? null }),
  }),
  account('deactivate', 'Deactivate', 'deactivate', {
    description: 'Switches the account off and frees its place. Everything is kept.',
    sensitive: true,
    when: is('Active', 'Invited', 'Suspended', 'Locked'),
    effect: becomes('Inactive'),
  }),
  account('terminate', 'Terminate', 'terminate', {
    sensitive: true,
    fields: [WHY],
    when: (now) => now.status !== 'Terminated',
    effect: becomes('Terminated'),
  }),
  account('reactivate', 'Reactivate', 'reactivate', {
    when: is('Suspended', 'Locked', 'Inactive', 'Terminated'),
    effect: becomes('Active'),
  }),
  account('sign-out', 'Sign out everywhere', 'sign_out'),
  account('reset-two-step', 'Turn off two-step verification', 'reset_two_step', {
    description: 'For someone who lost their phone. They can turn it on again.',
    sensitive: true,
    when: (now) => now.twoStep === true,
    effect: () => [['twoStep', 'Two-step verification', true, false]],
  }),
  {
    type: 'user.new-password',
    label: 'Require a new password',
    description: 'Signs the person out everywhere. They choose a new password at the next sign-in.',
    scope: PEOPLE,
    target: 'users',
    when: is('Active'),
    run: ({ use, ctx, id }) =>
      use(PlatformControlService)
        .forcePasswordReset(ctx, ...person(id), { ip: null, userAgent: null })
        .then(() => undefined),
  },

  // ── Console Admins ────────────────────────────────────────────────────────
  {
    type: 'admin.create',
    label: 'Add a Console Admin',
    description: 'They get an email to choose their own password.',
    scope: ADMINS,
    target: null,
    list: 'admins',
    fields: [
      text('name', 'Name', { required: true }),
      text('email', 'Email', { required: true }),
      choice('role', 'Role', ROLES, { required: true }),
    ],
    run: async ({ use, ctx, p }) => {
      const made = await use(PlatformAdminsService).createConsoleAdmin(ctx, {
        ...p,
        role: raw(ROLES, p.role ?? null),
      });
      return invited(made.invite, str(p.email));
    },
  },
  {
    type: 'admin.role',
    label: 'Change role',
    scope: ADMINS,
    target: 'admins',
    fields: [choice('role', 'Role', ROLES, { required: true, from: 'role' })],
    run: ({ use, ctx, id, p }) =>
      use(PlatformAdminsService).setRole(ctx, id, { role: raw(ROLES, p.role ?? null) }),
  },
  {
    type: 'admin.remove',
    label: 'Remove',
    description: 'They lose access to SampConnect’s Console at once.',
    scope: ADMINS,
    target: 'admins',
    sensitive: true,
    effect: (now) => [['role', 'Role', now.role ?? null, null]],
    run: ({ use, ctx, id }) => use(PlatformAdminsService).remove(ctx, id),
  },

  // ── Plans ─────────────────────────────────────────────────────────────────
  {
    type: 'plan.create',
    label: 'New plan',
    scope: PLANS,
    target: null,
    list: 'plans',
    fields: planFields.map(({ from: _, ...f }) => f),
    run: ({ use, ctx, p }) => use(BillingService).savePlan(ctx, null, planBody(p)),
  },
  {
    type: 'plan.update',
    label: 'Edit',
    scope: PLANS,
    target: 'plans',
    fields: planFields,
    warn: (now, p) =>
      now.subscribers && p.monthlyPrice !== now.monthlyPrice
        ? [`${now.subscribers as number} clients are on this plan.`]
        : [],
    run: ({ use, ctx, id, p, now }) => use(BillingService).savePlan(ctx, id, planBody(p, now)),
  },
  {
    type: 'plan.duplicate',
    label: 'Duplicate',
    scope: PLANS,
    target: 'plans',
    run: ({ use, ctx, id }) => use(EntitlementsAdminService).duplicatePlan(ctx, id, null),
  },
  {
    type: 'plan.delete',
    label: 'Delete',
    scope: PLANS,
    target: 'plans',
    sensitive: true,
    when: (now) => !now.subscribers,
    effect: (now) => [['name', 'Plan', now.name ?? null, null]],
    run: ({ use, ctx, id }) => use(EntitlementsAdminService).deletePlan(ctx, id, null),
  },

  // ── Features ──────────────────────────────────────────────────────────────
  {
    type: 'feature.settings',
    label: 'Change for everyone',
    scope: FEATURES,
    target: 'features',
    when: (now) => now.status !== 'Archived',
    fields: [
      choice('rollout', 'Availability', ROLLOUTS, { required: true, from: 'rollout' }),
      choice('defaultAccess', 'When a plan says nothing', ACCESS, { required: true, from: 'defaultAccess' }), // prettier-ignore
      yesNo('hidden', 'Hidden from menus', { from: 'hidden' }),
      yesNo('mandatory', 'Can’t be switched off by a client', { from: 'mandatory' }),
      text('note', 'Note', { help: 'Optional. Kept in the history.' }),
    ],
    run: ({ use, ctx, id, p }) =>
      use(FeatureControlService).bulk(
        ctx,
        {
          keys: [id],
          target: { kind: 'everyone' },
          rollout: raw(ROLLOUTS, p.rollout ?? null),
          defaultAccess: raw(ACCESS, p.defaultAccess ?? null),
          hidden: p.hidden ?? false,
          mandatory: p.mandatory ?? false,
          note: str(p.note),
        },
        null,
      ),
  },
  ...(['plan', 'client'] as const).map((kind): Command => ({
    type: `feature.${kind}`,
    label: kind === 'plan' ? 'Change for one plan' : 'Change for one client',
    scope: FEATURES,
    target: 'features',
    when: (now) => now.status !== 'Archived',
    fields: [
      kind === 'plan'
        ? from('plans', 'where', 'Plan', { required: true })
        : from('organisations', 'where', 'Organization', { required: true }),
      choice('access', 'Access', { ...ACCESS, none: 'No rule of its own' }, { required: true }),
      text('note', 'Note', { help: 'Optional. Kept in the history.' }),
    ],
    run: ({ use, ctx, id, p }) =>
      use(FeatureControlService).bulk(
        ctx,
        {
          keys: [id],
          target: { kind: kind === 'plan' ? 'plans' : 'clients', ids: [p.where] },
          access: raw(ACCESS, p.access ?? null) ?? null,
          note: str(p.note),
        },
        null,
      ),
  })),
  {
    type: 'feature.off',
    label: 'Emergency off',
    description: 'Off for every organization at once. Calls using it end.',
    scope: FEATURES,
    target: 'features',
    sensitive: true,
    fields: [WHY],
    when: (now) => now.status !== 'Archived' && now.status !== 'Emergency off',
    effect: becomes('Emergency off'),
    run: ({ use, ctx, id, p }) =>
      use(FeatureControlService).emergency(ctx, { keys: [id], off: true, ...p }, null),
  },
  {
    type: 'feature.on',
    label: 'End the emergency',
    description: 'Every organization gets back exactly what it had.',
    scope: FEATURES,
    target: 'features',
    fields: [WHY],
    when: is('Emergency off'),
    effect: (now) => [['status', 'Status', now.status ?? null, now.rollout ?? null]],
    run: ({ use, ctx, id, p }) =>
      use(FeatureControlService).emergency(ctx, { keys: [id], off: false, ...p }, null),
  },

  // ── Support ───────────────────────────────────────────────────────────────
  {
    type: 'ticket.reply',
    label: 'Reply',
    description: 'The person reads it as “SampConnect support”.',
    scope: DESK,
    target: 'tickets',
    fields: [
      area('text', 'Reply', { required: true }),
      yesNo('needsInfo', 'Ask for more information'),
    ],
    run: (r) => r.use(VoiceDeskService).reply(desk(r), r.id, { clientId: r.once, ...r.p }),
  },
  {
    type: 'ticket.note',
    label: 'Add a note',
    description: 'Only the SampConnect team sees it.',
    scope: DESK,
    target: 'tickets',
    fields: [area('text', 'Note', { required: true })],
    run: (r) => r.use(VoiceDeskService).note(desk(r), r.id, { clientId: r.once, ...r.p }),
  },
  {
    type: 'ticket.update',
    label: 'Change status or priority',
    scope: DESK,
    target: 'tickets',
    fields: [
      choice('status', 'Status', VOICE_STATUS_LABELS, { required: true, from: 'status' }),
      choice('priority', 'Priority', VOICE_PRIORITY_LABELS, { required: true, from: 'ownPriority' }), // prettier-ignore
      yesNo('escalated', 'Urgent for the team', { from: 'escalated' }),
    ],
    run: (r) =>
      r.use(VoiceDeskService).update(desk(r), r.id, {
        status: raw(VOICE_STATUS_LABELS, r.p.status ?? null),
        priority: raw(VOICE_PRIORITY_LABELS, r.p.priority ?? null),
        escalated: r.p.escalated ?? false,
      }),
  },

  // ── Announcements ─────────────────────────────────────────────────────────
  {
    type: 'announcement.create',
    label: 'New announcement',
    scope: SET,
    target: null,
    list: 'announcements',
    unnamed: true,
    fields: noticeFields.map(({ from: _, ...f }) => f),
    run: ({ use, ctx, p }) =>
      use(SystemNoticesService).saveAnnouncement(ctx, null, noticeBody(p), null),
  },
  {
    type: 'announcement.update',
    label: 'Edit',
    scope: SET,
    target: 'announcements',
    when: (now) => now.simple === true,
    fields: noticeFields,
    run: ({ use, ctx, id, p, now }) =>
      use(SystemNoticesService).saveAnnouncement(ctx, id, noticeBody(p, now), null),
  },
  {
    type: 'announcement.delete',
    label: 'Delete',
    scope: SET,
    target: 'announcements',
    sensitive: true,
    effect: (now) => [['title', 'Announcement', now.title ?? null, null]],
    run: ({ use, ctx, id }) => use(SystemNoticesService).deleteAnnouncement(ctx, id, null),
  },

  // ── Settings ──────────────────────────────────────────────────────────────
  setting('maintenance', 'Change', {
    description: 'While it is on, people can’t use SampConnect. The Master Console still can.',
    sensitive: true,
    fields: [
      yesNo('on', 'Maintenance on', { from: 'on' }),
      area('message', 'Message people see', { from: 'message' }),
      date('startsOn', 'From', { help: 'Leave empty to start straight away', from: 'startDay' }),
      date('endsOn', 'Until', { from: 'endDay' }),
      yesNo('autoEnd', 'Open again by itself at the end', { from: 'autoEnd' }),
    ],
    run: async ({ use, ctx, p, now }) =>
      use(SystemNoticesService).setMaintenance(
        ctx,
        {
          on: p.on ?? false,
          startsAt: start(p.startsOn, now.startsAt),
          endsAt: end(p.endsOn, now.endsAt),
          autoEnd: p.autoEnd ?? false,
          message: str(p.message),
          // Who may still come in is chosen in SampConnect's own Console and stays as it is.
          allowTenants: (await use(MaintenanceService).settings()).allowTenants,
        },
        null,
      ),
  }),
  setting('signup', 'Change', {
    fields: [yesNo('workspaceSignup', 'Companies can sign up by themselves', { from: 'workspaceSignup' })], // prettier-ignore
    run: ({ use, ctx, p }) =>
      use(PlatformService).setSignupPolicy(
        ctx,
        { workspaceSignup: p.workspaceSignup ?? false },
        null,
      ),
  }),
  setting('plan-expiry', 'Change', {
    fields: [
      yesNo('enabled', 'Remind, then limit, when a plan ends', { from: 'enabled' }),
      text('reminderDays', 'Remind this many days before', { help: 'Separated by commas, such as 30, 7, 1', from: 'reminderDays' }), // prettier-ignore
      number('graceDays', 'Days of grace after the end', { required: true, min: 0, max: 60, from: 'graceDays' }), // prettier-ignore
      choice('lockMode', 'After that', PLAN_LOCK_MODE_LABEL, { required: true, from: 'lockMode' }),
      yesNo('emails', 'Also by email', { from: 'emails' }),
    ],
    run: async ({ use, ctx, p }) => {
      const service = use(PlanExpiryService);
      const rules: PlanExpiryRules = await service.rules();
      return service.setRules(
        ctx,
        {
          ...rules,
          enabled: p.enabled ?? false,
          reminderDays: str(p.reminderDays)
            .split(',')
            .filter((s) => s.trim())
            .map(Number),
          graceDays: p.graceDays,
          lockMode: raw(PLAN_LOCK_MODE_LABEL, p.lockMode ?? null),
          emails: p.emails ?? false,
        },
        null,
      );
    },
  }),
  setting('password', 'Change', {
    description: 'Applies when someone chooses a password from now on.',
    fields: [
      number('minLength', 'Shortest password', { required: true, min: 12, max: 64, from: 'minLength' }), // prettier-ignore
      yesNo('mixedCase', 'Capital and small letters', { from: 'mixedCase' }),
      yesNo('number', 'A number', { from: 'number' }),
      yesNo('symbol', 'A symbol', { from: 'symbol' }),
    ],
    run: ({ use, ctx, p }) =>
      use(ConsoleControlController).setPasswordPolicy(
        ctx,
        {
          minLength: p.minLength,
          mixedCase: p.mixedCase ?? false,
          number: p.number ?? false,
          symbol: p.symbol ?? false,
        },
        {} as never,
      ),
  }),
  setting('copying', 'Change', {
    fields: [choice('value', 'Copying', COPYING, { required: true, from: 'value' })],
    run: ({ use, ctx, p }) =>
      use(ConsoleControlController).setCopyProtection(ctx, { on: p.value === COPYING.on }, {} as never), // prettier-ignore
  }),
  setting('activity', 'Change', {
    description: 'Older activity of organizations is deleted. The Console’s own audit log is kept.',
    sensitive: true,
    fields: [number('days', 'Keep for, days', { min: 30, max: 3650, help: 'Leave empty to keep it forever', from: 'days' })], // prettier-ignore
    run: ({ use, ctx, p }) =>
      use(PlatformControlService).setRetention(ctx, { days: p.days ?? null }, null),
  }),
];

/** The commands that fit a record now. */
export const commandsFor = (list: string, now: Params): string[] =>
  COMMANDS.filter((c) => c.target === list && (c.when?.(now) ?? true)).map((c) => c.type);
export { AUDIENCES, COPYING, INTERVALS, TONES };
