# Business (third side: Work | Connect | Business)

Kunal (2026-12-16): Business features are for growing a business (talking to customers, leads,
sales), so they are **not part of Work**. They live on a third side, **Business**, next to the
Work | Connect switch, and only selected people ever see it.

Plan with the full roadmap, WhatsApp Business and competitor comparison:
https://claude.ai/artifact/Y5ENedF577UB8j7yVbEjPF

## Who gets it

1. **SampConnect (console) decides first.** Console → Organizations → a workspace →
   _Features & limits_ → **Business** card: turn Business on, choose the modules this workspace
   may use, and how many people may have it (the owner included; empty = no limit). Needs the
   console `billing.manage` permission; `orgs.view` can look. Saved as platform overrides on the
   `business.*` features plus `tenants.limits.maxBusinessSeats`, audited as
   `platform.business_changed`. The same card sets how many messages a day the workspace may send to
   people on SampConnect and whether it may write to everyone (docs/broadcasts.md → SampConnect), and
   how many chatbots, websites with chat, new website chats a day, products and services to book it may have, and
   whether its shop may take payments online.
2. **The owner then picks the people.** Settings → Workspace → **Business access** (owner, or a
   Super Admin given `business.manage`). Each person gets a seat and some of the allowed modules.
   The owner always has a seat with every allowed module. Guests can't have Business. When all
   seats are used the switch is greyed out with "Ask SampConnect for more".
3. **Everyone else never sees it.** No Business switch, no menu entries, no tabs, and every
   `/v1/business/*`, `/v1/inbox/*` and `/v1/connectors/*` call answers 403 with
   `details.reason = 'business'` and `why` (`off`, `module_off`, `no_seat`, `not_given`).

Business features are the only catalogue features that default **off** (`defaultAccess: 'off'`
in `BUILT_IN_FEATURES`): a plan without a rule for them doesn't include them. A plan rule or a
console override turns them on. Turning Business off hides it at once on every device (live via
`business:changed` and `entitlements:changed`); nothing is deleted, and turning it on again
brings the data back.

### A section is missing

New sections are never switched on by themselves. Checked in this order:

1. **Console** → Organizations → the workspace → Features & limits → Business: the section has a tick **and
   Save Business was pressed**. Choices not saved show a "Not saved yet" bar. A workspace set up before a
   section was built has it off until somebody chooses it.
2. **Settings → Business access**: the owner has every section that is on. Everybody else, other Super Admins
   too, keeps the sections they were given; "Give all sections" adds the new ones. The role _Business
   administrator_ also gets later sections by itself.
3. **Console → Sections & menus** can hide a section for everyone.

`GET /v1/business/me` says what is missing (`more.notGiven`, `more.notOn`), and the Business menu shows it
as **More sections** with who can add each. Members only hear of sections the workspace has.

## Modules

| Module (feature key)                  | Phase | Status                                |
| ------------------------------------- | ----- | ------------------------------------- |
| Business Inbox (`business.inbox`)     | 1     | Built (client-inbox engine)           |
| CRM & Leads (`business.crm`)          | 1     | Built                                 |
| Business profile (`business.profile`) | 1     | Built                                 |
| Broadcasts                            | 2     | Built (docs/broadcasts.md)            |
| Campaigns                             | 3     | Built (docs/campaigns.md)             |
| Ads                                   | 3     | Not built, hidden                     |
| Automation                            | 2     | Built (docs/automation.md)            |
| Chatbot, live support                 | 2     | Built (docs/chatbot.md)               |
| Website Chat                          | 2     | Built (docs/website-chat.md)          |
| Catalogue & Shop, Orders & payments   | 2     | Built (docs/shop.md)                  |
| Bookings                              | 2     | Built (docs/bookings.md)              |
| Analytics & Reports                   | 3     | Built (docs/business-reports.md)      |
| Loyalty & Feedback                    | 3     | Built (docs/loyalty.md)               |
| Integrations                          | 3     | Built (docs/business-integrations.md) |
| Tickets & Help                        | 3     | Built (docs/support-tickets.md)       |
| Roles, approvals, activity            | 3     | Built (docs/business-roles.md)        |

Modules that aren't built never appear as menu items or buttons; the console lists them as
"coming in later releases" and they can't be given yet. `BUSINESS_MODULES` in
`packages/contracts/src/business.ts` is the single list.

## Business Inbox

The old Client Inbox engine, data and channels, now shown **only on the Business side** under
the name Business Inbox (the old name is never shown). Old `/app?s=client-inbox` links open the
Business Inbox, or Home for people without Business. Channel set-up stays owner-only
(`connectors.manage`). Webhooks from providers are not affected by seats. See
[client-inbox.md](client-inbox.md) for channels and connectors.

With the CRM module, a conversation's client panel has a **CRM** card: "Add to CRM as a lead"
(creates a contact with source _Business Inbox_, linked by `inboxClientId`) or the linked
contact's stage, score and "Open in CRM".

## CRM

- **Contacts**: people and companies; lifecycle Lead → Qualified → Customer (+ Inactive, Lost);
  owner; source; tags; custom fields; per-channel consent (WhatsApp, email, SMS: unknown /
  opted in / opted out, recorded with time, ready for Phase 2 messaging rules); notes.
- **Lead score** 0–100 with its reasons (`leadScore()` in contracts): no hidden model.
- **Pipeline**: stages New Lead, Contacted, Qualified, Proposal Sent, Negotiation, Won, Lost by
  default; managers can rename, recolour, reorder, add and remove (deals in a removed stage
  must be moved). Exactly one Won and one Lost stage. Moving a deal to Won makes its contact a
  Customer.
- **Deals**: value and currency, contact/company, owner, expected close, lost reason.
- **Timeline**: notes, calls, meetings, emails, follow-ups (with due time, done tick), plus
  automatic entries (created, stage, won/lost, owner, lifecycle).
- **Follow-ups**: Overdue / Today / Upcoming for you.
- **Birthday and anniversary** on people, used by the Automation trigger.
- **Reports**: 30 days, 90 days or a year. New contacts, win rate, days to win, forecast by closing month
  (value × the chance of the stage, set in Pipeline → Stages), sources with conversion, lost reasons,
  team. A contact with two or more won deals is a repeat customer.
- **Duplicates**: same email or phone. Merging moves deals, timeline, lists and messages to the one you
  keep; a "no" to messages always wins over a "yes". It can't be undone.
- **Export**: CSV of the contacts, Business managers only, on the web, written to the audit log.
- Who can edit: anyone with the CRM module works on contacts and deals; only the owner, a
  manager (`business.manage`) or the creator can delete a contact; only managers change stages.

## Business profile

Name, category, description, email, phone, website, address, time zone and weekly hours, with
an "Open now" preview. Everyone with Business sees it; the owner and managers edit it (hours on
the web).

## Where it is

- API: `apps/api/src/business/` (access service, guard `@BusinessModule()`, CRM, profile,
  controllers), migration `104-business` (indexes), tests `apps/api/test/business.test.ts`.
  Tenant collections `business_access`, `business_profiles`, `crm_contacts`, `crm_stages`,
  `crm_deals`, `crm_activities`.
- Web: side switch `components/workspace/side-switcher.tsx` (Business only when
  `useLoadBusinessMe()` gives entries), `BUSINESS_ENTRIES` in `modules.ts`, screens in
  `components/business/`, console card `components/platform/business-card.tsx`.
- Phone: `state/useBusiness.ts`, `BUSINESS_TABS` (Inbox · CRM · Notifications · Me) in
  `ui/TabBar.tsx`, `app/(tabs)/business.tsx`, `app/business/*`, `app/settings/business-access.tsx`.
- Realtime: `business:changed` `{ area: access | profile | contacts | pipeline | deals | activities }`
  to the people concerned.

## Not yet (later phases)

WhatsApp Cloud API and templates, labels and automation (Phase 2); campaigns, ads, broadcasts,
catalogue (Phase 3); orders and payments through a payment provider (card data never stored),
tickets, analytics and attribution (Phase 4); AI copilot and smart routing (Phase 5). Bulk
messaging will only ever go to people who opted in.
