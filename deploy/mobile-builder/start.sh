#!/bin/sh
# Entry point of the mobile builder container: copy the checkout, install, then run the command.
set -eu
if [ -z "${EXPO_TOKEN:-}" ]; then unset EXPO_TOKEN; fi

echo '-> Copying the repository to /work'
cd /
rm -rf /work
cp -a /src /work
git config --global --add safe.directory '*'

if ! command -v eas >/dev/null 2>&1 || ! command -v pnpm >/dev/null 2>&1; then
  echo '-> Installing pnpm and eas-cli (first run only)'
  npm install -g pnpm@12.21.0 eas-cli
fi

echo '-> Installing packages'
cd /work
pnpm install --frozen-lockfile
cd /work/apps/mobile

if ! grep -q '"projectId"' app.json; then
  echo
  echo 'This app is not linked to an EAS project yet. Run: eas init'
  echo 'Then commit the "extra.eas.projectId" and "owner" lines it adds to apps/mobile/app.json,'
  echo 'otherwise the next run starts unlinked again (this copy is thrown away on exit).'
fi
echo
echo 'Ready. Examples:'
echo '  eas login --device                        (once; approve in any browser)'
echo '  eas build -p android --profile preview    (APK)'
echo '  eas build -p all --profile production     (Play Store AAB + App Store IPA)'
echo
exec "$@"
