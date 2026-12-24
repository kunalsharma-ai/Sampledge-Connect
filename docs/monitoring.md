# Monitoring

## Health checks

| Endpoint                | Use                              | Healthy answer                                     |
| ----------------------- | -------------------------------- | -------------------------------------------------- |
| `GET /api/health/live`  | Liveness (restart the container) | `200 {"status":"ok"}`                              |
| `GET /api/health/ready` | Readiness (send traffic)         | `200` with `mongo` and `redis` `ok`; 503 otherwise |
| `GET /login` (web)      | Web liveness                     | `200`                                              |

The Docker images use these as `HEALTHCHECK`s. Point an external uptime monitor at
`https://connect.example.com/api/health/ready` and `https://connect.example.com/login` every minute.

## Metrics (Prometheus)

Set `METRICS_TOKEN` and scrape `GET /api/health/metrics` with `Authorization: Bearer <token>`.
Without the variable the endpoint answers 404. Each API replica reports its own numbers.

```yaml
scrape_configs:
  - job_name: sampledge-connect-api
    scheme: https
    metrics_path: /api/health/metrics
    authorization: { credentials: '<METRICS_TOKEN>' }
    static_configs: [{ targets: ['connect.example.com'] }]
```

| Metric                                                                                        | Type      | Meaning                                                         |
| --------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------- |
| `sc_http_requests_total`                                                                      | counter   | by `method`, `route` (pattern, not raw URL), `status` (2xx…5xx) |
| `sc_http_request_duration_seconds`                                                            | histogram | latency by `method` and `route`                                 |
| `sc_socket_connections`                                                                       | gauge     | open Socket.IO connections on this replica                      |
| `sc_mongo_up`, `sc_redis_up`                                                                  | gauge     | 1 when the dependency answers a ping                            |
| `sc_event_loop_delay_p99_seconds`                                                             | gauge     | Node event loop delay; high = the API is CPU-bound              |
| `sc_process_resident_memory_bytes`, `sc_process_heap_used_bytes`, `sc_process_uptime_seconds` | gauge     | process health                                                  |

### System health in the console

The metrics above start from zero when a server restarts. Console → System management → System
health keeps figures over time (24 hours, 7 days, 30 days) without Prometheus:

- **Availability**: minutes in which at least one API server ran and could save to the database.
- **Requests, failures, response time**, in total and per part of the app (Chat, Calls, Find…),
  next to the period before. _Failing_: 2% or more failed on our side. _Slow_: 5% took longer
  than 1.5 seconds. Fewer than 20 requests are too few to judge. The limits are `HEALTH_LIMITS`
  in `packages/contracts/src/platform-health.ts`; which address belongs to which part is
  `HEALTH_MODULES` there.
- **Background jobs that failed, errors on people's screens, most live connections at once.**
- **Use per day**: active people (day and 30 days), messages, calls, games, uploads and files
  opened. The console's own accounts are left out.

How it works (`apps/api/src/health/health-history.service.ts`):

- Each API server adds its counts to shared hourly totals twice a minute
  (`platform_health_hours`, removed after 90 days). While the database is away the counts wait.
- Every 5 minutes one server counts the day (`platform_health_days`, one small row a day, kept).
  The last 30 days are filled in after the first start, except active people, which can only be
  counted while a day runs.
- Sending a message, reacting and read receipts go over the live connection; they count as Chat.
- Uploads, downloads and exports count, but aren't timed: they are as slow as the person's
  connection. AI answers are timed but never called slow.
- Counts and times only. No names, message text or file names are stored.

`GET /v1/platform/health/history?range=24h|7d|30d` needs the `overview.view` console permission.

### Health alerts

Console → System management → Alerts watches those figures every minute, without Prometheus or
any outside service. A problem shows as a red chip on every console page and is emailed to the
Console Admins who are chosen (by default every Console Admin and Console Manager).

| Rule                       | Starts at (can be changed)                       |
| -------------------------- | ------------------------------------------------ |
| Failing requests           | 5% of a part's requests failed on our side       |
| Slow answers               | 5% of a part's requests took longer than 3000 ms |
| Background jobs            | a job failed 3 times                             |
| Live updates               | the cache (Redis) was away for 3 minutes         |
| Unavailable                | no server or no database for 5 minutes           |
| Errors on people's screens | 50 in all apps together                          |

- Rules look at the last 15 minutes (10, 15, 30 or 60) and skip parts with fewer than 30
  requests. A job that runs once an hour can't fail 3 times in 15 minutes; set the limit to 1
  to hear about those too.
- One email when a problem starts and one when it is over: 10 minutes back under the limit.
  Everything found in the same minute is one email. Back within an hour is the same problem and
  sends nothing new.
- **Unavailable** can only be reported once SampConnect is back. For a warning while it is down,
  point an outside uptime monitor at the addresses under Health checks.
- Emails need a mail server: Platform configuration → Integrations → Email. "Send me an example"
  checks it.
- Changing alerts and "I'm on it" need the `system.manage` permission (Console Admin and Console
  Manager) and are in the console's audit log under System. Everyone with a console role sees them.
- Code: `apps/api/src/health/health-alerts.service.ts`, rules in
  `packages/contracts/src/health-alerts.ts`. Problems are kept for 90 days.

An error nobody handled no longer stops the API (`apps/api/src/health/keep-running.ts`): it is
logged as `Unhandled` and counted as the background job `unhandled`. Before, a short Redis
interruption could end the process.

### Background jobs

Every background sweep (reminders, disappearing messages, recordings, retention, campaigns…)
runs through `runJob` (apps/api/src/health/jobs.ts). It never throws, counts each pass and logs
a failing job at most once a minute with its stack.

| Metric                                        | Type    | Meaning                                  |
| --------------------------------------------- | ------- | ---------------------------------------- |
| `sc_background_job_runs_total{job,result}`    | counter | passes by job and `ok` / `failed`        |
| `sc_background_job_last_success_seconds{job}` | gauge   | Unix time of the job's last good pass    |
| `sc_client_errors_total{app,kind}`            | counter | screen crashes and script errors in apps |

Sweeps look across every workspace, so each one must be served by an index (migration
`114-sweep-indexes` and `test/stability.test.ts`). With a partial index whose filter uses
`$type`, put the same `$type` in the query (`{ dueAt: { $type: 'date', $lte: now } }`): MongoDB
can't tell that `$lte` implies the type, and read the whole collection every few seconds.

### Errors in the apps

The web app reports a section crash (`render`), an uncaught script error (`script`) or an
unhandled promise rejection (`promise`) to `POST /v1/client-errors` while signed in: the error
name and message (300 characters), the section on screen and nothing else, at most 5 different
errors per page load. The API counts them and logs one short line a second at most.

## Alerts to start with

| Alert                  | Expression (PromQL)                                                                                  | For |
| ---------------------- | ---------------------------------------------------------------------------------------------------- | --- |
| API down               | `up{job="sampledge-connect-api"} == 0`                                                               | 2m  |
| Dependency down        | `sc_mongo_up == 0 or sc_redis_up == 0`                                                               | 1m  |
| Server errors          | `sum(rate(sc_http_requests_total{status="5xx"}[5m])) / sum(rate(sc_http_requests_total[5m])) > 0.01` | 10m |
| Slow API               | `histogram_quantile(0.95, sum by (le) (rate(sc_http_request_duration_seconds_bucket[5m]))) > 0.5`    | 10m |
| Event loop saturated   | `sc_event_loop_delay_p99_seconds > 0.2`                                                              | 5m  |
| Background job failing | `increase(sc_background_job_runs_total{result="failed"}[15m]) > 3`                                   | 15m |
| App errors             | `sum(rate(sc_client_errors_total[10m])) > 0.2`                                                       | 10m |
| Memory growth          | `sc_process_resident_memory_bytes > 1.5e9`                                                           | 30m |
| Connections dropped    | `sum(sc_socket_connections) < 0.5 * sum(sc_socket_connections offset 10m)` (business hours)          | 5m  |

Also alert on disk space (Mongo volume and recordings spool above 80%) and certificate expiry
from your host monitoring.

## Logs

The API logs to stdout (Nest logger; level from `LOG_LEVEL`, default `info`). Collect with
`docker compose logs`, Loki/Promtail, or your platform's collector. Unexpected errors are
logged with a stack trace by the exception filter; client errors (4xx) are not logged.
Request bodies aren't logged, so message text, passwords and tokens don't reach the logs;
integration secrets are stored encrypted and never returned by the API.

## In the product

- **Administration → Overview** shows failing integrations and the latest security events.
- **Administration → Audit log** records every admin and security action and exports to CSV.
- **Integrations → Sampledge modules → Logs** shows inbound events and outbound actions.
- **Sync Center** (web) shows each device's queue and sync state for support calls.

## Indexes that are never used

MongoDB uses a partial index only when the query proves the document is in it. An index limited
with `{ field: { $type: 'string' } }` is **not** used by `{ field: 'abc' }`, so the lookup reads
the whole table. Use `{ field: { $gt: '' } }`: it holds the same rows and equality or `$in` proves
it. Migration `134-lookup-indexes` rebuilt 37 indexes this way (find my chat with a person, invite
and guest links, repeated requests), building the new one before dropping the old, so uniqueness
is never missing. Sweeps that put `$type` in their own query keep theirs. `test/stability.test.ts`
checks the plans.

## Load testing

`apps/api/scripts/load-test.mjs` measures send acknowledgements, fan-out to every connected
device, and history/sync latency against a running API. Run it against staging, never
production data. See [launch-readiness.md](launch-readiness.md).
