# SampConnect

**One Workspace. Every Conversation. Connected.**

SampConnect is a premium, offline-first, multi-tenant communication platform for the Sampledge ecosystem: internal chat that keeps working through network drops, connected to the business records your teams work on.

## Status

Phase 1 (product foundation) is being built in reviewable pull requests. See [`docs/roadmap-status.md`](docs/roadmap-status.md) for exactly what is built and what is planned. Nothing listed as Planned is functional.

## Requirements

- Node.js **26.13.1 LTS** (`nvm use` reads `.nvmrc`)
- pnpm **12.21** (`npm install -g pnpm@12.21.0`; Node 26 no longer bundles Corepack)
- Docker (MongoDB 7 and Redis 8 for local development and integration tests)

## Getting started

```bash
docker compose -f docker-compose.dev.yml up -d   # MongoDB + Redis on localhost
pnpm install
pnpm build
pnpm test
pnpm test:integration   # API against real MongoDB + Redis
```

Full stack in Docker: `sh scripts/init-env.sh` (also creates the `publicweb` network), then
`docker compose up -d --build` (production: `docker compose -f docker-compose.prod.yml up -d`,
which pulls `registry.sampledge.com/samp-connect/<service>:1.0.0`). No web port is published:
every service has its own private network, the `samp-connect` gateway joins your edge proxy's
external `publicweb` network, and settings live in `environment/<service>.env`. The gateway publishes
only the call media ports (open them in your firewall); see "Networks and ports" and "Call media" in
[docs/deploy.md](docs/deploy.md).

## Documentation

| Doc                                                    | What it covers                                                                |
| ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                   | Topology, monorepo layout, write/read paths, Redis usage, deployment          |
| [User journeys](docs/user-journeys.md)                 | Core journeys with acceptance criteria                                        |
| [Permission model](docs/permission-model.md)           | Tenant roles, conversation roles, enforcement points                          |
| [Data model](docs/data-model.md)                       | MongoDB collections and indexes                                               |
| [Offline sync protocol](docs/offline-sync-protocol.md) | IndexedDB schema, outbox state machine, cursor sync, conflicts                |
| [Threat model](docs/threat-model.md)                   | STRIDE analysis, including cross-tenant leakage and offline device compromise |
| [Deploy](docs/deploy.md)                               | Server setup, secrets, HTTPS, upgrades, backups, scaling                      |
| [Maintenance](docs/maintenance.md)                     | Maintenance mode and announcements to everyone                                |
| [Copy protection](docs/copy-protection.md)             | Copying limited to messages, and the Console switch                           |
| [Drafts and versions](docs/configuration.md)           | Prepare console changes, preview them as a workspace, publish, go back        |
| [Monitoring](docs/monitoring.md)                       | Health checks, Prometheus metrics, alerts, logs                               |
| [Master Console](docs/master-console.md)               | The signed, read-only connection to the Master Samp Console                   |
| [Launch readiness](docs/launch-readiness.md)           | Security, performance and accessibility checks with measured results          |
| [Desktop app](docs/desktop-app.md)                     | Electron app for Windows, macOS and Linux: tray, notifications, build steps   |

## Repository layout

```
apps/
  api/            NestJS API + Socket.IO gateway
  web/            Next.js web app and PWA
  desktop/        Electron desktop app (Windows, macOS, Linux)
packages/
  contracts/      Shared zod schemas and types (REST, Socket.IO, sync, permissions)
  design-tokens/  Themes and design tokens
  ui/             React component library
  offline/        IndexedDB (Dexie) cache, outbox and sync engine
docs/             Architecture and protocol documentation
```
