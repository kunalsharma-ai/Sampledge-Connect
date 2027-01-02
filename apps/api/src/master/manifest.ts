import { createRequire } from 'node:module';
import { FEATURE_MODULES, type PlatformPermission } from '@sampledge/contracts';

/**
 * What SampConnect offers the Master Samp Console, in the shape of its integration contract
 * (version 1, docs/master-console.md). Read-only: no write scopes and no commands.
 */
export const MASTER_APP_KEY = 'sampconnect';
export const CONNECTION_SCOPE = 'connection';
export const STATS_SCOPE = 'stats.read';

interface Scope {
  key: string;
  label: string;
  area: string;
  /** What the Console's own services are asked with for a request of this scope, and nothing else. */
  may: PlatformPermission[];
}
const scope = (key: string, label: string, may: PlatformPermission[]): Scope => ({
  key,
  label,
  area: key.split('.')[0]!,
  may,
});
export const SCOPES: Scope[] = [
  scope('clients.read', 'See organizations, without contact details or money', ['orgs.view']),
  scope('users.read', 'See every user, with their email addresses', ['support.view']),
  scope('admins.read', 'See Console Admins', ['overview.view']),
  // The Console has no "only look" permission for plans. Only the list is ever asked for.
  scope('plans.read', 'See plans and prices', ['billing.manage']),
  scope('features.read', 'See features and whether they are on', ['overview.view']),
  scope('tickets.read', 'See requests sent to the SampConnect team', ['support.view']),
  scope('enquiries.read', 'See website requests, with contact details', []),
  scope('audit.read', 'See the Console audit log', ['audit.view']),
  scope(STATS_SCOPE, 'See counts', []),
];

type Kind = 'text' | 'number' | 'date' | 'status' | 'boolean';
const list = <R extends string>(
  resource: R,
  label: string,
  scopeKey: string,
  columns: Record<string, [label: string, kind?: Kind]>,
) => ({
  resource,
  label,
  scope: scopeKey,
  columns: Object.entries(columns).map(([key, [name, kind = 'text']]) => ({
    key,
    label: name,
    kind,
  })),
});
export const LISTS = [
  list('organisations', 'Organizations', 'clients.read', {
    name: ['Organization'],
    address: ['Address'],
    plan: ['Plan'],
    status: ['Status', 'status'],
    subscription: ['Subscription', 'status'],
    users: ['Users', 'number'],
    userPlaces: ['User places', 'number'],
    endsOn: ['Period ends', 'date'],
    lastActiveAt: ['Last active', 'date'],
    createdAt: ['Registered', 'date'],
  }),
  list('users', 'Users', 'users.read', {
    name: ['Name'],
    email: ['Email'],
    organization: ['Organization'],
    role: ['Role'],
    status: ['Status', 'status'],
    twoStep: ['Two-step verification', 'boolean'],
    lastLoginAt: ['Last sign-in', 'date'],
    joinedAt: ['Joined', 'date'],
  }),
  list('admins', 'Console Admins', 'admins.read', {
    name: ['Name'],
    email: ['Email'],
    role: ['Role'],
    twoStep: ['Two-step verification', 'boolean'],
    addedBy: ['Added by'],
    addedAt: ['Added', 'date'],
  }),
  list('plans', 'Plans', 'plans.read', {
    name: ['Plan'],
    status: ['Status', 'status'],
    audience: ['For'],
    monthly: ['Per user, monthly'],
    yearly: ['Per user, yearly'],
    trialDays: ['Trial days', 'number'],
    seats: ['Users included', 'number'],
    storageGb: ['Storage (GB)', 'number'],
    subscribers: ['Subscribers', 'number'],
  }),
  list('features', 'Features', 'features.read', {
    name: ['Feature'],
    module: ['Group'],
    status: ['Status', 'status'],
    on: ['Organizations with it', 'number'],
    limited: ['With limits', 'number'],
    people30Days: ['People using it, 30 days', 'number'],
  }),
  list('tickets', 'Support requests', 'tickets.read', {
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
  }),
  list('enquiries', 'Website requests', 'enquiries.read', {
    number: ['Number', 'number'],
    name: ['Name'],
    email: ['Email'],
    phone: ['Phone'],
    subject: ['Subject'],
    status: ['Status', 'status'],
    createdAt: ['Received', 'date'],
  }),
  list('audit', 'Console audit log', 'audit.read', {
    at: ['When', 'date'],
    who: ['Who'],
    what: ['What'],
    organization: ['Organization'],
    target: ['Changed'],
    area: ['Area'],
    ip: ['IP address'],
  }),
] as const;
export type ListKey = (typeof LISTS)[number]['resource'];

const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };

export const manifest = (environment: string) => ({
  contract: 1,
  application: { key: MASTER_APP_KEY, name: 'SampConnect', version, environment },
  modules: FEATURE_MODULES.map((m) => ({ key: m.id, label: m.label })),
  scopes: SCOPES.map(({ key, label, area }) => ({ key, label, area, access: 'read' })),
  resources: LISTS,
  commands: [],
});
