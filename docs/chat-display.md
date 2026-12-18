# Chat display: code snippets, Wrap text, message language

Kunal's brief section 7 (2026-12-18), with his screenshots of a code composer ("Plain Text ⌄"
language list, "…" → Display option: Wrap text, Auto-detect language) as the reference. Works the
same on the web app, the desktop app (it is the web app) and the phone app, in every chat.

## Code snippets

- Composer **+ → Code snippet** (web and phone). The box switches to a code editor: language
  picker on the left (Plain Text, Bash, C, C++, C#, CSS, Dart, DockerFile, DOS, Go, GraphQL, HTML,
  Java, JavaScript, JSON, Kotlin, Markdown, PHP, PowerShell, Python, Ruby, Rust, SQL, Swift,
  TypeScript, XML, YAML), **…** Display options and **×** (or Esc) back to a normal message.
- On the web Enter adds a line and **Ctrl+Enter** (Cmd+Enter) sends; the phone send button sends.
- **Auto-detect language**: until you pick a language yourself, the snippet takes the language it
  looks like (marked AUTO). Prose stays Plain Text. Pick one and it sticks for that snippet.
- A snippet is sent as a Markdown fence inside the message text (` ```python `), so search,
  export, forwarding, editing, older apps and offline sending all keep working, and nothing new is
  stored. Previews and notifications drop the fence lines (`stripFormatting`).
- In the chat a snippet is a dark code card with the language, **Copy**, and light syntax colours
  (`highlightCode`, no extra library). It never widens the chat: long lines wrap or scroll inside
  the card.

## Display settings (synced)

Part of your appearance (`/v1/me/appearance` → `chat`, `ChatDisplaySchema`), so they queue offline,
follow you to every device live (`appearance:changed`) and reset with "Reset app appearance":

| Setting                        | Default | Where                                                                                                                         |
| ------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Wrap text                      | on      | snippet **…** menu; Settings → Appearance → Text, density & bubbles; phone snippet bar + Settings → Appearance → Chat display |
| Auto-detect (snippet) language | on      | same places                                                                                                                   |
| Show message language          | on      | Settings → Appearance (web and phone)                                                                                         |

Ordinary messages always wrap: long words and links break inside the bubble
(`overflow-wrap:anywhere`), whatever Wrap text says.

## Message language

- `detectTextLanguage` (contracts) recognises the script (Devanagari, Bengali, Tamil, Arabic/Urdu/
  Persian, Cyrillic, CJK, Thai, Hebrew…) and common words for Latin-script languages. Short, mixed
  or unclear text gets no label: better none than a wrong one. Snippets are ignored.
- A message from someone else in another language than **your app language** (header/Settings
  language picker) shows "Hindi · Translate" under it. Translate uses the existing assistant
  translation (needs a model server in Integrations) and shows the translation under the message.
  The original message is never changed.
- Translations go to your app language (web `preferredLanguage()` reads the page language, which
  follows your pick; phone uses `useI18n().language`).

## Not in this change

Typing indicators and presence dots on avatars already exist (docs/presence.md); the animated
typing indicator belongs to its own thread. Dark/light mode, chat themes, text size, density,
bubbles and chat backgrounds are the existing Appearance settings (docs/appearance.md,
docs/chat-themes.md); nothing was duplicated.

## Code

- `packages/contracts/src/chat-display.ts` (+ test): languages, detection, fences, colours, settings.
- Web: `components/workspace/code-snippet.tsx`, `composer.tsx`, `message-parts.tsx` (MessageText),
  `timeline.tsx` (LanguageMark), `appearance/app-section.tsx`, `lib/chat-display.ts`.
- Phone: `components/CodeSnippet.tsx`, `Composer.tsx`, `MessageBubble.tsx`,
  `app/conversation/[id].tsx`, `app/settings/appearance.tsx`.
