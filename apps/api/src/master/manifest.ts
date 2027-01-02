import { createRequire } from 'node:module';
import { FEATURE_MODULES, type PlatformPermission } from '@sampledge/contracts';
import { COMMANDS } from './commands.js';
import type { Kind } from './fields.js';
import { sectionLists } from './section-lists.js';

/**
 * What SampConnect offers the Master Samp Console, in the shape of its integration contract
 * (version 1, docs/master-console.md).
 */
export const MASTER_APP_KEY = 'sampconnect';
export const CONNECTION_SCOPE = 'connection';
export const LAUNCH_SCOPE = 'console.open';
export const STATS_SCOPE = 'stats.read';
export const EMAIL_READ = 'settings.email.read';
export const EMAIL_WRITE = 'settings.email.write';
export const OIDC_READ = 'settings.oidc.read';
export const OIDC_WRITE = 'settings.oidc.write';
export const TRIAL_READ = 'subscriptions.trial.read';
export const TRIAL_WRITE = 'subscriptions.trial.write';
export const PLANS_READ = 'plans.read';
export const PLANS_WRITE = 'plans.write';
export const CONTROLS_READ = 'controls.read';
export const CONTROLS_WRITE = 'controls.write';
export const IDENTITY_READ = 'identity.read';
export const IDENTITY_WRITE = 'identity.write';
export const TRIAL_START = 'clients.trial.write';

interface Scope {
  key: string;
  label: string;
  area: string;
  access: 'read' | 'write';
  /** What the Console's own services are asked with for a request of this scope, and nothing else. */
  may: PlatformPermission[];
}
const scope = (key: string, label: string, may: PlatformPermission[]): Scope => ({
  key,
  label,
  area: key.split('.')[0]!,
  access: key.endsWith('.write') ? 'write' : 'read',
  may,
});
export const SCOPES: Scope[] = [
  scope('clients.read', 'See organizations, with their contact and invoice details', ['orgs.view']),
  scope('clients.write', 'Create, change, suspend and archive organizations', ['orgs.view', 'orgs.manage', 'billing.manage']), // prettier-ignore
  scope('subscriptions.read', 'See when plans end', ['billing.manage']),
  scope('subscriptions.write', 'Change, extend, renew and end subscriptions', ['orgs.view', 'billing.manage']), // prettier-ignore
  scope('users.read', 'See every user, with their email addresses', ['support.view']),
  scope('users.write', 'Add, edit, suspend and sign out users', ['support.view', 'orgs.view', 'orgs.manage']), // prettier-ignore
  scope('admins.read', 'See Console Admins', ['overview.view']),
  scope('admins.write', 'Add and remove Console Admins and change their roles', ['overview.view', 'admins.manage']), // prettier-ignore
  {
    ...scope(LAUNCH_SCOPE, 'Open SampConnect’s own Console as the linked Console Admin', []),
    area: 'admins',
    access: 'write',
  },
  // The Console has no "only look" permission for plans. Only the list is ever asked for.
  scope('plans.read', 'See plans, prices and add-ons', ['billing.manage', 'orgs.view']),
  scope('plans.write', 'Create, change and delete plans', ['billing.manage']),
  scope('features.read', 'See features and whether they are on', ['overview.view']),
  scope('features.write', 'Switch features on and off', ['overview.view', 'billing.manage']),
  scope('tickets.read', 'See requests sent to the SampConnect team, with what was written', ['support.view']), // prettier-ignore
  scope('tickets.write', 'Answer requests and change their status', ['support.view']),
  scope('enquiries.read', 'See website requests, with contact details and what was written', []),
  scope('audit.read', 'See the Console audit log and activity in organizations', ['audit.view', 'activity.view']), // prettier-ignore
  scope('settings.read', 'See platform settings and announcements', ['overview.view', 'orgs.view', 'activity.view', 'billing.manage']), // prettier-ignore
  scope('settings.write', 'Change platform settings and announcements', ['overview.view', 'orgs.view', 'orgs.manage', 'activity.view', 'billing.manage', 'permissions.manage', 'system.manage']), // prettier-ignore
  scope('users.safety.read', 'See safety cases, appeals and restricted accounts', ['safety.review']), // prettier-ignore
  scope('users.safety.write', 'Decide cases and appeals, warn, suspend and block people', ['safety.review', 'safety.ban', 'safety.manage']), // prettier-ignore
  scope('users.network.read', 'See reports and suspensions on SampConnect Network', ['moderation', 'network.manage']), // prettier-ignore
  scope('users.network.write', 'Decide reports, suspend and restore on SampConnect Network', ['moderation', 'network.manage']), // prettier-ignore
  scope('settings.security.read', 'See dangerous files and links', ['security.review']),
  scope('settings.security.write', 'Decide about dangerous files and links', ['security.review', 'security.manage']), // prettier-ignore
  scope('settings.content.read', 'See live, calendar, rewards, and the rules for content and storage', ['content.manage', 'engagement.manage', 'games.manage', 'orgs.view']), // prettier-ignore
  scope('settings.content.write', 'Change live, calendar, rewards, and the rules for content and storage', ['content.manage', 'engagement.manage', 'games.manage', 'orgs.view', 'orgs.manage']), // prettier-ignore
  scope('integrations.read', 'See connected apps and integrations, never their keys', ['integrations.manage', 'orgs.view']), // prettier-ignore
  scope('integrations.write', 'Add, change and remove connected apps', ['integrations.manage']),
  // The email service asks for this to look as well. Only the status is ever asked for.
  scope('settings.email.read', 'See email settings', ['integrations.manage']),
  scope('settings.email.write', 'Change email settings and send tests', ['integrations.manage']),
  scope(OIDC_READ, 'See sign-in with Google and others (OIDC)', ['integrations.manage']),
  scope(OIDC_WRITE, 'Change sign-in with Google and others (OIDC)', ['integrations.manage']),
  scope(TRIAL_READ, 'See what a free trial includes', []),
  scope(TRIAL_WRITE, 'Change what a free trial includes', ['billing.manage']),
  scope(TRIAL_START, 'Start a free trial for a visitor of the website', ['overview.view', 'orgs.view', 'orgs.manage', 'billing.manage']), // prettier-ignore
  { ...scope(IDENTITY_READ, 'See who has an account', []), area: 'users' },
  { ...scope(IDENTITY_WRITE, 'Suspend a person everywhere', []), area: 'users' },
  { ...scope(CONTROLS_READ, 'See the switches for the whole of SampConnect', ['overview.view']), area: 'settings' }, // prettier-ignore
  { ...scope(CONTROLS_WRITE, 'Close SampConnect, start maintenance, switch modules and integrations', ['overview.view', 'billing.manage', 'system.manage']), area: 'settings' }, // prettier-ignore
  scope(STATS_SCOPE, 'See counts', []),
];

interface More {
  /** The heading it stands under in SampConnect's own Console. */
  group: string;
  description?: string;
  details?: boolean;
  parent?: string;
}
const list = <R extends string>(
  resource: R,
  label: string,
  scopeKey: string,
  more: More,
  columns: Record<string, [label: string, kind?: Kind]>,
) => ({
  resource,
  label,
  scope: scopeKey,
  details: false,
  ...more,
  columns: Object.entries(columns).map(([key, [name, kind = 'text']]) => ({
    key,
    label: name,
    kind,
  })),
});
export type ListOf = typeof list;
export const LISTS = [
  list(
    'organisations',
    'Organizations',
    'clients.read',
    { group: 'Organizations', details: true },
    {
      name: ['Organization'],
      address: ['Address'],
      email: ['Contact email'],
      plan: ['Plan'],
      status: ['Status', 'status'],
      subscription: ['Subscription', 'status'],
      users: ['Users', 'number'],
      userPlaces: ['User places', 'number'],
      endsOn: ['Period ends', 'date'],
      lastActiveAt: ['Last active', 'date'],
      createdAt: ['Registered', 'date'],
    },
  ),
  list(
    'archived-organisations',
    'Archive',
    'clients.read',
    { group: 'Organizations', description: 'Nobody can sign in, and everything is kept.' },
    {
      // prettier-ignore
      name: ['Organization'],
      address: ['Address'],
      archivedAt: ['Archived', 'date'],
      archivedBy: ['By'],
      reason: ['Reason'],
      erasedOn: ['Erased on', 'date'],
    },
  ),
  list(
    'organisation-people',
    'People',
    'clients.read',
    {
      group: 'Organizations',
      parent: 'organisations',
      description: 'To change someone, open Users.',
    },
    {
      // prettier-ignore
      name: ['Name'],
      email: ['Email'],
      role: ['Role'],
      status: ['Status', 'status'],
      twoStep: ['Two-step verification', 'boolean'],
      lastSeenAt: ['Last seen', 'date'],
    },
  ),
  list(
    'users',
    'Users',
    'users.read',
    { group: 'Users & access', details: true },
    {
      name: ['Name'],
      email: ['Email'],
      organization: ['Organization'],
      role: ['Role'],
      status: ['Status', 'status'],
      twoStep: ['Two-step verification', 'boolean'],
      lastLoginAt: ['Last sign-in', 'date'],
      joinedAt: ['Joined', 'date'],
    },
  ),
  list(
    'admins',
    'Console Admins',
    'admins.read',
    { group: 'Users & access', description: 'The people who run SampConnect.' },
    {
      name: ['Name'],
      email: ['Email'],
      role: ['Role'],
      status: ['Status', 'status'],
      twoStep: ['Two-step verification', 'boolean'],
      addedBy: ['Added by'],
      addedAt: ['Added', 'date'],
    },
  ),
  list(
    'plans',
    'Plans',
    'plans.read',
    { group: 'Subscriptions & billing' },
    {
      name: ['Plan'],
      status: ['Status', 'status'],
      audience: ['For'],
      monthly: ['Per user, monthly'],
      yearly: ['Per user, yearly'],
      trialDays: ['Trial days', 'number'],
      seats: ['Users included', 'number'],
      storageGb: ['Storage (GB)', 'number'],
      subscribers: ['Subscribers', 'number'],
    },
  ),
  list(
    'add-ons',
    'Add-ons',
    'plans.read',
    { group: 'Subscriptions & billing' },
    {
      name: ['Add-on'],
      audience: ['For'],
      price: ['Price'],
      interval: ['Billed'],
      status: ['Status', 'status'],
    },
  ),
  list(
    'plan-expiry',
    'Plan expiry',
    'subscriptions.read',
    { group: 'Subscriptions & billing', description: 'Organizations whose plan has an end date.' },
    {
      // prettier-ignore
      name: ['Organization'],
      plan: ['Plan'],
      stage: ['Stage', 'status'],
      endsOn: ['Ends', 'date'],
      daysLeft: ['Days left', 'number'],
      unlockedUntil: ['Unlocked until', 'date'],
      contact: ['Contact'],
    },
  ),
  list(
    'features',
    'Features',
    'features.read',
    { group: 'Features & modules', details: true },
    {
      name: ['Feature'],
      module: ['Group'],
      status: ['Status', 'status'],
      on: ['Organizations with it', 'number'],
      limited: ['With limits', 'number'],
      people30Days: ['People using it, 30 days', 'number'],
    },
  ),
  list(
    'tickets',
    'Support requests',
    'tickets.read',
    { group: 'Support & notifications', details: true },
    {
      ticket: ['Number'],
      subject: ['Subject'],
      client: ['Organization'],
      raisedBy: ['From'],
      category: ['Category'],
      priority: ['Priority', 'status'],
      status: ['Status', 'status'],
      assignee: ['Assigned to'],
      createdAt: ['Sent', 'date'],
      updatedAt: ['Last change', 'date'],
    },
  ),
  list(
    'enquiries',
    'Website requests',
    'enquiries.read',
    { group: 'Support & notifications', description: 'Sent with the form on the public website.' },
    {
      number: ['Number', 'number'],
      name: ['Name'],
      email: ['Email'],
      phone: ['Phone'],
      subject: ['Subject'],
      message: ['Message'],
      status: ['Status', 'status'],
      createdAt: ['Received', 'date'],
    },
  ),
  list(
    'audit',
    'Console audit log',
    'audit.read',
    {
      group: 'Security & compliance',
      description: 'What Console Admins and the Master Console did.',
    },
    {
      at: ['When', 'date'],
      who: ['Who'],
      what: ['What'],
      organization: ['Organization'],
      target: ['Changed'],
      area: ['Area'],
      ip: ['IP address'],
    },
  ),
  list(
    'activity',
    'Activity in organizations',
    'audit.read',
    {
      group: 'Security & compliance',
      description: 'Sign-ins, passwords, people and settings. Never messages.',
    },
    {
      // prettier-ignore
      at: ['When', 'date'],
      who: ['Who'],
      what: ['What'],
      organization: ['Organization'],
      ip: ['IP address'],
    },
  ),
  list(
    'announcements',
    'Announcements',
    'settings.read',
    { group: 'System management' },
    {
      title: ['Title'],
      audience: ['For'],
      tone: ['Kind'],
      startsAt: ['From', 'date'],
      endsAt: ['Until', 'date'],
      createdBy: ['By'],
      dismissed: ['Closed by', 'number'],
    },
  ),
  list(
    'settings',
    'Settings',
    'settings.read',
    { group: 'System management' },
    {
      name: ['Setting'],
      value: ['Now'],
    },
  ),
  ...sectionLists(list),
] as const;
export type ListKey = (typeof LISTS)[number]['resource'];

const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

export const manifest = (
  environment: string,
  identity: { startUrl: string; backchannelUrl: string },
) => ({
  contract: 1,
  application: { key: MASTER_APP_KEY, name: 'SampConnect', version, environment },
  modules: FEATURE_MODULES.map((m) => ({ key: m.id, label: m.label })),
  scopes: SCOPES.map(({ key, label, area, access }) => ({ key, label, area, access })),
  resources: LISTS,
  commands: COMMANDS.map((c) => ({
    type: c.type,
    label: c.label,
    description: c.description ?? '',
    scope: c.scope,
    target: c.target,
    list: c.list,
    fields: c.fields ?? [],
    sensitive: c.sensitive ?? false,
  })),
  email: { readScope: EMAIL_READ, writeScope: EMAIL_WRITE },
  launch: { scope: LAUNCH_SCOPE },
  plans: { readScope: PLANS_READ, writeScope: PLANS_WRITE },
  oidc: { readScope: OIDC_READ, writeScope: OIDC_WRITE },
  trial: { readScope: TRIAL_READ, writeScope: TRIAL_WRITE, startScope: TRIAL_START },
  controls: { readScope: CONTROLS_READ, writeScope: CONTROLS_WRITE },
  identity: { readScope: IDENTITY_READ, writeScope: IDENTITY_WRITE, ...identity },
});
