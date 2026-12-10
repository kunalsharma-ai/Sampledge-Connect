#!/usr/bin/env sh
# Creates environment/<service>.env from environment/<service>.env.example, with fresh secrets.
# Shared values (the LiveKit secret, the Jitsi passwords, the public address and IP) are written
# identically into every file that needs them. Existing .env files are left alone.
#   sh scripts/init-env.sh [PUBLIC_WEB_URL] [PUBLIC_IP] [JITSI_PUBLIC_URL]
#   sh scripts/init-env.sh https://connect.example.com 203.0.113.10 https://meet.example.com
# Defaults: http://localhost:8080, 127.0.0.1, http://localhost:8000. Needs openssl.
set -eu
cd "$(dirname "$0")/.."

PUBLIC_WEB_URL=${1:-http://localhost:8080}
PUBLIC_IP=${2:-127.0.0.1}
JITSI_PUBLIC_URL=${3:-http://localhost:8000}

command -v openssl >/dev/null 2>&1 || { echo "openssl is needed" >&2; exit 2; }
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

openssl genpkey -algorithm ed25519 -out "$tmp/jwt.key" 2>/dev/null
openssl pkey -in "$tmp/jwt.key" -pubout -out "$tmp/jwt.pub"
pem() { awk 'BEGIN{ORS="\\n"}1' "$1"; } # one line, \n-escaped
rand() { openssl rand -base64 "$1" | tr -d '\n'; }

# Values are base64, hex, PEM or URLs: none contains `|`, `&` or `$`, which sed and Compose
# would otherwise treat specially.
cat > "$tmp/values" <<EOF
__JWT_PRIVATE_KEY__|$(pem "$tmp/jwt.key")
__JWT_PUBLIC_KEY__|$(pem "$tmp/jwt.pub")
__FILES_URL_SECRET__|$(rand 48)
__SETTINGS_ENCRYPTION_KEY__|$(rand 32)
__COMPLIANCE_MASTER_KEY__|$(rand 32)
__LIVEKIT_API_SECRET__|$(rand 48)
__METRICS_TOKEN__|$(openssl rand -hex 24)
__JITSI_APP_SECRET__|$(rand 48)
__JITSI_JICOFO_PASSWORD__|$(openssl rand -hex 16)
__JITSI_JVB_PASSWORD__|$(openssl rand -hex 16)
__PUBLIC_WEB_URL__|$PUBLIC_WEB_URL
__PUBLIC_IP__|$PUBLIC_IP
__JITSI_PUBLIC_URL__|$JITSI_PUBLIC_URL
EOF

script=$(awk -F'|' '{ gsub(/\\/, "\\\\", $2); printf "s|%s|%s|g;", $1, $2 }' "$tmp/values")

# The gateway was called samp-intel-ai before; keep its settings file under the new name.
if [ -f environment/samp-intel-ai.env ] && [ ! -f environment/samp-connect.env ]; then
  mv environment/samp-intel-ai.env environment/samp-connect.env
  echo "renamed environment/samp-intel-ai.env -> environment/samp-connect.env"
fi

for example in environment/*.env.example; do
  target=${example%.example}
  if [ -f "$target" ]; then
    echo "kept    $target (already exists)"
    continue
  fi
  sed "$script" "$example" > "$target"
  chmod 600 "$target"
  echo "created $target"
done

echo
echo "Back up environment/*.env somewhere safe: they hold the keys to your data."
echo "Calls: open TCP 7881 and UDP 7882, 3478, 30000-30100 and 10000 in the server firewall."
echo "docker-compose.yml publishes them on livekit and jitsi-jvb (docs/deploy.md, \"Call media\")."
# publicweb: the network your edge proxy and the gateway share. Create it with room to spare
# (a /24) or check the existing one isn't full; without Docker here, say what to run later.
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  sh scripts/publicweb.sh || echo "Fix publicweb before docker compose up (see above)."
  echo "Next: docker compose up -d."
else
  echo "Next: sh scripts/publicweb.sh (creates or checks the publicweb network), then docker compose up -d."
fi
