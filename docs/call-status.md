# Call status, ringback and voice announcements

When you call someone, SampConnect tells you what is really happening: **Calling…**,
**Ringing…**, then either the call connects or a status screen explains why it didn't, with
a short spoken announcement like a phone network gives. Works in one-to-one voice and video
calls on web, desktop (the installed web app) and the phone app.

## Statuses and where they come from

Every status is decided **on the server** from real events, never guessed by the app.

| Status            | When                                                                                                                                                                                  | Screen                        | Spoken                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------- |
| Calling…          | Call placed, no device has confirmed it rings yet                                                                                                                                     | Calling screen                | ringback tone                         |
| Ringing…          | At least one of their devices confirmed it is ringing (`POST /v1/calls/:id/ringing`, or the browser's service worker via `POST /v1/calls/ring-ack` with a signed token from the push) | Calling screen                | ringback tone                         |
| Answered          | They joined                                                                                                                                                                           | Call                          | –                                     |
| User busy         | They are already in another live call and call waiting is off, or they let the waiting call ring out                                                                                  | User busy                     | "…is currently busy…"                 |
| Call declined     | They pressed Decline (and allow callers to see it)                                                                                                                                    | Call declined                 | none, text only                       |
| Call not answered | It rang (or reached a phone) and nobody answered within the ring time (`CALL_RING_TIMEOUT_SECONDS`, default 45)                                                                       | Call not answered             | "…not answering…"                     |
| User offline      | No open SampConnect connection **and** no push device, checked 6 s after the call starts                                                                                              | User offline                  | "…currently offline…"                 |
| User unreachable  | A connection or browser push exists, but no device confirmed ringing within 12 s                                                                                                      | User unreachable              | "…unavailable or unreachable…"        |
| Connection failed | This device could not reach the call server                                                                                                                                           | Connection failed             | "We are unable to connect your call…" |
| Call disconnected | A one-to-one call dropped and rejoining failed                                                                                                                                        | Call disconnected + Reconnect | none                                  |

Phones that only receive a push can't confirm that they ring, so they keep ringing to the end
and become **Call not answered** rather than unreachable. Logic: `earlyRingVerdict` and
`visibleUnanswered` in `packages/contracts/src/call-status.ts`; server side in
`apps/api/src/calls/calls.service.ts` (`scheduleRingChecks`, `sweepOne`, `finish`) and
`call-reach.service.ts`. The ended call carries `unanswered` for the caller only in one-to-one
calls; a call the caller cancelled has none.

While it rings, a caller who may know (see Privacy) sees **On another call · Ringing…** when the
other person is already in a call.

Browser notifications: Decline tells the caller at once (`POST /v1/calls/ring-decline`), and the
notification closes by itself when the call stops ringing (`POST /v1/calls/ring-state`). Both use the
signed token from the push, because the service worker has no sign-in.

## Privacy

Settings → Calls and ringtones → **Calling privacy** (per person, synced):

- **Show that I'm busy**: everyone / my contacts / nobody. Hidden: the caller hears it ring
  out and sees _Call not answered_.
- **Show when I decline**: off = the caller's call keeps ringing until the ring time ends and
  shows _Call not answered_, so nobody can tell a call was ignored on purpose.
- **Call waiting**: off = a second caller gets busy (or not answered, if busy is hidden).
- _Offline_ / _unreachable_ are only shown to callers who may see your online status
  (presence privacy, docs/presence.md); everyone else sees _User unreachable_. No device
  names or details are ever shown.

## Call waiting

While you are in a call, a new call shows a compact card with a soft waiting tone (no full
screen, no vibration): **Decline** or **End & accept**.

## Sounds and announcements

Settings → Calls and ringtones (web) / Me → Ringtones and calls (phone):

- **Calling sounds**: ringback tone (4), busy tone (2), call waiting tone (2), call ended sound
  (3 or none), each with preview. Ringback can be turned off for the current call from the
  calling screen.
- **Voice announcements**: on/off, language (Automatic = app language, or English, Hindi,
  Spanish, French, Portuguese, Italian), female or male voice, normal or slow, volume, and a
  Listen button per message. French has one voice only, so both choices use it.
- Announcements play once, after the busy tone for busy, never over an active call or a
  ringtone, and respect browser autoplay rules (silently skipped if the page was never
  touched; Replay is on the screen).

## Voicemail and quick replies

- **Leave a voice message**: when a one-to-one call ends unanswered (no answer, busy,
  declined, offline or unreachable), the status screen offers _Leave a voice message_ if the
  person takes them. The clip (3 minutes at most) is uploaded like any voice message, then
  `POST /v1/calls/:callId/voicemail` sends it into the chat ("Voice message after a missed
  call") and links it to the call. Only the caller, within 15 minutes of the call, once per call.
- **Voicemail**: Calls → _Voicemail_ lists voice messages left for you, newest first, with a
  player and a _New_ mark until you play it (`POST /v1/calls/:callId/voicemail/listened`, synced
  to all your devices). Deleting the chat message removes it from Voicemail too.
- **Privacy**: Settings → Calls and ringtones → _Who can leave me a voice message_ (phone:
  _Voice messages after missed calls_). Off: callers aren't offered it and the server refuses.
  The ended call carries `voicemailOpen` for the caller only as a yes/no.
- **Quick replies**: the incoming call screen has _Reply with a message_: four ready replies or
  your own words; it declines the call and sends the text into the chat (offline-queued).

## The voice clips

120 clips (6 languages × 2 voices × 2 speeds × 5 messages), 32 kbps mono MP3, about 4 MB per
app, bundled with the app: no runtime or paid voice service, works offline.

Generated with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (model weights
Apache-2.0) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT), both
free for commercial use. Texts live in `ANNOUNCEMENT_TEXT` (contracts). To change a text or
add a language, edit it there, build contracts, then:

```sh
python3 -m venv /tmp/tts/venv && /tmp/tts/venv/bin/pip install kokoro-onnx soundfile
# kokoro-v1.0.onnx + voices-v1.0.bin from the kokoro-onnx GitHub release "model-files-v1.0"
/tmp/tts/venv/bin/python -I scripts/make-announcements.py \
  --model /tmp/tts/kokoro-v1.0.onnx --voices /tmp/tts/voices-v1.0.bin
```

It writes `apps/web/public/sounds/announcements/`, `apps/mobile/assets/sounds/announcements/`
and `apps/mobile/src/lib/announcementSources.ts` (needs ffmpeg). Calling tones come from
`node scripts/make-ringtones.mjs --only=cues --encode`.

## Manual test (two browsers or a browser + phone)

1. Call someone online → _Calling…_ then _Ringing…_ with ringback; they answer → ringback stops.
2. Let it ring out → _Call not answered_ + announcement.
3. They decline → _Call declined_, no voice. With "Show when I decline" off → keeps ringing, then _Call not answered_.
4. They are on another call → call waiting card; with call waiting off → _User busy_ + busy tone + announcement.
5. Call someone who never opened SampConnect and has no phone app → _User offline_ (or _User unreachable_ if you can't see their online status).
6. Their browser tab is open but asleep/blocked → _User unreachable_ after ~12 s.
7. Block the call server (offline mode in dev tools) and call → _Connection failed_.
8. Drop the network during a 1:1 call until rejoining gives up → _Call disconnected_ with Reconnect.
9. Change announcement language/voice/speed → Listen plays the new clip; the next screen uses it.
10. Turn announcements off → screens stay, no voice.
11. Phone app: same scenarios; announcements play through the phone speaker.
12. Group calls: no status screen (statuses are for one-to-one calls).
13. Unanswered call → Leave a voice message → it appears in the chat and in their Calls → Voicemail with _New_; playing it clears _New_ on all their devices.
14. Turn voice messages off → the button is gone for callers.
15. Incoming call → Reply with a message → pick a reply: the call stops ringing and the text arrives in the chat.
