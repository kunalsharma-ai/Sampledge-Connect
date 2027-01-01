import { z } from 'zod';
import { TenantRoleSchema, type TenantRole } from './permissions.js';

/**
 * My Applications (docs/applications.md): a workspace's registry of the other apps its people
 * use (SampForce, SampCrew, any outside app), opened with one click. SampConnect is the identity
 * provider (OpenID Connect) for apps that support it. Nothing here is hardcoded in the apps:
 * every entry lives in the database and reaches each person only when they may open it.
 */

/**
 * How an application signs people in.
 * - `oidc`: the app is an OpenID Connect client of SampConnect (true single sign-on).
 * - `login_page`: the app has no single sign-on with SampConnect yet; Open goes to its own
 *   sign-in page, and the card says so.
 * - `signed_launch`: for apps that can't run an OpenID Connect sign-in. Open sends the person to
 *   the app's launch address with a one-minute, single-use signed SampConnect token (POSTed,
 *   never in the address). The app checks it with SampConnect and starts its own session.
 * - `self`: SampConnect itself.
 */
export const APP_AUTH_TYPES = ['oidc', 'signed_launch', 'login_page', 'self'] as const;
export type AppAuthType = (typeof APP_AUTH_TYPES)[number];

export const APP_AUTH_LABELS: Record<AppAuthType, { label: string; help: string }> = {
  oidc: {
    label: 'Single sign-on (OpenID Connect)',
    help: 'Opens already signed in. The app must be set up as a SampConnect sign-in client.',
  },
  signed_launch: {
    label: 'Signed launch',
    help: 'Opens already signed in with a one-minute signed SampConnect token. For apps without OpenID Connect.',
  },
  login_page: {
    label: 'Opens sign-in page',
    help: 'No single sign-on yet: people sign in on the app’s own page.',
  },
  self: { label: 'You are here', help: 'SampConnect itself.' },
};

/**
 * Status on each card. Never "connected" because an address was saved: OIDC apps are connected
 * only after the app has completed a real SampConnect sign-in and its address answers.
 */
export const APP_STATUSES = [
  'connected',
  'not_connected',
  'config_required',
  'pending',
  'no_account',
  'auth_required',
  'error',
  'disabled',
  'maintenance',
] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const APP_STATUS_LABELS: Record<AppStatus, string> = {
  connected: 'Connected',
  not_connected: 'Not connected',
  config_required: 'Configuration required',
  pending: 'Pending verification',
  no_account: 'No account yet',
  auth_required: 'Own sign-in page',
  error: 'Connection failed',
  disabled: 'Disabled',
  maintenance: 'Maintenance',
};

export const APP_ENVIRONMENTS = ['production', 'staging', 'testing'] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];
export const APP_ENVIRONMENT_LABELS: Record<AppEnvironment, string> = {
  production: 'Production',
  staging: 'Staging',
  testing: 'Testing',
};

export const APP_ACCESS_MODES = ['everyone', 'selected', 'admins'] as const;
export type AppAccessMode = (typeof APP_ACCESS_MODES)[number];

/** Built-in categories every workspace starts with (admins can rename, add and remove). */
export const DEFAULT_APP_CATEGORIES: { key: string; name: string; color: string }[] = [
  { key: 'business', name: 'Business Management', color: '#0f766e' },
  { key: 'crm', name: 'CRM & Sales', color: '#2563eb' },
  { key: 'hr', name: 'HR & Employees', color: '#db2777' },
  { key: 'finance', name: 'Finance & Accounting', color: '#ca8a04' },
  { key: 'projects', name: 'Project Management', color: '#7c3aed' },
  { key: 'communication', name: 'Communication', color: '#16a34a' },
  { key: 'development', name: 'Development & Technology', color: '#0891b2' },
  { key: 'research', name: 'Research', color: '#ea580c' },
];

/**
 * The entries a workspace starts with. They are written to the database once and from then on
 * are ordinary entries: edit, hide or delete them. They start "Not connected" (only SampConnect
 * itself is connected) because no app is assumed to be set up.
 */
export const SEEDED_APPLICATIONS: {
  seedKey: string;
  name: string;
  description: string;
  category: string;
  logo: string;
  authType: AppAuthType;
  /** Who may open it at the start (everyone when left out). Admins change it under Access. */
  access?: AppAccessMode;
  /** Came after workspaces had their starter entries: those get it once, the next time the apps are read. */
  later?: true;
}[] = [
  {
    seedKey: 'sampforce',
    name: 'SampForce',
    description: 'CRM & lead management',
    category: 'crm',
    logo: '/apps/sampforce.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'sampcrew',
    name: 'SampCrew',
    description: 'HR & workforce management',
    category: 'hr',
    logo: '/apps/sampcrew.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'sampcode',
    name: 'SampCode',
    description: 'Software development & programming management',
    category: 'development',
    logo: '/apps/sampcode.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'sampbidx',
    name: 'SampBidx',
    description: 'RFQ & bidding management',
    category: 'business',
    logo: '/apps/sampbidx.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'samptrek',
    name: 'SampTrek',
    description: 'Projects, tasks & business operations',
    category: 'projects',
    logo: '/apps/samptrek.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'talk2tax',
    name: 'Talk2Tax',
    description: 'Finance, accounting & tax management',
    category: 'finance',
    logo: '/apps/talk2tax.svg',
    authType: 'oidc',
  },
  {
    seedKey: 'samp360diy',
    name: 'Samp360 DIY',
    description: 'Sample supply & fieldwork automation',
    category: 'research',
    logo: '/apps/samp360diy/icon.svg',
    authType: 'login_page',
    later: true,
  },
  {
    seedKey: 'madp',
    name: 'MADP',
    description: 'Audience data, panels & rewards',
    category: 'research',
    logo: '/apps/madp/icon.svg',
    authType: 'login_page',
    access: 'admins',
    later: true,
  },
  {
    seedKey: 'sampbuzz',
    name: 'SampBuzz',
    description: 'Marketing, social media & campaigns',
    category: 'business',
    logo: '/apps/sampbuzz/icon.svg',
    authType: 'login_page',
    later: true,
  },
  {
    seedKey: 'sampconnect',
    name: 'SampConnect',
    description: 'Communication & collaboration platform',
    category: 'communication',
    logo: '/apps/sampconnect.svg',
    authType: 'self',
  },
];

/** Scopes SampConnect's sign-in server understands. */
export const OIDC_SCOPES = ['openid', 'profile', 'email', 'offline_access'] as const;

// ---------- views ----------

export interface AppCategory {
  id: string;
  name: string;
  color: string;
  order: number;
}

export type OneClickState = 'ready' | 'no_account';

/** What a person sees on a card. */
export interface ApplicationCard {
  id: string;
  name: string;
  description: string;
  /** https URL, data: image, or a path on this server (/apps/...). */
  logo: string | null;
  categoryId: string | null;
  /** Host of the active environment's website, e.g. sampforce.example.com. */
  domain: string | null;
  websiteUrl: string | null;
  environment: AppEnvironment;
  authType: AppAuthType;
  status: AppStatus;
  /** One plain line under the status. */
  statusText: string;
  /** Is sign-in set up (OIDC client ready, or a sign-in page saved)? */
  loginConfigured: boolean;
  favourite: boolean;
  isDefault: boolean;
  lastOpenedAt: string | null;
  /** Who provides or looks after the app ("Sampledge", "Zoho", "Finance team"); may be empty. */
  provider: string;
  /**
   * One-click opening over the app's connection (docs/applications.md → One-click opening): `ready`, or
   * `no_account` when the company uses the app but this person has no account there. Null = not offered.
   */
  oneClick?: OneClickState | null;
  /** Can Open be pressed right now (enabled, not in maintenance, has an address). */
  openable: boolean;
}

export interface AppAccessRule {
  mode: AppAccessMode;
  /** For `selected`: these people, these groups and these roles. */
  userIds: string[];
  groupIds: string[];
  roles: TenantRole[];
  /** Never these people, whatever the rest says (the owner can't be blocked). */
  blockedUserIds: string[];
}

export interface AppEnvironmentConfig {
  websiteUrl: string;
  loginUrl: string;
  apiEndpoint: string;
}

export interface AppOidcConfig {
  clientId: string;
  /** A secret exists (the secret itself is only ever shown once, when created). */
  hasSecret: boolean;
  /** Public clients (single-page or phone apps) use PKCE without a secret. */
  publicClient: boolean;
  redirectUris: string[];
  /** Where Open starts the app's sign-in (OIDC third-party initiated login). */
  initiateLoginUri: string;
  postLogoutRedirectUris: string[];
  backchannelLogoutUri: string;
}

/** The admin view of one application. */
export interface ApplicationAdmin extends ApplicationCard {
  identifier: string;
  enabled: boolean;
  maintenance: boolean;
  environments: Partial<Record<AppEnvironment, AppEnvironmentConfig>>;
  oidc: AppOidcConfig | null;
  access: AppAccessRule;
  /** People the access rule covers (null = everyone in the workspace). */
  coveredCount: number | null;
  connection: {
    lastTestAt: string | null;
    lastTestOk: boolean | null;
    lastTestDetail: string | null;
    lastSignInAt: string | null;
    lastError: string | null;
  };
  seedKey: string | null;
  /** Scheduled checks on (every 30 minutes, see docs/applications.md → Health). */
  healthChecks: boolean;
  /** The latest scheduled checks, newest first (up to 48 = one day). */
  health: AppHealthPoint[];
  /** Share of those checks that passed, 0-100 (null before the first one). */
  uptime: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppHealthPoint {
  at: string;
  ok: boolean;
  detail: string;
}

/** POST /oidc/launch: what the launch page POSTs to the app (never put in an address). */
export interface SignedLaunchForm {
  action: string;
  /** Field name the app reads: a signed token (signed launch) or a one-time code (one-click opening). */
  field: 'sampconnect_token' | 'code';
  token: string;
  /** One-click opening: whose account opens, so a browser signed in as someone else asks first. */
  person?: { id: string; name: string; appName: string } | null;
}

/** GET /v1/apps */
export interface MyApplications {
  apps: ApplicationCard[];
  categories: AppCategory[];
  /** This person's own order (ids); apps not listed follow, by name. */
  order: string[];
  /** May this person manage applications (Settings → My Applications)? */
  canManage: boolean;
}

/** GET /v1/admin/apps */
export interface ApplicationsAdmin {
  apps: ApplicationAdmin[];
  categories: AppCategory[];
  /** SampConnect's sign-in server details, for the teams setting up each app. */
  issuer: string;
  discoveryUrl: string;
}

/** POST /v1/apps/:id/launch */
export interface AppLaunch {
  /** Where to go. For single sign-on it starts the app's own sign-in, which comes back here. */
  url: string;
  mode: 'one_click' | 'sso' | 'signed' | 'login_page' | 'self';
  /** For `login_page`: why it isn't single sign-on. */
  note: string | null;
  /** First single sign-on into this app: which account the app needs, and who to ask. */
  hint: string | null;
}

/** POST /v1/admin/apps/:id/test */
export interface AppTestResult {
  ok: boolean;
  checks: { label: string; ok: boolean; detail: string }[];
  status: AppStatus;
}

/** POST /v1/admin/apps/:id/oidc/secret: shown once. */
export interface AppClientSecret {
  clientId: string;
  clientSecret: string;
}

export interface AppActivityItem {
  id: string;
  at: string;
  kind: AppActivityKind;
  label: string;
  userName: string | null;
  appName: string | null;
  detail: string | null;
}

export const APP_ACTIVITY_KINDS = [
  'opened',
  'denied',
  'approved',
  'signed_in',
  'sign_in_failed',
  'token_refreshed',
  'token_reuse',
  'signed_out',
  'tested',
  'created',
  'updated',
  'deleted',
  'disconnected',
  'access_changed',
  'secret_created',
  'launch_verified',
  'launch_rejected',
  'logout_sent',
  'logout_failed',
  'health_failed',
  'health_recovered',
] as const;
export type AppActivityKind = (typeof APP_ACTIVITY_KINDS)[number];

export const APP_ACTIVITY_LABELS: Record<AppActivityKind, string> = {
  opened: 'Opened',
  denied: 'Refused (no access)',
  approved: 'Single sign-on approved',
  signed_in: 'Signed in with SampConnect',
  sign_in_failed: 'Sign-in failed',
  token_refreshed: 'Session renewed',
  token_reuse: 'Old session token reused: all its sessions were ended',
  signed_out: 'Signed out',
  tested: 'Connection tested',
  created: 'Application added',
  updated: 'Settings changed',
  deleted: 'Application deleted',
  disconnected: 'Disconnected',
  access_changed: 'Access changed',
  secret_created: 'New client secret created',
  launch_verified: 'Signed launch confirmed by the app',
  launch_rejected: 'Signed launch refused',
  logout_sent: 'App told about sign-out',
  logout_failed: 'Couldn’t tell the app about sign-out',
  health_failed: 'Scheduled check failed',
  health_recovered: 'Scheduled check passed again',
};

/** GET /v1/oidc/requests/:rid: what the sign-in page shows while it finishes. */
export interface OidcRequestInfo {
  appName: string;
  appLogo: string | null;
  workspaceName: string;
}

// ---------- inputs ----------

const url = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => v === '' || /^https?:\/\/[^\s]+$/i.test(v), 'Use a full address (https://…)');
const httpsOrLocal = (v: string) => {
  try {
    const u = new URL(v);
    if (u.protocol === 'https:') return true;
    // http only for local development.
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch {
    return false;
  }
};
/** Redirect addresses: https (http only on localhost), or an app's own scheme (myapp://). */
const redirectUri = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (v) =>
      httpsOrLocal(v) ||
      (/^[a-z][a-z0-9+.-]{2,}:\/\/[^\s]*$/i.test(v) &&
        !/^(javascript|data|file|vbscript):/i.test(v)),
    'Use https:// (or the app’s own scheme for phone apps)',
  )
  .refine((v) => !v.includes('#'), 'Redirect addresses can’t contain #');

export const AppEnvironmentConfigSchema = z.object({
  websiteUrl: url.default(''),
  loginUrl: url.default(''),
  apiEndpoint: url.default(''),
});

export const AppAccessRuleSchema = z.object({
  mode: z.enum(APP_ACCESS_MODES),
  userIds: z.array(z.string().max(64)).max(5000).default([]),
  groupIds: z.array(z.string().max(64)).max(500).default([]),
  roles: z.array(TenantRoleSchema).max(4).default([]),
  blockedUserIds: z.array(z.string().max(64)).max(5000).default([]),
});

/** A logo: https URL, a path on this server, or a small PNG/JPEG/WebP picture (data: URL). */
export const AppLogoSchema = z
  .string()
  .max(280_000)
  .refine(
    (v) =>
      v === '' ||
      /^https:\/\/[^\s]+$/i.test(v) ||
      /^\/apps\/[a-z0-9-]+\.(svg|png)$/.test(v) ||
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
    'Use an https:// address or a PNG, JPEG or WebP picture',
  );

export const SaveApplicationSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).default(''),
  provider: z.string().trim().max(80).default(''),
  logo: AppLogoSchema.default(''),
  categoryId: z.string().max(64).nullable().default(null),
  /** Short unique id within the workspace (letters, digits, dashes). */
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,39}$/, 'Use 2-40 letters, digits or dashes')
    .optional(),
  authType: z.enum(['oidc', 'signed_launch', 'login_page']),
  /** Check the addresses on a schedule (every 30 minutes) and keep a short history. */
  healthChecks: z.boolean().default(true),
  environment: z.enum(APP_ENVIRONMENTS).default('production'),
  environments: z
    .object({
      production: AppEnvironmentConfigSchema.optional(),
      staging: AppEnvironmentConfigSchema.optional(),
      testing: AppEnvironmentConfigSchema.optional(),
    })
    .default({}),
  oidc: z
    .object({
      publicClient: z.boolean().default(false),
      redirectUris: z.array(redirectUri).max(10).default([]),
      initiateLoginUri: url.default(''),
      postLogoutRedirectUris: z.array(redirectUri).max(10).default([]),
      backchannelLogoutUri: url.default(''),
    })
    .optional(),
  enabled: z.boolean().default(true),
  maintenance: z.boolean().default(false),
  isDefault: z.boolean().default(false),
});
export type SaveApplicationRequest = z.infer<typeof SaveApplicationSchema>;

export const SaveAppCategorySchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#64748b'),
});

export const SaveAppPrefsSchema = z.object({
  order: z.array(z.string().max(64)).max(1000).optional(),
  favourite: z.object({ appId: z.string().max(64), on: z.boolean() }).optional(),
});

export const LaunchAppSchema = z.object({
  /** Phone app: open in the system browser, signed in through a one-time hand-off. */
  handoff: z.boolean().default(false),
});

// ---------- helpers shared by the server and the apps ----------

export interface AppStatusInput {
  authType: AppAuthType;
  enabled: boolean;
  maintenance: boolean;
  websiteUrl: string | null;
  loginUrl: string | null;
  /** Has setting up sign-in begun (the app has a client ID)? Disconnect clears it. */
  oidcStarted: boolean;
  oidcReady: boolean;
  lastTestOk: boolean | null;
  lastTestDetail: string | null;
  lastSignInAt: string | null;
  /** One-click opening over the app's connection; it needs none of the sign-in settings above. */
  oneClick?: OneClickState | null;
  name?: string;
}

/** The card status, from facts only (docs/applications.md → Statuses). */
export function appStatus(a: AppStatusInput): { status: AppStatus; text: string } {
  if (!a.enabled) return { status: 'disabled', text: 'Switched off by an admin.' };
  if (a.maintenance) return { status: 'maintenance', text: 'Under maintenance. Try again later.' };
  if (a.authType === 'self') return { status: 'connected', text: 'You are signed in.' };
  if (a.oneClick === 'ready') return { status: 'connected', text: 'Opens with one click.' };
  if (a.oneClick === 'no_account') {
    const app = a.name ?? 'this app';
    return {
      status: 'no_account',
      text: `You don’t have an account in ${app} yet. Ask your ${a.name ?? 'app'} admin to add you.`,
    };
  }
  if (a.authType === 'login_page') {
    if (!a.loginUrl && !a.websiteUrl)
      return { status: 'not_connected', text: 'No address saved yet.' };
    if (a.lastTestOk === false)
      return { status: 'error', text: a.lastTestDetail ?? 'The last connection test failed.' };
    return {
      status: 'auth_required',
      text: 'No single sign-on yet: you sign in on the app’s own page.',
    };
  }
  const signed = a.authType === 'signed_launch';
  if (!a.oidcStarted) return { status: 'not_connected', text: 'Not set up yet.' };
  if (!a.oidcReady || !a.websiteUrl)
    return {
      status: 'config_required',
      text: signed
        ? 'Some signed launch details are still missing.'
        : 'Some single sign-on details are still missing.',
    };
  if (a.lastTestOk === false)
    return { status: 'error', text: a.lastTestDetail ?? 'The last connection test failed.' };
  if (!a.lastSignInAt)
    return {
      status: 'pending',
      text: signed
        ? 'Set up, waiting for the app to confirm its first signed launch.'
        : 'Set up, waiting for the app’s first SampConnect sign-in.',
    };
  return { status: 'connected', text: signed ? 'Signed launch works.' : 'Single sign-on works.' };
}

/** Sorts cards: this person's order first, then favourites, then by name. */
export function sortApps<T extends { id: string; name: string }>(apps: T[], order: string[]): T[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...apps].sort((a, b) => {
    const pa = pos.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const pb = pos.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });
}

export const hostOf = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    return new URL(u).host;
  } catch {
    return null;
  }
};
