import { z } from 'zod';
import type { AccountStatusCard } from './account-status.js';

/**
 * Platform safety and moderation (docs/safety.md). One native, rule-based engine on the
 * server checks every piece of text people send or publish. No AI, no machine learning and
 * no outside moderation service: dictionaries, patterns and rules live in our own database
 * and the SampConnect Console manages them.
 *
 * What a picture or video SHOWS is not understood. Words inside it are read (text recognition,
 * frames, subtitles, speech when a speech-to-text server is set) and checked like any text,
 * copies of files a reviewer banned are recognised, and whatever is uncertain waits for a person.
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
  'organizational',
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
  organizational: {
    label: 'Organizational misconduct',
    description:
      'Sharing confidential information or internal documents without permission, posing as management, disrupting work on purpose. Always delivered and looked at by a person: words alone don’t prove it.',
    notice: 'a possible breach of workplace rules',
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
  'work',
  'event',
  'games',
  'media',
  'other',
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
  work: 'Tasks, approvals and projects',
  event: 'Meetings and calendar',
  games: 'Games and challenges',
  media: 'Pictures, videos and documents',
  other: 'Everywhere else',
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

const Severity = z.object({ action: z.enum(SAFETY_SEVERITY_ACTIONS) });

/**
 * The ladder (docs/safety.md → Enforcement). A strike is a confirmed violation: uncertain,
 * excused and very mild matches never are. Up to `warnings` strikes only warn; the next one
 * suspends the account; the one after that suspends it for longer; then it is locked until a
 * Console Admin confirms the permanent block or lets the person back in.
 */
export const SafetyEnforcementSchema = z.object({
  /** Strikes that only bring the warning. */
  warnings: z.number().int().min(0).max(10).default(3),
  suspendHours: z.number().int().min(1).max(8760).default(48),
  /** Every suspension after the first one. */
  repeatSuspendHours: z.number().int().min(1).max(8760).default(168),
  /** From this many suspensions on, there is no end date: the Console reviews the account. */
  reviewAfterSuspensions: z.number().int().min(2).max(20).default(3),
  /** Strikes and suspensions older than this no longer count. */
  windowDays: z.number().int().min(1).max(730).default(90),
  /** `auto`: open again when the time is up. `console`: only when a Console Admin approves. */
  restore: z.enum(['console', 'auto']).default('auto'),
  /** This many mild words within `mildWindowHours` count as one strike (0 = never). */
  mildLimit: z.number().int().min(0).max(50).default(3),
  mildWindowHours: z.number().int().min(1).max(720).default(24),
  /** Critical matches (child safety, credible threats) lock the account at once, for review. */
  criticalLock: z.boolean().default(true),
  /** Off: warnings still go out, but a person decides about every suspension. */
  automatic: z.boolean().default(true),
  /** People may appeal from the app and the suspension screen. */
  appeals: z.boolean().default(true),
  /** A warning stays open until the person presses Acknowledge; the time is kept. */
  acknowledge: z.boolean().default(true),
  /** How the warning looks. People who asked their device for less motion never see it move. */
  warningStyle: z.enum(['strong', 'calm']).default('strong'),
});
export type SafetyEnforcement = z.output<typeof SafetyEnforcementSchema>;

const EmailAddress = z.string().trim().toLowerCase().email().max(254);
export const SafetyNoticesSchema = z.object({
  /** Shown to suspended people; null = the platform's support email. */
  supportEmail: EmailAddress.nullable().default(null),
  /** Every Console operator who may lift suspensions gets the alerts. */
  notifyOperators: z.boolean().default(true),
  /** More addresses for the alerts, such as a safety team inbox. */
  recipients: z.array(EmailAddress).max(20).default([]),
  /** Also email people their first warning. */
  warningEmail: z.boolean().default(true),
});
export type SafetyNotices = z.output<typeof SafetyNoticesSchema>;

/** The words on the warning and the suspension screen (Console → Enforcement settings). */
export const SafetyWordingSchema = z.object({
  warningTitle: z.string().trim().min(3).max(80).default('Content Safety Warning!'),
  warningText: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'Your message appears to contain language or material that may violate SampConnect’s communication guidelines. Your message has not been delivered. Please review and modify your content before sending.',
    ),
  /** Warning 1, 2, 3…; the last one is also used for any further warning. */
  stages: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(80),
        text: z.string().trim().min(10).max(700),
      }),
    )
    .min(1)
    .max(10)
    .default(() => [
      {
        title: 'First Safety Warning!',
        text: 'Your message appears to contain language or material that may violate SampConnect’s communication guidelines. It has not been delivered. Please review and change it before sending. Repeating this can suspend your account.',
      },
      {
        title: 'Second Safety Warning!',
        text: 'This is your second official warning. The behaviour has continued after the first one. Stop it now, or your account will be suspended.',
      },
      {
        title: 'Final Safety Warning!',
        text: 'This is your FINAL WARNING. You have broken SampConnect’s Community Safety Guidelines again after two official warnings. The next violation suspends your account automatically.',
      },
    ]),
  suspendedTitle: z.string().trim().min(3).max(80).default('Account temporarily suspended'),
  suspendedText: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'Your account has been suspended on every device for repeated violations of SampConnect’s Community Safety Guidelines. Your chats and files are kept.',
    ),
  repeatTitle: z.string().trim().min(3).max(80).default('Second account suspension'),
  repeatText: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'Your account is suspended again because the violations continued after the first suspension. Any further violation can disable it permanently.',
    ),
  disabledTitle: z.string().trim().min(3).max(80).default('Account disabled'),
  disabledText: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'Your account is disabled because the violations continued after two suspensions. A Console Admin makes the final decision. Your chats and files are kept.',
    ),
  appealHelp: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'If you think this is a mistake, tell us what happened and add screenshots. A Console Admin reads every appeal.',
    ),
});
export type SafetyWording = z.output<typeof SafetyWordingSchema>;

/** Pictures, videos, voice and documents (docs/safety.md → Pictures and videos). */
export const SafetyMediaSchema = z.object({
  enabled: z.boolean().default(true),
  /** Read words inside pictures and video frames. */
  readText: z.boolean().default(true),
  /** Tesseract language packs, such as `eng` and `hin`; ones the server lacks are skipped. */
  languages: z
    .array(z.string().regex(/^[A-Za-z_]{3,12}$/))
    .min(1)
    .max(8)
    .default(['eng', 'hin']),
  /** A frame of a video every this many seconds, and never more than `maxFrames`. */
  frameSeconds: z.number().int().min(1).max(120).default(5),
  maxFrames: z.number().int().min(1).max(200).default(24),
  /** Listen to voice messages and videos when a speech-to-text server is set. */
  speech: z.boolean().default(true),
  /** Read text files, Word, Excel, PowerPoint and PDF. */
  documents: z.boolean().default(true),
  /**
   * Hold pictures that are mostly skin-coloured. Only a rough guess: it misses things, also holds
   * harmless ones, and never counts against anyone by itself.
   */
  skinHold: z.boolean().default(true),
  skinPercent: z.number().int().min(30).max(95).default(70),
  /** Hold what could not be checked at all (tools missing, damaged file) instead of letting it through. */
  holdUnchecked: z.boolean().default(false),
});
export type SafetyMedia = z.output<typeof SafetyMediaSchema>;

/** The look of a protection notice. `auto` picks one by what was hidden. */
export const SAFETY_NOTICE_LOOKS = ['shield', 'alert', 'card', 'glass', 'scan'] as const;
export type SafetyNoticeLook = (typeof SAFETY_NOTICE_LOOKS)[number];
export const SAFETY_NOTICE_LOOK_LABELS: Record<SafetyNoticeLook, string> = {
  shield: 'Shield',
  alert: 'Security alert',
  card: 'Floating card',
  glass: 'Glass',
  scan: 'Scanning',
};

/** What other people see of a restricted account (docs/safety.md → Suspended by SampConnect). */
export const AccountVisibilitySchema = z.object({
  enabled: z.boolean().default(true),
  /** Tell the people who recently wrote with the person, when it starts and when it ends. */
  notify: z.boolean().default(true),
  /** "Recently" in days. */
  days: z.number().int().min(1).max(365).default(90),
  /** How long "Restriction lifted" stays, for the people who were told. */
  liftedDays: z.number().int().min(0).max(60).default(7),
});

/** What the people a hidden message was meant for are told (docs/safety.md → Your Safety Matters). */
export const SafetyProtectionSchema = z.object({
  enabled: z.boolean().default(true),
  title: z.string().trim().min(3).max(80).default('Your Safety Matters!'),
  text: z
    .string()
    .trim()
    .min(10)
    .max(500)
    .default(
      'A user has attempted to send you content that may violate SampConnect’s safety and communication guidelines. For your protection, this content has been automatically hidden and has not been displayed.',
    ),
  look: z.enum(['auto', ...SAFETY_NOTICE_LOOKS]).default('auto'),
  /** Larger groups and channels: nobody is told one by one, moderators still see it. */
  maxRecipients: z.number().int().min(1).max(1000).default(200),
  /** More attempts by the same person in the same chat within this time join the first notice. */
  repeatMinutes: z.number().int().min(1).max(1440).default(10),
  /** This many attempts against one person within `targetingDays` tell the moderators. */
  targetingCount: z.number().int().min(2).max(50).default(3),
  targetingDays: z.number().int().min(1).max(365).default(30),
  /** People may also tell the admins of the group it happened in. */
  groupAdmins: z.boolean().default(true),
});
export type SafetyProtection = z.output<typeof SafetyProtectionSchema>;

/** What others get instead of the file. Missing = nothing is wrong with it. */
export type SafetyScreen = 'checking' | 'held' | 'blocked';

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
  enforcement: SafetyEnforcementSchema.default(() => SafetyEnforcementSchema.parse({})),
  media: SafetyMediaSchema.default(() => SafetyMediaSchema.parse({})),
  notices: SafetyNoticesSchema.default(() => SafetyNoticesSchema.parse({})),
  wording: SafetyWordingSchema.default(() => SafetyWordingSchema.parse({})),
  protection: SafetyProtectionSchema.default(() => SafetyProtectionSchema.parse({})),
  visibility: AccountVisibilitySchema.default(() => AccountVisibilitySchema.parse({})),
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
  /** Several harmless-looking messages that add up. Only ever opens a case for a person. */
  conversation: z
    .object({
      enabled: z.boolean().default(true),
      messages: z.number().int().min(2).max(20).default(6),
      windowMinutes: z.number().int().min(1).max(120).default(10),
      /** This many direct messages in an hour without an answer (0 = never). */
      unanswered: z.number().int().min(0).max(500).default(30),
    })
    .default(() => ({ enabled: true, messages: 6, windowMinutes: 10, unanswered: 30 })),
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

/** How a block lands on the person: what the warning says and how strong it looks. */
export const SAFETY_BLOCK_KINDS = [
  /** Not certain: reword it. Nothing is counted. */
  'reword',
  /** Not certain and serious: a person looks before it can be sent. Nothing is counted. */
  'held',
  /** Against the rules, but mild: blocked, not counted yet. */
  'mild',
  /** Counted. The warning. */
  'strike',
  /** Counted, and the account is locked now. */
  'suspended',
] as const;
export type SafetyBlockKind = (typeof SAFETY_BLOCK_KINDS)[number];

/** `details.safety` of a CONTENT_BLOCKED error. Clients show the warning and offer to edit. */
export interface SafetyBlockDetails {
  safety: {
    kind: SafetyBlockKind;
    category: SafetyCategory;
    severity: SafetySeverity;
    surface: SafetySurface;
    /** A case number when a person will review it. */
    caseNo: string | null;
    /** What happened to the account because of this, if anything. */
    standing: SafetyStanding['status'];
    restriction: SafetyRestriction | null;
    /** Counted violations so far, and warnings left before a suspension. */
    strikes: number;
    warningsLeft: number;
    /** How long the next counted violation suspends the account; null = until reviewed. */
    nextSuspendHours: number | null;
    /** With `strike`: which warning this is, and the id to acknowledge it with. */
    warning?: { id: string; number: number; of: number; mustAcknowledge: boolean };
    style?: SafetyEnforcement['warningStyle'];
    title: string;
    text: string;
    supportEmail: string | null;
    /** With `suspended`: opens the appeal page for this account and nothing else. */
    appealToken?: string;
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
              : surface === 'media' || surface === 'file'
                ? 'This file wasn’t shared'
                : ['work', 'event', 'games', 'other'].includes(surface)
                  ? 'This wasn’t saved'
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
  banned: 'Permanently disabled',
  under_review: 'Under administrative review',
  appeal_pending: 'Appeal pending',
  reactivated: 'Reactivated',
};

export interface SafetyRestriction {
  kind: 'publishing' | 'messaging' | 'suspended' | 'banned';
  /** null = until a Console Admin decides. */
  until: string | null;
  /** Stays locked after `until` too, until a Console Admin approves. */
  needsApproval?: boolean;
}

/** GET /v1/safety/me — your own standing, and why. Never shows anyone else’s content. */
export interface SafetyStanding {
  status: SafetyAccountStatus;
  /** Counted violations in the current window. */
  points: number;
  /** The count that suspends the account; null when the next one already does. */
  nextLevelAt: number | null;
  warningsLeft: number;
  restrictions: SafetyRestriction[];
  violations: {
    at: string;
    category: SafetyCategory;
    severity: SafetySeverity;
    surface: SafetySurface;
    points: number;
    action: string;
    caseNo: string | null;
    /** Which warning it was, and when the person pressed Acknowledge. */
    warning?: number | null;
    acknowledgedAt?: string | null;
    id?: string;
    /** A reviewer took it back: it no longer counts. */
    dismissed?: boolean;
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
  category?: SafetyCategory | null;
  /** When the person proved it is their account: opens the appeal page and nothing else. */
  appealToken?: string;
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
      return r.needsApproval || !r.until
        ? 'This account is suspended until a Console Admin approves it.'
        : `This account is suspended${until} for breaking SampConnect’s rules.`;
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

/** `held`: waiting to be allowed or refused. `suspension`: opened with every suspension. */
export const SAFETY_CASE_SOURCES = [
  'auto',
  'report',
  'escalation',
  'ban_review',
  'support',
  'held',
  'suspension',
  /** The same person again and again against one other person. */
  'targeting',
] as const;
export type SafetyCaseSource = (typeof SAFETY_CASE_SOURCES)[number];

export interface SafetyCaseSummary {
  caseId: string;
  caseNo: string;
  source: SafetyCaseSource;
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
  /** The file itself can be opened by a reviewer (recorded). `state` is what others see now. */
  media: {
    type: string;
    name: string;
    why: string;
    state: SafetyScreen | null;
    kept: boolean;
  } | null;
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
  source: z.enum(SAFETY_CASE_SOURCES).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export interface SafetyCasePage {
  items: SafetyCaseSummary[];
  total: number;
  page: number;
  pageSize: number;
}

/** Actions on an account. `ban`, `lift` and `reactivate` need `safety.ban` (Console Admin). */
export const SAFETY_ACCOUNT_ACTIONS = [
  'dismiss',
  'approve_content',
  'warn',
  'restrict_publishing',
  'restrict_messaging',
  'suspend',
  /** Locked while the Console looks into it; shown as "Under security review". */
  'review',
  'ban',
  'lift',
  'reactivate',
  'reset_strikes',
  'dismiss_violation',
  /** Which reason, if any, other people may read. */
  'disclose',
  'note',
  'block_file',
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
  /** Required for suspend, ban, lift and reactivate: the review that justifies it. */
  note: z.string().trim().max(1000).default(''),
  /** With lift or reactivate: it was a mistake, so the violations behind it no longer count. */
  clearRecord: z.boolean().default(false),
  /** With dismiss_violation. */
  violationId: z.string().max(64).optional(),
  /** With suspend: until further notice, so only the Console ends it. */
  noEnd: z.boolean().default(false),
  /**
   * With suspend or review: why, as the person reads it. With disclose: the general reason other
   * people may read, or null for none.
   */
  category: z.enum(SAFETY_CATEGORIES).nullable().optional(),
  /** Tell the people who recently wrote with this person. Unset: the setting decides. */
  notify: z.boolean().optional(),
});
export type SafetyActionRequest = z.input<typeof SafetyActionSchema>;

/** POST …/accounts/:tenantId/:userId/announcement: the wider announcement, never automatic. */
export const SafetyAnnouncementSchema = z.object({
  text: z.string().trim().min(10).max(500),
  audience: z.enum(['workspace', 'everyone']),
  days: z.number().int().min(1).max(30).default(3),
});
export type SafetyAnnouncementRequest = z.input<typeof SafetyAnnouncementSchema>;

/** Why and until when an account is locked. */
export interface SafetyLockView {
  kind: 'suspension' | 'critical' | 'manual' | 'review';
  at: string;
  /** Null = no end date: the Console decides. */
  until: string | null;
  needsApproval: boolean;
  category: SafetyCategory;
  caseNo: string | null;
  by: string;
}

export interface SafetyAccountRow {
  person: SafetyPerson;
  department: string | null;
  points: number;
  restrictions: SafetyRestriction[];
  violations: number;
  lastViolationAt: string | null;
  bannedAt: string | null;
  bannedBy: string | null;
  openCases: number;
  suspensions: number;
  lock: SafetyLockView | null;
  /** What other people see, and the reason they may read. */
  shown: AccountStatusCard | null;
}
export const SafetyAccountQuerySchema = z.object({
  /**
   * `locked`: suspended now. `due`: waits for a Console Admin (no end date, or the time is up).
   * `ending`: opens within 24 hours. `repeat`: suspended more than once.
   */
  status: z
    .enum([
      ...SAFETY_ACCOUNT_STATUSES,
      'locked',
      'due',
      'extended',
      'strikes',
      'ending',
      'repeat',
      'all',
    ])
    .default('all'),
  /** Name, email, user ID, workspace or department. Also finds people without any violation. */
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

export const SAFETY_APPEAL_STATUSES = [
  'submitted',
  'under_review',
  'info_required',
  'approved',
  'rejected',
  'closed',
] as const;
export type SafetyAppealStatus = (typeof SAFETY_APPEAL_STATUSES)[number];
export const SAFETY_APPEAL_STATUS_LABELS: Record<SafetyAppealStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  info_required: 'Additional information required',
  approved: 'Approved',
  rejected: 'Rejected',
  closed: 'Closed',
};
/** Still waiting for someone. */
export const SAFETY_APPEAL_OPEN: SafetyAppealStatus[] = [
  'submitted',
  'under_review',
  'info_required',
];

export const SAFETY_APPEAL_MAX_FILES = 5;
export const SAFETY_APPEAL_FILE_BYTES = 10 * 1024 * 1024;
export const SAFETY_APPEAL_FILE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;
export interface SafetyAppealFile {
  fileId: string;
  name: string;
  type: string;
  size: number;
}
export interface SafetyAppealMessage {
  at: string;
  from: 'person' | 'console';
  text: string;
  files: SafetyAppealFile[];
}

export interface SafetyAppealView {
  appealId: string;
  appealNo: string;
  caseNo: string | null;
  status: SafetyAppealStatus;
  message: string;
  /** Everything said since, oldest first (the first entry is `message`). */
  thread: SafetyAppealMessage[];
  decisionNote: string;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
}
export interface SafetyAppealRow extends SafetyAppealView {
  person: SafetyPerson | null;
  enforcement: SafetyAccountStatus;
  category: SafetyCategory | null;
  decidedBy: string | null;
}
export const SafetyAppealDecisionSchema = z.object({
  /** `review` and `ask` keep it open; `accept` gives the account back. */
  decision: z.enum(['review', 'ask', 'accept', 'reject', 'close']),
  /** The person reads this. Needed for everything except `review`. */
  note: z.string().trim().max(1000).default(''),
  /** With `accept`: it was a mistake, so the violations behind it no longer count. */
  clearRecord: z.boolean().default(false),
});
export type SafetyAppealDecision = z.input<typeof SafetyAppealDecisionSchema>;

/** Sent from the appeal page: a new appeal, or an answer to an open one. */
export const SafetyPortalMessageSchema = z.object({
  message: z.string().trim().min(10).max(3000),
  fileIds: z.array(z.string().max(64)).max(SAFETY_APPEAL_MAX_FILES).default([]),
});

/** The appeal page of a locked account. Nothing else of the account opens with its token. */
export interface SafetyPortal {
  /** `active`: the account works again. */
  state: 'suspended' | 'banned' | 'active';
  name: string;
  /** Partly hidden. */
  email: string;
  category: SafetyCategory | null;
  caseNo: string | null;
  since: string | null;
  until: string | null;
  needsApproval: boolean;
  title: string;
  text: string;
  appealHelp: string;
  supportEmail: string | null;
  canAppeal: boolean;
  appeals: SafetyAppealView[];
}

// ─── history and reports ────────────────────────────────────────────────────

export const SafetyRangeSchema = z.object({
  /** Days, inclusive (YYYY-MM-DD). The last 30 days when left out. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  category: z.enum(SAFETY_CATEGORIES).optional(),
  language: z.enum(SAFETY_LANGUAGES).optional(),
  surface: z.enum(SAFETY_SURFACES).optional(),
  severity: z.coerce.number().int().min(1).max(5).optional(),
  /** One workspace. */
  workspace: z.string().trim().max(64).optional(),
  /** The account of the person now. */
  status: z.enum(SAFETY_ACCOUNT_STATUSES).optional(),
});
export const SafetyViolationQuerySchema = SafetyRangeSchema.extend({
  /** `strike` counted, `blocked` all that was stopped, `excused` delivered in context. */
  kind: z.enum(['all', 'strike', 'blocked', 'held', 'excused', 'reported']).default('all'),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export interface SafetyViolationRow {
  id: string;
  at: string;
  person: SafetyPerson;
  category: SafetyCategory;
  severity: SafetySeverity;
  surface: SafetySurface;
  language: SafetyLanguage | null;
  strike: boolean;
  action: string;
  caseNo: string | null;
  /** What was written can still be opened (recorded). */
  evidenceKept: boolean;
}
export interface SafetyViolationPage {
  items: SafetyViolationRow[];
  total: number;
  page: number;
  pageSize: number;
}

/** Console → Trust & Safety → Safety reports, for one date range. */
export interface SafetyReport {
  from: string;
  to: string;
  totals: {
    violations: number;
    strikes: number;
    held: number;
    excused: number;
    critical: number;
    /** People with at least one counted violation. */
    firstWarnings: number;
    suspensions: number;
    reinstated: number;
    permanent: number;
    appeals: number;
    appealsApproved: number;
    appealsRejected: number;
    /** Hidden before anyone saw it: pictures, videos, voice messages and documents. */
    images: number;
    videos: number;
    audio: number;
    documents: number;
    /** People who were told that something meant for them was hidden. */
    protectedPeople: number;
    reportedPeople: number;
    /** Personal blocks people made. Never a decision of SampConnect. */
    personalBlocks: number;
    pendingCases: number;
  };
  byWorkspace: { tenantId: string; name: string; count: number }[];
  daily: { day: string; blocked: number; strikes: number; suspensions: number }[];
  byCategory: { category: SafetyCategory; count: number }[];
  byLanguage: { language: SafetyLanguage; count: number }[];
  bySurface: { surface: SafetySurface; count: number }[];
  bySeverity: { severity: SafetySeverity; count: number }[];
  repeatOffenders: { person: SafetyPerson; strikes: number; suspensions: number }[];
}

/** A safety email and whether it left (Console → Security notifications). */
export interface SafetyNotificationRow {
  id: string;
  at: string;
  category: string;
  to: string;
  subject: string;
  status: string;
  failureReason: string | null;
}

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
  /** Locked accounts by kind; `due`: the time is up and a Console Admin has to approve. */
  locks: { active: number; first: number; extended: number; due: number; permanent: number };
  /** Held messages and files waiting for someone. */
  held: number;
  people: {
    total: number;
    /** With one or more warnings that count now. */
    warned: number;
    /** Suspended more than once. */
    repeat: number;
    /** Suspensions that open within 24 hours. */
    endingSoon: number;
    violations7Days: number;
    reports: number;
  };
  /** What the server can check in pictures, videos and documents. */
  media: { languages: string[]; video: boolean; pdf: boolean };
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
  /** `released`: a held message was allowed, so sending it again works. */
  kind: 'standing' | 'support' | 'released' | 'blocked' | 'notice' | 'privacy' | 'statuses';
  /**
   * `notice`: something meant for you was hidden, or a notice changed. `privacy`: your blocked
   * people or your privacy settings changed on another device. `statuses`: an account you know was
   * suspended or given back (account-status.ts).
   */
  /** `support`, `released` and `blocked`: the words to show. */
  message?: string;
  /** `blocked`: a file was refused after its upload; the same details as a blocked message. */
  details?: unknown;
}

// ─── Your Safety Matters: the people it was meant for ───────────────────────

export const SAFETY_NOTICE_ACTIONS = ['dismiss', 'block', 'report', 'block_report'] as const;
export type SafetyNoticeAction = (typeof SAFETY_NOTICE_ACTIONS)[number];

/** Kind of content that was hidden. Never the content, its name or a preview. */
export const SAFETY_HIDDEN_KINDS = ['text', 'image', 'video', 'audio', 'file'] as const;
export type SafetyHiddenKind = (typeof SAFETY_HIDDEN_KINDS)[number];
export const SAFETY_HIDDEN_LABELS: Record<SafetyHiddenKind, string> = {
  text: 'Message',
  image: 'Picture',
  video: 'Video',
  audio: 'Voice message',
  file: 'File',
};

export interface SafetyNotice {
  id: string;
  /** Quoted in reports; the same for everyone it was meant for. */
  reference: string;
  at: string;
  sender: { userId: string; name: string; avatarUrl: string | null };
  /** The group or channel, or null for a direct chat or a comment. */
  group: { conversationId: string; name: string } | null;
  surface: SafetySurface;
  category: SafetyCategory;
  severity: SafetySeverity;
  hidden: SafetyHiddenKind;
  /** Attempts so far in this chat. */
  count: number;
  /** The same person has done this to you before. */
  repeated: boolean;
  look: SafetyNoticeLook;
  title: string;
  text: string;
  state: 'new' | 'seen';
  blocked: boolean;
  reported: boolean;
  canTellAdmins: boolean;
}

export const SafetyNoticeActionSchema = z.object({
  action: z.enum(SAFETY_NOTICE_ACTIONS),
  reason: z.enum(SAFETY_REPORT_REASONS).optional(),
  details: z.string().trim().max(2000).default(''),
  /** Also tell the admins of the group. They never learn who told them. */
  tellAdmins: z.boolean().default(false),
});
export type SafetyNoticeActionRequest = z.input<typeof SafetyNoticeActionSchema>;
export interface SafetyNoticeResult {
  notice: SafetyNotice;
  caseNo: string | null;
}

/** The report reason that fits what was found, chosen beforehand in the form. */
export function reportReasonFor(category: SafetyCategory): SafetyReportReason {
  if (category === 'privacy') return 'privacy';
  if (category === 'profanity') return 'harassment';
  if (category === 'non_consensual_intimate') return 'nudity';
  return SAFETY_REPORT_REASONS.find((r) => REPORT_REASON_CATEGORY[r] === category) ?? 'other';
}

/** A personal block: only this person's own choice, never a suspension by SampConnect. */
export interface SafetyBlockedPerson {
  userId: string;
  /** The same person at work and in the personal network. */
  ids: string[];
  name: string;
  avatarUrl: string | null;
  title: string | null;
  at: string;
}

/** What the person who reported sees. Never what was decided about someone else's account. */
export const SAFETY_MY_REPORT_STATES = ['received', 'checking', 'closed'] as const;
export interface SafetyMyReport {
  caseNo: string;
  at: string;
  category: SafetyCategory;
  about: { userId: string; name: string } | null;
  state: (typeof SAFETY_MY_REPORT_STATES)[number];
}

export const SAFETY_WHO = ['everyone', 'known'] as const;
export type SafetyWho = (typeof SAFETY_WHO)[number];
/**
 * My Safety & Privacy. `known`: you have written to them, you are connected or follow them, or
 * they are one of your favourites; in an organization its owner and admins always count.
 */
export const SafetyPrivacySchema = z.object({
  messagesFrom: z.enum(SAFETY_WHO).default('everyone'),
  filesFrom: z.enum(SAFETY_WHO).default('everyone'),
  callsFrom: z.enum(SAFETY_WHO).default('everyone'),
  groupsFrom: z.enum(SAFETY_WHO).default('everyone'),
  /** A notification on your devices when something was hidden. The notice in the app always shows. */
  noticePush: z.boolean().default(true),
  /** Moving pictures in safety notices. */
  animations: z.boolean().default(true),
});
export type SafetyPrivacy = z.output<typeof SafetyPrivacySchema>;
export const SafetyPrivacyPatchSchema = z.object({
  messagesFrom: z.enum(SAFETY_WHO).optional(),
  filesFrom: z.enum(SAFETY_WHO).optional(),
  callsFrom: z.enum(SAFETY_WHO).optional(),
  groupsFrom: z.enum(SAFETY_WHO).optional(),
  noticePush: z.boolean().optional(),
  animations: z.boolean().optional(),
});

/** Everything on My Safety & Privacy in one answer. */
export interface MySafety {
  notices: SafetyNotice[];
  blocked: SafetyBlockedPerson[];
  reports: SafetyMyReport[];
  privacy: SafetyPrivacy;
}
