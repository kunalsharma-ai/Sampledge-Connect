import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { NextFunction, Request, Response } from 'express';
import { healthModuleOf } from '@sampledge/contracts';
import { jobMetrics } from './jobs.js';

export const BUCKETS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

/** What one part of the app did since the last save (health-history.service.ts). */
export interface HealthTally {
  requests: number;
  errors: number;
  ms: number;
  /** Timed requests per time band: one per BUCKETS entry, then everything slower. */
  bands: number[];
  filesOpened: number;
}
export const emptyTally = (): HealthTally => ({
  requests: 0,
  errors: 0,
  ms: 0,
  bands: [...BUCKETS.map(() => 0), 0],
  filesOpened: 0,
});
export function addTally(into: HealthTally, t: HealthTally) {
  into.requests += t.requests;
  into.errors += t.errors;
  into.ms += t.ms;
  into.filesOpened += t.filesOpened;
  t.bands.forEach((n, i) => (into.bands[i]! += n));
}

/** The signed links files and bundles open with. */
const FILE_LINK = /\/(files|file-bundles)\/:tenantId/;
/** Moving a file takes as long as the person's connection does, so it isn't timed. */
const TRANSFER =
  /\/(files|file-bundles)\/:tenantId|\/content$|\/(export|download|image|images|uploads|avatar)\b/;

/**
 * Prometheus metrics without extra dependencies. Labels stay low-cardinality:
 * the route pattern (`/v1/conversations/:id/messages`), never the raw URL.
 */
export class Metrics {
  private readonly requests = new Map<string, number>();
  private readonly durations = new Map<string, { buckets: number[]; sum: number; count: number }>();
  private readonly loop = monitorEventLoopDelay({ resolution: 20 });
  readonly startedAt = Date.now();
  private readonly clientErrors = new Map<string, number>();
  private tallies = new Map<string, HealthTally>();
  private appErrors = new Map<string, number>();

  /** A screen crashed or a script error reached the page (POST /v1/client-errors). */
  clientError(app: string, kind: string) {
    const k = `${app}|${kind}`;
    this.clientErrors.set(k, (this.clientErrors.get(k) ?? 0) + 1);
    this.appErrors.set(app, (this.appErrors.get(app) ?? 0) + 1);
  }

  constructor() {
    this.loop.enable();
  }

  /** One thing a part of the app did: a request, or a message sent over the live connection. */
  tally(module: string, seconds: number | null, failed: boolean, fileOpened = false) {
    let t = this.tallies.get(module);
    if (!t) this.tallies.set(module, (t = emptyTally()));
    t.requests++;
    if (failed) t.errors++;
    if (fileOpened) t.filesOpened++;
    if (seconds === null) return;
    t.ms += seconds * 1000;
    const band = BUCKETS.findIndex((b) => seconds <= b);
    t.bands[band < 0 ? BUCKETS.length : band]!++;
  }

  /** Takes what was counted since the last call; `giveBack` returns it when saving failed. */
  drain() {
    const taken = { tallies: this.tallies, appErrors: this.appErrors };
    this.tallies = new Map();
    this.appErrors = new Map();
    return taken;
  }

  giveBack(taken: ReturnType<Metrics['drain']>) {
    for (const [module, t] of taken.tallies) {
      const now = this.tallies.get(module);
      if (now) addTally(now, t);
      else this.tallies.set(module, t);
    }
    for (const [app, n] of taken.appErrors)
      this.appErrors.set(app, (this.appErrors.get(app) ?? 0) + n);
  }

  middleware = (req: Request, res: Response, next: NextFunction) => {
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      const route = (req.route?.path as string | undefined) ?? 'unmatched';
      if (/^(\/api)?\/health/.test(route)) return;
      const seconds = Number(process.hrtime.bigint() - t0) / 1e9;
      // Addresses that don't exist (scanners, old links) say nothing about a part of the app.
      if (route !== 'unmatched')
        this.tally(
          healthModuleOf(route),
          TRANSFER.test(route) ? null : seconds,
          res.statusCode >= 500,
          res.statusCode === 200 && req.method === 'GET' && FILE_LINK.test(route),
        );
      const status = `${Math.floor(res.statusCode / 100)}xx`;
      const rk = `${req.method}|${route}|${status}`;
      this.requests.set(rk, (this.requests.get(rk) ?? 0) + 1);
      const dk = `${req.method}|${route}`;
      const d = this.durations.get(dk) ?? { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 };
      BUCKETS.forEach((b, i) => {
        if (seconds <= b) d.buckets[i]!++;
      });
      d.sum += seconds;
      d.count++;
      this.durations.set(dk, d);
    });
    next();
  };

  /** Requests and server errors since this instance started (super admin console health). */
  totals(): { requests: number; serverErrors: number } {
    let requests = 0;
    let serverErrors = 0;
    for (const [k, v] of this.requests) {
      requests += v;
      if (k.endsWith('|5xx')) serverErrors += v;
    }
    return { requests, serverErrors };
  }

  render(extra: Record<string, number>): string {
    const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const out: string[] = [];
    out.push('# HELP sc_http_requests_total HTTP requests by route and status class.');
    out.push('# TYPE sc_http_requests_total counter');
    for (const [k, v] of this.requests) {
      const [method, route, status] = k.split('|');
      out.push(
        `sc_http_requests_total{method="${method}",route="${esc(route!)}",status="${status}"} ${v}`,
      );
    }
    out.push('# HELP sc_http_request_duration_seconds HTTP request latency.');
    out.push('# TYPE sc_http_request_duration_seconds histogram');
    for (const [k, d] of this.durations) {
      const [method, route] = k.split('|');
      const l = `method="${method}",route="${esc(route!)}"`;
      BUCKETS.forEach((b, i) =>
        out.push(`sc_http_request_duration_seconds_bucket{${l},le="${b}"} ${d.buckets[i]}`),
      );
      out.push(`sc_http_request_duration_seconds_bucket{${l},le="+Inf"} ${d.count}`);
      out.push(`sc_http_request_duration_seconds_sum{${l}} ${d.sum}`);
      out.push(`sc_http_request_duration_seconds_count{${l}} ${d.count}`);
    }
    out.push(...jobMetrics(esc));
    out.push('# HELP sc_client_errors_total Errors reported by web and phone screens.');
    out.push('# TYPE sc_client_errors_total counter');
    for (const [k, v] of this.clientErrors) {
      const [app, kind] = k.split('|');
      out.push(`sc_client_errors_total{app="${esc(app!)}",kind="${esc(kind!)}"} ${v}`);
    }
    const mem = process.memoryUsage();
    const gauges: Record<string, [string, number]> = {
      sc_process_resident_memory_bytes: ['Resident memory.', mem.rss],
      sc_process_heap_used_bytes: ['V8 heap in use.', mem.heapUsed],
      sc_process_uptime_seconds: ['Seconds since start.', (Date.now() - this.startedAt) / 1000],
      sc_event_loop_delay_p99_seconds: [
        'Event loop delay, 99th percentile.',
        this.loop.percentile(99) / 1e9,
      ],
    };
    for (const [name, v] of Object.entries(extra)) gauges[name] = [name.replace(/_/g, ' '), v];
    for (const [name, [help, v]] of Object.entries(gauges)) {
      out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, `${name} ${v}`);
    }
    return out.join('\n') + '\n';
  }
}
