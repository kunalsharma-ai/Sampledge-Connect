# Camera filters

Face filters, looks, beauty and backgrounds for your own camera, in video calls (LiveKit and Jitsi)
and in VibeLive, on the web and in the phone app. Everything is drawn on the person's own device:
no picture or face data is sent to a server, nothing is paid for and no outside service is used.

## What there is

| Kind             | Count | What it is                                                                       |
| ---------------- | ----- | -------------------------------------------------------------------------------- |
| Glasses          | 13    | **Follows the face.** Worn on the nose and ears.                                 |
| Hats and ears    | 24    | **Follows the face.** Hats, crowns, animal ears.                                 |
| Masks, make-up   | 18    | **Follows the face.** Painted on the skin.                                       |
| Animated         | 10    | **Follows the face.** Hearts, butterflies, planets around the head.              |
| Face shapes      | 6     | **Follows the face.** Big eyes, tiny face, alien.                                |
| Beauty (shaping) | 3     | **Follows the face.** Slim face, bigger eyes, slim nose.                         |
| Colours          | 19    | An ordinary video filter: the colours of the whole picture. Works without a face |
| Beauty (light)   | 7     | An ordinary video filter: skin smoothing, low light, sharpness, light and colour |
| Background       |       | Finds the person, not the face: blur, 24 photos, own and company pictures        |

One of each face kind can be worn at a time, so glasses, a hat, face paint and an effect combine, with
a colour, beauty and a background on top.

## Where it is

Console → the feature **Face filters, backgrounds and effects** (`calls.backgrounds`, on by default) hides
the Filters button in calls and Vibe Live for a company, an app or a person.

- **Video call, web**: the mask button beside the camera button. The panel sits beside the video
  (below it on a narrow screen), and the video makes room, so nothing is covered. While the camera
  is off, _Try them on: only you see it_ opens a private preview.
- **Before a call, web**: the preview on the ringing screen, and the guest join page. Filters picked
  there are still on when the call starts within 20 seconds.
- **Video call, phone**: **Filters** in the call controls: one low sheet, my own picture first above it.
- **VibeLive**: `LiveEffectsButton` (`components/live/live-effects.tsx`, on the phone
  `components/live/LiveEffects.tsx`), before going live and on the stage. The background there is for
  that broadcast only and the company's call background rule doesn't apply.

**Remove all** takes everything off at once and can be undone. The star keeps a favourite on the
account (`PUT /v1/me/camera-filters/favourites`, at most 40, works offline, live on every device).
What is worn is never saved: it comes off when the call or broadcast ends, so no call starts with a
mask on.

## How it works

`packages/contracts/src/camera-filters.ts` holds the list, the face shapes and the frame of the
phone's pictures.

- **Web** (`apps/web/lib/camera-effects.ts`, `lib/filters/`): MediaPipe finds 478 points on the face,
  three.js draws the filters as 3D models on top. The models are made in code (`glasses.ts`, `head.ts`,
  `paint.ts`, `scenes.ts`), so there are no model files. The face's own shape hides what is behind it.
  The code is only loaded when the first filter is put on.
- **Phone** (`modules/camera-effects`): pictures of the same models, laid on the face by the camera's
  existing shader. They turn, tilt and grow with the face, but are flat: seen from the side, a hat
  looks less round than on the web.
- **Jitsi**: the camera is inside Jitsi's own page. `deploy/jitsi/sampconnect-camera.js` runs the web's
  effects there with Jitsi's own effect interface. The **jitsi-web image must be built again** for it
  (`docs/jitsi.md`); with an older image, or somebody else's Jitsi server, calls work as before and
  the panel says that filters aren't there.

## Slow devices and the battery

- Web: when a frame takes too long (30 ms on average for 1.5 s), the filters go from every frame to
  every second and then every third frame for finding the face, and the picture from full size to 720
  and 480 lines. When there is room again they go back up (`lib/filters/quality.ts`). The panel says
  so.
- **Save battery** never goes above the middle step. In Chromium it also happens by itself at 20% battery.
- Phone: a new frame goes to the face finder as soon as it is done with the last one, so a slow phone
  looks for the face less often while the video keeps its speed. **Save battery** halves that again, and
  phones with little memory load animated pictures at half size.
- No filter, look or background: the camera isn't touched at all.
- A browser that can't run the effects (no WebGL 2 or no way to change camera frames) says so in the
  panel, and the camera is sent as it is. When only the face finder can't start, colours and
  backgrounds still work.
- Phone apps built before this version send the camera without filters and ask for an update.

## Adding a filter

1. Add it to `FACE_FILTERS` in contracts.
2. Draw it: `glasses.ts`, `head.ts`, `paint.ts` or `scenes.ts`, in centimetres on the canonical face. A
   face shape only needs its circles in `FACE_MORPHS`.
3. `cd apps/web && CHROMIUM=/opt/pw-browsers/chromium node scripts/render-filter-art.mjs <id>` makes the
   buttons, the phone's pictures and `apps/mobile/src/filters/filterImages.ts`.
4. After a change to the effects themselves, build the jitsi-web image again.

## Tests

- `packages/contracts/src/camera-filters.test.ts`, `apps/web/lib/camera-look.test.ts` (the phone's
  `FaceWarpsTest.kt` checks the same numbers), `apps/web/lib/filters/quality.test.ts`,
  `apps/api/test/call-backgrounds.test.ts`, `apps/mobile/src/calls/cameraEffects.test.ts`,
  `apps/mobile/src/sync/actions.test.ts`.
- `apps/web/e2e/camera-filters.spec.ts`: two people in a real call. Needs LiveKit; with
  `FAKE_CAMERA=face.mjpeg` it also checks that the face is found.

## Credits

The canonical face (`apps/web/lib/filters/canonical-face.json`) and the face and person finders are
from Google's MediaPipe, Apache License 2.0. three.js is MIT.
