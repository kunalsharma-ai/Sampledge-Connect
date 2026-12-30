import { findLinks } from './links.js';
import { z } from 'zod';

/**
 * Malware and link protection (docs/security.md). Every file and every link is checked by the
 * server before anybody else can get it. This file holds what the server, the web app and the
 * phone share: risk levels, the words people read, the policy and the incident records.
 *
 * It is a layer of its own. What people write, show and say is checked by Platform safety
 * (safety.ts); a file has to pass both.
 */

export const SECURITY_LEVELS = [
  /** Nothing found. Never "100% safe". */
  'safe',
  /** Needs attention: a warning first, then the sender decides. */
  'low',
  /** Held until a security admin has looked. */
  'suspicious',
  /** Blocked. */
  'high',
  /** Malware. Quarantined at once; nobody can release it. */
  'critical',
  /** Not finished yet: not delivered. */
  'pending',
  /** Couldn't be checked: not delivered until the policy or an admin allows it. */
  'unverified',
] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

export const SECURITY_LEVEL_INFO: Record<SecurityLevel, { label: string; action: string }> = {
  safe: { label: 'No threats found', action: 'Delivered' },
  low: { label: 'Low risk', action: 'Warning shown' },
  suspicious: { label: 'Suspicious', action: 'Held for a security check' },
  high: { label: 'High risk', action: 'Blocked' },
  critical: { label: 'Critical', action: 'Quarantined' },
  pending: { label: 'Check running', action: 'Not delivered yet' },
  unverified: { label: 'Unverified', action: 'Held: security scan required' },
};

const RANK: Record<SecurityLevel, number> = {
  safe: 0,
  low: 1,
  pending: 2,
  unverified: 3,
  suspicious: 4,
  high: 5,
  critical: 6,
};
export const worseLevel = (a: SecurityLevel, b: SecurityLevel): SecurityLevel =>
  RANK[a] >= RANK[b] ? a : b;

export const THREAT_CATEGORIES = [
  'malware',
  'program',
  'macro',
  'script',
  'disguised',
  'archive',
  'unreadable',
  'phishing',
  'bad_link',
  'link_risk',
] as const;
export type ThreatCategory = (typeof THREAT_CATEGORIES)[number];
export const THREAT_CATEGORY_LABELS: Record<ThreatCategory, string> = {
  malware: 'Virus or malware',
  program: 'Program or installer',
  macro: 'Office macro',
  script: 'Script or active content',
  disguised: 'Disguised file',
  archive: 'Dangerous archive',
  unreadable: 'Could not be checked',
  phishing: 'Phishing or fake login',
  bad_link: 'Dangerous link',
  link_risk: 'Link that needs care',
};

/**
 * What was found. The person sees `text`: true, and without details that would help someone get
 * around the check. Security admins also see the code.
 */
export const SECURITY_FINDINGS = {
  // files
  malware: { category: 'malware', text: 'A virus scan found malware in it.' },
  known_bad: { category: 'malware', text: 'It is a file that was already confirmed as dangerous.' },
  scanner_suspicious: { category: 'malware', text: 'The virus scanner found it suspicious.' },
  program: { category: 'program', text: 'It is a program or installer, or it contains one.' },
  shortcut: { category: 'program', text: 'It is a shortcut that can start other programs.' },
  disk_image: { category: 'program', text: 'It is a disk image, which can hide programs.' },
  disguised: { category: 'disguised', text: 'Its content is not what its name says.' },
  mismatch: { category: 'disguised', text: 'Its content and its file type don’t match.' },
  hidden_content: { category: 'disguised', text: 'Something else is hidden inside it.' },
  macro: { category: 'macro', text: 'It contains macros, which can run commands when opened.' },
  macro_dangerous: {
    category: 'macro',
    text: 'It contains macros that start by themselves and run commands.',
  },
  active_content: { category: 'script', text: 'It contains scripts or active content.' },
  dangerous_script: {
    category: 'script',
    text: 'It contains a script that can download or start something.',
  },
  remote_content: {
    category: 'script',
    text: 'It loads content from another address when opened.',
  },
  exploit: { category: 'script', text: 'It is built in a way known from attacks.' },
  script_file: { category: 'script', text: 'It contains script files that can run on a computer.' },
  bomb: { category: 'archive', text: 'It unpacks to an extreme size or number of files.' },
  nested: { category: 'archive', text: 'It has too many archives inside each other.' },
  password: {
    category: 'unreadable',
    text: 'It is locked with a password, so it can’t be checked.',
  },
  damaged: { category: 'unreadable', text: 'It is damaged or not a real file of its type.' },
  unknown_type: {
    category: 'unreadable',
    text: 'Its file type is unknown, so it can’t be checked.',
  },
  too_big: { category: 'unreadable', text: 'It is too big to be checked completely.' },
  not_checked: { category: 'unreadable', text: 'The security check could not be finished.' },
  bad_link_inside: { category: 'bad_link', text: 'It contains a dangerous link.' },
  bad_qr: { category: 'bad_link', text: 'It contains a QR code with a dangerous link.' },
  // links
  blocklisted: { category: 'bad_link', text: 'The address is on a list of dangerous websites.' },
  reputation: {
    category: 'bad_link',
    text: 'A security service reports this website as dangerous.',
  },
  fake_login: {
    category: 'phishing',
    text: 'It opens a sign-in page that pretends to be another company.',
  },
  lookalike: { category: 'phishing', text: 'The address imitates a well-known website.' },
  hidden_address: { category: 'phishing', text: 'The address hides where it really goes.' },
  script_link: { category: 'bad_link', text: 'The link runs code instead of opening a website.' },
  download: { category: 'bad_link', text: 'The link downloads a program.' },
  raw_ip: { category: 'link_risk', text: 'It uses a number instead of a website name.' },
  many_redirects: { category: 'link_risk', text: 'It jumps through many addresses.' },
  private_redirect: { category: 'bad_link', text: 'It leads into a private network.' },
  insecure_login: {
    category: 'phishing',
    text: 'It asks for a password without a secure connection.',
  },
  login_elsewhere: {
    category: 'phishing',
    text: 'It asks for a password and sends it to a different website.',
  },
  shortened: { category: 'link_risk', text: 'It is a short link that hides the real address.' },
  new_domain: { category: 'link_risk', text: 'The website was registered only a short time ago.' },
  risky_words: {
    category: 'link_risk',
    text: 'The address looks like the ones used to steal passwords.',
  },
  unreachable: { category: 'link_risk', text: 'The website could not be opened for a check.' },
  // people
  reported: { category: 'link_risk', text: 'Someone reported it as suspicious.' },
} as const satisfies Record<string, { category: ThreatCategory; text: string }>;
export type SecurityFindingCode = keyof typeof SECURITY_FINDINGS;

// ─── the warning ────────────────────────────────────────────────────────────

/** `details.security` of a SECURITY_BLOCKED or SCAN_PENDING error: everything the pop-up shows. */
export interface SecurityNotice {
  subject: 'file' | 'link';
  /** `members`: no danger was found; it may not be sent between members (docs/safety.md). */
  rule?: 'members';
  level: Exclude<SecurityLevel, 'safe'>;
  title: string;
  text: string;
  /** File name or address. */
  item: string;
  /** Where a link really ends up, when that is somewhere else. */
  destination: string | null;
  reasons: string[];
  advice: string;
  /** Incident number, e.g. SEC-7K2M9Q. */
  ref: string | null;
  /** Low risk only: POST /v1/security/acknowledge with this, then send again. */
  ackToken: string | null;
}
export interface SecurityBlockDetails {
  security: SecurityNotice;
}
export function isSecurityBlock(details: unknown): details is SecurityBlockDetails {
  return !!(details as { security?: { level?: unknown } } | null)?.security?.level;
}

const HEADLINES: Record<
  'file' | 'link',
  Partial<Record<SecurityLevel, { title: string; text: string; advice: string }>>
> = {
  link: {
    low: {
      title: 'Check this link first',
      text: 'This link needs a second look before you send it.',
      advice: 'Make sure you know the website. If you are not sure, remove the link.',
    },
    suspicious: {
      title: 'Security alert: suspicious link',
      text: 'This link appears suspicious and may expose accounts or devices to phishing, malware or unauthorized access. It was not sent.',
      advice: 'Remove the link, or wait until a security admin has checked it.',
    },
    high: {
      title: 'Security alert: dangerous link blocked',
      text: 'This link can expose accounts or devices to phishing, malware or unauthorized access. It was not sent.',
      advice: 'Remove the link. Don’t open it yourself.',
    },
  },
  file: {
    low: {
      title: 'Check this file first',
      text: 'This file needs a second look before you send it.',
      advice: 'Send it only if you know where it comes from.',
    },
    suspicious: {
      title: 'Security warning: file held',
      text: 'This file contains potentially dangerous content that may expose the recipient’s device or organization to security risks. It was not sent.',
      advice: 'Wait until a security admin has checked it, or send a clean copy, such as a PDF.',
    },
    high: {
      title: 'Security warning: file blocked',
      text: 'This file contains dangerous content that may expose the recipient’s device or organization to security risks. It was not sent.',
      advice: 'Remove the file. If it is yours, save it again without the dangerous part.',
    },
    critical: {
      title: 'Security warning: malware stopped',
      text: 'This file contains malware. It was locked in quarantine and nobody received it.',
      advice: 'Delete the file from your device and run a virus scan there.',
    },
    unverified: {
      title: 'Security verification needed',
      text: 'We could not complete the security analysis of this file. It will not be delivered until it is verified.',
      advice: 'Remove the password or send another format. A security admin can also check it.',
    },
    pending: {
      title: 'Security verification pending',
      text: 'The security analysis of this file is not finished. It will not be delivered until it is.',
      advice: 'You don’t need to do anything. It continues by itself.',
    },
  },
};

export function securityWords(subject: 'file' | 'link', level: SecurityLevel) {
  return HEADLINES[subject][level] ?? HEADLINES[subject].high!;
}

// ─── policy ─────────────────────────────────────────────────────────────────

/** What happens with something that is risky but not certainly bad. */
export const SECURITY_ACTIONS = ['allow', 'warn', 'hold', 'block'] as const;
export type SecurityAction = (typeof SECURITY_ACTIONS)[number];
export const SECURITY_ACTION_LABELS: Record<SecurityAction, string> = {
  allow: 'Allow',
  warn: 'Warn the sender',
  hold: 'Hold for a security admin',
  block: 'Block',
};
const Action = z.enum(SECURITY_ACTIONS);
export const actionLevel = (a: SecurityAction, held: 'suspicious' | 'unverified'): SecurityLevel =>
  a === 'allow' ? 'safe' : a === 'warn' ? 'low' : a === 'hold' ? held : 'high';

/** The rules both the platform and a workspace can set. A workspace can only be stricter. */
export const SECURITY_RULES = {
  macros: { label: 'Office files with macros', default: 'hold' },
  passwords: { label: 'Files locked with a password', default: 'hold' },
  unknown: { label: 'Unknown file types', default: 'hold' },
  damaged: { label: 'Damaged files, or not what their type says', default: 'hold' },
  scripts: { label: 'Archives with script files', default: 'hold' },
  webPages: { label: 'Web pages sent as files (HTML)', default: 'warn' },
  shortLinks: { label: 'Short links', default: 'warn' },
  unreachable: { label: 'Links that can’t be opened for a check', default: 'warn' },
  newDomains: { label: 'Newly registered websites', default: 'hold' },
} as const satisfies Record<string, { label: string; default: SecurityAction }>;
export type SecurityRule = keyof typeof SECURITY_RULES;
const ruleKeys = Object.keys(SECURITY_RULES) as [SecurityRule, ...SecurityRule[]];

const Domain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) =>
    s
      .replace(/^[a-z]+:\/\//, '')
      .replace(/[/?#].*$/, '')
      .replace(/^\*?\./, ''),
  )
  .pipe(
    z
      .string()
      .regex(/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/, 'Use a website name like example.com')
      .max(253),
  );
const Extension = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => s.replace(/^\.+/, ''))
  .pipe(z.string().regex(/^[a-z0-9]{1,12}$/, 'Use extensions like "sav" or "psd"'));
const Rules = z.object(
  Object.fromEntries(ruleKeys.map((k) => [k, Action.default(SECURITY_RULES[k].default)])) as Record<
    SecurityRule,
    z.ZodDefault<typeof Action>
  >,
);

export const SecurityFeedSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** A text file with one address or website per line. Downloaded; nothing is sent to it. */
  url: z.url().startsWith('https://').max(500),
  enabled: z.boolean().default(true),
});

export const SecurityPolicySchema = z.object({
  rules: Rules.prefault({}),
  /** Unknown file types that are fine here (still scanned for viruses). */
  trustedExtensions: z.array(Extension).max(100).default([]),
  blockedDomains: z.array(Domain).max(5000).default([]),
  /** Not warned about. Never overrules a list of dangerous websites. */
  trustedDomains: z.array(Domain).max(2000).default([]),
  feeds: z.array(SecurityFeedSchema).max(10).default([]),
  antivirus: z
    .object({
      host: z.string().trim().max(253).default('clamav'),
      port: z.number().int().min(1).max(65535).default(3310),
    })
    .prefault({}),
  limits: z
    .object({
      /** Archives inside archives. */
      depth: z.number().int().min(1).max(8).default(3),
      /** All levels together, unpacked. */
      unpackedMb: z.number().int().min(50).max(1000).default(300),
      entries: z.number().int().min(100).max(50_000).default(10_000),
      scanSeconds: z.number().int().min(10).max(600).default(120),
      newDomainDays: z.number().int().min(1).max(365).default(30),
    })
    .prefault({}),
  quarantineDays: z.number().int().min(7).max(365).default(30),
});
export type SecurityPolicy = z.infer<typeof SecurityPolicySchema>;
export const DEFAULT_SECURITY_POLICY: SecurityPolicy = SecurityPolicySchema.parse({});

/** A workspace's own rules, on top of the platform's. */
export const WorkspaceSecurityPolicySchema = z.object({
  rules: z.partialRecord(z.enum(ruleKeys), Action).default({}),
  blockedDomains: z.array(Domain).max(2000).default([]),
});
export type WorkspaceSecurityPolicy = z.infer<typeof WorkspaceSecurityPolicySchema>;

/** The platform's rules made stricter by the workspace, never looser. */
export function effectivePolicy(
  p: SecurityPolicy,
  w?: WorkspaceSecurityPolicy | null,
): SecurityPolicy {
  if (!w) return p;
  const rank = (a: SecurityAction) => SECURITY_ACTIONS.indexOf(a);
  const rules = { ...p.rules };
  for (const k of ruleKeys) {
    const own = w.rules[k];
    if (own && rank(own) > rank(rules[k])) rules[k] = own;
  }
  return { ...p, rules, blockedDomains: [...p.blockedDomains, ...w.blockedDomains] };
}

// ─── incidents ──────────────────────────────────────────────────────────────

export const SECURITY_INCIDENT_STATUSES = [
  /** Waits for a security admin. */
  'held',
  /** Blocked by itself; can be looked at. */
  'blocked',
  /** Passed on to the security admins by a workspace admin. */
  'escalated',
  'released',
  'confirmed',
  /** Only a warning was shown. */
  'warned',
  /** The file went out after the check finished or the policy allowed it. */
  'cleared',
] as const;
export type SecurityIncidentStatus = (typeof SECURITY_INCIDENT_STATUSES)[number];
export const SECURITY_INCIDENT_STATUS_LABELS: Record<SecurityIncidentStatus, string> = {
  held: 'Waiting for review',
  blocked: 'Blocked',
  escalated: 'Escalated',
  released: 'Released',
  confirmed: 'Confirmed threat',
  warned: 'Warned',
  cleared: 'Cleared',
};

export interface ThreatIncident {
  incidentId: string;
  ref: string;
  at: string;
  subject: 'file' | 'link';
  level: SecurityLevel;
  status: SecurityIncidentStatus;
  category: ThreatCategory;
  findings: SecurityFindingCode[];
  workspace: { id: string; name: string } | null;
  person: { id: string; name: string } | null;
  /** Where it was going, e.g. "Group chat · Field team". */
  destination: string;
  file: { name: string; sizeBytes: number; format: string; sha256: string } | null;
  link: { address: string; host: string; endsAt: string | null } | null;
  scanner: { name: string; result: string } | null;
  quarantined: boolean;
  quarantineUntil: string | null;
  reportedBy: string | null;
  history: { at: string; by: string; action: string; note: string }[];
  can: { release: boolean; confirm: boolean; escalate: boolean; rescan: boolean };
}

const Day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
export const SecurityIncidentQuerySchema = z.object({
  from: Day.optional(),
  to: Day.optional(),
  q: z.string().trim().max(100).optional(),
  tenantId: z.string().max(64).optional(),
  userId: z.string().max(64).optional(),
  format: z.string().trim().toLowerCase().max(20).optional(),
  category: z.enum(THREAT_CATEGORIES).optional(),
  level: z.enum(SECURITY_LEVELS).optional(),
  status: z.enum(SECURITY_INCIDENT_STATUSES).optional(),
  subject: z.enum(['file', 'link']).optional(),
  before: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type SecurityIncidentQuery = z.input<typeof SecurityIncidentQuerySchema>;
export interface SecurityIncidentPage {
  items: ThreatIncident[];
  next: string | null;
  total: number;
}

export const SecurityDecisionSchema = z.object({
  action: z.enum(['release', 'confirm', 'escalate', 'rescan']),
  note: z.string().trim().max(1000).default(''),
});

/** What of a message can be reported as dangerous: its files, or else its first link. */
export function reportableOf(m: {
  attachments?: readonly { attachmentId: string | null }[];
  text: string;
}): { attachmentId?: string; url?: string }[] {
  if (m.attachments?.length)
    return m.attachments.flatMap((a) => (a.attachmentId ? [{ attachmentId: a.attachmentId }] : []));
  return findLinks(m.text)
    .slice(0, 1)
    .map((url) => ({ url }));
}
export const SecurityReportSchema = z.object({
  attachmentId: z.string().max(64).optional(),
  url: z.string().trim().max(2048).optional(),
  note: z.string().trim().max(1000).default(''),
});

export interface AntivirusState {
  /** From its first answer on, no file passes without its scan. */
  required: boolean;
  online: boolean;
  host: string;
  port: number;
  version: string | null;
  signaturesAt: string | null;
  checkedAt: string | null;
  message: string;
}

export interface SecurityOverview {
  days: { day: string; files: number; links: number; threats: number }[];
  totals: {
    files: number;
    links: number;
    malware: number;
    linksBlocked: number;
    /** From Platform safety, the content layer. */
    content: number;
    quarantined: number;
    pending: number;
    failed: number;
    waiting: number;
  };
  categories: { category: ThreatCategory; count: number }[];
  workspaces: { id: string; name: string; count: number }[];
  people: { id: string; tenantId: string; name: string; workspace: string; count: number }[];
  antivirus: AntivirusState;
}

/** GET /v1/security/links/check: what the message box asks while someone types. */
export interface LinkVerdict {
  url: string;
  level: SecurityLevel;
  host: string;
  /** Where it ends up after redirects. */
  destination: string | null;
  reasons: string[];
}

/** Socket `security:changed`. `queue`: for security admins, reload what you show. */
export interface SecurityChangedEvent {
  kind: 'released' | 'confirmed' | 'blocked' | 'queue';
  message?: string;
  /** `blocked`: a file was refused after its upload; the same details as the error. */
  details?: SecurityBlockDetails;
}
