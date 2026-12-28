# SampTrek partner link (SampConnect inside SampTrek)

SampTrek is a partner like SampBidx ([sampbidx-partner.md](sampbidx-partner.md)), with its own key: `pk_samptrek_…`,
module keys `sk_samptrek_…`, and identity links of the existing module `samptrek`. No extra integrations, calendar sync
or single sign-on are granted. A locked plan says "Renew in SampTrek."

1. **SampConnect Console → Partner links → SampTrek link → Make the SampTrek key** (shown once), and list SampTrek's web
   address under _SampTrek addresses_.
2. Paste the key and this SampConnect address in SampTrek's Console.

A company that already uses SampConnect through another Samp app shares one organization:
[company-chat.md](company-chat.md).

## A separate chat for each app (2026-12-27)

Inside the app people see only the direct chats of that app, and `conversationId` of another app's chat answers 404 at
launch. What to check on the app's side: [app-chats.md](app-chats.md).

## Suspended people (2026-12-28)

SampConnect tells this app when Trust & Safety suspends, bans or reinstates someone, so it can lock
or open the same person. What to build is in docs/safety.md → Connected apps.
