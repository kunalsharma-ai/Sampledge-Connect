# Help center

Everyone gets a **Help** entry: in the web sidebar (Work and Network) and the command palette
("Help center"), and on mobile under More > Help center. It has:

- **Overview**: search across guides and answers, recent questions, popular questions and topics.
- **Feature guides**: every entry in `FEATURE_HELP` (see [feature-help.md](feature-help.md)).
  Admin-only guides show only to owners and admins.
- **FAQs**: `HELP_FAQS` in `packages/contracts/src/help-faq.ts`, grouped by category, each linked
  to its feature guide. `searchFaqs()` is shared by web and mobile. Add an FAQ when you add a
  feature; the contracts test checks every `featureId` exists.
- **Ask a question**: opens [Your Voice](your-voice.md), where questions are sent, answered and
  followed. The guide you were reading is filled in.

## Data and API

Questions are Your Voice submissions (`support_queries`). These older routes still work, for apps
that aren't updated yet; new code uses the routes in [your-voice.md](your-voice.md). Contracts in
`packages/contracts/src/support.ts`.

| Route                                                                                       | Who                                                   |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `GET/POST /v1/support/queries`                                                              | anyone: own questions, ask (idempotent by `clientId`) |
| `GET/PATCH /v1/support/queries/:id`, `POST …/:id/replies`                                   | asker, owners, admins                                 |
| `GET /v1/support/admin/queries`                                                             | owners and admins                                     |
| `GET /v1/platform/support/queries`, `POST …/:tenantId/:id/replies`, `PATCH …/:tenantId/:id` | `support.view`                                        |

Statuses: `open`, `in_progress`, `answered`, `resolved`. A reply from an admin or support sets
`answered`; a reply from the asker reopens it. Askers may only set `resolved` or `open`.
