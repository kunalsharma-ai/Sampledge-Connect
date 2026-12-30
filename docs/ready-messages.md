# Ready-made messages

One library of short greetings and conversation starters, in English and Hindi, for every place where people write. Nothing is
ever sent by itself: a line goes only when somebody presses send.

## Where it shows

| Place                                              | What people get                                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Every Connect button, public page and scanned card | The greeting window: pick, preview, change, send, or send without                                      |
| A new chat or small group nobody of yours wrote in | The strip "Break the ice: start a conversation" above the box, until something is sent or it is closed |
| Every other chat, channel, thread                  | A light bulb in the composer bar opens the same strip                                                  |
| Meeting chat and Vibe Live                         | The light bulb, dark                                                                                   |
| Support chat                                       | The strip with help topics until the first question, then the light bulb                               |
| Game rooms and matches                             | A row of short lines; one tap sends, so nobody types in the middle of a move                           |

In the strip the words go to the box, where they can be changed, and only the arrow sends at once. Words somebody typed are
never replaced. A press sends once: the next one counts when the first is done and a moment has passed. **Show others** goes
through all lines of a kind before any comes twice. The language follows the app and can be switched in the strip.

Sending goes through the chat's own way (the outbox, `room.say`, the support chat, the match chat), so blocks, connections,
limits, checks and notifications are the ones of that chat. Where the box is closed, the strip is too.

The website chat between a business and its customers (Client Inbox) has its own saved replies and does not use this.

## Members of a panel

- With a request only an **unchanged** line of the library goes along. Their own words, and lines about work, are dropped by the
  server. After Accept they write what they like.
- They don't see the work groups (Professional, Networking, Business). Teens get the help topics of the support chat only.
- Nobody learns that somebody comes from a panel: when a person of the full app writes their own words to a member, the sender
  sees them on the request as always; the member sees them in the chat after Accept.

## The parts

- `packages/contracts/src/ready-lines.ts`: the groups with their places, the lines that come with SampConnect, and the shared
  helpers. A new chat passes its place (`request`, `chat`, `group`, `game`, `support`) and is done.
- `apps/api/src/ready-lines`: `GET /v1/me/ready-lines` gives a person the lines they may use. `RequestGreetings` puts the
  words of a request into the chat after Accept, once.
- Web: `lib/ready-lines.ts`, `components/ready-lines/`. Phone: `state/useReadyLines.ts`, `components/ReadyLines.tsx`. Both keep
  the last copy for when there is no connection.

## Changing lines from MADP

`/v1/panel-network/admin/ready-lines` with the MADP key: `GET` lists everything, `POST` adds a line, `PUT /:id` changes one,
`PATCH /:id` switches it on or off, `DELETE /:id` removes an added line or puts a built-in one back as it came. Rows live in
`ready_lines`; a row replaces the built-in line of its id. Both languages are required, up to 160 characters. Changes show within
seconds on the server and at the next opening (at most 5 minutes) for people. Every change is in the audit log
(`platform.ready_lines`).
