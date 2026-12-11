# Building the phone app with EAS

The SampConnect phone app (`apps/mobile`) is built in the cloud with [EAS Build](https://docs.expo.dev/build/introduction/).
Every command below runs from `apps/mobile`.

## What is already set up

- `apps/mobile/eas.json` has four build profiles:
  - `development`: a development build (with `expo-dev-client`) for working on the app; Android gives an APK.
  - `development-simulator`: the same for the iOS Simulator.
  - `preview`: a normal app for testers, installed directly. Android gives an APK, iOS an ad hoc build for registered iPhones.
  - `production`: store builds (Android `.aab`, iOS `.ipa`), build numbers counted up by EAS (`appVersionSource: remote`).
- Each profile uses Node 26.13.1 and pnpm 12.21.0, and reads EAS environment variables from the matching
  EAS environment (`development`, `preview`, `production`).
- `eas-build-post-install` in `apps/mobile/package.json` builds the shared packages the app imports
  (`@sampledge/contracts`, `@sampledge/design-tokens`, `@sampledge/i18n`), because their `dist/` folders are not committed.
- `app.config.js` adds `google-services.json` for Android push when it is present (an EAS file variable
  `GOOGLE_SERVICES_JSON`, or a local `apps/mobile/google-services.json`). Without it the app builds, but
  Android phones get no push notifications.
- Notification sounds are bundled as `tone_<name>.wav`. Android only allows a-z, 0-9 and `_` in resource
  names; `toneSoundFile()` in `@sampledge/contracts` is the single place that maps a tone id to its file.
- The local native module `modules/camera-effects` and `expo-dev-client` are linked automatically.

## With only Docker on the server

`deploy/mobile-builder/docker-compose.yml` runs Node 26, pnpm and eas-cli in a container (host network,
no ports, separate from the main stack). It copies the checkout (mounted read only) to `/work`, installs
packages and opens a shell in `/work/apps/mobile`. Login, eas-cli and the pnpm store are kept in the
`eas-home` volume.

```bash
docker compose -f deploy/mobile-builder/docker-compose.yml run --rm eas
# inside:
eas login --device        # once: open the link on any phone or laptop and approve
eas init                  # once: commit the projectId/owner it adds to apps/mobile/app.json
eas build -p android --profile preview
```

One command without a shell: `docker compose -f deploy/mobile-builder/docker-compose.yml run --rm eas eas build -p android --profile preview`.
`EXPO_TOKEN=... docker compose ...` uses an Expo access token instead of `eas login`.

## First time

```bash
npm install -g eas-cli
eas login
cd apps/mobile
eas init          # creates the EAS project and writes extra.eas.projectId and owner into app.json; commit that
```

## Server address

Set the address of your SampConnect server once per environment. The sign-in and forgot-password
screens start with it filled in (people can still change it):

```bash
eas env:create --name EXPO_PUBLIC_SERVER_URL --value https://connect.example.com \
  --environment development --environment preview --environment production --visibility plaintext
```

Use the same address people open in the browser (the API is served under `/api` on that origin).
A change needs a new build.

## Builds

```bash
eas build -p android --profile preview        # APK to install on Android phones
eas build -p ios --profile preview            # iPhones registered with `eas device:create`
eas build -p android --profile production     # .aab for Google Play
eas build -p ios --profile production         # .ipa for the App Store / TestFlight
eas build -p all --profile production         # both
```

## Push notifications

- iOS: EAS creates the Apple push key when you build with your Apple Developer account.
- Android: create a Firebase project with an Android app for package `com.sampledge.connect`, download
  `google-services.json`, then `eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment ...`.
  Upload the Firebase service account key for FCM V1 with `eas credentials -p android`
  (Google Service Account → Push Notifications (FCM V1)).

## Store submission

```bash
eas submit -p android --profile production    # needs a Google Play service account key; the first upload must be made by hand in Play Console
eas submit -p ios --profile production        # needs an Apple Developer account; uploads to App Store Connect / TestFlight
```

`submit.production` sends Android builds to the internal testing track as a draft.
