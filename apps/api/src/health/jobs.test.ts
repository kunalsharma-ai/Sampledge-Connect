import { describe, expect, it } from 'vitest';
import { failingJobs, jobMetrics, runJob } from './jobs.js';
import { Metrics } from './metrics.js';

describe('background job tracking', () => {
  it('counts good and failed passes and never throws', async () => {
    await runJob('test.ok', async () => 1);
    await expect(
      runJob('test.bad', async () => {
        throw new Error('boom');
      }),
    ).resolves.toBeUndefined();
    const lines = jobMetrics((v) => v).join('\n');
    expect(lines).toContain('sc_background_job_runs_total{job="test.ok",result="ok"} 1');
    expect(lines).toContain('sc_background_job_runs_total{job="test.bad",result="failed"} 1');
    expect(failingJobs()).toContain('test.bad');
    expect(failingJobs()).not.toContain('test.ok');
    await runJob('test.bad', async () => 1);
    expect(failingJobs()).not.toContain('test.bad');
  });

  it('renders job and client error metrics', () => {
    const m = new Metrics();
    m.clientError('web', 'render');
    m.clientError('web', 'render');
    const text = m.render({});
    expect(text).toContain('sc_client_errors_total{app="web",kind="render"} 2');
    expect(text).toContain('# TYPE sc_background_job_runs_total counter');
  });
});
