import { z } from 'zod';
import type { NetworkPerson } from './network.js';
import { valuesOf } from './people-search.js';
import { listCountries } from './phone.js';

/**
 * Jobs (docs/jobs.md): anybody in the Network posts a job, anybody applies. Three screens: the list,
 * the form and "My jobs". The same in SampConnect's own app and in the panels.
 */

export const JOB_TYPES = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  contract: 'Contract',
  freelance: 'Freelance',
  internship: 'Internship',
  temporary: 'Temporary',
} as const;
export type JobType = keyof typeof JOB_TYPES;
export const WORK_MODES = { onsite: 'On-site', remote: 'Remote', hybrid: 'Hybrid' } as const;
export type WorkMode = keyof typeof WORK_MODES;
export const JOB_EXPERIENCE = {
  any: 'Any experience',
  fresher: 'Fresher',
  '1_2': '1 to 2 years',
  '3_5': '3 to 5 years',
  '6_10': '6 to 10 years',
  '10_plus': 'More than 10 years',
} as const;
export type JobExperience = keyof typeof JOB_EXPERIENCE;
export const SALARY_PERIODS = {
  hour: 'an hour',
  day: 'a day',
  month: 'a month',
  year: 'a year',
} as const;
const keys = <T extends string>(o: Record<T, string>) => Object.keys(o) as [T, ...T[]];

export const JOB_FILE_MAX_BYTES = 3 * 1024 * 1024;
export const JOB_DOCUMENTS_MAX = 3;
export const JOB_COMMENT_MAX = 500;
/** A job can be open for so long at most. */
export const JOB_MAX_DAYS = 180;
/** Days ahead the form proposes. */
export const JOB_DEFAULT_DAYS = 30;

const CODES = new Set(listCountries().map((c) => c.code));
const line = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .refine((v) => v.length >= min, min > 1 ? `Use at least ${min} characters` : 'Fill this in')
    // eslint-disable-next-line no-control-regex
    .refine(
      (v) => !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v),
      'Use plain text',
    );
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a day');

export const JobSalarySchema = z
  .object({
    currency: z.string().regex(/^[A-Z]{3}$/, 'Use a currency like INR'),
    min: z.number().int().min(1).max(1_000_000_000),
    max: z.number().int().min(1).max(1_000_000_000).nullable(),
    period: z.enum(keys(SALARY_PERIODS)),
  })
  .refine((v) => v.max === null || v.max >= v.min, {
    path: ['max'],
    message: 'The highest pay is below the lowest',
  });
export type JobSalary = z.infer<typeof JobSalarySchema>;

const JobShape = {
  title: line(100, 3),
  /** Who the job is with; empty: the person themselves. */
  company: line(100).default(''),
  description: line(5000, 30),
  type: z.enum(keys(JOB_TYPES), { message: 'Choose one' }),
  mode: z.enum(keys(WORK_MODES), { message: 'Choose one' }),
  country: z.string().refine((c) => CODES.has(c), 'Choose a country'),
  state: line(80),
  city: line(80),
  experience: z.enum(keys(JOB_EXPERIENCE), { message: 'Choose one' }),
  openings: z.number().int().min(1).max(999),
  skills: z.array(line(40, 1)).max(10).default([]),
  /** The last day to apply. */
  deadline: Day,
  /** null: "Not disclosed". */
  salary: JobSalarySchema.nullable(),
  /** Comments under this job. */
  comments: z.boolean().default(true),
};
export const SaveJobSchema = z
  .object({ ...JobShape, clientActionId: z.string().max(80).optional() })
  .strict()
  .superRefine((v, c) => {
    // Remote work has no place; everything else does.
    if (v.mode !== 'remote')
      for (const k of ['state', 'city'] as const)
        if (!v[k]) c.addIssue({ code: 'custom', path: [k], message: 'Fill this in' });
  });
export type SaveJob = z.input<typeof SaveJobSchema>;

export interface JobFile {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
}
export type JobState = 'open' | 'closed' | 'expired' | 'removed';
export interface JobCard {
  jobId: string;
  title: string;
  company: string;
  type: JobType;
  mode: WorkMode;
  country: string;
  state: string;
  city: string;
  experience: JobExperience;
  openings: number;
  skills: string[];
  salary: JobSalary | null;
  deadline: string;
  postedAt: string;
  by: NetworkPerson;
  status: JobState;
  mine: boolean;
  /** Where your own application stands; null: you didn't apply. */
  applied: ApplicationStatus | null;
  comments: number;
}
export interface Job extends JobCard {
  description: string;
  documents: JobFile[];
  commentsOn: boolean;
  canApply: boolean;
  /** Only for who posted it. */
  applications: number | null;
}
export interface JobPage {
  items: JobCard[];
  total: number | null;
  next: string | null;
}

/** GET /v1/jobs */
export const JobQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  countries: valuesOf(z.string().regex(/^[A-Z]{2}$/), 20),
  states: valuesOf(z.string().max(80)),
  cities: valuesOf(z.string().max(80)),
  types: valuesOf(z.enum(keys(JOB_TYPES))),
  modes: valuesOf(z.enum(keys(WORK_MODES))),
  experience: valuesOf(z.enum(keys(JOB_EXPERIENCE))),
  /** Posted in the last so many days. */
  days: z.coerce.number().int().min(1).max(90).optional(),
  /** Only with the pay on it. */
  paid: z.enum(['true']).optional(),
  /** Jobs of one person ("View jobs" on their card). */
  by: z.string().max(40).optional(),
  sort: z.enum(['best', 'newest', 'deadline']).default('best'),
  cursor: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type JobQuery = z.input<typeof JobQuerySchema>;
export const JOB_OPTION_FIELDS = ['countries', 'states', 'cities'] as const;
export const JobOptionsQuerySchema = z.object({
  field: z.enum(JOB_OPTION_FIELDS),
  countries: JobQuerySchema.shape.countries,
  states: JobQuerySchema.shape.states,
});

// ─── applying ────────────────────────────────────────────────────────────────

export const APPLICATION_STATUS = {
  sent: 'Sent',
  seen: 'Seen',
  shortlisted: 'Shortlisted',
  selected: 'Selected',
  not_selected: 'Not selected',
  withdrawn: 'Withdrawn',
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUS;
/** What the person who posted the job can set. */
export const ANSWER_STATUS = ['shortlisted', 'selected', 'not_selected'] as const;

export const ApplySchema = z
  .object({
    note: line(1000).default(''),
    cvId: z.string().max(40).nullable().default(null),
    clientActionId: z.string().max(80).optional(),
  })
  .strict()
  .refine((v) => v.note || v.cvId, {
    path: ['note'],
    message: 'Write a few words or add your CV',
  });
export type ApplyToJob = z.input<typeof ApplySchema>;
export const AnswerApplicationSchema = z.object({ status: z.enum(ANSWER_STATUS) }).strict();
export const ApplicationMessageSchema = z.object({ text: line(1000, 1) }).strict();

export interface JobApplication {
  applicationId: string;
  job: Pick<JobCard, 'jobId' | 'title' | 'company' | 'status'>;
  person: NetworkPerson;
  note: string;
  cv: JobFile | null;
  status: ApplicationStatus;
  at: string;
  messages: { from: 'poster' | 'applicant'; text: string; at: string }[];
  /** You posted the job; false: it is your own application. */
  poster: boolean;
}
export interface MyJobs {
  posted: (JobCard & { applications: number; waiting: number })[];
  applied: JobApplication[];
}

// ─── comments ────────────────────────────────────────────────────────────────

export const JobCommentSchema = z
  .object({
    text: line(JOB_COMMENT_MAX, 1),
    interested: z.boolean().default(false),
    /** An answer: only who posted the job answers comments. */
    replyTo: z.string().max(40).nullable().default(null),
    clientActionId: z.string().max(80).optional(),
  })
  .strict();
export type SendJobComment = z.input<typeof JobCommentSchema>;
export interface JobComment {
  commentId: string;
  person: NetworkPerson;
  text: string;
  interested: boolean;
  at: string;
  /** Contact details in it were left out for you. */
  masked: boolean;
  /** Contact details in it: only you two see them. */
  contact: boolean;
  /** You can take it away. */
  canDelete: boolean;
  /** By who posted the job. */
  poster: boolean;
  replies: JobComment[];
}
export interface JobComments {
  items: JobComment[];
  total: number;
  next: string | null;
}

const CONTACT = [
  /[^\s@]+\s*@\s*[^\s@]+\.[a-z]{2,}/gi,
  /\b[\w.+-]+\s*(?:\(at\)|\[at\]|\sat\s)\s*[\w-]+\s*(?:\(dot\)|\[dot\]|\sdot\s|\.)\s*[a-z]{2,}\b/gi,
  /(?:https?:\/\/|www\.)\S+/gi,
  /\b[a-z0-9-]+\.(?:com|net|org|io|me|co|in|link|app|biz|info)(?:\/\S*)?\b/gi,
  /\+?(?:[\d०-९][\s().-]*){8,}/g,
];
/** Phone numbers, e-mail addresses and links in a comment are for who posted the job, nobody else. */
export function withoutContact(text: string): { text: string; found: boolean } {
  let out = text;
  for (const re of CONTACT) out = out.replace(re, '••• ');
  out = out.replace(/ {2,}/g, ' ').trim();
  return { text: out, found: out !== text.replace(/ {2,}/g, ' ').trim() };
}

// ─── what MADP decides ───────────────────────────────────────────────────────

export const JobSettingsSchema = z.object({
  /** The whole section, in SampConnect's app and in the panels. */
  enabled: z.boolean(),
  posting: z.boolean(),
  applications: z.boolean(),
  /** A CV with the application. */
  cv: z.boolean(),
  documents: z.boolean(),
  comments: z.boolean(),
  /** Tell people whose badge says that they look for work about a new job that fits. */
  alerts: z.boolean(),
  maxFileMb: z.number().int().min(1).max(3),
  postsPerDay: z.number().int().min(1).max(50),
  applicationsPerDay: z.number().int().min(1).max(200),
  commentsPerHour: z.number().int().min(1).max(200),
  alertsPerDay: z.number().int().min(1).max(20),
});
export type JobSettings = z.infer<typeof JobSettingsSchema>;
export const DEFAULT_JOB_SETTINGS: JobSettings = {
  enabled: true,
  posting: true,
  applications: true,
  cv: true,
  documents: true,
  comments: true,
  alerts: true,
  maxFileMb: 3,
  postsPerDay: 5,
  applicationsPerDay: 30,
  commentsPerHour: 20,
  alertsPerDay: 3,
};
/** PATCH /v1/panel-network/admin/jobs/settings */
export const UpdateJobSettingsSchema = JobSettingsSchema.partial().strict();
/** GET /v1/jobs/setup */
export type JobSetup = Pick<
  JobSettings,
  'enabled' | 'posting' | 'applications' | 'cv' | 'documents' | 'comments' | 'maxFileMb'
>;

/** GET /v1/panel-network/admin/jobs */
export const JobAdminQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  status: z.enum(['open', 'closed', 'removed', 'reported']).default('open'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export interface JobAdminRow {
  jobId: string;
  title: string;
  company: string;
  place: string;
  type: JobType;
  by: { userId: string; name: string };
  status: JobState;
  postedAt: string;
  deadline: string;
  applications: number;
  comments: number;
  reports: number;
  removedReason: string | null;
}
export interface JobAdminPage {
  items: JobAdminRow[];
  total: number;
  counts: { open: number; closed: number; removed: number; reported: number };
}
export const JobRemovalSchema = z.object({ reason: line(500, 3) }).strict();

/** "₹40,000 to ₹60,000 a month"; null when the pay is not said. */
export function salaryText(s: JobSalary | null, locale = 'en-IN'): string | null {
  if (!s) return null;
  const money = (n: number) => {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: s.currency,
        maximumFractionDigits: 0,
      }).format(n);
    } catch {
      return `${s.currency} ${n}`;
    }
  };
  return `${money(s.min)}${s.max && s.max !== s.min ? ` to ${money(s.max)}` : ''} ${SALARY_PERIODS[s.period]}`;
}

/** Pictures and PDF can be looked at without saving them; a CV can be a Word file too. */
export function jobFileType(bytes: Uint8Array, name: string, cv: boolean): string | null {
  const starts = (...b: number[]) => b.every((x, i) => bytes[i] === x);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  if (starts(0x50, 0x4b, 0x03, 0x04) && /\.docx$/i.test(name))
    return cv ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : null;
  if (cv) return null;
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  return null;
}
