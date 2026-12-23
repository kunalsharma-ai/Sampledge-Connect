# Call history ("Calls")

Calls is SampConnect's call log, like the one on a phone: every voice and video call you made,
got or missed, one-to-one and group, on either call engine (LiveKit or Jitsi Meet). It sits right
under Messages in the web menu (green phone tile, red with a count while calls are missed) and is
a tab in the phone app (Client Inbox moved to More to make room).

## What it shows

Each entry: who (photo or a stack of two for group calls, the chat's name for groups), incoming
or outgoing, voice or video, the outcome, when, how long you talked, and a "Recorded" mark when
the call has a recording. Outcomes, from your point of view:

| Outcome      | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `answered`   | You were in the call with at least one other person (or guest). |
| `missed`     | Someone else called, it rang for you and you never picked up.   |
| `declined`   | You said no.                                                    |
| `unanswered` | Your call that nobody picked up, or everybody declined.         |
| `ongoing`    | The call is still live (the row shows Join).                    |

Filters: All, Missed, Incoming, Outgoing, Video, Voice; the web also searches by name. Tapping the
phone or camera button calls the same person or group back (or joins if a call is live there).
Call info shows everyone and what they did, the recording(s), Message, and "Remove from call log".
"Clear call log" empties your own log. Other people's logs and recordings are never touched.

Outgoing calls nobody answered say why: **Cancelled** (you hung up first), **Declined**, **Busy**,
**Unreachable** or **No answer** (`callLogReason`). What the other person hides from callers stays
hidden here too.

## How it works

Nothing new is written while a call runs. Every call already has a record in `calls` with everyone
invited or joined (`participants[]`, states ringing/joined/left/declined/missed), so the log is a
per-person view of that collection (`CallLogService`, index `log_by_person`, migration
`065-call-log`). Per person, `call_log_state` keeps `seenAt` (missed-calls badge) and `clearedAt`
(Clear call log); removed entries are in `calls.hiddenFor`. Talk time runs from when you and
someone else were both in until you left or the call ended.

API (signed in):

- `GET /v1/calls/history?filter=all|missed|incoming|outgoing|video|voice&before=&limit=&conversationId=`
  returns `{ items, nextBefore, missedUnseen }` (contracts `CallLogPage`).
- `GET /v1/calls/history/summary` returns the badge.
- `POST /v1/calls/history/seen` clears the badge on all your devices.
- `POST /v1/calls/history/remove` `{ callIds }` and `POST /v1/calls/history/clear`.

## Sync

Whenever a call's people change (start, join, decline, leave, ring timeout, end) the API sends
`calllog:changed` to every participant's devices; opening, removing and clearing send it to your
own devices. Lists refetch, and refetch again after a reconnect. Offline, web and phone show the
last first page they saw; the phone also remembers that Calls was opened and clears the badge
everywhere once it is back online.

## Personal (SampConnect Network) account

Calls and call history work the same in the personal/friends space: web shows Calls under
Messages in the Network menu, the phone keeps the Calls tab, and `/v1/calls` is on both
NetworkGate allowlists (server and `apps/mobile/src/lib/networkSpace.ts`). Work and personal logs
are separate. Calls between friends run on the **platform-wide** call server (Super admin →
Integrations → Calls, or the `LIVEKIT_*` bootstrap variables), because they don't belong to one
organization; a call server saved only in an organization's own Integrations doesn't cover them.

## Call recordings, transcripts and notes

Recording calls as audio, video and text with consent, notes, the Recordings & transcripts tab of Calls and Settings → Call recording: see [call-records.md](call-records.md).
