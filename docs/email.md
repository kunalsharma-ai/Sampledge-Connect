# Email: SMTP, account invitations and the delivery log

All email goes through one service, `MailerService` (`apps/api/src/mail/`): invitations, password
resets, sign-in codes, meeting mail and alerts. There is no separate sender per app or workspace.

## Set up (Console → Platform configuration → Email (SMTP))

Host, port, encryption, username, password, sender name and address, reply-to, connection timeout.
An organization can use its own mail server in **Integrations → Email (SMTP)**; without one it uses
the platform's. Account emails (invitations, resets, suspensions) also fall back to the platform's
server when the organization's own is switched off or fails.

| Provider                | Port and encryption | Notes                                                       |
| ----------------------- | ------------------- | ----------------------------------------------------------- |
| Gmail, Google Workspace | 465 TLS or 587      | Needs an app password; the sender must be that mailbox      |
| Zoho, Yahoo, iCloud     | 465 TLS or 587      | Needs an app password                                       |
| Microsoft 365           | 587 STARTTLS        | SMTP sign-in must be allowed for the mailbox (Admin center) |

- Port 465 always speaks TLS from the first byte, so that is used whatever encryption is chosen
  (before 2026-12-24 465 with STARTTLS could never connect).
- The password is encrypted with `SETTINGS_ENCRYPTION_KEY`, never returned by the API and never
  logged. If that key changes the screen asks for the password again.
- `SMTP_*` in `environment/api.env` still works as a first-run default.
- Links in emails use `PUBLIC_WEB_URL`; the screen warns when it is a localhost address.

**Connection status** is never "Connected" just because settings were saved:

| Status                            | Means                                                     |
| --------------------------------- | --------------------------------------------------------- |
| Saved, not checked                | Nothing was tried with these settings                     |
| Sign-in works, sending not tested | The server accepted the username and password             |
| Connected                         | The server also accepted a real email with these settings |
| Not working                       | The last check failed; the reason is shown                |

Changing any setting starts again. **Test connection** stops before signing in, **Verify
authentication** signs in, **Send test email** sends one with the saved settings.

## Templates

Every email has its own template: 39 kinds, listed in `apps/api/src/mail/templates.ts` and shown in
**Console → Email (SMTP) → Templates**, where each can be seen on a computer or phone, light or dark,
as plain text, in a client's colour, and sent to an address as a test. Samples use invented names;
their links and codes open nothing.

- One layout, `renderMail` in `mail/layout.ts`: tables and inline styles, 600px, a VML button and
  plain colours for Outlook on Windows, `prefers-color-scheme` and `[data-ogsc]` for dark. Never
  write HTML for an email elsewhere, and give every new email a row in `templates.ts`.
- An organization's name, logo and colour are used in its emails. White text is kept readable on any
  colour (`deep`). Without a colour of its own, security is blue, meetings indigo, connections teal.
  Warnings, problems and cancellations keep their own colour for everyone.
- An organization that hides the SampConnect name gets pictures without our logo.
- Pictures are in `apps/api/assets/email`, drawn by `scripts/render-email-art.mjs`. In the HTML they
  are `cid:sc-<name>`; `MailerService` attaches them, so they show without "download images" and when
  the server isn't public. An organization's own logo is a normal image address.
- Business campaigns use `business/marketing/campaign-mail.ts`: only the business's own look.

## Delivery log

Every email is a row in `email_deliveries` for 90 days: recipient, sender, subject, category,
organization, person, tries, the server's answer and the reason of a failure. Codes in subjects are
masked, and meeting titles are not kept.

- `pending` being sent, `queued` tried and trying again, `sent`, `failed`, `bounced` (reserved: no
  bounce feed is connected). **Sent means the mail server accepted it**, not that it was delivered.
- Temporary failures are tried again after 1, 5, 15, 60 and 180 minutes while the email is still
  useful (a reset link for 30 minutes, an invitation until it expires). A refused address is not.
- The message itself is kept, encrypted, only until it is sent or no longer useful. **Retry** and
  **Retry all failed** use it. A replaced or cancelled invitation can't be sent again.

## Invitations

Creating an account, in the console or in an organization, always calls `InvitationsService.create`
(`apps/api/src/invitations/`). Nobody types or sees a password: the person gets an email with
the organization, their role, their email address, the sign-in page, steps, expiry and a support
contact, opens `/activate` and chooses a password. Opening the link proves that the address is theirs.

- One invitation per account. Only the SHA-256 of each link is stored. A link works once, for 1 to
  30 days (**Invitation links work for**, default 7).
- **Send again** replaces the link; the old one stops working. The same invitation can be sent once a
  minute, so repeated clicks send one email. **Cancel** ends the link and deactivates the account.
- A reminder goes out a day before the end. An ended link offers "Email me a new invitation", which
  goes to the same address.
- **Forgot password** on an account that was never activated sends the invitation again.
- When the email can't be sent, the answer holds the link once so the administrator can pass it on.
  When it was sent, only the invited person has it.
- Only someone who may invite people, and holds at least the powers of the invited role, can send
  again or cancel (the console: `orgs.manage`, or `admins.manage` for its own team).
- Audit: `member.invitation_sent|resent|revoked`, `member.account_activated`; the console also logs
  `platform.org_invitation_resent|revoked`.

Role names in emails: **Console Admin** is SampConnect's own team. **Super Admin**, **Admin** and
**Member** are an organization's.

## API

| Route                                                                      | Who                   |
| -------------------------------------------------------------------------- | --------------------- |
| `GET`, `PUT /v1/platform/email`                                            | `integrations.manage` |
| `GET /v1/platform/email/templates`, `…/templates/:id`, `POST …/:id/test`   | `integrations.manage` |
| `POST /v1/platform/email/check`, `/test`                                   | `integrations.manage` |
| `GET /v1/platform/email/log`, `POST …/log/:id/retry`, `…/log/retry-failed` | `integrations.manage` |
| `GET /v1/admin/invitations`, `POST …/:userId/resend`, `…/revoke`           | `members.invite`      |
| `/v1/platform/orgs/:id/invitations` (the same)                             | Console               |
| `POST /v1/auth/invitation`, `…/accept`, `…/renew`                          | The link              |

`POST /v1/users` answers the person plus `invite`. `temporaryPassword` in the request is ignored.

Tests: `apps/api/test/account-email.test.ts` runs all of this against a real SMTP server.
