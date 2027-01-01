import { z } from 'zod';
import { nameWithoutInternalRole, titleWithoutInternalRole } from './internal-roles.js';
import { DeviceInfoSchema } from './auth.js';
import { ServerIdSchema } from './ids.js';
import { PartnerAppKeySchema } from './partner-apps.js';

/**
 * Partner provisioning (docs/sampforce-partner.md, docs/sampcrew-partner.md, docs/sampbidx-partner.md,
 * docs/company-chat.md). A partner product (SampForce, SampCrew, any app added in the Console) creates SampConnect organizations and people for its own customers, so
 * nobody registers twice. The partner key is made in the SampConnect Console and can only manage
 * organizations that partner created (or that a Console operator linked to it). It never reads
 * messages, files or calls.
 */

export const PARTNER_KEY_PREFIX = 'pk_';
/**
 * A Samp app that can be a partner: its key in the app list (partner-apps.ts). Each talks through its own module (the
 * same id there).
 */
export type PartnerProduct = string;
/** People per bulk call. */
export const PARTNER_PEOPLE_BATCH = 100;

const ExternalId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:@-]+$/, 'letters, digits and . _ : @ - only');
const Email = z.string().trim().toLowerCase().email().max(254);
/**
 * A web address as browsers compare it (scheme, host, port). People paste what is in their address bar, so a path is
 * dropped, capitals are lowered, and a bare host name means https.
 */
const Origin = z
  .string()
  .trim()
  .transform((o) => {
    const m = /^(?:(https?):\/\/)?([a-z0-9.-]+)(?::(\d{1,5}))?(?:[/?#].*)?$/i.exec(o);
    if (!m) return o;
    const scheme = (m[1] ?? 'https').toLowerCase();
    const port = m[3] && m[3] !== (scheme === 'https' ? '443' : '80') ? `:${m[3]}` : '';
    return `${scheme}://${m[2]!.toLowerCase()}${port}`;
  })
  .pipe(
    z
      .string()
      .regex(/^https?:\/\/[a-z0-9.-]+(:\d+)?$/, 'an address like https://sampforce.example.com'),
  );

/* ---------- Console: partner keys ---------- */

export const CreatePartnerSchema = z.object({
  /** Which product this key belongs to; decides the module its organizations talk through. */
  product: PartnerAppKeySchema.default('sampforce'),
  name: z.string().trim().min(2).max(80).optional(),
  /**
   * A client that runs its own copy of the app, on its own server: that copy gets its own code. Its word about an
   * email is not proof (docs/connecting-apps.md → A client with its own copy).
   */
  copyFor: z.string().trim().min(2).max(80).optional(),
  /** The partner's web addresses: they may show SampConnect inside their pages. */
  origins: z.array(Origin).max(10).default([]),
});
export type CreatePartnerInput = z.input<typeof CreatePartnerSchema>;

export const UpdatePartnerSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  origins: z.array(Origin).max(10).optional(),
});

/* ---------- One connection code for every app (docs/connecting-apps.md) ---------- */

/**
 * Kunal, 2026-12-28: every Samp app connects to SampConnect the same way, with one thing to paste. The connection code
 * carries SampConnect's API address and the app's key together, so nobody types an address or a key by hand. It is
 * as secret as the key inside it. Apps may also send the code itself as their Bearer key.
 */
export const CONNECTION_CODE_PREFIX = 'scc1_';
/** MADP's key (docs/panel-network.md) travels in the same kind of code as the Samp apps' keys. */
export const MADP_KEY_PREFIX = 'scmadp_';

const toB64Url = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** `apiUrl` is SampConnect's API address as apps call it, e.g. `https://connect.example.com/api`. */
export function makeConnectionCode(apiUrl: string, partnerKey: string): string {
  return `${CONNECTION_CODE_PREFIX}${toB64Url(JSON.stringify({ u: apiUrl.replace(/\/+$/, ''), k: partnerKey }))}`;
}

/** The address and key inside a connection code, or null when it is not one. */
export function readConnectionCode(code: string): { apiUrl: string; partnerKey: string } | null {
  const c = code.trim();
  if (!c.startsWith(CONNECTION_CODE_PREFIX)) return null;
  try {
    const v = JSON.parse(fromB64Url(c.slice(CONNECTION_CODE_PREFIX.length))) as {
      u?: unknown;
      k?: unknown;
    };
    if (typeof v.u !== 'string' || !/^https?:\/\//i.test(v.u)) return null;
    if (
      typeof v.k !== 'string' ||
      !(v.k.startsWith(PARTNER_KEY_PREFIX) || v.k.startsWith(MADP_KEY_PREFIX))
    )
      return null;
    return { apiUrl: v.u, partnerKey: v.k };
  } catch {
    return null;
  }
}

/**
 * `PUT /v1/partner/me/origins`: the app tells SampConnect the web addresses it opens SampConnect in, so nobody types
 * them in the Console. Added to the ones already saved (at most 10 in all).
 */
export const PartnerOriginsSchema = z.object({
  origins: z.array(Origin).min(1).max(5),
});

/** Plain http only inside your own network: the notice says that someone is suspended. */
const privateHost = (h: string) =>
  !h.includes('.') || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);

/**
 * Where a Samp app hears that a person was suspended, banned or let back in
 * (docs/safety.md → Connected apps). `null` turns it off.
 */
export const PartnerSafetyNoticeSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((u) => {
      try {
        const x = new URL(u);
        if (x.username || x.password) return false;
        return x.protocol === 'https:' || (x.protocol === 'http:' && privateHost(x.hostname));
      } catch {
        return false;
      }
    }, 'must be an https address')
    .nullable(),
});

/**
 * `PUT /v1/partner/me/open`: the app says where SampConnect opens it already signed in
 * (docs/applications.md → One-click opening). `null` turns it off. No query or fragment: the code is POSTed.
 */
export const PartnerOpenSchema = z.object({
  openUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((u) => {
      try {
        const x = new URL(u);
        if (x.username || x.password || x.search || x.hash) return false;
        return x.protocol === 'https:' || (x.protocol === 'http:' && privateHost(x.hostname));
      } catch {
        return false;
      }
    }, 'must be an https address without a query')
    .nullable(),
});
export const PartnerOpenExchangeSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'is not a code from SampConnect'),
});
/** `POST /v1/partner/open/exchange`: the app's own ids of the company and person to sign in. Answered once. */
export interface PartnerOpenIdentity {
  externalOrgId: string;
  externalUserId: string;
  sampconnectUserId: string;
  /** For display and the log only, never to find the account. */
  email: string;
  /** They passed two-step verification when they signed in to SampConnect. */
  twoStep: boolean;
}

/** What a Samp app is told. Never the message, the reason or who reported it. */
export interface PartnerSafetyStatus {
  externalUserId: string;
  access: 'active' | 'suspended' | 'banned';
  /** When a suspension's time is over. The account can stay locked after it, until `access` is active. */
  until: string | null;
  caseNo: string | null;
}
export interface PartnerSafetyNotice {
  event: 'account.access_changed' | 'test';
  /** When it changed. */
  at: string;
  externalOrgId: string | null;
  person: PartnerSafetyStatus | null;
}

export interface PartnerSafetyNoticeView {
  url: string | null;
  lastAt: string | null;
  lastOk: boolean | null;
  lastError: string | null;
  /** Changes the app has not confirmed yet. */
  waiting: number;
  /** Changes it never confirmed, after every try. */
  failed: number;
}
/** The signing secret is shown once, when the address is saved for the first time or renewed. */
export interface PartnerSafetyNoticeSaved {
  notice: PartnerSafetyNoticeView;
  secret: string | null;
}

export interface PartnerView {
  partnerId: string;
  product: PartnerProduct;
  name: string;
  /** The client whose own copy of the app this is; null for the app's shared installation. */
  copyFor: string | null;
  /** It opens with one click from My Applications. */
  opensSignedIn: boolean;
  keyPrefix: string;
  origins: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  orgCount: number;
  peopleCount: number;
  safetyNotice: PartnerSafetyNoticeView;
}

/** Returned once, when a key is made or renewed. */
export interface PartnerCredentials {
  partner: PartnerView;
  partnerKey: string;
  /** The key and SampConnect's API address in one string to paste in the app (null when the server has no address). */
  connectionCode: string | null;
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
  /** Other Samp apps of the same company in this organization (docs/company-chat.md). */
  alsoIn: PartnerProduct[];
}

/* ---------- One chat per company (docs/company-chat.md) ---------- */

/**
 * A new client of one Samp app that may be a company another app already has here. Nothing is made for it until a
 * Console Admin says whether it is the same company.
 */
export interface CompanyMatchView {
  requestId: string;
  product: PartnerProduct;
  name: string;
  ownerEmail: string;
  createdAt: string;
  candidates: {
    tenantId: string;
    name: string;
    slug: string;
    ownerEmail: string | null;
    people: number;
    products: PartnerProduct[];
  }[];
}

/** `join`: the same company, one organization for both apps. `separate`: another company, its own organization. */
export const CompanyMatchDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('join'), tenantId: ServerIdSchema }),
  z.object({ decision: z.literal('separate') }),
]);
export type CompanyMatchDecision = z.input<typeof CompanyMatchDecisionSchema>;
/**
 * One company that is in SampConnect twice (docs/company-chat.md → Here twice): before the confirmation existed, an app
 * made a second organization, with a second account for people who already had one.
 */
export interface CompanyDoubleOrg {
  tenantId: string;
  name: string;
  slug: string;
  ownerEmail: string | null;
  people: number;
  products: PartnerProduct[];
}
export interface CompanyDoubleView {
  /** The older organization, which stays. */
  into: CompanyDoubleOrg;
  /** The one whose people, chats and files move over. */
  from: CompanyDoubleOrg;
  /** People with an account in both; each keeps one. */
  samePeople: number;
  /** Why it cannot be done now, in words for the Console Admin. */
  blocked: string | null;
  /** A move that stopped half way; pressing the button again finishes it. */
  unfinished: boolean;
}
export const CompanyDoubleDecisionSchema = z.object({
  decision: z.enum(['together', 'separate']),
  intoTenantId: ServerIdSchema,
  fromTenantId: ServerIdSchema,
});
export type CompanyDoubleDecision = z.input<typeof CompanyDoubleDecisionSchema>;
/** `details.reason` of the 409 a partner gets while a company waits for that decision. */
export const COMPANY_MATCH_REASON = 'company_confirmation';

/* ---------- Workplace mode (docs/sampcrew-partner.md → Workplace mode) ---------- */

/**
 * What a partner allows its people to use (SampCrew: Console, plan and Super Workspace switches). Absent keys leave
 * SampConnect's own rules alone. chat, calls and meetings become the organization's (or the person's) feature rules,
 * so every SampConnect app and session follows them; fullApp says whether "Open full SampConnect" may open.
 */
export const PartnerWorkplaceFeaturesSchema = z
  .object({
    chat: z.boolean().optional(),
    voiceCalls: z.boolean().optional(),
    videoCalls: z.boolean().optional(),
    meetings: z.boolean().optional(),
    fullApp: z.boolean().optional(),
  })
  .strict();
export type PartnerWorkplaceFeatures = z.infer<typeof PartnerWorkplaceFeaturesSchema>;

/** The feature rules each workplace switch stands for (off = `access: 'off'` on all of them). */
export const WORKPLACE_FEATURE_KEYS: Record<
  Exclude<keyof PartnerWorkplaceFeatures, 'fullApp'>,
  readonly string[]
> = {
  chat: ['messaging.chat'],
  voiceCalls: ['calls.voice', 'calls.group_voice'],
  videoCalls: ['calls.video', 'calls.group_video'],
  meetings: ['meetings.schedule'],
};

/** How a session opened from a partner behaves: `workplace` (only the organization) or `full` (the whole app). */
/**
 * `communication`: a workplace session whose screens are only communication: messages, groups, calls, contacts,
 * meetings and their settings (SampForce, docs/sampforce-partner.md → Communication only).
 */
export const LAUNCH_MODES = ['workplace', 'communication', 'full'] as const;
export type LaunchMode = (typeof LAUNCH_MODES)[number];

/**
 * `GET /v1/partner/orgs/{org}/people/{person}/workplace-activity`: what is waiting for one person from verified
 * colleagues only (people the partner itself linked, still active). Read from the organization's own data: the
 * person's SampConnect Network (friends, personal chats, games, posts) lives elsewhere and is never read.
 */
export interface WorkplaceSender {
  /** The partner's id for the sender (SampCrew re-checks it against its own live records). */
  externalUserId: string;
  name: string;
}
export interface WorkplaceChat {
  conversationId: string;
  kind: 'direct' | 'group' | 'channel';
  /** Groups and channels; null for a direct chat. */
  name: string | null;
  unread: number;
  /** The person muted this chat in SampConnect (notifyLevel none). */
  muted: boolean;
  /** Someone @mentioned this person in the unread messages. */
  mentioned: boolean;
  last: {
    messageId: string;
    sender: WorkplaceSender;
    at: string;
    /** Only when asked (`preview=1`) and the chat does not hide previews; plain text, cut short. */
    preview: string | null;
  };
}
export interface WorkplaceCall {
  callId: string;
  conversationId: string;
  media: 'audio' | 'video';
  caller: WorkplaceSender;
  startedAt: string;
  /** More than two people in the chat. */
  group: boolean;
}
export interface WorkplaceMeeting {
  meetingId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  organizer: WorkplaceSender;
  response: 'pending' | 'accepted' | 'tentative' | 'declined';
  status: 'scheduled' | 'cancelled';
  /** When it was created or last changed (new invitations and updates sort by it). */
  changedAt: string;
}
export interface WorkplaceActivity {
  generatedAt: string;
  /** Unread messages from verified colleagues, across chats that are not muted. */
  unread: number;
  chats: WorkplaceChat[];
  /** Calls ringing for this person right now. */
  calls: WorkplaceCall[];
  /** Invitations waiting for an answer, meetings in the next 24 hours, and recent changes or cancellations. */
  meetings: WorkplaceMeeting[];
}

/* ---------- Partner API: organizations ---------- */

export const PartnerOrgUpsertSchema = z.object({
  name: z.string().trim().min(2).max(120),
  /** The organization's first person: becomes its SampConnect owner (no password, no invite email). */
  owner: z.object({
    externalUserId: ExternalId,
    email: Email,
    name: z.string().trim().min(1).max(120),
    /**
     * The partner has proved this address belongs to the person (they opened a link or code it emailed, or signed in
     * with a provider that vouched for it). Lets SampConnect join the company's existing organization by itself when
     * this person already owns it here (docs/sampforce-partner.md → Same email, one account).
     */
    emailProved: z.boolean().optional(),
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
  /**
   * Turns on the SampForce calendar sync (docs/sampforce-calendar.md) for this organization with no admin steps:
   * SampConnect saves SampForce's webhook address and signing secret, lets everyone in the organization use it, and
   * (with `issueKey`) answers once with a calendar API key (`sck_…`). Settings an admin already chose (who emails
   * attendees, sync scope) are kept.
   */
  calendar: z
    .object({
      webhookUrl: z.string().trim().url().max(500),
      signingSecret: z.string().trim().min(16).max(200),
      issueKey: z.boolean().default(false),
    })
    .optional(),
  /**
   * Single sign-on into SampForce with no admin steps (docs/applications.md → Made by SampForce): SampConnect sets up
   * the organization's SampForce entry under My Applications (callback and start addresses worked out from the
   * address and sign-in name, as the Connect SampForce wizard does) and answers with the issuer and client ID, plus a
   * client secret when one is made (first time, or `issueSecret`). Shown once; only its hash is kept.
   */
  sso: z
    .object({
      websiteUrl: z.string().trim().url().max(500),
      workspace: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9][a-z0-9-]{2,62}$/),
      issueSecret: z.boolean().default(false),
    })
    .optional(),
  status: z.enum(['active', 'suspended']).default('active'),
  /** What the organization's people may use (absent: leave as it is). */
  features: PartnerWorkplaceFeaturesSchema.optional(),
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
  /** Only when `calendar.issueKey` was asked: the calendar API key (shown once) and the address to call. */
  calendarKey: { key: string; apiBaseUrl: string } | null;
  /** Only when `sso` was asked: where SampForce signs people in, and the secret when one was made in this call. */
  sso: { issuer: string; clientId: string; clientSecret: string | null; appId: string } | null;
}

/* ---------- Partner API: people ---------- */

/**
 * `guest`: someone from outside the organization who talks with it, such as the partner's own support team (the
 * SampForce Console). Guests take no seat, are not in #general, see only their own chats and cannot browse the
 * directory; `dmWith` gives them their chats ready-made.
 * SampCrew uses it for its "SampCrew Support" account, which answers Super Workspace questions.
 */
export const PARTNER_PERSON_ROLES = ['admin', 'member', 'guest'] as const;
export const PARTNER_PERSON_STATUSES = ['active', 'deactivated', 'removed'] as const;

export const PartnerPersonSchema = z.object({
  externalUserId: ExternalId,
  email: Email,
  name: z.string().trim().min(1).max(120).transform(nameWithoutInternalRole),
  /** Job title or workspace, shown on the profile (e.g. "Manager Workspace · Sales"). */
  title: z.string().trim().max(120).nullish().transform(titleWithoutInternalRole),
  phone: z
    .string()
    .trim()
    .regex(/^\+[1-9]\d{6,14}$/)
    .nullish(),
  role: z.enum(PARTNER_PERSON_ROLES).default('member'),
  /** `removed`: left the partner's organization. Their SampConnect account is deactivated, never deleted. */
  status: z.enum(PARTNER_PERSON_STATUSES).default('active'),
  /** This person's own limits inside what the organization allows (absent: leave as it is). */
  features: PartnerWorkplaceFeaturesSchema.optional(),
  /**
   * People of this organization (by the partner's ids) this person should already have a direct chat with, so
   * neither side has to find the other first (e.g. the SampForce Console and each client's Super Workspace admins).
   * Made once; a chat that exists is kept.
   */
  dmWith: z.array(ExternalId).max(50).optional(),
  /**
   * The partner has proved this address belongs to the person (emailed link or code, or a provider that vouched for
   * it). An existing account here with the same email is then linked even when its address was never verified here
   * (docs/sampforce-partner.md → Same email, one account).
   */
  emailProved: z.boolean().optional(),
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

/**
 * Sections a partner may open SampConnect on. With `view: 'embed'` the section is pinned: SampConnect shows only it,
 * without its own menu and top bar, as part of the partner's page (SampForce's Meetings section shows Calendar &
 * Meetings this way).
 */
export const LAUNCH_SECTIONS = ['meetings'] as const;
export type LaunchSection = (typeof LAUNCH_SECTIONS)[number];

export const CreateLaunchRequestSchema = z.object({
  user: z.object({ externalUserId: ExternalId }),
  /** Open this conversation after sign-in. */
  conversationId: ServerIdSchema.optional(),
  /**
   * Open the direct chat with this other person of the organization (the partner's id for them), made if there is
   * none yet. Used by SampForce's chat buttons on a person (docs/sampforce-partner.md → Communication only).
   */
  withUser: z.object({ externalUserId: ExternalId }).optional(),
  /** Open this section after sign-in (pinned when embedded). */
  section: z.enum(LAUNCH_SECTIONS).optional(),
  /** `embed`: shown inside the partner's page; `tab`: the full app in its own tab. */
  view: z.enum(['embed', 'tab']).default('tab'),
  /**
   * `workplace`: the session sees only the organization (no Network, personal chats, games or social; docs/
   * sampcrew-partner.md → Workplace mode). `full`: the whole app. Default: workplace for embed, full for tab.
   */
  mode: z.enum(LAUNCH_MODES).optional(),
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

// ─── Support conversations (docs/sampcrew-partner.md → Support conversations) ──────────────────

/**
 * `PUT /v1/partner/orgs/{org}/support-conversations/{ref}`: the group conversation for one support
 * question in the partner's product (`ref` is the partner's id for the question). Made the first
 * time, by the person who asked; later calls add people who are not in it yet (never remove
 * anyone). Everyone named must already have an account through the partner (people endpoint).
 */
export const SupportConversationUpsertSchema = z.object({
  title: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(250).optional(),
  ownerExternalUserId: ExternalId,
  memberExternalUserIds: z.array(ExternalId).max(50).default([]),
});
export type SupportConversationUpsert = z.input<typeof SupportConversationUpsertSchema>;

export interface SupportConversationResult {
  conversationId: string;
  created: boolean;
  /** People added by this call. */
  added: number;
  /** People named who have no active account yet (made by the next people call). */
  missing: string[];
}

/**
 * `POST /v1/partner/orgs/{org}/support-conversations/{ref}/messages`: a message in the
 * conversation, from a member (`externalUserId`) or, with `externalUserId` null, a notice from
 * the partner (status changes). `clientMessageId` makes it safe to send again: the same id is
 * never posted twice.
 */
export const SupportMessageSchema = z.object({
  clientMessageId: z.string().uuid(),
  externalUserId: ExternalId.nullable().default(null),
  text: z.string().trim().min(1).max(4000),
});
export type SupportMessageInput = z.input<typeof SupportMessageSchema>;

export interface SupportMessageResult {
  messageId: string;
  duplicate: boolean;
}

/**
 * GET /v1/me/partner-circle: the people of your company that any of its Samp apps linked (docs/company-chat.md).
 * Shown inside one of them, SampConnect notifies only for these people; opened on its own, for everyone.
 */
export interface PartnerCircle {
  /** Whether you yourself are linked by a partner app here (false: there is no circle for you). */
  linked: boolean;
  /** SampConnect user ids of the other active people. */
  userIds: string[];
  /** Which Samp apps each person uses, you included. Empty while the company uses only one. */
  apps: Record<string, PartnerProduct[]>;
  /** This session was opened inside a Samp app: only that app's chats are in it (docs/app-chats.md). */
  via: PartnerProduct | null;
}
