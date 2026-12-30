import {
  Banknote,
  BriefcaseBusiness,
  Building2,
  Eye,
  MessageCircleQuestion,
  PenLine,
  SlidersHorizontal,
} from 'lucide-react';
import {
  JOB_DEFAULT_DAYS,
  SaveJobSchema,
  type Job,
  type JobAskField,
  type JobBenefit,
  type JobCompany,
  type JobQuestion,
  type JobSection,
  type JobText,
  type JobValues,
  type NetworkPerson,
  type PayPart,
  type SaveJob,
} from '@sampledge/contracts';

/** The seven steps of "Post a job" (docs/jobs.md → Posting) and what is typed in them. */
export const STEPS = [
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'job', label: 'Job', icon: BriefcaseBusiness },
  { id: 'words', label: 'Description', icon: PenLine },
  { id: 'pay', label: 'Pay', icon: Banknote },
  { id: 'ask', label: 'Questions', icon: MessageCircleQuestion },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
  { id: 'preview', label: 'Preview', icon: Eye },
] as const;

export interface CompanyDraft {
  name: string;
  website: string;
  industry: string;
  size: string;
  location: string;
  about: string;
  linkedin: string;
  email: string;
  logoId: string | null;
  logoUrl: string | null;
  /** The logo was taken from the website, chosen from the computer, or taken away on purpose. */
  logoFrom: 'site' | 'upload' | 'none' | null;
}
export const NO_COMPANY: CompanyDraft = {
  name: '',
  website: '',
  industry: '',
  size: '',
  location: '',
  about: '',
  linkedin: '',
  email: '',
  logoId: null,
  logoUrl: null,
  logoFrom: null,
};
export const companyDraft = (c: JobCompany): CompanyDraft => ({
  name: c.name,
  website: c.website,
  industry: c.industry,
  size: c.size ?? '',
  location: c.location,
  about: c.about,
  linkedin: c.linkedin,
  email: c.email,
  logoId: c.logoId,
  logoUrl: c.logoUrl,
  logoFrom: c.logoId ? 'site' : null,
});

export interface Form {
  /** One of the saved companies, a new one that is being written, or no company at all. */
  with: 'saved' | 'new' | 'me' | '';
  companyId: string;
  company: CompanyDraft;
  title: string;
  category: string;
  jobFunction: string;
  type: string;
  mode: string;
  level: string;
  department: string;
  reportsTo: string;
  urgent: boolean;
  immediate: boolean;
  openings: string;
  country: string;
  state: string;
  city: string;
  area: string;
  address: string;
  places: string[];
  remoteFrom: string;
  expMin: string;
  expMax: string;
  fresher: boolean;
  relevantExp: string;
  background: string;
  education: string;
  educationWanted: string;
  specialization: string;
  certifications: string;
  degree: string;
  sections: Partial<Record<JobSection, JobText>>;
  skills: string[];
  skillsWanted: string[];
  pay: 'shown' | 'hidden' | 'unpaid';
  currency: string;
  min: string;
  max: string;
  period: string;
  payParts: Partial<Record<PayPart, string>>;
  benefits: JobBenefit[];
  otherBenefits: string;
  ask: Partial<Record<JobAskField, 'needed' | 'optional'>>;
  questions: JobQuestion[];
  deadline: string;
  autoClose: boolean;
  comments: boolean;
  discussion: boolean;
  direct: boolean;
  notify: boolean;
  confirm: boolean;
  showCompany: boolean;
  showSalary: boolean;
  showWebsite: boolean;
  showEmail: boolean;
}
export const dayFrom = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const emptyForm = (): Form => ({
  with: '',
  companyId: '',
  company: NO_COMPANY,
  title: '',
  category: '',
  jobFunction: '',
  type: '',
  mode: '',
  level: '',
  department: '',
  reportsTo: '',
  urgent: false,
  immediate: false,
  openings: '1',
  country: '',
  state: '',
  city: '',
  area: '',
  address: '',
  places: [],
  remoteFrom: '',
  expMin: '',
  expMax: '',
  fresher: false,
  relevantExp: '',
  background: '',
  education: 'any',
  educationWanted: '',
  specialization: '',
  certifications: '',
  degree: '',
  sections: {},
  skills: [],
  skillsWanted: [],
  pay: 'hidden',
  currency: 'INR',
  min: '',
  max: '',
  period: 'year',
  payParts: {},
  benefits: [],
  otherBenefits: '',
  ask: { experience: 'needed', notice: 'optional', why: 'optional' },
  questions: [],
  deadline: dayFrom(JOB_DEFAULT_DAYS),
  autoClose: true,
  comments: true,
  discussion: true,
  direct: true,
  notify: true,
  confirm: true,
  showCompany: true,
  showSalary: true,
  showWebsite: true,
  showEmail: false,
});
/** A job that exists, as it was typed. `copy`: the start of a new one. */
export function formOf(v: JobValues, copy = false): Form {
  const { salary, companyId, unpaid, ...rest } = v;
  return {
    ...emptyForm(),
    ...rest,
    with: companyId ? 'saved' : 'me',
    companyId: companyId ?? '',
    level: v.level ?? '',
    openings: String(v.openings),
    expMin: String(v.expMin),
    expMax: v.expMax === null ? '' : String(v.expMax),
    pay: salary ? 'shown' : unpaid ? 'unpaid' : 'hidden',
    currency: salary?.currency ?? 'INR',
    min: salary ? String(salary.min) : '',
    max: salary?.max ? String(salary.max) : '',
    period: salary?.period ?? 'year',
    ...(copy ? { deadline: dayFrom(JOB_DEFAULT_DAYS) } : {}),
  };
}

export function toJob(f: Form): SaveJob {
  const { with: _w, company: _c, companyId, pay, currency, min, max, period, level, ...rest } = f;
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  return {
    ...rest,
    companyId: companyId || null,
    category: f.category as SaveJob['category'],
    type: f.type as SaveJob['type'],
    mode: f.mode as SaveJob['mode'],
    level: (level || null) as SaveJob['level'],
    education: f.education as SaveJob['education'],
    openings: Number(f.openings) || 0,
    expMin: num(f.expMin) ?? 0,
    expMax: num(f.expMax),
    payParts: Object.fromEntries(Object.entries(f.payParts).filter(([, v]) => v?.trim())),
    salary:
      pay === 'shown'
        ? {
            currency,
            min: Number(min) || 0,
            max: max ? Number(max) : null,
            period: period as 'month',
          }
        : null,
    unpaid: pay === 'unpaid',
  };
}

const STEP_OF: Record<string, number> = {
  with: 0,
  companyId: 0,
  overview: 2,
  sections: 2,
  skills: 2,
  skillsWanted: 2,
  salary: 3,
  min: 3,
  max: 3,
  currency: 3,
  period: 3,
  unpaid: 3,
  payParts: 3,
  benefits: 3,
  otherBenefits: 3,
  ask: 4,
  questions: 4,
  deadline: 5,
  autoClose: 5,
};
export const stepOf = (key: string) => STEP_OF[key.split('.')[0]!] ?? 1;

/** What is still wrong, by field, over all steps. */
export function problems(f: Form): Record<string, string> {
  const out: Record<string, string> = {};
  if (!f.with) out.with = 'Choose who is hiring';
  if (f.with === 'saved' && !f.companyId) out.companyId = 'Choose the company';
  if (f.pay === 'shown' && !f.min) out.min = 'Write the pay';
  const r = SaveJobSchema.safeParse(toJob(f));
  for (const i of r.success ? [] : r.error.issues) {
    const [a, b, c] = i.path.map(String);
    const k =
      a === 'salary' ? (b ?? 'min') : a === 'questions' && b ? `questions.${b}.${c ?? 'text'}` : a!;
    out[k] ??= i.message;
  }
  const today = dayFrom(0);
  if (!out.deadline && f.deadline < today) out.deadline = 'This day is over';
  return out;
}

/** The job as others will see it, before it is online. */
export function previewOf(f: Form, company: JobCompany | null, me: NetworkPerson): Job {
  const v = toJob(f);
  const now = new Date().toISOString();
  const named = f.showCompany && company;
  return {
    ...(v as JobValues),
    jobId: 'preview',
    title: f.title.trim() || 'Job title',
    category: v.category || 'other',
    type: v.type || 'full_time',
    mode: v.mode || 'onsite',
    company: named ? company.name : '',
    brand: named ? company : null,
    companyHidden: !f.showCompany && !!company,
    companyInfo: named
      ? {
          ...company,
          website: f.showWebsite ? company.website : '',
          email: f.showEmail ? company.email : '',
        }
      : null,
    places: f.places,
    expMin: v.expMin ?? 0,
    expMax: v.expMax ?? null,
    skills: f.skills,
    salary: f.showSalary && f.min ? (v.salary ?? null) : null,
    payParts: f.showSalary ? (v.payParts as Job['payParts']) : {},
    unpaid: f.pay === 'unpaid',
    postedAt: now,
    updatedAt: now,
    by: me,
    status: 'open',
    mine: true,
    applied: null,
    comments: 0,
    applicants: 0,
    saved: false,
    easyApply: f.direct,
    featured: false,
    why: [],
    commentsOn: f.comments,
    canApply: false,
    similar: [],
    views: null,
    reason: null,
    values: null,
  };
}
