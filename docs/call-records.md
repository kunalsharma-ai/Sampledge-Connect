# Call recordings, transcripts and notes

Record voice and video calls as audio, video and text, write notes during or after the call, and
find everything later in **Calls → Recordings & transcripts**. Works in both accounts (work and
personal), on the web and on the phone, for calls on the built-in call engine (LiveKit).

## What people see

### In a call

- **Record** opens the options. First pick **what to record** (one choice):
  - **Complete call**: everyone's voices and cameras, with a shared screen shown large.
  - **Cameras + sound**: everyone's cameras and voices (the browser recorder leaves shared screens
    out; the server recorder still shows a shared screen while it is on, and the panel says so).
  - **Screen share + sound**: the shared screen full size with every voice. When nobody shares,
    the browser recorder shows "Nobody is sharing a screen right now" and the server recorder
    shows whoever is talking. The panel warns when nobody is sharing yet.
  - **Audio only**: every voice, no picture. A voice call always records audio only.
  - Extras: **Text transcript**, and (browser recorder, picture modes) a separate audio-only file.
  - Transcript only is allowed: the audio needed to make it is kept hidden and deleted once the
    transcript is done.
- **Who records** is shown before and while recording: _Recorded on the server_ (keeps going if
  anyone reloads, closes the tab or loses the connection) or _Recorded in this browser_ (when no
  server recorder is set up: keep this tab open; a reload goes on in a new part). If the server
  recorder fails to start, the browser of the person who asked takes over under the same request
  (nobody is asked twice) and the app says so.
- **Consent.** Depending on Settings → Call recording:
  - _Ask everyone first_ (default): everyone in the call gets "X wants to record this call
    (video and a transcript). Allow?". Recording starts only when all of them allow it. One
    "Don't allow" cancels it. If nobody answers in 90 seconds the request lapses. The request can
    carry a reason, shows on top of everything (also when the call is minimised) and says when an
    answer could not be sent.
  - _Notify_: recording starts at once and everyone sees a red banner ("This call is being
    recorded … Staying in the call means you agree") with **OK** and **Leave call**.
  - Guests (outside people) can't answer, so they are always notified.
  - People who join while a recording is going on are asked first when the rule is "ask": the
    recording pauses until they answer. If they leave it goes on; if they refuse it stops.
  - **I no longer allow this** (Record panel) takes consent back: the recording stops for everyone,
    and what was recorded until then is kept. A new recording needs a new request.
- **REC chip** with a timer and what is being recorded ("REC 02:15 · video, audio, transcript")
  is shown to everyone in the call while it records.
- **Pause / Resume** (who started the recording, hosts, recording admins): nothing is recorded
  or transcribed while paused. Everyone sees "X paused the recording" and the chip shows
  **PAUSED**; resuming tells everyone too. Paused time is left out of the recording's timer. The
  web recorder pauses its MediaRecorder; the server recorder ends its file part on pause and
  starts a new part on resume.
- **Notes** and **Live transcript** buttons open the call notepad (below).

### Call notepad (in the call)

A floating window on the web (drag by its title, resize from the corner, move with the keyboard,
minimise to a chip; size and place are remembered; a bottom sheet on narrow screens) and a sheet
on the phone. Opening or closing it never touches the call. Three tabs:

- **Shared**: notes everyone in the call sees during and after the call. Everyone who was in the
  call can edit them (Settings → Call recording → "Who can edit shared notes" can make that the
  author only). Each note shows who wrote it and who last edited it; every change keeps the
  previous version (up to 50) under **history**. Two people editing at once don't overwrite each
  other: the second save comes back as a conflict with **Keep mine / Use theirs**.
- **Private**: only the author ever sees or edits these. They are never sent to anyone else's
  device, never in anyone else's exports, and nobody (not admins either) can open them.
- **Transcript**: the live transcript (below) with search, copy, jump to latest, and the
  recording's Pause / Resume / Stop.

Typing saves by itself after a short pause ("Saving… / Saved"). Every change is written to the
device first and sent when the network allows (web: a local queue retried on reconnect, so a
note written offline is never lost; phone: retried every 5 s). Each note keeps its time into the
call ("[12:04]", **Insert time** adds one into the text), its kind (note, key point, client
requirement, commitment, decision, follow-up action), an optional follow-up date, and the moment
of the recording when one is running. Jitsi calls have the notepad without the transcript.

### Live transcript

When a recording with **Text transcript** is live, every app in the call sends its own speech in
4-second clips (the live-captions pipeline, docs/calls.md) and the server keeps each line with
the speaker's name and the time into the call. Everyone in the call sees the lines in the
notepad's Transcript tab as they arrive; pausing the recording pauses the transcript. Phones
can't send their own clips (no MediaRecorder in native WebRTC), so one web app in the call
transcribes the phone's voice for it (participant attribute `capsend: "0"`). When the call ends,
the live lines become the record's transcript at once; when the recording's own transcript is
made later, it replaces them (marked "from the live transcript" until then). Speech to text is
never 100%: names and numbers need checking.

### After the call

The web shows "Call documentation saved" with **Open summary** when a call you recorded or wrote
notes in ends.

### Calls → call history

Like a phone dialer, Truecaller or WhatsApp: each call shows who, incoming/outgoing/missed,
voice/video, date, time and how long. Call info shows the exact time it was dialled/rang and
ended, and for recorded calls a **Recording, transcript and notes** box with badges (REC while
live, Video, Audio, Transcript with its line count, Notes) and buttons: **Open**, download each
file, download the transcript, download the notes.

**Call details** (click any call in the log) shows that on the left and the call's **Activity**
on the right: everything noted while the call ran, in order, with the clock time and the time
into the call. Filters: All, People, Screen share, Recording, Transcript. Steps noted:

- call started (voice/video) and ended; switched to video;
- each person joined, dropped off (reload or lost connection), reconnected, left, declined;
  guests joined/left;
- screen share started/stopped (from the media server, so it covers web, desktop and phones);
- recording asked for (and what), allowed/not allowed, started (on the server or in a browser,
  with its part), paused, resumed, stopped, cancelled/lapsed/time limit, each file saved
  (partly) or failed with the reason;
- transcript ready or failed.

Only people who were in the call or invited to it can read it (`GET /v1/calls/:id/timeline`,
404 for anyone else). Calls from before this was added have no activity. A step reported twice
(the page and the media server both see a reload) is noted once.

### Playback

The player (Recordings & transcripts → a record) has play/pause, back/forward 10 s, a full-width
position bar, speed (0.75× to 2×), volume and mute, full screen, and picture-in-picture for
video. Audio files show their real waveform (decoded on the device; files over 60 MB show a flat
line) and a click on it jumps there. A server recording is one picture made during the call
(the layout of its mode), so the view can't be switched afterwards. The server recorder needs a
few seconds to start, so the first seconds after **Record** (and after **Resume**) can be missing.

### Calls → Recordings & transcripts

Tabs: **All recordings**, **Audio**, **Video**, **Transcripts**, **Meeting notes**, plus filters
(voice/video, participant, has recording / transcript / notes, date range; phone: voice, video,
has…, last 7/30 days) and one search box over people, words said in the call, notes and the
call ID (paste the ID from Call details). A hit in the transcript shows the moment it was said
("03:12"); opening it starts the player right there.

Each record shows participants, call type, date, time, length, the files, the transcript status,
notes and follow-ups. Opening one gives:

- a **Call summary**: notes count (shared, private to you), decisions, action items (with
  follow-up dates), key moments in call order (tap to play from there when the note was linked to
  the recording) and who spoke (share of the words, from the transcript);
- a player (audio or video, parts if the recording was stopped and started again; back/forward
  10 s, speed on the web) with the current line shown as a caption;
- the transcript beside it: follows playback, tap/click a line to jump there, find in transcript,
  copy, correct lines, rename a speaker everywhere ("Speaker" → "Rahul");
- notes: add, edit (shared notes per the rule above, with edit history), mark follow-ups done,
  reminders, link to a contact or client, link to a moment of the recording;
- downloads, grouped: each audio/video file; **Call summary** as PDF / Word / TXT (date and time
  in your time zone, duration, participants, shared notes and your private notes, decisions,
  action items, key moments, the transcript); **Transcript** as PDF / Word / TXT / SRT / VTT /
  JSON; **Notes** as PDF / Word / TXT / Markdown; or everything as one .zip (files, transcript,
  notes and the summary PDF). Exports never include anyone else's private notes;
- **Share**: give someone in the workspace who was not in the call access to this one record
  (they get a notification; the person who shared, or anyone allowed to share, can take it back).
  Shared people can watch and read but not edit, delete or share further;
- access history (who opened, downloaded, shared or deleted it) for people who may delete it.

Reminders on notes arrive as notifications (bell, pop-up, push) and open the record.

### Settings → Workspace → Call recording

Owner, or a Super Admin with `recordings.manage` / `tenant.manage`:

- allow call recording on/off;
- who can start one: anyone in the call, hosts (who started the call, chat owners and
  moderators), or admins only;
- consent: ask everyone first, or notify;
- make transcripts on/off;
- who can open a recording: only people who were in the call (default), or everyone in the chat;
- who can edit shared notes: everyone who was in the call (default) or only each note's author;
- who can download files and exports: everyone who can open the record (default), the person who
  recorded (and hosts/recording admins), or admins only. Others still play it in the app;
- who can share a record with someone else: people who were in the call, the person who recorded
  (default, plus hosts/recording admins), admins only, or nobody;
- delete files after N days, delete transcripts after N days, delete call notes after N days
  (empty = keep);
- longest recording in minutes (default 240).

It also shows whether speech-to-text and the server recorder are set up.

## Recording requests

Every request is kept with the call's record (`requests`, the last 50): who asked, why, who was
asked and what they answered, when it was asked, answered, started and ended, how it ended and what
went wrong. Its id is the recording session's id. Status: `pending`, `approved` (everyone said yes,
the recorder is starting), `recording`, `paused`, `stopped`, `rejected`, `cancelled` (taken back, no
answer, call ended) or `failed`. Everyone in the call gets each change live (`callrecord:changed`)
and a plain sentence when it ends (`recordingOutcomeText`, shared by web and phone).

- An answer names the request it is for (`requestId`), so a late click can't answer a newer one
  (409). Answering twice changes nothing.
- "REC" shows only once a recorder is really running; until then it says "Starting…".
- After a failed start the server recorder is skipped for 15 minutes.
- **Personal accounts** (calls with people outside the organization) record the same way. Their
  recordings can't be shared beyond the people in the call. The routes are on the list in
  `apps/api/src/network/network-gate.ts`: a new route for calls must be added there, otherwise
  personal accounts get 403.
- Browser permissions are separate: Allow never opens the microphone, camera or screen. A person
  whose microphone is blocked can still record what the others say.
- Web: both accounts are loaded on one page and share one recording store
  (`call-recording.tsx`); only the account that is in the call may write to it.

## How it works

- **Who records.** `source: auto` (default) uses the workspace's **server recorder** (LiveKit
  Egress, room-composite) whenever it is set up, from web and phone alike, so a refresh, a closed
  tab or a crash on any device doesn't stop the recording. The server recorder's picture per mode:
  complete call = `speaker` layout, cameras + sound = `grid`, screen share = `single-speaker`.
  Audio-only server files are MP4 (AAC) files (egress always appends `.mp4`).
- **Browser recorder** (no server recorder, or it failed): the browser of the person who pressed
  Record records the call it receives (a mix of every voice, following microphone changes such as
  noise cancellation or a new device; for video, a 960×540 picture at 15 fps drawn by a worker so a
  background tab keeps drawing) with MediaRecorder and uploads 5-second pieces while the call goes
  on (`PUT /v1/call-records/:id/files/:fileId/chunks/:seq`, resumable and idempotent; a gap
  answers 409 with the piece it expects). Pieces are also kept in the browser (IndexedDB) until the
  server has them: after a crash or closed tab they are sent on the next page load and the file is
  completed. A reload starts a new **part** (each recorder run has its own `instanceId`; the old
  part is stored as _partly saved_ with a note) instead of corrupting the file. Finished WebM files
  get their duration written in, so players show the length and can seek.
- **Reloading during a call** doesn't end it: the person shows as reconnecting for 30 seconds
  (`CALL_RECONNECT_GRACE_MS`) and the page rejoins by itself; the recording goes on.
- **Server recorder health**: Settings → Call recording shows whether the server recorder is
  ready and its last failure in plain words (e.g. it couldn't reach the call server's public
  address).
- **Phones** can't record a call inside the app (no MediaRecorder in React Native). The phone asks
  the workspace's **server recorder** (LiveKit Egress) instead, when it is set up; otherwise the
  Record panel says so and someone on a computer can record. From a phone, video and sound come
  as one file (there is no separate audio file in that case); audio-only is its own file.
- **Jitsi Meet calls** can't be recorded or transcribed here (their media doesn't pass through
  SampConnect). Notes still work.
- **Files** go into the workspace's folder file store (never MongoDB) and count against the
  storage of the person who recorded (`413 … reason: storage` when full). They don't show in the
  old Recordings library or as chat messages.
- **Transcripts** are made after each file is stored, one at a time (one job per 15 s sweep), by
  the workspace's own speech-to-text server (Settings → Integrations → AI → Speech-to-text, any
  Whisper-compatible server). Speaker names come from who was talking at that moment (the
  media server's active speakers, sent as turns by the recorder's app; for the server recorder
  by the app of whoever started it, so a server file's transcript waits 8 s for its last turns).
  If nobody's app sent turns (for example, it was started from a phone), lines say "Speaker" and
  can be renamed. Without a speech-to-text server the transcript waits ("No
  speech-to-text server") and is made as soon as one is added. Failures retry with back-off;
  "Try again" re-queues. Accuracy depends on the model and the audio; it is never 100%.
- **Sweeper** (every 20 s, one server at a time): lapses consent requests, stops recordings at the
  time limit, and stores what arrived when a recorder has been silent for 3 minutes.
- **Sync.** Every change sends `callrecord:changed` to everyone who may see it (private notes only
  to their author's devices). Web, phone and other tabs re-read at once and after a reconnect.
- **Encryption at rest.** Note text (and its history), transcript lines and live-transcript lines
  are sealed with the workspace's own data key (AES-256-GCM, the compliance key vault,
  docs/compliance.md) before they reach MongoDB. Search still works through a blind index: each
  word's 2–10 letter prefixes are stored only as HMACs with a workspace key, and results are
  checked again after decrypting. Older plain notes/transcripts are sealed by the sweeper. The
  audio and video **files** are not encrypted by SampConnect (they must stay seekable for
  playback and resumable for upload): keep the file store on an encrypted disk.
- **Privacy and audit.** Only people who were in the call (and the person who recorded) can open a
  record, unless the workspace chose "everyone in the chat", plus anyone it was shared with. Delete: the person who recorded, chat
  owners/moderators, recording admins. Legal holds block deletes and retention
  (docs/compliance.md). Opens (once an hour per person), downloads, deletes, consent answers,
  starts, stops, shares and unshares are in the audit log as `call_record.*`. Download links are signed and expire
  (files 6 h, exports 10 min).

## API

| Route                                                                                     | What                                                                                                                       |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET/POST /v1/calls/:callId/record`                                                       | recording state in a call / start (`mode: full\|video\|screen\|audio`, `audio`, `transcript`, `source: auto\|app\|server`) |
| `POST /v1/call-records/:id/consent` · `/stop` · `/pause` · `/resume`                      | answer the request (`accept`, `requestId`) · stop or cancel · pause · resume                                               |
| `GET /v1/calls/:callId/live-transcript`                                                   | live transcript lines of the call's recording (`state: on\|paused\|off`)                                                   |
| `POST /v1/call-records/:id/files` · `PUT …/files/:fileId/chunks/:seq` · `POST …/complete` | recorder uploads                                                                                                           |
| `POST /v1/call-records/:id/speakers`                                                      | active-speaker turns for speaker names                                                                                     |
| `GET /v1/call-records?tab=&q=&media=&participant=&has=&from=&to=` · `GET/DELETE …/:id`    | list, open, delete                                                                                                         |
| `GET /v1/call-records/:id/files/:fileId/url[?download=1]` · `DELETE …/files/:fileId`      | play/download, delete one file                                                                                             |
| `GET/PATCH/POST /v1/call-records/:id/transcript`                                          | read, correct, (re)transcribe                                                                                              |
| `POST /v1/call-records/:id/export` (`what`, `tz`)                                         | signed link: summary/transcript/notes as pdf/docx/txt, srt/vtt/json, notes.md, zip                                         |
| `POST /v1/call-records/:id/share` (`userIds`) · `DELETE …/share/:userId`                  | share with people in the workspace · take it back                                                                          |
| `GET /v1/call-records/:id/activity`                                                       | access history                                                                                                             |
| `GET/POST /v1/call-notes` · `PATCH/DELETE /v1/call-notes/:id` · `GET …/:id/history`       | notes (`PATCH` takes `revision`; 409 with the current note on a conflict) · history                                        |
| `GET/PUT /v1/admin/call-recording-rules`                                                  | workspace rules                                                                                                            |
| `GET /v1/calls/history`                                                                   | each entry has `record` (what was kept)                                                                                    |

Data: `call_records`, `call_record_uploads`, `call_transcripts`, `call_notes` (migration
`104-call-records`), `call_live_lines` (migration `115-call-notepad`), `call_events` (call
activity, migration `129-call-events`, `GET /v1/calls/:callId/timeline`). Contracts: `packages/contracts/src/call-records.ts`.

## Setup notes

- Speech-to-text: Settings → Integrations → AI → Speech-to-text (self-hosted, e.g.
  faster-whisper-server or whisper.cpp's server, free and open source). Nothing is sent to outside
  services and no paid API is used. Until one is added, transcripts wait ("No speech-to-text
  server") and start by themselves once it is.
- Server recorder for phones: the LiveKit Egress service (docs/recordings.md, docs/calls.md).
- Laws differ by country on recording calls; the consent setting "Ask everyone first" is the safe
  default.
