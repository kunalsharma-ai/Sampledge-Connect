# Full Console Admin control

The Console Admin owns the platform: every organization, user, role, subscription and feature can be
changed from `/console`, without the client's approval. A client's Super Admin or Admin can never undo
it. Everything here is checked on the server and written to the audit log.

The hierarchy itself is in [hierarchy.md](hierarchy.md); console sign-in and staff roles are in
[console-admin.md](console-admin.md); sending email is in [email.md](email.md).

## Lifecycle

| State      | Sign-in | Subscription | Data                                  | Back with               |
| ---------- | ------- | ------------ | ------------------------------------- | ----------------------- |
| Active     | yes     | runs         | kept                                  |                         |
| Suspended  | no      | runs         | kept                                  | Reactivate              |
| Lockdown   | no      | runs         | kept                                  | Reactivate              |
| Terminated | no      | ended        | kept                                  | Reinstate (both return) |
| Archived   | no      | runs         | kept                                  | Restore                 |
| Erased     | never   | gone         | erased, 30 days after it is asked for | can't be undone         |

They are separate steps. Permanent deletion exists only in the archive and needs `orgs.delete`, the
organization's address typed and your password. Leaving Terminated or Archived returns to what was
there before: an organization that was locked down stays locked down. Someone who pays online must
have that subscription ended first, so nobody is charged for a closed organization.

Users have the same choices one by one ([account-management.md](account-management.md)), and Terminate.
That includes the primary Super Admin and personal accounts, found in **Users & identity**.

## Lockdown

**Emergency lockdown** suspends the organization, ends every session on every device and its live
calls, refuses its guest links, booking links, module keys and webhooks, and stops new sign-ins, in one
action with a reason. It can also make
everyone choose a new password next time. A billing problem never blocks it.

## Rules

- What the console decides about a person (role, primary Super Admin, suspension and so on) shows
  as **Set by SampConnect** in the client's own Users screen. `consoleLock` stops the client from
  changing that account's state and `roleLock` its role. When adding someone the lock is off by
  default; when changing a role it is on.
- **Denied permissions** can be set for a whole organization or one person. They win over every role,
  the Super Admin's too, on the next click.
- The console can also stop an organization from changing its own role rules or sign-in rules.

## Security

Organization, **Security & rules**: alerts, who is signed in where (end one session or all),
sign-in rules and two-step verification. **Security & compliance, Sign-in & copy protection**: alerts of every
organization and the password rules for everyone. New rules apply when a password is chosen; nobody
is signed out. Nobody ever sees a password: a reset ends the sessions and asks for a new one.

## Teams

**Teams & chats** adds, edits, removes and restores teams, and archives or reopens groups and channels.
It shows names and sizes only. One-to-one chats are never listed and nothing written is ever shown.

## Subscriptions

Start a trial, extend, renew, suspend and end, next to the plan. User places stay one total
number, never a number per role.

## Preview

**Preview** beside a user opens the app as that person sees it, without their password. It needs a
reason, lasts 30 minutes, opens once from a one-minute code, and is read-only.

- It shows menus, settings, administration and the organization's setup. `auth/preview-gate.ts` is
  an allow list, so a new route is hidden until someone adds it. Private sections say that they are.
- Messages, files, calls, calendars, tasks and notes are refused by the server.
- The start, each part opened and the end are in the console's audit log and in the organization's.
- It ends at once when whoever started it signs out, is suspended or loses `orgs.preview`. It also works
  for a suspended person or organization, because that is often what is being looked into.

## Apps

The emergency switch in **Features & modules** turns one or more features off for everyone at once.
Rules for plans and clients are kept, and nothing is deleted. `apps.desktop` and `apps.mobile` are
features too: the app shows that it is switched off and comes back by itself.

## Dashboard

The Overview counts organizations and users by state, subscriptions, places, use, email and
features, with alerts and the latest console actions, for the chosen days. Organizations, users and
the audit log can be exported as CSV.

## Audit

Every entry has who, when, the organization, the target, before, after and the reason. Entries are
chained by hash: **Check for tampering** finds one that was changed or removed. Entries from before
migration 153 are not part of the chain.

## Limits

- Requiring a verified email for personal sign-up is not a setting here.
- The AI emergency switch stops every AI action; screens that only read old AI results may still open.

## Tests

`apps/api/test/console-control.test.ts` runs the actions with two client organizations, all four
roles and a console account that may only see billing.
