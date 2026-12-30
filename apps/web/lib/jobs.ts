'use client';
import * as React from 'react';
import {
  JOB_EXPERIENCE,
  JOB_TYPES,
  WORK_MODES,
  countryByCode,
  joinValues,
  splitValues,
  type JobCard,
  type JobExperience,
  type JobSetup,
  type JobState,
  type JobType,
  type WorkMode,
} from '@sampledge/contracts';
import { apiRequest, apiUpload } from './api';
import { useAuth } from './auth';
import { API_URL } from './config';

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
          `/v1/jobs${path}?name=${encodeURIComponent(file.name)}`,
          new Blob([file], { type: 'application/octet-stream' }),
          await getAccessToken(),
        ),
      /** A document or a CV, only in the memory of this page. */
      file: async (path: string) => {
        const res = await fetch(`${API_URL}/v1/jobs${path}`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error('This file can’t be opened right now.');
        return res.blob();
      },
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
  React.useEffect(() => {
    setData(null);
    void load();
  }, [load]);
  return { data, setData, error, reload: load };
}

let setupKept: JobSetup | null = null;
/** What is switched on; the last answer until the new one is here. */
export function useJobSetup(on = true): JobSetup | null {
  const { data } = useJobsData<JobSetup>(on ? '/setup' : null);
  if (data) setupKept = data;
  return on ? (data ?? setupKept) : null;
}

export interface JobSearch {
  text: string;
  countries: string[];
  states: string[];
  cities: string[];
  types: JobType[];
  modes: WorkMode[];
  experience: JobExperience[];
  days: number | null;
  paid: boolean;
  /** One person's jobs. */
  by: { userId: string; name: string } | null;
  sort: 'best' | 'newest' | 'deadline';
}
export const NO_JOB_SEARCH: JobSearch = {
  text: '',
  countries: [],
  states: [],
  cities: [],
  types: [],
  modes: [],
  experience: [],
  days: null,
  paid: false,
  by: null,
  sort: 'best',
};
const LISTS = ['countries', 'states', 'cities', 'types', 'modes', 'experience'] as const;
export const jobFilterCount = (q: JobSearch) =>
  LISTS.reduce((n, k) => n + q[k].length, 0) + (q.days ? 1 : 0) + (q.paid ? 1 : 0);
export const jobAsked = (q: JobSearch) => !!q.text.trim() || !!q.by || jobFilterCount(q) > 0;
export function jobQueryString(q: JobSearch): string {
  const p = new URLSearchParams({ sort: q.sort });
  if (q.text.trim()) p.set('q', q.text.trim());
  for (const k of LISTS) if (q[k].length) p.set(k, joinValues(q[k]));
  if (q.days) p.set('days', String(q.days));
  if (q.paid) p.set('paid', 'true');
  if (q.by) p.set('by', q.by.userId);
  return p.toString();
}
/** The other way round, for a search that was saved; what is unknown by now is left out. */
export function jobFromQueryString(v: string): JobSearch {
  const p = new URLSearchParams(v);
  const list = (k: string) => (p.get(k) ? splitValues(p.get(k)!) : []);
  const known = <T extends string>(k: string, of: Record<T, string>) =>
    list(k).filter((x): x is T => x in of);
  const sort = p.get('sort');
  return {
    text: p.get('q') ?? '',
    countries: list('countries'),
    states: list('states'),
    cities: list('cities'),
    types: known('types', JOB_TYPES),
    modes: known('modes', WORK_MODES),
    experience: known('experience', JOB_EXPERIENCE),
    days: Number(p.get('days')) || null,
    paid: p.get('paid') === 'true',
    by: null,
    sort: sort === 'newest' || sort === 'deadline' ? sort : 'best',
  };
}

const DAY = 86_400_000;
export const jobPlace = (j: Pick<JobCard, 'city' | 'state' | 'country'>) =>
  [j.city, j.state, countryByCode(j.country)?.name ?? j.country].filter(Boolean).join(', ');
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
  closed: 'Closed',
  expired: 'Last day is over',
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
  return kind === 'job_application' || kind === 'job_answer' ? { applicationId: about } : { jobId };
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
