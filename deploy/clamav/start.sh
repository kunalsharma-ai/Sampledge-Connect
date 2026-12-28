#!/bin/sh
# The virus scanner of SampConnect. clamd is the main process, so Docker starts the container
# again when it stops; freshclam loads new signatures beside it.
set -eu
db=/var/lib/clamav
# Our own rules travel with the image, not with the signature volume.
cp /opt/samp-connect/rules/sampconnect.* "$db"/
chown -R clamav:clamav "$db"
if ! ls "$db"/main.c?d >/dev/null 2>&1; then
  sed 's|^NotifyClamd|#NotifyClamd|' /etc/clamav/freshclam.conf >/tmp/freshclam-first.conf
  freshclam --foreground --stdout --config-file=/tmp/freshclam-first.conf
fi
freshclam --checks="${FRESHCLAM_CHECKS:-12}" --daemon --foreground --stdout --user=clamav &
# Applies CLAMD_CONF_* from environment/clamav.env, then becomes clamd.
exec sh /init --foreground
