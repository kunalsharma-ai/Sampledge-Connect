# Knowledge Hub

A place to write, organise, share and find notes: quick notes, digital notebooks (Notebook →
Sections → Pages → Subpages), a rich-text editor with version history, attachments, comments and
co-editing, 42 templates, downloads, favourites, pins, archive and Recently deleted. It is its own
section (`knowledge`) and works in both work and personal accounts, on the web and the phone.

History and plan: `/mnt/project-files/knowledge-hub/progress.md`. Later stages: DOCX import, encrypted
notes, journal, collections, search across the whole app.

## Nothing gets lost

Notes that seemed to vanish had these causes (2026-12-23). Keep them fixed:

| Cause                                                                                                          | Now                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| The API refused JSON over 256 KB (413), so a long note was never stored while the page said "Saved"            | `PUT /items/:id` takes large bodies; a note may hold 12 MB of JSON, no character limit |
| The hub opened for whichever account was on screen; work and personal notes are separate, so notes looked gone | It opens the account used last (`knowledge-account.ts`), with a Work / Personal switch |
| Reading a page replaced this device's unsent copy, and an older queued copy could overwrite newer text         | Unsent text lives in its own draft, never in the read cache                            |
| The queue gave up after 8 tries; signing out wiped unsent saves                                                | It never gives up; signing out warns first                                             |
| Storage auto-delete could remove pictures inside notes; lists stopped at 500 notes                             | Files in notes never age out; lists have no such limit                                 |

`KhSaver` (`apps/web/lib/knowledge-saver.ts`) owns saving on the web:

- Typing → a draft on this device at once (IndexedDB, with a localStorage mirror for a tab that
  closes suddenly) → `PUT` 1.2 s after typing stops (sooner while someone else is in the note).
- **"Saved" shows only after the server confirmed that text.** Otherwise: Saving…, Kept on this
  device (offline), Not saved yet · trying again (with a banner), or Not saved with the reason and
  Keep as my own note / Copy text / Try again.
- After a crash the draft comes back and saves, also when the note isn't opened (`KhDraftSync`).
  The Overview lists whatever is not saved yet.
- Creates carry a client-made id, so a retried create never makes a copy.
- The phone queues changes in SQLite and keeps half-written text; text that the server refuses stays
  on the phone until the person chooses (keep as a new note, try again, discard).

## Working together

- **Conflicts:** a save sends `base` (what it was made from) and `baseRev`. When someone saved in
  between, the server merges the three (`mergeKhDocs`, contracts `knowledge-merge.ts`): changes in
  different places both stay, also inside one paragraph. When both changed the same words, both are
  kept and a `conflict` version is stored. `strict: true` without a `base` gets a 409 instead.
- **Live:** `knowledge:open` joins the note's room (access checked every time, again every 20 s),
  `knowledge:presence` says who is there, `knowledge:cursor` where they are. After any change of
  access the server empties the room and every open app asks again.

## Sharing

`shares[]` on an item: `user`, `group`, `chat` or `everyone` with `viewer`, `commenter` or
`editor`; the creator is the owner. Sharing a notebook or page includes what is in it. People added
get a card in their chat with the sharer and a notification (`knowledge_shared`, docs/notifications.md →
Work sections); comments notify the owner and the thread
(`knowledge_comment`). Only the owner shares, moves, locks, archives and deletes. Personal accounts
share with connections and groups. Rules: `sharing`, `shareEveryone`.

## Templates and downloads

`KH_NOTE_TEMPLATES` (contracts `knowledge-templates.ts`) are the built-in ones; people save their
own from any note, privately or for the workspace. Downloads: PDF, DOCX, HTML, Markdown and TXT from
the server (`knowledge-export.service.ts`, reusing `documents/`), PNG/JPG and printing in the
browser (`lib/knowledge-export.ts`).

## Privacy rules

- Everything is **owned by one person** and private until they share it. Every query goes through
  `KnowledgeAccess` (owner or shared with me). There is no admin bypass: workspace owners, super
  admins and the Console can't list, open, search or export someone else's notes
  (`apps/api/test/knowledge-hub.test.ts`, `knowledge-sharing.test.ts`).
- Live events (`knowledge:changed`) go only to people who may open the item.
- Admins only set **rules** (Settings → Administration → Knowledge Hub, permission
  `knowledge.manage`, owner-only unless delegated). Rules never grant access to content.
- Turning the hub off stops new writing; people can still read, download and delete what they
  wrote.
- Personal accounts have their own separate hub.

## Voice notes

Speak, and the words become a note to check, correct and save. On the web: **Voice note** on the
Overview and in My Notes, the microphone beside New note, and the microphone in a note's toolbar
(adds where the cursor is). On the phone: Voice note, Voice page in a section, and Speak instead on
a page. No paid service, no API key and nothing to install on the server.

**Who turns speech into text**

| Way                                                          | Needs                                             | Where the sound goes                                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The browser's own recognition (Web Speech API), default      | Chrome, Edge or Safari, https and a connection    | The browser maker's service (Google, Microsoft, Apple), unless the browser has the language installed on the device |
| The phone's own recognition (`expo-speech-recognition`, MIT) | An app build made after this change               | Apple's or the phone's speech service; stays on the phone where the language is installed                           |
| The organization's own Whisper server (web only), optional   | Integrations → Speech-to-text (the one calls use) | That server only. Works in Firefox too, and detects the language                                                    |

- **No sound is stored** by SampConnect: the browser and the phone hand over text only, and clips
  for the Whisper server (cut at pauses, up to 24 s) stay in memory. The dialog says where the sound
  goes. Newer Chrome and Edge can keep it on the device: "Keep my voice on this device" downloads
  the language once.
- **Languages:** `KH_VOICE_LANGUAGES` (81 with regional variants, 13 of them for India). Recognisers differ and change; one that doesn't
  know a language says so and we show it. **Detect automatically** exists only with the Whisper
  server: browsers can't do it.
- **English notes** from another language: the Whisper server's translate task, else the browser's
  own translator (desktop Chrome, on the device), else the workspace's translation server
  (docs/translation.md). On the phone only the last. A sentence that can't be translated is kept as said.
- **Tidy text** (`addVoice`, contracts `knowledge-voice.ts`): capitals, sentence ends per language,
  question marks (English, Hindi), a paragraph after a 4 s pause, sentences that go on after a breath. Spoken
  commands in English and Hindi: new paragraph, new line, bullet point, checklist item, heading,
  full stop, comma, question mark. Text someone corrected is never changed. `khVoiceDoc` makes the
  note content (`#` heading, `-` bullet, `[ ]` checklist, `1.` numbers).
- **Nothing gets lost:** browsers stop by themselves after a silence, so listening starts again
  until Pause or Stop; unsaved words stay on the device; closing while listening stops first; clips the
  Whisper server missed can be sent again.
- Messages cover a blocked or missing microphone, http, no recognition (Firefox, the desktop app),
  no connection, an unknown language and a speech service that doesn't answer (Brave).
- Code: web `lib/voice-notes.ts`, `components/knowledge/kh-voice.tsx`; phone `lib/voiceNotes.ts`,
  `app/knowledge/voice.tsx`; API `knowledge-voice.service.ts`. Tests: contracts
  `knowledge-voice.test.ts`, API `test/knowledge-voice.test.ts`, web `e2e/knowledge-voice.spec.ts` (a stand-in
  recogniser: accuracy per language has to be tried by people).

## Data model

Collection `kh_items` (one document per notebook, section, page or note):

- `kind` `notebook | section | page | note`, `ownerId`, `title`, `icon`, `color`, `tags`.
- Placement: `notebookId`, `sectionId`, `parentId` (subpage), `depth` (≤ `KH_MAX_PAGE_DEPTH` = 3),
  `order` (fractional, so a move rewrites one row).
- Content (pages and notes): ProseMirror JSON (`content`), plain text for search (`text`),
  `words`, `chars`, `files[]` (attachment ids).
- `locked`, `private`, `archivedAt`, `deletedAt` + `deleteBatch`/`deleteRoot` (a notebook goes to
  Recently deleted with everything in it, and comes back the same way).
- `rev`, `updatedDevice`, `versionAt` for saves and conflicts.

`kh_versions` keeps snapshots (`autosave` every 10 minutes while typing, `manual` on Save/Ctrl+S,
`conflict`, `before_restore`, `restore`), up to the workspace limit (default 100 per page).
`kh_marks` keeps each person's pin, favourite and last-viewed time.

Migration `133-knowledge-hub` adds the indexes.

## Content safety

`khSanitize` (contracts `knowledge.ts`) runs on every save: unknown node and mark types are
dropped, links must be `http(s)`, `mailto`, `tel`, an in-app path or `#anchor` (`khSafeHref`),
colours must be hex, sizes and fonts are validated, pictures must reference one of the person's
attachments (`fileId`) or an `https` address. A note is capped at `KH_MAX_CONTENT_BYTES` of JSON (a database limit, not a text limit).

## Attachments

Files upload through the shared upload flow (`createScopedUpload`, scope `kh:<itemId>`), count
against the person's storage quota and the workspace's file rules (types, largest size, default
50 MB). Pictures show inline (resizable); other files show as cards with download. Removing a
file that no other page uses marks it deleted so the storage sweep frees the bytes. Erasing an
item for good does the same for its files.

## Recently deleted

Deleted items stay restorable for `trashDays` (default 30). `KnowledgeJobs` erases expired items
hourly (Redis lock `kh:jobs:lock`), with their versions, marks and unused files.

## API (`/v1/knowledge`)

| Method          | Path                               | What                                           |
| --------------- | ---------------------------------- | ---------------------------------------------- |
| GET             | `/overview`                        | Counts, recent, pinned, favourites, rules      |
| GET             | `/tree`                            | Notebooks, sections and pages (no content)     |
| GET             | `/items?view=&kind=`               | + pinned, shared, shared_by_me, recent, trash… |
| GET             | `/search?q=&kind=`                 | Title, text and tags, with snippet + path      |
| GET             | `/items/:id`                       | One item with content and file links           |
| PUT             | `/items/:id`                       | Create (client id) or change                   |
| POST            | `/items/:id/move`, `/duplicate`    | Move (cycle and depth checked), copy           |
| PUT             | `/items/:id/mark`, `/archive`      | Pin/favourite, archive                         |
| DELETE          | `/items/:id`                       | To Recently deleted                            |
| POST            | `/items/:id/restore`               | Restore (with its parents if needed)           |
| DELETE          | `/items/:id/permanent`, `/trash`   | Erase one / empty Recently deleted             |
| GET             | `/items/:id/versions[/:vid]`       | Version history                                |
| POST            | `/items/:id/versions/:vid/restore` | Restore a version                              |
| GET/POST/DELETE | `/items/:id/files[...]`            | File links, upload ticket, attach, remove      |
| GET             | `/share-targets?q=`                | People, groups and chats you may share with    |
| GET/PUT         | `/items/:id/shares`                | Who has access; add, change, remove            |
| DELETE          | `/items/:id/shares/me`             | Leave something shared with you                |
| GET/POST/...    | `/items/:id/comments[/:cid]`       | Comments, replies, resolve                     |
| GET/PUT/...     | `/templates[...]`                  | Library, own templates, favourites, use        |
| GET             | `/items/:id/export?format=`        | pdf, docx, html, md, txt                       |
| GET/PUT         | `/policy`                          | Workspace rules (`knowledge.manage`)           |
| GET             | `/voice`                           | Which of the workspace's servers can help      |
| POST            | `/voice/transcribe?language=&to=`  | A clip (raw audio) to text; `to=en` translates |
| POST            | `/voice/translate`                 | Dictated text into another language            |

Errors carry `details.reason`: `disabled` (hub off), `plan` (not in the plan), `locked`,
`file_rules`, `stale`, `role`, `too_large`, `busy`.

## Plans and permissions

Feature `knowledge.hub` (catalogue category workspace, both audiences) controls the section;
`knowledge.sharing`, `knowledge.templates` and `knowledge.export` are checked on the server too (they
switch parts of it once the Console catalogue lists them);
`knowledge.manage` sets the rules. The menu entry follows the feature like every other section.

## Web

`apps/web/components/knowledge/`: `knowledge-screen.tsx` (shell, Overview, Settings), `kh-list.tsx`
(every list: search, filter, order, cards or lines, drag onto a notebook), `kh-notebooks.tsx`,
`kh-page.tsx` (the note), `kh-toolbar.tsx`, `kh-extensions.tsx`, `kh-live.ts` (others' changes and
carets), `kh-find*.ts(x)`, `kh-share.tsx`, `kh-comments.tsx`, `kh-templates.tsx`, `kh-versions.tsx`,
`kh-policy.tsx`. Data: `apps/web/lib/knowledge.ts`. A notification opens the note through
`focusId`.

Editor: Tiptap 3 (MIT) open-source extensions only (no Tiptap Pro or Cloud). Toolbar: undo/redo,
paragraph styles, font, size, bold/italic/underline/strike, sub/superscript, text colour,
highlight, clear formatting, bulleted/numbered/check lists, indent/outdent, line spacing,
alignment, links (Ctrl+K), quote, inline code, code block, divider, tables (rows, columns, merge,
split, header, cell colour), columns, pictures (upload, paste, drop, resize, align), attachments with
preview, videos and online documents (nothing loads until opened), emoji, special characters. On narrow screens the second
half of the toolbar is behind More tools.

## Phone

`apps/mobile/src/app/knowledge/` (More → Knowledge Hub): overview (counts, pinned, recently
edited and viewed, notebooks), notebooks → sections → pages and subpages, notes, favourites,
archive, Recently deleted (restore, delete for good), search. Pages render the same document
(headings, lists, checklists, quotes, code, tables, pictures, files, text styles) with
`KhRender`. On the phone you can create notes, notebooks, sections and pages with plain text,
rename, tick checklists, add text to the end of a page, pin, favourite, archive and delete, all
offline-queued, and see what is shared, share, change access and comment (these need a connection).
The full formatting editor, templates, downloads, version history, uploads and moving pages are on the
web for now.

## Console switches

`knowledge.hub`, `knowledge.attachments`, `knowledge.sharing`, `knowledge.templates` and
`knowledge.export` (docs/feature-control.md) are checked on the server, and the web hides what a
person wasn't given. With sharing off, existing access stays and can still be taken back. The
switches never give the console a way to read notes.

## Not built yet

- DOCX import, encrypted notes, journal, collections, document library.
- Tags are stored and searched but have no editing UI yet.
- Someone who is offline while others write sees one merged result, not a letter-by-letter history.
