# Plan expiry

Kunal, 2026-12-24: when an organization's plan ends and isn't renewed, SampConnect reminds people before
the end date, shows "Your Subscription Has Expired!" when it ends, gives a grace period, then pauses calls
and new messages until renewal. Nothing is ever deleted, and Chat with Support keeps working.

Naming: the people who run SampConnect are **Console Admins** (Console → Subscriptions & billing → Plan
expiry). An organization's owner and admins are its **Super Admins**; only the **owner** sees Renew.

## Which organizations follow dates

| Source    | End date                                                                                             | Renew                                     |
| --------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `manual`  | A plan the Console Admin assigned by hand with an end date (Plans & billing → Organizations)         | Console Admin: Renew (new end date)       |
| `partner` | Organizations made by SampForce follow their SampForce plan dates (`PUT /v1/partner/orgs/{id}/plan`) | In SampForce; SampConnect follows at once |

Stripe subscriptions follow Stripe's payment rules; trials and plans without an end date never lock.

## Stages (worked out on every request, from the dates and the server clock)

| Stage      | When                                        | Access                                                         |
| ---------- | ------------------------------------------- | -------------------------------------------------------------- |
| `active`   | Before the reminder window                  | Everything                                                     |
| `reminder` | 30, 15, 7, 3, 1 days before the end (rules) | Everything; banner with countdown ring (blue → amber → red)    |
| `grace`    | End date until end + grace days (7)         | Everything; "Your Subscription Has Expired!" card (once a day) |
| `locked`   | After the grace period                      | **Read only** (default) or **Full lock** (rules)               |

- **Read only:** every read (history, files, settings), the message sync, receipts and presence. Calls,
  meetings and new messages are refused with `403`, `details.reason = "plan_locked"`.
- **Full lock:** only signing in and out, own settings, notifications, billing and renewal, support.
- **Always open:** `/v1/auth`, `/v1/me`, `/v1/notifications`, `/v1/billing`, `/v1/support` (Help →
  Support and "Request quotation"), `/v1/plan-expiry`, and messages in a **support chat**: a partner's
  support conversation, or any chat with a guest from support in it (SampForce's Console Admins join
  client organizations as guests). The same check runs on the live connection (`message:send`).
- A Console Admin **Unlock until** date gives full access back for a while; **Extend** moves the end date;
  **Renew** sets a new term (manual plans) and everything unlocks at once.

## Notices (the sweep, every 5 minutes)

Each stage is recorded once per organization and end date (`plan_expiry_events`, unique key), so several
servers never notify twice. Each stage sends an in-app notification (`plan_expiry`) to everyone and,
with **Email** on, an email to the Super Admins (owner and admins) through the organization's SMTP. After a
renewal from `grace` or `locked`, the app shows **Welcome back!** once (per browser) for a week.

## Console

**Subscriptions & billing → Plan expiry:** default rules (on/off, reminder days, grace days, read only or
full lock, email on/off, extra words per stage), the **Expiring soon** list (filter by stage) with Extend,
Renew, Unlock, Message and each organization's own rules (read only, full lock, never lock, back to
defaults). Every change is in the Console audit log and the organization's audit log
(`plan.reminder_sent`, `plan.expired`, `plan.locked`, `plan.renewed`, `plan.extended`, `plan.unlocked`, …).

## Animations

Each plays once, never loops, uses only transform and opacity, and is off with reduce motion (device or
Settings → Appearance). Countdown ring fills once; lock shackle closes once with a fade and slide-up card;
Welcome back bursts 18 pieces (8 on phones with ≤4 cores or ≤2 GB) and closes after 9 seconds.

## API

| Route                                             | Who                                                             |
| ------------------------------------------------- | --------------------------------------------------------------- |
| `GET /v1/plan-expiry`                             | Anyone in the organization: stage, dates, `canRenew`, `renewIn` |
| `GET /v1/platform/plan-expiry`                    | Console Admins (`billing.manage`): rules, list, counts          |
| `PUT /v1/platform/plan-expiry/rules`              | Default rules                                                   |
| `PUT /v1/platform/plan-expiry/orgs/{id}/override` | `{ override: {…}                                                | null }`                                           |
| `POST /v1/platform/plan-expiry/orgs/{id}/extend`  | `{ until }`                                                     |
| `POST /v1/platform/plan-expiry/orgs/{id}/renew`   | `{ endsAt }` (409 for SampForce organizations)                  |
| `POST /v1/platform/plan-expiry/orgs/{id}/unlock`  | `{ until                                                        | null }`                                           |
| `POST /v1/platform/plan-expiry/orgs/{id}/message` | `{ text }`                                                      |
| `PUT /v1/partner/orgs/{externalOrgId}/plan`       | Partner key: `{ planName, endsAt                                | null, graceEndsAt? }`→`{ stage, access, endsAt }` |

## Not done yet

- SampForce must call `PUT /v1/partner/orgs/{id}/plan` when a client's term is set, renewed, extended or
  ends (SampForce change). Until it does, SampForce organizations never lock here.
- The phone app (Expo) gets the server's refusals and the `plan_expiry` notifications, but has no
  expired card of its own yet.
- Emails are in English.
