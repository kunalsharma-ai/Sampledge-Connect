# Deploying SampConnect

This guide takes one server (VPS or on-premises) from nothing to a running, HTTPS-served
Connect. Larger setups use the same images behind a load balancer; see **Scaling** below.

## What runs

Every image is built from this repository and pushed to your own registry as
`registry.sampledge.com/samp-connect/<service>:1.0.0`. Third-party servers (nginx, MongoDB,
Redis, LiveKit, Jitsi) are wrapped in a one-line Dockerfile under `deploy/<service>/`, with
their configuration baked in, so a production server needs no source code.

| Service           | Built from                                    | Port (inside Docker) | Notes                                                         |
| ----------------- | --------------------------------------------- | -------------------- | ------------------------------------------------------------- |
| `samp-connect`    | `deploy/samp-connect` (nginx 1.29)            | 80, 8000             | The gateway: every route of the project. Joins `publicweb`    |
| `web`             | `apps/web/Dockerfile`                         | 3000                 | Next.js server; serves everything but `/api`                  |
| `api`             | `apps/api/Dockerfile`                         | 4000                 | REST + Socket.IO under `/api`; runs migrations                |
| `mongo`           | `deploy/mongo` (mongo 7)                      | 27017                | Replica set recommended in production                         |
| `redis`           | `deploy/redis` (redis 8)                      | 6379                 | Sessions cache, rate limits, presence, fan-out                |
| `livekit`         | `deploy/livekit` (livekit-server)             | 7880, 7881, UDP 7882 | Calls; publishes its media ports (see **Call media**)         |
| `egress`          | `deploy/egress` (livekit/egress)              | –                    | Call recording; ~2 CPU / 2 GB per recording                   |
| `recordings-init` | `deploy/recordings-init` (alpine)             | –                    | One-shot permission fix for the recordings volume; no network |
| `jitsi-*`         | `deploy/jitsi/*.Dockerfile` (`jitsi` profile) | 80, 10000/udp        | Optional second call engine ([jitsi.md](jitsi.md))            |

Two compose files describe the same stack:

- `docker-compose.yml` has a `build:` for every service: `docker compose build` builds all the
  images and `docker compose push` pushes them to the registry (after
  `docker login registry.sampledge.com`).
- `docker-compose.prod.yml` is the same file without `build:`. Production pulls the images.
  `sh scripts/check-compose.sh` (also run in CI) fails if the two drift apart, if an image name
  breaks the pattern above, or if either file publishes a port.

The web image calls the API at `/api` and call signalling at `/rtc` on its own address, so one
image works on any domain; nothing about your domain is baked in.

## Sizing

| Organization size | CPU / RAM for web + api + mongo + redis                               | Disk                          |
| ----------------- | --------------------------------------------------------------------- | ----------------------------- |
| up to 200 people  | 2 vCPU / 4 GB                                                         | 40 GB SSD + files/recordings  |
| up to 1,000       | 4 vCPU / 8 GB                                                         | 100 GB SSD + files/recordings |
| more              | split Mongo and Redis onto their own machines and run 2+ API replicas |

Add the call server's needs on top (see [calls.md](calls.md)). The measured numbers behind
these figures are in [launch-readiness.md](launch-readiness.md).

## 1. Prepare the server

- Ubuntu 24.04 or similar with Docker Engine and the compose plugin.
- DNS: one name, for example `connect.example.com`, pointing at your edge proxy. Web, API
  (`/api`) and call signalling (`/rtc`) all live on it. With Jitsi, a second name such as
  `meet.example.com`.
- An edge proxy that owns that name and its TLS certificate (Nginx Proxy Manager, Traefik,
  Caddy, …), on a Docker network called `publicweb`. SampConnect doesn't create or configure
  that network's routes; `sh scripts/publicweb.sh` creates it as a /24 if it's missing, or checks
  the existing one has room (see **The publicweb network**).
- Firewall: 80/443 TCP for your proxy; for calls 7881 TCP, 7882 UDP, 3478 UDP and
  30000–30100 UDP (TURN relay), plus 10000 UDP with Jitsi.

### Networks and ports

SampConnect publishes **no web port**, not even from the gateway. The `samp-connect` container
serves one plain-HTTP site on port 80 inside Docker, and your edge proxy reaches it over the
external `publicweb` network as `http://samp-connect:80`. The only published ports are the call
media ports on `livekit` and `jitsi-jvb` (see **Call media**).

```
 browsers/phones ──HTTPS──► edge proxy ──publicweb──► samp-connect:80 (nginx, plain HTTP)
                                                        /api/**  ──► api:4000 ──► mongo, redis
                                                        /rtc     ──► livekit:7880 (signalling)
                                                        /        ──► web:3000
 call media (UDP/TCP) ──► ports published by livekit and jitsi-jvb (straight to those containers)
```

**One network per service, named after it.** A service joins the network of every service it
talks to, and nothing else, so each server is reachable only by its clients:

| Network        | Members besides its owner        | Why                                 |
| -------------- | -------------------------------- | ----------------------------------- |
| `samp-connect` | –                                | Its own                             |
| `web`          | samp-connect                     | Routes pages to the web app         |
| `api`          | samp-connect                     | `/api/**`                           |
| `mongo`        | api                              | Internal: no route out of Docker    |
| `redis`        | api, egress                      | Internal: no route out of Docker    |
| `livekit`      | samp-connect, api, egress, redis | `/rtc`, call control, webhooks      |
| `egress`       | –                                | Its own                             |
| `jitsi-*`      | each Jitsi part that talks to it | `jitsi` profile only                |
| `publicweb`    | samp-connect (external, yours)   | Your edge proxy reaches the gateway |

LiveKit and the Jitsi bridge are containers of their own, each on **one network only**
(`livekit`, `jitsi-jvb`): with several, they offer callers a route per network and can answer
from an address Docker didn't publish, so calls signal and then hang or drop. Redis and prosody
join those networks instead. The gateway reaches LiveKit as
`livekit:7880` (looked up through Docker's DNS on every request, never `127.0.0.1`), and each
publishes its own media ports (see **Call media**). Settings for every service are in `environment/<service>.env`.

- **One address, one origin.** `/api/**` goes to the API (every API route is mounted under
  `/api`, Socket.IO at `/api/socket.io`), `/rtc` to LiveKit's signalling WebSocket, everything
  else to the web app. The browser sees one origin, so there is no CORS to configure: the API
  only answers same-origin browsers. The one exception is the Connect chat widget that
  organizations embed on their own websites; its allowed origins are set per module in
  **Integrations** (database), not in env.
- **`PUBLIC_WEB_URL` (in `environment/api.env`) is the only address to set.** The API's public
  address is `PUBLIC_WEB_URL/api` and call signalling `PUBLIC_WEB_URL` as `wss://` (LiveKit
  clients add `/rtc`). `PUBLIC_API_URL` and `LIVEKIT_PUBLIC_URL` still override them if you need to.
- The gateway takes the client address from `X-Forwarded-For` when the request comes from a
  private address (your proxy) and passes a single hop on, which the API's `trust proxy 1`
  expects, so rate limits and the audit log keep seeing real client IPs.
- **No proxy yet?** To try SampConnect on one machine, set
  `COMPOSE_FILE=docker-compose.yml:deploy/local/docker-compose.local.yml` in `.env`. It
  publishes the gateway on `http://localhost:8080` (loopback only, `LOCAL_HTTP_PORT`), the
  default `PUBLIC_WEB_URL` of `init-env.sh`. Calls work as well, since the main file publishes
  the media ports.
  Don't use the local file in production.
- For local development, `docker compose -f docker-compose.dev.yml up -d` starts MongoDB and
  Redis on `127.0.0.1` (ports `MONGO_PORT`, `REDIS_PORT`) without touching the full stack. With
  `pnpm dev`, run `node scripts/dev-gateway.mjs` and open `http://localhost:8080`: it plays the
  gateway's part (`/api/**` and its WebSocket to the API on :4000, the rest to the web app on
  :3000), so development is one origin too.

### Call media

Web pages, the API and call signalling are HTTP and go through your edge proxy. **Call media is
not**: browsers and phones send audio and video straight to `node_ip` (in
`environment/livekit.env`) on TCP 7881, UDP 7882, UDP 3478 and UDP 30000–30100, and to the
Jitsi bridge on UDP 10000. `docker-compose.yml` and `docker-compose.prod.yml` publish exactly
these ports on the `livekit` and `jitsi-jvb` containers, so **all you do is open them in the server's
firewall** (and the cloud provider's security group). No extra compose file or `COMPOSE_FILE`
line is needed.

They must arrive with the caller's own address. A UDP proxy in between (an Nginx Proxy Manager
"stream", an nginx `stream` block, HAProxy) replaces it with the proxy's, and LiveKit then can't
complete the connection: this was tested with nginx in front of LiveKit and media never
connected, while the same client sending straight to the gateway container got video with 0%
loss. That is why Docker forwards the ports straight to `livekit` and `jitsi-jvb` (a plain port
publish keeps the caller's address) rather than through a proxy. Don't add Nginx Proxy Manager Streams for them.

Every number is set twice and must match: in `.env` for what compose publishes (`LIVEKIT_TCP_PORT`,
`LIVEKIT_UDP_PORT`, `LIVEKIT_TURN_PORT`, `LIVEKIT_TURN_RELAY_START`/`END`, `JITSI_JVB_PORT`) and
in what LiveKit and the bridge advertise (`rtc.tcp_port`, `rtc.udp_port`, `turn.udp_port`,
`turn.relay_range_*` in `environment/livekit.env`, `JVB_PORT` in `environment/jitsi-*.env`).
`sh scripts/check-ports.sh` checks LiveKit's against `.env` and that the host ports are free.

### Port already in use

Only the call media ports (and the local file's) are published. If `docker compose up` stops with `failed to bind
host port 0.0.0.0:7882/udp: address already in use` (or any other port), another program on the
machine holds that port.

1. Find what holds it: `sudo ss -tulpn | grep 7882` (Linux) or `sudo lsof -nP -i :7882` (macOS).
2. Stop that program, or move SampConnect: set the new number in `.env`
   (`LIVEKIT_UDP_PORT=17882`) **and** in `environment/livekit.env` (`udp_port: 17882`).
3. Open the new port in the firewall, run `sh scripts/check-ports.sh`, then `docker compose up -d`.

### The publicweb network

`publicweb` is the one network SampConnect doesn't create through Compose: your edge proxy and
the gateway share it. `sh scripts/publicweb.sh` (also run by `init-env.sh`) creates it as a
`/24`, room for 253 containers, using the first of `10.201.0.0/24` … `10.204.0.0/24` that
neither Docker nor the host's routes use (`PUBLICWEB_SUBNET=a.b.c.0/24` picks your own). If it
already exists, the script checks it still has free addresses.

If `docker compose up` stops with

```
failed to set up container networking: no available IPv4 addresses on this network's address pools: publicweb
```

then every address in `publicweb` is taken: it was made with a tiny subnet (a `/29` or `/30`,
by hand or by another tool), or other containers filled it. The gateway can't join it, and
everything that waits on the gateway (LiveKit, then mongo, api and web by their health checks)
stops with it. To fix it:

1. See its size and who is on it:
   `docker network inspect publicweb -f '{{json .IPAM.Config}} {{len .Containers}} containers'`
   and `sh scripts/publicweb.sh`, which lists the containers when it's full.
2. Rebuild it larger: `sh scripts/publicweb.sh --recreate`. It notes every container on it and
   the names they answer to there, removes the network, creates a `/24`, and reconnects them
   with the same names. Your edge proxy is unreachable for those few seconds.
   - If your proxy's own compose file created `publicweb` (the script says so and stops), give
     it the subnet there instead and recreate that project:
     `networks: { publicweb: { name: publicweb, ipam: { config: [{ subnet: 10.201.0.0/24 }] } } }`.
   - By hand, the same steps: `docker network disconnect -f publicweb <each container>`,
     `docker network rm publicweb`, `docker network create --subnet 10.201.0.0/24 publicweb`,
     `docker network connect publicweb <your proxy>`.
3. Start SampConnect again: `docker compose up -d` (it attaches the gateway itself).

Keep the gateway on its private networks as well; don't fold every service onto one network
to work around this, it removes the isolation above.

## 2. Settings (`environment/<service>.env`)

Each service reads its own `environment/<service>.env`. They are not in git; the templates are
`environment/<service>.env.example`. Create them all at once, with fresh secrets written
identically into every file that shares them (the LiveKit secret goes into `api.env`,
`livekit.env` and `egress.env`, for example):

```bash
sh scripts/init-env.sh https://connect.example.com 203.0.113.10 https://meet.example.com
#                      PUBLIC_WEB_URL               server's public IP   Jitsi address (optional)
```

Existing files are kept. Then set `PLATFORM_ADMIN_EMAILS` in `environment/api.env`. Only
bootstrap values live in these files. Every integration (SMTP, Stripe, SSO, AI, storage, push,
modules) is configured afterwards in **Admin → Integrations** and stored encrypted in MongoDB.

The root `.env` holds only compose switches: `COMPOSE_PROFILES` (`jitsi`, `mail-test`), the
call media port numbers if you change them, and `COMPOSE_FILE` only for the local try-out file;
see `.env.example`.

Back up `environment/*.env` somewhere safe. Losing `SETTINGS_ENCRYPTION_KEY` makes stored
integration secrets unreadable (you would re-enter them); losing the JWT keys signs everyone out.

**Upgrading from the single `.env`** (before this layout): copy `JWT_PRIVATE_KEY`,
`JWT_PUBLIC_KEY`, `FILES_URL_SECRET`, `SETTINGS_ENCRYPTION_KEY`, `METRICS_TOKEN`,
`PUBLIC_WEB_URL`, `PLATFORM_ADMIN_EMAILS` and the `SMTP_*` lines into `environment/api.env`; put
`LIVEKIT_API_SECRET` into `api.env`, `livekit.env` (`LIVEKIT_KEYS`) and `egress.env`
(`api_secret`); put `LIVEKIT_NODE_IP` into `livekit.env` (`node_ip`); and the `JITSI_*` values
into the four `jitsi-*.env` files. Run `init-env.sh` first and overwrite its generated values
with your old ones, otherwise everyone is signed out and stored integration secrets can't be
read. Keep the same compose project (directory) so the `mongo-data` volume is reused.
`scripts/check-ports.sh` lists old lines left in `.env`.

**Upgrading from the `samp-intel-ai` gateway name** (PR #135 layout): the gateway is
`samp-connect` and images are `registry.sampledge.com/samp-connect/<service>:1.0.0`. Rename
`environment/samp-intel-ai.env` to `environment/samp-connect.env` (`init-env.sh` does it), point
your edge proxy at `samp-connect:80` (and `samp-connect:8000` for Jitsi), remove
`deploy/media/docker-compose.media.yml` from `COMPOSE_FILE` in `.env`, then
`docker compose up -d --remove-orphans` so the old `samp-intel-ai` container goes away.

## 3. Start

```bash
sh scripts/publicweb.sh                             # creates publicweb (a /24) or checks it has room
docker login registry.sampledge.com
docker compose -f docker-compose.prod.yml pull      # or, from source: docker compose build
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml logs -f api   # "listening on :4000"
docker compose -f docker-compose.prod.yml exec samp-connect wget -qO- http://127.0.0.1/api/health/ready
# {"status":"ok","mongo":"ok","redis":"ok"}
```

To drop the `-f` flags, put `COMPOSE_FILE=docker-compose.prod.yml` in `.env`; plain
`docker compose pull` and `docker compose up -d` then use it.

## 4. HTTPS reverse proxy

Your edge proxy is on `publicweb` and sends the whole domain to `http://samp-connect:80`. It
does TLS; the gateway does the routing (`/api/**` to the API, `/rtc` to calls, the rest to the
web app). It must pass WebSocket upgrades (Socket.IO at `/api/socket.io`, call signalling at
`/rtc`). Call media doesn't go through it (see **Call media**).

- **Nginx Proxy Manager:** a Proxy Host for `connect.example.com`, scheme `http`, forward
  hostname `samp-connect`, port `80`, **Websockets Support** on, an SSL certificate of your
  choice. No custom locations are needed. Don't add Streams for the call ports.
- **Caddy** in a container on `publicweb`:

  ```
  connect.example.com {
    reverse_proxy samp-connect:80
  }
  ```

- **Traefik:** a router with the rule ``Host(`connect.example.com`)`` and a service pointing at
  `http://samp-connect:80`.

With Jitsi, add a second host (for example `meet.example.com`) pointing at
`http://samp-connect:8000`.

**Upgrading from the `gateway` service name:** point your proxy at `samp-connect` instead of
`gateway`.

**Upgrading from separate web/API/RTC hosts:** remove `CORS_ORIGINS`, `PUBLIC_API_URL`,
`LIVEKIT_PUBLIC_URL`, `NEXT_PUBLIC_RTC_URL`, `WEB_PORT`, `API_PORT`, `LIVEKIT_HTTP_PORT`,
`JITSI_HTTP_PORT` and `HTTP_BIND_IP` (`scripts/check-ports.sh` lists the ones it finds in `.env`),
set `PUBLIC_WEB_URL` to your one domain and point it at `samp-connect:80`. Then:
re-register the SSO redirect URI (`https://connect.example.com/api/v1/auth/sso/callback`,
**Test connection** shows it), update webhook URLs you gave to outside services (client
inbox channels, Stripe) to their new `/api/...` address shown in Integrations, and set the
mobile app's server address to the same domain (people sign in once more).

The API trusts one proxy hop (`trust proxy 1`) for client IPs in rate limits and the audit
log. That hop is the gateway: it takes the client address your proxy put in
`X-Forwarded-For` (from private addresses only) and passes it on as the single hop, so one
proxy in front of the gateway keeps client IPs right. A proxy on a public address, or a chain
of several, needs its address added to `set_real_ip_from` in `deploy/samp-connect/nginx.conf`
(then rebuild and push the `samp-connect` image).

## 5. First sign-in

1. Open `https://app.example.com/register` and create the first organization. If its owner's
   email is in `PLATFORM_ADMIN_EMAILS`, that person becomes the first super admin and gets the
   **Super admin** console (every organization, plans, platform integrations, platform admins).
   Add other platform admins there; see [super-admin.md](super-admin.md).
2. Admin → Integrations: SMTP, then anything else you use (SSO, Stripe, AI model server,
   Nextcloud, push). Each has **Test connection**.
3. Admin → Billing (platform operators): publish plans, or leave none for "Pricing on request".

## Upgrades

```bash
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d
```

Migrations are forward-only and idempotent, and a lock document stops two API replicas from
running them at once. Images are pinned to a version tag (`:1.0.0`); to move to the next one, change the tag in both
compose files, push the new images, and read the release notes first. To roll back, start the previous tag: migrations only add
collections, fields and indexes, so older API versions keep working against a newer database.

## Troubleshooting calls

**`/rtc` answers 502 with `"error":"livekit_unreachable"`** (calls never connect,
`https://<your domain>/rtc/v1/validate` fails). The gateway proxies `/rtc` to `livekit:7880`
and can't reach it. Check that LiveKit is running and on the `livekit` network:

```bash
docker compose ps livekit
docker compose logs --since 10m livekit
docker compose up -d livekit
docker compose exec samp-connect wget -qO- http://livekit:7880/
# "OK" means the gateway reaches LiveKit
```

**Calls connect, then drop again and again.** Signalling works but media doesn't reach LiveKit:

1. `node_ip` in `environment/livekit.env` must be this server's public IP (Settings → Test calls
   and `sh scripts/check-ports.sh` both warn when it isn't where your domain points):
   `grep node_ip environment/livekit.env` and `curl -4 -s ifconfig.me` must print the same
   address. After changing it: `docker compose up -d --force-recreate livekit`.
2. The media ports must be published on `livekit`:
   `docker compose ps --format '{{.Service}}  {{.Ports}}'` shows 7881/tcp, 7882/udp, 3478/udp
   and 30000-30100/udp on `livekit` (UDP 10000 on `jitsi-jvb` with Jitsi).
3. Those ports must be open in the server firewall (`ufw`, `firewalld`) and the cloud
   provider's firewall, with no Nginx Proxy Manager stream in front of them.
4. `docker compose logs --since 15m livekit | grep -iE "ice|fail|disconnect"` shows why
   LiveKit drops people.

**Upgrading from a compose file where LiveKit used `network_mode: service:samp-connect`:** take
the new compose file, then `docker compose up -d --force-recreate samp-connect livekit` (add
`jitsi-jvb` with Jitsi). The media ports move from `samp-connect` to `livekit` and `jitsi-jvb`.

## Backups

- **MongoDB** holds everything except recordings on disk: `mongodump --archive --gzip` nightly,
  keep 14 days, copy off the server. With GridFS file storage this includes attachments.
- **Recordings** live in the `recordings-spool` volume until moved into tenant storage (GridFS
  or Nextcloud); include the volume if you keep recordings locally.
- **Redis** is a cache. It can be lost; people stay signed in (sessions are in MongoDB) and
  presence rebuilds.
- Test a restore every quarter: `mongorestore --archive --gzip --drop` into a spare server.

## Scaling

- Run 2+ `api` replicas behind the proxy. Socket.IO uses the Redis adapter, so events reach
  people connected to any replica; sticky sessions are not required with the WebSocket
  transport the clients use.
- MongoDB as a 3-node replica set (`MONGO_URL=mongodb://a,b,c/?replicaSet=rs0` in `environment/api.env`).
- Redis with persistence (the image enables AOF) or a managed Redis.
- Watch the dashboards in [monitoring.md](monitoring.md) before and after each change.

## Security checklist before go-live

- [ ] `NODE_ENV=production` (refuses to start without keys, refuses `RATE_LIMIT_DISABLED`).
- [ ] HTTPS everywhere; HSTS is sent by the API.
- [ ] Mongo and Redis not reachable from the internet.
- [ ] `environment/*.env` readable only by root (`init-env.sh` sets 600); offsite backup of
      them and the database.
- [ ] `METRICS_TOKEN` set if you scrape metrics; the endpoint is off without it.
- [ ] SMTP tested in Integrations; SSO tested with a non-owner account.
- [ ] A restore drill done once.
