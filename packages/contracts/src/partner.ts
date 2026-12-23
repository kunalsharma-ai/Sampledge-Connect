import { z } from 'zod';
import { DeviceInfoSchema } from './auth.js';
import { ServerIdSchema } from './ids.js';

/**
 * Partner provisioning (docs/sampforce-partner.md, docs/sampcrew-partner.md). A partner product
 * (SampForce, SampCrew) creates SampConnect organizations and people for its own customers, so
 * nobody registers twice. The partner key is made in the SampConnect Console and can only manage
 * organizations that partner created (or that a Console operator linked to it). It never reads
 * messages, files or calls.
 */

export const PARTNER_KEY_PREFIX = 'pk_';
/** The Sampledge products that can be partners. Each talks through its own module (`sampforce`, `sampcrew`). */
export const PARTNER_PRODUCTS = ['sampforce', 'sampcrew'] as const;
export type PartnerProduct = (typeof PARTNER_PRODUCTS)[number];
export const PARTNER_PRODUCT_NAMES: Record<PartnerProduct, string> = {
  sampforce: 'SampForce',
  sampcrew: 'SampCrew',
};
/** People per bulk call. */
export const PARTNER_PEOPLE_BATCH = 100;

const ExternalId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:@-]+$/, 'letters, digits and . _ : @ - only');
const Email = z.string().trim().toLowerCase().email().max(254);
const Origin = z
  .string()
  .trim()
  .transform((o) => o.replace(/\/+$/, ''))
  .pipe(z.string().regex(/^https?:\/\/[^/\s]+$/, 'an address like https://sampforce.example.com'));

/* ---------- Console: partner keys ---------- */

export const CreatePartnerSchema = z.object({
  /** Which product this key belongs to; decides the module its organizations talk through. */
  product: z.enum(PARTNER_PRODUCTS).default('sampforce'),
  name: z.string().trim().min(2).max(80).optional(),
  /** The partner's web addresses: they may show SampConnect inside their pages. */
  origins: z.array(Origin).max(10).default([]),
});
export type CreatePartnerInput = z.input<typeof CreatePartnerSchema>;

export const UpdatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  origins: z.array(Origin).max(10).optional(),
});

export interface PartnerView {
  partnerId: string;
  product: PartnerProduct;
  name: string;
  keyPrefix: string;
  origins: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  orgCount: number;
  peopleCount: number;
}

/** Returned once, when a key is made or renewed. */
export interface PartnerCredentials {
  partner: PartnerView;
  partnerKey: string;
}

/**
 * Console: an organization that already used SampConnect before the partner did becomes one of the
 * partner's organizations. Its people, chats and settings stay as they are; the partner's people
 * are then linked to the accounts that already have their email in that organization.
 */
export const AdoptPartnerOrgSchema = z.object({
  /** The organization's address name in SampConnect (its slug). */
  tenantSlug: z.string().trim().toLowerCase().min(2).max(60),
  /** The partner's own id for that client (what the partner will call it). */
  externalOrgId: ExternalId,
});
export type AdoptPartnerOrgInput = z.input<typeof AdoptPartnerOrgSchema>;

export interface PartnerOrgLinkView {
  externalOrgId: string;
  tenantId: string;
  slug: string;
  name: string;
  status: string;
  /** How it came to the partner: made by the partner's API, or linked by a Console operator. */
  origin: 'created' | 'adopted';
  people: number;
  createdAt: string;
}

/* ---------- Partner API: organizations ---------- */

export const PartnerOrgUpsertSchema = z.object({
  name: z.string().trim().min(2).max(120),
  /** The organization's first person: becomes its SampConnect owner (no password, no invite email). */
  owner: z.object({
    externalUserId: ExternalId,
    email: Email,
    name: z.string().trim().min(1).max(120),
  }),
  /**
   * The partner's own server, if SampConnect should call it back (module actions, health). Saved
   * on the organization's partner module and switched to live mode when an API key comes with it.
   */
  module: z
    .object({
      baseUrl: z.string().trim().url().max(500),
      apiKey: z.string().trim().min(8).max(500).optional(),
    })
    .optional(),
  /** Ask for a fresh module key (the old one stops working). Always true for a new organization. */
  issueModuleKey: z.boolean().default(false),
  status: z.enum(['active', 'suspended']).default('active'),
});
export type PartnerOrgUpsert = z.input<typeof PartnerOrgUpsertSchema>;

export interface PartnerOrgResult {
  externalOrgId: string;
  tenantId: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  created: boolean;
  ownerUserId: string;
  /** Only when a key was issued in this call. */
  moduleKey: { connectApiKey: string; signingSecret: string } | null;
}

/* ---------- Partner API: people ---------- */

export const PARTNER_PERSON_ROLES = ['admin', 'member'] as const;
export const PARTNER_PERSON_STATUSES = ['active', 'deactivated', 'removed'] as const;

export const PartnerPersonSchema = z.object({
  externalUserId: ExternalId,
  email: Email,
  name: z.string().trim().min(1).max(120),
  /** Job title or workspace, shown on the profile (e.g. "Manager Workspace · Sales"). */
  title: z.string().trim().max(120).nullish(),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/)
    .nullish(),
  role: z.enum(PARTNER_PERSON_ROLES).default('member'),
  /** `removed`: left the partner's organization. Their SampConnect account is deactivated, never deleted. */
  status: z.enum(PARTNER_PERSON_STATUSES).default('active'),
});
export type PartnerPerson = z.input<typeof PartnerPersonSchema>;

export const PartnerPeopleUpsertSchema = z.object({
  people: z.array(PartnerPersonSchema).min(1).max(PARTNER_PEOPLE_BATCH),
});

export const PARTNER_PERSON_OUTCOMES = [
  'created',
  'linked',
  'updated',
  'unchanged',
  'deactivated',
  'failed',
] as const;

export interface PartnerPersonResult {
  externalUserId: string;
  /** SampConnect user id; null when it failed. */
  userId: string | null;
  outcome: (typeof PARTNER_PERSON_OUTCOMES)[number];
  /** Why it failed, in words a person understands (seat limit, email used by someone else...). */
  error: string | null;
}

export interface PartnerPeopleResult {
  results: PartnerPersonResult[];
}

/** `POST /v1/partner/orgs/{org}/people/{person}/sign-out`: ends the sessions the partner opened (launch). */
export interface PartnerSignOutResult {
  externalUserId: string;
  /** Sessions ended now (only those opened from the partner; the person's phone and own sign-ins stay). */
  ended: number;
}

export interface PartnerMe {
  partnerId: string;
  product: PartnerProduct;
  name: string;
  origins: string[];
  orgCount: number;
  /** SampConnect's web address (launch addresses start with it); null when the server has none set. */
  webUrl: string | null;
}

/* ---------- Launch (module key) ---------- */

export const CreateLaunchRequestSchema = z.object({
  user: z.object({ externalUserId: ExternalId }),
  /** Open this conversation after sign-in. */
  conversationId: ServerIdSchema.optional(),
  /** `embed`: shown inside the partner's page; `tab`: the full app in its own tab. */
  view: z.enum(['embed', 'tab']).default('tab'),
  /** Shown in the person's device list. */
  deviceName: z.string().trim().min(1).max(60).optional(),
});
export type CreateLaunchRequest = z.input<typeof CreateLaunchRequestSchema>;

export interface LaunchTicket {
  /** One use, one minute. */
  code: string;
  expiresAt: string;
  userId: string;
  /** `{web}/launch#code=…&u=…`: the code travels in the fragment, so no server or log sees it. */
  url: string;
}

export const LaunchExchangeRequestSchema = z.object({
  code: z.string().min(20).max(200),
  device: DeviceInfoSchema,
});

/**
 * GET /v1/me/partner-circle: the people in your organization that your partner app (SampForce or SampCrew) linked
 * (docs/sampforce-partner.md → Inside SampForce). Shown inside it, SampConnect notifies only for them; opened on its
 * own, for everyone.
 */
export interface PartnerCircle {
  /** Whether you yourself are linked by a partner app here (false: there is no circle for you). */
  linked: boolean;
  /** SampConnect user ids of the same partner's other active people in your organization. */
  userIds: string[];
}
