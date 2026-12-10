#!/usr/bin/env sh
# Checks the host ports SampConnect would publish are free before `docker compose up`.
# docker-compose.yml and docker-compose.prod.yml publish only the call media ports, on
# livekit and jitsi-jvb (docs/deploy.md, "Call media"). The opt-in local file adds one more:
#   deploy/local/docker-compose.local.yml  http://localhost:8080 for trying it without a proxy
# It reads COMPOSE_FILE and the port numbers from the environment, then .env. It also warns
# when node_ip in environment/livekit.env isn't this server's public IP (needs curl/getent).
# Linux (ss) or macOS (lsof).
#   sh scripts/check-ports.sh
set -eu
cd "$(dirname "$0")/.."

val() { # val NAME DEFAULT -> value from the environment, then .env, then the default
  eval "v=\${$1:-}"
  if [ -z "$v" ] && [ -f .env ]; then
    v=$(sed -n "s/^[[:space:]]*$1=[\"']\{0,1\}\([^\"'#[:space:]]*\).*/\1/p" .env | tail -n 1)
  fi
  echo "${v:-$2}"
}

LK_TCP=$(val LIVEKIT_TCP_PORT 7881)
LK_UDP=$(val LIVEKIT_UDP_PORT 7882)
LK_TURN=$(val LIVEKIT_TURN_PORT 3478)
RELAY_START=$(val LIVEKIT_TURN_RELAY_START 30000)
RELAY_END=$(val LIVEKIT_TURN_RELAY_END 30100)
JITSI_JVB=$(val JITSI_JVB_PORT 10000)
LOCAL_HTTP=$(val LOCAL_HTTP_PORT 8080)
LOCAL_JITSI=$(val LOCAL_JITSI_PORT 8000)
compose_file=$(val COMPOSE_FILE '')

case "$compose_file" in *docker-compose.local.yml*) LOCAL=1 ;; *) LOCAL=0 ;; esac

problems=0
case "$compose_file" in *docker-compose.media.yml*)
  echo "COMPOSE_FILE in .env still names deploy/media/docker-compose.media.yml. That file is gone:"
  echo "the call media ports are in docker-compose.yml and docker-compose.prod.yml now. Remove it"
  echo "from COMPOSE_FILE (or delete the COMPOSE_FILE line if nothing else is on it)."
  problems=1 ;;
esac

if command -v ss >/dev/null 2>&1; then
  TCP_USED=$(ss -Htln | awk '{print $4}' | sed 's/.*://' | sort -un)
  UDP_USED=$(ss -Huan | awk '{print $4}' | sed 's/.*://' | sort -un)
elif command -v lsof >/dev/null 2>&1; then
  TCP_USED=$(lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR>1{print $9}' | sed 's/.*://' | sort -un)
  UDP_USED=$(lsof -nP -iUDP 2>/dev/null | awk 'NR>1{print $9}' | sed 's/->.*//; s/.*://' | sort -un)
else
  echo "Neither ss nor lsof is installed; can't check ports." >&2
  exit 2
fi

# Our own stack holds these ports while it runs, so only check when it is stopped.
if docker compose ps --status running -q 2>/dev/null | grep -q .; then
  echo "SampConnect containers are running; run 'docker compose down' first for an accurate check." >&2
fi

check() { # check tcp|udp FROM TO NAME
  used=$TCP_USED
  [ "$1" = udp ] && used=$UDP_USED
  hits=$(echo "$used" | awk -v a="$2" -v b="$3" '$1>=a && $1<=b' | tr '\n' ' ')
  if [ -n "$hits" ]; then
    echo "IN USE  $1 $2-$3 ($4): $hits"
    problems=1
  else
    echo "free    $1 $2-$3 ($4)"
  fi
}

if [ "$LOCAL" -eq 1 ]; then
  check tcp "$LOCAL_HTTP" "$LOCAL_HTTP" LOCAL_HTTP_PORT
  check tcp "$LOCAL_JITSI" "$LOCAL_JITSI" LOCAL_JITSI_PORT
fi
# Call media, published by docker-compose.yml and docker-compose.prod.yml.
check tcp "$LK_TCP" "$LK_TCP" LIVEKIT_TCP_PORT
check udp "$LK_UDP" "$LK_UDP" LIVEKIT_UDP_PORT
check udp "$LK_TURN" "$LK_TURN" LIVEKIT_TURN_PORT
check udp "$RELAY_START" "$RELAY_END" LIVEKIT_TURN_RELAY_START-END
check udp "$JITSI_JVB" "$JITSI_JVB" JITSI_JVB_PORT

in_relay() { [ "$1" -ge "$RELAY_START" ] && [ "$1" -le "$RELAY_END" ]; }
if in_relay "$LK_UDP" || in_relay "$LK_TURN" || in_relay "$JITSI_JVB"; then
  echo "A UDP port sits inside the TURN relay range; move it or the range."
  problems=1
fi
if [ "$LK_UDP" = "$LK_TURN" ] || [ "$JITSI_JVB" = "$LK_UDP" ] || [ "$JITSI_JVB" = "$LK_TURN" ]; then
  echo "Two UDP settings use the same port; give each its own."
  problems=1
fi
# LiveKit advertises its own numbers; they must match what is published.
if [ -f environment/livekit.env ]; then
  for pair in "udp_port: $LK_UDP" "tcp_port: $LK_TCP" "relay_range_start: $RELAY_START" "relay_range_end: $RELAY_END"; do
    grep -q "$pair\$" environment/livekit.env || {
      echo "environment/livekit.env doesn't have '$pair'; the published port and LiveKit's must match."
      problems=1
    }
  done
fi
# node_ip is where callers send audio and video. If it isn't this server (an old server's
# address, say), calls connect and then hang or drop. Compare it with where the domain points
# and with this server's public address. Warnings only: a CDN proxy or NAT can differ on purpose.
node_ip=$(sed -n 's/^[[:space:]]*node_ip:[[:space:]]*\([^[:space:]"]*\).*/\1/p' environment/livekit.env 2>/dev/null | head -n 1)
if [ -n "$node_ip" ]; then
  site=$(sed -n 's/^[[:space:]]*PUBLIC_WEB_URL=["'"'"']\{0,1\}\([^"'"'"']*\).*/\1/p' environment/api.env 2>/dev/null | head -n 1)
  host=$(printf '%s' "$site" | sed -e 's#^[a-z]*://##' -e 's#[/:].*##')
  if [ -n "$host" ] && command -v getent >/dev/null 2>&1; then
    dns=$(getent ahostsv4 "$host" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ')
    case " $dns " in
      "  ") ;;
      *" $node_ip "*) echo "ok      node_ip $node_ip is where $host points." ;;
      *) echo "warning node_ip in environment/livekit.env is $node_ip, but $host points to ${dns% }."
         echo "        Callers would send audio and video to $node_ip. Unless $host is behind a CDN proxy,"
         echo "        set node_ip to this server's public IP, then: docker compose up -d --force-recreate livekit" ;;
    esac
  fi
  if command -v curl >/dev/null 2>&1; then
    public=$(curl -4 -fsS --max-time 5 https://ifconfig.me 2>/dev/null || true)
    if [ -n "$public" ] && [ "$public" != "$node_ip" ]; then
      echo "warning node_ip in environment/livekit.env is $node_ip, but this server's public IP is $public."
      echo "        Set node_ip: $public (unless the server sits behind NAT with a different public IP),"
      echo "        then: docker compose up -d --force-recreate livekit"
    elif [ -n "$public" ]; then
      echo "ok      node_ip $node_ip is this server's public IP."
    fi
  fi
fi

if [ -f .env ]; then
  for old in WEB_PORT API_PORT LIVEKIT_HTTP_PORT JITSI_HTTP_PORT HTTP_BIND_IP CORS_ORIGINS LIVEKIT_RTC_PORT_START LIVEKIT_RTC_PORT_END PUBLIC_NETWORK PUBLIC_NETWORK_EXTERNAL; do
    if grep -q "^[[:space:]]*$old=" .env; then
      echo "note    $old in .env is no longer used; remove it."
    fi
  done
  for moved in JWT_PRIVATE_KEY LIVEKIT_API_SECRET SETTINGS_ENCRYPTION_KEY FILES_URL_SECRET PUBLIC_WEB_URL LIVEKIT_NODE_IP JITSI_APP_SECRET; do
    if grep -q "^[[:space:]]*$moved=" .env; then
      echo "note    $moved in .env is no longer read; service settings live in environment/<service>.env (docs/deploy.md)."
    fi
  done
fi

if [ "$problems" -ne 0 ]; then
  echo
  echo "Set a free port in .env and the matching one in environment/livekit.env, open it in the"
  echo "firewall, then run 'docker compose up' again. See docs/deploy.md, \"Port already in use\"."
  exit 1
fi
echo "All ports are free."
