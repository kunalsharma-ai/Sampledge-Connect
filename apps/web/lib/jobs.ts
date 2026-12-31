'use client';
import * as React from 'react';
import { useAgain } from '@/lib/again';
import {
  JOB_CATEGORIES,
  JOB_CURRENCIES,
  JOB_EDUCATION,
  JOB_EXPERIENCE,
  JOB_LEVELS,
  JOB_PAY,
  JOB_TYPES,
  JOB_YES,
  WORK_MODES,
  countryByCode,
  joinValues,
  splitValues,
  type JobCard,
  type JobCategory,
  type JobEducation,
  type JobExperience,
  type JobLevel,
  type JobPay,
  type JobReason,
  type JobSetup,
  type JobState,
  type JobType,
  type JobYes,
  type WorkMode,
} from '@sampledge/contracts';
import { apiRequest, apiUpload } from './api';
import { useAuth } from './auth';

/** Jobs (docs/jobs.md): what the screens ask the server for, in both SampConnects. */

export function useJobsApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(
    () => ({
      call: async <T>(
        method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
        path = '',
        body?: unknown,
      ) => apiRequest<T>(method, `/v1/jobs${path}`, { token: await getAccessToken(), body }),
      upload: async <T>(path: string, file: File) =>
        apiUpload<T>(
          'POST',
          `/v1/jobs${path}`,
          new Blob([file], { type: 'application/octet-stream' }),
          await getAccessToken(),
        ),
    }),
    [getAccessToken],
  );
}
export type JobsApi = ReturnType<typeof useJobsApi>;

/** One thing for a screen; `path` null: nothing is asked. */
export function useJobsData<T>(path: string | null) {
  const { call } = useJobsApi();
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    if (path === null) return;
    try {
      setData(await call<T>('GET', path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [call, path]);
  const again = useAgain();
  React.useEffect(() => {
    if (!again(load)) setData(null);
    void load();
  }, [load, again]);
  return { data, setData, error, reload: load };
}

let setupKept: JobSetup | null = null;
/** What is switched on; the last answer until the new one is here. */
export function useJobSetup(on = true): JobSetup | null {
  const { data } = useJobsData<JobSetup>(on ? '/setup' : null);
  if (data) setupKept = data;
  return on ? (data ?? setupKept) : null;
}

export const YES_TEXT: Record<JobYes, string> = {
  fresher: 'Freshers welcome',
  immediate: 'Start at once',
  urgent: 'Urgently hiring',
  verified: 'Verified company',
  easy: 'Easy apply',
  saved: 'Saved',
  featured: 'Featured',
};
export interface JobSearch {
  text: string;
  categories: JobCategory[];
  countries: string[];
  states: string[];
  cities: string[];
  types: JobType[];
  modes: WorkMode[];
  experience: JobExperience[];
  levels: JobLevel[];
  education: JobEducation[];
  industries: string[];
  companies: string[];
  functions: string[];
  skills: string[];
  pay: JobPay[];
  /** Of a year, in `currency`; '' for no limit. */
  payMin: string;
  payMax: string;
  currency: string;
  yes: JobYes[];
  days: number | null;
  /** One person's jobs. */
  by: { userId: string; name: string } | null;
  company: { companyId: string; name: string } | null;
  sort: 'best' | 'newest' | 'deadline' | 'pay';
}
export const NO_JOB_SEARCH: JobSearch = {
  text: '',
  categories: [],
  countries: [],
  states: [],
  cities: [],
  types: [],
  modes: [],
  experience: [],
  levels: [],
  education: [],
  industries: [],
  companies: [],
  functions: [],
  skills: [],
  pay: [],
  payMin: '',
  payMax: '',
  currency: 'INR',
  yes: [],
  days: null,
  by: null,
  company: null,
  sort: 'best',
};
export const JOB_LISTS = [
  'categories',
  'countries',
  'states',
  'cities',
  'types',
  'modes',
  'experience',
  'levels',
  'education',
  'industries',
  'companies',
  'functions',
  'skills',
  'pay',
] as const;
export const jobFilterCount = (q: JobSearch) =>
  JOB_LISTS.reduce((n, k) => n + q[k].length, 0) +
  q.yes.length +
  (q.days ? 1 : 0) +
  (q.payMin || q.payMax ? 1 : 0);
export const jobAsked = (q: JobSearch) =>
  !!q.text.trim() || !!q.by || !!q.company || jobFilterCount(q) > 0;
export function jobQueryString(q: JobSearch): string {
  const p = new URLSearchParams({ sort: q.sort });
  if (q.text.trim()) p.set('q', q.text.trim());
  for (const k of JOB_LISTS) if (q[k].length) p.set(k, joinValues(q[k]));
  for (const k of q.yes) p.set(k, 'true');
  if (q.days) p.set('days', String(q.days));
  if (q.payMin) p.set('payMin', q.payMin);
  if (q.payMax) p.set('payMax', q.payMax);
  if (q.payMin || q.payMax || q.pay.length) p.set('currency', q.currency);
  if (q.by) p.set('by', q.by.userId);
  if (q.company) p.set('company', q.company.companyId);
  return p.toString();
}
/** The other way round, for a search that was saved; what is unknown by now is left out. */
export function jobFromQueryString(v: string): JobSearch {
  const p = new URLSearchParams(v);
  const list = (k: string) => (p.get(k) ? splitValues(p.get(k)!) : []);
  const known = <T extends string>(k: string, of: Record<T, unknown>) =>
    list(k).filter((x): x is T => x in of);
  const sort = p.get('sort');
  const n = (k: string) => (/^\d{1,9}$/.test(p.get(k) ?? '') ? p.get(k)! : '');
  return {
    ...NO_JOB_SEARCH,
    text: p.get('q') ?? '',
    categories: known('categories', JOB_CATEGORIES),
    countries: list('countries'),
    states: list('states'),
    cities: list('cities'),
    types: known('types', JOB_TYPES),
    modes: known('modes', WORK_MODES),
    experience: known('experience', JOB_EXPERIENCE),
    levels: known('levels', JOB_LEVELS),
    education: known('education', JOB_EDUCATION),
    industries: list('industries'),
    companies: list('companies'),
    functions: list('functions'),
    skills: list('skills'),
    pay: known('pay', JOB_PAY),
    payMin: n('payMin'),
    payMax: n('payMax'),
    currency: JOB_CURRENCIES.find((c) => c === p.get('currency')) ?? 'INR',
    yes: JOB_YES.filter((k) => p.get(k) === 'true'),
    days: Number(p.get('days')) || null,
    sort: sort === 'newest' || sort === 'deadline' || sort === 'pay' ? sort : 'best',
  };
}

/** Why a suggestion is there, in a few words. */
export function reasonText(r: JobReason): string {
  const words = r.words.join(', ');
  switch (r.kind) {
    case 'skills':
      return `Matches ${words}`;
    case 'work':
      return words ? `Like ${words}` : 'Fits your work';
    case 'category':
      return `You chose ${words}`;
    case 'place':
      return `Near you, ${words}`;
    case 'remote':
      return 'Work from home';
    case 'type':
      return `${words}, as you look for`;
    case 'saved':
      return 'Like jobs you saved';
  }
}

/** Saved or not: at once on every card of the job, and back again when the server says no. */
const SAVED = 'sampconnect:job-saved';
export function useJobSave(job: Pick<JobCard, 'jobId' | 'saved'>): [boolean, () => void] {
  const { call } = useJobsApi();
  const [saved, setSaved] = React.useState(job.saved);
  React.useEffect(() => setSaved(job.saved), [job.saved]);
  React.useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ jobId: string; on: boolean }>).detail;
      if (d.jobId === job.jobId) setSaved(d.on);
    };
    window.addEventListener(SAVED, on);
    return () => window.removeEventListener(SAVED, on);
  }, [job.jobId]);
  const tell = (on: boolean) =>
    window.dispatchEvent(new CustomEvent(SAVED, { detail: { jobId: job.jobId, on } }));
  return [
    saved,
    () => {
      tell(!saved);
      call('POST', `/${job.jobId}/save`, { on: !saved }).catch(() => tell(saved));
    },
  ];
}

const DAY = 86_400_000;
export const jobPlace = (j: Pick<JobCard, 'city' | 'state' | 'country'>) =>
  [j.city, j.state === j.city ? '' : j.state, countryByCode(j.country)?.name ?? j.country]
    .filter(Boolean)
    .join(', ');
export function sinceText(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 60) return min < 2 ? 'Just now' : `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  const days = Math.floor(min / 1440);
  if (days < 30) return days === 1 ? 'Yesterday' : `${days} days ago`;
  return dayText(iso);
}
export const dayText = (v: string) =>
  new Date(v.length === 10 ? `${v}T12:00:00` : v).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
/** "Last day today", "3 days left"; `soon` is worth a look. */
export function timeLeft(j: Pick<JobCard, 'deadline'>): { text: string; soon: boolean } {
  const today = new Date();
  const from = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((Date.parse(`${j.deadline}T00:00:00Z`) - from) / DAY);
  if (days <= 0) return { text: 'Last day today', soon: true };
  if (days === 1) return { text: 'Last day tomorrow', soon: true };
  return days <= 7
    ? { text: `${days} days left`, soon: true }
    : { text: `Until ${dayText(j.deadline)}`, soon: false };
}
export const isNewJob = (j: Pick<JobCard, 'postedAt'>) =>
  Date.now() - Date.parse(j.postedAt) < 2 * DAY;
export const STATE_TEXT: Record<JobState, string> = {
  open: 'Open',
  review: 'Being checked',
  paused: 'Paused',
  closed: 'Closed',
  expired: 'Last day is over',
  archived: 'Archived',
  removed: 'Taken down',
};
/** Leads to the Jobs section from anywhere (components/workspace/workspace.tsx listens). */
const OPEN = 'sampconnect:open-jobs';
export interface JobFocus {
  jobId?: string;
  applicationId?: string;
  by?: { userId: string; name: string };
}
export const openJobs = (focus: JobFocus) =>
  window.dispatchEvent(new CustomEvent<JobFocus>(OPEN, { detail: focus }));
export function useOpenJobs(run: (focus: JobFocus) => void) {
  const latest = React.useRef(run);
  latest.current = run;
  React.useEffect(() => {
    const on = (e: Event) => latest.current((e as CustomEvent<JobFocus>).detail);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);
}
/** Where a notification leads: `job:<jobId>:<application, comment or "match">`. */
export function jobFocusOf(kind: string, messageId: string | null): JobFocus {
  const [, jobId, about] = (messageId ?? '').split(':');
  return ['job_application', 'job_answer', 'job_sent', 'job_interview'].includes(kind)
    ? { applicationId: about }
    : { jobId };
}

/** Somebody posted, changed or applied: lists that are on the screen look again. */
const CHANGED = 'sampconnect:jobs-changed';
export const jobsChanged = () => window.dispatchEvent(new Event(CHANGED));
export function useJobsChanged(run: () => void) {
  const latest = React.useRef(run);
  latest.current = run;
  React.useEffect(() => {
    const on = () => latest.current();
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
}
