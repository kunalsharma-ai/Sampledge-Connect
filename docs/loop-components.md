# Loop components

Live, shared content inside a chat message: a table, a list, a checklist, a task list, a vote and
ten more. Everyone in the chat edits it in place and sees each other's changes straight away, on
web and phone, in work and personal chats, groups, channels, DMs and reply threads.

## What people see

- **Composer.** Web: the ∞ button in the message box (or **+ → Loop component**) opens the Loop
  editor inside the message box. Phone: **+ → Loop component** opens a full-height sheet. Both
  show the Loop mark, a title, the placeholder _"Share your ideas. Start typing or insert a
  template."_, an insert bar (Table, Bulleted list, Checklist, Task list, Voting table), **⋯** for
  the rest and **Templates**. Settings (who can edit, voting/form rules, closing time), expand,
  collapse and delete sit in the header. Text typed before picking a type becomes the items.
- **One component per message.** Inserting a second type when the box already holds content
  shows a friendly choice: _Send this, then start a …_, _Replace it_ or _Keep editing_. People can
  send as many component messages as they like.
- **Drafts** are kept per chat on the device (web localStorage, phone settings table) until sent
  or deleted. Sending is a normal queued send, so it works offline and shows at once.
- **The card** in the chat: editable title, type, "Edited by … · time", who can edit, closing
  time, contributor photos and a **⋯** menu (who can edit, bullet style, version history, larger
  view on web, copy as text, close/reopen voting or a form, see form answers).
- **Version history**: recently removed items with **Restore**, and every change (who, when,
  what). Changes made by anonymous votes are not recorded.

## Components (registry)

`packages/contracts/src/loop.ts` → `LOOP_COMPONENTS` is the one registry both apps and the
server read: type, title, description, icon, group (insert bar or ⋯), layout, fields, nesting,
starter content and the add-button label. A new component is a new registry entry (plus a
template if wanted); the editors draw layouts, not types.

| Type                                             | Layout    | Notes                                                                                                      |
| ------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------------- |
| Table                                            | table     | Rename/insert/move/delete/resize columns, text/number/date/checkbox columns, sort, paste from spreadsheets |
| Bulleted list, Numbered list                     | list      | 6 bullet styles, nesting (Tab / Indent), reorder, multi-line                                               |
| Checklist, Action items                          | checklist | Progress bar; anyone may tick (even with "Only me")                                                        |
| Task list                                        | cards     | Title, description, assignee, due, priority, status, done, notes                                           |
| Voting table                                     | voting    | Single/multiple, anonymous, change vote, results always/after vote/after close, who adds options, deadline |
| Paragraph, Quote                                 | blocks    |                                                                                                            |
| Q&A, Decision log, Meeting notes, Project update | cards     |                                                                                                            |
| Status report                                    | table     | Fixed fields (RAG status, owner, comment)                                                                  |
| Simple form                                      | form      | Short/paragraph/choice/yes-no/number/date questions; answers private to the creator unless shared          |

## Model and why

The component rides on its message, like polls and chat games (docs/games.md): the full record is
`MessageDoc.loop`; clients get `metadata.loop = publicLoop(record)` (anonymous voters and private
form answers removed). `content.text` holds `loopPlainText`, so search, the compliance archive,
notifications and older apps still read it. No mobile SQLite migration was needed.

**Server-authoritative operations with per-field versions** (not CRDT/OT). Each edit is a small
operation (`set`, `insert`, `delete`, `restore`, `move`, `indent`, `title`, column ops, `sort`,
`perm`, `vote`, rules, `close`/`reopen`, `respond`) sent in a batch with an idempotent `opId`.
The server applies the batch under the conversation lock with a compare-and-set on
`loop.version`, so batches are all-or-nothing and ordered. Every item field remembers the version
that last wrote it (`v`) and who (`w`). A text edit carries the version it started from
(`base`): it is refused only if **someone else** wrote that field since. Toggles, choices and
people are last-writer-wins; structural ops address items by id, so two people adding rows or
ticking boxes never clash. We chose this because chat components are small, structured and
edited field by field: per-field versions give clean conflict detection with a fraction of the
code and storage of a CRDT, the same reducer (`applyLoopOps`) runs on server and clients (offline
overlay), and the server stays the single source for permissions, notifications and history.

- **Conflict:** the server answers `409 CONFLICT` with `details.loopConflict` (field, their value,
  who). Web and phone show _"… changed this just before you"_ with **Use mine** (sends again
  without `base`) or **Keep theirs**. Phone keeps these for the app session.
- **Permissions:** `canDoLoopOp` (contracts) decides on both sides. Modes: everyone / selected
  people / only the creator / view only. Only the creator changes permissions, rules and
  open/closed. Ticks, votes and form answers stay open to everyone in the chat unless view-only;
  a task's assignee can always tick it, change status and notes. Chat permissions apply first
  (who can post/react in the chat; in a direct chat a block or a removed connection stops changes too).
- **Limits:** 500 items, 20 columns, 200-char title, 2,000/8,000-char text, 100 ops per batch,
  512 KB per component, 50 restorable deletions.
- **Not allowed:** forwarding a component, editing it as text, sending it as a temporary
  message, greeting or sticker.

## Sync and offline

- Web: `engine.compose(conv, '', { loop })` (outbox) and `engine.queueAction` for edits
  (`apps/web/lib/loop.ts`, `useLiveLoop`); queued text edits per field coalesce.
- Phone: `engine.send(conv, '', { loop })` and `engine.loopOps` (`loop.ops` action, target
  `loop:<messageId>`); queued edits are drawn on top of the server copy (`overlayLoop`) in
  `LocalStore` until the server answers.
- Everyone else gets `message:updated` with the new version (normal message sync).

## Notifications

Category **Loop components** (`loop`), one notification row per person and component (updated,
not stacked), no per-keystroke spam:

| Kind            | When                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `loop_assigned` | You were assigned a task/action/decision (immediately)                                                              |
| `loop_update`   | Your component changed, someone ticked an item done, a vote or answer came in (≤ 1 per 10 min; ticks ≤ 1 per 2 min) |
| `loop_due`      | Something assigned to you is due tomorrow (sweep every minute)                                                      |
| `loop_closed`   | Voting closes in an hour / closed (with a "won" system line in the chat)                                            |

People can mute the category under Settings → Notifications like any other.

## Plans

Feature `messaging.loop` ("Loop components") in the catalogue (docs/entitlements.md). Without
it, sending a new component is refused; existing ones stay readable and editable.

## Code

- Contracts: `packages/contracts/src/loop.ts` (+ `loop.test.ts`).
- API: `apps/api/src/loop/` (service, controller), message send/forward/edit guards in
  `messages.service.ts`, `notifyLoop` in `notifications.service.ts`, migration
  `130-loop-components` (`loop_revisions`, `loopCheckAt` index). Tests:
  `apps/api/test/loop-components.test.ts`.
- REST: `POST /v1/messages/:id/loop {opId, ops}`, `GET …/loop/history?before=`, `GET …/loop/mine`,
  `GET …/loop/responses` (form creator).
- Web: `apps/web/components/loop/*`, `apps/web/lib/loop.ts`, hooks in `composer.tsx`,
  `timeline.tsx`, `threads.tsx`, `workspace.tsx`.
- Phone: `apps/mobile/src/components/loop/*`, `app/loop/new.tsx`, engine `loopOps` /
  `loopHistory` / `loopMine` / `loopResponses`, store overlay, outbox `loop`.
