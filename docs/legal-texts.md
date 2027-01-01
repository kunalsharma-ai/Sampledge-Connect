# Terms, Network offers, privacy and consent words

What people agree to when they make a personal account or a workspace. English and Hinglish, in plain words.
**Not checked by a lawyer yet** (1 January 2027).

- **Text:** `packages/contracts/src/legal-texts.ts` is version 1. MADP → SampConnect → Terms and privacy writes a
  draft and publishes it as the next version. Published versions are never changed or deleted (`legal_texts`).
- **Where it shows:** the box at `/signup`, `/register` and social sign-up, a line under `/login`, and `/terms`
  (`#terms`, `#offers`, `#privacy`, `?lang=hinglish`). The phone app shows the same words. SampTrek reads
  `GET /v1/legal` and shows the `app…` words.
- **Consent:** the box is never ticked for the person. A sign-up sends `legalVersion`, the version that was on the
  page, and the account keeps it with the time (`users.legal`). Accounts from before have none, and people an admin
  invites or an app makes are not asked here.
- **Agreeing is not a yes to offers.** That is asked per business in the chat ([broadcasts](broadcasts.md)).
- **Panel members** have their own terms ([panel-network](panel-network.md) → Terms) and get no business messages.
- A new version does not ask existing people again. The page says which version applies.

When a feature changes what the text says (who a business may write to, what it sees, how to stop), change the text too.

| Route                                                | Who      |                                        |
| ---------------------------------------------------- | -------- | -------------------------------------- |
| `GET /v1/legal`                                      | Everyone | The live version                       |
| `GET /v1/panel-network/admin/legal`, `…/versions/:n` | MADP     | Live, draft, list; one version         |
| `PUT, DELETE …/legal/draft`                          | MADP     | `{ rev, texts }`; 409 when it is older |
| `POST …/legal/publish`                               | MADP     | `{ rev, note }`                        |

Tests: `apps/api/test/legal-texts.test.ts`, `packages/contracts/src/legal-texts.test.ts`.
