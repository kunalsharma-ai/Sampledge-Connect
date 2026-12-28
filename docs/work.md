# Tasks, approvals and projects ("conversation to action")

Tasks, approvals and projects are Connect's own records, so they work with no module connected. When one is created in a conversation linked to a module record (a Samptrek project, a Talk2Tax expense and so on), it carries that record, and the module is told through its outbound action. See [sampledge-modules.md](sampledge-modules.md).

## Tasks

- **From chat.** Hover any message and choose the ✓ icon, "Create task". The dialog is prefilled from the message. The task keeps a short excerpt of the message, so it still has context if the message is deleted. You can also create a task from the Details panel or the Tasks screen.
- **Fields.** Title, details, type (task, bug, follow-up, escalation), priority, due date and assignees. In a private conversation, assignees must be members; in a public channel, anyone in the workspace can be assigned.
- **What happens.**
  - A task card is posted in the conversation and kept current as the status changes.
  - Assignees get a `task` notification and a push.
  - In a linked conversation the module gets `task.created`. The task shows whether that was sent, sent in test mode, or not configured.
- **Idempotent.** The client sends a `clientRequestId`, so a retried create makes one task.
- **API.** `GET /v1/tasks?scope=mine|created|conversation|record|all&status=active|done|any`, `POST /v1/tasks`, `GET` and `PATCH /v1/tasks/:id`. The creator, the assignees and admins can update a task.

## Approvals

- **From chat.** Hover a message and choose the stamp icon, "Request approval". Modules raise approvals from events such as SampBidX pricing, Talk2Tax expenses and budgets, Sampcode survey sign-off, and SampCrew leave.
- **Fields.**
  - Category: general, pricing, survey, expense, budget, invoice or leave.
  - An optional amount, stored in minor units with an ISO currency.
  - Approvers, and a rule: **any one** approver settles it, or **everyone** must approve (any reject settles it).
- **Deciding.** Approvers can decide from the card in the conversation, from the Details panel, or from **Tasks & Approvals → To decide**. Each decision can carry a comment.
  - A second decision on a settled approval gets `409`.
  - Concurrent decisions are serialized with optimistic concurrency.
  - Every decision is audit-logged.
  - The requester is notified when it settles.
  - A module approval sends `approval.decided` back to the module.
- **Cancel.** The requester can cancel a pending request.
- **API.** `GET /v1/approvals?scope=to_decide|requested|conversation|record|all`, `POST /v1/approvals`, `GET /v1/approvals/:id`, `POST /v1/approvals/:id/decision`, `POST /v1/approvals/:id/cancel`.

## Projects

- **Notifications.** Adding someone, and news about a project, board, task or request: docs/notifications.md → Work sections.
- **Samptrek projects** are created and kept current by `project.*` and `milestone.*` events. Each has its project channel.
- **Connect projects** are made on the Projects screen. Creating one creates a private channel with the chosen members. Only its members see the project; people with `work.manage` (owners and admins) see every project and can join one as admin. Migration 061 made older public Connect project channels private.
- **Roles:** Admin (channel owner: manages people and settings), Member (reads and posts), Guest (reads only; `readOnly` on the membership, posting answers 403). Each project has at least one admin.
- **People:** _Manage people_ on a project card adds and removes people and changes roles at any time; anyone can leave. Changes send `project:changed` and `conversation:upsert`; removed people get `conversation:revoked` and lose the channel straight away. Every change is audited.
- **Counts.** Open tasks, overdue tasks and pending approvals are counted from the work in the project's channel.
- **API.** `GET` and `POST /v1/projects`, `GET /v1/projects/:id`, `PUT /v1/projects/:id/members/:userId {role}` (adds or changes), `DELETE /v1/projects/:id/members/:userId`. Projects carry `members [{userId, role}]`, `myRole` and `canManage`.

## From AI suggestions

AI summaries and the status digest offer **Create task** on suggested action items. It opens this
same form prefilled (assignee, due date, source message); the person reviews it and presses Create.
See [ai.md](ai.md).

## Tasks & Approvals hub (web and phone)

The Tasks section is one hub for every task and approval you are part of, whether it was raised
in chat, made on a board, given to you or given out by you.

- **Sections.** Overview (greeting, KPIs, focus on overdue and due today, approvals waiting on
  you, coming up this week, what you assigned and your open requests, your boards), My tasks,
  Assigned by me, Watching, Approvals (Waiting on me / My requests / Watching / Decided), Boards,
  Reports. The web keeps the section, view and grouping per person in the browser.
- **Views** (web): List (group by status, due date, priority, assignee, board or none; collapsible
  groups; select many for bulk changes), Board (Kanban, drag cards between columns), Calendar
  (month grid, drag to reschedule, undated tray, click a day to add) and Timeline (start to due
  bars). Filters: status, priority, due (overdue, today, next 7 days, no date), assignee, label,
  search, show finished. Phone: section chips, quick filters, grouped lists, Kanban per board.
- **Bulk actions** (web list): mark done, set status, priority or due date, assign to me, archive.
  `POST /v1/tasks/bulk {taskIds, patch}` answers `{updated, failed}`; tasks you can't edit are
  listed in `failed`.
- **Task fields.** Status (To do, In progress, In review, Blocked, Done, Cancelled), priority,
  type, assignees, **watchers** (follow without being responsible), start and due dates, a
  **reminder** before the due time, **repeat** (daily, weekdays, weekly, monthly, yearly: finishing
  makes the next one once), **labels** (board labels have colours), a **checklist** with
  per-item assignee and due date, **blocked by** other tasks, an **estimate** and **time logged**
  (`POST /v1/tasks/:id/time`), progress (manual or from the checklist), **files**
  (`POST /v1/tasks/:id/attachments/upload` then `POST /v1/tasks/:id/attachments`), duplicate
  (`POST /v1/tasks/:id/duplicate`) and archive.
- **Comments and history.** Every task and approval has comments with **@mentions**
  (`GET/POST /v1/{tasks|approvals}/:id/comments`, edit and delete your own) and a full activity
  history (`GET /v1/{tasks|approvals}/:id/activity`: created, changes with before → after,
  comments, files, time, decisions). Mentioned people get a `mention` notification; everyone else
  on the item gets one for the comment. Live event `work:comment`.
- **Assigning.** Assigning someone else notifies them (in-app, bell and push), and the task
  appears in their My tasks and in your Assigned by me, where you follow its status, checklist,
  comments and time. Status changes notify the creator and watchers.
- **Boards** (Nextcloud Deck style). A board has members with roles **admin** (settings and
  people), **editor** (cards) and **viewer** (read only), lists (columns, each tied to a status so
  moving a card updates its status), coloured labels, a colour and an emoji. Templates: Kanban,
  Simple, Sprint, Sales pipeline, Blank. A list that still has cards can't be removed (409).
  `GET/POST /v1/boards`, `GET/PATCH/DELETE /v1/boards/:id`, `PUT/DELETE
/v1/boards/:id/members/:userId`. Live events `board:upsert`, `board:removed`.
- **Multi-step approvals.** A request can have up to six **steps** (`stages`), each with its
  approvers and a rule (any one, or everyone). Only the current step is asked (`waitingOn`);
  approving completes the step and asks the next. Approvers can **approve**, **reject** or **ask
  for changes** (a comment is required): the request goes back to the requester
  (`changes_requested`), who edits and **resubmits** (`POST /v1/approvals/:id/resubmit`, starts a
  new round from step 1). Approvers can **hand on** their decision
  (`POST /v1/approvals/:id/delegate {toUserId}`); the requester can **remind** the people it waits
  on (`POST /v1/approvals/:id/remind`, once an hour, else 429). Requests have a priority, a decide-by
  date, **watchers** ("keep informed") and files. New categories: purchase, contract, travel,
  hiring, document, access.
- **Approval templates.** Save a route as a template (`POST /v1/approval-templates`); shared
  templates need `work.manage`.
- **Reports.** `GET /v1/work/report?days=7..366&who=me|team&boardId=` gives open, done, overdue,
  due this week, created and completed in range, on-time rate, median time to finish, time logged,
  by status, priority and label, a daily trend, a per-person table and approval outcomes with the
  median time to decide. The web exports it as CSV.
- **Reminders.** A sweep every minute sends a `reminder` notification to assignees when a task's
  reminder time passes (once per due date).
- **Notifications open the item.** Task and approval notifications carry `taskId`/`approvalId`;
  the bell, the notifications screen and push clicks (`/app?task=` or `/app?approval=`) open the
  task or approval panel.
- **Projects on the phone** (`app/projects.tsx`, `app/project/`): list, create, edit, people and
  roles, tasks and the channel. They read `/v1/projects`; the last copy shows offline, changes need
  a connection.
- **Phone.** Tasks and approvals come from the copy on the phone and work offline (ticking,
  checklist, watching, status and board moves are queued). Boards, comments, history, reports,
  hand on, remind and resubmit need a connection and cache what they last showed.
- **Migration** `096-work-hub` widens the status and category validators and adds
  `work_boards`, `work_comments`, `work_activity` and `approval_templates`.

## Live updates and offline

The server emits `task:upsert` and `approval:upsert` over Socket.IO to everyone involved. The web app patches its lists live and caches them in the signed-in identity's IndexedDB, so they still show offline (read only). Creating tasks and deciding approvals need a connection, and the buttons say so.

## Planned

- Board drag and drop on the phone (today: long-press a card and pick the list).
- Approval templates and multi-step routes from the phone's request form (today: on the web).
