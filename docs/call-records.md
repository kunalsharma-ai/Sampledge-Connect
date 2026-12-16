# Call recordings, transcripts and notes

Record voice and video calls as audio, video and text, write notes during or after the call, and
find everything later in **Calls → Recordings & transcripts**. Works in both accounts (work and
personal), on the web and on the phone, for calls on the built-in call engine (LiveKit).

## What people see

### In a call

- **Record** opens the options. Each one is a separate switch, in any mix:
  - Voice call: **Audio recording**, **Text transcript**.
  - Video call: **Video recording** (cameras and shared screens with the sound, one file),
    **Audio recording** (a separate audio-only file), **Text transcript**.
  - Transcript only is allowed: the audio needed to make it is kept hidden and deleted once the
    transcript is done.
- **Consent.** Depending on Settings → Call recording:
  - _Ask everyone first_ (default): everyone in the call gets "X wants to record this call
    (video and a transcript). Allow?". Recording starts only when all of them allow it. One
    "Don't allow" cancels it. If nobody answers in 90 seconds the request lapses.
  - _Notify_: recording starts at once and everyone sees a red banner ("This call is being
    recorded … Staying in the call means you agree") with **OK** and **Leave call**.
  - Guests (outside people) can't answer, so they are always notified. People who join while a
    recording is going on are notified too.
- **REC chip** with a timer and what is being recorded ("REC 02:15 · video, audio, transcript")
  is shown to everyone in the call while it records.
- **Notes** (web and phone, also in Jitsi calls): note, key point, client requirement,
  commitment, decision, follow-up action; optional follow-up date; private by default or shared
  with the call. Notes written while recording are linked to that moment of the recording.

### Calls → call history

Like a phone dialer, Truecaller or WhatsApp: each call shows who, incoming/outgoing/missed,
voice/video, date, time and how long. Call info shows the exact time it was dialled/rang and
ended, and for recorded calls a **Recording, transcript and notes** box with badges (REC while
live, Video, Audio, Transcript with its line count, Notes) and buttons: **Open**, download each
file, download the transcript, download the notes.

### Calls → Recordings & transcripts

Tabs: **All recordings**, **Audio**, **Video**, **Transcripts**, **Meeting notes**, plus a
voice/video filter and one search box over people, words said in the call and notes.

Each record shows participants, call type, date, time, length, the files, the transcript status,
notes and follow-ups. Opening one gives:

- a player (audio or video, parts if the recording was stopped and started again; back/forward
  10 s, speed on the web) with the current line shown as a caption;
- the transcript beside it: follows playback, tap/click a line to jump there, find in transcript,
  copy, correct lines, rename a speaker everywhere ("Speaker" → "Rahul");
- notes: add, edit, mark follow-ups done, reminders, link to a contact or client, link to a
  moment of the recording;
- downloads: each audio/video file, transcript as .txt / .srt / .vtt / .json, notes as .md, or
  everything as one .zip;
- access history (who opened, downloaded or deleted it) for people who may delete it.

Reminders on notes arrive as notifications (bell, pop-up, push) and open the record.

### Settings → Workspace → Call recording

Owner, or a super admin with `recordings.manage` / `tenant.manage`:

- allow call recording on/off;
- who can start one: anyone in the call, hosts (who started the call, chat owners and
  moderators), or admins only;
- consent: ask everyone first, or notify;
- make transcripts on/off;
- who can open a recording: only people who were in the call (default), or everyone in the chat;
- delete files after N days, delete transcripts after N days (empty = keep);
- longest recording in minutes (default 240).

It also shows whether speech-to-text and the server recorder are set up.

## How it works

- **Who records.** On the web, the browser of the person who pressed Record records the call it
  receives (a mix of every voice; for video, every camera and screen share drawn into one
  1280×720 picture) with MediaRecorder and uploads it in 5-second pieces while the call goes on
  (`PUT /v1/call-records/:id/files/:fileId/chunks/:seq`, resumable and idempotent; a gap answers
  409 with the piece it expects). A dropped connection or closed tab loses seconds, not the call:
  pieces that arrived are stored as a _partly saved_ file. No extra CPU on the server.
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
  recorder's active-speaker turns). Without a speech-to-text server the transcript waits ("No
  speech-to-text server") and is made as soon as one is added. Failures retry with back-off;
  "Try again" re-queues. Accuracy depends on the model and the audio; it is never 100%.
- **Sweeper** (every 20 s, one server at a time): lapses consent requests, stops recordings at the
  time limit, and stores what arrived when a recorder has been silent for 3 minutes.
- **Sync.** Every change sends `callrecord:changed` to everyone who may see it (private notes only
  to their author's devices). Web, phone and other tabs re-read at once and after a reconnect.
- **Privacy and audit.** Only people who were in the call (and the person who recorded) can open a
  record, unless the workspace chose "everyone in the chat". Delete: the person who recorded, chat
  owners/moderators, recording admins. Legal holds block deletes and retention
  (docs/compliance.md). Opens (once an hour per person), downloads, deletes, consent answers,
  starts and stops are in the audit log as `call_record.*`. Download links are signed and expire
  (files 6 h, exports 10 min).

## API

| Route                                                                                     | What                                                                                      |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET/POST /v1/calls/:callId/record`                                                       | recording state in a call / start (`audio`, `video`, `transcript`, `source: app\|server`) |
| `POST /v1/call-records/:id/consent` · `/stop`                                             | answer the request · stop or cancel                                                       |
| `POST /v1/call-records/:id/files` · `PUT …/files/:fileId/chunks/:seq` · `POST …/complete` | recorder uploads                                                                          |
| `POST /v1/call-records/:id/speakers`                                                      | active-speaker turns for speaker names                                                    |
| `GET /v1/call-records?tab=&q=&media=` · `GET/DELETE /v1/call-records/:id`                 | list, open, delete                                                                        |
| `GET /v1/call-records/:id/files/:fileId/url[?download=1]` · `DELETE …/files/:fileId`      | play/download, delete one file                                                            |
| `GET/PATCH/POST /v1/call-records/:id/transcript`                                          | read, correct, (re)transcribe                                                             |
| `POST /v1/call-records/:id/export`                                                        | signed link: transcript.txt/srt/vtt/json, notes.md, everything.zip                        |
| `GET /v1/call-records/:id/activity`                                                       | access history                                                                            |
| `GET/POST /v1/call-notes` · `PATCH/DELETE /v1/call-notes/:id`                             | notes                                                                                     |
| `GET/PUT /v1/admin/call-recording-rules`                                                  | workspace rules                                                                           |
| `GET /v1/calls/history`                                                                   | each entry has `record` (what was kept)                                                   |

Data: `call_records`, `call_record_uploads`, `call_transcripts`, `call_notes` (migration
`104-call-records`). Contracts: `packages/contracts/src/call-records.ts`.

## Setup notes

- Speech-to-text: Settings → Integrations → AI → Speech-to-text (self-hosted, e.g.
  faster-whisper-server). Nothing is sent to outside services.
- Server recorder for phones: the LiveKit Egress service (docs/recordings.md, docs/calls.md).
- Laws differ by country on recording calls; the consent setting "Ask everyone first" is the safe
  default.
