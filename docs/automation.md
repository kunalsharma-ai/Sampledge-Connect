# Business → Automation

Workflows that react to what happens in the CRM and in campaigns: **when** something happens, run
**steps** for that contact (send, wait, branch, tag, add to a list, assign, create a follow-up,
notify the team). Stage 2 of the Broadcasting, Marketing & Advertising plan (docs/broadcasts.md is
stage 1). Part of SampConnect Business (docs/business.md): the console turns the **Automation**
module on, the owner gives it to selected people (Settings → Business access).

## Triggers

| Trigger                                                    | Fires when                                                                               | Options                     |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------- |
| A contact is added                                         | A CRM contact is created by hand, by CSV import or from Business Inbox                   | Only from some sources      |
| Lifecycle changes                                          | Lead / qualified / customer / inactive / lost (by a person or a workflow)                | Only to one stage           |
| A tag is added                                             | A person or a workflow tags a contact                                                    | One tag                     |
| A deal moves stage                                         | A deal of the contact (or its company) moves in the pipeline                             | One stage                   |
| A link is clicked                                          | First click on a tracked link in a broadcast or workflow message                         | One broadcast               |
| The contact replies                                        | A WhatsApp reply (Meta's webhook). Email and SMS replies don't reach SampConnect         | One channel                 |
| The contact opts out                                       | Unsubscribe link, STOP reply, WhatsApp opt-out, or someone adds them to the opt-out list | One channel                 |
| The contact goes quiet                                     | No CRM activity for N days (WhatsApp replies count as activity); checked every hour      | Days                        |
| Someone joins SampConnect                                  | A new registration. Only while Console lets this business write to everyone              | —                           |
| A new connection                                           | Somebody and the person who made the workflow become connected                           | —                           |
| A new enquiry                                              | A new conversation in the Business Inbox                                                 | Website, SampConnect, other |
| A chatbot choice                                           | Somebody presses a choice                                                                | Chatbot, answer             |
| Asks for an executive                                      | The chatbot hands over                                                                   | Channel                     |
| A conversation is resolved                                 | By the team or the chatbot                                                               | Channel                     |
| A broadcast reaches them / they answer it / they finish it | SampConnect broadcasts                                                                   | One broadcast, answer       |
| On a date and time                                         | Everybody in an audience, once or every day, week or month                               | Audience, start             |
| Birthday or anniversary                                    | Every year, from the date on the CRM contact, in the business's time zone                | Days before, time           |
| Added by hand                                              | "Add people" on an active workflow: contacts and/or a whole audience                     | —                           |
| An order is placed                                         | Somebody orders in the shop, or the team writes an order down                            |                             |
| An order moves on                                          | An order reaches a step (confirmed, being prepared, on the way, completed, cancelled)    | The step                    |
| An order is paid                                           | Nothing is left to pay on an order                                                       |                             |

**Who may enter**: optional rules (lifecycle, tag, source, country, opted in on a channel, in an
audience, has an owner). **Re-entry**: only once (default), every time (never while already in it),
or again after N days. A contact is never in the same workflow twice at once, and never re-enters
within a minute, so workflows that set each other off can't loop. "Goes quiet" with "every time"
means once per quiet spell. **Leave when they reply** (on by default) takes people out of the
workflow on a WhatsApp reply.

## Steps

| Step                        | Does                                                                                                                                                                                                                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Send a message              | A Broadcasts template on WhatsApp, email or SMS; up to three channels tried in order. Same rules as broadcasts: opted in, not on the opt-out list, frequency cap, the workspace's own channels, Meta-approved WhatsApp templates, tracked links (`utm_medium=automation`), unsubscribe link and one-click headers |
| Wait                        | Minutes, hours or days                                                                                                                                                                                                                                                                                            |
| If / else                   | All or any of: the contact rules above plus "replied" / "clicked a link" since entering the workflow. Each branch has its own steps; after a branch ends the workflow carries on below the If                                                                                                                     |
| Update the contact          | Lifecycle, add tags, remove tags (fires the lifecycle and tag triggers for other workflows)                                                                                                                                                                                                                       |
| Add to / remove from a list | A Broadcasts audience list (segments fill themselves)                                                                                                                                                                                                                                                             |
| Assign an owner             | One teammate, or several taking turns; keeps an existing owner unless told not to                                                                                                                                                                                                                                 |
| Create a follow-up          | A CRM follow-up for the contact's owner (else the workflow's creator) or a teammate, due in N days                                                                                                                                                                                                                |
| Notify the team             | In-app notification with sound and push (kind `business_alert`) that opens the CRM contact; to the contact's owner and/or teammates with CRM access                                                                                                                                                               |
| Wait for them               | Until they reply, click, answer or finish, or the time is over. An If after it splits the two                                                                                                                                                                                                                     |
| Write in their chat         | A message in the conversation they started, marked "Automatic message". Skipped when there is none                                                                                                                                                                                                                |
| Give the chat to your team  | Priority, team and executive; the chatbot stops                                                                                                                                                                                                                                                                   |
| Resolve the chat            | Marks their conversation resolved                                                                                                                                                                                                                                                                                 |
| Add to the CRM              | Somebody who wrote to you becomes a lead, unless the same email or phone is already there                                                                                                                                                                                                                         |
| Start another workflow      | They enter it from its first step (its own rules on who may enter apply)                                                                                                                                                                                                                                          |
| Tell another system         | A signed request to your own https address, see Webhooks below                                                                                                                                                                                                                                                    |

If / else also knows: pressed an answer, finished the survey, is in the CRM, your business is open now.

**People who are not in the CRM** can go through a workflow too (a new member, a connection, a website
visitor). Steps that need a CRM contact are skipped until "Add to the CRM" has run. Members who never
wrote to the business appear only as "SampConnect member": no name, no contact details, and nothing
about them is sent to a webhook.

## Webhooks

`POST` with JSON (`id`, `type`, `at`, `workflow`, `reason`, `person`) to a public https address;
private addresses are refused and redirects are not followed. The same `id` can arrive twice after a
retry, so ignore one you already handled. Anything but a 2xx answer is a failure: it is tried again
after growing pauses, 0 to 5 times as set on the step, then logged as failed.

Check each request with the key shown on the step (managers only):

- Header `x-sampconnect-signature: t=<seconds>,v1=<hex>`
- `v1` = HMAC-SHA256 with the key over `<seconds>.<raw body>`; compare in constant time and refuse
  an old `t`.

Only a Business manager can turn on a workflow with this step. Console can switch webhooks off for a
workspace.

## Versions, problems and limits

- Every time a workflow is turned on with changes, a version is kept. "Bring back" copies an older one
  into the paused workflow; nothing starts until it is turned on.
- Failed steps are counted on the workflow and listed in its log.
- Console → organisation → Business sets how many workflows can be on at once (default 50).

A workflow for people who opted out can't send them messages (refused when saved).

## Building and running

- **Web**: Business → Automation. Start blank or from six ready-made workflows (welcome new leads,
  follow up when there is no reply, mark clickers as engaged, tell the owner about replies, win back
  quiet contacts, welcome new customers). The builder shows the trigger and the steps as a flow:
  **+** adds a step anywhere (also inside If branches), drag a step by its handle onto any **+** to
  move it (an If moves with its branches). Steps show their numbers since the workflow was turned on.
- **Turning on**: blocked until problems are fixed (template missing or not approved by Meta,
  channel not set up, deleted list, teammates without CRM access). While "Managers approve
  broadcasts" is on (Broadcasts → Channels & rules), only a Business manager (owner or
  `business.manage`) turns workflows on. An active workflow must be paused to change it; people
  wait where they are and carry on when it is turned back on. Deleting ends what is left and
  cancels its queued messages.
- **Test run**: pick a contact, optionally pretend they replied or clicked; shows each step with
  what would happen (who would get which message, which branch). Nothing is sent or changed.
- **People**: everyone in it or who went through it, why they entered, where they wait, why they
  left; "Take out" ends one contact's run. **Log**: every step for every contact (kept 180 days),
  filter to skipped and failed.
- **Phone**: Business → Automation (branch icon on the CRM tab): list, on/pause, the steps as an
  outline with numbers, test run, people with Take out, log. Steps are built on the web.

## How it works

- `apps/api/src/business/marketing/automation.{bus,engine,service,controller}.ts`, contracts
  `packages/contracts/src/automation.ts`, migration `108-automation`.
- The CRM and the senders tell `AutomationBus` what happened; it hands events to the engine in order
  after the request finishes, so a failing workflow never fails the request.
- `marketing_enrollments` is the queue: one row per contact per run, claimed by moving `nextAt` a
  minute ahead (a stopped server's work is picked up a minute later). Each step is logged in
  `marketing_workflow_logs`.
- A message step writes a `marketing_sends` row (no broadcast, run 0, `workflowId`/`stepId`) and
  the Broadcasts queue sends it, with its rate limits, retries and re-check of consent. A unique
  index allows one message per enrollment step, so a step that runs twice sends once.
- API: `/v1/business/automation/` `options`, `contacts?q=`, `contact/:id`, `workflows` (CRUD),
  `workflows/:id/{duplicate,activate,pause,test,enrol}`, `workflows/:id/runs`,
  `workflows/:id/runs/:runId/stop`, `workflows/:id/log`. Live refresh: `business:changed` area
  `workflows`.

## Loyalty, feedback and forms

**They reach a loyalty level** and **They tell you how it was** (docs/loyalty.md; happy, unhappy or any), and
**They send an enquiry form** (docs/business-integrations.md).

## Bookings

Two triggers (docs/bookings.md): **Somebody books** and **A booking changes**, for every step or one
of them (confirmed, done, did not come, cancelled). They reach only customers who are in the CRM.
