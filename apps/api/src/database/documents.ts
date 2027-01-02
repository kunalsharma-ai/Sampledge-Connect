import type {
  BenefitBrandValues,
  BenefitCategoryValues,
  BenefitCheck,
  BenefitDelivery,
  BenefitGameKind,
  BenefitCampaignValues,
  BenefitGameValues,
  BenefitOfferInfo,
  BenefitOrderState,
  BenefitPart,
  BenefitReward,
  BenefitRewardValues,
  BenefitSettings,
  BenefitSource,
  BenefitTurn,
  ApplicationStatus,
  CpColor,
  CpFormat,
  CpIcon,
  CpLink,
  CpReaction,
  CpSettings,
  CpState,
  JobCompanySize,
  JobInterview,
  JobMark,
  JobValues,
  JobWishes,
  JobSettings,
  LearnBookInput,
} from '@sampledge/contracts';
import type { BotFlow, BotReply, BotState, BotStatus, WebchatSettings } from '@sampledge/contracts';
import type {
  BookingServiceItem,
  BusinessSavedReport,
  ClaimState,
  EntryKind,
  FeedbackAbout,
  FeedbackQuestion,
  FeedbackSettings,
  LoyaltySettings,
  ApiScope,
  BusinessLevels,
  BusinessModuleKey,
  HelpArticle,
  SupportSettings,
  TicketPriority,
  TicketSource,
  TicketStatus,
  DeliveryState,
  EnquiryForm,
  HookEvent,
  LinksPage,
  RewardKind,
  BookingSettings,
  BookingStep,
  ServicePlace,
  Coupon,
  OrderLine,
  OrderStatus,
  OrderTotals,
  PayGateway,
  PayMethod,
  Product,
  ReceiveWay,
  ReturnState,
  ShopCollection,
  ShopSettings,
} from '@sampledge/contracts';
import type { CreativeMessage } from '@sampledge/contracts';
import type { LegalTexts } from '@sampledge/contracts';
import type { ReadyGroupId } from '@sampledge/contracts';
import type { AvatarStickerMessage } from '@sampledge/contracts';
import type { RecordingEndReason, RecordingRequestStatus } from '@sampledge/contracts';
import type { StreakState } from '@sampledge/contracts';
import type { RoomRecord } from '@sampledge/contracts';
import type { SupportRoute, SupportSide, SupportStatus, SupportTopic } from '@sampledge/contracts';
import type { GameRecord } from '@sampledge/contracts';
import type { LoopChange, LoopRecord } from '@sampledge/contracts';
import type {
  BookingFormat,
  BookingQuestionKey,
  ConnectorProvider,
  ConversationKind,
  ConversationRole,
  MessageContent,
  MessageType,
  MinutesActionItem,
  MinutesAttendee,
  MinutesEditableField,
  MinutesSettings,
  MinutesSources,
  RecordingKind,
  CalendarPrefs,
  Recurrence,
  TenantRole,
  TenantPermission,
  WorkspaceLimits,
} from '@sampledge/contracts';

/**
 * MongoDB document shapes. `_id` values are ObjectId hex strings, so every
 * reference field is a plain string and ids round-trip to clients unchanged.
 */
interface TenantOwned {
  _id: string;
  tenantId: string;
}

export interface TenantDoc {
  _id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  /** Service ended by the console (docs/console-control.md); status is suspended too. */
  termination?: {
    at: Date;
    by: string;
    byName: string;
    reason: string;
    previousStatus: 'active' | 'suspended';
    /** What the subscription was, put back by Reinstate. */
    subscription: { status: string; currentPeriodEnd: Date | null } | null;
  } | null;
  /** Emergency lockdown by the console; status is suspended too. */
  lockdown?: { at: Date; by: string; byName: string; reason: string } | null;
  /** What nobody in the organization can undo (docs/console-control.md → Rules). */
  consoleRules?: {
    denied: TenantPermission[];
    lockRolePermissions: boolean;
    lockSignIn: boolean;
    updatedAt: Date;
    byName: string;
  } | null;
  plan: 'trial' | 'starter' | 'professional' | 'business' | 'enterprise';
  /** Client record captured by SampConnect's team when they created this workspace. */
  client?: {
    legalName: string | null;
    industry: string | null;
    size: string | null;
    country: string | null;
    website: string | null;
    address: string | null;
    taxId: string | null;
    notes: string | null;
    billingContact: { name: string | null; email: string | null; phone: string | null };
    owner: { name: string; email: string; phone: string | null; title: string | null };
    createdBy: string | null;
    createdByName: string | null;
    createdAt: Date;
  } | null;
  /** White-label settings (see BrandingInputSchema); older tenants may have none. */
  branding: Record<string, unknown> | null;
  /** Birthdays and achievements (CelebrationPolicySchema): Administration → Celebrations. */
  celebrationPolicy?: Record<string, unknown>;
  /** Knowledge Hub rules (docs/knowledge-hub.md); absent = defaults. */
  knowledgePolicy?: Record<string, unknown>;
  /** Greeting cards (see GreetingPolicySchema): Administration → Greeting cards. Missing = on. */
  greetingPolicy?: { enabled: boolean; hiddenCategories: string[] };
  /** GIF rules (see GifPolicySchema): Settings → Messages → GIFs. Missing = on with defaults. */
  gifPolicy?: Record<string, unknown>;
  /** Chat theme default and allowed list (see ChatThemePolicySchema); absent = all allowed. */
  /** Trinity Theme Studio: the organization's rules and its own zone themes. */
  zoneThemePolicy?: Record<string, unknown>;
  zoneThemes?: Record<string, unknown>[];
  chatThemePolicy?: {
    defaultThemeId: string;
    allowed: string[] | null;
    allowCustomImages?: boolean;
  } | null;
  /** Icon rules and the workspace's own icons (IconPolicySchema, IconPrefsSchema): docs/iconverse.md. */
  iconPolicy?: Record<string, unknown>;
  iconDefaults?: Record<string, unknown>;
  /** 'shared' today; 'dedicated:<dbName>' is the enterprise upgrade path. */
  dataPlacement: string;
  createdAt: Date;
  /** 'network' marks the one reserved SampConnect Network tenant (docs/network.md). */
  kind?: 'organization' | 'network' | 'console';
  /** Set by a Console Admin (docs/console-admin.md); nobody in it can sign in meanwhile. */
  suspension?: { at: Date; reason: string; byName: string } | null;
  /** Total users and integrations, set by the console (docs/hierarchy.md). Missing = no limits. */
  limits?: Partial<WorkspaceLimits> | null;
  /**
   * Archived in the console (its Delete button): status is `suspended` too, so nobody signs in.
   * Everything is kept and Restore puts `previousStatus` back (docs/hierarchy.md → Archive).
   */
  archive?: {
    at: Date;
    by: string;
    byName: string;
    reason: string | null;
    previousStatus: 'active' | 'suspended';
  } | null;
  /**
   * Its people, chats and files moved to this organization (docs/company-chat.md → Here twice). Its folder still holds
   * files the other one uses, so it is never opened again nor erased.
   */
  mergedInto?: string | null;
  /** Permanent deletion of an archived organization: erased at `scheduledFor` unless cancelled. */
  deletion?: {
    scheduledFor: Date;
    requestedAt: Date;
    requestedBy: string;
    previousStatus: 'active' | 'suspended';
    purgingAt?: Date | null;
  } | null;
  /** What admins and members may do here, set by its Super Admins; absent = the standard. */
  permissions?: Record<string, string[]> | null;
  /** File sharing rules (see FileSharingPolicySchema); absent = the defaults. */
  fileSharing?: unknown;
  /** Message editing rules (see MessageEditingPolicySchema); absent = editing on, no limit. */
  messageEditing?: {
    allowEditing: boolean;
    editWindowMinutes: number | null;
    historyVisibleTo: 'everyone' | 'moderators';
  } | null;
  /** Made by a partner (docs/sampforce-partner.md). */
  partner?: { partnerId: string; name: string; externalOrgId: string } | null;
  /** SampForce's plan dates for an organization it made (docs/plan-expiry.md); they rule its expiry. */
  partnerPlan?: {
    planName: string;
    endsAt: Date | null;
    graceEndsAt: Date | null;
    updatedAt: Date;
    /** The app whose plan this is; absent before several apps could share an organization. */
    product?: import('@sampledge/contracts').PartnerProduct;
  } | null;
  /** Every app's plan, by partner id; `partnerPlan` is the one that lasts longest (docs/company-chat.md). */
  partnerPlans?: Record<string, NonNullable<TenantDoc['partnerPlan']>> | null;
  /** Plan expiry state and the Console Admin's choices for this organization (docs/plan-expiry.md). */
  planExpiry?: {
    override?: import('@sampledge/contracts').PlanExpiryOverride | null;
    extendedUntil?: Date | null;
    unlockedUntil?: Date | null;
    /** What the sweep last recorded, to notice a renewal. */
    lastStage?: import('@sampledge/contracts').PlanExpiryStage;
    renewedAt?: Date | null;
  } | null;
  /** Console: what this workspace may do on the SampConnect channel (docs/broadcasts.md). */
  /** Business: chatbots, websites and website chats a day the Console allows. */
  businessSupport?: {
    maxChatbots: number | null;
    maxWebsites: number | null;
    webChatsPerDay: number | null;
    maxWorkflows?: number | null;
    webhooks?: boolean;
    maxProducts?: number | null;
    maxServices?: number | null;
    maxReports?: number | null;
    maxMembers?: number | null;
    maxApiKeys?: number | null;
    maxHooks?: number | null;
    maxForms?: number | null;
    maxArticles?: number | null;
    onlinePayments?: boolean;
  };
  businessReach?: { dailyMessages: number | null; everyone: boolean };
}

/** One recorded plan expiry stage (docs/plan-expiry.md), unique per organization and key. */
export interface PlanExpiryEventDoc {
  _id: string;
  tenantId: string;
  key: string;
  kind: import('@sampledge/contracts').PlanExpiryEventKind;
  endsAt: Date | null;
  at: Date;
}

/**
 * Global: a social sign-in identity linked to an account (docs/social-login.md). The stable key
 * is the OIDC server's issuer + subject; email is kept only to help people recognise it.
 */
export interface SocialIdentityDoc {
  _id: string;
  issuer: string;
  subject: string;
  /** The broker alias of the upstream provider (google, linkedin…), or 'oidc' when unknown. */
  provider: string;
  providerName: string;
  tenantId: string;
  userId: string;
  email: string | null;
  emailVerified: boolean;
  primary: boolean;
  linkedAt: Date;
  lastUsedAt: Date | null;
  /** The person is suspended in every Samp app (docs/sampledge-account.md → Suspending). */
  blocked?: boolean;
}

/** Global: whether a person may use any Samp app, as the Master Console last said. */
export interface SampledgePersonDoc {
  _id: string;
  issuer: string;
  subject: string;
  active: boolean;
  /** When it was decided: an older message changes nothing. */
  at: Date;
}

/** The Sampledge sign-in behind a device session. */
export interface IdentitySession {
  issuer: string;
  subject: string;
  /** The identity server's session, which its log-out message names. */
  sid: string | null;
  /** Encrypted. Only sent back to the identity server to log out there. */
  idToken: string | null;
}

/** Global: social sign-in attempts, for the admin health view and "Recent sign-in activity". */
export interface SocialAuthEventDoc {
  _id: string;
  at: Date;
  provider: string | null;
  result: 'success' | 'failure' | 'signup' | 'linked' | 'unlinked';
  reason: string | null;
  tenantId: string | null;
  userId: string | null;
  ip: string | null;
  device: string | null;
}

/** Global, one document (`_id: 'social'`): Console Admin display choices for social sign-in. */
export interface SocialPrefsDoc {
  _id: 'social';
  hidden: string[];
  order: string[];
  updatedAt: Date;
  updatedBy: string | null;
}

/**
 * Global: what one part of the app (or, for `_platform`, the servers) did in one hour
 * (docs/monitoring.md → System health in the console). `_id` = `<hour>|<module>`.
 */
export interface HealthHourDoc {
  _id: string;
  at: Date;
  module: string;
  requests?: number;
  errors?: number;
  ms?: number;
  /** Timed requests per time band, by band number. */
  bands?: Record<string, number>;
  filesOpened?: number;
  /** `_platform` only: minutes of the hour a server saved in, and those the cache was away. */
  up?: Record<string, true>;
  cacheDown?: Record<string, true>;
  connections?: number;
  failedJobs?: Record<string, number>;
  appErrors?: Record<string, number>;
}

/** Global: a problem the health alerts found (docs/monitoring.md → Health alerts). */
export interface HealthAlertDoc {
  _id: string;
  /** `<kind>|<part or job>`: at most one open problem each. */
  key: string;
  kind: import('@sampledge/contracts').HealthAlertKind;
  subject: string | null;
  open: boolean;
  startedAt: Date;
  /** Back under the limit since then; it is over after a while of that. */
  clearSince: Date | null;
  endedAt: Date | null;
  value: number;
  worst: number;
  limit: number;
  takenBy: { userId: string; name: string; at: Date } | null;
  emailed: number | null;
}

/** Global: an announcement from console admins (docs/maintenance.md). */
export interface SystemAnnouncementDoc extends Omit<
  import('@sampledge/contracts').AnnouncementInput,
  'startsAt' | 'endsAt'
> {
  _id: string;
  startsAt: Date | null;
  endsAt: Date | null;
  createdAt: Date;
  createdBy: string | null;
  /** The name at the time, for the console's list. */
  createdByName: string | null;
}

/** Global: a change waiting to be published (docs/configuration.md). `_id` is `<part>:<key>`. */
export interface ConfigDraftDoc {
  _id: string;
  part: 'plans' | 'features' | 'menus';
  key: string;
  /** Its name at the time, for when it is deleted meanwhile. */
  label: string;
  /** The live setting when it was drafted, and what it should become. */
  before: unknown;
  after: unknown;
  at: Date;
  byId: string;
  byName: string | null;
}

/** Global: the console's settings at one moment (docs/configuration.md). Never secrets. */
export interface ConfigVersionDoc {
  _id: string;
  name: string;
  reason: import('@sampledge/contracts').ConfigVersionReason;
  state: import('../system/config-state.js').ConfigState;
  at: Date;
  byId: string;
  byName: string | null;
}

/** Someone closed an announcement; erased with their organization. */
export interface AnnouncementDismissalDoc {
  /** `<announcement>:<tenant>:<user>` */
  _id: string;
  tenantId: string;
  userId: string;
  announcementId: string;
  at: Date;
}

/** Global: use of SampConnect on one day (UTC), counts only. */
export interface HealthDayDoc {
  _id: string;
  at: Date;
  people?: number;
  people30?: number;
  messages: number;
  calls: number;
  games: number;
  uploads: number;
  uploadBytes: number;
  /** Counted after the day ended. */
  final: boolean;
}

/** Global: platform-wide settings kept by Console Admins (`_id` names the setting). */
export interface PlatformSettingDoc {
  _id:
    | 'permissions'
    | 'activity'
    | 'content'
    | 'signup'
    | 'storage'
    | 'game-rewards'
    | 'safety'
    | 'health-alerts'
    | 'engagement'
    | 'maintenance'
    | 'copy-protection'
    | 'password_policy'
    | 'audit_chain'
    | 'plan-expiry'
    | 'site';
  /** site: the public website (docs/public-site.md → Settings). */
  site?: { rev: number; settings: unknown };
  /** password_policy: merged over the defaults on read (docs/console-control.md → Security). */
  passwordPolicy?: Partial<import('@sampledge/contracts').PasswordPolicy> | null;
  /** audit_chain: how far the console's audit log got, so removed last entries show. */
  auditSeq?: number;
  /** plan-expiry: the Console Admin's default rules (docs/plan-expiry.md); read with parsePlanExpiryRules. */
  planExpiry?: Partial<import('@sampledge/contracts').PlanExpiryRules> | null;
  /** maintenance: merged over the defaults on read (docs/maintenance.md). */
  maintenance?: Partial<import('@sampledge/contracts').MaintenanceSettings> | null;
  /** copy-protection: false once the console switched it off (docs/copy-protection.md). */
  copyProtection?: boolean;
  /** health-alerts: merged over the defaults on read (docs/monitoring.md → Health alerts). */
  healthAlerts?: Partial<import('@sampledge/contracts').HealthAlertSettings> | null;
  /** engagement: every version of the streak and reward rules (docs/streaks.md → Console). */
  engagement?: {
    id: string;
    config: unknown;
    createdAt: Date;
    createdBy: string | null;
    note: string | null;
  }[];
  /** engagement: times nobody loses a streak (outages found by the server, maintenance). */
  protectedWindows?: import('@sampledge/contracts').ProtectedWindow[];
  /** engagement: the last time the streak sweep ran (a gap means SampConnect was down). */
  beatAt?: Date | null;
  /** engagement: since when streaks are switched off for everyone. */
  offSince?: Date | null;
  /** game-rewards: every version of the game reward rules (docs/games-hub.md → Rewards). */
  gameRewards?: {
    id: string;
    config: import('@sampledge/contracts').GameRewardConfig;
    effectiveFrom: Date;
    createdAt: Date;
    createdBy: string | null;
    note: string | null;
  }[];
  /** safety: platform safety settings (docs/safety.md), merged over the defaults on read. */
  safety?: Partial<import('@sampledge/contracts').SafetySettings> | null;
  /** safety: bumped on every settings, dictionary or rule change (engines rebuild). */
  version?: number;
  /** storage: default workspace capacity and personal-account size (docs/storage-quotas.md). */
  storage?: import('@sampledge/contracts').StorageDefaults | null;
  /** signup: may companies create their own workspace at /register (absent = env default). */
  workspaceSignup?: boolean;
  /** permissions: the default policy for every organization. */
  policy?: Record<string, string[]> | null;
  /** activity: keep audit entries this many days (null = forever). */
  retentionDays?: number | null;
  /** content: the Content Studio rules (ContentPolicy; merged over the defaults on read). */
  content?: Partial<import('@sampledge/contracts').ContentPolicy> | null;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Global: a work account with a platform role (docs/console-admin.md). */
export interface PlatformAdminDoc {
  _id: string;
  tenantId: string;
  userId: string;
  email: string;
  role: 'owner' | 'admin' | 'billing' | 'support' | 'moderator';
  addedAt: Date;
  addedBy: string | null;
  bootstrap?: boolean;
}

/** Global: what Console Admins did, across organizations. */
export interface PlatformAuditDoc {
  _id: string;
  action: string;
  at: Date;
  /** The organization it affected. */
  tenantId: string | null;
  actor: { tenantId: string; userId: string; name: string; email: string; orgName: string } | null;
  target: { type: string; id: string; label: string } | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  /** Tamper-evident chain (docs/console-control.md → Audit); absent on entries before it. */
  seq?: number;
  prevHash?: string;
  hash?: string;
}

export interface UserDoc extends TenantOwned {
  /** Email copies of Your Voice answers (docs/your-voice.md); absent = on. */
  voiceEmail?: boolean;
  email: string;
  passwordHash: string;
  /** An admin or SampConnect reset the password: a new one must be chosen at next sign-in. */
  mustChangePassword?: boolean;
  passwordChangedAt?: Date | null;
  /**
   * Created by a social sign-in: the stored hash is random and nobody knows it. Cleared when
   * the person sets a password (forgot password). Guards unlinking the last sign-in method.
   */
  passwordUnset?: boolean;
  /** The terms, offers and privacy texts this person agreed to at sign-up (docs/legal-texts.md). */
  legal?: { version: number; at: Date };
  /** Invited by email and not activated yet: nobody knows a password for the account. */
  pendingInvite?: boolean;
  /** Opened a link we emailed to this address. */
  emailVerifiedAt?: Date | null;
  displayName: string;
  title: string | null;
  status: 'active' | 'deactivated';
  /** Suspended or locked (docs/account-management.md). Blocks sign-in while it lasts. */
  hold?: {
    kind: 'suspended' | 'locked';
    reason: string;
    by: 'sampconnect' | 'workspace';
    byName: string;
    at: Date;
    until: Date | null;
  } | null;
  /** Access ended by the console (status is deactivated too); records are kept. */
  terminated?: { at: Date; byName: string; reason: string } | null;
  /** Archived since (status is deactivated too); docs/hierarchy.md → Archive. */
  removedAt?: Date | null;
  archivedByName?: string | null;
  archiveReason?: string | null;
  /** Permanently deleted: personal details erased, kept only so records still resolve. */
  deletedAt?: Date | null;
  /** Joined into this account of the same person (docs/network.md → One e-mail, one account). */
  mergedInto?: string | null;
  createdAt: Date;
  /** Profile (edited by the person on PATCH /v1/me/profile). */
  department?: string | null;
  /** Work accounts: don't list me in SampConnect Network even when my organization lists members. */
  networkUnlisted?: boolean;
  /** E.164 since sign-up asks with the country picker; older profiles may hold free text. */
  phone?: string | null;
  /** ISO 3166-1 alpha-2 country, e.g. "IN". */
  country?: string | null;
  bio?: string | null;
  timeZone?: string | null;
  /** Key of the current row in `user_avatars`; a new key per photo. */
  avatarKey?: string | null;
  /** The studio design behind the current photo or cover, when there is one. */
  photoLook?: import('@sampledge/contracts').PhotoLook | null;
  coverLook?: import('@sampledge/contracts').CoverLook | null;
  /** Avatar & Cover Studio: favourite designs and the last ones used, newest first. */
  lookPrefs?: { favourites?: string[]; recent?: string[] };
  /**
   * SampConnect Network work identities: the organization account's photo
   * (`/v1/avatars/<home tenant>/<key>`), shown while the network account has none (issue #143).
   */
  linkedAvatarUrl?: string | null;
  /** The congratulations for a complete profile were shown (docs/profiles.md → Blue tick). */
  completeCelebratedAt?: Date | null;
  /** Filled in and not published (docs/profiles.md → Draft). Never part of any profile. */
  profileDraft?: { step: string; data: string; savedAt: Date } | null;
  /**
   * Basic information (docs/profiles.md → Basic information): the panel's answers, the person's own
   * and the changes, encrypted. Which audience a line has is not a secret and stands beside it.
   */
  profileBasics?: {
    sealed: string;
    audiences: Partial<Record<string, 'everyone' | 'connections' | 'nobody'>>;
    panelAt: Date | null;
  } | null;
  /** Attributes and the status badge (docs/profiles.md → Attributes, Status badge). */
  profileIdentity?: {
    primary?: string | null;
    secondary?: string[];
    autoHeadline?: boolean;
    /** "Yes, show this about me", for a caregiver or patient attribute. */
    sensitiveOkAt?: Date | null;
    verification?: Record<
      string,
      {
        state: 'waiting' | 'verified' | 'refused';
        note: string;
        askedAt: Date;
        decidedAt: Date | null;
        decidedBy: string | null;
        answer: string | null;
      }
    >;
    badge?: {
      kind: string;
      text: string | null;
      style: 'pill' | 'ring' | 'ribbon' | 'outline';
      color: string;
      audience: 'everyone' | 'connections';
      on: boolean;
      expiresAt: Date | null;
    } | null;
  } | null;
  /** Network accounts: who sees the photo and the full name, when that isn't everyone. */
  shown?: import('../common/shown-user.js').ShownDoc;
  /** Availability and custom status (PUT /v1/me/status). */
  userStatus?: {
    availability: 'auto' | 'available' | 'busy' | 'dnd' | 'away' | 'brb' | 'offline';
    emoji: string | null;
    text: string | null;
    expiresAt: Date | null;
  } | null;
  /** Do-not-disturb quiet hours (PUT /v1/me/dnd-schedule). */
  dndSchedule?: {
    enabled: boolean;
    timeZone: string;
    days: number[];
    start: string;
    end: string;
  } | null;
  /** Chosen chat theme (PUT /v1/me/chat-theme); absent = organization default. */
  chatTheme?: string | null;
  /** Personal per-chat themes, My themes and favourites (docs/chat-themes.md). */
  /** Trinity Theme Studio: saved zone themes, favourites and recently used. */
  zoneThemes?: {
    mine?: Record<string, unknown>[];
    favourites?: string[];
    recent?: string[];
    colors?: string[];
  };
  chatThemes?: {
    perChat?: Record<string, string>;
    mine?: Record<string, unknown>[];
    favourites?: string[];
  } | null;
  /** App appearance (header switcher and Settings → Appearance), synced across devices. */
  appearance?: ({ palette: string; mode: string } & Record<string, unknown>) | null;
  /** Keyboard shortcut changes (docs/shortcuts.md, ShortcutPrefs). */
  shortcuts?: Record<string, unknown> | null;
  /** Message translation preferences (docs/translation.md, TranslationPrefs). */
  translation?: Record<string, unknown> | null;
  /** App language from the header language picker (null: follow the device). */
  language?: string | null;
  /** Notification settings (GET/PUT /v1/me/notification-prefs, docs/notifications.md). */
  notificationPrefs?: Record<string, unknown> | null;
  /** Profile sections (work, education, skills, websites…): docs/profiles.md. */
  profileSections?: Record<string, unknown>;
  /**
   * Presence (docs/presence.md). Written only when the person's last device goes offline (after
   * a short grace period, so a network blip doesn't move it), never on every activity.
   */
  lastSeenAt?: Date | null;
  /** Who sees your presence badge, last seen and activity; your Away delay. Absent = defaults. */
  presenceSettings?: {
    showOnline: 'everyone' | 'connections' | 'contacts' | 'nobody';
    showLastSeen: 'everyone' | 'connections' | 'contacts' | 'nobody';
    showActive: 'everyone' | 'connections' | 'contacts' | 'nobody';
    /** Read receipts off: others see delivered, not seen (docs/presence.md). Absent = on. */
    readReceipts?: boolean;
    awayAfterMinutes: number;
    /** LIVE NOW (docs/live-now.md). Absent = what holds for everybody. */
    liveNow?: 'everyone' | 'connections' | 'nobody';
    liveActivity?: boolean;
  } | null;
  /** People who don't see this person online, typing or reading (docs/network.md → Restrict). */
  restrictedIds?: string[];
  /**
   * Chat settings (PUT /v1/me/chat-prefs). keepArchived absent = keep chats archived;
   * showFilters absent = filter chips hidden.
   */
  chatPrefs?: { keepArchived: boolean; showFilters?: boolean } | null;
  /** Two-step verification. Secrets are sealed with SETTINGS_ENCRYPTION_KEY. */
  mfa?: UserMfaDoc | null;
  /**
   * Console accounts: after the password, sign-in asks for a 6-digit code emailed to the account
   * (optional, off by default; My account → Security). The authenticator, when on, wins.
   */
  emailCodeSignIn?: { enabledAt: Date } | null;
  /** Rich profile (PATCH /v1/me/profile/full, docs/profiles.md). */
  headline?: string | null;
  mood?: { emoji: string; text: string | null } | null;
  pronouns?: string | null;
  birthday?: { day: number; month: number; year: number | null; showYear: boolean } | null;
  location?: string | null;
  socials?: { network: string; value: string }[];
  /** Key of the cover photo row in `user_avatars` (banners share that collection). */
  bannerKey?: string | null;
  /** How the cover is framed (point in view, zoom, fill or whole picture). */
  bannerFraming?: import('@sampledge/contracts').CoverFraming | null;
  /** The cover picture's size in pixels (older covers: none, they are 1500×500). */
  bannerSize?: { width: number; height: number } | null;
  profilePrivacy?: import('@sampledge/contracts').ProfilePrivacy;
  /** CareerSpace / SocialSphere: default mode and which photo each mode uses (docs/identity.md). */
  profileModes?: import('@sampledge/contracts').ProfileModes;
  /** Each mode's own photo (user_avatars keys), when it has one. */
  modePhotoKeys?: { career?: string | null; social?: string | null };
  /** Each mode's own cover (user_avatars key, framing, size), when it has one. */
  modeBanners?: {
    career?: ModeBannerDoc | null;
    social?: ModeBannerDoc | null;
  };
  profileVisibility?: import('@sampledge/contracts').ProfileVisibility;
  /** Birthday and reminder settings (docs/celebrations.md); absent = defaults. */
  celebrationPrefs?: Partial<import('@sampledge/contracts').CelebrationPrefs>;
  /** People you starred in Contacts (docs/contacts.md). */
  contactFavourites?: string[];
  /** People you removed from your Contacts (docs/delete-controls.md); restorable, kept until you restore. */
  contactHidden?: string[];
  /** The device time zone apps last reported, used for birthdays when `timeZone` is empty. */
  detectedTimeZone?: string | null;
  /**
   * SampConnect Network: the business account of a workspace (docs/broadcasts.md → SampConnect).
   * Nobody signs in to it and it has no profile, so it is in no list of people.
   */
  businessOf?: string;
  /** SampConnect Network: false = no business may write to me first. */
  businessMessages?: boolean;
}

export interface UserMfaDoc {
  /** Sealed base32 TOTP secret; set once confirmed. */
  totpSecret: string | null;
  /** Sealed secret awaiting a first code. */
  pendingSecret: string | null;
  enabledAt: Date | null;
  /** sha256 of unused recovery codes. */
  recoveryCodeHashes: string[];
  /** Last accepted TOTP step: a code is never accepted twice. */
  lastStep: number;
}

export interface MembershipDoc extends TenantOwned {
  userId: string;
  workspaceId: string;
  role: TenantRole;
  createdAt: Date;
  /**
   * Admin powers (docs/hierarchy.md): `full` = a Console Admin, `custom` = an admin with just these
   * powers. Absent for everyone else; `orgRoleOf` turns role + this into the person's role.
   */
  adminAccess?: {
    level: 'full' | 'custom';
    permissions: TenantPermission[];
    /** Their powers over people count only for these teams; null or absent = everyone. */
    groupIds?: string[] | null;
    grantedBy: string;
    grantedAt: Date;
  } | null;
  /**
   * SampConnect switched this account off (or paused it, then `until` may be set): nobody in the
   * organization can bring it back, change it or erase it.
   */
  consoleLock?: { at: Date; byName: string; reason: string; until?: Date | null } | null;
  /** The console fixed this role: nobody in the organization can change it. */
  roleLock?: { at: Date; byName: string } | null;
  /** Permissions the console took from this person, whatever their role gives. */
  denied?: TenantPermission[] | null;
}

/** A team that was removed, with what it takes to put it back (docs/console-control.md → Teams). */
export interface RemovedGroupDoc extends TenantOwned {
  group: Omit<MemberGroupDoc, '_id' | 'tenantId'>;
  /** Admins who managed only chosen teams, this one among them. */
  adminIds: string[];
  integrationIds: string[];
  rules: Record<string, unknown>[];
  removedAt: Date;
  byName: string | null;
}

export interface MemberGroupDoc extends TenantOwned {
  name: string;
  description: string;
  color: string;
  memberIds: string[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** My Applications (docs/applications.md): one registered application. */
export interface ApplicationDoc extends TenantOwned {
  name: string;
  identifier: string;
  description: string;
  /** Who provides or looks after the app (absent on older entries = not said). */
  provider?: string;
  logo: string;
  categoryId: string | null;
  authType: import('@sampledge/contracts').AppAuthType;
  environment: import('@sampledge/contracts').AppEnvironment;
  environments: Partial<
    Record<
      import('@sampledge/contracts').AppEnvironment,
      import('@sampledge/contracts').AppEnvironmentConfig
    >
  >;
  /** OpenID Connect client. `clientId` is unique across SampConnect. */
  oidc: {
    clientId: string;
    /** SHA-256 of the client secret (the secret is random and shown once). */
    secretHash: string | null;
    publicClient: boolean;
    redirectUris: string[];
    initiateLoginUri: string;
    postLogoutRedirectUris: string[];
    backchannelLogoutUri: string;
  } | null;
  enabled: boolean;
  maintenance: boolean;
  isDefault: boolean;
  access: import('@sampledge/contracts').AppAccessRule;
  connection: {
    lastTestAt: Date | null;
    lastTestOk: boolean | null;
    lastTestDetail: string | null;
    lastSignInAt: Date | null;
    lastError: string | null;
  };
  seedKey: string | null;
  /** Scheduled checks (absent on entries made before stage 2 = on). */
  healthChecks?: boolean;
  /** Latest scheduled checks, newest first, capped at 48. */
  health?: { at: Date; ok: boolean; detail: string }[];
  nextHealthAt?: Date | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AppCategoryDoc extends TenantOwned {
  name: string;
  color: string;
  order: number;
  key: string | null;
  createdAt: Date;
}

/** Per person: order, favourites, when each app was last opened. */
export interface AppPrefsDoc extends TenantOwned {
  userId: string;
  order: string[];
  favourites: string[];
  lastOpened: Record<string, Date>;
  updatedAt: Date;
}

/** Workspace-level hub state (seeded once, so deleted starter entries never come back). */
export interface AppHubStateDoc extends TenantOwned {
  seededAt: Date;
  /** Connected apps that got their card by themselves (docs/applications.md → One-click opening). */
  connected?: string[];
  /** Starter entries that came later and were offered to this workspace once. */
  later?: string[];
}

/** Application access history and security events (kept one year). */
export interface AppActivityDoc extends TenantOwned {
  appId: string | null;
  appName: string | null;
  userId: string | null;
  kind: import('@sampledge/contracts').AppActivityKind;
  detail: string | null;
  ip: string | null;
  at: Date;
}

/** OIDC refresh tokens (hashed). Rotated on every use; reuse ends the whole family. */
export interface OidcRefreshTokenDoc extends TenantOwned {
  appId: string;
  clientId: string;
  userId: string;
  familyId: string;
  scope: string;
  authTime: number;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
}

/** Global: SampConnect's sign-in signing keys (private key encrypted). */
export interface OidcKeyDoc {
  _id: string;
  alg: 'ES256';
  privateJwk: string;
  publicJwk: Record<string, unknown>;
  createdAt: Date;
  retiredAt: Date | null;
}

export interface IntegrationAccessDoc extends TenantOwned {
  integrationId: string;
  enabled: boolean;
  mode: 'everyone' | 'selected' | 'admins';
  userIds: string[];
  groupIds: string[];
  /** Never get it, whatever groups or the mode say (absent on rules saved before). */
  excludedUserIds?: string[];
  disabledFeatures: string[];
  updatedBy: string;
  updatedAt: Date;
}

export interface WorkspaceDoc extends TenantOwned {
  name: string;
  slug: string;
  isDefault: boolean;
  createdAt: Date;
}

export interface ConversationDoc extends TenantOwned {
  workspaceId: string;
  kind: ConversationKind;
  name: string | null;
  topic: string | null;
  /** Sorted "userA:userB" for DMs; unique per tenant so a pair has one DM. */
  dmKey?: string;
  /**
   * DMs: the Samp app this chat belongs to (docs/app-chats.md); absent = SampConnect only. Its dmKey ends in ":<app>",
   * so a pair has one DM per app.
   */
  app?: import('@sampledge/contracts').PartnerProduct;
  /** A DM deleted for both people by an admin keeps its key here, so a new chat can start and
   * Restore can put the key back (docs/account-management.md → Delete chats). */
  deletedDmKey?: string;
  createdBy: string;
  createdAt: Date;
  archivedAt: Date | null;
  lastChangeSequence: number;
  lastMessageAt: Date | null;
  /** Channels only; absent = everyone may post. */
  postingPolicy?: 'everyone' | 'moderators';
  /** SampConnect Network: the community this group belongs to. */
  communityId?: string | null;
  /** Games hub: this public channel is the chat room of one game (docs/games-hub.md → Game chat). */
  gameId?: string | null;
  /** Games hub: the players' chat of one multiplayer room (members follow the room). */
  gameRoomId?: string | null;
  /** That room's team chat: the team number (null = everyone in the room). */
  gameTeam?: number | null;
  /** SampConnect Network: the Social side of this work group (docs/messaging.md). */
  socialOf?: { tenantId: string; conversationId: string } | null;
  /** SampConnect Network: the community's built-in announcements channel. */
  communityRole?: 'announcements' | 'group';
  /** Private channels and groups; absent = members may forward messages out. */
  allowForwarding?: boolean;
  /** The chat picture everyone in the conversation sees (an image attachment of it). */
  background?: {
    attachmentId: string;
    adjust: Record<string, unknown>;
    setBy: string;
    updatedAt: Date;
  } | null;
  /** "Apply for both": a chat theme everyone in the chat sees (docs/chat-themes.md). */
  sharedTheme?: {
    name: string;
    background: Record<string, unknown> & { kind: string };
    bubbles: Record<string, string | undefined>;
    setBy: string;
    updatedAt: Date;
  } | null;
  /** Disappearing messages: new messages vanish this many seconds after sending (absent/null = off). */
  disappearingSeconds?: number | null;
  /** Group icon (docs/groups.md). An image lives in user_avatars under `key`. */
  icon?: { kind: 'emoji'; emoji: string; color: string } | { kind: 'image'; key: string } | null;
  /** Groups: who may edit info and add people (sending lives in postingPolicy). */
  groupSettings?: { editInfo?: 'everyone' | 'admins'; addMembers?: 'everyone' | 'admins' } | null;
  /** Groups: the invite link's code (unique per tenant). */
  invite?: { code: string; createdBy: string; createdAt: Date } | null;
  /** Deleted for everyone (docs/delete-controls.md): hidden from every list until restored or erased. */
  deletedAt?: Date | null;
  /** SampConnect Network: a person's chat with the business account of a workspace. */
  business?: { businessId: string; name: string };
}

/**
 * A group or channel deleted for everyone. Its member list waits here so Restore can put
 * everyone back; after purgeAfter the conversation, its messages and files are erased
 * (unless a legal hold covers it).
 */
export interface DeletedConversationDoc extends TenantOwned {
  conversationId: string;
  kind: ConversationKind;
  name: string | null;
  deletedBy: string;
  deletedAt: Date;
  purgeAfter: Date;
  messages: number;
  members: Pick<
    ConversationMemberDoc,
    'userId' | 'role' | 'joinedAt' | 'readOnly' | 'notifyLevel' | 'clearedThrough'
  >[];
}

export interface ConversationMemberDoc extends TenantOwned {
  conversationId: string;
  userId: string;
  role: ConversationRole;
  joinedAt: Date;
  /** Can read but not post (a project guest, issue #144). */
  readOnly?: boolean;
  /** Absent means 'all'. */
  notifyLevel?: 'all' | 'mentions' | 'none';
  /** Archived Chats: this person hid the conversation from their own list (private to them). */
  archivedAt?: Date | null;
  /** Favourites filter: this person starred the conversation (private to them). */
  favouriteAt?: Date | null;
  /** Pinned to the top of this person's list (private to them). */
  pinnedAt?: Date | null;
  /** Marked unread by this person until they open it (private to them). */
  markedUnreadAt?: Date | null;
  /** "Mark as unread" on a message: unread for this person from this serverSequence on. */
  unreadFrom?: number | null;
  /** Hidden from this person's list until a newer message (private to them). */
  hiddenAt?: Date | null;
  /** This person's own name for the chat (Rename for me). */
  nickname?: string | null;
  /** This person's own chat-list section for the chat. */
  section?: string | null;
  /** Delete chat (for me): messages up to this serverSequence are hidden from this person. */
  clearedThrough?: number;
  /** Delete chat (for me): hidden from this person's list until a newer message arrives. */
  deletedAt?: Date | null;
  /** The last "Delete chat", kept so Recently Deleted can restore it. */
  deletedChat?: { at: Date; clearedThrough: number; prevClearedThrough: number } | null;
}

export interface AttachmentSnapshot {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
  recording?: RecordingKind | null;
  durationMs?: number | null;
  deletedAt?: Date | null;
  screen?: import('@sampledge/contracts').SafetyScreen | null;
}

export interface MessageDoc extends TenantOwned {
  conversationId: string;
  clientMessageId: string;
  senderId: string;
  senderDeviceId: string;
  messageType: MessageType;
  content: MessageContent;
  attachmentIds: string[];
  replyToMessageId: string | null;
  serverSequence: number;
  changeSequence: number;
  createdAt: Date;
  editedAt: Date | null;
  deletedAt: Date | null;
  metadata: Record<string, unknown>;
  /** Snapshot of attachment metadata at send time (absent on older messages). */
  attachments?: AttachmentSnapshot[];
  /** Absent on messages nobody reacted to. userIds in reaction order (full list). */
  reactions?: { emoji: string; userIds: string[] }[];
  pinned?: { pinnedBy: string; pinnedAt: Date } | null;
  /** Poll messages only. Votes live inline so tallies change atomically under the conversation lock. */
  poll?: PollDoc;
  /** Game messages only (docs/games.md): the full record, secrets included. */
  game?: GameRecord;
  /**
   * Loop component messages only (docs/loop-components.md): the full record (anonymous votes
   * and private form answers included; the mapper shares the public view).
   */
  loop?: LoopRecord;
  /** Loop components: when the reminder sweep should look again (due dates, vote deadlines). */
  loopCheckAt?: Date | null;
  /**
   * Temporary messages (docs/temporary-messages.md): open viewing sessions. Private to the
   * server (never mapped); file links of the message carry a session id and work only while
   * that session is open.
   */
  /** Temporary messages: who could see it when it was sent (everyone but the sender). */
  recipients?: string[];
  viewSessions?: {
    id: string;
    userId: string;
    openedAt: Date;
    endsAt: Date;
    closedAt: Date | null;
  }[];
}

/** "Delete for me": one person hid one message from their own devices (docs/messaging.md). */
export interface MessageHideDoc extends TenantOwned {
  userId: string;
  conversationId: string;
  messageId: string;
  hiddenAt: Date;
  /** Recently Deleted can restore it until then (set to the hide time when emptied). */
  restoreUntil: Date;
}

/**
 * "Delete for everyone": what the message held, kept only for the Undo seconds so the person
 * who deleted it can take it back. The sweeper drops it (and the edit history) after that.
 */
export interface MessageTrashDoc extends TenantOwned {
  messageId: string;
  conversationId: string;
  deletedBy: string;
  deletedAt: Date;
  restoreUntil: Date;
  original: Pick<MessageDoc, 'content' | 'metadata' | 'pinned'>;
}

/** An earlier version of a message's text, kept when it is edited (docs/editing.md). */
export interface MessageEditDoc extends TenantOwned {
  messageId: string;
  conversationId: string;
  /** 1 = as first sent. */
  version: number;
  text: string;
  mentions: string[];
  /** When this text was written. */
  writtenAt: Date;
  /** When it was replaced, and by whom. */
  replacedAt: Date;
  replacedBy: string;
}

export interface PollDoc {
  question: string;
  options: { optionId: string; text: string }[];
  multiple: boolean;
  anonymous: boolean;
  closesAt: Date | null;
  closedAt: Date | null;
  closedBy: string | null;
  /** One row per voter, in first-vote order. */
  votes: { userId: string; optionIds: string[]; at: Date }[];
}

export interface ReceiptDoc extends TenantOwned {
  conversationId: string;
  userId: string;
  deliveredUpTo: number;
  readUpTo: number;
  updatedAt: Date;
}

/**
 * When someone's receipt watermark moved forward (docs/groups.md → Seen by). The watermark alone
 * says *whether* a message was read; these marks say *when*, for "Message info".
 */
export interface ReceiptMarkDoc extends TenantOwned {
  conversationId: string;
  userId: string;
  kind: 'delivered' | 'read';
  upTo: number;
  at: Date;
}

export interface DeviceDoc extends TenantOwned {
  userId: string;
  deviceId: string;
  name: string;
  platform: string;
  refreshTokenHash: string;
  /** Hash of the token this one replaced; presenting it again after its grace means theft. */
  previousRefreshTokenHash: string | null;
  /**
   * Tokens replaced in the last few seconds, still accepted once more: another tab, or a
   * refresh whose answer was lost on a bad connection, may present one (docs/auth.md).
   */
  graceRefreshTokens?: { hash: string; until: Date; next?: string }[];
  /** Recently retired token hashes; presenting one means the token was copied. */
  retiredRefreshTokenHashes?: string[];
  /** false when "Remember me" was off: ends NOT_REMEMBERED_HOURS after sign-in at most. */
  remember?: boolean;
  /**
   * How this session signed in ('password', 'password+totp', 'sso', 'widget'...). Single
   * sign-on and widget sessions are outside the two-step rule (docs/sign-in.md).
   */
  signInMethod?: string;
  /**
   * `workplace`: opened from a partner's workplace view (SampCrew). The session reaches only the organization:
   * no Network, games or social routes (docs/sampcrew-partner.md → Workplace mode). Absent = the whole app.
   */
  context?: 'workplace' | 'panel';
  /** Opened inside this Samp app: the session reaches only that app's chats (docs/app-chats.md). */
  viaApp?: import('@sampledge/contracts').PartnerProduct;
  /** Signed in with a Sampledge account (docs/sampledge-account.md). */
  idp?: IdentitySession;
  refreshExpiresAt: Date;
  createdAt: Date;
  lastSeenAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  /** Push token for this device session; cleared on revoke and sign-out. */
  push?: {
    provider: 'expo' | 'fcm' | 'apns' | 'webpush';
    token: string;
    platform: string;
    updatedAt: Date;
    /** Last push the provider accepted for this device (Settings → Notifications health). */
    lastSentAt?: Date | null;
    /** Last failure reaching this device, cleared by the next success. */
    lastError?: string | null;
    lastErrorAt?: Date | null;
  } | null;
}

export interface SyncCheckpointDoc extends TenantOwned {
  userId: string;
  deviceId: string;
  lastSyncAt: Date;
}

export interface AuditLogDoc extends TenantOwned {
  actorId: string | null;
  action: string;
  target: { type: string; id: string } | null;
  ip: string | null;
  userAgent: string | null;
  at: Date;
  metadata: Record<string, unknown>;
}

export interface AttachmentDoc extends TenantOwned {
  conversationId: string;
  uploaderId: string;
  fileName: string;
  mimeType: string;
  /** Declared at ticket creation. */
  sizeBytes: number;
  /** Actually received. */
  storedBytes: number | null;
  /** Resumable uploads: bytes received so far in the spool, and when the last piece came. */
  receivedBytes?: number | null;
  lastChunkAt?: Date | null;
  sha256: string | null;
  width: number | null;
  height: number | null;
  status: 'pending' | 'ready';
  storageKey: string | null;
  /** Set when attached to a message; an attachment can be used once. */
  messageId: string | null;
  createdAt: Date;
  completedAt: Date | null;
  /** Recording kind; absent/null for ordinary files. */
  recording?: RecordingKind | null;
  durationMs?: number | null;
  /** Call recordings: the call they came from. */
  callId?: string | null;
  /** Call Recordings & Transcripts: the record this file belongs to (docs/call-records.md). */
  callRecordId?: string | null;
  /** Set when deleted by a person or the retention policy (bytes removed, row kept for history). */
  deletedAt?: Date | null;
  deletedBy?: string | null;
  /** A forwarded copy: shares the original's bytes (storageKey), which stay until the last row is erased. */
  copyOf?: string | null;
  /**
   * File of a temporary message (docs/temporary-messages.md): ordinary links refuse it; only
   * links from an open viewing session work.
   */
  temporary?: boolean;
  /**
   * Check of pictures, videos and documents (docs/safety.md): only its sender can open the file
   * while this is set. Null once it is fine.
   */
  screen?: {
    status: import('@sampledge/contracts').SafetyScreen;
    at: Date;
    caseNo?: string | null;
    tries?: number;
    /** Kept for the reviewer after the file was deleted. */
    key?: string | null;
  } | null;
  /** Found to be dangerous after it was delivered (docs/security.md): nobody can open it. */
  security?: { status: 'blocked'; ref: string; at: Date } | null;
  /** A Creative Studio picture that is in a chat, so it outlives its sticker. */
  creativeSent?: boolean;
  /** Where the bytes live. Absent on older rows (GridFS). */
  storage?: {
    backend: 'disk' | 'gridfs' | 'nextcloud';
    /** Nextcloud test-mode copy, or a live-mode upload that fell back to Connect storage. */
    mirror?: { status: 'copying' | 'copied' | 'failed'; at: Date; error: string | null } | null;
  };
}

export interface NotificationDoc extends TenantOwned {
  userId: string;
  kind: import('@sampledge/contracts').NotificationKind;
  /** Null for SampConnect Network events (requests, follows) that have no conversation. */
  conversationId: string | null;
  /** The message, or for network events the request or follow it is about. */
  messageId: string;
  actorId: string;
  /** Network events: the actor's name and photo when it was sent. */
  actorName?: string | null;
  actorAvatarUrl?: string | null;
  /** Status notifications: the status to open. */
  statusId?: string | null;
  /** Post notifications: the post the reaction, comment or repost is on. */
  postId?: string | null;
  /** Tasks & Approvals hub notifications: the item to open. */
  taskId?: string | null;
  approvalId?: string | null;
  /** Call note follow-up reminders: the call record to open. */
  callRecordId?: string | null;
  crmContactId?: string | null;
  shopOrderId?: string | null;
  serviceBookingId?: string | null;
  businessTarget?: string | null;
  inboxConversationId?: string | null;
  /** Knowledge Hub: the note, page or notebook to open. */
  knowledgeId?: string | null;
  /** Work sections: the project, task board or application to open. */
  projectId?: string | null;
  boardId?: string | null;
  appId?: string | null;
  /** What happened, after the person's name; wins over the kind's own words. */
  headline?: string | null;
  /** Your Voice: the submission or public idea to open. */
  voiceId?: string | null;
  liveId?: string | null;
  /** Community Hub: the post and comment, or the channel, to open. */
  hubPostId?: string | null;
  hubCommentId?: string | null;
  hubChannelId?: string | null;
  /** My Calendar: the event and the day to open. */
  calendarEventId?: string | null;
  calendarDate?: string | null;
  /** Missed calls: the call. Meeting notifications: the meeting to open. */
  callId?: string | null;
  meetingId?: string | null;
  preview: string;
  createdAt: Date;
  readAt: Date | null;
  /** Put away by its owner: out of the list, never cleaned up. */
  archivedAt?: Date | null;
  /** Dealt with (acted on or dismissed): leaves the active list, stays in history. */
  doneAt?: Date | null;
  /** Why it's done, shown as a chip (game invites: Accepted, Declined, Game over). */
  doneLabel?: string | null;
  /** Only in the bell: no pop-up, sound or push (contracts notification-rules.ts). */
  quiet?: boolean;
}

// ---- Games hub (docs/games-hub.md) ----

export interface GameRoomDoc extends TenantOwned, RoomRecord {
  clientId: string;
  /** When it ended (rooms are removed 30 days later). */
  endedDate: Date | null;
  /** Everyone invited or in the room (for "my rooms" lookups). */
  memberIds: string[];
  /** Public lobby rooms people can browse. */
  open: boolean;
  /** Competitive match (challenge, team battle, tournament): settled for points at the end. */
  competition?: import('@sampledge/contracts').RoomCompetition | null;
  /** Guest link (docs/game-guests.md): written on its own, never by a move. */
  guestLink?: import('@sampledge/contracts').RoomGuestLink | null;
  /** Guest id → SHA-256 of the key in their browser. */
  guestKeys?: Record<string, string>;
  guestChat?: import('@sampledge/contracts').RoomGuestMessage[];
  /** The rematch of a room with guests. */
  nextRoomId?: string | null;
}
/** Somebody looking for an opponent now (docs/multiplayer.md). One per person. */
export interface GameSeekerDoc extends TenantOwned {
  userId: string;
  /** null: any game. */
  game: string | null;
  difficulty: import('@sampledge/contracts').Difficulty | null;
  /** Sections they may play in, narrowed to the one they asked from. */
  sections: ('games' | 'brain')[];
  /** Their rating per game (missing = the starting one). */
  ratings: Record<string, number>;
  /** What to play when neither names a game: their last ones first. */
  lately: string[];
  state: 'waiting' | 'claimed' | 'offered' | 'matched';
  claimedAt: Date | null;
  offerId: string | null;
  roomId: string | null;
  note: 'declined' | 'expired' | null;
  /** The section they asked from, when they named no game. */
  home?: 'games' | 'brain' | null;
  /** Blocked either way, and people the rules keep apart. */
  skip: string[];
  /** Turned down (either way), and until when they are not offered again. */
  passed?: { userId: string; until: Date }[];
  /** Played not long ago: only when nobody else comes. */
  recent: string[];
  since: Date;
  beatAt: Date;
  /** People who play this game were told that somebody waits. */
  told: number;
  /** Any game at all, picked by chance. */
  roulette?: boolean;
}
/** Two people found for each other; both have to accept. */
export interface GameOfferDoc extends TenantOwned {
  users: [string, string];
  game: string;
  difficulty: import('@sampledge/contracts').Difficulty | null;
  /** What each of them asked for (null: any game). */
  wants?: Record<string, string | null>;
  /** How often the game on the table was changed. */
  swaps?: number;
  accepted: string[];
  status: 'open' | 'starting' | 'started' | 'declined' | 'expired';
  roomId: string | null;
  expiresAt: Date;
  createdAt: Date;
}
/** Somebody asked a player from the list for a game (docs/multiplayer.md → Challenges). */
export interface GameChallengeDoc extends TenantOwned {
  /** The one who asked first, then the one who was asked. */
  users: [string, string];
  game: string;
  difficulty: import('@sampledge/contracts').Difficulty | null;
  status: 'open' | 'starting' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  roomId: string | null;
  /** Into a room that waits already: `roomId` is set from the start. */
  invite?: boolean;
  expiresAt: Date;
  createdAt: Date;
  answeredAt: Date | null;
}
/** People who play one game after another together (docs/multiplayer.md → Gaming Party). */
export interface GamePartyDoc extends TenantOwned {
  code: string;
  /** In the order they came; the first one leads. */
  members: string[];
  invited: { userId: string; by: string; at: Date; declined: boolean }[];
  /** The room it was called to last. */
  roomId: string | null;
  createdAt: Date;
  updatedAt: Date;
}
/** Who met whom in a match: history, no repeats, and the daily limit for ratings. */
export interface GameMeetDoc extends TenantOwned {
  roomId: string;
  users: string[];
  /** The two of them, sorted: "a:b". */
  pair: string;
  game: string;
  rated: boolean;
  at: Date;
  endedAt: Date | null;
  winner: string | null;
  /** Everybody who won: a team, or several with the same score. */
  winners?: string[];
  draw: boolean;
  change: Record<string, number>;
  cards: Record<string, { name: string; avatar: import('@sampledge/contracts').PlayerAvatar }>;
}
export interface GameSoloDoc extends TenantOwned {
  userId: string;
  clientId: string;
  game: string;
  rules: string;
  mode: 'solo' | 'computer';
  difficulty: import('@sampledge/contracts').Difficulty;
  seed: number;
  daily: string | null;
  status: 'playing' | 'finished' | 'abandoned';
  log: unknown[];
  elapsedMs: number;
  summary: string;
  /** Resume list line from the device's last save (absent on older rows). */
  progress?: import('@sampledge/contracts').SoloProgress | null;
  /** Why it ended early: the person restarted it (else quit). */
  endedBy?: 'restart' | 'quit' | null;
  result: {
    done: boolean;
    won: boolean;
    score: number;
    summary: string;
    points: number;
    rank: number | null;
    reward?: import('@sampledge/contracts').GameRewardBreakdown | null;
  } | null;
  startedAt: Date;
  updatedAt: Date;
}
/** One finished game for one person: the only thing leaderboards read. */
export interface GameScoreDoc extends TenantOwned {
  userId: string;
  game: string;
  mode: import('@sampledge/contracts').HubMode | 'daily';
  difficulty: import('@sampledge/contracts').Difficulty | null;
  score: number;
  won: boolean;
  draw: boolean;
  points: number;
  /** Team name in team games. */
  team: string | null;
  daily: string | null;
  with: string[];
  /** Player names of the ones in `with` this person did not know (their ids are made up). */
  withNames?: Record<string, string>;
  sourceId: string;
  summary: string;
  perfect: boolean;
  /** Excluded from leaderboards (the person turned them off). */
  hidden: boolean;
  at: Date;
  /** How the points were worked out (game rewards; absent on older rows). */
  reward?: import('@sampledge/contracts').GameRewardBreakdown | null;
  /** Players beaten in this game (multiplayer wins). */
  defeated?: number;
  /** Finished but lost (not a draw, not quit): for win percentage. */
  lost?: boolean;
  /** Wins in a row including this game (0 after a loss or draw): win streak leaderboards. */
  run?: number;
  /** The same counting only this game. */
  gameRun?: number;
  /** How it ended for this person (docs/games-hub.md → Statistics). */
  outcome?: import('@sampledge/contracts').GameOutcomeKind;
  /** Share of right answers, 0..1 (games with answers). */
  accuracy?: number | null;
  /** Average reaction time (reaction games). */
  reactionMs?: number | null;
  /** Brain & Skills Arena rows (docs/brain-arena.md): the way it was played (`en-words-60`). */
  variant?: string | null;
  /** Arena: the game's named numbers (wpm, accuracy, avgMs…), from the server's replay. */
  stats?: Record<string, number>;
  /** Arena: right / wrong answers or keys, from the replay. */
  right?: number | null;
  wrong?: number | null;
  /** Verified play time (rooms: from the start to the end). */
  elapsedMs?: number;
  /**
   * Really played (`reallyPlayed`). False: ended at once, skipped through or left, so it counts for
   * no streak, mission, mystery box or badge. Absent on rows from before 2026-12-30: they count.
   */
  real?: boolean;
}
/**
 * One verified competitive match (docs/game-competition.md). Written once per room (unique
 * roomId), never deleted: records, head-to-head and the points trail come from here.
 */
/** A lasting game team (docs/game-teams.md). */
export interface GameTeamDoc extends TenantOwned {
  name: string;
  /** Unique per workspace while the team exists (gamerNameKey of the name). */
  nameKey: string;
  emoji: string;
  color: string;
  description: string;
  visibility: 'public' | 'private';
  captainId: string;
  members: { userId: string; role: 'captain' | 'member'; joinedAt: Date }[];
  invited: string[];
  battles: { wins: number; losses: number; draws: number; run: number; bestRun: number };
  createdBy: string;
  clientId: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}
/** Team vs team battle: scores are members' verified points in the window. */
/** Tournament: knockout bracket or best score in one game (docs/game-tournaments.md). */
export interface GameTournamentMatchDoc {
  id: string;
  a: string | null;
  b: string | null;
  bestA: number | null;
  bestB: number | null;
  winner: string | null;
  loser: string | null;
  why: string | null;
}
export interface GameTournamentDoc extends TenantOwned {
  clientId: string;
  name: string;
  description: string;
  game: string;
  format: import('@sampledge/contracts').TournamentFormat;
  stakes: import('@sampledge/contracts').Stakes;
  prizes: number[];
  maxPlayers: number;
  hours: number;
  status: import('@sampledge/contracts').TournamentStatus;
  startsAt: Date;
  endsAt: Date;
  createdBy: string;
  createdAt: Date;
  players: {
    userId: string;
    joinedAt: Date;
    seed: number | null;
    out: boolean;
    place: number | null;
  }[];
  rounds: { n: number; startsAt: Date; endsAt: Date; matches: GameTournamentMatchDoc[] }[];
  podium: { place: number; userId: string; prize: number }[];
  /** Optimistic lock for the sweep. */
  rev: number;
  finishedAt: Date | null;
  reason: string | null;
  /** Weekly cups of SampConnect: made once per section and week. */
  series?: string;
  /** Made by a member of the Network: for fun, no points at all. */
  noPoints?: boolean;
}
/** A settled season (one per workspace and season key). */
export interface GameSeasonDoc extends TenantOwned {
  key: string;
  status: 'settling' | 'settled';
  results: { place: number; userId: string; points: number; prize: number }[];
  startedAt: Date;
  settledAt: Date | null;
}
export interface GameBattleDoc extends TenantOwned {
  fromTeamId: string;
  toTeamId: string;
  /** Members frozen when the battle starts (late joiners don't count). */
  fromMembers: string[];
  toMembers: string[];
  game: string | null;
  stakes: import('@sampledge/contracts').Stakes;
  hours: number;
  message: string;
  status: import('@sampledge/contracts').BattleStatus | 'settling';
  createdBy: string;
  clientId: string;
  createdAt: Date;
  deadlineAt: Date;
  startsAt: Date | null;
  endsAt: Date | null;
  result: {
    from: number;
    to: number;
    winner: string | null;
    lines: (import('@sampledge/contracts').SettleLine & {
      owner: { tenantId: string; userId: string };
    })[];
  } | null;
  settledAt: Date | null;
}
export interface GameMatchDoc extends TenantOwned {
  roomId: string;
  game: string;
  type: import('@sampledge/contracts').CompetitionType;
  stakes: import('@sampledge/contracts').Stakes;
  end: import('@sampledge/contracts').MatchEnd;
  reason: string;
  scored: boolean;
  counts: boolean;
  playerIds: string[];
  /** Two-player matches: the two ids sorted and joined (daily pair limit, head-to-head). */
  pairKey: string | null;
  lines: (import('@sampledge/contracts').SettleLine & {
    score: number | null;
    ratingBefore: number | null;
    ratingAfter: number | null;
    balanceAfter: number | null;
    /** Whose wallet (network identity when linked). */
    owner: { tenantId: string; userId: string };
  })[];
  /** `settling` until every wallet line is written (a sweep finishes stuck ones). */
  state: import('@sampledge/contracts').MatchState | 'settling';
  dispute: { by: string; reason: string; at: Date } | null;
  decision: { by: string; note: string; at: Date; decision: 'uphold' | 'void' | 'reverse' } | null;
  at: Date;
  disputeUntil: Date;
}
/** Skill rating per person and game (Elo). */
export interface GameRatingDoc extends TenantOwned {
  userId: string;
  game: string;
  rating: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Last matches applied (so a retry never applies one twice). */
  recent: string[];
  updatedAt: Date;
}
/** Games or Brain Arena rank of one person (docs/player-ranks.md), from checked results only. */
export interface PlayerRankDoc extends TenantOwned {
  userId: string;
  system: import('@sampledge/contracts').RankSystem;
  rating: number;
  /** 1-10, after every condition. */
  rank: number;
  /** The highest rank reached. Each is celebrated once. */
  best: number;
  bestAt: Date | null;
  /** Rated matches, or Brain Arena runs. */
  runs: number;
  /** Different rivals, or different Brain Arena games. */
  variety: number;
  /** Games: the game the rating comes from. */
  game?: string | null;
  /** Brain Arena: the games played, and the time of the last run counted (ms). */
  games?: string[];
  upTo?: number;
  v: number;
  updatedAt: Date;
}
/**
 * Who somebody is in games (docs/gaming-profile.md): a Player ID for good, and the gaming name,
 * which nobody else in SampConnect has (`key` is unique over all workspaces).
 */
export interface GamingIdentityDoc extends TenantOwned {
  userId: string;
  playerId: string;
  name?: string;
  /** gamerNameKey(name) */
  key?: string;
  /** First name chosen: from then on a change counts. */
  namedAt?: Date;
  changedAt: Date[];
  /** Names given up lately: kept for this person a while. */
  held: { key: string; until: Date }[];
  card: import('@sampledge/contracts').PlayerCardPrefs | null;
  createdAt: Date;
  updatedAt: Date;
}
/** Every saved version of a gamification configuration (history and audit). */
export interface GameConfigVersionDoc extends TenantOwned {
  area: 'competition' | 'missions' | 'brain-performance' | 'teams' | 'tournaments' | 'fame';
  version: number;
  config: unknown;
  by: string;
  at: Date;
}
export interface GameAchievementDoc extends TenantOwned {
  userId: string;
  achievementId: string;
  at: Date;
}
/** A score or achievement someone shared by link (docs/game-sharing.md). */
export interface GameShareDoc extends TenantOwned {
  userId: string;
  code: string;
  card: import('@sampledge/contracts').GameShareCard;
  createdAt: Date;
}
/** Rankings (docs/rankings.md): somebody's league of one week. */
export interface RankLeagueDoc extends TenantOwned {
  userId: string;
  week: string;
  tier: number;
  /** `rank_groups` id. */
  group: string;
  last: { rank: number; up: boolean } | null;
  at: Date;
}
export interface RankGroupDoc extends TenantOwned {
  week: string;
  tier: number;
  size: number;
  at: Date;
}
export interface RankFollowDoc extends TenantOwned {
  userId: string;
  targetId: string;
  at: Date;
}
export interface RankCheerDoc extends TenantOwned {
  userId: string;
  targetId: string;
  week: string;
  at: Date;
}
export interface GamePrefsDoc extends TenantOwned {
  userId: string;
  prefs: import('@sampledge/contracts').GamePrefs;
  updatedAt: Date;
  /** People whose game chat messages are hidden for this person. */
  mutedPlayers?: string[];
  /** Starred games (Games dashboard → Favourites). */
  favourites?: string[];
  /** Gaming name shown instead of the profile name in games (unique by `gamerKey`). */
  gamerName?: string;
  /** gamerNameKey(gamerName): unique per workspace (partial index, migration 117). */
  gamerKey?: string;
  /** Last weekly rank (for rank-change notifications). */
  lastRank?: { week: string; rank: number } | null;
  /** Trophy room: up to three pinned trophy ids (docs/game-fame.md). */
  showcase?: string[];
  /** Started games given up, per game (they make no score row; docs/games-hub.md → Statistics). */
  leftEarly?: { solo?: Record<string, number>; computer?: Record<string, number> };
}
/** A cheer on a games feed item (docs/game-fame.md). One per person and item. */
export interface GameCheerDoc extends TenantOwned {
  itemId: string;
  userId: string;
  /** Who the item is about (cheers received in the Hall of Fame). */
  toUserId: string | null;
  at: Date;
}
export interface GameReportDoc extends TenantOwned {
  roomId: string;
  game: string;
  reporterId: string;
  userId: string | null;
  reason: string;
  details: string | null;
  status: 'open' | 'dismissed' | 'closed';
  createdAt: Date;
  handledBy: string | null;
}

export interface CallParticipantDoc {
  userId: string;
  state: 'ringing' | 'joined' | 'left' | 'declined' | 'missed';
  joinedAt: Date | null;
  leftAt: Date | null;
  /** When a `ringing` invite turns into `missed`. */
  ringUntil: Date | null;
  /** Jitsi calls: the last "still here" from this person's app. */
  seenAt?: Date | null;
  /** Added to the call with "Add people" (not a conversation member): who added them. */
  addedBy?: string | null;
  /** A device confirmed it is ringing (docs/call-status.md). */
  ackAt?: Date | null;
  /** How the ring was sent, for telling offline/unreachable from no answer. */
  reach?: {
    /** An app in front was connected when the call came in. */
    sockets: boolean;
    /** Browsers notified by web push (they confirm by themselves). */
    ackable: number;
    /** Phones notified by push (shown without the app running, so they can't confirm). */
    blind: number;
    /** Already in another call when this one came in. */
    busy: boolean;
    /** Busy, and the caller may know it (their privacy): shown as "On another call". */
    busyShown?: boolean;
    /** The push is still being sent: don't judge the ring yet. */
    pushing?: boolean;
  } | null;
  /**
   * Declined (or busy) while hiding that from callers: the caller keeps hearing it ring until
   * this time, then hears "not answering".
   */
  quietUntil?: Date | null;
  /** Left without hanging up (reload, closed tab, dropped connection): the call waits for
   * them until this time before a one-to-one call ends (CALL_RECONNECT_GRACE_MS). */
  reconnectUntil?: Date | null;
  /** Why this person's ring stopped without an answer (busy, offline, unreachable). */
  unanswered?: 'busy' | 'offline' | 'unreachable' | null;
  /** The tab or phone they are in the call on (the one that accepted or joined last). */
  device?: string | null;
}

export interface CallDoc extends TenantOwned {
  conversationId: string;
  media: 'audio' | 'video';
  status: 'live' | 'ended';
  startedBy: string;
  startedAt: Date;
  endedAt: Date | null;
  /** SFU room name. Embeds the tenant and call ids, so tokens can never cross tenants. */
  room: string;
  /** Media engine (missing on calls from before Jitsi support: livekit). */
  engine?: 'livekit' | 'jitsi';
  participants: CallParticipantDoc[];
  /** The system message (call card) this call posted in its conversation. */
  messageId: string | null;
  /** Last join/leave/heartbeat. A live call with nobody joined for a while is closed. */
  lastActivityAt: Date;
  /** The recording in progress (one at a time), or null. */
  recording?: CallRecordingDoc | null;
  /** External guests waiting to be admitted. */
  lobby?: CallLobbyDoc[];
  /** External guests admitted to (or denied from) this call. */
  guests?: CallGuestDoc[];
  /** People who removed this call from their own call history. */
  hiddenFor?: string[];
  /** Who last switched the call between voice and video. */
  mediaChangedBy?: string | null;
  /** One-to-one calls nobody picked up: what the caller is told (docs/call-status.md). */
  unanswered?: 'no_answer' | 'busy' | 'declined' | 'offline' | 'unreachable' | null;
  /** The caller may leave a voice message (set when an unanswered 1:1 call ends). */
  voicemailOpen?: boolean;
  /** The voice message the caller left (docs/call-status.md → Voicemail). */
  voicemail?: {
    attachmentId: string;
    messageId: string;
    durationMs: number | null;
    at: Date;
    listenedAt: Date | null;
  } | null;
}

/** Call history bookkeeping per person (docs/call-history.md). */
export interface CallLogStateDoc extends TenantOwned {
  userId: string;
  /** Last time they opened Calls; missed calls after it count toward the badge. */
  seenAt: Date | null;
  /** "Clear call log": calls started before this are hidden for them. */
  clearedAt: Date | null;
  updatedAt: Date;
}

export interface CallLobbyDoc {
  guestId: string;
  meetingId: string;
  name: string;
  email: string;
  requestedAt: Date;
  /** Last poll from the guest's page; stale entries are dropped by the sweeper. */
  seenAt?: Date;
}

export interface CallGuestDoc {
  guestId: string;
  meetingId: string;
  name: string;
  email: string;
  state: 'admitted' | 'joined' | 'left' | 'denied';
  decidedBy: string;
  joinedAt: Date | null;
  leftAt: Date | null;
  /** Jitsi calls: the last "still here" from the guest's page. */
  seenAt?: Date | null;
}

export interface CallRecordingDoc {
  egressId: string | null;
  status: 'starting' | 'active' | 'stopping';
  startedBy: string;
  startedAt: Date;
  audioOnly: boolean;
  /** File name inside the recordings spool directory (we choose it; never taken from a webhook). */
  fileName: string;
}

export interface TenantSettingsDoc extends TenantOwned {
  recordingRetentionDays: number | null;
  callRecordingEnabled: boolean;
  /** Call Recordings & Transcripts rules (Settings → Recording & transcripts). Absent: defaults. */
  callRecordingRules?: import('@sampledge/contracts').CallRecordingRules;
  /** Private AI assistant on/off for the organization. Absent means on. */
  aiEnabled?: boolean;
  /** How long devices stay signed in (Administration › Devices). Absent: defaults. */
  sessionPolicy?: import('@sampledge/contracts').SessionPolicy;
  /** SampConnect Network policy for this organization's members (absent = defaults). */
  networkPolicy?: import('@sampledge/contracts').NetworkPolicy;
  /** Games hub rules (Workspace admin → Games). Absent: defaults. */
  games?: import('@sampledge/contracts').GamesSettings;
  /** Win/loss points rules (docs/game-competition.md). Absent: defaults (deductions off). */
  /** Streaks & rewards for this company (docs/streaks.md → Your company). */
  engagement?: import('@sampledge/contracts').CompanyEngagement;
  gameCompetition?: import('@sampledge/contracts').CompetitiveConfig;
  gameCompetitionVersion?: number;
  /** Missions + Game of the Day (docs/game-missions.md), versioned in game_config_versions. */
  gameMissions?: import('@sampledge/contracts').MissionSettings;
  gameMissionsVersion?: number;
  /** Teams (docs/game-teams.md), versioned in game_config_versions (area teams). */
  gameTeams?: import('@sampledge/contracts').TeamSettings;
  gameTeamsVersion?: number;
  gameTournaments?: import('@sampledge/contracts').TournamentSettings;
  gameTournamentsVersion?: number;
  gameFame?: import('@sampledge/contracts').FameSettings;
  gameFameVersion?: number;
  /** Brain Performance Center rules (docs/brain-performance.md). Absent: defaults. */
  brainPerformance?: import('@sampledge/contracts').BrainPerfSettings;
  brainPerformanceVersion?: number;
  /** Times tracking was switched off: arena runs inside a pause never count. */
  brainPerformancePauses?: { from: Date; to: Date | null }[];
  /** Analytics & Insights rules (docs/insights.md → Workspace rules). Absent: defaults. */
  insightPolicy?: import('@sampledge/contracts').InsightPolicy;
  /** Minutes and chat export (Administration › Minutes and export). Absent: defaults. */
  minutes?: MinutesSettings;
  /** Call backgrounds: organization default and whether the logo background is required. */
  callBackgrounds?: {
    defaultChoice: { kind: string; presetId?: string; imageId?: string };
    enforceLogo: boolean;
  };
  updatedAt: Date;
  updatedBy: string | null;
}

export interface MeetingDoc extends TenantOwned {
  conversationId: string;
  title: string;
  agenda: string;
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
  organizerId: string;
  attendees: {
    userId: string;
    response: 'pending' | 'accepted' | 'tentative' | 'declined';
    optional: boolean;
  }[];
  media: 'audio' | 'video';
  remindMinutes: number[];
  /** Reminder offsets already delivered for the current start time. */
  remindersSent: number[];
  /** Reminder emails to outside guests (minutes before) and those already sent. */
  guestRemindMinutes?: number[];
  guestRemindersSent?: number[];
  status: 'scheduled' | 'cancelled';
  /** The meeting card posted in the meeting chat. */
  messageId: string | null;
  /** External guests invited by email. */
  guests?: MeetingGuestDoc[];
  /** The meeting's shareable guest link (one-off meetings; a series keeps it on the series). */
  guestLink?: MeetingGuestLinkDoc;
  /** iCalendar SEQUENCE: bumped whenever invite emails carry a change. */
  sequence?: number;
  /** Occurrence of a recurring meeting. */
  series?: {
    seriesId: string;
    /** Start the rule gave this occurrence (its iCalendar RECURRENCE-ID). */
    originalStartsAt: Date;
    /** Changed on its own (time, title or agenda). */
    detached: boolean;
    /** The series rule and its summary when this occurrence was created. */
    recurrence: Recurrence;
    summary: string;
  } | null;
  /** Calendar details (calendar.ts in contracts). Absent on meetings made before 070. */
  cal?: MeetingCalDoc;
  createdAt: Date;
  updatedAt: Date;
}

export interface MeetingCalDoc {
  category: string;
  state: 'confirmed' | 'tentative' | 'completed' | 'missed' | null;
  /** The state was set by a person (the outcome sweep leaves it alone). */
  stateSetBy: 'person' | 'system' | null;
  rescheduled: boolean;
  client: { name: string; email: string; phone: string; company: string } | null;
  location: string;
  notes: string;
  outcome: string;
  source: 'sampconnect' | 'booking' | 'sampforce';
  sampforce: {
    id: string | null;
    url: string | null;
    mtgRef: string | null;
    /** Last revision SampForce sent (older ones are ignored). */
    revision: number | null;
  } | null;
  /** Grows with every change reported to SampForce. */
  revision: number;
  sync: {
    state: 'synced' | 'pending' | 'failed' | 'action_required' | 'off';
    at: Date | null;
    error: string | null;
  };
  bookingPageId: string | null;
  followUpOf: string | null;
  /** How a booked meeting happens (booking links); absent = in the SampConnect room. */
  format?: 'video' | 'audio' | 'in_person' | 'external';
  externalUrl?: string;
}

export interface CalendarBlockDoc extends TenantOwned {
  userId: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  title: string;
  source: 'manual' | 'sampforce' | 'feed' | 'business';
  /** Business → Bookings: the booking that keeps this time (source `business`). */
  serviceBookingId?: string | null;
  sampforceBlockId: string | null;
  /** Outside calendar this busy time came from (source `feed`). */
  feedId?: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CalendarKeyDoc extends TenantOwned {
  /** A personal key from My integrations: it only reaches this person's calendar. */
  userId?: string | null;
  name: string;
  prefix: string;
  hash: string;
  createdBy: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface CalendarWebhookDoc extends TenantOwned {
  event: string;
  /** The exact JSON sent (signed as is on every try). */
  body: string;
  status: 'pending' | 'delivered' | 'failed';
  attempts: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  lastStatus: number | null;
  meetingId: string | null;
  /** A busy block sent as an event (type "block"). */
  blockId?: string | null;
  /** Whose meeting or block it is (the organizer), for their own sync status. */
  userId?: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
}

export interface CalendarSyncLogDoc extends TenantOwned {
  at: Date;
  direction: 'in' | 'out';
  action: string;
  ok: boolean;
  status: number | null;
  message: string;
  meetingId: string | null;
  sampforceId: string | null;
  deliveryId: string | null;
}

/**
 * A recurring meeting's rule and template. Occurrences are ordinary meetings with
 * `series.seriesId`; they are created up to SERIES_HORIZON_DAYS ahead and extended by the
 * sweeper while the rule goes on.
 */
export interface MeetingSeriesDoc extends TenantOwned {
  conversationId: string;
  organizerId: string;
  title: string;
  agenda: string;
  timeZone: string;
  media: 'audio' | 'video';
  remindMinutes: number[];
  recurrence: Recurrence;
  /** First meeting of the current rule (DTSTART in guests' invites). */
  anchorStartsAt: Date;
  durationMinutes: number;
  /** Series-wide answers, copied to newly created occurrences. */
  attendees: MeetingDoc['attendees'];
  guests: MeetingGuestDoc[];
  /** The series' shareable guest link (one link for every meeting of the series). */
  guestLink?: MeetingGuestLinkDoc;
  status: 'active' | 'cancelled';
  /** Start of the last occurrence created so far. */
  lastStartsAt: Date;
  /** The rule has no meetings beyond those already created. */
  complete: boolean;
  /** The series card in the meeting chat. */
  messageId: string | null;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Settings of a meeting's "anyone with the link" guest link. Absent = on, default nonce. */
export interface MeetingGuestLinkDoc {
  /** Part of the link signature; a new nonce makes a new link and kills the old one. */
  nonce: string;
  enabled: boolean;
  verifyEmail: boolean;
  /** Absent = lobby (someone in the call lets each guest in). */
  admission?: 'lobby' | 'auto';
  /** Typed by guests on the guest link page. Absent/null = none. */
  passcode?: string | null;
  /** Nobody new gets in while locked. */
  locked?: boolean;
  updatedAt: Date;
}

export interface MeetingGuestDoc {
  /** Globally unique (an ObjectId), so a join link can find its tenant. */
  guestId: string;
  email: string;
  name: string;
  response: 'pending' | 'accepted' | 'tentative' | 'declined';
  /** Part of the link signature. Rotating it revokes the link. */
  linkNonce: string;
  invite: {
    status: 'sending' | 'sent' | 'failed' | 'not_configured' | 'external';
    at: Date | null;
    error: string | null;
  };
  invitedBy: string;
  invitedAt: Date;
  /** link: added themselves through the meeting's guest link. */
  via?: 'invite' | 'link';
  emailVerified?: boolean;
}

export interface UserSettingsDoc extends TenantOwned {
  userId: string;
  workingHours: { timeZone: string; days: { day: number; start: string; end: string }[] };
  /** The person saved these hours themselves (not the default a new row starts with). */
  hoursChosen?: boolean;
  /** Breaks, holidays, overrides, limits, reminders, own categories (CalendarPrefs). */
  calendar?: CalendarPrefs;
  /** false: this person's meetings and blocks are not sent to SampForce. Absent = on. */
  sampforceSync?: boolean;
  updatedAt: Date;
}

// ---- External messaging gateway and Client Inbox (Phase 3) ----

export interface ConnectorDoc extends TenantOwned {
  provider: ConnectorProvider;
  name: string;
  environment: 'test' | 'live';
  status: 'active' | 'paused' | 'error';
  /** AES-256-GCM sealed JSON of all credential values (see connectors/credential-vault.ts). */
  credentials: string | null;
  /** Previous credentials, still accepted for webhook verification until previousValidUntil. */
  previousCredentials: string | null;
  previousValidUntil: Date | null;
  credentialHints: Record<string, string>;
  credentialsRotatedAt: Date | null;
  /** Random public path segment for the webhook URL; globally unique. Rotating it changes the URL. */
  webhookKey: string;
  teamId: string | null;
  health: {
    lastInboundAt: Date | null;
    lastOutboundAt: Date | null;
    lastError: string | null;
    lastErrorAt: Date | null;
    consecutiveFailures: number;
    circuitOpenUntil: Date | null;
    rejectedWebhooks: number;
  };
  /** Cached provider access token (WeChat, QQ, Teams, Google), sealed. */
  accessToken?: string | null;
  accessTokenExpiresAt?: Date | null;
  createdBy: string;
  createdAt: Date;
  deletedAt: Date | null;
}

/** One external identity (a Telegram user, a Slack user...) mapped to a client profile. */
export interface ExternalAccountDoc extends TenantOwned {
  connectorId: string;
  provider: ConnectorProvider;
  externalUserId: string;
  displayName: string;
  handle: string | null;
  clientId: string;
  createdAt: Date;
}

export interface ClientProfileDoc extends TenantOwned {
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  title: string | null;
  tags: string[];
  ownerId: string | null;
  /** Set when merged into another profile; the profile is then hidden. */
  mergedInto: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LinkedRecordDoc {
  linkId: string;
  module: 'sampforce' | 'samptrek';
  recordType: string;
  externalId: string;
  label: string;
  url: string | null;
  verified: boolean;
  linkedBy: string;
  linkedAt: Date;
}

export interface ExternalConversationDoc extends TenantOwned {
  connectorId: string;
  provider: ConnectorProvider;
  /** Provider thread key (chat id, channel id + thread...). Unique per connector. */
  externalThreadId: string;
  /** Provider routing data needed to reply (serviceUrl, replyToken, msg_id...). */
  replyContext: Record<string, string>;
  clientId: string;
  accountId: string | null;
  subject: string;
  status: 'open' | 'pending' | 'snoozed' | 'resolved' | 'closed';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assigneeId: string | null;
  teamId: string | null;
  tags: string[];
  /** When the client is owed a reply (null when nothing is waiting). */
  slaDueAt: Date | null;
  /** When the current wait started (oldest unanswered inbound). */
  waitingSince: Date | null;
  firstResponseAt: Date | null;
  firstResponseMet: boolean | null;
  slaBreachedAt: Date | null;
  escalation: { level: number; reason: string; at: Date; by: string | null } | null;
  links: LinkedRecordDoc[];
  lastMessage: { direction: 'inbound' | 'outbound'; preview: string; at: Date } | null;
  awaitingReply: number;
  /** Per-agent read marks (userId → when they last read it); synced to all their devices. */
  readBy?: Record<string, Date>;
  snoozedUntil: Date | null;
  resolvedAt: Date | null;
  /** Who answers: the chatbot, or the team after it (docs/chatbot.md). Absent = no chatbot. */
  bot?: 'bot' | 'human' | 'done' | null;
  /** Website chat: where the visitor writes from. */
  visitor?: {
    site: string | null;
    page: string | null;
    signedIn: boolean;
    category: string | null;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExternalMessageDoc extends TenantOwned {
  conversationId: string;
  connectorId: string;
  direction: 'inbound' | 'outbound';
  text: string;
  attachments: {
    name: string;
    mimeType: string | null;
    sizeBytes: number | null;
    externalRef: string | null;
  }[];
  authorId: string | null;
  accountId: string | null;
  /** Provider message id; unique per connector (provider redeliveries are ignored). */
  externalMessageId: string | null;
  /** Agent idempotency key for replies; unique per tenant. */
  clientMessageId: string | null;
  deliveryState:
    'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'handoff' | 'test';
  error: string | null;
  attempts: number;
  nextAttemptAt: Date | null;
  lockedUntil: Date | null;
  handoffUrl: string | null;
  sandboxRequest: {
    method: string;
    url: string;
    headers: Record<string, string>;
    body: unknown;
    at: Date;
  } | null;
  createdAt: Date;
  sentAt: Date | null;
  /** Written by the chatbot, with what it offered (docs/chatbot.md). */
  bot?: true;
  /** ... or by a workflow (docs/automation.md). */
  auto?: boolean;
  options?: { id: string; label: string }[];
  buttonLinks?: { label: string; url: string }[];
}

/** Internal notes. A separate collection on purpose: the outbound worker never reads it. */
export interface InboxNoteDoc extends TenantOwned {
  conversationId: string;
  authorId: string;
  text: string;
  mentions: string[];
  clientNoteId: string;
  createdAt: Date;
}

export interface InboxActivityDoc extends TenantOwned {
  conversationId: string;
  kind: string;
  actorId: string | null;
  summary: string;
  createdAt: Date;
}

export interface InboxTemplateDoc extends TenantOwned {
  name: string;
  shortcut: string | null;
  body: string;
  createdBy: string;
  updatedAt: Date;
}

export interface InboxSettingsDoc extends TenantOwned {
  sla: { low: number; normal: number; high: number; urgent: number };
  dueSoonRatio: number;
  autoEscalateOnBreach: boolean;
  escalationContactIds: string[];
  autoAssign: boolean;
  teams: { teamId: string; name: string; memberIds: string[] }[];
  updatedAt: Date;
  updatedBy: string | null;
}

/** A person's recent searches, newest first (synced to all of their devices). */
export interface SearchHistoryDoc extends TenantOwned {
  userId: string;
  recent: string[];
  /** False once they turned remembering off. */
  saving?: boolean;
  updatedAt: Date;
}

/** A profile photo. `_id` is a random key, so its public URL can't be guessed. */
/** One person's endorsement of one skill on someone's CareerSpace (docs/identity.md). */
/** SocialSphere settings and interests of a Network identity (docs/identity.md → SocialSphere). */
export interface SocialSphereDoc extends TenantOwned {
  userId: string;
  privacy: Partial<
    Record<
      import('@sampledge/contracts').SocialSection,
      import('@sampledge/contracts').SocialAudience
    >
  >;
  interests: string[];
  hobbies: string[];
  topics: string[];
  /** Highlight ids in the owner's order. */
  highlightOrder: string[];
  updatedAt: Date;
}

/** A SocialSphere highlight: saved photos and videos with a cover. */
export interface SocialHighlightDoc extends TenantOwned {
  ownerId: string;
  title: string;
  kind: import('@sampledge/contracts').HighlightKind;
  emoji: string;
  color: string;
  coverIndex: number;
  items: import('@sampledge/contracts').HighlightItem[];
  audience: import('@sampledge/contracts').SocialAudience;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProfileEndorsementDoc extends TenantOwned {
  ownerId: string;
  /** Lower-case skill name (the key). */
  skill: string;
  endorserId: string;
  createdAt: Date;
}

export interface UserCharacterDoc extends TenantOwned {
  userId: string;
  name: string;
  /** Its parts; the browser draws it (docs/avatar-cover-studio.md → Characters). */
  look: import('@sampledge/contracts').Character;
  createdAt: Date;
  updatedAt: Date;
}

/** An avatar somebody shows to others (docs/avatar-cover-studio.md → Showing your avatars). */
export interface ShownAvatarDoc extends TenantOwned {
  userId: string;
  kind: '2d' | '3d';
  /** Its parts, by kind. */
  look?: import('@sampledge/contracts').Character;
  spec?: import('@sampledge/contracts').AvatarSpec;
  name: string;
  showcase: boolean;
  gallery: boolean;
  credit: boolean;
  remix: boolean;
  sound: string | null;
  /** Its public page. */
  code: string | null;
  likes: number;
  createdAt: Date;
  /** Taken out by a moderator. */
  removedAt?: Date | null;
}
export interface ShownAvatarLikeDoc extends TenantOwned {
  avatarId: string;
  userId: string;
  createdAt: Date;
}

export interface UserAvatarDoc extends TenantOwned {
  userId: string;
  /** Set when this picture is a group's icon (userId is who uploaded it). */
  conversationId?: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: Buffer;
  size: number;
  createdAt: Date;
  /**
   * An older photo or cover of its owner, kept in their Wardrobe. Nobody else can open it: the
   * public address answers "not found" from the moment it is kept.
   */
  kept?: {
    kind: import('@sampledge/contracts').WardrobeKind;
    at: Date;
    name: string | null;
    pinned: boolean;
    photo: import('@sampledge/contracts').PhotoLook | null;
    cover: import('@sampledge/contracts').CoverLook | null;
    framing: import('@sampledge/contracts').CoverFraming | null;
    dimensions: { width: number; height: number } | null;
  };
}

/** A person's call background choice, synced to all of their devices. */
export interface CallBackgroundPrefDoc extends TenantOwned {
  userId: string;
  choice: { kind: string; presetId?: string; imageId?: string } | null;
  /** Older single-image form; images now live in `call_background_images` by user. */
  imageKey?: string | null;
  /** How they look on camera (CallAppearance); absent = as the camera sees it. */
  appearance?: Record<string, unknown> | null;
  /** Favourite face filters (FaceFilterId). What is worn is never saved. */
  filterFavourites?: string[] | null;
  /** Ringtones, volume, vibration and mute for incoming calls (CallSoundPrefs). */
  sounds?: Record<string, unknown> | null;
  /** Own voice changer presets, favourites and recents (VoiceEffectPrefs). */
  voice?: Record<string, unknown> | null;
  updatedAt: Date;
}

/** A personal call background image. `_id` is a random key, so its public URL can't be guessed. */
export interface CallBackgroundImageDoc extends TenantOwned {
  /** Who uploaded it. */
  userId: string;
  /** 'user': only theirs; 'org': in the organization library for everyone. Absent = 'user'. */
  scope?: 'user' | 'org' | null;
  name?: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: Buffer;
  size: number;
  createdAt: Date;
}

/** A picture imported as a chat background (My themes). Served by its unguessable key. */
export interface ChatThemeImageDoc extends TenantOwned {
  userId: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: Buffer;
  size: number;
  createdAt: Date;
}

/** A notification tone someone uploaded (Notification studio → Sounds). */
export interface NotificationToneDoc extends TenantOwned {
  userId: string;
  name: string;
  mimeType: string;
  data: Buffer;
  size: number;
  createdAt: Date;
}

export interface BookmarkDoc extends TenantOwned {
  userId: string;
  messageId: string;
  conversationId: string;
  createdAt: Date;
}

export interface VoiceFileDoc {
  /** The account that uploaded it (SampConnect's team has its own). */
  tenantId: string;
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * A Your Voice submission (docs/your-voice.md); Help center questions are the same thing.
 * Replies, notes and history are kept inline: a thread is short.
 */
export interface SupportQueryDoc extends TenantOwned {
  ref: string;
  kind: import('@sampledge/contracts').VoiceKind;
  categoryId: string;
  sectionId: string | null;
  issueType: import('@sampledge/contracts').VoiceIssueType | null;
  errorText: string | null;
  device: import('@sampledge/contracts').VoiceDevice | null;
  priority: import('@sampledge/contracts').VoicePriority;
  escalated: boolean;
  assigneeId: string | null;
  files: VoiceFileDoc[];
  /** Team only: never sent to the person who asked. */
  notes: {
    _id: string;
    clientId: string;
    scope: SupportRoute;
    authorId: string;
    authorName: string;
    text: string;
    createdAt: Date;
  }[];
  events: {
    kind: import('@sampledge/contracts').VoiceEventKind;
    side: SupportSide;
    byId: string;
    byName: string;
    to: string | null;
    at: Date;
  }[];
  share: 'private' | 'named' | 'anonymous';
  ideaId: string | null;
  mergedInto: { id: string; ref: string } | null;
  rating: {
    stars: number;
    helpful: boolean | null;
    solved: boolean | null;
    comment: string;
    suggestion: string;
    at: Date;
  } | null;
  /** The workspace's team handled it before passing it on, so it stays on their desk. */
  viaOrg: boolean;
  firstReplyAt: Date | null;
  resolvedAt: Date | null;
  requesterReadAt: Date | null;
  teamReadAt: Date | null;
  /** Lower case: reference, title, name and email, for the desk's search. */
  search: string;
  clientId: string;
  requesterId: string;
  subject: string;
  body: string;
  topic: SupportTopic;
  featureId: string | null;
  route: SupportRoute;
  status: import('@sampledge/contracts').VoiceStatus;
  replies: {
    _id: string;
    clientId: string;
    side: SupportSide;
    authorId: string;
    authorName: string;
    text: string;
    files?: VoiceFileDoc[];
    helpful?: boolean | null;
    createdAt: Date;
  }[];
  createdAt: Date;
  updatedAt: Date;
  lastReplyAt: Date | null;
  lastReplySide: SupportSide | null;
}

/** The public copy of an idea or thank-you. Global: `scope` and `tenantId` say who sees it. */
export interface VoiceIdeaDoc {
  _id: string;
  submissionId: string;
  ref: string;
  type: 'idea' | 'kudos';
  scope: 'org' | 'all';
  /** Of the person who wrote it. */
  tenantId: string;
  authorId: string;
  /** Null: anonymous in public. */
  authorName: string | null;
  title: string;
  description: string;
  sectionId: string | null;
  state: 'review' | 'live' | 'hidden';
  stage: import('@sampledge/contracts').VoiceStage;
  teamNote: string;
  votes: number;
  followers: number;
  comments: number;
  reactions: Partial<Record<import('@sampledge/contracts').VoiceReaction, number>>;
  /** For Trending: support against age. */
  hot: number;
  createdAt: Date;
  stageAt: Date;
}
/** One person and one idea. `person` is the same for their work and personal account. */
export interface VoiceIdeaPersonDoc {
  _id: string;
  ideaId: string;
  person: string;
  tenantId: string;
  userId: string;
  vote: boolean;
  follow: boolean;
  reaction: import('@sampledge/contracts').VoiceReaction | null;
  updatedAt: Date;
}
export interface VoiceCommentDoc {
  _id: string;
  ideaId: string;
  clientId: string;
  person: string;
  tenantId: string;
  userId: string;
  authorName: string;
  team: boolean;
  text: string;
  createdAt: Date;
}
export interface VoiceReportDoc {
  _id: string;
  ideaId: string;
  commentId: string | null;
  person: string;
  reason: import('@sampledge/contracts').VoiceReportReason;
  createdAt: Date;
}
/** VibeLive (docs/vibelive.md): one broadcast, in the SampConnect Network tenant. */
export interface LiveSessionDoc extends TenantOwned {
  hostId: string;
  clientLiveId: string;
  /** Present until it ends: one broadcast at a time per person (unique index). */
  open?: true;
  state: import('@sampledge/contracts').LiveState;
  title: string;
  description: string;
  category: import('@sampledge/contracts').LiveCategory;
  language: string;
  audience: import('@sampledge/contracts').LiveAudience;
  /** The group whose members may watch (audience `group`). */
  groupId: string | null;
  invitedUserIds: string[];
  /** The host's organization when they went live (audience `colleagues`). */
  homeTenantId: string | null;
  quality: import('@sampledge/contracts').LiveQuality;
  orientation: import('@sampledge/contracts').LiveOrientation;
  allow: import('@sampledge/contracts').LiveAllow;
  slowModeSeconds: number;
  blockedWords: string[];
  room: string;
  maxViewers: number;
  /** When the time limit ends it; set on going live. */
  endsAt: Date | null;
  paused: boolean;
  /** Since when the host's connection is gone. */
  hostAwayAt: Date | null;
  pinnedCommentId: string | null;
  coverKey: string | null;
  thumbAt: Date | null;
  viewers: number;
  peakViewers: number;
  comments: number;
  reactions: import('@sampledge/contracts').LiveReactionCounts;
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  endReason: import('@sampledge/contracts').LiveEndReason | null;
  /** Counted once, when it ended. */
  totals?: {
    uniqueViewers: number;
    watchSeconds: number;
    commenters: number;
    newFollowers: number;
    guests: number;
    pollVoters: number;
  };
  eraseCommentsAt?: Date;
  /** Who helps run it, and with what. */
  moderators: { userId: string; rights: import('@sampledge/contracts').LiveModRight[] }[];
  maxGuests: number;
  stage: LiveStageDoc[];
  layout: import('@sampledge/contracts').LiveLayout;
  focusUserId: string | null;
  /** The question everybody sees. */
  questionId: string | null;
  pollId: string | null;
  battle: LiveBattleDoc | null;
  recording: LiveRecordingDoc | null;
  eventId: string | null;
  roomId: string | null;
  /** Only people registered for `eventId` may watch. */
  registeredOnly: boolean;
  questions: number;
  /** People watching at each minute, for the report. */
  timeline: number[];
  battles: { names: [string, string]; votes: [number, number]; winner: string | null }[];
}
export interface LiveStageDoc {
  userId: string;
  cohost: boolean;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  at: Date;
  until: Date | null;
  /** Agreed to be recorded. */
  consent: boolean;
}
export interface LiveBattleDoc {
  id: string;
  mode: 'vote' | 'quiz';
  topic: string;
  sides: { id: string; votes: number; points: number }[];
  open: boolean;
  endsAt: Date;
  /** Quiz: the questions (Brain Arena's), and what each side answered. */
  rounds: { q: string; options: string[]; right: number }[];
  round: number;
  roundEndsAt: Date | null;
  answers: Record<string, number>;
  last: { question: string; answer: string; right: string[] } | null;
}
export interface LiveRecordingDoc {
  state: import('@sampledge/contracts').LiveRecordingState;
  replayId: string;
  egressId: string | null;
  fileName: string;
  at: Date;
  since: Date | null;
  refused: string[];
}
/** One person watching one broadcast, however many devices or times they join. */
export interface LiveViewerDoc extends TenantOwned {
  liveId: string;
  userId: string;
  /** The media server's ids of the connections open now. */
  conns: string[];
  online: boolean;
  /** Since when they are watching without a break. */
  since: Date | null;
  watchMs: number;
  /** Connections made in all; 0 for somebody who never watched (muted before they could). */
  joins: number;
  firstAt: Date;
  lastAt: Date;
  /** The host's decisions about them, for this broadcast only. */
  removed: boolean;
  mutedUntil: Date | null;
  guest?: import('@sampledge/contracts').LiveGuestState;
  guestAt?: Date;
  /** Invited for the Audience Spotlight: this long. */
  spotlightSeconds?: number | null;
  wasGuest?: boolean;
  /** Asked to watch a broadcast that isn't for them (live-door.service.ts). */
  door?: 'none' | 'asked' | 'declined' | 'in';
  doorAt?: Date;
  /** Reactions they sent. */
  taps?: number;
}
export interface LiveQuestionDoc extends TenantOwned {
  liveId: string;
  userId: string;
  clientQuestionId: string;
  text: string;
  anonymous: boolean;
  votes: number;
  state: import('@sampledge/contracts').LiveQuestionState;
  createdAt: Date;
}
export interface LivePollDoc extends TenantOwned {
  liveId: string;
  clientPollId: string;
  kind: 'poll' | 'quiz';
  question: string;
  options: { text: string; votes: number }[];
  multiple: boolean;
  correct: number | null;
  voters: number;
  open: boolean;
  endsAt: Date | null;
  createdAt: Date;
}
/** One vote of one person: on a question, a poll (`choices`) or a battle (`choice`). */
export interface LiveVoteDoc extends TenantOwned {
  liveId: string;
  topic: string;
  userId: string;
  choices: number[];
  choice: string | null;
  right?: boolean;
  at: Date;
}
export interface LiveEventDoc extends TenantOwned {
  hostId: string;
  clientEventId: string;
  state: import('@sampledge/contracts').LiveEventState;
  title: string;
  description: string;
  category: import('@sampledge/contracts').LiveCategory;
  language: string;
  audience: import('@sampledge/contracts').LiveAudience;
  groupId: string | null;
  invitedUserIds: string[];
  homeTenantId: string | null;
  startsAt: Date;
  timeZone: string;
  minutes: number;
  registration: boolean;
  guestIds: string[];
  roomId: string | null;
  liveId: string | null;
  coverKey: string | null;
  createdAt: Date;
}
export interface LiveEventPersonDoc extends TenantOwned {
  eventId: string;
  userId: string;
  going: boolean;
  remindMinutes: number | null;
  /** When to remind; removed once it was done. */
  remindAt?: Date;
  /** Their own calendar's entry. */
  calendarEventId: string | null;
  at: Date;
}
export interface LiveRoomDoc extends TenantOwned {
  ownerId: string;
  clientRoomId: string;
  name: string;
  description: string;
  category: import('@sampledge/contracts').LiveCategory;
  language: string;
  audience: import('@sampledge/contracts').LiveAudience;
  homeTenantId: string | null;
  times: import('@sampledge/contracts').LiveRoomTimes | null;
  moderators: { userId: string; rights: import('@sampledge/contracts').LiveModRight[] }[];
  followers: number;
  /** When the next weekly session has to be planned. */
  planAt?: Date;
  createdAt: Date;
}
export interface LiveRoomPersonDoc extends TenantOwned {
  roomId: string;
  userId: string;
  at: Date;
}
export interface LiveRoomPostDoc extends TenantOwned {
  roomId: string;
  userId: string;
  clientPostId: string;
  text: string;
  createdAt: Date;
}
export interface LiveReplayDoc extends TenantOwned {
  liveId: string;
  hostId: string;
  state: 'saving' | 'ready' | 'failed';
  title: string;
  category: import('@sampledge/contracts').LiveCategory;
  audience: import('@sampledge/contracts').LiveReplayAudience;
  allowDownload: boolean;
  key: string | null;
  sizeBytes: number;
  durationMs: number;
  views: number;
  recordedAt: Date;
  expiresAt?: Date;
  /** Its viewers were told that they can watch it. */
  announced: boolean;
}
export interface LiveReplayViewDoc extends TenantOwned {
  replayId: string;
  userId: string;
  at: Date;
}
/** Somebody's own choices for Explore, and whether the team features them. */
export interface LiveCreatorDoc extends TenantOwned {
  userId: string;
  prefs?: Partial<import('@sampledge/contracts').LivePrefs>;
  /** By broadcaster: hear when they go live, or don't, whatever `prefs.alerts` says. */
  bells?: Record<string, 'on' | 'off'>;
  featured?: boolean;
}
export interface LiveCommentDoc extends TenantOwned {
  liveId: string;
  userId: string;
  clientCommentId: string;
  text: string;
  media?: import('@sampledge/contracts').LiveCommentMedia | null;
  replyTo: { commentId: string; userId: string; name: string; text: string } | null;
  /** By person: one emoji each. */
  reacts?: Record<string, string>;
  createdAt: Date;
  deletedAt: Date | null;
}
/** A picture sent with a live comment. Nobody sees it before its comment is there. */
export interface LivePictureDoc extends TenantOwned {
  liveId: string;
  userId: string;
  key: string;
  commentId: string | null;
  at: Date;
}
/** Somebody the SampConnect team doesn't let go live. */
export interface LiveSuspensionDoc extends TenantOwned {
  userId: string;
  reason: string;
  at: Date;
  byName: string;
}
/** `_id`: an organization, or `platform` for the SampConnect team. */
export interface VoiceSettingsDoc {
  _id: string;
  settings: Record<string, unknown>;
  updatedAt: Date;
  updatedBy: string;
}

export interface ScheduledMessageDoc extends TenantOwned {
  conversationId: string;
  userId: string;
  clientMessageId: string;
  content: { text: string; mentions: string[] };
  replyToMessageId: string | null;
  creative?: CreativeMessage;
  sendAt: Date;
  /** 'sending' is a short-lived claim held by the sweeper. */
  status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';
  messageId: string | null;
  error: string | null;
  attempts: number;
  createdAt: Date;
  updatedAt: Date;
}

/** "Remind me" on a message (docs/chat-spaces.md). Private to `userId`. */
export interface ReminderDoc extends TenantOwned {
  userId: string;
  clientReminderId: string;
  messageId: string;
  conversationId: string;
  remindAt: Date;
  note: string | null;
  preview: string;
  /** 'firing' is a short-lived claim held by the sweeper. */
  status: 'scheduled' | 'firing' | 'fired' | 'cancelled';
  claimedAt: Date | null;
  firedAt: Date | null;
  cardMessageId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** One embedding per message per embedding model (the vector index for semantic search). */
export interface AiEmbeddingDoc extends TenantOwned {
  conversationId: string;
  messageId: string;
  senderId: string;
  /** Embedding model id, e.g. "basic-hash-512" or "model:nomic-embed-text". */
  model: string;
  vector: number[];
  changeSequence: number;
  createdAt: Date;
}

/** How far each conversation is indexed, per embedding model. */
export interface AiIndexStateDoc extends TenantOwned {
  conversationId: string;
  model: string;
  indexedUpTo: number;
  updatedAt: Date;
}

/** Cached summaries, keyed by conversation, message range and engine. Expire after a week. */
export interface AiSummaryCacheDoc extends TenantOwned {
  conversationId: string;
  key: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

/** A drafted action waiting for the person to confirm. Nothing happens until they do. */
export interface AiProposalDoc extends TenantOwned {
  userId: string;
  kind: 'send_message';
  conversationId: string;
  text: string;
  risk: { level: 'normal' | 'sensitive'; categories: string[] };
  status: 'pending' | 'confirmed' | 'dismissed';
  /** Idempotency key for the message sent on confirm. */
  clientMessageId: string;
  messageId: string | null;
  createdAt: Date;
  expiresAt: Date;
  confirmedAt: Date | null;
}

/** A suggested task the person dismissed. Private to them; expires after 180 days. */
export interface AiSuggestionDismissalDoc extends TenantOwned {
  userId: string;
  /** aiSuggestionId(conversationId, messageId, text) from @sampledge/contracts. */
  suggestionId: string;
  createdAt: Date;
}

/** One transcript per recording or voice message, from the tenant's own speech-to-text server. */
export interface AiTranscriptDoc extends TenantOwned {
  attachmentId: string;
  conversationId: string;
  messageId: string | null;
  kind: string | null;
  status: 'queued' | 'processing' | 'done' | 'failed';
  text: string | null;
  segments: { startMs: number; endMs: number; text: string }[];
  language: string | null;
  model: string | null;
  error: string | null;
  attempts: number;
  /** null when queued automatically (call recordings). */
  requestedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Bumped by every correction or review. */
  revision?: number;
  /** Revision at which each segment was last corrected (0 or absent: machine text). */
  segmentRevs?: number[];
  /** Revision at which the whole text was last corrected (transcripts without segments). */
  textRev?: number;
  edited?: boolean;
  reviewedBy?: string | null;
  reviewedAt?: Date | null;
  translations?: TranscriptTranslationDoc[];
}

/** Minutes of meeting for one call (docs/minutes.md). */
export interface MeetingMinutesDoc extends TenantOwned {
  callId: string;
  conversationId: string;
  meetingId: string | null;
  title: string;
  media: 'audio' | 'video';
  startedAt: Date;
  endedAt: Date | null;
  durationSec: number | null;
  attendees: MinutesAttendee[];
  agenda: string;
  summary: string;
  decisions: string[];
  actionItems: MinutesActionItem[];
  openQuestions: string[];
  notes: string;
  language: string;
  sources: MinutesSources;
  engine: 'basic' | 'model' | 'manual';
  status: 'draft' | 'shared';
  revision: number;
  /** Revision at which each editable field last changed (per-field merge). */
  fieldRevs: Partial<Record<MinutesEditableField, number>>;
  /** People in the call (they may edit, with moderators and admins). */
  editorIds: string[];
  createdBy: string;
  createdAt: Date;
  updatedBy: string;
  updatedAt: Date;
  sharedBy: string | null;
  sharedAt: Date | null;
  /** The "Minutes shared" card in the conversation. */
  messageId: string | null;
}

/** A live caption line kept for the minutes (only when the organization turned that on). */
export interface CallCaptionDoc extends TenantOwned {
  callId: string;
  conversationId: string;
  /** null for guests. */
  userId: string | null;
  speaker: string;
  text: string;
  at: Date;
  /** TTL: removed after the organization's caption retention. */
  expiresAt: Date;
}

export interface TranscriptTranslationDoc {
  language: string;
  status: 'queued' | 'processing' | 'done' | 'failed';
  text: string | null;
  segments: { startMs: number; endMs: number; text: string }[];
  engine: 'model' | 'stt' | null;
  error: string | null;
  attempts: number;
  /** The original's revision this was translated from (outdated once the original changes). */
  sourceRevision: number;
  segmentRevs?: number[];
  textRev?: number;
  edited?: boolean;
  reviewedBy?: string | null;
  reviewedAt?: Date | null;
  requestedBy: string | null;
  updatedAt: Date;
}

/** A public booking page (`/book/<slug>`); slugs are unique across all tenants. */
export interface BookingPageDoc extends TenantOwned {
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  hostIds: string[];
  mode: 'all' | 'any';
  bufferMinutes: number;
  minNoticeMinutes: number;
  horizonDays: number;
  media: 'audio' | 'video';
  enabled: boolean;
  category?: string;
  durationOptions?: number[];
  maxPerDay?: number;
  questions?: { key: BookingQuestionKey; required: boolean }[];
  /** Absent on older links: follows `media`. */
  format?: BookingFormat;
  externalUrl?: string;
  maxPerWeek?: number;
  instructions?: string;
  cancelNoticeMinutes?: number;
  rescheduleNoticeMinutes?: number;
  location?: string;
  color?: string;
  requireConfirmation?: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A person's personal booking link (`/book/<handle>`), unique across all organizations. */
export interface BookingProfileDoc extends TenantOwned {
  userId: string;
  handle: string;
  enabled: boolean;
  intro: string;
  pageIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** A file a client attached on a booking form; `meetingId` is set once the booking is made. */
export interface BookingFileDoc extends TenantOwned {
  bookingPageId: string;
  meetingId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string | null;
  createdAt: Date;
}

/** An outside calendar read through its private iCal address (busy times only). */
export interface CalendarFeedDoc extends TenantOwned {
  userId: string;
  provider: 'google' | 'outlook' | 'apple' | 'other';
  name: string;
  /** Sealed with the settings cipher. */
  url: string;
  addressHint: string;
  status: 'ok' | 'error' | 'pending';
  error: string | null;
  lastSyncAt: Date | null;
  nextSyncAt: Date | null;
  busyCount: number;
  createdAt: Date;
}

/**
 * One reminder about one birthday for one person (docs/celebrations.md). The unique key
 * (recipient, birthday person, year, kind) is what keeps reminders from ever repeating.
 * kind 'later:<n>' rows are "Remind me later" requests; they carry `remindAt`.
 */
export interface BirthdayNoticeDoc extends TenantOwned {
  recipientId: string;
  birthdayUserId: string;
  year: number;
  kind: string;
  remindAt: Date | null;
  sentAt: Date | null;
  createdAt: Date;
}

export interface BirthdayWishDoc extends TenantOwned {
  /** Whose birthday. */
  userId: string;
  year: number;
  authorId: string;
  clientId: string;
  kind: 'message' | 'card' | 'celebration' | 'video';
  text: string;
  card: import('@sampledge/contracts').BirthdayCard | null;
  private: boolean;
  /** emoji → user ids. */
  reactions: Record<string, string[]>;
  hidden: boolean;
  removedAt: Date | null;
  createdAt: Date;
}

export interface WishReportDoc extends TenantOwned {
  wishId: string;
  reporterId: string;
  reason: string;
  details: string;
  status: 'open' | 'removed' | 'dismissed';
  createdAt: Date;
  resolvedBy: string | null;
  resolvedAt: Date | null;
}

export interface AchievementDoc extends TenantOwned {
  userId: string;
  kind: 'user' | 'milestone' | 'birthday';
  /** Milestones: the rule; birthdays: `birthday:<year>`. Unique per person. */
  ruleId: string | null;
  clientId: string | null;
  title: string;
  description: string;
  date: string;
  category: string;
  imageUrl: string | null;
  emoji: string;
  visibility: 'public' | 'connections' | 'private';
  createdAt: Date;
  updatedAt: Date;
  /** A removed milestone or birthday stays (hidden) so it is never awarded again. */
  deletedAt?: Date;
}

/** One per workspace (docs/storage-quotas.md). */
export interface StoragePolicyDoc extends TenantOwned {
  /** Set by SampConnect's console. Absent = the console default. null = no limit. */
  capacityBytes?: number | null;
  /** Everyone's share unless they have their own. null = no per-person limit. */
  memberDefaultBytes: number | null;
  retention: {
    enabled: boolean;
    days: number;
    kinds: import('@sampledge/contracts').StorageKind[];
  };
  updatedAt: Date;
  updatedBy: string | null;
}

/** A person's own storage share (set by the workspace owner, or the console for personal accounts). */
export interface StorageAllocationDoc extends TenantOwned {
  userId: string;
  bytes: number;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Running total of what a person stores (original files they uploaded, not forwarded copies). */
export interface StorageUsageDoc extends TenantOwned {
  userId: string;
  bytes: number;
  files: number;
  updatedAt: Date;
}

// ─── Social publishing (docs/social-publishing.md) ─────────────────────────

export interface SocialAccountDoc extends TenantOwned {
  userId: string;
  platform: import('@sampledge/contracts').SocialPlatformId;
  kind: string;
  remoteId: string;
  name: string;
  handle: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  server: string | null;
  brand: string | null;
  /** AES-256-GCM sealed JSON of the tokens (never returned to apps). */
  tokens: string;
  tokenExpiresAt: Date | null;
  scopes: string[];
  status: import('@sampledge/contracts').SocialAccountStatus;
  statusReason: string | null;
  connectedAt: Date;
  updatedAt: Date;
  lastPublishedAt: Date | null;
  /** Belongs to the workspace, not to `userId` (who connected it). */
  company?: boolean;
  /** Followers as the platform last reported them (null = it doesn't say). */
  followers?: number | null;
  syncedAt?: Date | null;
}

/** An account's followers on one day, for growth. Only what the platform reported. */
export interface SocialStatDoc extends TenantOwned {
  accountId: string;
  platform: import('@sampledge/contracts').SocialPlatformId;
  /** YYYY-MM-DD (UTC). */
  day: string;
  followers: number;
}

/** Something kept for later posts (docs/social-publishing.md → Library). */
export interface SocialLibraryDoc extends TenantOwned {
  userId: string;
  /** Shared by everyone who publishes for the company. */
  company?: boolean;
  clientId: string;
  kind: import('@sampledge/contracts').SocialLibraryKind;
  name: string;
  text: string;
  hashtags: string[];
  media: import('@sampledge/contracts').SocialMediaMeta | null;
  category: string | null;
  uses: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SocialPostDoc extends TenantOwned {
  userId: string;
  /** Written for the workspace's accounts by `userId`. */
  company?: boolean;
  review?: {
    state: 'waiting' | 'approved' | 'changes';
    note: string;
    suggestion?: string;
    byId: string | null;
    at: Date;
  } | null;
  /** Personal posts: the people its author asked to look at it first. */
  reviewerIds?: string[];
  category?: string | null;
  /** A draft's planned day came and its author was told. */
  remindedAt?: Date | null;
  /** The hub channel it also shows in, and the post there once it is out. */
  hubChannelId?: string | null;
  hubPostId?: string | null;
  clientId: string;
  status: import('@sampledge/contracts').SocialPostStatus;
  format: import('@sampledge/contracts').SocialFormat;
  caption: string;
  hashtags: string[];
  title: string;
  link: string | null;
  media: import('@sampledge/contracts').SocialMediaMeta[];
  thumbnailId: string | null;
  targets: import('@sampledge/contracts').SocialTarget[];
  scheduledAt: Date | null;
  fromPostId: string | null;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  /** Set once the finished notification went out (so it goes once). */
  notifiedStatus: string | null;
}

export interface SocialDeliveryDoc extends TenantOwned {
  userId: string;
  /** For one of the workspace's accounts. */
  company?: boolean;
  postId: string;
  accountId: string;
  platform: import('@sampledge/contracts').SocialPlatformId;
  /** draft | queued | publishing | published | failed | needs_action | canceled */
  status: 'draft' | 'queued' | 'publishing' | 'published' | 'failed' | 'needs_action' | 'canceled';
  /** When the queue may pick it up (schedule, retry back-off, processing check). */
  dueAt: Date | null;
  /** A worker owns it until then (a crashed worker's job is picked up again after). */
  leaseUntil: Date | null;
  attempts: number;
  /** The platform is still processing (Instagram container, TikTok, X video). */
  processing: boolean;
  resume: Record<string, unknown> | null;
  error: { code: string; message: string; retryable: boolean } | null;
  remoteId: string | null;
  remoteUrl: string | null;
  publishedAt: Date | null;
  metrics: import('@sampledge/contracts').SocialMetrics | null;
  metricsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Streaks, XP and rewards (docs/streaks.md) ───────────────────────────────

/** One streak of one person (their network identity when linked). */
export interface StreakDoc extends TenantOwned, StreakState {
  userId: string;
  /** Redemptions that added a freeze (so a retried one adds it once). */
  freezeKeys?: string[];
  kind: import('@sampledge/contracts').StreakId;
  /** When the last qualifying action was counted. */
  lastAt?: Date | null;
  /** The local day `todayCount` counts for. */
  todayDay: string | null;
  todayCount: number;
  /** Optimistic concurrency. */
  v: number;
  updatedAt: Date;
}
/** One qualifying action, so the same thing never counts twice (TTL a few days). */
export interface StreakMarkDoc extends TenantOwned {
  userId: string;
  kind: string;
  key: string;
  at: Date;
}
export interface RewardProfileDoc extends TenantOwned {
  userId: string;
  xp: number;
  xpDay: string | null;
  xpToday: number;
  level: number;
  /** `info`: how a rank or challenge badge looked when earned (the Console may change it later). */
  badges: { id: string; at: Date; info?: import('@sampledge/contracts').BadgeInfo }[];
  prefs: Partial<import('@sampledge/contracts').StreakPrefs>;
  tz: string;
  breakFrom: string | null;
  breakUntil: string | null;
  breakNextAllowed: string | null;
  winRun: number;
  bestWinRun: number;
  /** Unseen celebrations (newest last, at most 10). */
  celebrations: import('@sampledge/contracts').StreakCelebration[];
  /** When the next streak reminder may go out (null = none planned). */
  nextReminderAt: Date | null;
  /** When a missed day has to be settled (a streak ends or a freeze covers it). */
  settleAt?: Date | null;
  /** Days a time zone change made shorter: never counted as missed (latest 5). */
  tzDays?: string[];
  /** Recovery tokens held. */
  tokens?: number;
  /** Rewards are paused for this person by a Console Admin (streaks still count). */
  suspended?: { reason: string; at: Date; by: string } | null;
  /** Points that expired or were taken back by a correction. */
  lapsed?: number;
  /** The last time points were checked for expiry (local day). */
  lapsedDay?: string | null;
  /** Rewards locker choices (ids from LOCKER_ITEMS; absent on older rows). */
  equipped?: Partial<import('@sampledge/contracts').LockerEquipped>;
  /** Points spent on redemptions (available = xp − spent; level follows xp). */
  spent?: number;
  /** Rewards & Benefits: points used there, less what came back (part of `spent`). */
  benefitUsed?: number;
  /** Points left from before Rewards & Benefits started, as counted on the first look. */
  benefitOld?: number;
  /** Points won there on wheels and scratch cards: spendable, no XP. */
  prizes?: number;
  /** Competitive points from matches, kept apart from XP (gamification). */
  comp?: { earned?: number; deducted?: number } | null;
  /** Locker items redeemed with points. */
  owned?: string[];
  /** Keys of the latest credits and redemptions (makes a retried credit a no-op). */
  recentKeys?: string[];
  /** Games finished in a row without quitting one. */
  completionRun?: number;
  /** Game reward points credited today (own daily cap). */
  gameDay?: string | null;
  gameToday?: number;
  /** SampCoins credited this week and month, for the limits (docs/sampcoin.md → Limits). */
  coinUse?: import('@sampledge/contracts').CoinUse;
  bestCompletionRun?: number;
  /** Lost streaks already warned about (kind:lostDay), latest 20. */
  expiryWarned?: string[];
  /** Community challenges already seen, so only a new one is announced. */
  knownChallenges?: string[];
  v: number;
  updatedAt: Date;
}
/** Something that happened to a streak (docs/streaks.md → History). Append-only. */
export interface StreakEventDoc extends TenantOwned {
  userId: string;
  key: string;
  type: import('@sampledge/contracts').StreakEventType;
  streak: import('@sampledge/contracts').StreakId;
  length: number;
  day: string;
  detail: string;
  at: Date;
}
/** One recovery of a lost streak, or a request for one (docs/streaks.md → Recovery). */
export interface StreakRecoveryDoc extends TenantOwned {
  userId: string;
  key: string;
  streak: import('@sampledge/contracts').StreakId;
  length: number;
  lostDay: string;
  method: import('@sampledge/contracts').RecoveryMethod;
  cost: number;
  status: 'pending' | 'done' | 'declined';
  at: Date;
  decidedAt: Date | null;
  decidedBy: string | null;
  note: string | null;
}
/** A person's progress in one round of a challenge (docs/streaks.md → Challenges). */
export interface StreakChallengeDoc extends TenantOwned {
  userId: string;
  challengeId: string;
  /** The round: a day, week or month key, or `once`. */
  round: string;
  progress: number;
  goal: number;
  completedAt: Date | null;
  at: Date;
}
/**
 * StreakSphere (docs/streaks.md → StreakSphere): one achievement, written by the server when it
 * happens. Who may see it is decided when it is read, from the owner's settings at that moment.
 */
export interface AchievementPostDoc extends TenantOwned {
  userId: string;
  /** The owner's organization, so colleagues find it. */
  homeTenantId: string | null;
  /** What happened, once per person: `rank:30`. */
  key: string;
  type: import('@sampledge/contracts').AchievementType;
  title: string;
  body: string;
  emoji: string;
  color: string;
  categoryId: string | null;
  days: number | null;
  points: number;
  badge: Pick<
    import('@sampledge/contracts').BadgeInfo,
    'title' | 'emoji' | 'color' | 'rarity'
  > | null;
  /** A team's achievement: seen by its members, or by everyone when the community is public. */
  communityId: string | null;
  /** Worth telling connections about. */
  major: boolean;
  counts: Partial<Record<import('@sampledge/contracts').AchievementReaction, number>>;
  comments: number;
  /** Reactions plus two per comment, for Trending. */
  heat: number;
  /** Hidden by a moderator in the Console. */
  hidden: { at: Date; by: string } | null;
  /** Taken off StreakSphere by its owner. */
  removedAt: Date | null;
  at: Date;
}
/** One person's reaction to an achievement. The tenant is the reacting person's. */
export interface AchievementReactionDoc extends TenantOwned {
  userId: string;
  postId: string;
  reaction: import('@sampledge/contracts').AchievementReaction;
  at: Date;
}
export interface AchievementCommentDoc extends TenantOwned {
  userId: string;
  postId: string;
  clientId: string;
  text: string;
  hidden: { at: Date; by: string } | null;
  at: Date;
}
export interface AchievementReportDoc extends TenantOwned {
  /** Who reported it. */
  userId: string;
  target: 'post' | 'comment';
  targetId: string;
  reason: (typeof import('@sampledge/contracts').ACHIEVEMENT_REPORT_REASONS)[number];
  note: string | null;
  /** `hidden`: taken down, and can be shown again. */
  status: 'open' | 'hidden' | 'done';
  at: Date;
}
/** Two people keeping the same streak for some days. The tenant is the challenger's. */
export interface AchievementDuelDoc extends TenantOwned {
  /** The challenger. */
  userId: string;
  /** Owner keys (`tenantId:userId`), challenger first. */
  people: [string, string];
  streak: import('@sampledge/contracts').StreakId;
  days: number;
  status: import('@sampledge/contracts').DuelStatus;
  start: string | null;
  end: string | null;
  /** Verified days of each, kept when it is over. */
  done: [string[], string[]] | null;
  createdAt: Date;
  /** When it has to be looked at again: an unanswered one expires, a running one ends. */
  dueAt: Date | null;
}
/** Someone who follows another person's achievements. The tenant is the follower's. */
export interface AchievementTrackDoc extends TenantOwned {
  userId: string;
  /** Owner key of the person they track. */
  target: string;
  at: Date;
}
/** Global: a leaderboard as it stood at the end of a day (rank up and down). */
export interface StreakBoardSnapshotDoc {
  _id: string;
  board: string;
  day: string;
  at: Date;
  scores: { k: string; s: number }[];
}
/** One rewards wallet row (docs/streaks.md → Rewards wallet). */
export interface RewardLedgerDoc extends TenantOwned {
  /** Always the points of SampConnect, never the survey rewards of a panel (rewards-policy.ts). */
  ledger: import('@sampledge/contracts').EngagementLedger['ledger'];
  userId: string;
  /** Unique per person: the same credit or redemption is written once. */
  key: string;
  type: import('@sampledge/contracts').RewardTxnType;
  /** Competitive rows: which way the balance moved. */
  sign?: 1 | -1;
  category: import('@sampledge/contracts').RewardCategory | 'redeem';
  amount: number;
  wanted: number | null;
  status: import('@sampledge/contracts').RewardTxnStatus;
  title: string;
  detail: string;
  reason: string | null;
  ref: import('@sampledge/contracts').RewardRef | null;
  /** Redemptions: what was bought (item id or `freeze:<kind>`). */
  item?: string | null;
  /** Credits on top of the daily cap (badges, milestones, weekly bonus, referrals). */
  uncapped?: boolean;
  /** Rewards & Benefits: what could be spent before and after this row. */
  balance?: { before: number; after: number };
  /** Game rewards: capped by this daily game cap instead of the XP cap (docs/games-hub.md). */
  gameCap?: number | null;
  gameWeekCap?: number | null;
  day: string;
  at: Date;
}
/** XP and actions per local day (heatmap, insights). */
export interface ActivityDayDoc extends TenantOwned {
  userId: string;
  day: string;
  xp: number;
  counts: Record<string, number>;
}
/** A saved icon collection (docs/iconverse.md). `_id` is the id the device made. */
export interface IconCollectionDoc extends TenantOwned {
  userId: string;
  name: string;
  prefs: import('@sampledge/contracts').IconPrefs;
  shared: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** An uploaded icon: the shapes read out of the SVG, never the file. */
export interface IconUploadDoc extends TenantOwned {
  userId: string;
  name: string;
  viewBox: [number, number, number, number];
  parts: import('@sampledge/contracts').IconPart[];
  shared: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** Text & Status Studio drafts and own templates (docs/text-studio.md). Max 200 per person. */
export interface StudioDesignDoc extends TenantOwned {
  userId: string;
  kind: import('@sampledge/contracts').StudioDesignKind;
  name: string;
  design: import('@sampledge/contracts').StudioDesign;
  createdAt: Date;
  updatedAt: Date;
}

/** My Calendar event (docs/my-calendy.md). `_id` is the id the device made. */
export interface CalendyEventDoc
  extends
    TenantOwned,
    Omit<
      import('@sampledge/contracts').CalendyEvent,
      'eventId' | 'ownerName' | 'guests' | 'files' | 'createdAt' | 'updatedAt'
    > {
  fileIds?: string[];
  guests: { userId: string; response: import('@sampledge/contracts').CalendyResponse }[];
  /** The next reminder, for the sweep; null when none is left. */
  nextRemindAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
/** One person's My Calendar settings. */
export interface CalendyPrefsDoc extends TenantOwned {
  userId: string;
  prefs: import('@sampledge/contracts').CalendyPrefs;
  /** When to tell them about the next special day; null when there is nothing to tell. */
  nextSpecialAt: Date | null;
  updatedAt: Date;
}
/**
 * A shared event (docs/global-calendar.md): one record, whoever sees it. `tenantId` is the
 * organizer's organization (or the network tenant for a personal account). `_id` is made by the
 * device. Read across tenants only through WorldEventsService, which filters by audience.
 */
export interface WorldEventDoc
  extends
    TenantOwned,
    Omit<
      import('@sampledge/contracts').WorldEvent,
      | 'eventId'
      | 'files'
      | 'audience'
      | 'organizer'
      | 'following'
      | 'mine'
      | 'counts'
      | 'own'
      | 'canEdit'
      | 'nextDate'
      | 'createdAt'
      | 'updatedAt'
    > {
  ownerId: string;
  /** Kept with the event so Discover can search it. */
  ownerName: string;
  organizationName: string | null;
  scope: import('@sampledge/contracts').WorldAudience;
  groupIds: string[];
  /** Lower-cased. */
  departments: string[];
  departmentNames: string[];
  /** Chosen people, and anyone invited later. */
  userIds: string[];
  fileIds: string[];
  /** The people told when it is published; false = published quietly. */
  announce: boolean;
  announcedAt: Date | null;
  /** The span it can be on, anywhere in the world. */
  firstAt: Date;
  lastAt: Date;
  /** The day it is on now or next; all null when it is over. */
  nextDate: string | null;
  nextStart: Date | null;
  nextEnd: Date | null;
  counts: Omit<import('@sampledge/contracts').WorldEvent['counts'], 'rating'>;
  /** What people who went said, for the average. */
  ratings?: { sum: number; people: number };
  /** Popularity, for Trending. */
  score: number;
  createdAt: Date;
  updatedAt: Date;
}
/** What one person does with a shared event. */
export interface WorldEventPersonDoc extends TenantOwned {
  eventId: string;
  userId: string;
  answer: import('@sampledge/contracts').WorldAnswer | null;
  saved: boolean;
  reaction: string | null;
  /** 1 to 5, once it has started. */
  rating?: number | null;
  reminders: number[] | null;
  hidden: boolean;
  invitedBy: string | null;
  nextRemindAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface WorldEventCommentDoc extends TenantOwned {
  eventId: string;
  userId: string;
  text: string;
  createdAt: Date;
}
export interface WorldEventReportDoc extends TenantOwned {
  eventId: string;
  userId: string;
  reason: string;
  createdAt: Date;
  /** Null once the console has dealt with it. */
  openAt: Date | null;
}
export interface WorldFollowDoc extends TenantOwned {
  userId: string;
  organizerId: string;
  createdAt: Date;
}
/** A document on a calendar event, personal or shared. */
export interface CalendarFileDoc extends TenantOwned {
  userId: string;
  /** Null until the event is saved; unused ones are removed after a day. */
  eventId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string | null;
  createdAt: Date;
}
/** `platform` (the console's rules) or a tenant id (its own). */
export interface CalendarPolicyDoc {
  _id: string;
  tenantId?: string;
  policy: Record<string, unknown>;
  updatedAt: Date;
  updatedBy: string;
}
/** Global: an occasion, design or sticker the Console added (docs/creative-studio.md). */
export interface CreativeLibraryDoc {
  /** `<kind>:<id>` */
  _id: string;
  kind: import('@sampledge/contracts').LibraryKind;
  live: boolean;
  data: import('@sampledge/contracts').LibraryEntry['data'];
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
}
/** Global: the console's occasion theme rules (docs/occasion-themes.md); one document. */
export interface OccasionThemesDoc {
  _id: 'policy';
  policy: import('@sampledge/contracts').SeasonPolicy;
  updatedAt: Date;
  updatedBy: string;
}

// Learning Hub (docs/learning-hub.md → API). Global: a person's record is keyed by the person.
export interface LearnMeDoc extends Omit<
  import('@sampledge/contracts').LearnMe,
  'streak' | 'countries' | 'weeklyDone' | 'finished'
> {
  _id: string;
  streak: import('@sampledge/contracts').LearnStreakState;
  /** Codes of the countries opened. */
  countries: string[];
  /** Planets opened in the solar system; not set before it existed. */
  worlds?: string[];
  tally: Pick<
    import('@sampledge/contracts').LearnTally,
    'answered' | 'right' | 'rounds' | 'perfect' | 'dailies' | 'expert'
  > & { weeklies?: number };
  quizzes: string[];
  /** Not set before the 18 subjects existed, like the three below. */
  weeklyDone?: string | null;
  finished?: Record<string, string>;
  /** Right answers in the daily and weekly challenges, by month (YYYY-MM). */
  challenge?: Record<string, number>;
  /** The account on the leaderboard; set when somebody joins it. */
  owner?: { tenantId: string; userId: string };
  /** Languages for the news, when the person chose them. */
  news?: import('@sampledge/contracts').LearnNewsPrefs | null;
  /** The country the news opens with; null or not set = all of them. */
  newsCountry?: string | null;
  /** Categories, countries, topics and genres they follow. */
  follow?: import('@sampledge/contracts').LearnFollow;
  /** The last day with an answer, for the console's totals. */
  lastDay?: Date;
  createdAt: Date;
  updatedAt: Date;
}
export interface LearnRoundDoc {
  _id: string;
  owner: string;
  quiz: import('@sampledge/contracts').LearnQuizId;
  level: import('@sampledge/contracts').LearnLevel;
  daily: boolean;
  day: string;
  path: string | null;
  lesson: string | null;
  /** The questions are made again from this, so answers are never stored next to them. */
  seed: string;
  answers: boolean[];
  /** It goes away two days after this; a weekly challenge goes away at `until` instead. */
  createdAt?: Date;
  until?: Date;
}
export interface LearnSeenDoc {
  _id: string;
  day: string;
  topic: string;
  n: number;
  at: Date;
}
export interface LearnPolicyDoc {
  _id: 'policy';
  policy: import('@sampledge/contracts').LearnPolicy;
  updatedAt: Date;
  updatedBy: string;
}
export interface LearnArticleDoc {
  _id: string;
  content: import('@sampledge/contracts').LearnArticleInput;
  state: import('@sampledge/contracts').LearnState;
  version: number;
  history: import('@sampledge/contracts').LearnArticleRow['history'];
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface LearnReportDoc {
  _id: string;
  about: string;
  item: string;
  text: string;
  userId: string;
  open: boolean;
  note: string;
  createdAt: Date;
}

/** The console's word on one story, by its number alone. News itself is never stored. */
export interface LearnNewsMark {
  id: string;
  hidden: boolean;
  featured: boolean;
  at: Date;
}
/** News our own team wrote in MADP: the only news that is saved (contracts: learning-own-news.ts). */
export interface LearnOwnNewsDoc {
  _id: string;
  state: 'draft' | 'live' | 'hidden';
  /** When it came out, or will. */
  at: Date | null;
  title: string;
  text: string;
  link: string;
  lang: import('@sampledge/contracts').LearnLang;
  cats: import('@sampledge/contracts').LearnNewsCat[];
  countries: string[];
  breaking: boolean;
  pinned: boolean;
  picture: { id: string; w: number; h: number; alt: string; credit: string } | null;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy: string;
}
export interface LearnOwnNewsPicDoc {
  _id: string;
  type: string;
  w: number;
  h: number;
  data: import('mongodb').Binary;
  createdAt: Date;
}
/** A highlight or a note. Only its owner can read it: no console route opens this. */
export interface LearnNoteDoc {
  _id: string;
  owner: string;
  kind: import('@sampledge/contracts').LearnNote['kind'];
  item: string;
  title: string;
  part: number;
  partTitle: string;
  scope: import('@sampledge/contracts').LearnScope;
  from: number;
  to: number;
  page?: number | null;
  quote: string;
  ink: import('@sampledge/contracts').LearnInk | null;
  text: string;
  book: string | null;
  find: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface LearnListDoc {
  _id: string;
  owner: string;
  kind: 'notebook' | 'list';
  name: string;
  ink: import('@sampledge/contracts').LearnInk;
  items: { kind: import('@sampledge/contracts').LearnReadKind; item: string }[];
  createdAt: Date;
  updatedAt: Date;
}
export interface LearnFeedDoc {
  _id: string;
  lastOkAt: Date | null;
  lastTryAt: Date;
  fails: number;
  error: string;
}
/**
 * The terms, offers and privacy texts MADP wrote (docs/legal-texts.md). `draft` is the one being
 * worked on, `v<number>` is a published one and never changes.
 */
export interface LegalTextDoc {
  _id: string;
  version: number | null;
  texts: LegalTexts;
  rev: number;
  note: string;
  at: Date;
  by: string;
}
/** A ready-made message MADP added, changed or switched off (docs/ready-messages.md). */
export interface ReadyLineDoc {
  _id: string;
  group: ReadyGroupId;
  en: string;
  hi: string;
  on: boolean;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
}
export interface LearnSettingsDoc {
  _id: 'news' | 'books' | 'knowledge' | 'library';
  policy: unknown;
  updatedAt: Date | null;
  updatedBy: string | null;
  /** News only: when the console last asked every server to read the feeds, and its marks. */
  askedAt?: Date | null;
  marks?: LearnNewsMark[];
  lastRunAt?: Date | null;
  lastFetchAt?: Date | null;
  error?: string;
  /** Version of the starter list that is in the library, and of the one of many languages. */
  starter?: number;
  world?: number;
}

/** Free E-Book Library (docs/learning-hub.md → Books). */
type LearnBookLater = 'subtitle' | 'country' | 'edition' | 'isbn' | 'rating' | 'credit' | 'holder' | 'permission'; // prettier-ignore
/** The fields that came later are not in every book. */
export interface LearnBookDoc
  extends Omit<LearnBookInput, LearnBookLater>, Partial<Pick<LearnBookInput, LearnBookLater>> {
  _id: string;
  state: import('@sampledge/contracts').LearnBookState;
  /** Chosen for the first library: published by itself once the checks are passed. */
  starter: boolean;
  featured: boolean;
  /** Lower comes first among equals. */
  rank: number;
  words: number;
  parts: { n: number; title: string; words: number }[];
  note: string;
  tries: number;
  readers: number;
  linkOk: boolean;
  triedAt: Date | null;
  find: string;
  createdAt: Date;
  /** When it was published. */
  addedAt: Date;
  changedAt?: Date;
  /** For state `scheduled`. */
  publishAt?: Date | null;
  /** The person or the MADP admin who added it. */
  by?: string;
  /** What it is drawn like, and its direction, worked out from the shelves when it is saved. */
  look?: import('@sampledge/contracts').LearnBaseGenre;
  rtl?: boolean;
  /** Its own cover and, for a comic, its pages: ids in learn_book_pics. */
  cover?: string | null;
  pages?: import('@sampledge/contracts').LearnBookPic[];
  /** Fingerprint of the file, so nobody adds it twice. */
  hash?: string;
  /** Pictures in the text: version of the list it was looked through for; its own drawings are in. */
  art?: number;
  drawn?: boolean;
  /** False: no quotation or date cards between its paragraphs. */
  cards?: boolean;
}
/** A page of a comic or a cover. `data` is there once somebody has looked at it. */
export interface LearnBookPicDoc {
  _id: string;
  book: string;
  /** Pages of one upload share it; the book points at them once all have arrived. */
  set: string;
  n: number;
  type: string;
  w: number;
  h: number;
  data: import('mongodb').Binary | null;
  /** Where a page of a free comic is taken from. */
  url: string | null;
  tries: number;
  triedAt: Date | null;
  createdAt: Date;
  /** A drawing readers wait for: it is fetched before anybody turns to it. */
  want?: boolean;
}
/** What the admins did in the library (docs/learning-hub.md → Digital library). */
export interface LearnLibraryLogDoc {
  _id: string;
  at: Date;
  by: string;
  action: string;
  book: string | null;
  title: string;
  detail: string;
}
export interface LearnBookPartDoc {
  _id: string;
  book: string;
  n: number;
  title: string;
  blocks: import('@sampledge/contracts').LearnBlock[];
  /** Key points and more, written by the library's admins. */
  aid?: import('@sampledge/contracts').LearnAid;
  /** Pictures between its paragraphs (docs/learning-hub.md → Books → Pictures). */
  art?: import('../learning/book-art.js').PartArt[];
}
/** One person and one book. Only that person can read it. */
export interface LearnReadingDoc {
  _id: string;
  owner: string;
  book: string;
  part: number;
  at: number;
  percent: number;
  done: boolean;
  saved: boolean;
  favourite: boolean;
  marks: import('@sampledge/contracts').LearnMark[];
  /** Chapters read to their end. */
  read?: number[];
  openedAt: Date | null;
  updatedAt: Date;
}

/** Knowledge Hub item (docs/knowledge-hub.md): notebook, section, page or note. */
export interface KhItemDoc extends TenantOwned {
  kind: import('@sampledge/contracts').KhKind;
  ownerId: string;
  title: string;
  icon: string | null;
  color: string | null;
  notebookId: string | null;
  sectionId: string | null;
  parentId: string | null;
  /** Page depth (1 = page, 2 = subpage, 3 = sub-subpage); 0 for other kinds. */
  depth: number;
  order: number;
  tags: string[];
  /** ProseMirror JSON (notes and pages); null for notebooks and sections. */
  content: import('@sampledge/contracts').KhDoc | null;
  /** Plain text for search and previews. */
  text: string;
  words: number;
  chars: number;
  files: {
    fileId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    addedAt: Date;
  }[];
  locked: boolean;
  private: boolean;
  archivedAt: Date | null;
  deletedAt: Date | null;
  /** Items deleted together (a notebook with its sections and pages) share one batch id. */
  deleteBatch: string | null;
  /** The item a person deleted (listed in Recently deleted); what went with it is not. */
  deleteRoot: boolean;
  rev: number;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
  /** The device that saved last (a device's own consecutive saves are never a conflict). */
  updatedDevice?: string;
  /** When the last version snapshot was taken (autosaves keep one every few minutes). */
  versionAt: Date | null;
  /** Revision at which the text last changed (`rev` also counts titles, colours, moves). */
  contentRev?: number;
  /** Who changed the text last. */
  contentBy?: string;
  /** Who made it, when that is not the owner (an editor's page in a shared notebook). */
  createdBy?: string;
  /** Who it is shared with (docs/knowledge-hub.md → Sharing). A notebook's reach what is in it. */
  shares?: KhShareEntry[];
  layout?: import('@sampledge/contracts').KhLayout;
  commentCount?: number;
}

/** A saved copy of a Knowledge Hub item's content. */
export interface KhVersionDoc extends TenantOwned {
  itemId: string;
  ownerId: string;
  rev: number;
  title: string;
  content: import('@sampledge/contracts').KhDoc;
  words: number;
  reason: import('@sampledge/contracts').KhVersionReason;
  by: string;
  createdAt: Date;
}

export interface KhShareEntry {
  type: import('@sampledge/contracts').KhShareType;
  /** User, member group or conversation; '' for everyone. */
  id: string;
  role: import('@sampledge/contracts').KhShareRole;
  by: string;
  at: Date;
}

export interface KhCommentDoc extends TenantOwned {
  itemId: string;
  parentId: string | null;
  userId: string;
  text: string;
  quote: string | null;
  resolvedAt: Date | null;
  resolvedBy: string | null;
  createdAt: Date;
  editedAt: Date | null;
}

/** A note template someone saved (docs/knowledge-hub.md → Templates). */
export interface KhTemplateDoc extends TenantOwned {
  ownerId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  category: import('@sampledge/contracts').KhTemplateCategory;
  content: import('@sampledge/contracts').KhDoc;
  audience: 'private' | 'workspace';
  createdAt: Date;
  updatedAt: Date;
}

/** One person's favourite and recently used templates (built-in ids and saved ones). */
export interface KhTemplatePrefsDoc extends TenantOwned {
  userId: string;
  favorites: string[];
  recent: string[];
}

/** One person's pin, favourite and last view of a Knowledge Hub item. */
export interface KhMarkDoc extends TenantOwned {
  userId: string;
  itemId: string;
  pinned: boolean;
  favorite: boolean;
  viewedAt: Date | null;
  updatedAt: Date;
}

/** A person's Vault folder (docs/vault.md). */
export interface VaultFolderDoc extends TenantOwned {
  userId: string;
  parentId: string | null;
  name: string;
  color: string;
  trashedAt: Date | null;
  /** What was put in Trash together comes back together. */
  trashBatch: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** What one person did with one file in their Vault. The file itself is the attachment. */
export interface VaultMarkDoc extends TenantOwned {
  userId: string;
  attachmentId: string;
  folderId: string | null;
  favourite: boolean;
  tags: string[];
  openedAt: Date | null;
  /** The document's end date, YYYY-MM-DD, and the last notice sent about it. */
  expiresOn: string | null;
  expiryNotice?: string | null;
  trashedAt: Date | null;
  trashBatch: string | null;
  /** A chat file the person cleared from Trash: gone from their Vault, still in its chat. */
  removed?: boolean;
  updatedAt: Date;
}

export interface VaultActivityDoc extends TenantOwned {
  userId: string;
  attachmentId: string;
  action: import('@sampledge/contracts').VaultAction;
  detail: string | null;
  createdAt: Date;
}

/** Backup reminders, and the storage warning a person last got. */
export interface VaultPrefsDoc extends TenantOwned {
  userId: string;
  everyDays?: number;
  lastBackupAt?: Date | null;
  remindedAt?: Date | null;
  storageNotice?: { me: number; workspace: number };
  createdAt: Date;
}

/** Text & Status Studio favourite fonts, recent colours and saved colour combinations. */
export interface StudioPrefsDoc extends TenantOwned {
  userId: string;
  prefs: import('@sampledge/contracts').StudioPrefs;
  updatedAt: Date;
}

/**
 * Avatar Studio (docs/avatar-studio.md): one small document per person holding the avatar
 * recipe, saved looks (max 20) and the last 30 versions, so a studio opens with one read.
 */
/** GIFs (docs/gifs.md): one document per person with favourites, recents and searches. */
/**
 * Trending avatar reactions (docs/avatar-studio.md): how many times each avatar sticker was
 * sent in the workspace on a UTC day. A few dozen tiny rows a day; nothing about who sent it.
 */
export interface AvatarStickerStatDoc extends TenantOwned {
  /** YYYY-MM-DD (UTC). */
  day: string;
  sticker: string;
  n: number;
}

export interface GifPrefsDoc extends TenantOwned {
  userId: string;
  favorites: import('@sampledge/contracts').GifItem[];
  recents: import('@sampledge/contracts').GifRecent[];
  searches: string[];
  updatedAt: Date;
}

/** Something a person made in the Creative Studio and kept (docs/creative-studio.md). */
export interface CreativeItemDoc extends TenantOwned {
  userId: string;
  kind: 'sticker' | 'card' | 'html';
  name: string;
  /** The recipe; checked against its schema again whenever it is read. */
  data: unknown;
  /** Not finished yet: shown under Drafts, and gone once it is sent. */
  draft?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** A card shared with a link or by email (docs/creative-studio.md → Sending). */
export interface CreativeLinkDoc extends TenantOwned {
  userId: string;
  code: string;
  creative: CreativeMessage;
  picture: string | null;
  /** Turned off by its sender. */
  closedAt: Date | null;
  expiresAt: Date | null;
  views: number;
  email: {
    name: string;
    to: string;
    subject: string;
    note: string;
    status: 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';
    sendAt: Date;
    attempts: number;
    error: string | null;
  } | null;
  /** One send of the app: trying again never sends twice. */
  batchKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

/** The workspace's own GIFs (docs/gifs.md → Workspace library). The file is an attachment. */
export interface GifLibraryDoc extends TenantOwned {
  attachmentId: string;
  title: string;
  tags: string[];
  category: string | null;
  width: number;
  height: number;
  sizeBytes: number;
  /** Stored format (older entries: GIF). */
  format?: import('@sampledge/contracts').GifFormat;
  addedBy: string;
  createdAt: Date;
}

/** One person's report of a GIF (docs/gifs.md → Safety); one per GIF and reporter. */
export interface GifReportDoc extends TenantOwned {
  gifId: string;
  reporterId: string;
  item: import('@sampledge/contracts').GifItem;
  reason: import('@sampledge/contracts').GifReportReason;
  note: string;
  messageId: string | null;
  status: 'open' | 'blocked' | 'dismissed';
  createdAt: Date;
}

/** A GIF the workspace blocked: hidden from search and chats. */
export interface GifBlockDoc extends TenantOwned {
  /** `giphy:<id>`, `klipy:<slug>`, `library:<id>`… */
  gifId: string;
  item: import('@sampledge/contracts').GifItem;
  blockedBy: string;
  blockedAt: Date;
}

export interface AvatarStudioDoc extends TenantOwned {
  userId: string;
  avatar: import('@sampledge/contracts').AvatarSpec | null;
  usedAsPhoto: boolean;
  looks: {
    id: string;
    name: string;
    spec: import('@sampledge/contracts').AvatarSpec;
    createdAt: Date;
    updatedAt: Date;
  }[];
  /** Newest first. */
  versions: {
    id: string;
    spec: import('@sampledge/contracts').AvatarSpec;
    note: string | null;
    createdAt: Date;
  }[];
  privacy: Partial<import('@sampledge/contracts').AvatarPrivacy>;
  /** Status avatar you picked (In a meeting, On leave…); until null = until you change it. */
  status?: { id: import('@sampledge/contracts').AvatarStatusId; until: Date | null } | null;
  updatedAt: Date;
}
/** A friend streak: both people of a 1:1 chat messaged each other on the same day. */
export interface FriendStreakDoc extends TenantOwned {
  conversationId: string;
  members: string[];
  tz: string;
  current: number;
  longest: number;
  lastDay: string | null;
  today: { day: string; by: string[] } | null;
  /** When to warn that it ends tonight. */
  riskAt: Date | null;
  updatedAt: Date;
}

// ─── Business (docs/business.md) ───────────────────────────────────────────

/** Who has a Business seat and which modules the owner gave them. */
export interface BusinessAccessDoc extends TenantOwned {
  userId: string;
  modules: string[];
  /** A section without one is "work" (docs/business-roles.md). */
  levels?: BusinessLevels;
  roleId?: string | null;
  grantedBy: string;
  grantedAt: Date;
  updatedAt: Date;
}

export interface BusinessRoleDoc extends TenantOwned {
  name: string;
  hint: string;
  levels: BusinessLevels;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
/** What the team did in Business, for its managers. Kept for a year. */
export interface BusinessActivityDoc extends TenantOwned {
  userId: string;
  module: BusinessModuleKey | null;
  /** Key of BUSINESS_ACTIVITY. */
  what: string;
  about: string;
  at: Date;
}
export interface SupportDeskDoc extends TenantOwned {
  slug: string;
  settings: SupportSettings;
  lastNumber: number;
  updatedBy: string;
  updatedAt: Date;
}
export interface SupportTicketDoc extends TenantOwned {
  /** Sent once, however often the button is pressed. */
  key: string;
  number: number;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  categoryId: string | null;
  assigneeId: string | null;
  customer: { name: string; email: string; phone: string };
  /** Signed in when they sent it. */
  personId: string | null;
  contactId: string | null;
  guess: boolean;
  conversationId: string | null;
  source: TicketSource;
  replyDueAt: Date | null;
  dueAt: Date;
  /** By when the first answer was due, and when it went out. */
  firstDueAt: Date;
  firstReplyAt: Date | null;
  lateToldAt: Date | null;
  escalated: { at: Date; by: string; note: string } | null;
  resolution: string;
  solvedAt: Date | null;
  solvedBy: string | null;
  reopened: number;
  closesAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface TicketMessageDoc extends TenantOwned {
  ticketId: string;
  key: string;
  kind: 'customer' | 'team' | 'note' | 'event';
  by: string | null;
  name: string;
  text: string;
  files: string[];
  problem: string | null;
  at: Date;
}
export interface HelpArticleDoc extends TenantOwned {
  article: Omit<HelpArticle, 'id' | 'url' | 'views' | 'helped' | 'notHelped' | 'updatedAt'>;
  views: number;
  helped: number;
  notHelped: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BusinessProfileDoc extends TenantOwned {
  name: string;
  category: string | null;
  description: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  timezone: string | null;
  hours: { day: number; closed: boolean; open: string; close: string }[];
  updatedAt: Date;
  updatedBy: string;
}

/** One shop per workspace (docs/shop.md). */
export interface ShopDoc extends TenantOwned {
  slug: string;
  settings: Omit<ShopSettings, 'slug'>;
  collections: ShopCollection[];
  /** Last order and invoice number given. */
  orderSeq: number;
  invoiceSeq: number;
  updatedBy: string;
  updatedAt: Date;
}
export interface ShopProductDoc
  extends TenantOwned, Omit<Product, 'id' | 'pictures' | 'url' | 'createdAt' | 'updatedAt'> {
  /** Attachments. */
  pictures: string[];
  /** Goes up with every change and every sale, so a form never undoes a sale. */
  rev: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface ShopCouponDoc extends TenantOwned, Omit<Coupon, 'id'> {
  /** Made from a loyalty reward: only on that customer's points card (docs/loyalty.md). */
  memberId?: string;
  createdBy: string;
  createdAt: Date;
}
/** The booking page of a workspace and its opening times (docs/bookings.md). */
export interface BookingDeskDoc extends TenantOwned {
  slug: string;
  settings: Omit<BookingSettings, 'slug'>;
  /** Last booking number given. */
  seq: number;
  updatedBy: string;
  updatedAt: Date;
}
export interface BookableServiceDoc
  extends TenantOwned, Omit<BookingServiceItem, 'id' | 'url' | 'upcoming'> {
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface ServiceBookingDoc extends TenantOwned {
  number: number;
  /** Made by the browser: pressing twice makes one booking. */
  key: string;
  status: BookingStep;
  serviceId: string;
  /** As it was when it was booked. */
  serviceName: string;
  minutes: number;
  people: number;
  startsAt: Date;
  endsAt: Date;
  /** endsAt and the time kept free after it. */
  freeAt: Date;
  staffId: string | null;
  staffChosen: boolean;
  price: number | null;
  currency: string;
  place: ServicePlace;
  placeText: string;
  customer: { name: string; email: string; phone: string; address: string };
  /** The customer's own time zone. */
  timeZone: string | null;
  note: string;
  teamNote: string;
  source: 'page' | 'team';
  personId: string | null;
  contactId: string | null;
  contactGuess: boolean;
  ref?: string;
  history: { at: Date; text: string; by: string | null; public: boolean }[];
  /** The next reminder to the customer. */
  remindAt: Date | null;
  orderId: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}
/** A key of the REST API (docs/business-integrations.md). Only its hash is kept. */
export interface BusinessApiKeyDoc extends TenantOwned {
  name: string;
  prefix: string;
  hash: string;
  scopes: ApiScope[];
  endsAt: Date | null;
  lastUsedAt: Date | null;
  createdBy: string;
  createdAt: Date;
}
/** An address of another system that gets events. */
export interface BusinessHookDoc extends TenantOwned {
  name: string;
  url: string;
  events: HookEvent[];
  on: boolean;
  stopped: boolean;
  lastOkAt: Date | null;
  problem: string | null;
  /** Nothing arrived since. */
  failingSince: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface HookDeliveryDoc extends TenantOwned {
  hookId: string;
  event: HookEvent | 'test';
  data: Record<string, unknown>;
  state: DeliveryState;
  tries: number;
  problem: string | null;
  at: Date;
  /** The next try; null when it is over. */
  nextAt: Date | null;
}
export interface BusinessFormDoc extends TenantOwned {
  /** The address of its page. */
  key: string;
  settings: Omit<EnquiryForm, 'id' | 'url' | 'embed' | 'answers'>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface FormAnswerDoc extends TenantOwned {
  formId: string;
  key: string;
  name: string;
  email: string;
  phone: string;
  answers: { label: string; value: string }[];
  offers: boolean;
  page: string;
  contactId: string | null;
  guess: boolean;
  done: { at: Date; by: string } | null;
  at: Date;
}
/** The page with every link of the business. One per workspace. */
export interface BusinessPageDoc extends TenantOwned, LinksPage {
  updatedBy: string;
  updatedAt: Date;
}
/** One programme per workspace: points, and asking for feedback (docs/loyalty.md). */
export interface LoyaltyProgramDoc extends TenantOwned {
  slug: string;
  settings: LoyaltySettings;
  feedback: FeedbackSettings;
  /** Orders, bookings and conversations changed until here were looked at. */
  seenAt: Date;
  /** When points and questions were switched on: what was over before doesn't count. */
  pointsSince: Date;
  askSince: Date;
  updatedBy: string;
  updatedAt: Date;
}
export interface LoyaltyMemberDoc extends TenantOwned {
  contactId: string;
  /** Their SampConnect account, once they joined or bought signed in. */
  personId?: string;
  code: string;
  /** Worked out from the entries with every change. */
  points: number;
  earned: number;
  levelId: string | null;
  joinedAt: Date;
  lastAt: Date;
}
export interface LoyaltyEntryDoc extends TenantOwned {
  memberId: string;
  /** Once per reason: "welcome", "referral:<contact>", or made by the browser. */
  key: string;
  kind: EntryKind;
  points: number;
  /** The factor of their level when an order or booking first counted; it stays. */
  times?: number;
  text: string;
  /** "order:<id>": what is given for one order is corrected when it is returned. */
  about: string | null;
  by: string | null;
  at: Date;
}
export interface LoyaltyClaimDoc extends TenantOwned {
  memberId: string;
  key: string;
  rewardId: string;
  name: string;
  kind: RewardKind;
  points: number;
  state: ClaimState;
  code: string | null;
  endsAt: Date | null;
  by: string | null;
  at: Date;
  updatedAt: Date;
}
export interface BusinessFeedbackDoc extends TenantOwned {
  about: FeedbackAbout;
  refId: string;
  what: string;
  question: FeedbackQuestion;
  state: 'waiting' | 'sent' | 'skipped' | 'answered';
  /** Why it was not asked. */
  why: string | null;
  sendAt: Date | null;
  sentAt: Date | null;
  contactId: string | null;
  personId: string | null;
  customer: { name: string; email: string };
  staffId: string | null;
  score: number | null;
  comment: string;
  low: boolean;
  answeredAt: Date | null;
  done: { at: Date; by: string; note: string } | null;
  createdAt: Date;
}
/** A saved report, and when it is sent by email (docs/business-reports.md). */
export interface BusinessReportDoc
  extends TenantOwned, Omit<BusinessSavedReport, 'id' | 'createdByName' | 'nextAt' | 'lastSentAt'> {
  nextAt: Date | null;
  lastSentAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface ShopOrderDoc extends TenantOwned, OrderTotals {
  number: number;
  /** Made by the browser: pressing twice makes one order. */
  key: string;
  currency: string;
  status: OrderStatus;
  paid: number;
  refunded: number;
  pay: PayMethod;
  receive: ReceiveWay;
  lines: OrderLine[];
  coupon: string | null;
  customer: { name: string; email: string; phone: string; address: string };
  note: string;
  tracking: string;
  teamNote: string;
  source: 'shop' | 'team';
  /** The SampConnect account that ordered. */
  personId: string | null;
  contactId: string | null;
  contactGuess: boolean;
  /** The code of the member who sent them (docs/loyalty.md). */
  ref?: string;
  payments: { id: string; kind: 'payment' | 'refund'; amount: number; how: string; reference: string; at: Date; by: string | null }[]; // prettier-ignore
  history: { at: Date; text: string; by: string | null; public: boolean }[];
  return: { state: ReturnState; reason: string; at: Date } | null;
  /** The payment page that is open now, asked again until it is paid or over. */
  payLink: { gateway: PayGateway; id: string; url: string; amount: number; expiresAt: Date } | null;
  payCheckAt: Date | null;
  /** To pay online and still unpaid: cancelled then. */
  cancelAt: Date | null;
  completedAt: Date | null;
  invoiceNumber: number | null;
  invoicedAt: Date | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CrmContactDoc extends TenantOwned {
  kind: 'person' | 'company';
  name: string;
  /** Lowercase name for search and sorting. */
  nameLower: string;
  title: string | null;
  companyId: string | null;
  emails: string[];
  phones: string[];
  website: string | null;
  city: string | null;
  country: string | null;
  /** IANA zone for local-time broadcasts (missing on contacts made before Broadcasts). */
  timezone?: string | null;
  source: string;
  sourceDetail: string | null;
  lifecycle: string;
  ownerId: string | null;
  tags: string[];
  customFields: Record<string, string>;
  consent: Record<string, string>;
  consentAt: Date | null;
  notes: string | null;
  /** YYYY-MM-DD (missing on contacts made before). */
  birthday?: string | null;
  anniversary?: string | null;
  inboxClientId: string | null;
  lastActivityAt: Date | null;
  nextFollowUpAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CrmStageDoc extends TenantOwned {
  name: string;
  color: string;
  kind: 'open' | 'won' | 'lost';
  order: number;
  /** Percent; missing on stages made before the forecast. */
  probability?: number;
}

export interface CrmDealDoc extends TenantOwned {
  title: string;
  contactId: string | null;
  companyId: string | null;
  value: number;
  currency: string;
  stageId: string;
  status: 'open' | 'won' | 'lost';
  ownerId: string | null;
  expectedCloseAt: Date | null;
  closedAt: Date | null;
  lostReason: string | null;
  source: string | null;
  order: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CrmActivityDoc extends TenantOwned {
  kind: string;
  text: string;
  contactId: string | null;
  dealId: string | null;
  dueAt: Date | null;
  done: boolean;
  doneAt: Date | null;
  assigneeId: string | null;
  actorId: string | null;
  at: Date;
}

// ─── Business → Broadcasts (docs/broadcasts.md) ─────────────────────────────

export interface MarketingAudienceDoc extends TenantOwned {
  name: string;
  description: string | null;
  kind: 'list' | 'segment' | 'network';
  rules: import('@sampledge/contracts').AudienceRules;
  network?: import('@sampledge/contracts').NetworkAudienceRules | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingAudienceMemberDoc extends TenantOwned {
  audienceId: string;
  contactId: string;
  addedAt: Date;
}

export interface MarketingTemplateDoc extends TenantOwned {
  name: string;
  channel: import('@sampledge/contracts').BroadcastChannel;
  language: string;
  category: 'marketing' | 'utility';
  subject: string;
  body: string;
  footer: string;
  imageUrl: string;
  buttons: {
    kind: import('@sampledge/contracts').TemplateButton['kind'];
    label: string;
    value: string;
  }[];
  whatsapp: {
    status: import('@sampledge/contracts').WaTemplateStatus;
    metaName: string;
    metaId: string | null;
    /** Variable order behind {{1}}, {{2}}… at Meta. */
    order: string[];
    reason: string | null;
    checkedAt: Date | null;
  } | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BroadcastDoc extends TenantOwned {
  name: string;
  audienceIds: string[];
  excludeAudienceIds: string[];
  content: { channel: import('@sampledge/contracts').BroadcastChannel; templateId: string }[];
  schedule: import('@sampledge/contracts').BroadcastSchedule;
  fallback: string;
  utmCampaign: string;
  status: import('@sampledge/contracts').BroadcastStatus;
  run: number;
  nextRunAt: Date | null;
  /** The run's recipients are written (crash-safe: a stale lease is picked up again). */
  materialized: boolean;
  leaseUntil: Date | null;
  /** Templates as they were when the run started, so edits never change a send in flight. */
  snapshot: Partial<Record<import('@sampledge/contracts').BroadcastChannel, MarketingTemplateDoc>>;
  stats: import('@sampledge/contracts').BroadcastStats;
  startedAt: Date | null;
  completedAt: Date | null;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: Date | null;
  rejectedNote: string | null;
  /** Why a run could not start (a channel was disconnected...): paused until fixed. */
  problem?: string | null;
  /** Business → Campaigns: the campaign it belongs to. */
  campaignId?: string | null;
  /** SampConnect channel and pacing (absent on older broadcasts). */
  batch?: import('@sampledge/contracts').BroadcastBatch | null;
  reminders?: import('@sampledge/contracts').BroadcastReminder[];
  askFirst?: boolean;
  trackDone?: boolean;
  /** Reminder templates as they were when the run started, by "n:channel". */
  reminderSnapshot?: Record<string, MarketingTemplateDoc>;
  pausedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingSendDoc extends TenantOwned {
  /** Null for a workflow message (then `workflowId`, `enrollmentId`, `stepId` are set and run is 0). */
  broadcastId: string | null;
  run: number;
  workflowId?: string;
  enrollmentId?: string;
  stepId?: string;
  /** Workflow messages: the template, read when sending. */
  templateId?: string;
  contactId: string;
  contactName: string;
  channel: import('@sampledge/contracts').BroadcastChannel;
  to: string;
  status: import('@sampledge/contracts').SendStatus;
  skipReason: import('@sampledge/contracts').SkipReason | null;
  error: string | null;
  attempts: number;
  dueAt: Date;
  leaseUntil: Date | null;
  providerMessageId: string | null;
  /** Links in the message, in order: tracked links point here by index. */
  links: string[];
  clicks: number;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  clickedAt: Date | null;
  repliedAt: Date | null;
  unsubscribedAt: Date | null;
  /** 0 = the first message, 1-3 = that reminder (absent on rows of workflows). */
  reminder?: number;
  /** Which group of the run it goes out with (1 = first). */
  batch?: number;
  /** SampConnect: ask whether they want offers first; the message follows a yes. */
  ask?: boolean;
  doneAt?: Date | null;
  /** The answer button they pressed. */
  answer?: string | null;
  /** SampConnect: position of the message in its chat, for receipts. */
  seq?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingSuppressionDoc extends TenantOwned {
  channel: 'whatsapp' | 'email' | 'sms';
  /** Lowercase email or E.164 phone. */
  address: string;
  reason: import('@sampledge/contracts').SuppressionReason;
  note: string | null;
  contactId: string | null;
  by: string | null;
  at: Date;
}

export interface MarketingWorkflowDoc extends TenantOwned {
  name: string;
  description: string;
  trigger: import('@sampledge/contracts').WorkflowTrigger;
  filters: import('@sampledge/contracts').Condition[];
  start: string | null;
  steps: import('@sampledge/contracts').WorkflowStep[];
  reentry: import('@sampledge/contracts').Reentry;
  reentryDays: number;
  exitOnReply: boolean;
  fallback: string;
  utmCampaign: string;
  status: import('@sampledge/contracts').WorkflowStatus;
  /** Round-robin position for "Assign an owner" steps, per step id. */
  turns?: Record<string, number>;
  /** date / birthday triggers: the next start; while one runs, `firingFor` is the time it is for. */
  nextFireAt?: Date | null;
  firingFor?: Date | null;
  /** New people and new connections: everybody up to here has been looked at. */
  polledTo?: Date | null;
  /** How often it was turned on with changes (marketing_workflow_versions). */
  version?: number;
  /** Last pass of the hourly "goes quiet" check. */
  scannedAt?: Date | null;
  /** Business → Campaigns: the campaign it belongs to. */
  campaignId?: string | null;
  createdBy: string;
  activatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingEnrollmentDoc extends TenantOwned {
  workflowId: string;
  contactId: string;
  status: import('@sampledge/contracts').EnrollmentStatus;
  /** The next step to run (null = finished). */
  stepId: string | null;
  nextAt: Date | null;
  leaseUntil: Date | null;
  reason: string;
  note: string | null;
  /** "Wait for them": what ends the wait early, and the step that waits. */
  waitFor?: { kind: import('@sampledge/contracts').WaitFor; stepId: string } | null;
  /** What they do counts for the next wait from here (default: when they entered). */
  waitSince?: Date | null;
  /** Webhook step: tries so far. */
  tries?: number;
  startedAt: Date;
  endedAt: Date | null;
  updatedAt: Date;
}

/** What a workflow was each time it was turned on with changes. */
export interface MarketingWorkflowVersionDoc extends TenantOwned {
  workflowId: string;
  version: number;
  input: import('@sampledge/contracts').WorkflowSnapshot;
  by: string;
  at: Date;
}

/** Business → Campaigns (docs/campaigns.md). Broadcasts and workflows point to it by `campaignId`. */
export interface MarketingCampaignDoc extends TenantOwned {
  name: string;
  kind: import('@sampledge/contracts').CampaignKind;
  description: string;
  startDate: string | null;
  endDate: string | null;
  goal: { metric: import('@sampledge/contracts').CampaignGoal; target: number };
  utmCampaign: string;
  budget: { amount: number; currency: string } | null;
  color: import('@sampledge/contracts').CampaignColor;
  ownerId: string | null;
  isTemplate: boolean;
  archived: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

/** A tracked short link (`/v1/m/l/<code>`): counts visits and QR scans per day, nobody's identity. */
export interface MarketingLinkDoc extends TenantOwned {
  name: string;
  url: string;
  utm: import('@sampledge/contracts').Utm;
  campaignId: string | null;
  /** Unique across all workspaces (the public route finds the link by it). */
  code: string;
  visits: number;
  scans: number;
  /** Per day (YYYY-MM-DD, UTC): v = visits, s = scans. */
  days: Record<string, { v?: number; s?: number }>;
  lastAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingWorkflowLogDoc extends TenantOwned {
  workflowId: string;
  enrollmentId: string;
  contactId: string;
  stepId: string | null;
  stepType: import('@sampledge/contracts').StepType | null;
  outcome: import('@sampledge/contracts').LogOutcome;
  detail: string;
  at: Date;
}

/** SampConnect Network: what one person allows one business (docs/broadcasts.md → SampConnect). */
/** A chatbot (docs/chatbot.md): the flow being edited; published flows are in ChatbotVersionDoc. */
export interface ChatbotDoc extends TenantOwned {
  name: string;
  status: BotStatus;
  flow: BotFlow;
  /** The published version people get (0 = never published). */
  version: number;
  publishedAt: Date | null;
  /** Answers people who write to the business on SampConnect (one per workspace). */
  onSampConnect: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
}
export interface ChatbotVersionDoc extends TenantOwned {
  botId: string;
  version: number;
  flow: BotFlow;
  publishedBy: string;
  createdAt: Date;
}
/** One conversation of a person with a chatbot. */
export interface ChatbotSessionDoc extends TenantOwned {
  botId: string;
  version: number;
  connectorId: string;
  threadId: string;
  /** null until they answered the greeting: nothing is in the inbox before that. */
  conversationId: string | null;
  /** The bot is still answering. */
  open: boolean;
  state: BotState;
  /** The greeting, until the conversation exists. */
  greeting: BotReply[];
  outcome: 'open' | 'solved' | 'human' | 'left';
  visited: string[];
  startedAt: Date;
  lastAt: Date;
  /** When to send the one reminder, or to end a chat nobody answers. */
  wakeAt: Date | null;
  reminded: boolean;
}
/** A website of the business with a chat button (docs/website-chat.md). */
export interface WebWidgetDoc extends TenantOwned {
  key: string;
  settings: WebchatSettings;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}
/** One browser that wrote on a website. Never a SampConnect account. */
export interface WebVisitorDoc extends TenantOwned {
  widgetId: string;
  tokenHash: string;
  connectorId: string;
  threadId: string;
  /** They went on with their SampConnect account: the person on the network. */
  userId: string | null;
  name: string | null;
  email: string | null;
  createdAt: Date;
  expiresAt: Date;
}
export interface InboxAgentDoc extends TenantOwned {
  userId: string;
  available: boolean;
  updatedAt: Date;
}

export interface BusinessSubscriberDoc extends TenantOwned {
  /** The workspace. */
  businessId: string;
  userId: string;
  /** Offers and promotions: null = not answered. */
  offers: boolean | null;
  /** Nothing at all from this business. */
  stopped: boolean;
  stoppedAt: Date | null;
  /** When they were last asked about offers. */
  askedAt: Date | null;
  /** They wrote to the business themselves. */
  wroteAt: Date | null;
  updatedAt: Date;
}

export interface MarketingSettingsDoc extends TenantOwned {
  settings: import('@sampledge/contracts').MarketingSettings;
  /** Random key in the WhatsApp webhook address (finds the workspace without exposing its id). */
  webhookKey: string;
  updatedAt: Date;
  updatedBy: string | null;
}

/** One accepted batch of changes to a Loop component: its history (docs/loop-components.md). */
export interface LoopRevisionDoc extends TenantOwned {
  messageId: string;
  conversationId: string;
  componentId: string;
  version: number;
  userId: string;
  at: Date;
  changes: LoopChange[];
}

export interface TenantCollections {
  business_subscribers: BusinessSubscriberDoc;
  chatbots: ChatbotDoc;
  chatbot_versions: ChatbotVersionDoc;
  chatbot_sessions: ChatbotSessionDoc;
  web_widgets: WebWidgetDoc;
  shops: ShopDoc;
  shop_products: ShopProductDoc;
  shop_coupons: ShopCouponDoc;
  shop_orders: ShopOrderDoc;
  booking_desks: BookingDeskDoc;
  bookable_services: BookableServiceDoc;
  service_bookings: ServiceBookingDoc;
  business_reports: BusinessReportDoc;
  business_api_keys: BusinessApiKeyDoc;
  business_hooks: BusinessHookDoc;
  business_hook_deliveries: HookDeliveryDoc;
  business_forms: BusinessFormDoc;
  business_form_answers: FormAnswerDoc;
  business_pages: BusinessPageDoc;
  loyalty_programs: LoyaltyProgramDoc;
  loyalty_members: LoyaltyMemberDoc;
  loyalty_entries: LoyaltyEntryDoc;
  loyalty_claims: LoyaltyClaimDoc;
  business_feedback: BusinessFeedbackDoc;
  web_visitors: WebVisitorDoc;
  inbox_agents: InboxAgentDoc;
  journey_profiles: JourneyProfileDoc;
  journey_habits: JourneyHabitDoc;
  journey_habit_days: JourneyHabitDayDoc;
  journey_goals: JourneyGoalDoc;
  journey_goal_log: JourneyGoalLogDoc;
  journey_events: JourneyEventDoc;
  journey_notes: JourneyNoteDoc;
  journey_focus: JourneyFocusDoc;
  journey_boards: JourneyBoardDoc;
  journey_files: JourneyFileDoc;
  journey_challenges: JourneyChallengeDoc;
  journey_circles: JourneyCircleDoc;
  journey_shares: JourneyShareDoc;
  loop_revisions: LoopRevisionDoc;
  storage_policies: StoragePolicyDoc;
  storage_allocations: StorageAllocationDoc;
  storage_usage: StorageUsageDoc;
  birthday_notices: BirthdayNoticeDoc;
  birthday_wishes: BirthdayWishDoc;
  wish_reports: WishReportDoc;
  achievements: AchievementDoc;
  users: UserDoc;
  scan_cards: ScanCardDoc;
  scan_events: ScanEventDoc;
  scan_saved: ScanSavedDoc;
  message_edits: MessageEditDoc;
  memberships: MembershipDoc;
  workspaces: WorkspaceDoc;
  conversations: ConversationDoc;
  conversation_members: ConversationMemberDoc;
  messages: MessageDoc;
  message_receipts: ReceiptDoc;
  receipt_marks: ReceiptMarkDoc;
  devices: DeviceDoc;
  sync_checkpoints: SyncCheckpointDoc;
  audit_logs: AuditLogDoc;
  attachments: AttachmentDoc;
  notifications: NotificationDoc;
  game_rooms: GameRoomDoc;
  game_solo: GameSoloDoc;
  game_seekers: GameSeekerDoc;
  game_offers: GameOfferDoc;
  game_challenges: GameChallengeDoc;
  game_parties: GamePartyDoc;
  game_meets: GameMeetDoc;
  game_scores: GameScoreDoc;
  game_matches: GameMatchDoc;
  game_teams: GameTeamDoc;
  game_battles: GameBattleDoc;
  game_tournaments: GameTournamentDoc;
  game_seasons: GameSeasonDoc;
  game_cheers: GameCheerDoc;
  game_ratings: GameRatingDoc;
  player_ranks: PlayerRankDoc;
  gaming_identities: GamingIdentityDoc;
  game_config_versions: GameConfigVersionDoc;
  game_achievements: GameAchievementDoc;
  game_shares: GameShareDoc;
  game_prefs: GamePrefsDoc;
  rank_leagues: RankLeagueDoc;
  rank_groups: RankGroupDoc;
  rank_follows: RankFollowDoc;
  rank_cheers: RankCheerDoc;
  brain_snapshots: BrainSnapshotDoc;
  brain_history: BrainHistoryDoc;
  brain_packs: BrainPackDoc;
  game_reports: GameReportDoc;
  social_accounts: SocialAccountDoc;
  social_posts: SocialPostDoc;
  social_deliveries: SocialDeliveryDoc;
  social_stats: SocialStatDoc;
  social_library: SocialLibraryDoc;
  streaks: StreakDoc;
  streak_marks: StreakMarkDoc;
  reward_profiles: RewardProfileDoc;
  reward_ledger: RewardLedgerDoc;
  activity_days: ActivityDayDoc;
  streak_events: StreakEventDoc;
  streak_recoveries: StreakRecoveryDoc;
  streak_challenges: StreakChallengeDoc;
  achievement_posts: AchievementPostDoc;
  achievement_reactions: AchievementReactionDoc;
  achievement_comments: AchievementCommentDoc;
  achievement_reports: AchievementReportDoc;
  achievement_duels: AchievementDuelDoc;
  achievement_tracks: AchievementTrackDoc;
  friend_streaks: FriendStreakDoc;
  business_access: BusinessAccessDoc;
  business_roles: BusinessRoleDoc;
  business_activity: BusinessActivityDoc;
  support_desks: SupportDeskDoc;
  support_tickets: SupportTicketDoc;
  support_ticket_messages: TicketMessageDoc;
  help_articles: HelpArticleDoc;
  business_profiles: BusinessProfileDoc;
  crm_contacts: CrmContactDoc;
  crm_stages: CrmStageDoc;
  crm_deals: CrmDealDoc;
  crm_activities: CrmActivityDoc;
  marketing_audiences: MarketingAudienceDoc;
  marketing_audience_members: MarketingAudienceMemberDoc;
  marketing_templates: MarketingTemplateDoc;
  broadcasts: BroadcastDoc;
  marketing_sends: MarketingSendDoc;
  marketing_suppressions: MarketingSuppressionDoc;
  marketing_settings: MarketingSettingsDoc;
  marketing_workflows: MarketingWorkflowDoc;
  marketing_campaigns: MarketingCampaignDoc;
  marketing_links: MarketingLinkDoc;
  marketing_enrollments: MarketingEnrollmentDoc;
  marketing_workflow_logs: MarketingWorkflowLogDoc;
  marketing_workflow_versions: MarketingWorkflowVersionDoc;
  avatar_studios: AvatarStudioDoc;
  avatar_sticker_stats: AvatarStickerStatDoc;
  creative_items: CreativeItemDoc;
  hub_channels: HubChannelDoc;
  hub_follows: HubFollowDoc;
  hub_posts: HubPostDoc;
  hub_comments: HubCommentDoc;
  hub_reactions: HubReactionDoc;
  hub_saves: HubSaveDoc;
  hub_votes: HubVoteDoc;
  hub_views: HubViewDoc;
  hub_acks: HubViewDoc;
  hub_reports: HubReportDoc;
  hub_limits: HubLimitDoc;
  hub_mod_log: HubModLogDoc;
  hub_follower_sets: HubFollowerSetDoc;
  hub_follow_log: HubFollowLogDoc;
  hub_campaigns: HubCampaignDoc;
  hub_library: HubLibraryDoc;
  hub_badges: HubBadgeDoc;
  hub_people: HubPersonDoc;
  hub_settings: HubSettingsDoc;
  hub_brand: HubBrandDoc;
  creative_links: CreativeLinkDoc;
  gif_prefs: GifPrefsDoc;
  gif_library: GifLibraryDoc;
  gif_reports: GifReportDoc;
  gif_blocks: GifBlockDoc;
  icon_collections: IconCollectionDoc;
  icon_uploads: IconUploadDoc;
  studio_designs: StudioDesignDoc;
  studio_prefs: StudioPrefsDoc;
  kh_items: KhItemDoc;
  kh_versions: KhVersionDoc;
  kh_marks: KhMarkDoc;
  kh_comments: KhCommentDoc;
  kh_templates: KhTemplateDoc;
  kh_template_prefs: KhTemplatePrefsDoc;
  calendy_events: CalendyEventDoc;
  calendy_prefs: CalendyPrefsDoc;
  calendar_files: CalendarFileDoc;
  vault_folders: VaultFolderDoc;
  vault_marks: VaultMarkDoc;
  vault_activity: VaultActivityDoc;
  vault_prefs: VaultPrefsDoc;
  calls: CallDoc;
  call_log_state: CallLogStateDoc;
  meetings: MeetingDoc;
  meeting_series: MeetingSeriesDoc;
  booking_pages: BookingPageDoc;
  booking_profiles: BookingProfileDoc;
  booking_files: BookingFileDoc;
  calendar_feeds: CalendarFeedDoc;
  calendar_blocks: CalendarBlockDoc;
  calendar_keys: CalendarKeyDoc;
  member_groups: MemberGroupDoc;
  integration_access: IntegrationAccessDoc;
  applications: ApplicationDoc;
  app_categories: AppCategoryDoc;
  app_prefs: AppPrefsDoc;
  app_hub_state: AppHubStateDoc;
  app_activity: AppActivityDoc;
  oidc_refresh_tokens: OidcRefreshTokenDoc;
  calendar_webhooks: CalendarWebhookDoc;
  calendar_sync_log: CalendarSyncLogDoc;
  user_settings: UserSettingsDoc;
  tenant_settings: TenantSettingsDoc;
  connectors: ConnectorDoc;
  external_accounts: ExternalAccountDoc;
  client_profiles: ClientProfileDoc;
  external_conversations: ExternalConversationDoc;
  external_messages: ExternalMessageDoc;
  inbox_notes: InboxNoteDoc;
  inbox_activity: InboxActivityDoc;
  inbox_templates: InboxTemplateDoc;
  inbox_settings: InboxSettingsDoc;
  bookmarks: BookmarkDoc;
  support_queries: SupportQueryDoc;
  live_sessions: LiveSessionDoc;
  live_viewers: LiveViewerDoc;
  live_comments: LiveCommentDoc;
  live_pictures: LivePictureDoc;
  live_suspensions: LiveSuspensionDoc;
  live_questions: LiveQuestionDoc;
  live_polls: LivePollDoc;
  live_votes: LiveVoteDoc;
  live_events: LiveEventDoc;
  live_event_people: LiveEventPersonDoc;
  live_rooms: LiveRoomDoc;
  live_room_people: LiveRoomPersonDoc;
  live_room_posts: LiveRoomPostDoc;
  live_replays: LiveReplayDoc;
  live_replay_views: LiveReplayViewDoc;
  live_creators: LiveCreatorDoc;
  search_history: SearchHistoryDoc;
  user_avatars: UserAvatarDoc;
  user_characters: UserCharacterDoc;
  shown_avatars: ShownAvatarDoc;
  shown_avatar_likes: ShownAvatarLikeDoc;
  profile_endorsements: ProfileEndorsementDoc;
  social_spheres: SocialSphereDoc;
  social_highlights: SocialHighlightDoc;
  call_background_prefs: CallBackgroundPrefDoc;
  call_background_images: CallBackgroundImageDoc;
  chat_theme_images: ChatThemeImageDoc;
  notification_tones: NotificationToneDoc;
  scheduled_messages: ScheduledMessageDoc;
  reminders: ReminderDoc;
  ai_embeddings: AiEmbeddingDoc;
  ai_index_state: AiIndexStateDoc;
  ai_summaries: AiSummaryCacheDoc;
  ai_proposals: AiProposalDoc;
  ai_transcripts: AiTranscriptDoc;
  meeting_minutes: MeetingMinutesDoc;
  call_captions: CallCaptionDoc;
  call_records: CallRecordDoc;
  call_record_uploads: CallRecordUploadDoc;
  call_transcripts: CallTranscriptDoc;
  call_notes: CallNoteDoc;
  call_live_lines: CallLiveLineDoc;
  call_events: CallEventDoc;
  message_translations: MessageTranslationDoc;
  ai_suggestion_dismissals: AiSuggestionDismissalDoc;
  billing_subscriptions: BillingSubscriptionDoc;
  billing_invoices: BillingInvoiceDoc;
  network_profiles: NetworkProfileDoc;
  network_requests: NetworkRequestDoc;
  network_request_weeks: NetworkRequestWeekDoc;
  network_alerts: NetworkAlertDoc;
  network_connections: NetworkConnectionDoc;
  network_follows: NetworkFollowDoc;
  network_blocks: NetworkBlockDoc;
  network_follow_requests: NetworkFollowRequestDoc;
  network_reports: NetworkReportDoc;
  network_invites: NetworkInviteDoc;
  network_prospects: NetworkProspectDoc;
  network_suggestion_dismissals: NetworkSuggestionDismissalDoc;
  network_recent_searches: NetworkRecentSearchDoc;
  network_saved_searches: NetworkSavedSearchDoc;
  jobs: JobDoc;
  job_applications: JobApplicationDoc;
  job_comments: JobCommentDoc;
  job_files: JobFileDoc;
  job_companies: JobCompanyDoc;
  job_logos: JobLogoDoc;
  job_drafts: JobDraftDoc;
  job_marks: JobMarkDoc;
  job_wishes: JobWishesDoc;
  job_settings: JobSettingsDoc;
  cp_communities: CpCommunityDoc;
  cp_posts: CpPostDoc;
  cp_media: CpMediaDoc;
  cp_marks: CpMarkDoc;
  cp_comments: CpCommentDoc;
  cp_members: CpMemberDoc;
  cp_settings: CpSettingsDoc;
  rb_settings: RbSettingsDoc;
  rb_categories: RbCategoryDoc;
  rb_brands: RbBrandDoc;
  rb_rewards: RbRewardDoc;
  rb_codes: RbCodeDoc;
  rb_games: RbGameDoc;
  rb_campaigns: RbCampaignDoc;
  rb_plays: RbPlayDoc;
  rb_orders: RbOrderDoc;
  rb_clicks: RbClickDoc;
  rb_members: RbMemberDoc;
  rb_pictures: RbPictureDoc;
  network_statuses: NetworkStatusDoc;
  network_status_views: NetworkStatusViewDoc;
  network_status_comments: NetworkStatusCommentDoc;
  network_status_lists: NetworkStatusListDoc;
  network_actions: NetworkActionDoc;
  communities: CommunityDoc;
  community_members: CommunityMemberDoc;
  community_links: CommunityLinkDoc;
  insight_events: InsightEventDoc;
  insight_subjects: InsightSubjectDoc;
  insight_days: InsightDayDoc;
  insight_goals: InsightGoalDoc;
  insight_reports: InsightReportDoc;
  posts: PostDoc;
  post_reactions: PostReactionDoc;
  post_comments: PostCommentDoc;
  post_comment_likes: PostCommentLikeDoc;
  post_reposts: PostRepostDoc;
  post_saves: PostSaveDoc;
  post_poll_votes: PostPollVoteDoc;
  post_hashtag_sets: PostHashtagSetDoc;
  message_hides: MessageHideDoc;
  message_trash: MessageTrashDoc;
  deleted_conversations: DeletedConversationDoc;
  removed_groups: RemovedGroupDoc;
  entitlement_overrides: EntitlementOverrideDoc;
  usage_counters: UsageCounterDoc;
  personal_plans: PersonalPlanDoc;
}

// ─── SampConnect Network (only ever stored in the network tenant) ──────────────

export interface NetworkProfileDoc extends TenantOwned {
  /** Same as the network user's id. */
  userId: string;
  /** Status duration reminders (StatusAlerts); defaults when missing. */
  statusAlerts?: import('@sampledge/contracts').StatusAlerts;
  handle: string;
  displayName: string;
  headline: string;
  bio: string;
  kind: 'work' | 'personal';
  /** Work accounts: the organization account this identity belongs to. */
  homeTenantId: string | null;
  homeUserId: string | null;
  organizationName: string | null;
  /** Lowercased; used only for exact-match lookups when the person allows it. */
  email: string | null;
  emailDomain: string | null;
  phone: string | null;
  privacy: import('@sampledge/contracts').NetworkPrivacy;
  /** How they look through people (view, interests first). */
  look?: import('@sampledge/contracts').NetworkLook;
  avatarColor: string;
  /** `/v1/avatars/...`: the network account's photo, else its organization photo. */
  avatarUrl?: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Set by a platform operator: the person can't use SampConnect Network until restored. */
  suspendedAt?: Date | null;
  suspendedReason?: string;
  /**
   * Hidden because the account itself is archived, switched off or erased, not by a moderator
   * (docs/account-management.md → Personal accounts). Lifted when the account comes back.
   */
  accountOff?: boolean;
  /** People search index (docs/discovery.md), rebuilt whenever the profile changes. */
  discovery?: import('../network/discovery-index.js').DiscoveryDoc;
  /** Made by the organization's "List members in SampConnect Network" switch. */
  autoListed?: boolean;
  /** A personal account its owner linked to their work account (docs/network.md). */
  claimedAt?: Date;
  /**
   * Made so colleagues can find this member in People search before they ever opened the Social
   * side (docs/discovery.md → Colleagues). Hidden from everyone outside their organization until
   * they open it themselves, which gives it the usual privacy.
   */
  colleaguesOnly?: boolean;
  /**
   * A member of one of MADP's panels (docs/panel-network.md). MADP decides the state; anything but
   * `listed` is also `accountOff`, so every place that hides closed accounts hides them too.
   */
  panel?: {
    state: import('@sampledge/contracts').PanelState;
    audience: 'adult' | 'teen';
    /** MADP switched SampConnect on for this teen. */
    teenAccess?: boolean;
    groups: string[];
    /** The version of the SampConnect Terms they agreed to. */
    terms?: string | null;
    /** When they were first listed ("Recently joined"). */
    listedAt?: Date | null;
  };
  /** The directory of everyone in the Network (people-directory.service.ts). */
  directory?: { sort: string; words: string[]; since: Date };
  /** The Console paused this person's connection requests until then. */
  requestsPausedUntil?: Date | null;
  /** The job title that was copied into the headline when the profile was made, until 173. */
  copiedHeadline?: string;
}

export interface NetworkRequestDoc extends TenantOwned {
  fromUserId: string;
  toUserId: string;
  /** Sorted "a:b". One pending request per pair (partial unique index). */
  pairKey: string;
  circle: 'business' | 'friends';
  message: string;
  /** Own words to a member of a panel: they reach the chat after the yes (docs/ready-messages.md). */
  held?: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: Date;
  respondedAt: Date | null;
}

/** How many requests somebody sent in one week (docs/network.md → Weekly limit). */
export interface NetworkRequestWeekDoc extends TenantOwned {
  userId: string;
  /** First day of the week, "2026-12-28", in the Console's time zone. */
  week: string;
  sent: number;
  /** Tries after the limit was reached. */
  refused?: number;
  at: Date;
}

/** Something unusual about somebody's requests, for the Console. Never the text. */
export interface NetworkAlertDoc extends TenantOwned {
  userId: string;
  kind: import('@sampledge/contracts').NetworkAlertKind;
  /** One row per person, kind and day. */
  day: string;
  count: number;
  firstAt: Date;
  lastAt: Date;
}

/** One row per direction, so each side keeps its own circle. */
export interface NetworkConnectionDoc extends TenantOwned {
  userId: string;
  otherUserId: string;
  circle: 'business' | 'friends';
  connectedAt: Date;
}

export interface NetworkFollowDoc extends TenantOwned {
  followerId: string;
  targetType: 'user' | 'community';
  targetId: string;
  createdAt: Date;
}

/** A request to follow a private account, until the owner approves (becomes a follow) or declines. */
export interface NetworkFollowRequestDoc extends TenantOwned {
  followerId: string;
  targetId: string;
  createdAt: Date;
}

export interface NetworkBlockDoc extends TenantOwned {
  userId: string;
  blockedUserId: string;
  createdAt: Date;
}

export interface NetworkReportDoc extends TenantOwned {
  reporterId: string;
  targetType: import('@sampledge/contracts').ReportTarget;
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'actioned' | 'dismissed';
  createdAt: Date;
  /** Whose content it is (reported person, author, or community owner). */
  subjectUserId?: string | null;
  /** The community it belongs to, so that community's moderators see it. */
  communityId?: string | null;
  /** What it said when reported (moderators still see it after removal). */
  snapshot?: string;
  resolution?: {
    action: import('@sampledge/contracts').ModerationActionKind;
    note: string;
    byName: string;
    at: Date;
  } | null;
}

export interface NetworkInviteDoc extends TenantOwned {
  inviterId: string;
  tokenHash: string;
  channel: 'email' | 'link' | 'sms';
  email: string | null;
  phone: string | null;
  name: string | null;
  circle: 'business' | 'friends';
  delivery: 'sent' | 'not_configured' | 'failed' | null;
  status: 'pending' | 'accepted';
  acceptedBy: string[];
  createdAt: Date;
  expiresAt: Date;
  /** Your personal invite link (one per person, never expires); `token` is kept to show it again. */
  personal?: boolean;
  token?: string;
  /** Made for someone on your To invite list. */
  prospectId?: string | null;
  /** Who joined or connected through it. */
  joins?: { userId: string; at: Date; newAccount: boolean }[];
}

/** Someone on your private To invite list (docs/discovery.md). Only you see it. */
export interface NetworkProspectDoc extends TenantOwned {
  ownerId: string;
  clientActionId: string;
  name: string;
  linkedinUrl: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  title: string | null;
  note: string | null;
  status: 'to_invite' | 'invited';
  remindAt: Date | null;
  remindedAt: Date | null;
  invitedAt: Date | null;
  /** Their SampConnect account once they joined. */
  joinedUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** One "Recent" line under the People search bar (docs/discovery.md → Search bar). */
export interface NetworkRecentSearchDoc extends TenantOwned {
  userId: string;
  /** `q:<words>` or `p:<userId>` (recentSearchKey), unique per person. */
  key: string;
  query: string | null;
  personId: string | null;
  clientActionId: string | null;
  at: Date;
}

/** Jobs (docs/jobs.md): what was written in the form, and where the job stands. */
export interface JobDoc extends TenantOwned, JobValues {
  creatorId: string;
  /** The company by name, also when it was only typed (jobs from before there were companies). */
  companyName: string;
  /** Of the company, for the filter. */
  companyIndustry: string;
  /** Lower case, for the filters. */
  stateKey: string;
  cityKey: string;
  skillKeys: string[];
  functionKey: string;
  /** Pay of a year; null: unpaid or not told to others. */
  payMin: number | null;
  payMax: number | null;
  closesAt: Date;
  commentCount: number;
  views: number;
  /** What the search looks through. */
  words: string[];
  createdAt: Date;
  updatedAt: Date;
  pausedAt: Date | null;
  closedAt: Date | null;
  archivedAt: Date | null;
  /** Waits for our team. */
  heldAt: Date | null;
  marks: JobMark[];
  featuredAt: Date | null;
  /** Taken down by a moderator or in MADP. */
  removedAt: Date | null;
  removedReason: string | null;
  alertedAt: Date | null;
}
export interface JobApplicationDoc extends TenantOwned {
  jobId: string;
  applicantId: string;
  jobCreatorId: string;
  ref: string;
  /** The answers, encrypted (cipher.ts); null once the application was taken back. */
  sealed: string | null;
  /** Words of an application from before there was a form. */
  note: string;
  /** Applications from before 2027-01-03 could have one. Never shown, never added any more. */
  cv?: unknown;
  status: ApplicationStatus;
  steps: { status: ApplicationStatus; at: Date }[];
  messages: { from: 'poster' | 'applicant'; text: string; at: Date }[];
  interviews: (Omit<JobInterview, 'at'> & { at: Date })[];
  /** Only for who posted the job. */
  notes: { noteId: string; text: string; at: Date }[];
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}
export interface JobCommentDoc extends TenantOwned {
  jobId: string;
  jobCreatorId: string;
  authorId: string;
  text: string;
  interested: boolean;
  replyTo: string | null;
  likes: string[];
  pinnedAt: Date | null;
  hiddenAt: Date | null;
  createdAt: Date;
}
/** Documents and CVs from before 2027-01-03. Nothing reads or adds them; the owner decides about them. */
export interface JobFileDoc extends TenantOwned {
  ownerId: string;
  jobId: string | null;
}
export interface JobCompanyDoc extends TenantOwned {
  ownerId: string;
  name: string;
  website: string;
  industry: string;
  size: JobCompanySize | null;
  location: string;
  about: string;
  linkedin: string;
  email: string;
  /** `key` of a logo; null: the first letters. */
  logoId: string | null;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface JobLogoDoc extends TenantOwned {
  ownerId: string;
  /** Cannot be guessed: a logo is shown by its address alone, like a profile photo. */
  key: string;
  from: 'site' | 'upload';
  mimeType: string;
  bytes: Buffer;
  createdAt: Date;
}
export interface JobDraftDoc extends TenantOwned {
  ownerId: string;
  step: number;
  /** The form as JSON, as unfinished as it is. */
  data: string;
  updatedAt: Date;
}
/** What one person did with one job. */
export interface JobMarkDoc extends TenantOwned {
  userId: string;
  jobId: string;
  savedAt: Date | null;
  seenAt: Date | null;
}
export interface JobWishesDoc extends TenantOwned {
  userId: string;
  wishes: JobWishes;
}
export interface JobSettingsDoc extends TenantOwned {
  settings: Partial<JobSettings>;
}

/** Rewards & Benefits (docs/rewards-benefits.md): written in MADP only. */
export interface RbSettingsDoc extends TenantOwned {
  settings?: Partial<BenefitSettings>;
  /** The first time it was switched on. */
  startedAt?: Date | null;
  /** Part of the address partners report results to. */
  partnerKey?: string;
  /** The categories to begin with were made. */
  begun?: boolean;
}
export interface RbCategoryDoc extends TenantOwned, BenefitCategoryValues {
  order: number;
  createdAt: Date;
}
export interface RbBrandDoc extends TenantOwned, BenefitBrandValues {
  nameKey: string;
  createdAt: Date;
}
export interface RbRewardDoc
  extends TenantOwned, Omit<BenefitRewardValues, 'code' | 'from' | 'to' | 'useFrom' | 'useTo'> {
  /** The coupon code for everybody, sealed. */
  codeEnc: string | null;
  codeEnd: string | null;
  from: Date | null;
  to: Date | null;
  useFrom: Date | null;
  useTo: Date | null;
  /** The first time it was switched on. */
  publishedAt: Date | null;
  /** How many went out (rewards without codes of their own). Never over `stock`. */
  given: number;
  /** Orders that hold one and aren't finished: taking and giving back count once. */
  holds: string[];
  order: number;
  archivedAt: Date | null;
  /** Telling members about it, when MADP asked for it. */
  tell?: { state: 'waiting' | 'done'; after: string; busyUntil: Date | null; told: number } | null;
  createdAt: Date;
}
export interface RbCodeDoc extends TenantOwned {
  rewardId: string;
  codeEnc: string;
  pinEnc: string | null;
  /** Keyed hash: the same code is never put up twice. */
  hash: string;
  end: string;
  /** Last day; '9999-12-31' without one, so the ones that end first go first. */
  lastDay: string;
  state: 'free' | 'given' | 'removed';
  orderId?: string;
  batch: string;
  createdAt: Date;
}
export interface RbCampaignDoc extends TenantOwned, Omit<BenefitCampaignValues, 'from' | 'to'> {
  from: Date | null;
  to: Date | null;
  createdAt: Date;
}
export interface RbGameDoc extends TenantOwned, Omit<BenefitGameValues, 'from' | 'to' | 'parts'> {
  parts: (BenefitPart & { won: number })[];
  from: Date | null;
  to: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
}
export interface RbPlayDoc extends TenantOwned {
  gameId: string;
  kind: BenefitGameKind;
  userId: string;
  clientId: string;
  state: 'drawing' | 'sealed' | 'open' | 'failed';
  /** `bonus`: one of the turns everybody gets once. */
  turn: BenefitTurn | 'bonus';
  points: number;
  /** The person's own day it was taken on (activity turns). */
  day?: string;
  /** Points won, and whether they are in the wallet. */
  prize?: number;
  paid?: boolean;
  partId: string | null;
  label: string | null;
  rewardId: string | null;
  orderId: string | null;
  won: boolean;
  /** What could come up at that moment, and the number that was drawn: for a later check. */
  draw: { parts: { id: string; weight: number }[]; roll: number; of: number } | null;
  /** Points to give back after a failed turn. */
  back?: 'due' | 'done';
  member: boolean;
  country: string | null;
  ipHash: string | null;
  ipCountry: string | null;
  at: Date;
}
export interface RbOrderDoc extends TenantOwned {
  ref: string;
  userId: string;
  clientId: string;
  rewardId: string;
  categoryId: string;
  brandId: string | null;
  gameId: string | null;
  source: BenefitSource;
  points: number;
  state: BenefitOrderState;
  checks: BenefitCheck[];
  title: string;
  delivery: BenefitDelivery;
  worth: BenefitReward['worth'];
  /** How it looked and what it took off that day. */
  look?: BenefitOfferInfo;
  useFrom?: Date | null;
  events?: Partial<Record<'viewedAt' | 'copiedAt' | 'usedAt' | 'confirmedAt', Date>>;
  help?: { text: string; at: Date; answer: string | null; answeredAt: Date | null; by?: string };
  /** The words of that day: a later edit of the reward doesn't change what was given. */
  how: string;
  terms: string;
  /** Handed over by the team, sealed. */
  codeEnc: string | null;
  until: Date | null;
  note: string | null;
  /** Points and stock to give back after it failed. */
  back?: 'due' | 'done';
  reminded?: boolean;
  /** Under a scratch card that wasn't scratched yet. */
  hidden?: boolean;
  member: boolean;
  country: string | null;
  ipHash: string | null;
  at: Date;
  doneAt: Date | null;
}
export interface RbClickDoc extends TenantOwned {
  rewardId: string;
  orderId: string;
  userId: string;
  convertedAt: Date | null;
  at: Date;
}
export interface RbMemberDoc extends TenantOwned {
  userId: string;
  /** The terms they agreed to, and that they are an adult. */
  terms?: string | null;
  agreedAt?: Date | null;
  notClosedPlace?: boolean;
  /** One thing at a time per person. */
  busyUntil?: Date | null;
}
export interface RbPictureDoc extends TenantOwned {
  mimeType: string;
  bytes: import('mongodb').Binary;
  createdAt: Date;
}

/** Community Posts (docs/community-posts.md): written in MADP only. */
export interface CpCommunityDoc extends TenantOwned {
  name: string;
  /** Lower case: a name is there once. */
  nameKey: string;
  description: string;
  icon: CpIcon;
  color: CpColor;
  careful: boolean;
  groups: string[];
  on: boolean;
  order: number;
  createdAt: Date;
}
export interface CpPostMediaDoc {
  mediaId: string;
  posterId: string | null;
  alt: string;
}
export interface CpPostDoc extends TenantOwned {
  format: CpFormat;
  state: CpState;
  everyone: boolean;
  communityIds: string[];
  title: string;
  text: string;
  media: CpPostMediaDoc[];
  links: CpLink[];
  pinned: boolean;
  commentsOn: boolean;
  alert: boolean;
  /** What the search looks through. */
  words: string[];
  publishAt: Date | null;
  publishedAt: Date | null;
  editedAt: Date | null;
  createdAt: Date;
  createdBy: string;
  /** Telling members: goes through them in order of their ids, one lot after the other. */
  tell: { state: 'waiting' | 'done'; after: string; busyUntil: Date | null; told: number } | null;
  reactions: Partial<Record<CpReaction, number>>;
  views: number;
  saves: number;
  shares: number;
  commentCount: number;
  /** The same request again makes no second post. */
  clientActionId?: string;
}
export interface CpMediaDoc extends TenantOwned {
  postId: string | null;
  kind: 'image' | 'video' | 'poster';
  mimeType: string;
  size: number;
  width: number;
  height: number;
  seconds: number | null;
  /** How many pieces it comes in, and which are here. Both are done with once `storageKey` is set. */
  pieces: number;
  got: number[];
  storageKey: string | null;
  createdAt: Date;
}
export interface CpMarkDoc extends TenantOwned {
  postId: string;
  userId: string;
  seenAt: Date;
  reaction: CpReaction | null;
  savedAt: Date | null;
  pinnedAt: Date | null;
}
export interface CpCommentDoc extends TenantOwned {
  postId: string;
  authorId: string;
  text: string;
  createdAt: Date;
}
export interface CpMemberDoc extends TenantOwned {
  userId: string;
  /** Communities they follow, and ones they switched off. */
  yes?: string[];
  no?: string[];
  /** Agreed that their name shows where the subject is health or care. */
  nameOkAt?: Date | null;
}
export interface CpSettingsDoc extends TenantOwned {
  settings: Partial<CpSettings>;
  /** The first five communities were made. */
  startedAt?: Date;
}

/** A saved search (saved-searches.service.ts). */
export interface NetworkSavedSearchDoc extends TenantOwned {
  userId: string;
  kind: 'people' | 'jobs';
  name: string;
  query: string;
  at: Date;
}

/** "Not interested" on a People you may know card. */
export interface NetworkSuggestionDismissalDoc extends TenantOwned {
  userId: string;
  dismissedUserId: string;
  createdAt: Date;
}

export interface NetworkStatusDoc extends TenantOwned {
  authorId: string;
  clientStatusId: string;
  kind: import('@sampledge/contracts').StatusKind;
  text: string;
  background: string;
  /** Typeface of a text status ('sans' on statuses posted before fonts existed). */
  font?: string;
  /** Text & Status Studio design (StudioDesign) of a text status. */
  design?: unknown;
  attachmentId: string | null;
  /** Voice or video length reported by the device. */
  durationMs?: number | null;
  audience: import('@sampledge/contracts').StatusAudience;
  /**
   * Who may see it: the chosen people (selected), or every member of the chosen groups when
   * it was posted (lists). Empty for the other audiences.
   */
  userIds: string[];
  /** The custom groups it went to (lists), for the author's "Shared with" line. */
  listIds?: string[];
  /** Left out (except). */
  exceptUserIds?: string[];
  allowReplies: boolean;
  allowComments?: boolean;
  allowSharing?: boolean;
  createdAt: Date;
  /** The author changed the words, background or replies after posting. */
  editedAt?: Date | null;
  /**
   * When it disappears. Every read filters on it; the TTL index removes the row an hour later
   * (STATUS_PURGE_GRACE_SECONDS), after the sweep has marked it expired and told every device.
   */
  expiresAt: Date;
  /** Set by the expiry sweep once it has ended (the row stays only for the grace hour). */
  expiredAt?: Date | null;
  /** Due for the expiry sweep (= expiresAt while live; removed once handled). Partial index. */
  sweepAt?: Date | null;
  /** Due for the "expiring soon" reminder; removed once handled. Partial index. */
  soonAt?: Date | null;
  /**
   * Only the author sees it: `check` while its photo or video is checked or waits for a person,
   * `reports` once people reported it (docs/network.md → Checking a status).
   */
  held?: 'check' | 'reports' | null;
  /** People who reported it: gone for them at once. */
  hiddenFrom?: string[];
  /** The end time was changed after posting: when, and by whom (the author or a moderator). */
  expiryUpdatedAt?: Date | null;
  expiryUpdatedBy?: string | null;
  /**
   * When the author first opened their own status. Until then their ring shows green like an
   * unseen one (issue #141). Kept apart from network_status_views so it never counts as a view.
   */
  authorViewedAt?: Date | null;
}

/** One per viewer per status: the view, and that viewer's like and emoji reaction. */
export interface NetworkStatusViewDoc extends TenantOwned {
  statusId: string;
  authorId: string;
  viewerId: string;
  viewedAt: Date;
  liked?: boolean;
  reaction?: string | null;
  reactedAt?: Date | null;
}

export interface NetworkStatusCommentDoc extends TenantOwned {
  statusId: string;
  /** The status author (for "comments on my statuses"). */
  authorId: string;
  userId: string;
  clientCommentId: string;
  text: string;
  avatarSticker?: AvatarStickerMessage | null;
  createdAt: Date;
  /** Same as the status: a TTL index removes it then. */
  expiresAt: Date;
}

/** A custom audience group, e.g. "Close friends". */
export interface NetworkStatusListDoc extends TenantOwned {
  ownerId: string;
  clientListId: string;
  name: string;
  emoji: string;
  userIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** Idempotency record for network mutations (offline replays). Expires after 7 days. */
export interface NetworkActionDoc extends TenantOwned {
  userId: string;
  clientActionId: string;
  result: unknown;
  createdAt: Date;
}

export interface CommunityDoc extends TenantOwned {
  slug: string;
  name: string;
  description: string;
  rules: string;
  visibility: 'public' | 'private';
  joinPolicy: 'open' | 'approval';
  ownerId: string;
  announcementsConversationId: string;
  /** The group every new member joins (General). */
  defaultGroupId: string | null;
  avatarColor: string;
  createdAt: Date;
  updatedAt: Date;
  /** Set by a platform operator: hidden and closed until restored. */
  suspendedAt?: Date | null;
  suspendedReason?: string;
  /** Groups the suspension archived (reopened on restore). */
  suspendedConversationIds?: string[];
}

export interface CommunityMemberDoc extends TenantOwned {
  communityId: string;
  userId: string;
  role: 'owner' | 'admin' | 'moderator' | 'member';
  status: 'active' | 'pending' | 'invited' | 'banned';
  invitedBy: string | null;
  joinedAt: Date;
}

export interface CommunityLinkDoc extends TenantOwned {
  communityId: string;
  tokenHash: string;
  /** Kept so admins can copy the link again; the token only grants a join. */
  token: string;
  createdBy: string;
  expiresAt: Date | null;
  maxUses: number | null;
  uses: number;
  revokedAt: Date | null;
  createdAt: Date;
}

/** One per tenant. Prices are never stored here: they come from the plan catalog. */
export interface BillingSubscriptionDoc extends TenantOwned {
  planId: string | null;
  status: 'none' | 'trialing' | 'active' | 'past_due' | 'canceled';
  interval: 'month' | 'year';
  seats: number;
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  provider: 'manual' | 'stripe' | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeItemId: string | null;
  /** A free trial is offered once per organization. */
  trialUsed: boolean;
  updatedAt: Date;
  /** Add-ons on top of the plan (docs/entitlements.md). */
  addOns?: { addOnId: string; quantity: number }[];
  /** Suspended by the console: paid features are locked until it is resumed. */
  suspended?: { at: Date; reason: string; byName: string } | null;
}

export interface BillingInvoiceDoc extends TenantOwned {
  provider: 'stripe' | 'manual';
  providerInvoiceId: string;
  number: string | null;
  status: 'draft' | 'open' | 'paid' | 'void' | 'uncollectible';
  currency: string;
  total: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  createdAt: Date;
  url: string | null;
  pdfUrl: string | null;
}

/** Global plan catalog (no tenantId): edited by platform operators. */
export interface BillingPlanDoc {
  _id: string;
  name: string;
  description: string;
  currency: string;
  monthlyPerSeat: number;
  yearlyPerSeat: number | null;
  /** See PlanInputSchema. Absent: sold by the month, and the prices are shown. */
  monthlyOff?: boolean;
  priceText?: string;
  limits: { seats: number | null; storageGb: number | null; recordingHours: number | null };
  features: string[];
  trialDays: number;
  public: boolean;
  active: boolean;
  sortOrder: number;
  updatedAt: Date;
  updatedBy: string | null;
  /** Entitlements (docs/entitlements.md). Absent: a workspace plan with no feature rules. */
  audience?: 'workspace' | 'personal';
  isDefault?: boolean;
  highlight?: string | null;
  color?: string | null;
  rules?: Record<string, unknown>;
}

// ─── Scan Profile (docs/scan-profile.md) ──────────────────────────────────────

/** One per person: the stable code behind /p/<code>, what the card shows and its QR design. */
export interface ScanCardDoc extends TenantOwned {
  userId: string;
  /** Globally unique (the public link carries only the code). */
  code: string;
  active: boolean;
  access: import('@sampledge/contracts').CardAccess;
  show: import('@sampledge/contracts').CardShow;
  insights: boolean;
  insightDetails: boolean;
  message: string;
  design: import('@sampledge/contracts').QrDesign;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

/** A visit, share or saved contact for the card owner's insights. No IP addresses or names. */
export interface ScanEventDoc extends TenantOwned {
  ownerId: string;
  code: string;
  kind: 'visit' | 'share' | 'contact';
  source: 'qr' | 'link' | 'app' | null;
  channel: import('@sampledge/contracts').ShareChannel | null;
  /** sha256 of an anonymous visitor id; counts unique visitors. */
  visitor: string | null;
  device: 'mobile' | 'tablet' | 'desktop' | null;
  os: string | null;
  region: string | null;
  at: Date;
}

/** A card someone scanned or opened in the app (stored with the viewer). */
export interface ScanSavedDoc extends TenantOwned {
  userId: string;
  code: string;
  displayName: string;
  headline: string | null;
  organizationName: string | null;
  avatarUrl: string | null;
  saved: boolean;
  scannedAt: Date;
  count: number;
}

// ─── Analytics & Insights (network tenant; docs/insights.md) ─────────────────

/** One recorded activity on someone's profile or content. Never deleted: history for insights. */
export interface InsightEventDoc extends TenantOwned {
  /** Whose profile or content it is. */
  ownerId: string;
  kind: import('@sampledge/contracts').InsightEventKind;
  subjectType: import('@sampledge/contracts').InsightSubjectType;
  subjectId: string;
  /** Who did it; null for anonymous visitors of public pages. Never shown to the owner. */
  actorId: string | null;
  /** 1 normally, -1 to undo (an unlike), seconds for video watch time. */
  value: number;
  meta: { reaction?: string; link?: string; network?: string; format?: string } | null;
  at: Date;
  /** Dedupe key: unique per tenant, so a repeated event is stored once. */
  key: string;
  source: 'live' | 'client' | 'backfill';
}

/** A post or status as insights remember it, so its numbers outlive expiry or deletion. */
export interface InsightSubjectDoc extends TenantOwned {
  subjectType: 'post' | 'status';
  subjectId: string;
  ownerId: string;
  format: string;
  /** First 140 characters; blanked when the owner deletes it. */
  text: string;
  createdAt: Date;
  deletedAt: Date | null;
}

/**
 * One person's messaging on one local day, counted once and kept (docs/insights.md → Daily
 * summaries). Lives in the account it counts, so it goes with the workspace. Numbers only: no
 * words, links or names. `day: 'span'` marks which days are done.
 */
export interface InsightDayDoc extends TenantOwned {
  userId: string;
  tz: string;
  day: string;
  /** Only on the 'span' row: the first and last finished day. */
  from?: string;
  to?: string;
  n?: import('../insights/hub-types.js').ChatDay;
  at: Date;
}

/** A personal goal (docs/insights.md → Goals). Lives with the insights identity. */
export interface InsightGoalDoc extends TenantOwned {
  userId: string;
  metric: import('@sampledge/contracts').HubMetricId;
  /** Work or personal activity; goals from before the split have none (goalSide). */
  side?: import('@sampledge/contracts').HubSide;
  title: string;
  target: number;
  startDay: string;
  endDay: string;
  pausedAt: Date | null;
  achievedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A saved report set-up. */
export interface InsightReportDoc extends TenantOwned {
  userId: string;
  name: string;
  config: import('@sampledge/contracts').ReportConfig;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Posts (docs/posts.md) — all in the network tenant ──────────────────────

export interface PostDoc extends TenantOwned {
  authorId: string;
  clientPostId: string;
  format: import('@sampledge/contracts').PostFormat;
  status: import('@sampledge/contracts').PostStatus;
  title: string;
  text: string;
  media: {
    attachmentId: string;
    alt: string;
    caption: string;
    look?: import('@sampledge/contracts').MediaLook | null;
    trim?: import('@sampledge/contracts').MediaTrim | null;
  }[];
  coverId: string | null;
  link: string | null;
  cta: { label: string; url: string } | null;
  location: string;
  /** From the caption plus the ones added separately, lower-cased. */
  hashtags: string[];
  /** Hashtags the author added outside the caption (kept for editing). */
  extraHashtags: string[];
  /** Network user ids @mentioned (resolved from Connect IDs at write time). */
  mentionIds: string[];
  poll: {
    options: string[];
    votes: number[];
    voters: number;
    multiple: boolean;
    closesAt: Date | null;
    durationHours: number;
  } | null;
  event: { startsAt: Date; endsAt: Date | null; where: string; url: string | null } | null;
  celebration: import('@sampledge/contracts').CelebrationKind | null;
  audience: import('@sampledge/contracts').PostAudience;
  userIds: string[];
  controls: import('@sampledge/contracts').PostControls;
  quoteOf: string | null;
  pinnedAt: Date | null;
  archivedAt: Date | null;
  pinnedCommentId: string | null;
  /** When it goes or went live (scheduled and published posts). */
  publishAt: Date | null;
  publishTimeZone: string | null;
  failure: string | null;
  /**
   * Feed order: a time-ordered id given when the post goes live, so a scheduled post shows
   * at its publication time, not when it was written. Null until published.
   */
  feedKey: string | null;
  counts: { reactions: number; comments: number; reposts: number; quotes: number; saves: number };
  /** Count per reaction kind. */
  reactionCounts: Record<string, number>;
  createdAt: Date;
  updatedAt: Date;
  editedAt: Date | null;
  /** Also share to the author's story when it goes live. */
  story?: boolean;
  /** The story it made. */
  storyStatusId?: string | null;
}

export interface PostPollVoteDoc extends TenantOwned {
  postId: string;
  userId: string;
  options: number[];
  createdAt: Date;
}

export interface PostHashtagSetDoc extends TenantOwned {
  userId: string;
  name: string;
  category: string;
  tags: string[];
  updatedAt: Date;
}

export interface PostReactionDoc extends TenantOwned {
  postId: string;
  userId: string;
  authorId: string;
  reaction: import('@sampledge/contracts').PostReaction;
  createdAt: Date;
}

export interface PostCommentDoc extends TenantOwned {
  postId: string;
  postAuthorId: string;
  clientCommentId: string;
  parentId: string | null;
  authorId: string;
  text: string;
  avatarSticker?: AvatarStickerMessage | null;
  mentionIds: string[];
  likeCount: number;
  replyCount: number;
  createdAt: Date;
  editedAt: Date | null;
}

export interface PostCommentLikeDoc extends TenantOwned {
  commentId: string;
  postId: string;
  userId: string;
  createdAt: Date;
}

export interface PostRepostDoc extends TenantOwned {
  postId: string;
  postAuthorId: string;
  userId: string;
  createdAt: Date;
}

export interface PostSaveDoc extends TenantOwned {
  postId: string;
  userId: string;
  createdAt: Date;
}

// ─── Feature catalogue and entitlements (docs/entitlements.md) ─────────────────

/** Global: a Console Admin's change to a built-in feature, or a custom feature (`custom`). */
/** Global: the console's settings for one menu section (docs/feature-allocation.md). */
export interface SectionLayoutDoc {
  /** The section id, or `<tenantId>/<sectionId>` for one workspace's own menu. */
  _id: string;
  tenantId?: string;
  sectionId?: string;
  label: string | null;
  order: number | null;
  hidden: boolean;
  updatedAt: Date;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface FeatureCatalogueDoc {
  /** The feature key. */
  _id: string;
  custom: boolean;
  label?: string;
  category?: string;
  description?: string;
  audiences?: string[];
  units?: string[];
  dependsOn?: string[];
  rollout: 'live' | 'beta' | 'locked' | 'off';
  addOnPrice: number | null;
  /** Feature Management (docs/feature-control.md); absent = the built-in value. */
  defaultAccess?: 'on' | 'locked' | 'off' | null;
  hidden?: boolean;
  mandatory?: boolean;
  order?: number | null;
  /** The emergency switch: off everywhere until lifted; every other setting is untouched. */
  emergency?: { at: Date; by: string; byName: string; reason: string } | null;
  /** Custom features: archived = off everywhere, plans keep their rules for a restore. */
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Global: one change to a feature, in a plan or for a client (docs/feature-control.md). */
export interface FeatureChangeDoc {
  _id: string;
  feature: string;
  at: Date;
  byId: string;
  byName: string | null;
  scope: 'feature' | 'plan' | 'client' | 'person';
  scopeId: string | null;
  scopeName: string | null;
  changes: { field: string; before: string; after: string }[];
  note: string;
}

/** Global: an add-on that unlocks features or adds to their limits. */
export interface AddOnDoc {
  _id: string;
  name: string;
  description: string;
  audience: 'workspace' | 'personal';
  currency: string;
  price: number;
  interval: 'month' | 'year' | 'once';
  rules: Record<string, unknown>;
  active: boolean;
  updatedAt: Date;
  updatedBy: string | null;
}

/** Rules for a workspace, a role or one member on top of the plan. */
export interface EntitlementOverrideDoc extends TenantOwned {
  subject: 'workspace' | 'role' | 'member' | 'group';
  subjectId: string | null;
  by: 'platform' | 'workspace';
  rules: Record<string, unknown>;
  note: string;
  updatedAt: Date;
  updatedBy: string | null;
  updatedByName: string | null;
}

/** Usage of one feature by a person (`u:<id>`) or the whole workspace (`t`) in one window. */
export interface UsageCounterDoc extends TenantOwned {
  subject: string;
  feature: string;
  unit: 'uses' | 'minutes';
  /** `day:2026-12-10`, `week:2026-12-07`, `month:2026-12`, `d30:681`. */
  window: string;
  amount: number;
  /** TTL: removed a while after the window ends. */
  expiresAt: Date;
  updatedAt: Date;
}

/** A personal (SampConnect Network) account's own plan and add-ons. */
export interface PersonalPlanDoc extends TenantOwned {
  userId: string;
  planId: string | null;
  until: Date | null;
  addOns: { addOnId: string; quantity: number }[];
  updatedAt: Date;
  updatedBy: string | null;
}

// ---------- Call Recordings & Transcripts (docs/call-records.md) ----------

export interface CallRecordConsentDoc {
  userId: string | null;
  guestId: string | null;
  name: string;
  state: 'pending' | 'accepted' | 'declined' | 'notified' | 'left';
  at: Date | null;
}

export interface CallRecordSessionDoc {
  sessionId: string;
  state: 'consent' | 'live' | 'paused' | 'stopping';
  source: 'app' | 'server';
  startedBy: string;
  recorderId: string | null;
  options: { audio: boolean; video: boolean; transcript: boolean };
  /** What the picture shows (missing on sessions from before modes: modeOf()). */
  mode?: 'audio' | 'video' | 'screen' | 'full';
  requestedAt: Date;
  liveAt: Date | null;
  consentUntil: Date | null;
  consent: CallRecordConsentDoc[];
  part: number;
  /** Last piece or ping from the recorder's app. */
  lastSeenAt: Date;
  /** While paused: since when, by whom. */
  pausedAt?: Date | null;
  pausedBy?: string | null;
  /** Paused time so far. */
  pausedMs?: number;
  startedByName?: string;
  /** Why, in the asker's words. */
  reason?: string | null;
  /** The asker's device can record itself: it takes over when the server recorder fails. */
  canApp?: boolean;
  tookOver?: boolean;
  /** When the recorder really began. */
  recordingAt?: Date | null;
  /** Paused by the server until someone who joined answers. */
  waitingForConsent?: boolean;
  /** Set when stopping: why and by whom (kept on the request). */
  endReason?: RecordingEndReason | null;
  endedBy?: string | null;
  failureReason?: string | null;
}

/** An ended request to record (RecordingRequestSchema): the consent trail of a call. */
export interface CallRecordRequestDoc {
  requestId: string;
  status: RecordingRequestStatus;
  requestedBy: string;
  requestedByName: string;
  reason: string | null;
  mode: 'audio' | 'video' | 'screen' | 'full';
  options: { audio: boolean; video: boolean; transcript: boolean };
  source: 'app' | 'server';
  recipients: CallRecordConsentDoc[];
  requestedAt: Date;
  respondedAt: Date | null;
  startedAt: Date | null;
  endedAt: Date | null;
  endReason: RecordingEndReason | null;
  endedBy: string | null;
  failureReason: string | null;
}

export interface CallRecordFileDoc {
  fileId: string;
  sessionId: string;
  kind: 'audio' | 'video';
  part: number;
  source: 'app' | 'server';
  /** What the picture shows (video files; missing on older files). */
  mode?: 'audio' | 'video' | 'screen' | 'full';
  status: 'recording' | 'processing' | 'ready' | 'partial' | 'failed' | 'deleted';
  mimeType: string;
  sizeBytes: number;
  durationMs: number | null;
  offsetMs: number;
  startedAt: Date;
  attachmentId: string | null;
  error: string | null;
  /** Audio kept only for the transcript (Audio not chosen): erased once the transcript is done. */
  hidden: boolean;
  /** Who recorded it (whose storage it counts against). */
  recordedBy: string;
}

export interface CallSpeakerTurnDoc {
  identity: string;
  name: string;
  /** On the record's timeline (file offset already added). */
  startMs: number;
  endMs: number;
}

export interface CallRecordDoc extends TenantOwned {
  callId: string;
  conversationId: string;
  title: string;
  media: 'audio' | 'video';
  engine: 'livekit' | 'jitsi';
  callStartedAt: Date;
  callEndedAt: Date | null;
  /** Everyone who was in the call (members and guests) by the time it ended. */
  participants: { userId: string | null; guestId?: string | null; name: string }[];
  /** People who may open the record (call participants and the people who recorded). */
  viewerIds: string[];
  /** People it was shared with who weren't in the call (they may open it, not edit it). */
  shares?: { userId: string; by: string; at: Date }[];
  session: CallRecordSessionDoc | null;
  /** Requests that ended, oldest first (missing on older records). */
  requests?: CallRecordRequestDoc[];
  files: CallRecordFileDoc[];
  speakerTurns: CallSpeakerTurnDoc[];
  /** Asked for a transcript in any session. */
  wantsTranscript: boolean;
  /** The last session ended because someone declined. */
  declined?: boolean;
  recordedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/** Recorder uploads in progress: pieces appended to a spool file, then stored. */
export interface CallRecordUploadDoc extends TenantOwned {
  recordId: string;
  fileId: string;
  userId: string;
  spoolPath: string;
  nextSeq: number;
  bytes: number;
  lastChunkAt: Date;
  createdAt: Date;
  /** The recorder run that writes it (CreateRecordFileSchema.instanceId). */
  instanceId?: string | null;
}

export interface CallTranscriptSegmentDoc {
  i: number;
  startMs: number;
  endMs: number;
  part: number;
  speakerId: string | null;
  speakerName: string;
  text: string;
  edited: boolean;
}

export interface CallTranscriptDoc extends TenantOwned {
  recordId: string;
  callId: string;
  status: 'waiting' | 'queued' | 'processing' | 'ready' | 'failed' | 'not_configured';
  language: string | null;
  segments: CallTranscriptSegmentDoc[];
  segmentCount: number;
  /** Files (by fileId) still to transcribe, oldest first. */
  pending: string[];
  /** All segment text in one string, for search (empty once sealed: see `words`). */
  text: string;
  /** Encrypted segments (JSON) and the blind search index; `segments` is then empty. */
  sealed?: import('../call-records/call-text-vault.js').SealedTextDoc | null;
  sealedPreview?: import('../call-records/call-text-vault.js').SealedTextDoc | null;
  words?: string[];
  /** Made from live transcript lines (no recording was transcribed). */
  fromLive?: boolean;
  error: string | null;
  attempts: number;
  /** Not before this time (retry backoff). */
  runAfter: Date;
  revision: number;
  editedBy: string | null;
  editedAt: Date | null;
  model: string | null;
  callEndedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CallNoteDoc extends TenantOwned {
  recordId: string;
  callId: string;
  conversationId: string;
  authorId: string;
  kind: import('@sampledge/contracts').CallNoteKind;
  text: string;
  atMs: number | null;
  followUpAt: Date | null;
  remindAt: Date | null;
  remindedAt: Date | null;
  contact: import('@sampledge/contracts').CallNoteContact | null;
  shared: boolean;
  done: boolean;
  duringCall: boolean;
  clientId: string | null;
  /** Encrypted text (then `text` is empty) and its blind search index. */
  sealed?: import('../call-records/call-text-vault.js').SealedTextDoc | null;
  words?: string[];
  callAtMs?: number | null;
  revision?: number;
  editedBy?: string | null;
  editedAt?: Date | null;
  /** Earlier versions, newest last (sealed). */
  history?: CallNoteVersionDoc[];
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CallNoteVersionDoc {
  revision: number;
  kind: import('@sampledge/contracts').CallNoteKind;
  sealed: import('../call-records/call-text-vault.js').SealedTextDoc | null;
  text?: string;
  shared: boolean;
  by: string;
  at: Date;
}

/** One line of a call's live transcript (sealed), kept against its record. */
export interface CallLiveLineDoc extends TenantOwned {
  recordId: string;
  callId: string;
  sessionId: string;
  speakerId: string | null;
  speakerName: string;
  /** Whose app sent it when it was sent for someone else (a phone that can't send clips). */
  viaId: string | null;
  sealed: import('../call-records/call-text-vault.js').SealedTextDoc;
  atMs: number;
  at: Date;
}

/** One step in a call's activity history (call details timeline, docs/call-records.md). */
/**
 * A cached translation of one message (docs/translation.md): a view, never a message. Looked up by
 * message + text hash + target + engine, text encrypted, removed by the TTL index on expiresAt.
 */
export interface MessageTranslationDoc extends TenantOwned {
  /** sha256 of message id, text hash, target and engine. */
  key: string;
  messageId: string;
  conversationId: string;
  targetLanguage: string;
  sourceLanguage: string | null;
  sourceLanguages: string[];
  /** Encrypted (cipher.ts); null when the message was already in the target language. */
  text: string | null;
  engine: 'libretranslate' | 'model';
  createdAt: Date;
  expiresAt: Date;
}

export interface CallEventDoc extends TenantOwned {
  callId: string;
  at: Date;
  type: import('@sampledge/contracts').CallEventType;
  userId: string | null;
  name: string | null;
  data: Record<string, unknown>;
}

/** A CareerSpace or SocialSphere cover (docs/identity.md). */
export interface ModeBannerDoc {
  key: string;
  framing: import('@sampledge/contracts').CoverFraming;
  size: { width: number; height: number } | null;
}

/** Each person's latest computed dashboard (record 2-4) + their leaderboard opt-in. */
export interface BrainSnapshotDoc extends TenantOwned {
  userId: string;
  /** Leaderboard opt-in, off by default. */
  leaderboard: import('@sampledge/contracts').PerfBoardScope;
  index: number | null;
  iqStyle: number | null;
  level: import('@sampledge/contracts').PerfLevel;
  /** Category scores by period, for boards: all = whole window, week / month = last 7 / 30 days. */
  boards: Record<'all' | 'week' | 'month', Record<string, number | null>>;
  points: number;
  games: number;
  lastRunAt: Date | null;
  rulesVersion: number;
  computedAt: Date;
  /** Lifetime Brain XP: verified runs folded in once each (absent until the first read). */
  xp?: import('@sampledge/contracts').BrainXpState;
}
/** Brain Arena content pack (docs/brain-arena.md → Content packs). _id = 24 hex. */
export interface BrainPackDoc extends TenantOwned {
  kind: import('@sampledge/contracts').PackKind;
  draft: import('@sampledge/contracts').SavePackRequest;
  status: import('@sampledge/contracts').PackStatus;
  /** Latest published version (0 = never published). */
  version: number;
  /** Frozen published versions (latest last). */
  versions: import('@sampledge/contracts').PublishedPack[];
  publishedAt: Date | null;
  publishedBy: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
}
/** One row per person per day: index and IQ-style score that day (trend history). */
export interface BrainHistoryDoc extends TenantOwned {
  userId: string;
  day: string;
  index: number | null;
  iqStyle: number | null;
  level: import('@sampledge/contracts').PerfLevel;
  at: Date;
}

// ─── My Journey (docs/my-journey.md). One person's own records: `tenantId` + `userId` is the
// person (their network identity when linked, like streaks). Only journey/ reads them.

export interface JourneyProfileDoc extends TenantOwned {
  userId: string;
  tz: string;
  prefs: Partial<import('@sampledge/contracts').JourneyPrefs>;
  frame: string | null;
  xp: number;
  counts: import('@sampledge/contracts').JourneyCounts;
  badges: { id: string; at: Date }[];
  /** The streak as it stood on `asOf`; reading moves it on to today. */
  streak: { current: number; longest: number; asOf: string };
  future: Partial<
    Record<import('@sampledge/contracts').FutureHorizon, import('@sampledge/contracts').FutureStop>
  >;
  garden: import('@sampledge/contracts').GardenPast[];
  /** Celebrations not shown yet. */
  moments: import('@sampledge/contracts').JourneyMoment[];
  /** Evening streak check, week's or month's review, the year; null when none applies. */
  nextNudgeAt: Date | null;
  activeAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
export interface JourneyHabitDoc
  extends
    TenantOwned,
    Omit<
      import('@sampledge/contracts').JourneyHabit,
      'habitId' | 'streak' | 'createdAt' | 'updatedAt'
    > {
  userId: string;
  streak: import('@sampledge/contracts').HabitStreak & { asOf: string };
  /** The day it was put away. */
  archivedOn: string | null;
  nextRemindAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface JourneyHabitDayDoc
  extends TenantOwned, Omit<import('@sampledge/contracts').HabitDay, 'at'> {
  userId: string;
  at: Date;
}
export interface JourneyGoalDoc
  extends
    TenantOwned,
    Omit<
      import('@sampledge/contracts').JourneyGoal,
      'goalId' | 'progress' | 'completedAt' | 'createdAt' | 'updatedAt'
    > {
  userId: string;
  completedAt: Date | null;
  nextRemindAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export interface JourneyGoalLogDoc
  extends TenantOwned, Omit<import('@sampledge/contracts').GoalLogEntry, 'id' | 'at'> {
  userId: string;
  goalId: string;
  at: Date;
}
/** One thing that was counted, once: `key` is unique for the person. Taken back = `off`. */
export interface JourneyEventDoc extends TenantOwned {
  userId: string;
  key: string;
  title: string;
  icon: string;
  /** Points given, after the day's limit. */
  xp: number;
  counts: import('@sampledge/contracts').JourneyCounts;
  day: string;
  off: boolean;
  at: Date;
}
/** Journal entries, day plans, reviews and balance checks: one per person, kind and day. */
export interface JourneyNoteDoc extends TenantOwned {
  userId: string;
  kind: 'journal' | 'plan' | 'review' | 'balance';
  /** The day, or the week or month of a review. */
  key: string;
  data: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}
export interface JourneyFocusDoc extends TenantOwned {
  userId: string;
  label: string;
  goalId: string | null;
  habitId: string | null;
  minutes: number;
  seconds: number;
  status: import('@sampledge/contracts').FocusSession['status'];
  /** When the running stretch began; null while paused. */
  runningSince: Date | null;
  startedAt: Date;
  endedAt: Date | null;
  day: string;
}
type JourneyBoardFields = import('@sampledge/contracts').BoardFields;
export interface JourneyBoardDoc extends TenantOwned, JourneyBoardFields {
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface JourneyFileDoc extends TenantOwned {
  userId: string;
  /** What uses it (`goal:<id>`, `board:<id>`, `journal:<day>`, `habit:<id>`); null until saved. */
  ref: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string | null;
  createdAt: Date;
}
/** Shared between people of any organization, so people are kept as `tenant:user` keys. */
export interface JourneyChallengeDoc extends TenantOwned {
  ownerKey: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  days: number;
  startDate: string;
  endDate: string;
  needDays: number;
  habit: import('@sampledge/contracts').JourneyChallenge['habit'];
  leaderboard: boolean;
  people: {
    key: string;
    status: 'invited' | 'joined' | 'declined' | 'left';
    anonymous: boolean;
    habitId: string | null;
    days: number;
    finishedAt: Date | null;
  }[];
  createdAt: Date;
}
export interface JourneyCircleDoc extends TenantOwned {
  ownerKey: string;
  name: string;
  icon: string;
  people: { key: string; status: 'invited' | 'joined' }[];
  createdAt: Date;
}
export interface JourneyShareDoc extends TenantOwned {
  fromKey: string;
  kind: import('@sampledge/contracts').ShareKind;
  ref: string;
  message: string;
  people: string[];
  circles: string[];
  cheers: { key: string; emoji: string; text: string; at: Date }[];
  createdAt: Date;
}

// ---- Community Hub, the community hub (docs/community-hub.md) ----
// Followers, votes, views and reactions are one row per person, so nothing counts twice.

/** The page around a channel; `_id` is the conversation's id. A channel without one has defaults. */
export interface HubChannelDoc extends TenantOwned {
  type: import('@sampledge/contracts').HubChannelType;
  category: import('@sampledge/contracts').HubChannelCategory;
  tags: string[];
  cover: import('@sampledge/contracts').HubCoverId;
  coverImageId: string | null;
  /** member_groups id (Users → Teams). */
  departmentId: string | null;
  rules: import('@sampledge/contracts').HubChannelRules;
  featured: boolean;
  createdBy: string;
  clientId?: string;
  updatedAt: Date;
}

/** One person and one channel. No row: members, and everyone for company channels, follow it. */
export interface HubFollowDoc extends TenantOwned {
  channelId: string;
  userId: string;
  /** Absent when only `level` or `seenAt` was ever set. */
  on?: boolean;
  level?: import('@sampledge/contracts').HubLevel;
  at: Date;
  /** The channel's posts were last opened. */
  seenAt?: Date;
}

export interface HubPostDoc extends TenantOwned {
  clientId: string;
  channelId: string;
  authorId: string;
  kind: import('@sampledge/contracts').HubPostKind;
  status: 'draft' | 'scheduled' | 'published' | 'removed';
  /** Scheduled posts: when it goes out by itself. */
  publishAt?: Date | null;
  /** Why it didn't, for its author. */
  failed?: string | null;
  /** Announcements; ones from before categories have none. */
  announcement?: {
    category: import('@sampledge/contracts').HubAnnouncementCategory;
    expiresAt: Date | null;
    mustAck: boolean;
    remindedAt: Date | null;
  } | null;
  /** Only these teams and people see it (with its author and the channel's admins). */
  target?: { groupIds: string[]; userIds: string[] } | null;
  /** A shared event of the calendar. */
  eventId?: string | null;
  /** A published company post (social_posts) this shows; its files belong to that one. */
  socialPostId?: string | null;
  title: string;
  text: string;
  media: {
    attachmentId: string;
    alt: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    width: number | null;
    height: number | null;
  }[];
  poll: {
    options: string[];
    multiple: boolean;
    days: number | null;
    closesAt: Date | null;
  } | null;
  peopleIds: string[];
  mentionIds: string[];
  hashtags: string[];
  repostOf: string | null;
  commentsOn: boolean;
  /** A moderator turned the comments off, so its author can't turn them on again. */
  commentsHeld?: boolean;
  pinnedAt: Date | null;
  counts: import('@sampledge/contracts').HubPost['counts'];
  /** Reactions, comments and reposts, weighted; for Popular. */
  score: number;
  /** hubHotness, for the For you order. */
  hot: number;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
  editedAt: Date | null;
  /** `hidden`: out of sight until a moderator decides. `byId` '' = the community rules. */
  removed: { byId: string; byName: string; reason: string; at: Date; hidden?: boolean } | null;
  /** Channels its words name. */
  channelIds?: string[];
  /** Ideas (`kind: 'idea'`): the campaign they are for, their votes and what came of them. */
  campaignId?: string | null;
  idea?: {
    votes: number;
    state: import('@sampledge/contracts').HubIdeaState;
    answer: string;
  };
}

export interface HubCommentDoc extends TenantOwned {
  clientId: string;
  postId: string;
  channelId: string;
  /** Always a top-level comment: threads are one level deep. */
  parentId: string | null;
  authorId: string;
  text: string;
  mentionIds: string[];
  media?: HubPostDoc['media'];
  /** Every reaction, and how many of each; rows from before the other reactions only have likes. */
  likes: number;
  byReaction?: Partial<Record<import('@sampledge/contracts').HubReaction, number>>;
  replies: number;
  createdAt: Date;
  editedAt: Date | null;
  goneAt: Date | null;
  /** Gone for now: its words, until a moderator decides. */
  hidden?: {
    text: string;
    mentionIds: string[];
    media?: HubPostDoc['media'];
    at: Date;
  } | null;
}

export interface HubReactionDoc extends TenantOwned {
  /** A post or a comment. */
  targetId: string;
  postId: string;
  channelId: string;
  userId: string;
  reaction: import('@sampledge/contracts').HubReaction;
  at: Date;
}
export interface HubSaveDoc extends TenantOwned {
  postId: string;
  userId: string;
  at: Date;
}
export interface HubVoteDoc extends TenantOwned {
  postId: string;
  channelId: string;
  userId: string;
  choices: number[];
  /** Votes for an idea. */
  campaignId?: string;
  at: Date;
}
export interface HubViewDoc extends TenantOwned {
  postId: string;
  channelId: string;
  userId: string;
  at: Date;
}
export interface HubReportDoc extends TenantOwned {
  /** The comment, or the post when it is about the post itself. */
  targetId: string;
  postId: string;
  commentId: string | null;
  channelId: string;
  /** '' = found by one of the workspace's own rules. */
  reporterId: string;
  /** The community rule it is about (hub_settings). */
  ruleId?: string | null;
  reason: import('@sampledge/contracts').SafetyReportReason;
  details: string;
  status: 'open' | 'kept' | 'removed';
  createdAt: Date;
  decidedBy: string | null;
  decidedAt: Date | null;
}
/** What a moderator doesn't let one person do; `channelId` '' = in every channel. */
export interface HubLimitDoc extends TenantOwned {
  userId: string;
  channelId: string;
  limit: import('@sampledge/contracts').HubLimit;
  until: Date | null;
  reason: string;
  byId: string;
  at: Date;
}
/** Every moderation decision, kept when what it was about is deleted. */
export interface HubModLogDoc extends TenantOwned {
  action: import('@sampledge/contracts').HubHistoryAction;
  target: 'post' | 'comment' | 'person';
  channelId: string;
  postId: string | null;
  userId: string;
  excerpt: string;
  reason: string;
  /** '' = the community rules. */
  byId: string;
  at: Date;
}
/** Who followed a channel when it was last looked at; the changes since are in hub_follow_log. */
export interface HubFollowerSetDoc extends TenantOwned {
  channelId: string;
  userIds: string[];
  rev: number;
  /** Follower history of this channel starts here. */
  since: Date;
  at: Date;
}
export interface HubFollowLogDoc extends TenantOwned {
  channelId: string;
  userId: string;
  on: boolean;
  at: Date;
}
/** The company's page in the hub, one per workspace. Name and logo stay with Branding. */
export interface HubBrandDoc extends TenantOwned {
  tagline: string;
  about: string;
  website: string;
  cover: import('@sampledge/contracts').HubCoverId;
  coverImageId: string | null;
  channelId: string | null;
  handles: { platform: import('@sampledge/contracts').SocialPlatformId; handle: string }[];
  /** Who may publish on the company's social media. */
  social?: import('@sampledge/contracts').CompanySocialSettings;
  updatedBy: string;
  updatedAt: Date;
}

/** A campaign: posts belong to it by `campaignPosts` (hub-posts.service.ts), never by copying. */
export interface HubCampaignDoc extends TenantOwned {
  clientId: string;
  ownerId: string;
  kind: import('@sampledge/contracts').HubCampaignKind;
  title: string;
  goal: string;
  about: string;
  hashtag: string;
  cover: import('@sampledge/contracts').HubCoverId;
  /** The first one is its home. */
  channelIds: string[];
  startsAt: Date;
  endsAt: Date | null;
  ideas: boolean;
  voting: boolean;
  votesEach: number | null;
  targets: import('@sampledge/contracts').HubCampaign['targets'];
  /** Followers still have to be told that it started. */
  tell: boolean;
  createdAt: Date;
  updatedAt: Date;
}
/** Something kept in a channel's library. Files and recordings stay where they are. */
export interface HubLibraryDoc extends TenantOwned {
  clientId: string;
  channelId: string;
  addedBy: string;
  kind: import('@sampledge/contracts').HubLibraryKind;
  title: string;
  note: string;
  tags: string[];
  source:
    | ({ type: 'file'; postId: string | null } & HubPostDoc['media'][number])
    | { type: 'link'; url: string }
    | { type: 'recording'; recordId: string };
  pinnedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
/** A badge somebody has; `byId` '' = it came by itself. */
export interface HubBadgeDoc extends TenantOwned {
  userId: string;
  badgeId: string;
  byId: string;
  note: string;
  at: Date;
}
/** What a person chose for themselves in the hub. */
export interface HubPersonDoc extends TenantOwned {
  userId: string;
  /** Not shown to others on the leaderboard. */
  hidden: boolean;
}

export interface HubSettingsDoc extends TenantOwned {
  value: import('@sampledge/contracts').HubSettings;
  updatedBy: string;
  updatedAt: Date;
}
