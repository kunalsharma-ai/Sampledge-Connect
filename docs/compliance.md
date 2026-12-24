# Security & Compliance

Encrypted chat archive, legal holds, retention, encrypted backups with verified restore, a
tamper-evident audit log, and legally governed evidence export. Built as a platform capability
under `apps/api/src/compliance/`, with screens on web (workspace → **Security & Compliance**,
console → **Legal requests**) and phone (More → **Security & Compliance**).

> **Legal review required before launch.** This document describes what the software does. It is
> not legal advice. Retention periods, disclosure procedures, breach notices and the evidence
> certificate must be validated by qualified legal and cybersecurity professionals for each
> jurisdiction and client (DPDP Act 2023 and Rules 2025, CERT-In Directions, Bharatiya Sakshya
> Adhiniyam 2023, sector rules, contracts).

## Three separate capabilities

| Capability                | What it is                                                                                                                  | Where                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 1. Encryption             | Per-workspace AES-256-GCM data keys, wrapped by a master key, stored away from the data, rotatable                          | `key-vault.service.ts`                              |
| 2. Retention and recovery | Encrypted archive of every message version, retention limits, legal holds, encrypted full + incremental backups, restore    | `archive`, `retention`, `holds`, `backups` services |
| 3. Legal disclosure       | Evidence packs only through a recorded request and two-person approval, with hashes, a signed manifest and chain of custody | `evidence.service.ts`, `legal-requests.service.ts`  |

## Honest trade-offs

- **This is not end-to-end encryption.** The server can read messages. That is what makes search,
  link previews, sync, AI features, backups and lawful evidence export possible. If a client needs
  E2EE, none of the disclosure features can work for that data.
- **Live messages** in the `messages` collection are protected by tenant isolation, TLS and the
  database's disk encryption (configure it: LUKS/dm-crypt or an encrypted cloud volume for the
  MongoDB data directory). They are not re-encrypted field by field, because that would break
  search, previews and sync. The **archive, backups and evidence packs** are encrypted by the
  application with the workspace's own key.
- **Admissibility.** A pack is built to make integrity checkable (SHA-256 of every file, signed
  manifest, archive hash-chain report, chain of custody). It is not automatically admissible in
  any court. A BSA 2023 section 63 certificate _template_ is included; it must be completed and
  signed by the right people.

## Access

Compliance access is separate from workspace roles.

| Who                                       | Access                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Workspace owner ("super workspace owner") | Every compliance permission. Only the owner grants compliance roles.                           |
| Organization admin                        | **Nothing** unless the owner grants a role.                                                    |
| Compliance officer                        | View, audit log, holds, retention, incidents, request and approve exports                      |
| Legal officer                             | View, holds, request and approve exports                                                       |
| Security administrator                    | View, audit log, key rotation, backups and restore, incidents                                  |
| Members and guests                        | Never see the area (server returns 403; the menu entry is hidden)                              |
| SampConnect console staff                 | Nothing by default. The Console Admin grants **Legal intake** / **Legal approver** per person. |

Permissions: `COMPLIANCE_PERMISSIONS` in `packages/contracts/src/compliance.ts`. Grants are rows
in `compliance_grants`. Nobody can read message content in the app: the dashboard shows status and
records only; content leaves only through an approved evidence export.

## Encryption and keys

- **Master key** `COMPLIANCE_MASTER_KEY` (32 bytes, base64) in the API's environment, the only
  bootstrap secret. If unset it is derived (HKDF) from `SETTINGS_ENCRYPTION_KEY`, and the dashboard
  says so. Generate one with `openssl rand -base64 32`. **Back it up offline**: without it, the
  archive, backups and packs can't be read.
- **Data keys**: one AES-256 key per workspace and version, created on first use, wrapped with
  AES-256-GCM by the master key. Stored in a separate database `<MONGO_DB>_keys` (collection
  `tenant_data_keys`), or a separate MongoDB server with `COMPLIANCE_KEYS_MONGO_URL` /
  `COMPLIANCE_KEYS_DB`. Never next to the data.
- **Binding**: every sealed record's associated data includes the workspace id and record id, so a
  record copied into another workspace (or swapped with another record) fails to decrypt.
- **Rotation**: Security & Compliance → Encryption → Rotate key. New data uses the new version at
  once; the archive is re-encrypted in the background; old backups keep opening with the retired
  version. Master key rotation: set the new key in `COMPLIANCE_MASTER_KEY` and the old one in
  `COMPLIANCE_MASTER_KEY_PREVIOUS`, restart; every data key is re-wrapped at startup. Remove the
  previous key afterwards. (Audit anchors made with the old master key then show as unverifiable;
  the hash chain itself still verifies.)
- **Crypto-shredding**: when a workspace is erased, its keys are destroyed once its last backup
  expires, which makes any leftover copies unreadable.
- **Evidence signing key**: an Ed25519 key pair, private key wrapped by the master key; public key
  at `GET /api/v1/evidence/public-key` and inside every pack.
- External KMS (HashiCorp Vault Transit, cloud KMS) can replace the local master key behind the
  same `KeyVault` interface; not built yet.

## Encrypted archive

Every change to a message already bumps its conversation's `changeSequence` (that is how sync
works). The archiver follows the same cursor:

- `MessagesService.nextSequence` nudges a Redis set (`compliance:archive:dirty`); a worker drains
  it every 2 seconds, and a reconcile every 5 minutes catches anything missed (including history
  from before the archive existed).
- Before a message is **deleted or edited**, the archive is flushed for that conversation (at most
  3 seconds wait, never fails the action), so a message deleted seconds after sending is still
  preserved in its original form.
- Each version (sent, edited, reacted, pinned, deleted, disappearing…) is one entry in
  `compliance_archive`: ids, sender, order and timestamps in clear for scoping; the full record
  sealed with the workspace key; `contentHash` (SHA-256 of the plaintext); and a per-conversation
  SHA-256 **hash chain** (`prevHash`, `hash`). Conversation details and member lists are snapshot
  whenever they change (who could read it, and when they joined).
- Turning the archive off (Retention → "Keep an encrypted archive") stops new copies.

Deleting a message in the app only adds a new "deleted" version here. Users keep their normal
delete, Undo, Recently Deleted and disappearing messages (PR #178): what they see is unchanged.

## Retention

Not forever by default (data minimisation). Defaults, changeable per workspace:

| Setting                  | Default  | Notes                                                            |
| ------------------------ | -------- | ---------------------------------------------------------------- |
| Archive kept for         | 2 years  | Older archive copies are deleted unless a legal hold covers them |
| Full backup every        | 7 days   |                                                                  |
| Incremental backup every | 24 hours | 0 = off                                                          |
| Backups kept for         | 35 days  |                                                                  |
| Evidence packs kept for  | 30 days  | The record and custody log stay; the pack file is deleted        |

The retention job runs hourly. The archive is pruned from the **oldest end** of each conversation's
chain and stops at the first entry it must keep, so what remains still verifies as one chain
(`prunedThroughHash`). Live chat retention (deleting messages from the app after N days) is not part
of this release.

## Legal holds

- Placed by people with `compliance.holds` (Security & Compliance → Legal holds) with a name,
  reason, authorisation reference and scope: whole workspace, people (every conversation they
  were in or wrote to) or conversations, optionally a date range.
- While active, a hold: keeps every archived version in scope past retention; copies the files in
  scope into encrypted hold storage (`compliance_blobs`) so deleting them in the app can't destroy
  them; keeps the workspace's whole audit log (activity retention skips it); and **stops workspace
  erasure** (the purge is postponed daily and logged).
- Release needs a reason; placing and releasing are audited and kept in the hold's history.
- Holds placed by a console legal request can only be released by closing that request.

## Backups and restore

- Full backup: every document of the workspace plus its file bytes as EJSON lines → gzip →
  AES-256-GCM in 1 MiB chunks (chunk index and an end marker are authenticated, so reordering or
  truncation is detected) → GridFS bucket `compliance_backups`.
- Incremental: messages changed since the previous backup (by conversation change sequence), new
  append-only records (audit log, edit history, archive), new files, and a fresh copy of everything
  else.
- Every backup is read back right after it is written (decrypt, unzip, parse, re-hash, recount)
  and marked **Verified**; "Verify" re-runs that at any time.
- **Restore** (`compliance.backups`): pick a backup and optionally conversations. The chain (full +
  incrementals) is replayed newest first; only **missing** records come back, with their original
  ids, senders, recipients, timestamps, order (`serverSequence`) and files; nothing that exists is
  overwritten; records of another workspace are never applied. Restored messages get new change
  numbers so every device syncs them again. Every restore is audited.
- Backups survive workspace erasure until they expire (disaster recovery); then keys are destroyed.
- Off-site copies: back up the MongoDB volume (it holds the encrypted backups) and the key store
  separately, ideally to different places.

## Tamper-evident audit log

- Audit writes are unchanged and fast. A sealer links new entries into a per-workspace SHA-256
  chain every 10 seconds (`chainSeq`, `prevHash`, `hash`, `sealed`).
- Every hour the chain head is **anchored** in the key store with an HMAC from the master key, so
  rewriting the whole chain is detectable too.
- **Verify chain** recomputes every hash and checks the newest anchor. If activity retention
  removed the oldest entries, verification starts at the oldest entry left.
- Logged: dashboard views, role changes, retention changes, holds, export requests, approvals,
  rejections, generation and every download, backups, verifications, restores, key rotations,
  incidents, and SampConnect legal request steps.

## Evidence exports (workspace)

1. Someone with `compliance.export.request` records the legal basis (authority, order number,
   provision, reason) and scope.
2. **A different person** with `compliance.export.approve` approves or rejects. The requester can
   never approve their own export (`two_person_rule`).
3. The pack is generated from the archive (so edited and deleted messages appear in every version)
   and stored encrypted. Only the requester and approvers can download it; each download is added
   to the chain of custody and the audit log.

Pack contents: `transcript.pdf`, `messages.json`, `messages.csv`, `participants.csv`,
`receipts.json` (delivery and read positions), `attachments/` + `attachments-index.json` (SHA-256
compared with the hash recorded at upload), `chain-verification.json`, `custody.json`,
`certificate-bsa-s63-template.txt`, `README.txt`, `manifest.json` (source, scope, legal basis,
approvals, generation time, SHA-256 of every file), `manifest.sig` (Ed25519) and
`signing-public-key.pem`.

Verify a pack: `node scripts/verify-evidence.mjs <unzipped folder>`, or `POST
/api/v1/evidence/verify` with the manifest and signature (also says whether the manifest matches
SampConnect's record).

## Requests from authorities (SampConnect console)

A government request never grants access just because someone claims to represent an authority.

1. The Console Admin gives specific Console Admins **Legal intake** and/or **Legal approver**
   (console → Legal requests → People with legal roles). Being a Console Admin is not enough.
2. **Record** (Legal intake): organization, authority, order number, provision, who served it and
   how, scope, whether the owner may be told. A preservation hold is placed at once.
3. **Check**: confirm the authority through an official channel (not the sender's own contact
   details), that the order is genuine, and that the scope is proportionate. Invalid → rejected and
   the hold released.
4. **Approve** (Legal approver, **not** the person who recorded it). The pack is generated.
5. **Download** and hand over through an official channel; every download is in the chain of
   custody and the platform audit log.
6. **Close**: releases the preservation hold.

Unless the request says an order forbids it, every step also appears in the workspace's own audit
log, and the hold shows in its Legal holds list (the pack itself is only downloadable in the
console). With a non-disclosure order the pack and audit entries are hidden from the workspace;
the preservation hold remains visible as "Legal request · SampConnect".

## Tenant isolation

Unchanged and enforced as before: the workspace id comes from the signed-in session, `TenantDb`
scopes every read and stamps every write, and per-workspace keys bind every sealed record to its
workspace. The dashboard runs live checks (no messages without a workspace id, conversation
members all belong to the workspace, archive records don't open as another workspace).

## Incidents

A simple register: title, severity, when it was noticed, whether personal data is affected, the
CERT-In 6-hour report deadline (flagged when overdue), and when the Data Protection Board was
notified. It does not file reports for you.

## Indian law checklist (for your legal review)

- **DPDP Act 2023 / Rules 2025**: notice to users that chats are archived and may be disclosed
  under law (update the privacy notice); purpose and retention limits per client; breach notice to
  the Board and affected people; reasonable security safeguards (encryption, access control, audit).
- **CERT-In Directions (2022)**: 6-hour incident reporting; log retention (CERT-In asks for 180
  days of ICT logs kept in India): set activity retention accordingly and host in India if required.
- **Bharatiya Sakshya Adhiniyam 2023 s.63**: certificate for electronic records; the template in
  each pack must be completed and signed.
- **BNSS 2023** (e.g. s.94 production orders): record the provision in the legal basis.
- Sector and contract rules (RBI, SEBI, IRDAI, healthcare) may need longer or shorter periods.

## API

| Method       | Path                                                                                                 | Permission                             |
| ------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------- |
| GET          | /v1/compliance/me                                                                                    | signed in                              |
| GET          | /v1/compliance/overview                                                                              | compliance.view                        |
| GET/PUT      | /v1/compliance/grants[/:userId]                                                                      | view / owner                           |
| GET/PUT      | /v1/compliance/retention                                                                             | view / compliance.retention            |
| GET/POST     | /v1/compliance/holds, POST holds/:id/release                                                         | view / compliance.holds                |
| GET          | /v1/compliance/keys, POST keys/rotate                                                                | view / compliance.keys                 |
| GET/POST     | /v1/compliance/backups, POST backups/:id/verify, POST restore                                        | view / compliance.backups              |
| GET/POST     | /v1/compliance/exports, POST exports/:id/decision, POST exports/:id/cancel, GET exports/:id/download | view / export.request / export.approve |
| GET          | /v1/compliance/audit, POST audit/verify                                                              | compliance.audit                       |
| GET/POST/PUT | /v1/compliance/incidents[/:id]                                                                       | view / compliance.incidents            |
| GET          | /v1/evidence/public-key, POST /v1/evidence/verify                                                    | public                                 |
| …            | /v1/platform/legal/{me,people,requests,…}                                                            | Console Admin + legal role             |

Realtime: `compliance:changed { area }` to the owner and people with compliance roles.

## Operations

- Set `COMPLIANCE_MASTER_KEY` before going live, and keep an offline copy.
- Encrypt the MongoDB data volume; keep TLS on the HTTPS proxy in front of the gateway.
- Optional: `COMPLIANCE_KEYS_MONGO_URL` to put wrapped keys on another server.
- Storage: the archive adds roughly one encrypted copy per message version; backups add the rest.
  Watch disk usage on the dashboard's numbers and size retention accordingly.
