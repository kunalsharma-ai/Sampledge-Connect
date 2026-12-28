# SampBidx partner link (SampConnect inside SampBidx)

Kunal, 2026-12-26: SampBidx shows SampConnect as its chat, the way SampForce does. It uses the same partner link
([sampforce-partner.md](sampforce-partner.md)) with its own key. When SampBidx's Console creates a client, or a client
adds people, their SampConnect organization and accounts are made automatically.

**Who owns what:** SampBidx is the source of truth for who people are, their roles and the plan dates. SampConnect owns
every message, call, meeting and file. SampBidx never reads conversations.

## Set up (once)

1. **SampConnect Console → Partner links → SampBidx link → Make the SampBidx key** (`pk_sampbidx_…`, shown once).
   Under _SampBidx addresses_ list SampBidx's web address(es); only these may show SampConnect inside their pages.
2. **SampBidx Console → Feature & Integration Permissions → SampConnect:** paste this SampConnect address (with `/api`)
   and the key, then _Save and test_.

## What is different from SampForce and SampCrew

|                                          | SampBidx                        |
| ---------------------------------------- | ------------------------------- |
| Key / module key                         | `pk_sampbidx_` / `sk_sampbidx_` |
| Identity links (`identity_links.module`) | `sampbidx`                      |
| Extra integrations granted               | none                            |
| Device name after launch                 | "SampBidx (inside the app)"     |
| Calendar sync, single sign-on            | not available (SampForce only)  |
| A locked plan says                       | "Renew in SampBidx."            |

Guests (`role: 'guest'` with `dmWith`), launch, plan dates and sign-out work as for SampForce.

## The `sampbidx` module that was there before

The partner product reuses the existing module `sampbidx` (`modules-catalog.ts`: bid events, record chats). An
organization that issued its own SampBidx key under Integrations keeps it, and nothing in it changes: the partner only
reaches organizations it made, or that a Console operator links to it.

That module links people without being a partner. So `GET /v1/me/partner-circle` counts the apps an organization is linked
to as a partner; a module connected by hand does not widen it.

A client that already uses SampConnect through another Samp app shares one organization with it:
[company-chat.md](company-chat.md).

Tested in `apps/api/test/sampbidx-partner.test.ts`.

## A separate chat for each app (2026-12-27)

Inside the app people see only the direct chats of that app, and `conversationId` of another app's chat answers 404 at
launch. What to check on the app's side: [app-chats.md](app-chats.md).

## Suspended people (2026-12-28)

SampConnect tells this app when Trust & Safety suspends, bans or reinstates someone, so it can lock
or open the same person. What to build is in docs/safety.md → Connected apps.
