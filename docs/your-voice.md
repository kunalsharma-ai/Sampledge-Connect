# Your Voice

One place to send feedback, ask questions, report problems, share ideas and say thank you, and to
follow the answer. Web, desktop and phone, work and personal accounts, light and dark.

| Name               | What it is                                                                    |
| ------------------ | ----------------------------------------------------------------------------- |
| Your Voice         | The section, on the Connect side of the menu                                  |
| Ask Samp           | Questions with a threaded answer                                              |
| Innovation Corner  | Suggest a feature or share an idea                                            |
| Report an Issue    | Problems, with the kind of problem and optional device details                |
| Kudos Corner       | Compliments                                                                   |
| My Voice Dashboard | Everything you sent: status, history, answers, rating                         |
| IdeaSphere         | Public ideas with votes, reactions, comments, following and stages            |
| Quick Answers      | The FAQs of the [Help center](help-center.md)                                 |
| Team desk          | Where the team answers (admins; the SampConnect team has its own in /console) |

A Help center question and a Your Voice submission are the **same record** (`support_queries`), so
nothing is asked or answered in two places. Migration `158-your-voice` gives old questions a
reference and a history. The old `/v1/support/*` routes keep working for older apps.

## Sending

- Only a title and a category are needed. Name, email, workspace, department and time are filled in.
- **Who gets it**: the SampConnect team, or your own workspace's admins. Personal accounts have no
  workspace, so theirs go to SampConnect.
- Every submission gets a reference such as `IS-7KQ2MX` (`VOICE_REF`). It is random, so it says
  nothing about how many there are.
- Up to 8 files. Type and size follow the team's settings. The web can record the screen; recording
  starts only when you press the button and pick what to share.
- Device details are off until you tick them, and every value is shown before you send. Passwords
  and messages are never collected.
- Offline, submissions, replies, votes and comments wait and are sent in order later. The same
  `clientId` never makes two submissions. Files need a connection.
- An answer time is shown only when the team wrote one in its settings.

## The shortcut

A small feedback button on every screen opens the form on top of what you are doing, with that
section filled in. Closing it leaves you where you were.

- Web and desktop: in the header, and at the end of the slim strip while the header is hidden
  (`voice-shortcut.tsx`, `top-bar.tsx`).
- Phone: in the header of each section (`withVoiceShortcut`, `VoiceShortcut`), and as **Feedback**
  in the Create (+) sheet for the tab screens, whose headers are full. The section comes from
  `voiceSectionOfPath`. In an open chat it is on the chat's details screen. Full-screen viewers,
  the status studio and calls leave it out so it never covers content.

A new phone screen gets it by itself, unless it sets its own `headerRight`: wrap that in
`withVoiceShortcut`.

## Status, answers and rating

Submitted, Under review, More info needed, Answered, Resolved, Closed. A reply from the author opens
it again. Once it is resolved or closed the author can rate it (stars, helpful, solved, a comment).
Ratings are about the answer and are kept apart from idea votes.

## Public ideas

- A submission is **private**. Nothing becomes public by itself: the author must allow it, with
  their name or anonymously, and the team must approve it.
- The public idea is a separate copy (`voice_ideas`). Email addresses and phone numbers are taken
  out (`voicePublicText`), files are never copied, and the team can edit the text first.
- Ideas for a workspace are seen only in that workspace; ideas for SampConnect by everyone.
- One vote per person, counted once across their work and personal account. The page says that votes
  don't guarantee an idea is built.
- Anyone can report an idea or comment. The team hides, edits or clears it. "Anonymous" hides the
  name from the public, not from the team.

## Team desk

| Desk        | Routes                 | Who                                                                                           |
| ----------- | ---------------------- | --------------------------------------------------------------------------------------------- |
| Workspace   | `/v1/voice-desk/*`     | Super admins, admins with `voice.manage`; members named under "People who answer" only answer |
| SampConnect | `/v1/platform/voice/*` | Console: `support.view` answers, `content.manage` also approves ideas and changes settings    |

Search and filters, status, assignee, priority, category, urgent, notes the author never sees, join
a duplicate, pass on to SampConnect, idea approval, numbers and settings. The phone has all of it
except numbers and settings, which are on the web.

People use `/v1/voice/*`. A private submission is readable only by its author and that desk; anyone
else gets "not found".

## Settings

Per team (`VoiceSettingsSchema`): who can send, IdeaSphere and comments on or off, categories, file
types and size, notifications, emails, the words used in them, the usual answer time, the rating
question and people who answer.

## Notifications and limits

No second system: kinds `voice_reply`, `voice_status`, `voice_new` and `voice_idea` go through
[notifications](notifications.md) and follow each person's settings. Emails use the normal mail
service, can be switched off per person, and never contain the answer. Live updates are
`voice:changed`. Sending, uploading and engaging are rate limited.

The console can switch it off with the feature key `voice.hub`
([feature-control.md](feature-control.md)); your own past submissions stay readable.
