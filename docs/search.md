# Find

One search box for everything a person can open: messages (including file names and poll
questions), files, people, channels and chats, tasks, meetings, Knowledge Hub notes, My
Calendy events, your own Vault uploads, games and your own achievements.

## Where

- Web: `Ctrl/Cmd + Shift + F`, or type in the `⌘K`
  palette and pick "Search everything for …".
- API: `GET /v1/search` (schemas in `packages/contracts/src/search.ts`).

## Query

| Parameter         | Meaning                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `q`               | Words to find. Every word must appear (partial words match). Quotes keep a phrase together.                                                                 |
| `types`           | Comma list of `messages,people,conversations,files,tasks,meetings,notes,events,vault,games,achievements,announcements` (default all but `announcements`).   |
| `from`            | Messages and files from this person.                                                                                                                        |
| `in`              | Only inside this conversation.                                                                                                                              |
| `hasFile`         | `true`: only messages that carry an attachment.                                                                                                             |
| `has`             | `file`, `link`, `image`, `gif` or `voice` (voice message); `messageHas` on the device.                                                                      |
| `fileType`        | `image`, `video`, `audio`, `pdf`, `document`, `spreadsheet`, `presentation` or `archive`: files of that type (chats and Vault) and messages that carry one. |
| `after`, `before` | ISO dates for messages, files, meetings, notes and events.                                                                                                  |
| `limit`, `offset` | Per type (limit 1–50). Each group returns `more: true` when there is another page.                                                                          |

Typed operators are resolved by the client: `from:@ravi`, `in:#fieldwork`, `has:file`,
`has:link`, `has:image`, `has:gif`, `has:voice`, `type:pdf`, `before:2026-11-01`, `after:2026-10-01`, `"exact phrase"` (`parseSearchOperators`).

Each hit carries `matches`, character ranges for highlighting; messages carry a `snippet` window
around the first match.

## Who sees what

Scope is computed before any query: conversations the caller is a member of plus public
channels in their workspace (the same rule as opening them), tasks they can see, meetings they
organise or attend or that sit in a readable conversation. Guests only find people they share a
conversation with. Another organization's data is never reachable.

- **Notes**: your own, and those shared with you, by the same rule as opening them
  (`KnowledgeAccess`). Owners and admins get no extra access. Deleted notes are never found.
- **Calendar**: events you own or are invited to. **Vault**: only what you uploaded yourself, and not
  what is in your Trash; files from chats are under `files`.
- **Games**: the ones switched on for this person. **Achievements**: only your own.
- **Announcements**: messages in announcement channels and groups you can read. They are ordinary messages
  too, so this group is filled only when `types` asks for it.

`apps/api/test/search.test.ts` checks each of these from someone who must not see the item.

## Large workspaces

The exact search (parts of words, newest first) reads the messages of every chat you can open:
about 0.25 seconds for 100,000 of them. If it takes over 0.6 seconds, whole words are looked up in
a word index instead (migration 142, a few milliseconds), and parts of words are searched again
only when that finds nothing. The filters and access rules are the same on both paths.

One query never takes more than 2.5 seconds of database time. A group that runs out of time comes
back empty instead of failing the search, and `partial: true` says there may be more.

## Suggestions

`searchSuggestions` (contracts) offers recent searches, people and chats while you type, and
completes `from:`, `in:`, `type:`, `has:` and `after:`. It only uses what the device already has, so
it works offline and nothing you type is sent for it. On the web it is a list under the box (arrows,
Enter, Escape); on the phone a row of chips.

## Offline

`searchLocalMessages` in `@sampledge/offline` searches the messages cached in IndexedDB with
the same matching rules, including messages not sent yet. The web shows these results at once,
then replaces them with the server's answer when online, and labels them clearly while offline.

## Recent searches

`GET /v1/search/recent` and `PUT /v1/search/recent {recent: string[], saving?: boolean}` (idempotent, max 10,
deduplicated). Every change emits `search:recent` to the person's own devices. The web saves
changes through the durable action queue (`search-recent` key), so they work offline.

**Remember my searches** (`saving`, on by default) is each person's own switch on every device. While
it is off the server only lets entries be removed, so a device that has not heard yet can't add one.
Remove one search or clear them all at any time.

## Mobile

The app's Search tab has the same box, filter chips and tabs (All, Messages, People, Channels &
chats, Files, Tasks, Meetings, Notes, Calendar, Vault, Games, Achievements, Announcements) with highlighted results. Typed operators are resolved on the
phone (`buildSearch` in `apps/mobile/src/lib/search.ts`) against cached people and
conversations. While offline it searches the messages stored in the phone's database, including
ones not sent yet, and labels them "Messages on this phone". Recent searches are kept on the
phone, saved through the action queue (`search.recent`, coalesced to the latest list) and
replaced live by `search:recent` from other devices.
