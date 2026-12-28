import { z } from 'zod';

/**
 * Platform safety and moderation (docs/safety.md). One native, rule-based engine on the
 * server checks every piece of text people send or publish. No AI, no machine learning and
 * no outside moderation service: dictionaries, patterns and rules live in our own database
 * and the SampConnect Console manages them.
 *
 * Pictures, video and audio are NOT understood by the engine. They get file checks, the text
 * around them is checked, and people report them for human review.
 */

// ─── categories, severities, languages ──────────────────────────────────────

export const SAFETY_CATEGORIES = [
  'sexual_explicit',
  'sexual_solicitation',
  'non_consensual_intimate',
  'profanity',
  'harassment',
  'hate',
  'extremism',
  'violence_threats',
  'self_harm',
  'fraud_scams',
  'prohibited_goods',
  'trafficking',
  'privacy',
  'spam',
  'child_safety',
] as const;
export type SafetyCategory = (typeof SAFETY_CATEGORIES)[number];

export const SAFETY_CATEGORY_INFO: Record<
  SafetyCategory,
  { label: string; description: string; /** What the sender is told. */ notice: string }
> = {
  sexual_explicit: {
    label: 'Explicit sexual content',
    description: 'Explicit sexual language, graphic or pornographic descriptions.',
    notice: 'explicit sexual content',
  },
  sexual_solicitation: {
    label: 'Sexual harassment and solicitation',
    description: 'Unwanted sexual requests, asking for explicit pictures, sexual harassment.',
    notice: 'unwanted sexual messages',
  },
  non_consensual_intimate: {
    label: 'Non-consensual intimate content',
    description: 'Leaked or hidden-camera intimate images, revenge porn, sextortion.',
    notice: 'sharing intimate content without consent',
  },
  profanity: {
    label: 'Profanity and vulgar language',
    description: 'Swear words and vulgar language.',
    notice: 'abusive or vulgar language',
  },
  harassment: {
    label: 'Abuse, bullying and harassment',
    description: 'Targeted insults, bullying, humiliation, intimidation and coercion.',
    notice: 'abuse or harassment',
  },
  hate: {
    label: 'Hate speech and discrimination',
    description:
      'Attacks on race, ethnicity, religion, caste, nationality, gender, sexual orientation or disability.',
    notice: 'hate speech',
  },
  extremism: {
    label: 'Terrorism and violent extremism',
    description: 'Recruitment, propaganda, praise, funding or instructions for terrorism.',
    notice: 'terrorism or violent extremism',
  },
  violence_threats: {
    label: 'Threats and violence',
    description: 'Threats against people, organizations or workplaces; incitement to violence.',
    notice: 'threats of violence',
  },
  self_harm: {
    label: 'Self-harm and suicide',
    description:
      'Encouraging suicide or self-injury. People asking for help are supported, never punished.',
    notice: 'encouraging self-harm',
  },
  fraud_scams: {
    label: 'Fraud, scams and extortion',
    description: 'Phishing, OTP and password theft, scams, blackmail, extortion, identity theft.',
    notice: 'fraud, scams or extortion',
  },
  prohibited_goods: {
    label: 'Prohibited goods',
    description: 'Selling drugs, illegal weapons, counterfeit money, organs or wildlife.',
    notice: 'selling prohibited goods',
  },
  trafficking: {
    label: 'Human trafficking',
    description: 'Selling or buying people, forced work or sex, smuggling people.',
    notice: 'human trafficking',
  },
  privacy: {
    label: 'Privacy and doxxing',
    description:
      'Publishing identity documents, card numbers or someone’s private details; threats to expose people.',
    notice: 'sharing private information',
  },
  spam: {
    label: 'Spam and platform abuse',
    description: 'Repeated messages, bulk promotion, malicious links and ways around these rules.',
    notice: 'spam',
  },
  child_safety: {
    label: 'Child safety',
    description:
      'Sexual exploitation of children, grooming and child trafficking. Always escalated to the Console.',
    notice: 'child safety',
  },
};

/** 1 low … 5 critical. */
export const SAFETY_SEVERITIES = [1, 2, 3, 4, 5] as const;
export type SafetySeverity = (typeof SAFETY_SEVERITIES)[number];
export const SAFETY_SEVERITY_LABELS: Record<SafetySeverity, string> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Severe',
  5: 'Critical',
};

/**
 * Dictionary languages. `hi-Latn` is Hinglish (Hindi in Latin letters); other `-Latn` codes are
 * romanised forms. `any` is for terms that are the same everywhere (brand names, acronyms).
 */
export const SAFETY_LANGUAGES = [
  'any',
  'en',
  'hi',
  'hi-Latn',
  'ar',
  'fr',
  'de',
  'es',
  'pt',
  'it',
  'ru',
  'zh',
  'ja',
  'ko',
  'bn',
  'bn-Latn',
  'ur',
  'ur-Latn',
  'pa',
  'pa-Latn',
  'ta',
  'ta-Latn',
  'te',
  'te-Latn',
  'mr',
  'mr-Latn',
  'gu',
  'gu-Latn',
  'kn',
  'kn-Latn',
  'ml',
  'ml-Latn',
  'id',
  'ms',
  'vi',
  'tr',
  'nl',
  'pl',
  'uk',
  'fa',
  'he',
  'th',
  'fil',
  'sw',
  'ne',
  'or',
  'as',
  'ro',
  'ca',
  'sv',
  'da',
  'no',
  'fi',
  'is',
  'cs',
  'sk',
  'hu',
  'sr',
  'bg',
  'el',
  'lt',
  'lv',
  'et',
  'sq',
  'ps',
  'ku',
  'az',
  'uz',
  'kk',
  'ka',
  'hy',
  'mn',
  'si',
  'my',
  'km',
  'lo',
  'am',
  'ha',
  'yo',
  'ig',
  'zu',
  'af',
  'so',
] as const;
export type SafetyLanguage = (typeof SAFETY_LANGUAGES)[number];

export const SAFETY_LANGUAGE_LABELS: Record<SafetyLanguage, string> = {
  any: 'Any language',
  en: 'English',
  hi: 'Hindi',
  'hi-Latn': 'Hinglish',
  ar: 'Arabic',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  pt: 'Portuguese',
  it: 'Italian',
  ru: 'Russian',
  zh: 'Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  bn: 'Bengali',
  'bn-Latn': 'Bengali (Latin letters)',
  ur: 'Urdu',
  'ur-Latn': 'Roman Urdu',
  pa: 'Punjabi',
  'pa-Latn': 'Punjabi (Latin letters)',
  ta: 'Tamil',
  'ta-Latn': 'Tamil (Latin letters)',
  te: 'Telugu',
  'te-Latn': 'Telugu (Latin letters)',
  mr: 'Marathi',
  'mr-Latn': 'Marathi (Latin letters)',
  gu: 'Gujarati',
  'gu-Latn': 'Gujarati (Latin letters)',
  kn: 'Kannada',
  'kn-Latn': 'Kannada (Latin letters)',
  ml: 'Malayalam',
  'ml-Latn': 'Malayalam (Latin letters)',
  id: 'Indonesian',
  ms: 'Malay',
  vi: 'Vietnamese',
  tr: 'Turkish',
  nl: 'Dutch',
  pl: 'Polish',
  uk: 'Ukrainian',
  fa: 'Persian',
  he: 'Hebrew',
  th: 'Thai',
  fil: 'Filipino',
  sw: 'Swahili',
  ne: 'Nepali',
  or: 'Odia',
  as: 'Assamese',
  ro: 'Romanian',
  ca: 'Catalan',
  sv: 'Swedish',
  da: 'Danish',
  no: 'Norwegian',
  fi: 'Finnish',
  is: 'Icelandic',
  cs: 'Czech',
  sk: 'Slovak',
  hu: 'Hungarian',
  sr: 'Serbian, Croatian and Bosnian',
  bg: 'Bulgarian',
  el: 'Greek',
  lt: 'Lithuanian',
  lv: 'Latvian',
  et: 'Estonian',
  sq: 'Albanian',
  ps: 'Pashto',
  ku: 'Kurdish',
  az: 'Azerbaijani',
  uz: 'Uzbek',
  kk: 'Kazakh',
  ka: 'Georgian',
  hy: 'Armenian',
  mn: 'Mongolian',
  si: 'Sinhala',
  my: 'Burmese',
  km: 'Khmer',
  lo: 'Lao',
  am: 'Amharic',
  ha: 'Hausa',
  yo: 'Yoruba',
  ig: 'Igbo',
  zu: 'Zulu',
  af: 'Afrikaans',
  so: 'Somali',
};

/** Where content is checked. Every path that takes text from people names one of these. */
export const SAFETY_SURFACES = [
  'chat_direct',
  'chat_group',
  'channel',
  'community',
  'meeting_chat',
  'status',
  'post',
  'comment',
  'profile',
  'group_info',
  'broadcast',
  'file',
  'link',
] as const;
export type SafetySurface = (typeof SAFETY_SURFACES)[number];
export const SAFETY_SURFACE_LABELS: Record<SafetySurface, string> = {
  chat_direct: 'Direct messages',
  chat_group: 'Group chats',
  channel: 'Channels',
  community: 'Communities',
  meeting_chat: 'Meeting chat',
  status: 'Status and stories',
  post: 'Posts',
  comment: 'Comments and replies',
  profile: 'Profiles and bios',
  group_info: 'Group and community names',
  broadcast: 'Broadcasts and announcements',
  file: 'File names and documents',
  link: 'Shared links',
};
/** Surfaces everyone can see (privacy rules such as identity numbers apply only here). */
export const PUBLIC_SURFACES: SafetySurface[] = [
  'status',
  'post',
  'comment',
  'profile',
  'community',
  'group_info',
  'broadcast',
];

/** Context that keeps a word in a legitimate discussion from being punished. */
export const SAFETY_CONTEXTS = [
  'news',
  'medical',
  'academic',
  'reporting',
  'help_seeking',
  'condemnation',
] as const;
export type SafetyContext = (typeof SAFETY_CONTEXTS)[number];
export const SAFETY_CONTEXT_LABELS: Record<SafetyContext, string> = {
  news: 'News reporting',
  medical: 'Medical or health',
  academic: 'Education, history or research',
  reporting: 'Reporting or quoting abuse',
  help_seeking: 'Asking for help',
  condemnation: 'Condemning it',
};

// ─── dictionary terms and rules ─────────────────────────────────────────────

/**
 * Matching flags:
 * - `contextSensitive`: a legitimate context (news, medical, …) keeps it from being blocked.
 * - `targeted`: counts only when aimed at someone (you, tu, तुम, @mention …).
 * - `exact`: no folding of accents, look-alike letters or number swaps (short words that
 *   would otherwise collide with innocent words in other languages).
 * - `support`: a person asking for help (self-harm). Delivered, never punished; the sender
 *   gets a supportive note and a reviewer is told when the risk looks immediate.
 * - `ambiguous`: an everyday word elsewhere, or not confirmed yet. Low severity is sent back for
 *   rewording and high severity is held for a person; neither counts as a violation.
 */
export const SafetyTermInputSchema = z.object({
  term: z.string().trim().min(1).max(120),
  language: z.enum(SAFETY_LANGUAGES).default('en'),
  category: z.enum(SAFETY_CATEGORIES),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  contextSensitive: z.boolean().default(false),
  targeted: z.boolean().default(false),
  exact: z.boolean().default(false),
  support: z.boolean().default(false),
  ambiguous: z.boolean().default(false),
  /** Extra spellings that should count as the same word. */
  variants: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  enabled: z.boolean().default(true),
  note: z.string().trim().max(300).default(''),
});
export type SafetyTermInput = z.input<typeof SafetyTermInputSchema>;
export const SafetyTermPatchSchema = SafetyTermInputSchema.partial();

export interface SafetyTerm extends Omit<z.output<typeof SafetyTermInputSchema>, never> {
  id: string;
  /** seed = shipped with SampConnect; console = added by a Console admin; workspace = one workspace's own. */
  source: 'seed' | 'console' | 'workspace';
  tenantId: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

export const SafetyTermQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  language: z.enum(SAFETY_LANGUAGES).optional(),
  category: z.enum(SAFETY_CATEGORIES).optional(),
  severity: z.coerce.number().int().min(1).max(5).optional(),
  enabled: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});
export interface SafetyTermPage {
  items: SafetyTerm[];
  total: number;
  page: number;
  pageSize: number;
  /** Terms per language and per category (all terms, not just this page). */
  byLanguage: Record<string, number>;
  byCategory: Record<string, number>;
}

/** Import: a JSON array of terms, or CSV text with a header row (term,language,category,severity,…). */
export const SafetyImportSchema = z.object({
  format: z.enum(['json', 'csv']),
  data: z.string().max(5_000_000),
  /** Replace a term already in the dictionary (same term + language), or keep it. */
  mode: z.enum(['merge', 'skip_existing']).default('merge'),
});
export interface SafetyImportResult {
  added: number;
  updated: number;
  skipped: number;
  errors: { line: number; message: string }[];
}

/**
 * Custom rule: `combo` fires when one word from every group appears (within `within` words of
 * each other when set); `pattern` is a regular expression run on the normalised text.
 */
export const SafetyRuleInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['combo', 'pattern']),
  category: z.enum(SAFETY_CATEGORIES),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  groups: z
    .array(z.array(z.string().trim().min(1).max(80)).min(1).max(200))
    .max(5)
    .default([]),
  within: z.number().int().min(1).max(50).nullable().default(null),
  pattern: z.string().max(300).default(''),
  /** Empty = everywhere. */
  surfaces: z.array(z.enum(SAFETY_SURFACES)).default([]),
  contextSensitive: z.boolean().default(false),
  targeted: z.boolean().default(false),
  support: z.boolean().default(false),
  ambiguous: z.boolean().default(false),
  enabled: z.boolean().default(true),
  note: z.string().trim().max(300).default(''),
});
export type SafetyRuleInput = z.input<typeof SafetyRuleInputSchema>;
export const SafetyRulePatchSchema = SafetyRuleInputSchema.partial();
export interface SafetyRule extends z.output<typeof SafetyRuleInputSchema> {
  id: string;
  source: 'seed' | 'console' | 'workspace';
  tenantId: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

/** Phrases that are always fine (place names, medical terms, product names…). */
export const SafetyAllowInputSchema = z.object({
  phrase: z.string().trim().min(1).max(120),
  language: z.enum(SAFETY_LANGUAGES).default('any'),
  note: z.string().trim().max(300).default(''),
});
export interface SafetyAllowEntry extends z.output<typeof SafetyAllowInputSchema> {
  id: string;
  updatedAt: string;
  updatedBy: string | null;
}

// ─── settings (Console → Platform safety → Enforcement settings) ────────────

export const SAFETY_SEVERITY_ACTIONS = ['allow_log', 'block', 'block_review'] as const;
export type SafetySeverityAction = (typeof SAFETY_SEVERITY_ACTIONS)[number];

export const SAFETY_LEVEL_ACTIONS = [
  'warning',
  'restrict_publishing',
  'restrict_messaging',
  'suspend',
  'ban_review',
] as const;
export type SafetyLevelAction = (typeof SAFETY_LEVEL_ACTIONS)[number];
export const SAFETY_LEVEL_ACTION_LABELS: Record<SafetyLevelAction, string> = {
  warning: 'Content blocked and warning',
  restrict_publishing: 'Can’t publish (status, posts, comments, broadcasts)',
  restrict_messaging: 'Can’t send messages or publish',
  suspend: 'Account suspended (signed out everywhere)',
  ban_review: 'Sent to the Console for a permanent ban review',
};

const Severity = z.object({
  action: z.enum(SAFETY_SEVERITY_ACTIONS),
  points: z.number().int().min(0).max(100),
});
const Level = z.object({
  minPoints: z.number().int().min(1).max(1000),
  action: z.enum(SAFETY_LEVEL_ACTIONS),
  /** For restrictions and suspensions. */
  hours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .default(24),
});

/** Moderation powers the Console gives a (super) workspace. Never more than these. */
export const SafetyPowersSchema = z.object({
  viewReports: z.boolean().default(true),
  review: z.boolean().default(true),
  warn: z.boolean().default(true),
  restrict: z.boolean().default(true),
  /** Longest suspension a workspace may give its own members and guests (0 = none). */
  suspendMaxDays: z.number().int().min(0).max(90).default(7),
  keywords: z.boolean().default(true),
  escalate: z.boolean().default(true),
});
export type SafetyPowers = z.output<typeof SafetyPowersSchema>;

export const SafetySettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Surfaces the engine checks. Turning one off is recorded in the audit log. */
  surfaces: z.partialRecord(z.enum(SAFETY_SURFACES), z.boolean()).default({}),
  categories: z
    .partialRecord(
      z.enum(SAFETY_CATEGORIES),
      z.object({ enabled: z.boolean(), alwaysReview: z.boolean().default(false) }),
    )
    .default({}),
  severity: z.object({
    '1': Severity,
    '2': Severity,
    '3': Severity,
    '4': Severity,
    '5': Severity,
  }),
  /** Enforcement ladder: the highest level whose points are reached applies. */
  ladder: z.array(Level).min(1).max(5),
  pointsWindowDays: z.number().int().min(1).max(730).default(90),
  /** Critical (child safety) matches restrict the sender at once, pending review. */
  criticalRestrictHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 30)
    .default(72),
  context: z.object({
    enabled: z.boolean().default(true),
    /** Highest severity a legitimate context can excuse (critical is never excused). */
    maxSeverity: z.number().int().min(1).max(4).default(4),
    /**
     * `all`: any word in a legitimate context is excused (high-severity ones still go to a
     * reviewer). `marked`: only words marked context-sensitive.
     */
    scope: z.enum(['all', 'marked']).default('all'),
    cues: z.partialRecord(
      z.enum(SAFETY_CONTEXTS),
      z.array(z.string().trim().min(1).max(80)).max(400),
    ),
  }),
  splitMessages: z.object({
    enabled: z.boolean().default(true),
    windowSeconds: z.number().int().min(10).max(600).default(120),
    maxParts: z.number().int().min(2).max(12).default(6),
  }),
  duplicates: z.object({
    enabled: z.boolean().default(true),
    windowMinutes: z.number().int().min(1).max(240).default(10),
    /** The same text to this many different chats in the window counts as spam. */
    maxChats: z.number().int().min(2).max(500).default(15),
  }),
  links: z.object({
    blockedDomains: z.array(z.string().trim().toLowerCase().max(253)).max(5000).default([]),
    blockIpLinks: z.boolean().default(true),
    blockLookalikeDomains: z.boolean().default(true),
  }),
  files: z.object({
    /** File types that can't be shared at all (checked by name; double extensions included). */
    blockedExtensions: z.array(z.string().trim().toLowerCase().max(16)).max(200).default([]),
    /** File names are checked against the dictionaries like any other text. */
    checkFileNames: z.boolean().default(true),
  }),
  retention: z.object({
    /** Evidence text kept with a closed case for this long (child safety: until a Console admin clears it). */
    evidenceDays: z.number().int().min(7).max(3650).default(180),
    /** Violations and audit entries. */
    recordsDays: z.number().int().min(30).max(3650).default(730),
  }),
  /** What a person who asks for help sees. */
  supportMessage: z.string().trim().max(1000),
  /** What workspaces may do unless the Console sets otherwise for one workspace. */
  workspaceDefaults: SafetyPowersSchema,
});
export type SafetySettings = z.output<typeof SafetySettingsSchema>;

export interface SafetySettingsView {
  settings: SafetySettings;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

// ─── checks ─────────────────────────────────────────────────────────────────

export const SAFETY_DECISIONS = [
  'allow',
  'allow_flag',
  'support',
  /** Not delivered and not counted: the match is uncertain, so a person decides. */
  'hold',
  'block',
  'block_review',
] as const;
export type SafetyDecision = (typeof SAFETY_DECISIONS)[number];

export interface SafetyMatch {
  /** Dictionary term id, rule id, or a built-in check such as `builtin:split`. */
  ruleId: string;
  kind: 'term' | 'rule' | 'builtin';
  label: string;
  category: SafetyCategory;
  severity: SafetySeverity;
  language: string;
  /** How it was found: exact, look-alike letters, spacing, split across messages… */
  via: string[];
  /** This match was excused by the context. */
  excused: SafetyContext | null;
  support: boolean;
  /** Not certain (everyday word elsewhere, guessed spelling, possible legitimate context). */
  uncertain?: boolean;
  /** Said to the person reading it ("you…"), so a stray "news" or "course" can't excuse it. */
  aimed?: boolean;
}

export interface SafetyCheckResult {
  decision: SafetyDecision;
  category: SafetyCategory | null;
  severity: SafetySeverity | null;
  points: number;
  matches: SafetyMatch[];
  contexts: SafetyContext[];
  /** Counts towards the warning and the suspension. Uncertain and very mild matches don't. */
  strike: boolean;
  /** One plain sentence on why the engine decided this (Console only). */
  explanation: string;
  /** Delivered, but a person should look (excused high-severity words, child safety words). */
  review: boolean;
  /** Shown only in the Console tester. */
  normalized?: string;
}

export const SafetyTestSchema = z.object({
  text: z.string().max(10_000),
  surface: z.enum(SAFETY_SURFACES).default('chat_direct'),
  previous: z.array(z.string().max(200)).max(10).default([]),
});

/** `details.safety` of a CONTENT_BLOCKED error. Clients show `message` and offer to edit. */
export interface SafetyBlockDetails {
  safety: {
    category: SafetyCategory;
    severity: SafetySeverity;
    surface: SafetySurface;
    /** A case number when a person will review it. */
    caseNo: string | null;
    /** What happened to the account because of this, if anything. */
    standing: SafetyStanding['status'];
    restriction: SafetyRestriction | null;
  };
}

export function isSafetyBlock(details: unknown): details is SafetyBlockDetails {
  return !!(details as { safety?: { category?: unknown } } | null)?.safety?.category;
}

/** The words every client shows for a blocked submission. */
export function safetyBlockMessage(category: SafetyCategory, surface: SafetySurface): string {
  const what =
    surface === 'status'
      ? 'This status wasn’t posted'
      : surface === 'post'
        ? 'This post wasn’t published'
        : surface === 'comment'
          ? 'This comment wasn’t posted'
          : surface === 'profile' || surface === 'group_info'
            ? 'This wasn’t saved'
            : surface === 'broadcast'
              ? 'This broadcast wasn’t sent'
              : 'This message wasn’t sent';
  return `${what}: it looks like ${SAFETY_CATEGORY_INFO[category].notice}, which SampConnect doesn’t allow. Please edit it and try again.`;
}

// ─── account standing ───────────────────────────────────────────────────────

export const SAFETY_ACCOUNT_STATUSES = [
  'active',
  'warned',
  'restricted',
  'suspended',
  'banned',
  'under_review',
  'appeal_pending',
  'reactivated',
] as const;
export type SafetyAccountStatus = (typeof SAFETY_ACCOUNT_STATUSES)[number];
export const SAFETY_ACCOUNT_STATUS_LABELS: Record<SafetyAccountStatus, string> = {
  active: 'Active',
  warned: 'Warning issued',
  restricted: 'Temporarily restricted',
  suspended: 'Temporarily suspended',
  banned: 'Permanently banned',
  under_review: 'Under administrative review',
  appeal_pending: 'Appeal pending',
  reactivated: 'Reactivated',
};

export interface SafetyRestriction {
  kind: 'publishing' | 'messaging' | 'suspended' | 'banned';
  /** null = until a Console admin lifts it (bans). */
  until: string | null;
}

/** GET /v1/safety/me — your own standing, and why. Never shows anyone else’s content. */
export interface SafetyStanding {
  status: SafetyAccountStatus;
  points: number;
  /** Points from the enforcement ladder's next level, or null at the top. */
  nextLevelAt: number | null;
  restrictions: SafetyRestriction[];
  violations: {
    at: string;
    category: SafetyCategory;
    severity: SafetySeverity;
    surface: SafetySurface;
    points: number;
    action: string;
    caseNo: string | null;
  }[];
  appeals: SafetyAppealView[];
  /** You may appeal the latest enforcement. */
  canAppeal: boolean;
}

/** `details` of a refused send/publish while restricted, and of a refused sign-in. */
export interface SafetyRestrictedDetails {
  reason: 'safety_restricted' | 'safety_suspended' | 'account_banned';
  restriction: SafetyRestriction;
  caseNo: string | null;
}

export function safetyRestrictionMessage(r: SafetyRestriction): string {
  const until = r.until
    ? ` until ${new Date(r.until).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
    : '';
  switch (r.kind) {
    case 'publishing':
      return `You can’t publish statuses, posts or comments${until} because of repeated rule breaks.`;
    case 'messaging':
      return `You can’t send messages or publish${until} because of repeated rule breaks.`;
    case 'suspended':
      return `This account is suspended${until} for breaking SampConnect’s rules.`;
    case 'banned':
      return 'This account has been permanently banned for breaking SampConnect’s rules. Only SampConnect can review it.';
  }
}

// ─── reports, cases, appeals ────────────────────────────────────────────────

export const SAFETY_REPORT_TARGETS = [
  'message',
  'profile',
  'status',
  'post',
  'comment',
  'file',
  'link',
  'community',
  'other',
] as const;
export type SafetyReportTarget = (typeof SAFETY_REPORT_TARGETS)[number];

export const SAFETY_REPORT_REASONS = [
  'harassment',
  'hate',
  'sexual',
  'nudity',
  'violence',
  'extremism',
  'self_harm',
  'child_safety',
  'scam',
  'impersonation',
  'privacy',
  'spam',
  'other',
] as const;
export type SafetyReportReason = (typeof SAFETY_REPORT_REASONS)[number];
export const SAFETY_REPORT_REASON_LABELS: Record<SafetyReportReason, string> = {
  harassment: 'Abuse, bullying or harassment',
  hate: 'Hate speech',
  sexual: 'Sexual harassment',
  nudity: 'Nudity or sexual content',
  violence: 'Threats or violence',
  extremism: 'Terrorism or extremism',
  self_harm: 'Self-harm or suicide',
  child_safety: 'A child may be at risk',
  scam: 'Scam, fraud or phishing',
  impersonation: 'Pretending to be someone',
  privacy: 'Shares private information',
  spam: 'Spam',
  other: 'Something else',
};
export const REPORT_REASON_CATEGORY: Record<SafetyReportReason, SafetyCategory> = {
  harassment: 'harassment',
  hate: 'hate',
  sexual: 'sexual_solicitation',
  nudity: 'sexual_explicit',
  violence: 'violence_threats',
  extremism: 'extremism',
  self_harm: 'self_harm',
  child_safety: 'child_safety',
  scam: 'fraud_scams',
  impersonation: 'privacy',
  privacy: 'privacy',
  spam: 'spam',
  other: 'harassment',
};

export const SafetyReportSchema = z.object({
  targetType: z.enum(SAFETY_REPORT_TARGETS),
  /** Message, user, status, post, comment or attachment id; a URL for `link`. */
  targetId: z.string().trim().min(1).max(2000),
  reason: z.enum(SAFETY_REPORT_REASONS),
  details: z.string().trim().max(2000).default(''),
  clientActionId: z.string().min(8).max(64).optional(),
});
export type SafetyReportRequest = z.input<typeof SafetyReportSchema>;

export const SAFETY_CASE_STATUSES = [
  'open',
  'in_review',
  'actioned',
  'dismissed',
  'escalated',
] as const;
export type SafetyCaseStatus = (typeof SAFETY_CASE_STATUSES)[number];
export const SAFETY_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type SafetyPriority = (typeof SAFETY_PRIORITIES)[number];

export interface SafetyPerson {
  tenantId: string;
  userId: string;
  name: string;
  email: string;
  workspace: string;
  status: SafetyAccountStatus;
}

export interface SafetyCaseSummary {
  caseId: string;
  caseNo: string;
  source: 'auto' | 'report' | 'escalation' | 'ban_review' | 'support';
  status: SafetyCaseStatus;
  priority: SafetyPriority;
  category: SafetyCategory;
  severity: SafetySeverity;
  surface: SafetySurface | null;
  subject: SafetyPerson | null;
  reporter: SafetyPerson | null;
  reports: number;
  createdAt: string;
  updatedAt: string;
}

export interface SafetyCaseDetail extends SafetyCaseSummary {
  target: { type: SafetyReportTarget | 'submission'; id: string | null };
  /** Words and rules that matched (never the person's full message unless revealed). */
  matches: SafetyMatch[];
  contexts: SafetyContext[];
  reason: SafetyReportReason | null;
  details: string;
  /** SHA-256 of the preserved evidence, so a copy can be checked later. */
  evidenceHash: string | null;
  evidenceKept: boolean;
  /** Pictures, videos and files attached (names and types only). */
  files: { name: string; type: string; size: number }[];
  history: {
    at: string;
    by: string;
    action: string;
    note: string;
  }[];
  subjectStanding: Pick<SafetyStanding, 'status' | 'points' | 'restrictions'> | null;
  legalHold: boolean;
}

export const SafetyCaseQuerySchema = z.object({
  status: z.enum([...SAFETY_CASE_STATUSES, 'all']).default('open'),
  category: z.enum(SAFETY_CATEGORIES).optional(),
  priority: z.enum(SAFETY_PRIORITIES).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export interface SafetyCasePage {
  items: SafetyCaseSummary[];
  total: number;
  page: number;
  pageSize: number;
}

/** Actions on an account, from a case or from Accounts. `ban` and `reactivate` need `safety.ban`. */
export const SAFETY_ACCOUNT_ACTIONS = [
  'dismiss',
  'warn',
  'restrict_publishing',
  'restrict_messaging',
  'suspend',
  'ban',
  'lift',
  'reactivate',
  'remove_content',
  'escalate',
  'legal_hold',
] as const;
export type SafetyAccountAction = (typeof SAFETY_ACCOUNT_ACTIONS)[number];

export const SafetyActionSchema = z.object({
  action: z.enum(SAFETY_ACCOUNT_ACTIONS),
  hours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .optional(),
  /** Required for ban and reactivate: the review that justifies it. */
  note: z.string().trim().max(1000).default(''),
});
export type SafetyActionRequest = z.input<typeof SafetyActionSchema>;

export interface SafetyAccountRow {
  person: SafetyPerson;
  points: number;
  restrictions: SafetyRestriction[];
  violations: number;
  lastViolationAt: string | null;
  bannedAt: string | null;
  bannedBy: string | null;
  openCases: number;
}
export const SafetyAccountQuerySchema = z.object({
  status: z.enum([...SAFETY_ACCOUNT_STATUSES, 'all']).default('all'),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export interface SafetyAccountPage {
  items: SafetyAccountRow[];
  total: number;
  page: number;
  pageSize: number;
}
export interface SafetyAccountDetail extends SafetyAccountRow {
  standing: SafetyStanding;
  history: {
    at: string;
    by: string;
    action: string;
    prevStatus: string;
    newStatus: string;
    note: string;
    caseNo: string | null;
  }[];
  cases: SafetyCaseSummary[];
}

export const SafetyAppealSchema = z.object({
  message: z.string().trim().min(10).max(3000),
  caseNo: z.string().trim().max(20).optional(),
});
/** Banned and suspended people can't sign in: they appeal with their email and case number. */
export const SafetyPublicAppealSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  caseNo: z.string().trim().min(4).max(20),
  message: z.string().trim().min(10).max(3000),
});
export interface SafetyAppealView {
  appealId: string;
  appealNo: string;
  caseNo: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  message: string;
  decisionNote: string;
  createdAt: string;
  decidedAt: string | null;
}
export interface SafetyAppealRow extends SafetyAppealView {
  person: SafetyPerson | null;
  enforcement: SafetyAccountStatus;
}
export const SafetyAppealDecisionSchema = z.object({
  decision: z.enum(['accept', 'reject']),
  note: z.string().trim().min(3).max(1000),
});

// ─── overview, audit, versions ──────────────────────────────────────────────

export interface SafetyOverview {
  engine: { native: true; aiUsed: false; externalServices: false; policyVersion: number };
  dictionary: { terms: number; languages: number; rules: number; allowList: number };
  blocked: { today: number; last7Days: number; last30Days: number };
  excusedByContext30Days: number;
  supportCases30Days: number;
  openCases: { total: number; urgent: number; childSafety: number };
  pendingAppeals: number;
  accounts: Record<SafetyAccountStatus, number>;
  byCategory30Days: { category: SafetyCategory; count: number }[];
  bySurface30Days: { surface: SafetySurface; count: number }[];
  /** Blocks per day for the last 30 days, oldest first (YYYY-MM-DD). */
  daily: { day: string; blocked: number }[];
}

export interface SafetyAuditEntry {
  id: string;
  at: string;
  action: string;
  actor: { kind: 'system' | 'console' | 'workspace' | 'user'; name: string };
  subject: { tenantId: string; userId: string; name: string } | null;
  workspaceId: string | null;
  caseNo: string | null;
  reportId: string | null;
  category: SafetyCategory | null;
  ruleId: string | null;
  prevStatus: string | null;
  newStatus: string | null;
  note: string;
  evidenceRef: string | null;
  appealStatus: string | null;
}
export const SafetyAuditQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  action: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export interface SafetyAuditPage {
  items: SafetyAuditEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SafetyPolicyVersion {
  version: number;
  at: string;
  by: string;
  summary: string;
}

/** Realtime to a person's own devices: their standing changed, or they asked for help. */
export interface SafetyChangedEvent {
  kind: 'standing' | 'support';
  /** For `support`: the words to show. */
  message?: string;
}
