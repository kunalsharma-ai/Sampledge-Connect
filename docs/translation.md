# Message translation (Teams-style, inline)

Everyone can translate any message they can read, in every chat (DMs, groups, channels, threads,
work and personal), on web and phone. A translation is a **view**: nothing is sent, the original
message is never changed, and translations are not chat messages (no archive, search, export or
notification entries).

## What people see

- **Translate** in the message menu (web: hover → More; phone: long-press). Hidden for temporary
  messages, messages without text, and when no translation engine is set up.
- **Suggestions**: under someone else's message in another language, a quiet line
  "Spanish · Translate · Never translate Spanish". Not shown when the message is already in your
  translation language or the language is on your Never translate list.
- **Translated**: the bubble shows the translation with a thin accent border and
  "Translated from Spanish · Show original · Hide translation". Line breaks, emoji, code blocks,
  links and @mentions are kept as they were (only the words go to the engine).
- **Mixed languages**: detection runs per line/sentence ("Translated from Hindi + English").
- **Errors**: "Translation isn't available right now. Check your connection and try again." with
  **Retry** and **Dismiss**; the original stays. "Already in English" when there is nothing to do.

## Settings → Translation (web and phone)

| Setting                 | Default           | Notes                                                                     |
| ----------------------- | ----------------- | ------------------------------------------------------------------------- |
| Translate into          | your app language | 37 app languages + regional variants (en-GB, es-419, fr-CA, pt-BR, zh-TW) |
| Suggest translations    | on                | Off: no suggestion lines; Translate stays in the menu                     |
| Translate automatically | off               | On: incoming messages in other languages are translated as they arrive    |
| Never translate         | empty             | Per person (not per org), every chat, chips with remove + Add a language  |
| Restore defaults        |                   | Resets all of the above                                                   |

Stored on the user (`users.translation`, `TranslationPrefsSchema`), `GET/PUT /v1/me/translation`,
live to every device with `translation:changed`. Web queues the PUT offline (engine action
`my-translation`); phone uses outbox kind `translation.set` (latest wins).

## Engine (admin, owner-only screen)

Settings → Integrations → **Message translation** (stored encrypted in the database, Test
connection, no env vars). Two engines, neither is a paid dependency:

1. **LibreTranslate** (self-hosted, open source). Run it next to SampConnect on the same Docker
   network, e.g. `docker run -d --name libretranslate --network <samp-connect network> libretranslate/libretranslate`
   and use `http://libretranslate:5000` as the server URL (API key optional). First start
   downloads its language models, so allow the container internet access once.
2. **Your AI model server** (the one already set in Integrations → AI model server).

Fields: engine, server URL, API key (secret), timeout (default 15 s), cache days (default 7, 0–30).
Link-local/metadata URLs are refused. Until an admin enables it, Translate is hidden and the API
answers `UNAVAILABLE` — no message text ever leaves SampConnect without a configured,
admin-enabled engine run by the organisation.

## API

- `GET /v1/translation/status` → `{available, engine, reason}`.
- `POST /v1/translation/messages/:messageId` `{targetLanguage?}` → `MessageTranslation`
  (`text: null` when already in that language). Rules: you must be able to read the conversation
  (else 404), temporary messages are refused, max 8000 characters, rate limit 120/min per person.
- Cache: `message_translations` (migration 130), keyed by message + text hash + target + engine,
  text encrypted at rest, TTL from cache days; an edited message gets a fresh translation.
  Identical requests in flight are joined (server and clients).

## Code

- Contracts: `packages/contracts/src/translation.ts` (languages, prefs, detection, formatting split).
- API: `apps/api/src/translation/` (engines, service, controllers), migration `130-message-translations`.
- Web: `lib/translation.tsx`, `components/workspace/timeline.tsx` (TranslationBar),
  `components/translation/translation-settings.tsx`.
- Phone: `state/useTranslation.ts`, `components/MessageBubble.tsx` (TranslationLine),
  `components/MessageActions.tsx`, `app/conversation/[id].tsx`, `app/settings/translation.tsx`.

## Tests

`packages/contracts/src/translation.test.ts`, `apps/api/test/translation.test.ts` (fake
LibreTranslate: cache, dedupe, access, failure), `apps/mobile/src/sync/actions.test.ts`
(prefs offline + across devices), `apps/web/e2e/translation.spec.ts` (desktop + phone, light + dark;
`SHOTS=<dir>` saves screenshots).
