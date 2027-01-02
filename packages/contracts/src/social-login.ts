import { z } from 'zod';
import { nameWithoutInternalRole } from './internal-roles.js';
import { LegalVersionSchema } from './legal-version.js';
import { DeviceInfoSchema, type MfaChallenge, type Session } from './auth.js';
import type { LoginWorkspaceChoice } from './login.js';

/**
 * Social sign-in through the platform's own OpenID Connect server (docs/social-login.md).
 *
 * SampConnect is one OIDC client of that server. The server (a "broker", e.g. Keycloak) talks to
 * Google, LinkedIn, Facebook, X, Apple, Microsoft and the rest; SampConnect never holds their
 * keys. The buttons on the sign-in screens come from the broker's own list of enabled
 * providers, so adding or removing one there changes the screens without an app release.
 */

/** Where the list of enabled providers comes from. */
export const SOCIAL_LIST_SOURCES = ['keycloak', 'endpoint', 'manual'] as const;
export type SocialListSource = (typeof SOCIAL_LIST_SOURCES)[number];

/** One "Continue with …" button. Display data only: nothing secret ever reaches a client. */
export const SocialProviderSchema = z.object({
  /** The broker's alias for the provider; sent back to it as the provider hint. */
  id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/),
  name: z.string().trim().min(1).max(60),
  /** A key of SIGN_IN_GLYPHS (google, linkedin, facebook, x, apple, microsoft…) or generic. */
  icon: z.string().max(40).default('generic'),
  /** A logo the broker serves for providers SampConnect has no glyph for (https only). */
  iconUrl: z.string().url().startsWith('https://').nullable().default(null),
});
export type SocialProvider = z.infer<typeof SocialProviderSchema>;

/** The provider-list contract an "endpoint" broker serves (docs/social-login.md). */
export const BrokerProviderListSchema = z.object({
  providers: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().optional(),
        enabled: z.boolean().default(true),
        display_order: z.number().optional(),
        icon: z.string().optional(),
        icon_url: z.string().optional(),
        type: z.string().optional(),
      }),
    )
    .max(100),
});

export interface SocialProvidersResponse {
  /** False when social sign-in isn't set up or the platform turned it off. */
  enabled: boolean;
  providers: SocialProvider[];
  /** "More ways to sign in": opens the broker's own page with every option. Null = hidden. */
  otherLabel: string | null;
  /** New personal accounts may be created from a social sign-in. */
  signUp: boolean;
  termsUrl: string;
  privacyUrl: string;
  /** "Continue with Sampledge account": one account for every Samp app (docs/sampledge-account.md). */
  sampledge: boolean;
  /** "Create a Sampledge account" on the Sampledge website. Null = its address is not set here. */
  registerUrl: string | null;
}

/** What `/v1/auth/social/start` is for. */
export const SOCIAL_INTENTS = ['login', 'signup'] as const;
export type SocialIntent = (typeof SOCIAL_INTENTS)[number];

const Ticket = z.string().min(20).max(200);
const Verifier = z
  .string()
  .regex(/^[A-Za-z0-9._~-]{43,128}$/)
  .optional();

export const SocialExchangeRequestSchema = z.object({
  code: z.string().min(10).max(200),
  codeVerifier: Verifier,
});

/** What happened after the broker sent the person back. */
export type SocialOutcome =
  | { kind: 'session'; session: Session }
  /** The account has two-step verification: finish with POST /v1/auth/mfa/verify. */
  | { kind: 'mfa'; challenge: MfaChallenge }
  /** This sign-in is linked to accounts in several spaces: the person picks one. */
  | {
      kind: 'choose';
      ticket: string;
      provider: string;
      workspaces: LoginWorkspaceChoice[];
    }
  /** Not linked to any account yet: create one, or sign in once to link an existing one. */
  | {
      kind: 'signup';
      ticket: string;
      provider: string;
      providerName: string;
      profile: {
        name: string;
        email: string | null;
        emailVerified: boolean;
        pictureUrl: string | null;
      };
      /** Creating an account is allowed (platform setting). */
      signUpAllowed: boolean;
      /** The provider gave no verified email: the person must confirm one with a code. */
      emailNeedsCode: boolean;
    };

export const SocialChooseRequestSchema = z.object({
  ticket: Ticket,
  slug: z.string().min(1).max(63),
  device: DeviceInfoSchema,
});

export const SocialEmailCodeRequestSchema = z.object({
  ticket: Ticket,
  email: z.string().trim().toLowerCase().email().max(254),
});

export const SocialRegisterRequestSchema = z.object({
  ticket: Ticket,
  displayName: z.string().trim().min(1).max(80).transform(nameWithoutInternalRole),
  /** Only when the provider gave no verified email (then `emailCode` is required too). */
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  emailCode: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  legalVersion: LegalVersionSchema.optional(),
  acceptTerms: z.literal(true, { message: 'Accept the Terms and Privacy Policy to continue' }),
  device: DeviceInfoSchema,
});
export type SocialRegisterRequest = z.input<typeof SocialRegisterRequestSchema>;

/** Signed in with a password after a social sign-in that wasn't linked: link it now. */
export const SocialClaimRequestSchema = z.object({ ticket: Ticket });

/** Settings → Sign-in methods → Connect another. */
export const SocialLinkStartRequestSchema = z.object({
  provider: SocialProviderSchema.shape.id,
  /** Web: the settings page. App: sampledge://social (then codeChallenge is required). */
  returnTo: z.string().url().max(500),
  codeChallenge: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
});

export interface LinkedIdentity {
  id: string;
  provider: string;
  providerName: string;
  icon: string;
  /** What the provider said, for recognising the account; not used to sign in. */
  email: string | null;
  linkedAt: string;
  lastUsedAt: string | null;
  primary: boolean;
  /** False when the provider is currently turned off on the identity server. */
  available: boolean;
}

export interface AuthActivityItem {
  at: string;
  /** password, password+totp, social:<provider>, sso, organization-link… */
  method: string;
  result: 'success' | 'failure' | 'linked' | 'unlinked';
  providerName: string | null;
  reason: string | null;
  ip: string | null;
  device: string | null;
}

export interface MyIdentitiesResponse {
  identities: LinkedIdentity[];
  /** False for accounts created by a social sign-in until a password is set. */
  hasPassword: boolean;
  /** 'password' or a linked identity id. */
  primary: string;
  /** Providers you could still connect (enabled now and not linked yet). */
  available: SocialProvider[];
  activity: AuthActivityItem[];
}

export const SetPrimarySignInSchema = z.object({ primary: z.string().min(1).max(64) });

// ── Console → Social sign-in ─────────────────────────────────────────────

export const SocialOverridesSchema = z.object({
  /** Provider ids hidden in SampConnect even though the identity server offers them. */
  hidden: z.array(z.string().max(64)).max(100).default([]),
  /** Provider ids in the order the buttons appear; unlisted ones follow the server's order. */
  order: z.array(z.string().max(64)).max(100).default([]),
});
export type SocialOverrides = z.infer<typeof SocialOverridesSchema>;

export interface PlatformSocialProviderRow extends SocialProvider {
  /** Offered by the identity server right now. */
  enabledOnServer: boolean;
  hiddenHere: boolean;
  lastSuccessAt: string | null;
  signIns30d: number;
  failures24h: number;
}

export interface PlatformSocialOverview {
  configured: boolean;
  enabled: boolean;
  source: SocialListSource | null;
  issuer: string | null;
  /** Register these on the identity server. */
  redirectUri: string;
  postLogoutRedirectUri: string;
  appRedirectUri: string;
  /** Why the list couldn't be read, when it couldn't. */
  listError: string | null;
  listFetchedAt: string | null;
  providers: PlatformSocialProviderRow[];
  recentErrors: { at: string; provider: string | null; reason: string }[];
  overrides: SocialOverrides;
}

// ── Console → Social sign-in: sign-in log and linked accounts ───────────

export const SOCIAL_EVENT_RESULTS = ['success', 'failure', 'signup', 'linked', 'unlinked'] as const;
export type SocialEventResult = (typeof SOCIAL_EVENT_RESULTS)[number];

/** Who a row is about, when it is about someone. */
export interface PlatformSocialPerson {
  tenantId: string;
  userId: string;
  name: string;
  email: string;
  /** The organization's name, or "SampConnect Network" for personal accounts. */
  space: string;
  personal: boolean;
}

export interface PlatformSocialEventRow {
  id: string;
  at: string;
  provider: string | null;
  providerName: string | null;
  result: SocialEventResult;
  reason: string | null;
  person: PlatformSocialPerson | null;
  ip: string | null;
  device: string | null;
}

export interface PlatformSocialEventsResponse {
  events: PlatformSocialEventRow[];
  /** Pass as `before` for the next page; null on the last page. */
  next: string | null;
}

export interface PlatformLinkedIdentityRow {
  id: string;
  provider: string;
  providerName: string;
  /** The email the provider gave, which may differ from the account email. */
  providerEmail: string | null;
  emailVerified: boolean;
  primary: boolean;
  linkedAt: string;
  lastUsedAt: string | null;
  person: PlatformSocialPerson | null;
}

export interface PlatformLinkedIdentitiesResponse {
  identities: PlatformLinkedIdentityRow[];
  total: number;
}
