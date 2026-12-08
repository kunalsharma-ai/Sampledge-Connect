#!/usr/bin/env sh
# Creates and checks `publicweb`, the external Docker network your edge proxy and the
# samp-intel-ai gateway share (see docs/deploy.md, "The publicweb network").
#
#   sh scripts/publicweb.sh                     # create it as a /24 if missing, else check it has room
#   sh scripts/publicweb.sh --recreate [SUBNET] # rebuild it as a /24 and move every container back
#
# Why: `docker compose up` stops with "no available IPv4 addresses on this network's address
# pools: publicweb" when publicweb's subnet is full (created too small, by hand or by another
# tool, or full of other containers). A /24 holds 253 containers.
#
# The subnet is PUBLICWEB_SUBNET (or the SUBNET argument) if set, otherwise the first of
# 10.201.0.0/24, 10.202.0.0/24, 10.203.0.0/24, 10.204.0.0/24 that Docker and the host's routes
# aren't using already. Exit codes: 0 ok, 1 network full or too small, 2 usage or Docker error.
set -eu

NET=publicweb
WARN_FREE=8 # warn when fewer free addresses than this are left

die() { echo "publicweb: $*" >&2; exit 2; }
command -v docker >/dev/null 2>&1 || die "docker is not installed"
docker info >/dev/null 2>&1 || die "can't reach the Docker daemon (is it running? sudo?)"

exists() { docker network inspect "$NET" >/dev/null 2>&1; }

# Creates $NET with the given subnet, or with the first free candidate.
create() {
  wanted=${1:-${PUBLICWEB_SUBNET:-}}
  if [ -n "$wanted" ]; then
    candidates=$wanted
  else
    candidates="10.201.0.0/24 10.202.0.0/24 10.203.0.0/24 10.204.0.0/24"
  fi
  for subnet in $candidates; do
    prefix=$(echo "${subnet%/*}" | cut -d. -f1-3)
    # Skip a range the host already routes somewhere else (a VPN, the provider's private LAN).
    if [ -z "$wanted" ] && command -v ip >/dev/null 2>&1 &&
      ip -4 route show 2>/dev/null | grep -q "^$prefix\."; then
      continue
    fi
    if docker network create --driver bridge --subnet "$subnet" $labels "$NET" >/dev/null 2>"${TMPDIR:-/tmp}/publicweb.err"; then
      echo "created $NET ($subnet, room for 253 containers)"
      return 0
    fi
    # Overlaps another Docker network: try the next one. Anything else is a real error.
    grep -qi overlap "${TMPDIR:-/tmp}/publicweb.err" || { cat "${TMPDIR:-/tmp}/publicweb.err" >&2; exit 2; }
  done
  die "none of $candidates is free; set PUBLICWEB_SUBNET=a.b.c.0/24 to one that is"
}

# Prints "used capacity subnet" for the IPv4 subnet of $NET (capacity 0 if it has none).
usage_of() {
  subnet=$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}} {{end}}' "$NET" |
    tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/' | head -n1 || true)
  used=$(docker network inspect -f '{{len .Containers}}' "$NET")
  if [ -z "$subnet" ]; then echo "$used 0 none"; return; fi
  bits=${subnet#*/}
  # Every address minus network, broadcast and Docker's gateway.
  capacity=$(( (1 << (32 - bits)) - 3 ))
  [ "$capacity" -lt 0 ] && capacity=0
  echo "$used $capacity $subnet"
}

labels=""
case "${1:-}" in
  "" | --check)
    if ! exists; then
      create ""
      exit 0
    fi
    set -- $(usage_of)
    used=$1 capacity=$2 subnet=$3
    free=$((capacity - used))
    if [ "$subnet" = none ]; then
      echo "publicweb: the network has no IPv4 subnet, so no container can get an address." >&2
    elif [ "$free" -le 0 ]; then
      echo "publicweb: FULL. $subnet has room for $capacity containers and $used are on it." >&2
    elif [ "$free" -lt "$WARN_FREE" ]; then
      echo "publicweb: only $free free addresses left in $subnet ($used of $capacity used)." >&2
      echo "  Rebuild it larger before it fills: sh scripts/publicweb.sh --recreate" >&2
      exit 0
    else
      echo "ok: $NET is $subnet, $used of $capacity addresses used"
      exit 0
    fi
    echo "  Containers on it:" >&2
    docker network inspect -f '{{range .Containers}}    {{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}' "$NET" | sed '/^$/d' >&2
    echo "  Fix: sh scripts/publicweb.sh --recreate   (docs/deploy.md, \"The publicweb network\")" >&2
    exit 1
    ;;
  --recreate)
    newsubnet=${2:-}
    ;;
  -h | --help)
    sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    die "unknown option $1 (try --help)"
    ;;
esac

# --recreate: note who is on the network and under which names, rebuild it, reconnect them.
if ! exists; then
  create "$newsubnet"
  exit 0
fi

project=$(docker network inspect -f '{{index .Labels "com.docker.compose.project"}}' "$NET" 2>/dev/null || true)
if [ -n "$project" ] && [ "${PUBLICWEB_FORCE:-}" != 1 ]; then
  echo "publicweb: the Compose project \"$project\" (probably your edge proxy) owns this network." >&2
  echo "  Give it a /24 in that project's compose file instead, then run there:" >&2
  echo "    networks:" >&2
  echo "      publicweb:" >&2
  echo "        name: publicweb" >&2
  echo "        ipam: { config: [{ subnet: 10.201.0.0/24 }] }" >&2
  echo "  then: docker compose down && docker compose up -d   (in that project)" >&2
  echo "  To rebuild it from here anyway: PUBLICWEB_FORCE=1 sh scripts/publicweb.sh --recreate" >&2
  exit 1
fi
# Keep its labels so whatever created it still recognises it.
labels=$(docker network inspect -f '{{range $k, $v := .Labels}}--label {{$k}}={{$v}} {{end}}' "$NET")

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# One line per container: name, then its aliases on publicweb (the names others reach it by).
for name in $(docker network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$NET"); do
  aliases=$(docker inspect -f "{{with index .NetworkSettings.Networks \"$NET\"}}{{range .Aliases}}{{.}} {{end}}{{end}}" "$name" 2>/dev/null || true)
  echo "$name ${aliases% }" >> "$tmp/members"
done
touch "$tmp/members"

echo "Rebuilding $NET. Containers on it lose it for a few seconds:"
sed 's/^/  /' "$tmp/members"
while read -r name _; do
  docker network disconnect -f "$NET" "$name" >/dev/null 2>&1 || true
done < "$tmp/members"
docker network rm "$NET" >/dev/null || die "couldn't remove $NET; see: docker network inspect $NET"
create "$newsubnet"

while read -r name aliases; do
  # A stale entry left by a removed container: nothing to reconnect.
  docker inspect "$name" >/dev/null 2>&1 || { echo "skipped $name (no such container)"; continue; }
  flags=""
  for a in $aliases; do
    # Docker adds the short container ID itself; skip it.
    case "$(docker inspect -f '{{.Id}}' "$name")" in "$a"*) continue ;; esac
    flags="$flags --alias $a"
  done
  # shellcheck disable=SC2086
  docker network connect $flags "$NET" "$name" && echo "reconnected $name${aliases:+ (as $aliases)}"
done < "$tmp/members"

set -- $(usage_of)
echo "ok: $NET is $3, $1 of $2 addresses used"
