# Knowledge Hub

A private place to write, organise and find notes: digital notebooks (Notebook → Sections →
Pages → Subpages), quick notes, a rich-text editor with version history, attachments, favourites,
pins, archive and Recently deleted. It is its own section (`knowledge`) in the Work menu and works
in both work and personal accounts.

Built in stages (plan and audit: `/mnt/project-files/knowledge-hub/progress.md`):

| Stage | What                                                                                  | State     |
| ----- | ------------------------------------------------------------------------------------- | --------- |
| 1     | Hub, notebooks, notes, editor, versions, attachments, trash, rules, web + phone       | This page |
| 2     | SampConnect Docs: paginated A4/Letter editor, templates, DOCX import, PDF/DOCX export | Planned   |
| 3     | Sharing (View/Comment/Edit/Full control), comments, real-time co-editing (Yjs)        | Planned   |
| 4     | Vault (encrypted), meeting notes → Tasks, journal, collections, document library      | Planned   |
| 5     | Global search across the hub, final end-to-end test report                            | Planned   |

## Privacy rules

- Everything is **owned by one person** and every query is filtered by `ownerId`. There is no
  admin bypass: workspace owners, super admins and admins can't list, open, search or export
  someone else's notes (`apps/api/test/knowledge-hub.test.ts` checks colleague, admin and owner).
- Live events (`knowledge:changed`) go only to the owner's own devices.
- Admins only set **rules** (Settings → Administration → Knowledge Hub, permission
  `knowledge.manage`, owner-only unless delegated). Rules never grant access to content.
- Turning the hub off stops new writing; people can still read, download and delete what they
  wrote.
- Personal accounts have their own separate hub.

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
attachments (`fileId`) or an `https` address. A page is capped at 2 MB of JSON.

## Saving, offline and conflicts

- The web editor autosaves 1.2 s after typing stops through the offline action queue
  (`kh|save|<id>`, coalesced), and flushes on leave. Ctrl+S saves and keeps a version.
- Creates carry a client-made id (`newKhId`), so a retried create never makes a copy.
- Each save sends `baseRev`. When another **device** saved in between, the server keeps that
  copy as a `conflict` version and applies this one; nothing is lost and the editor says so.
- The phone queues every change (`kh.act`) in its SQLite action queue and shows "Waiting to sync".
- Search, version history and file uploads need a connection.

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

| Method          | Path                               | What                                            |
| --------------- | ---------------------------------- | ----------------------------------------------- |
| GET             | `/overview`                        | Counts, recent, pinned, favourites, rules       |
| GET             | `/tree`                            | Notebooks, sections and pages (no content)      |
| GET             | `/items?view=&kind=`               | all, pinned, favorites, recent, archived, trash |
| GET             | `/search?q=&kind=`                 | Title, text and tags, with snippet + path       |
| GET             | `/items/:id`                       | One item with content and file links            |
| PUT             | `/items/:id`                       | Create (client id) or change                    |
| POST            | `/items/:id/move`, `/duplicate`    | Move (cycle and depth checked), copy            |
| PUT             | `/items/:id/mark`, `/archive`      | Pin/favourite, archive                          |
| DELETE          | `/items/:id`                       | To Recently deleted                             |
| POST            | `/items/:id/restore`               | Restore (with its parents if needed)            |
| DELETE          | `/items/:id/permanent`, `/trash`   | Erase one / empty Recently deleted              |
| GET             | `/items/:id/versions[/:vid]`       | Version history                                 |
| POST            | `/items/:id/versions/:vid/restore` | Restore a version                               |
| GET/POST/DELETE | `/items/:id/files[...]`            | File links, upload ticket, attach, remove       |
| GET/PUT         | `/policy`                          | Workspace rules (`knowledge.manage`)            |

Errors carry `details.reason`: `disabled` (hub off), `plan` (not in the plan), `locked`,
`file_rules`.

## Plans and permissions

Feature `knowledge.hub` (catalogue category workspace, both audiences) controls the section;
`knowledge.manage` sets the rules. The menu entry follows the feature like every other section.

## Web

`apps/web/components/knowledge/`: `knowledge-screen.tsx` (shell: Overview, My Notebooks, My
Notes, Favourites, Archive, Recently deleted, Settings), `kh-notebooks.tsx` (three panes with
drag and drop for sections and pages), `kh-page.tsx` (editor, autosave, reading/focus/full
screen, lock, colour, duplicate), `kh-toolbar.tsx`, `kh-extensions.tsx` (indent, resizable
pictures, file cards), `kh-versions.tsx`, `kh-dialogs.tsx`, `kh-policy.tsx`. Data:
`apps/web/lib/knowledge.ts`.

Editor: Tiptap 3 (MIT) open-source extensions only (no Tiptap Pro or Cloud). Toolbar: undo/redo,
paragraph styles, font, size, bold/italic/underline/strike, sub/superscript, text colour,
highlight, clear formatting, bulleted/numbered/check lists, indent/outdent, line spacing,
alignment, links (Ctrl+K), quote, inline code, code block, divider, tables (rows, columns, merge,
split, header), pictures, attachments, emoji, special characters. On narrow screens the second
half of the toolbar is behind More tools.

## Phone

`apps/mobile/src/app/knowledge/` (More → Knowledge Hub): overview (counts, pinned, recently
edited and viewed, notebooks), notebooks → sections → pages and subpages, notes, favourites,
archive, Recently deleted (restore, delete for good), search. Pages render the same document
(headings, lists, checklists, quotes, code, tables, pictures, files, text styles) with
`KhRender`. On the phone you can create notes, notebooks, sections and pages with plain text,
rename, tick checklists, add text to the end of a page, pin, favourite, archive and delete, all
offline-queued. The full formatting editor, version history, uploads and moving pages are on
the web for now.

## Not built yet (stage 1)

- Sharing, comments, co-editing and presence (stage 3). Notes are private only.
- Paginated Docs, DOCX import and PDF/DOCX/TXT/HTML export (stage 2).
- Vault, meeting notes, journal, collections, document library, org templates (stage 4).
- Tags are stored and searched but have no editing UI yet.
