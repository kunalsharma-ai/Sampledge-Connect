# SampConnect Console (Console Admin)

The SampConnect Console is where **the SampConnect team** runs SampConnect: client workspaces,
plans and billing, usage and health, suspensions and deletion, what each workspace's people may
do, every workspace's activity (including password changes, never passwords), reported Network
content, platform integrations, Console Admins and an audit log of what they did. Nothing here
needs a server setting or a restart.

## Its own address and its own sign-in

- **Address:** `https://<your SampConnect address>/console`. It is never inside a workspace: the
  old in-app "Console Admin" page only forwards to `/console`.
- **Console accounts only.** Console Admins are accounts in a reserved space
  (`sampconnect-console`), separate from every workspace and from SampConnect Network:
  - a console account can't sign in to the app (`/login`), and a workspace account can't sign in
    to the console;
  - the console keeps its own session in the browser, so being signed in to a workspace and to the
    console at the same time never mixes them up.
- **Two-step verification is optional** (since 2026-12-21). At the first sign-in the console only
  asks the person to choose their own password when they got a temporary one. Turn two-step on
  (or off again) in **My account** (last item in the console menu): authenticator QR code, ten
  one-time recovery codes, new recovery codes with a current code, and turning it off needs the
  password and a current code. Everything is audit logged (`auth.mfa_*`). The console suggests it
  but never forces it; `PlatformMe.twoStep` says whether it is on.
- Sign-in page: **Remember me** (off: the server ends the session 24 hours after sign-in and the
  browser ends it when closed; see docs/sign-in.md → Remember me), show/hide password, **Forgot
  password?** (emails a reset link to the console account with the SMTP settings from the
  database), recovery codes for a lost phone.

## Two levels only

1. **SampConnect Console** (your team) sells SampConnect and creates each client with
   **Organizations → New client**: company details, the owner, an optional billing contact, the
   plan, seats, billing interval and free trial. SampConnect creates the workspace, assigns the
   plan and emails the Console Admin an activation link (docs/email.md; copy it from
   the console when email isn't set up; "Send the Console Admin a new invitation" on the workspace page).
2. **Client workspace:** the owner signs in, runs billing, branding, integrations and
   administration (owner-only), and adds members.
3. Members get their own sign-in and the features their role and the plan allow. Members never
   create workspaces.

**Who creates workspaces** (Organizations tab): self sign-up at `/register` is **closed by
default on live servers** (`NODE_ENV=production`) and open in development. Turn it on or off
there; when closed, `/register` explains that the SampConnect team sets workspaces up. Free
personal SampConnect Network accounts (`/signup`) are not affected.

## The first Console Admin

**From the browser (recommended).** Open `https://<your SampConnect address>/console/setup` (or
just `/console`; it opens on the setup form by itself while setup is open). Enter your name, your
work email and a strong password (at least 12 characters), then **Send code**. Enter the 6-digit
**one-time code** and press **Verify and create Console Admin**. You are signed straight in.
Two-step verification is optional: turn it on later in **My account**.

**The one-time code** (every setup, also in the first 30 minutes):

- When this server can already send email (legacy `SMTP_*` env, since the console's own
  Integrations → Email can only be filled in after setup), the code is **emailed to the address
  you typed**, which also proves that address. Otherwise, or if sending fails, it is printed in
  the API log: `docker compose logs api | grep -A3 "one-time code for"`.
- 6 digits, works **once**, for **10 minutes** (`ONE_TIME_CODE_MINUTES`); **5 wrong tries** throw
  it away (`ONE_TIME_CODE_MAX_ATTEMPTS`). "Send a new code" works after 30 seconds and replaces
  the old code. Sending is limited per IP (`console_setup_code_ip`, 6 an hour). Only a keyed hash,
  bound to the email, is stored (`console_setup.verify`).
- After the no-code window, sending a code also needs the long setup code below.
- Audited in the console audit log: `platform.admin_setup_code_sent` (with `sentTo`: email or
  log), `platform.admin_setup_code_failed`, and `platform.admin_setup` with `oneTimeCode: true`.

- **No code for the first 30 minutes after the API starts** (`CONSOLE_SETUP_OPEN_MINUTES`). The
  person installing the server is right there, so the page just works. Restarting the API opens
  the window again.
- **After those 30 minutes**, the page also asks for the one-time **setup code** the API prints in
  its log, so a forgotten server can't be taken over later by a stranger who finds the page:

  ```
  docker compose logs api | grep -A6 "no Console Admin yet"
  ```

  The code works **once** and for **24 hours**; only its hash is stored (collection
  `console_setup`). Opening the page after it ran out prints a new one in the log, and so does
  restarting the API. With several API containers, use the code from the newest log line (each
  container counts its own 30 minutes).

- Setup **closes for good** as soon as any Console Admin exists: the page shows the normal sign-in
  and `POST /v1/console/setup` answers 409 (`setup_closed`). Two people submitting at once can't
  both win (setup is claimed atomically).
- Weak passwords are refused (400). Wrong or expired codes answer 403 (`setup_code_invalid`);
  attempts are limited per IP (`console_setup_ip`, 10 an hour). The new admin is recorded in the
  console audit log as "First Console Admin created on the console setup page", with `withCode`
  saying whether the code was used.
- API: `GET /v1/console/setup` → `{ needed, codeRequired, openUntil, emailReady }`,
  `POST /v1/console/setup/code` with `{ setupCode?, name, email }` → `{ sentTo, email, expiresAt,
resendAfter }`, then `POST /v1/console/setup` with `{ setupCode?, emailCode, name, email,
password }`. All are public on purpose and do nothing once set up.

### Email sign-in codes (optional)

Console accounts can switch on **My account → Security → Email sign-in code** (off by default).
After the password, sign-in then asks for a 6-digit code emailed to the account ("Check your
email", Send a new code after 30 s, at most 4 codes per sign-in). Same rules as above: once, 10
minutes, 5 wrong tries end the sign-in. Turning it on needs email set up and a code from your inbox;
turning it off needs your password. When the authenticator app is also on, sign-in asks for the
authenticator code instead. If email stops working later, the sign-in code is printed in the API
log so the server owner isn't locked out. API: `GET /v1/auth/email-code`,
`POST /v1/auth/email-code/start|enable|disable`, `POST /v1/auth/mfa/resend`; the login answers
`mfaRequired` with `methods: ['email']` and `sent`. Audit: `auth.email_code_enabled|challenge|
failed|disabled`. Workspace accounts get 403 (console only).

**From the server.** Still works, for example to reset a lost console account:

```
docker compose exec api node dist/platform/console-admin-cli.js --email you@company.com --name "Your Name"
```

It prints a one-time temporary password. Sign in at `/console` and choose your own password
(two-step verification is optional, in My account). Running it again for an existing console
account resets its password and two-step verification (for a lost phone).

Add everyone else in **Users & access → Console Admins** (name, email, role): they get an email
to choose a password.

**Upgrading (migration 091):** every existing Console Admin becomes a console account with the
same email and the same password, which they must change at their first console sign-in. Their workspace accounts stay exactly as they were, without
console access. `PLATFORM_ADMIN_EMAILS` still works as a bootstrap, but only for console
accounts.

### "Organization registration isn't working"

That is expected on a live server: `/register` is closed, so it shows "Workspaces are set up by
the SampConnect team" and the sign-in page's link reads "Get SampConnect for your company". To
add a company:

1. Create the first Console Admin at `/console/setup` (once).
2. Sign in at `/console` (turn on two-step verification in My account when you like).
3. **New client** (on the Command centre or under Organizations): company, owner, plan.
4. Send the owner the invitation link shown at the end (it is emailed too when SMTP is set up).
   The owner chooses a password and signs in at `/login`, then adds members.

To let companies sign themselves up instead, turn on **Organizations → Who creates workspaces**.

If `console-admin-cli.js` is "not found", the server is running an image from before the
console (PR #186): rebuild or pull the latest `api` image and run `docker compose up -d` first.

## Mobile

Phones open the console in the browser at `/console`; the phone app has no console screens.

## Roles

Console Admins are console accounts stored in the `platform_admins` collection. Each has one
role:

| Role                      | Can                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| Console Admin (`owner`)   | Everything, including permissions, activity retention, Console Admins and deleting orgs     |
| Console Manager (`admin`) | Everything except permissions, retention, Console Admins and deleting organizations         |
| Billing (`billing`)       | Overview, organizations (read), plans, plan assignment and payments                         |
| Support (`support`)       | Overview, organizations (read), the support view, all activity and the audit log            |
| Moderator (`moderator`)   | Overview, SampConnect Network reported content and the Content Studio rules (docs/posts.md) |

The permission list is `PLATFORM_PERMISSIONS` in `packages/contracts/src/platform.ts`, and
`platformCan(role, permission)` is the single check used by the API, web and mobile.

There is always at least one Console Admin: removing or demoting the last one returns 409.

## The first Console Admin (bootstrap)

`PLATFORM_ADMIN_EMAILS` in the API's env is only a bootstrap. While **nobody** holds the super
admin role, a listed account becomes Console Admin the first time it signs in or opens the console,
and is shown as "From the server's first Console Admin setting". After that the setting is ignored;
add everyone else in **Console Admins**.

Pin the entry to your organization so a same-named email in another organization can't claim it:

```
PLATFORM_ADMIN_EMAILS=sampconnect-hq:you@example.com
```

A bare email (`you@example.com`) still works but matches that email in any organization.

**Upgrading:** before this console, every email in `PLATFORM_ADMIN_EMAILS` was an operator. Now
only the first listed person to sign in becomes Console Admin; add the others in Console Admins
with the role they need.

## Organizations

- **List and search** by name or address, filtered by All, Active, Suspended or Being deleted,
  with plan, members, storage and last activity.
- **Create** an organization with its Console Admin's name and email (they get an activation link),
  and optionally a plan.
- **Rename** it (its address stays the same).
- **Plan:** assign a plan and subscription state by hand (invoice, bank transfer). Organizations
  that pay online through Stripe change their own plan from Billing.
- **Suspend** with a reason. Everyone in it is signed out on every device at once (sockets are
  cut, refresh tokens stop working, the session status cache is cleared), and signing in shows
  "This organization’s access to SampConnect is suspended. Contact SampConnect support." Nothing is deleted.
  **Reactivate** lets them back in.
- **Delete** (Console Admins only): type the organization's address to confirm. People are signed
  out straight away and **everything is erased after 30 days** (`ORG_DELETION_GRACE_DAYS`) unless
  someone cancels. The hourly purge removes every document with that organization's id in every
  collection, its files, its Console Admins and the organization itself, and writes
  "Erased an organization" to the audit log. Organizations with an active Stripe subscription
  must cancel it first.
- You can't suspend or delete the organization you are signed in from.

## Support view

The support view shows what support needs to troubleshoot: members (role, status, two-step,
devices, last seen), signed-in devices, integrations and whether they work, sign-in settings, and
recent sign-in failures and security events. It never shows messages, files or secrets, and it
never signs in as anyone. Opening it is written to the organization's own audit log
("SampConnect support opened the support view"), so their admins can see it.

## Permissions: what each organization's people may do

Console Admins decide what owners, admins, members and guests may do in every organization
(Console → **Permissions**), and can give one organization its own rules (its page →
**Permissions**). Organization owners can't change these; SampConnect is the top authority.

- Each organization uses its own rules if a Console Admin set them, otherwise the default for every
  organization, otherwise SampConnect's standard (`TENANT_ROLE_GRANTS`).
- The matrix covers every organization-level control: managing the organization, adding people,
  changing roles and resetting passwords, signing devices out, the audit log, integrations,
  recordings and minutes, the Client Inbox, messaging channels, the AI assistant,
  organization-wide analytics, chat theme rules, everyone's tasks and approvals, the directory,
  and starting conversations and channels (`TENANT_PERMISSIONS` with labels in
  `TENANT_PERMISSION_INFO`).
- The server enforces it on every request: the signed-in person's grants are resolved with
  their session (`TenantContext.grants`, cached 30 seconds in Redis with a version that every
  change bumps), and every check goes through `tenantCan(ctx, permission)`. `GET /v1/me`
  returns `permissions` for the apps. A change takes effect within 30 seconds everywhere.
- Changing an organization's rules is written to its own audit log ("Permissions changed by
  SampConnect"). Conversation-level rules (who may post or moderate inside one conversation)
  are unchanged.

Only Console Admins change permissions; Console Admins and support can look.

## Passwords

Nobody can see a password: SampConnect only stores a one-way hash (Argon2id). What Console Admins
see instead is every password event in every organization, under **Activity → Passwords &
security**, with who, when, the IP address and the device:

| Event                                            | When                                                                              |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| Changed their password (`auth.password_changed`) | Someone changed their own (Settings → Password), or chose a new one after a reset |
| Wrong current password when changing it          | A failed attempt to change it                                                     |
| Reset someone's password                         | An owner or admin gave a member a temporary password                              |
| SampConnect required a new password              | A Console Admin forced a reset                                                    |
| Asked to set a new password                      | Sign-in stopped until a new password is chosen                                    |
| Failed sign-in                                   | Wrong password (already recorded)                                                 |

- **Change your own** (web Settings → Password, mobile More → Settings → Password,
  `POST /v1/auth/password`): needs the current password; your other devices are signed out.
- **Admin reset** (Administration → Members → Reset password, `POST /v1/users/:id/password`):
  needs `members.manage`; only owners reset owners. The person is signed out everywhere and
  must choose their own password at the next sign-in.
- **Force a new password** (Console Admin, organization page → Support view → Force new password,
  `POST /v1/platform/orgs/:id/people/:userId/password-reset`): signs the person out of every
  device; their next sign-in asks for a new password (login answers 403 with
  `details.reason: 'password_change_required'`, and the apps show a New password field and send
  `newPassword`). It must differ from the old one.

## Activity in every organization

Console → **Activity** shows every organization's audit log in one place, newest first, and
live: sign-ins and failed sign-ins, password changes and resets, two-step changes, people and
role changes, devices signed out, exports, integrations, billing, recordings and AI use. Search,
filter by kind and date, open one organization's activity from its page, and **Export CSV**
(up to 50,000 rows; the export itself is audited). Message contents and passwords are never
recorded.

**Keep for** sets how long organization activity is kept (forever by default, or 90 days to
5 years). An hourly job deletes older entries. The Console Admins' own audit log is always kept.
Only Console Admins change it.

## Occasion themes

Platform configuration → **Occasion themes** turns festive looks on or off for everyone and sets how
many days before and after each occasion they run ([occasion-themes.md](occasion-themes.md)).
My Calendar has no console view of anyone's events, only its feature switches.

## Audit log

Every Console Admin action is recorded in the global `platform_audit` collection: who (name, email
and their organization), what, which organization, the reason when there is one, and the IP
address. Filter by area (Organizations, Billing, Moderation, Admins, Integrations, Support).
Actions that affect an organization (suspension, reactivation, deletion, rename, support view)
are also written to that organization's own audit log.

## Live sync

Everything updates live on every Console Admin's devices through `platform:changed`
(`{ area: 'orgs' | 'admins' | 'billing' | 'audit' | 'me' | 'permissions' | 'activity', tenantId? }`), sent to the
`platform:admins` room. A person whose role changes or who is removed sees it at once. After a
reconnect, open console screens reload. Console actions need a connection; offline, they say so
instead of queueing, and the risky ones carry an idempotent `clientActionId`.

## API

All routes are under `/v1/platform` and need a console account with a role and two-step
verification on (`403` otherwise). New in the console release: `POST clients` (New client),
`POST orgs/:id/owner-invite`, `GET|PUT signup-policy`, `POST admins/console`; `GET me` also
answers before two-step is on (`twoStepRequired: true`). Public: `GET /v1/auth/signup-options`.
Sign-in: `POST /v1/auth/login` with `console: true`.

`GET me`, `GET overview`, `GET health`, `GET health/history`, `GET|PUT health/alerts`,
`POST health/alerts/:id/take`, `POST health/alerts/test` ([monitoring](monitoring.md)), `GET notices`, `PUT notices/maintenance`, `POST|PUT|DELETE notices/announcements` ([maintenance](maintenance.md)), `GET config`, `GET config/preview`, `POST|DELETE config/draft`, `POST config/draft/publish`, `GET|POST|DELETE config/versions`, `POST config/versions/:id/restore` ([drafts and versions](configuration.md)), `GET|POST orgs`, `GET|PATCH orgs/:id`,
`GET orgs/:id/support`, `POST orgs/:id/suspend`, `POST orgs/:id/reactivate`,
`POST|DELETE orgs/:id/deletion`, `PUT orgs/:id/plan`, `GET|POST admins`,
`PATCH|DELETE admins/:id`, `GET accounts?q=`, `GET audit`, `GET|PUT permissions`,
`GET|PUT orgs/:id/permissions`, `POST orgs/:id/people/:userId/password-reset`, `GET activity`,
`GET activity/export`, `GET|PUT activity/retention`, `GET feature-control`,
`GET feature-control/:key`, `POST feature-control/bulk`, `PUT feature-control/order`,
`GET|PUT orgs/:id/sections` ([feature-control.md](feature-control.md)). The plan catalog
(`/v1/platform/billing/...`), platform integrations (`/v1/platform/integrations`) and Network
moderation keep their existing routes and now check the matching permission.

`apps/api/test/platform.test.ts` covers bootstrap, role limits, the last Console Admin, suspension
end to end, deletion and the purge, the support view, the audit log and live updates.
`apps/api/test/platform-controls.test.ts` covers permissions per organization and as the
default, password change, admin reset and forced reset, activity paging, filtering, export and
retention.

## Streaks & rewards

Features & modules → Streaks & rewards controls every rule of streaks, ranks, challenges and points for all workspaces and personal accounts, with a change log, protected days, recovery requests and corrections per person. Permission `engagement.manage`. See [streaks.md](streaks.md#console).
