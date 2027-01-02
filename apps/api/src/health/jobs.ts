import { Logger } from '@nestjs/common';

/**
 * Background sweeps (reminders, disappearing messages, recordings…) used to swallow their
 * errors, so a sweep that kept failing was invisible. `runJob` records every run for the
 * metrics endpoint (docs/monitoring.md → Background jobs) and logs a failing job at most once
 * a minute, without request data.
 */
interface JobStats {
  ok: number;
  failed: number;
  lastOkAt: number;
  lastFailAt: number;
  lastLoggedAt: number;
}

const stats = new Map<string, JobStats>();
/** Failures since the last save (health-history.service.ts). */
let recentFailures = new Map<string, number>();
const log = new Logger('Jobs');
const LOG_EVERY_MS = 60_000;

function entry(job: string): JobStats {
  let s = stats.get(job);
  if (!s) stats.set(job, (s = { ok: 0, failed: 0, lastOkAt: 0, lastFailAt: 0, lastLoggedAt: 0 }));
  return s;
}

/** Counting for System health goes on: it sends nothing, and the Console shows it. */
const ALWAYS = ['health.count'];
const pausing = new Set<() => boolean>();
/** Background jobs skip their turn while `when` says so. Returns how to take it back. */
export function pauseJobsWhile(when: () => boolean): () => void {
  pausing.add(when);
  return () => void pausing.delete(when);
}
export const jobsPaused = () => [...pausing].some((when) => when());

/** Runs one pass of a background job; never throws. */
export async function runJob(job: string, fn: () => Promise<unknown>): Promise<void> {
  if (!ALWAYS.includes(job) && jobsPaused()) return;
  const s = entry(job);
  try {
    await fn();
    s.ok++;
    s.lastOkAt = Date.now();
  } catch (e) {
    s.failed++;
    countFailure(job);
    s.lastFailAt = Date.now();
    if (s.lastFailAt - s.lastLoggedAt >= LOG_EVERY_MS) {
      s.lastLoggedAt = s.lastFailAt;
      const err = e instanceof Error ? e : new Error(String(e));
      log.error(`${job} failed (${s.failed} failures so far): ${err.message}`, err.stack);
    }
  }
}

/** Prometheus lines for every job that has run on this replica. */
export function jobMetrics(esc: (v: string) => string): string[] {
  const out = [
    '# HELP sc_background_job_runs_total Background job passes by result.',
    '# TYPE sc_background_job_runs_total counter',
  ];
  for (const [job, s] of stats) {
    out.push(`sc_background_job_runs_total{job="${esc(job)}",result="ok"} ${s.ok}`);
    out.push(`sc_background_job_runs_total{job="${esc(job)}",result="failed"} ${s.failed}`);
  }
  out.push(
    '# HELP sc_background_job_last_success_seconds Unix time of the last good pass.',
    '# TYPE sc_background_job_last_success_seconds gauge',
  );
  for (const [job, s] of stats)
    out.push(`sc_background_job_last_success_seconds{job="${esc(job)}"} ${s.lastOkAt / 1000}`);
  return out;
}

/** Counts a failure for System health and its alerts. */
export function countFailure(job: string) {
  recentFailures.set(job, (recentFailures.get(job) ?? 0) + 1);
}

/** Takes the failures counted since the last call; `giveBackFailures` returns them. */
export function drainFailures(): Map<string, number> {
  const taken = recentFailures;
  recentFailures = new Map();
  return taken;
}
export function giveBackFailures(taken: Map<string, number>) {
  for (const [job, n] of taken) recentFailures.set(job, (recentFailures.get(job) ?? 0) + n);
}

/** Jobs whose latest pass failed (Console Admin health, tests). */
export function failingJobs(): string[] {
  return [...stats].filter(([, s]) => s.lastFailAt > s.lastOkAt).map(([job]) => job);
}
