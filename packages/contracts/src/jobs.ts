import { z } from 'zod';
import type { NetworkPerson } from './network.js';
import type { JobBrand, JobCompany } from './job-company.js';
import { JobTextSchema, jobLink, jobTextPlain } from './job-text.js';
import { valuesOf } from './people-search.js';
import { listCountries } from './phone.js';

/**
 * Jobs (docs/jobs.md): one section with two sides, finding a job and hiring, for the same account.
 * The same in SampConnect's own app and in the panels.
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
export const WORK_MODES = {
  onsite: 'Work from office',
  remote: 'Work from home',
  hybrid: 'Hybrid',
  field: 'Field-based',
} as const;
export type WorkMode = keyof typeof WORK_MODES;
/** Years of work, as the filters ask for them. `to` null: no end. */
export const JOB_EXPERIENCE = {
  fresher: { label: 'Fresher', from: 0, to: 0 },
  under_1: { label: 'Less than 1 year', from: 0, to: 1 },
  '1_3': { label: '1 to 3 years', from: 1, to: 3 },
  '3_5': { label: '3 to 5 years', from: 3, to: 5 },
  '5_8': { label: '5 to 8 years', from: 5, to: 8 },
  '8_12': { label: '8 to 12 years', from: 8, to: 12 },
  '12_plus': { label: 'More than 12 years', from: 12, to: null },
} as const satisfies Record<string, { label: string; from: number; to: number | null }>;
export type JobExperience = keyof typeof JOB_EXPERIENCE;
export const JOB_CATEGORIES = {
  it: 'IT and software',
  research: 'Market research',
  business: 'Business development',
  sales: 'Sales and marketing',
  finance: 'Finance and accounting',
  hr: 'Human resources',
  operations: 'Operations',
  support: 'Customer support',
  design: 'Design and creative',
  health: 'Healthcare',
  data: 'Data and analytics',
  engineering: 'Engineering',
  education: 'Education',
  other: 'Other work',
} as const;
export type JobCategory = keyof typeof JOB_CATEGORIES;
export const JOB_LEVELS = {
  intern: 'Intern',
  entry: 'Entry level',
  mid: 'Mid level',
  senior: 'Senior',
  lead: 'Team lead',
  manager: 'Manager',
  director: 'Director',
  executive: 'Executive',
} as const;
export type JobLevel = keyof typeof JOB_LEVELS;
export const JOB_EDUCATION = {
  any: 'No minimum',
  school_10: '10th pass',
  school_12: '12th pass',
  diploma: 'Diploma',
  graduate: 'Graduate',
  postgraduate: 'Post-graduate',
  doctorate: 'Doctorate',
} as const;
export type JobEducation = keyof typeof JOB_EDUCATION;
export const JOB_BENEFITS = {
  health: 'Health insurance',
  leave: 'Paid leave',
  pf: 'Provident fund',
  retirement: 'Retirement benefits',
  flexible: 'Flexible hours',
  wfh: 'Work from home',
  transport: 'Transport',
  food: 'Food allowance',
  learning: 'Learning and development',
  growth: 'Career growth',
} as const;
export type JobBenefit = keyof typeof JOB_BENEFITS;
/** The parts of the pay that can be told in words. */
export const PAY_PARTS = {
  fixed: 'Fixed pay',
  variable: 'Variable pay',
  incentives: 'Performance incentives',
  commission: 'Commission',
  bonus: 'Bonus',
  equity: 'Shares in the company',
} as const;
export type PayPart = keyof typeof PAY_PARTS;
/** The parts of a job description; only the first is needed. */
export const JOB_SECTIONS = {
  overview: 'About the job',
  responsibilities: 'What you will do',
  daily: 'A normal day',
  qualifications: 'What you should bring',
  experience: 'Experience',
  performance: 'What we expect',
  hours: 'Working hours',
  reporting: 'Who you work with',
  growth: 'How you can grow',
  more: 'Anything else',
} as const;
export type JobSection = keyof typeof JOB_SECTIONS;
export const JOB_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'QAR',
  'SGD',
  'AUD',
  'CAD',
  'NZD',
  'JPY',
  'CNY',
  'HKD',
  'MYR',
  'IDR',
  'THB',
  'PHP',
  'VND',
  'BDT',
  'LKR',
  'NPR',
  'PKR',
  'ZAR',
  'NGN',
  'KES',
  'EGP',
  'BRL',
  'MXN',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'TRY',
] as const;
export const SALARY_PERIODS = {
  hour: 'an hour',
  day: 'a day',
  month: 'a month',
  year: 'a year',
} as const;
const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];

export const JOB_COMMENT_MAX = 500;
/** A job can be open for so long at most. */
export const JOB_MAX_DAYS = 180;
/** Days ahead the form proposes. */
export const JOB_DEFAULT_DAYS = 30;
export const JOB_DRAFTS_MAX = 20;
export const JOB_QUESTIONS_MAX = 15;
/** All words of one description together. */
export const JOB_TEXT_MAX = 15_000;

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

/** What somebody can be asked for when they apply; name, e-mail, phone and place always are. */
export const JOB_ASK_FIELDS = {
  title: 'Current job title',
  company: 'Current company',
  experience: 'Total experience',
  relevant: 'Relevant experience',
  salary: 'Current salary',
  expected: 'Expected salary',
  notice: 'Notice period',
  joining: 'Earliest joining date',
  education: 'Highest qualification',
  skills: 'Key skills',
  linkedin: 'LinkedIn profile',
  portfolio: 'Portfolio',
  website: 'Professional website',
  why: 'Why do you want this job?',
  more: 'Anything else you want to say',
} as const;
export type JobAskField = keyof typeof JOB_ASK_FIELDS;
export const JOB_QUESTION_KINDS = {
  short: 'Short answer',
  long: 'Long answer',
  one: 'One of a list',
  many: 'Several of a list',
  yesno: 'Yes or no',
  date: 'A date',
} as const;
export type JobQuestionKind = keyof typeof JOB_QUESTION_KINDS;
/** Nobody may be asked for these when they apply. */
const NEVER_ASK =
  /\b(otp|one[- ]time|password|pin code|cvv|bank account|account number|ifsc|upi|aadhaa?r|pan (card|number)|passport n|registration fee|deposit|pay (us|a fee)|fees?)\b/i;
export const JobQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]{4,24}$/),
    text: line(200, 3).refine(
      (v) => !NEVER_ASK.test(v),
      'Nobody may be asked for money, bank details, passwords or identity papers',
    ),
    kind: z.enum(keys(JOB_QUESTION_KINDS)),
    options: z.array(line(100, 1)).max(12).default([]),
    needed: z.boolean().default(false),
  })
  .strict()
  .superRefine((v, c) => {
    if ((v.kind === 'one' || v.kind === 'many') && new Set(v.options).size < 2)
      c.addIssue({ code: 'custom', path: ['options'], message: 'Write at least two answers' });
  });
export type JobQuestion = z.infer<typeof JobQuestionSchema>;

const Years = z.number().min(0).max(50);
const words = (max: number) => z.array(line(40, 1)).max(max).default([]);
const partial = <K extends string, V extends z.ZodType>(k: [K, ...K[]], v: V) =>
  z.partialRecord(z.enum(k), v).default({});

const JobShape = {
  title: line(100, 3),
  /** One of your companies; null: the job is with you. */
  companyId: z.string().max(40).nullable().default(null),
  category: z.enum(keys(JOB_CATEGORIES), { message: 'Choose one' }),
  /** The kind of work inside the category, like "Field research". */
  jobFunction: line(80).default(''),
  type: z.enum(keys(JOB_TYPES), { message: 'Choose one' }),
  mode: z.enum(keys(WORK_MODES), { message: 'Choose one' }),
  level: z.enum(keys(JOB_LEVELS)).nullable().default(null),
  department: line(80).default(''),
  reportsTo: line(80).default(''),
  urgent: z.boolean().default(false),
  /** Whoever is chosen starts at once. */
  immediate: z.boolean().default(false),
  openings: z.number().int().min(1, 'At least 1').max(999),

  country: z.string().refine((c) => CODES.has(c), 'Choose a country'),
  state: line(80).default(''),
  city: line(80).default(''),
  area: line(80).default(''),
  address: line(200).default(''),
  /** Other places the same job is open in. */
  places: z.array(line(80, 2)).max(10).default([]),
  /** From where somebody may work, when the work is done from home. */
  remoteFrom: line(120).default(''),

  expMin: Years.default(0),
  /** null: no end. */
  expMax: Years.nullable().default(null),
  fresher: z.boolean().default(false),
  relevantExp: line(200).default(''),
  background: line(200).default(''),
  education: z.enum(keys(JOB_EDUCATION)).default('any'),
  educationWanted: line(120).default(''),
  specialization: line(120).default(''),
  certifications: line(200).default(''),
  degree: line(200).default(''),

  sections: partial(keys(JOB_SECTIONS), JobTextSchema),
  skills: words(20),
  skillsWanted: words(20),

  /** null: "Not disclosed", or unpaid. */
  salary: JobSalarySchema.nullable(),
  unpaid: z.boolean().default(false),
  payParts: partial(keys(PAY_PARTS), line(120)),
  benefits: z
    .array(z.enum(keys(JOB_BENEFITS)))
    .max(20)
    .default([]),
  otherBenefits: line(300).default(''),

  ask: partial(keys(JOB_ASK_FIELDS), z.enum(['needed', 'optional'])),
  questions: z.array(JobQuestionSchema).max(JOB_QUESTIONS_MAX).default([]),

  /** The last day to apply. */
  deadline: Day,
  /** false: people can still apply after the last day, until the job is closed. */
  autoClose: z.boolean().default(true),
  /** Comments under this job. */
  comments: z.boolean().default(true),
  /** Everybody can answer a comment, not only who posted the job. */
  discussion: z.boolean().default(true),
  /** People can apply; otherwise they only write a comment. */
  direct: z.boolean().default(true),
  /** Tell who posted the job about each application. */
  notify: z.boolean().default(true),
  /** Tell somebody that their application arrived. */
  confirm: z.boolean().default(true),
  showCompany: z.boolean().default(true),
  showSalary: z.boolean().default(true),
  showWebsite: z.boolean().default(true),
  showEmail: z.boolean().default(false),
};
export const SaveJobSchema = z
  .object({
    ...JobShape,
    /** The draft this job was written in; it goes when the job is online. */
    draftId: z.string().max(40).nullable().optional(),
    clientActionId: z.string().max(80).optional(),
  })
  .strict()
  .superRefine((v, c) => {
    const bad = (path: string, message: string) =>
      c.addIssue({ code: 'custom', path: [path], message });
    // Work from home has no place; everything else does.
    if (v.mode !== 'remote')
      for (const k of ['state', 'city'] as const) if (!v[k]) bad(k, 'Fill this in');
    if (v.expMax !== null && v.expMax < v.expMin) bad('expMax', 'This is below the lowest');
    if (v.salary && v.unpaid) bad('unpaid', 'Unpaid work has no pay');
    if (jobTextPlain(v.sections.overview ?? []).length < 30)
      bad('overview', 'Use at least 30 characters');
    if (
      Object.values(v.sections).reduce((n, x) => n + jobTextPlain(x ?? []).length, 0) > JOB_TEXT_MAX
    )
      bad('overview', 'The description is too long');
    if (new Set(v.questions.map((q) => q.id)).size !== v.questions.length)
      bad('questions', 'A question is there twice');
  });
export type SaveJob = z.input<typeof SaveJobSchema>;
export type JobValues = Omit<z.output<typeof SaveJobSchema>, 'clientActionId' | 'draftId'>;

/** POST /v1/jobs/:id/state */
export const JobStateSchema = z
  .object({ to: z.enum(['open', 'paused', 'closed', 'archived']) })
  .strict();
export const OnSchema = z.object({ on: z.boolean() }).strict();

/** POST /v1/jobs/:id/share: only to one's own connections. */
export const ShareJobSchema = z.object({ to: z.array(z.string().max(40)).min(1).max(20) }).strict();
/** Jobs one person can send around in a day. */
export const JOB_SHARES_PER_DAY = 60;

/** A job that is being written: kept as it is, checked when it goes online. */
export const SaveDraftSchema = z
  .object({
    draftId: z.string().max(40).nullable().default(null),
    step: z.number().int().min(0).max(6),
    values: z.record(z.string().max(40), z.unknown()),
  })
  .strict()
  .refine((v) => JSON.stringify(v.values).length <= 120_000, 'This draft is too long');
export type SaveDraft = z.input<typeof SaveDraftSchema>;
export interface JobDraft {
  draftId: string;
  step: number;
  values: Record<string, unknown>;
  updatedAt: string;
}

/** review: our team looks at it first; archived: put away by who posted it. */
export type JobState = 'open' | 'review' | 'paused' | 'closed' | 'expired' | 'archived' | 'removed';
export interface JobCard {
  jobId: string;
  title: string;
  /** Who it is with, by name; '' when it is with the person, or when the name is not told. */
  company: string;
  brand: JobBrand | null;
  /** The company did not want its name on the job. */
  companyHidden: boolean;
  category: JobCategory;
  type: JobType;
  mode: WorkMode;
  level: JobLevel | null;
  country: string;
  state: string;
  city: string;
  places: string[];
  expMin: number;
  expMax: number | null;
  fresher: boolean;
  openings: number;
  skills: string[];
  salary: JobSalary | null;
  unpaid: boolean;
  urgent: boolean;
  immediate: boolean;
  benefits: JobBenefit[];
  deadline: string;
  postedAt: string;
  updatedAt: string;
  by: NetworkPerson;
  status: JobState;
  mine: boolean;
  /** Where your own application stands; null: you didn't apply. */
  applied: ApplicationStatus | null;
  comments: number;
  /** How many applied and did not take it back. */
  applicants: number;
  saved: boolean;
  /** People can apply here; otherwise they write a comment. */
  easyApply: boolean;
  /** Put forward by our team. */
  featured: boolean;
  /** Why it is shown to you, from what your own profile says; empty anywhere else. */
  why: JobReason[];
}
export interface JobReason {
  kind: 'skills' | 'work' | 'category' | 'place' | 'remote' | 'type' | 'saved';
  words: string[];
}
export interface Job
  extends
    JobCard,
    Pick<
      JobValues,
      | 'jobFunction'
      | 'department'
      | 'reportsTo'
      | 'area'
      | 'address'
      | 'remoteFrom'
      | 'relevantExp'
      | 'background'
      | 'education'
      | 'educationWanted'
      | 'specialization'
      | 'certifications'
      | 'degree'
      | 'sections'
      | 'skillsWanted'
      | 'payParts'
      | 'otherBenefits'
      | 'ask'
      | 'questions'
      | 'discussion'
    > {
  /** The whole company, as much of it as the job shows. */
  companyInfo: JobCompany | null;
  commentsOn: boolean;
  canApply: boolean;
  similar: JobCard[];
  /** Only for who posted it: how many people opened it, and why it waits or was taken down. */
  views: number | null;
  reason: string | null;
  /** Everything as it was written, only for who posted it. */
  values: JobValues | null;
}
export interface JobPage {
  items: JobCard[];
  total: number | null;
  next: string | null;
}

/** Pay of a year; the names are for rupees, in other currencies the numbers are typed. */
export const JOB_PAY = {
  unpaid: 'Unpaid',
  hidden: 'Not disclosed',
  lt2: 'Below 2 LPA',
  '2_5': '2 to 5 LPA',
  '5_10': '5 to 10 LPA',
  '10_20': '10 to 20 LPA',
  '20_30': '20 to 30 LPA',
  '30_plus': 'More than 30 LPA',
} as const;
export type JobPay = keyof typeof JOB_PAY;
export const JOB_PAY_RANGE: Record<
  Exclude<JobPay, 'unpaid' | 'hidden'>,
  [number, number | null]
> = {
  lt2: [0, 200_000],
  '2_5': [200_000, 500_000],
  '5_10': [500_000, 1_000_000],
  '10_20': [1_000_000, 2_000_000],
  '20_30': [2_000_000, 3_000_000],
  '30_plus': [3_000_000, null],
};
/** Filters that are only on or off. */
export const JOB_YES = [
  'fresher',
  'immediate',
  'urgent',
  'verified',
  'easy',
  'saved',
  'featured',
] as const;
export type JobYes = (typeof JOB_YES)[number];

/** GET /v1/jobs */
export const JobQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  countries: valuesOf(z.string().regex(/^[A-Z]{2}$/), 20),
  states: valuesOf(z.string().max(80)),
  cities: valuesOf(z.string().max(80)),
  types: valuesOf(z.enum(keys(JOB_TYPES))),
  modes: valuesOf(z.enum(keys(WORK_MODES))),
  experience: valuesOf(z.enum(keys(JOB_EXPERIENCE))),
  categories: valuesOf(z.enum(keys(JOB_CATEGORIES))),
  levels: valuesOf(z.enum(keys(JOB_LEVELS))),
  education: valuesOf(z.enum(keys(JOB_EDUCATION))),
  industries: valuesOf(z.string().max(60)),
  companies: valuesOf(z.string().max(100)),
  functions: valuesOf(z.string().max(80)),
  skills: valuesOf(z.string().max(40)),
  /** Of a year, in the currency beside it. */
  pay: valuesOf(z.enum(keys(JOB_PAY))),
  payMin: z.coerce.number().int().min(0).max(100_000_000).optional(),
  payMax: z.coerce.number().int().min(0).max(100_000_000).optional(),
  currency: z.enum(JOB_CURRENCIES).default('INR'),
  /** Posted in the last so many days. */
  days: z.coerce.number().int().min(1).max(90).optional(),
  ...(Object.fromEntries(JOB_YES.map((k) => [k, z.enum(['true']).optional()])) as Record<
    JobYes,
    z.ZodOptional<z.ZodEnum<{ true: 'true' }>>
  >),
  /** Jobs of one person ("View jobs" on their card). */
  by: z.string().max(40).optional(),
  /** Jobs of one company. */
  company: z.string().max(40).optional(),
  sort: z.enum(['best', 'newest', 'deadline', 'pay']).default('best'),
  cursor: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type JobQuery = z.input<typeof JobQuerySchema>;
export const JOB_OPTION_FIELDS = [
  'countries',
  'states',
  'cities',
  'companies',
  'industries',
  'functions',
  'skills',
] as const;
export const JobOptionsQuerySchema = z.object({
  field: z.enum(JOB_OPTION_FIELDS),
  countries: JobQuerySchema.shape.countries,
  states: JobQuerySchema.shape.states,
});
export interface JobCompanyCard extends JobBrand {
  openJobs: number;
}
/** GET /v1/jobs/home: only lists that have something real in them. */
export interface JobHome {
  open: number;
  recommended: JobCard[];
  skills: JobCard[];
  featured: JobCard[];
  recent: JobCard[];
  near: { place: string; items: JobCard[] };
  remote: JobCard[];
  urgent: JobCard[];
  fresher: JobCard[];
  viewed: JobCard[];
  companies: JobCompanyCard[];
  categories: { category: JobCategory; open: number }[];
}
/** What somebody looks for; it only changes what is suggested to them. PUT /v1/jobs/wishes */
export const JobWishesSchema = z
  .object({
    categories: z
      .array(z.enum(keys(JOB_CATEGORIES)))
      .max(14)
      .default([]),
    types: z
      .array(z.enum(keys(JOB_TYPES)))
      .max(10)
      .default([]),
    modes: z
      .array(z.enum(keys(WORK_MODES)))
      .max(4)
      .default([]),
    skills: words(20),
    country: z.string().max(2).default(''),
    city: line(80).default(''),
    years: z.number().min(0).max(50).nullable().default(null),
  })
  .strict();
export type JobWishes = z.output<typeof JobWishesSchema>;
export interface JobWishesState {
  wishes: JobWishes;
  /** What we read from the person's own profile. */
  profile: { words: string[]; place: string };
}

// ─── applying ────────────────────────────────────────────────────────────────

/** Where an application stands. Whoever applied sees all of it but "New", which is "Submitted". */
export const APPLICATION_STATUS = {
  new: 'New',
  viewed: 'Viewed',
  review: 'Under review',
  shortlisted: 'Shortlisted',
  assessment: 'Assessment',
  interview: 'Interview planned',
  interviewed: 'Interview done',
  selected: 'Selected',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUS;
/** What the person who posted the job can set by hand. */
export const ANSWER_STATUS = [
  'review',
  'shortlisted',
  'assessment',
  'interview',
  'interviewed',
  'selected',
  'rejected',
] as const;

/** The four things every employer needs; the rest is what the job asks. */
export const APPLY_BASICS = {
  name: 'Your name',
  email: 'E-mail',
  mobile: 'Mobile number',
  place: 'Where you live',
} as const;
export type ApplyBasic = keyof typeof APPLY_BASICS;
const LONG_ANSWERS = new Set<string>(['why', 'more', 'skills']);
export const answerMax = (k: string) =>
  LONG_ANSWERS.has(k) ? 1500 : k === 'linkedin' || k === 'portfolio' || k === 'website' ? 300 : 120;

export const ApplySchema = z
  .object({
    basics: z.object({
      name: line(100, 2),
      email: z.string().trim().pipe(z.email('Write an e-mail address').max(254)),
      mobile: z
        .string()
        .trim()
        .max(24)
        .refine(
          (v) => /^\+?[\d\s().-]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g, '')),
          'Write the number with the country code',
        ),
      place: line(120, 2),
    }),
    answers: partial(keys(JOB_ASK_FIELDS), line(1500)),
    questions: z
      .record(z.string().max(24), z.union([line(2000), z.array(z.string().max(100)).max(12)]))
      .default({}),
    /** "These details are right and may go to this employer." */
    sure: z.literal(true, { message: 'Confirm this to send' }),
    clientActionId: z.string().max(80).optional(),
  })
  .strict();
export type ApplyToJob = z.input<typeof ApplySchema>;
export type Application = Omit<z.output<typeof ApplySchema>, 'clientActionId' | 'sure'>;

/** What is wrong with the answers, by field ("why", "q:ab12"). The same in the form and on the server. */
export function applyProblems(
  job: Pick<JobValues, 'ask' | 'questions'>,
  a: Pick<Application, 'answers' | 'questions'>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, want] of Object.entries(job.ask) as [JobAskField, string][]) {
    const v = (a.answers[k] ?? '').trim();
    if (!v) {
      if (want === 'needed') out[k] = 'Fill this in';
    } else if (v.length > answerMax(k)) out[k] = `Use at most ${answerMax(k)} characters`;
    else if (['linkedin', 'portfolio', 'website'].includes(k) && !jobLink(v))
      out[k] = 'Write an address like company.com';
    else if (k === 'joining' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) out[k] = 'Choose a day';
  }
  for (const q of job.questions) {
    const v = a.questions[q.id];
    const list = Array.isArray(v) ? v : [];
    const said = typeof v === 'string' ? v.trim() : '';
    const key = `q:${q.id}`;
    if (q.kind === 'many') {
      if (!list.length && q.needed) out[key] = 'Choose at least one';
      else if (list.some((x) => !q.options.includes(x))) out[key] = 'Choose from the list';
    } else if (!said) {
      if (q.needed)
        out[key] = q.kind === 'one' || q.kind === 'yesno' ? 'Choose one' : 'Fill this in';
    } else if (q.kind === 'one' && !q.options.includes(said)) out[key] = 'Choose from the list';
    else if (q.kind === 'yesno' && said !== 'yes' && said !== 'no') out[key] = 'Choose one';
    else if (q.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(said)) out[key] = 'Choose a day';
    else if (q.kind === 'short' && said.length > 200) out[key] = 'Use at most 200 characters';
  }
  return out;
}

export const AnswerApplicationSchema = z
  .object({
    status: z.enum(ANSWER_STATUS),
    /** One or many at a time. */
    ids: z.array(z.string().max(40)).min(1).max(100).optional(),
  })
  .strict();
export const ApplicationMessageSchema = z.object({ text: line(1000, 1) }).strict();
export const APPLICATION_TAGS_MAX = 10;
export const ApplicationTagsSchema = z
  .object({ tags: z.array(line(30, 1)).max(APPLICATION_TAGS_MAX) })
  .strict();
export const ApplicationNoteSchema = z.object({ text: line(1000, 1) }).strict();

/** An interview is a day, a time and words; where or how is said in `place`. */
export const InterviewInviteSchema = z
  .object({
    at: z.iso.datetime(),
    minutes: z.number().int().min(10).max(480).default(30),
    place: line(200, 2),
    note: line(1000).default(''),
  })
  .strict();
export const InterviewReplySchema = z
  .object({ reply: z.enum(['accepted', 'declined', 'other_time']), note: line(500).default('') })
  .strict()
  .refine((v) => v.reply !== 'other_time' || v.note.length > 2, {
    path: ['note'],
    message: 'Say when you have time',
  });
export interface JobInterview {
  interviewId: string;
  at: string;
  minutes: number;
  place: string;
  note: string;
  state: 'asked' | 'accepted' | 'declined' | 'other_time' | 'cancelled';
  reply: string;
}

export interface JobApplication {
  applicationId: string;
  /** Something short to name it by, like SC-7F3K2M. */
  ref: string;
  job: Pick<JobCard, 'jobId' | 'title' | 'company' | 'brand' | 'status' | 'category'>;
  person: NetworkPerson;
  basics: Application['basics'] | null;
  answers: Application['answers'];
  /** With the question as it was asked then. */
  questions: { id: string; text: string; answer: string }[];
  /** Words of an application from before there was a form. */
  note: string;
  status: ApplicationStatus;
  /** Each step with its day. */
  steps: { status: ApplicationStatus; at: string }[];
  at: string;
  updatedAt: string;
  interviews: JobInterview[];
  messages: { from: 'poster' | 'applicant'; text: string; at: string }[];
  /** You posted the job; false: it is your own application. */
  poster: boolean;
  /** Only for who posted the job; whoever applied never gets these two. */
  notes: { noteId: string; text: string; at: string }[] | null;
  tags: string[] | null;
}
/** GET /v1/jobs/applications: what came in, for one job or all of yours. */
export const ApplicantQuerySchema = z.object({
  jobId: z.string().max(40).optional(),
  q: z.string().trim().max(80).default(''),
  status: valuesOf(z.enum(keys(APPLICATION_STATUS))),
  tag: z.string().trim().max(30).default(''),
  sort: z.enum(['newest', 'oldest', 'name', 'updated']).default('newest'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export interface ApplicantPage {
  items: JobApplication[];
  total: number;
  pages: number;
  counts: Record<ApplicationStatus, number>;
  tags: string[];
}
export type MyJob = JobCard & {
  views: number;
  counts: Partial<Record<ApplicationStatus, number>>;
  /** Nobody looked at these yet. */
  waiting: number;
  reason: string | null;
};
export interface MyJobs {
  posted: MyJob[];
  applied: JobApplication[];
}

// ─── comments ────────────────────────────────────────────────────────────────

export const JobCommentSchema = z
  .object({
    text: line(JOB_COMMENT_MAX, 1),
    interested: z.boolean().default(false),
    /** An answer to this comment. */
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
  likes: number;
  liked: boolean;
  pinned: boolean;
  /** Only who posted the job still sees it. */
  hidden: boolean;
  /** You can take it away. */
  canDelete: boolean;
  /** By who posted the job. */
  poster: boolean;
  replies: JobComment[];
}
/** PATCH /v1/jobs/comments/:id, by who posted the job. */
export const ModerateCommentSchema = z
  .object({ pinned: z.boolean().optional(), hidden: z.boolean().optional() })
  .strict();
export interface JobComments {
  /** You can write here. */
  open: boolean;
  canReply: boolean;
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
/** For the records of moderators: what was reported, without somebody's number or address. */
export function withoutContact(text: string): string {
  let out = text;
  for (const re of CONTACT) out = out.replace(re, '••• ');
  return out.replace(/ {2,}/g, ' ').trim();
}

// ─── what MADP decides ───────────────────────────────────────────────────────

const off = <K extends string>(k: [K, ...K[]]) => z.array(z.enum(k)).max(100);
export const JobSettingsSchema = z.object({
  /** The whole section, in SampConnect's app and in the panels. */
  enabled: z.boolean(),
  posting: z.boolean(),
  /** Looking through jobs; off: people see only their own jobs and applications. */
  discovery: z.boolean(),
  applications: z.boolean(),
  comments: z.boolean(),
  /** An employer's own questions. */
  questions: z.boolean(),
  /** Tell people whose badge says that they look for work about a new job that fits. */
  alerts: z.boolean(),
  /** Which new jobs our team sees before others do: none, those a rule marks, or all. */
  review: z.enum(['none', 'marked', 'all']),
  postsPerDay: z.number().int().min(1).max(50),
  /** Jobs one person can have open at once. */
  openJobs: z.number().int().min(1).max(500),
  applicationsPerDay: z.number().int().min(1).max(200),
  commentsPerHour: z.number().int().min(1).max(200),
  alertsPerDay: z.number().int().min(1).max(20),
  /** Applications go so many days after the job ended; 0: they stay. */
  keepDays: z.number().int().min(0).max(3650),
  /** What nobody can choose for a new job. */
  offCategories: off(keys(JOB_CATEGORIES)),
  offTypes: off(keys(JOB_TYPES)),
  offExperience: off(keys(JOB_EXPERIENCE)),
  offCurrencies: z.array(z.enum(JOB_CURRENCIES)).max(100),
});
export type JobSettings = z.infer<typeof JobSettingsSchema>;
export const DEFAULT_JOB_SETTINGS: JobSettings = {
  enabled: true,
  posting: true,
  discovery: true,
  applications: true,
  comments: true,
  questions: true,
  alerts: true,
  review: 'marked',
  postsPerDay: 5,
  openJobs: 50,
  applicationsPerDay: 30,
  commentsPerHour: 20,
  alertsPerDay: 3,
  keepDays: 0,
  offCategories: [],
  offTypes: [],
  offExperience: [],
  offCurrencies: [],
};
/** PATCH /v1/panel-network/admin/jobs/settings */
export const UpdateJobSettingsSchema = JobSettingsSchema.partial().strict();
/** GET /v1/jobs/setup */
export type JobSetup = Pick<
  JobSettings,
  | 'enabled'
  | 'posting'
  | 'discovery'
  | 'applications'
  | 'comments'
  | 'questions'
  | 'offCategories'
  | 'offTypes'
  | 'offExperience'
  | 'offCurrencies'
>;

/** Why a job waits for our team; plain rules, the same for everybody. */
export const JOB_MARKS = {
  money: 'It asks applicants for money',
  papers: 'It asks for bank details, passwords or identity papers',
  same: 'The same job is already online',
  pay: 'The pay is far above what is usual',
  reports: 'Members reported it',
} as const;
export type JobMark = keyof typeof JOB_MARKS;
const ASKS_MONEY =
  /\b(registration|security|processing|training|joining|application|placement|verification|document|kit|uniform)\s+(fees?|deposit|charges?|amount|money)\b|\b(pay|deposit|transfer|send)\s+(us\s+)?(₹|rs\.?|inr|\$|usd)\s*\d|\brefundable\s+(deposit|amount|fee)\b/i;
const NO_MONEY = /\b(no|without|never|not?\s+(ask|charge|take|any))\b[^.\n]{0,40}$/i;
const ASKS_PAPERS =
  /\b(send|share|give|provide|whatsapp)\b[^.\n]{0,40}\b(otp|password|cvv|upi pin|bank (details|account)|account number|aadhaa?r|pan card|passport copy)\b/i;
/** The marks somebody can read out of the words and the pay alone. */
export function jobMarks(
  v: Pick<JobValues, 'title' | 'sections' | 'salary' | 'expMin'>,
): JobMark[] {
  const said = [v.title, ...Object.values(v.sections).map((x) => jobTextPlain(x ?? []))].join('\n');
  const money = ASKS_MONEY.exec(said);
  const out: JobMark[] = [];
  if (money && !NO_MONEY.test(said.slice(Math.max(0, money.index - 60), money.index)))
    out.push('money');
  if (ASKS_PAPERS.test(said)) out.push('papers');
  const pay = v.salary && v.salary.currency === 'INR' ? yearlyPay(v.salary).max : 0;
  if (pay > 5_000_000 && v.expMin < 3) out.push('pay');
  return out;
}

/** GET /v1/panel-network/admin/jobs */
export const JobAdminQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  status: z.enum(['open', 'review', 'closed', 'removed', 'reported']).default('open'),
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
  marks: JobMark[];
  featured: boolean;
  category: JobCategory;
  verified: boolean;
  views: number;
}
export interface JobAdminPage {
  items: JobAdminRow[];
  total: number;
  counts: { open: number; review: number; closed: number; removed: number; reported: number };
}
/** GET /v1/panel-network/admin/jobs/companies */
export const JobCompanyAdminQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  verified: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export interface JobCompanyAdminRow extends JobBrand {
  website: string;
  by: { userId: string; name: string };
  openJobs: number;
  createdAt: string;
}
export interface JobCompanyAdminPage {
  items: JobCompanyAdminRow[];
  total: number;
}
export const JobRemovalSchema = z.object({ reason: line(500, 3) }).strict();

/** "₹40,000 to ₹60,000 a month"; null when the pay is not said. */
export function salaryText(s: JobSalary | null, locale = 'en-IN'): string | null {
  if (!s) return null;
  // As pay is said in India: "₹6 to 9 LPA".
  if (s.currency === 'INR' && s.period === 'year' && s.min >= 100_000) {
    const lakh = (n: number) => String(Math.round(n / 10_000) / 10);
    return `₹${lakh(s.min)}${s.max && s.max !== s.min ? ` to ${lakh(s.max)}` : ''} LPA`;
  }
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

/** "2 to 5 years", "Fresher"; what somebody needs to have done before. */
export function experienceText(j: Pick<JobCard, 'expMin' | 'expMax' | 'fresher'>): string {
  const { expMin: a, expMax: b } = j;
  const years = (n: number) => (n === 1 ? '1 year' : `${n} years`);
  if (!a && (b === null || !b)) return j.fresher || b === 0 ? 'Fresher' : 'Any experience';
  const said =
    b === null
      ? `${years(a)} or more`
      : !a
        ? `Up to ${years(b)}`
        : a === b
          ? years(a)
          : `${a} to ${years(b)}`;
  return j.fresher ? `Fresher, ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
}
/** What the pay comes to in a year, to compare an hourly with a monthly one. */
const IN_A_YEAR = { hour: 2080, day: 260, month: 12, year: 1 } as const;
export const yearlyPay = (s: JobSalary) => ({
  min: s.min * IN_A_YEAR[s.period],
  max: (s.max ?? s.min) * IN_A_YEAR[s.period],
});
