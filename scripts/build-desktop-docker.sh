#!/usr/bin/env bash
# Builds the SampConnect desktop installers for Linux and Windows inside Docker, so the
# machine running it needs only Docker (no Node, Wine or rpmbuild). See docs/desktop-app.md.
#
#   scripts/build-desktop-docker.sh [linux|win|all] [--arch x64|arm64|all] [--out DIR]
#                                   [--server-url URL] [--extra-origin URL]...
#
#   linux → AppImage, .deb, .rpm      win → NSIS installer (.exe) + portable .exe
#   Default: all targets, the architectures in apps/desktop/electron-builder.yml,
#   output in dist/desktop/. Nothing is published. macOS needs a Mac (dist:mac there).
#   --server-url bakes your SampConnect address into the installers (no first-run page);
#   --extra-origin (repeatable) adds another allowed origin, e.g. your Jitsi host.
#
# Image: electronuserland/builder:wine (Ubuntu with Wine incl. 32-bit, mono, rpmbuild).
# If Docker Hub refuses the pull (rate limit) it falls back to mirror.gcr.io.
# Optional environment:
#   DESKTOP_BUILDER_IMAGE   another builder image
#   DESKTOP_DOCKER_ARGS     extra `docker run` arguments (e.g. "--network host")
#   WIN_CSC_LINK / WIN_CSC_KEY_PASSWORD   Windows code signing (passed through when set)
#   HTTP(S)_PROXY, NO_PROXY, NODE_EXTRA_CA_CERTS   corporate proxy (passed through when set)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET=all
ARCH=""
OUT="$ROOT/dist/desktop"
SERVER_URL=""
EXTRA_ORIGINS=()

usage() { sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'; }
while [ $# -gt 0 ]; do
  case "$1" in
    linux | win | all) TARGET="$1" ;;
    --arch) ARCH="${2:?--arch needs x64, arm64 or all}"; shift ;;
    --out) OUT="${2:?--out needs a folder}"; shift ;;
    --server-url) SERVER_URL="${2:?--server-url needs an address}"; shift ;;
    --server-url=*) SERVER_URL="${1#*=}" ;;
    --extra-origin) EXTRA_ORIGINS+=("${2:?--extra-origin needs an address}"); shift ;;
    --extra-origin=*) EXTRA_ORIGINS+=("${1#*=}") ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done
# With --arch the targets are named too, else electron-builder keeps the config's arch lists.
case "$ARCH" in
  "" | all) LINUX_ARGS="--linux" WIN_ARGS="--win" ;;
  x64) LINUX_ARGS="--linux AppImage deb rpm --x64" WIN_ARGS="--win nsis portable --x64" ;;
  arm64) LINUX_ARGS="--linux AppImage deb --arm64" WIN_ARGS="--win nsis --arm64" ;;
  *) echo "--arch must be x64, arm64 or all" >&2; exit 2 ;;
esac

# Baked-in defaults (apps/desktop/build/default-config.json inside the container only).
# Plain http(s) addresses only, so the JSON below needs no escaping.
URL_RE='^https?://[A-Za-z0-9.-]+(:[0-9]+)?/?$'
DEFAULT_CONFIG=""
if [ -n "$SERVER_URL" ] || [ ${#EXTRA_ORIGINS[@]} -gt 0 ]; then
  [ -n "$SERVER_URL" ] || { echo "--extra-origin needs --server-url too" >&2; exit 2; }
  for u in "$SERVER_URL" "${EXTRA_ORIGINS[@]}"; do
    [[ "$u" =~ $URL_RE ]] || { echo "Not a plain address: $u (use e.g. https://connect.example.com)" >&2; exit 2; }
  done
  origins=""
  for u in "${EXTRA_ORIGINS[@]}"; do origins+="${origins:+, }\"${u%/}\""; done
  DEFAULT_CONFIG="{ \"serverUrl\": \"${SERVER_URL%/}\", \"extraOrigins\": [${origins}] }"
fi

command -v docker >/dev/null || { echo "Docker is not installed." >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker is not running (or you lack permission)." >&2; exit 1; }

IMAGE="${DESKTOP_BUILDER_IMAGE:-electronuserland/builder:wine}"
if ! docker image inspect "$IMAGE" >/dev/null 2>&1 && ! docker pull "$IMAGE"; then
  if [ -z "${DESKTOP_BUILDER_IMAGE:-}" ]; then
    echo "Docker Hub pull failed; trying mirror.gcr.io" >&2
    IMAGE="mirror.gcr.io/electronuserland/builder:wine"
    docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE"
  else
    exit 1
  fi
fi

mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
NODE_VERSION="$(tr -d ' \n\r' <"$ROOT/.nvmrc")"

# Only variables that are set are passed in.
ENV_ARGS=()
for v in HTTP_PROXY HTTPS_PROXY NO_PROXY http_proxy https_proxy no_proxy \
  WIN_CSC_LINK WIN_CSC_KEY_PASSWORD CSC_LINK CSC_KEY_PASSWORD; do
  [ -n "${!v:-}" ] && ENV_ARGS+=(-e "$v")
done
if [ -n "${NODE_EXTRA_CA_CERTS:-}" ] && [ -f "$NODE_EXTRA_CA_CERTS" ]; then
  ENV_ARGS+=(-v "$NODE_EXTRA_CA_CERTS:/extra-ca.crt:ro" -e NODE_EXTRA_CA_CERTS=/extra-ca.crt
    -e SSL_CERT_FILE=/extra-ca.crt)
fi
# shellcheck disable=SC2206 # word splitting of the extra args is intended
EXTRA_ARGS=(${DESKTOP_DOCKER_ARGS:-})

echo "Building desktop installers ($TARGET${ARCH:+, $ARCH}) in $IMAGE → $OUT"
[ -n "$DEFAULT_CONFIG" ] && echo "Baked-in defaults: $DEFAULT_CONFIG"

# The repo is mounted read-only and copied inside the container without node_modules, so
# the host's node_modules and files are never touched. Downloads (Node, pnpm store,
# Electron, electron-builder tools) are cached in the sampconnect-desktop-cache volume.
docker run --rm \
  -v "$ROOT:/src:ro" \
  -v "$OUT:/out" \
  -v sampconnect-desktop-cache:/cache \
  -e NODE_VERSION="$NODE_VERSION" -e TARGET="$TARGET" -e LINUX_ARGS="$LINUX_ARGS" -e WIN_ARGS="$WIN_ARGS" \
  -e DEFAULT_CONFIG="$DEFAULT_CONFIG" \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  -e GH_TOKEN= -e CI=true \
  -e ELECTRON_CACHE=/cache/electron -e ELECTRON_BUILDER_CACHE=/cache/electron-builder \
  -e COREPACK_HOME=/cache/corepack -e WINEPREFIX=/cache/wine \
  "${ENV_ARGS[@]}" "${EXTRA_ARGS[@]}" \
  "$IMAGE" bash -euo pipefail -c '
    # Node from .nvmrc (the image ships an older one).
    NODE_DIR=/cache/node-v$NODE_VERSION
    if [ ! -x "$NODE_DIR/bin/node" ]; then
      echo "Downloading Node $NODE_VERSION"
      curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-x64.tar.xz" \
        | tar -xJ -C /cache && mv "/cache/node-v$NODE_VERSION-linux-x64" "$NODE_DIR"
    fi
    export PATH="$NODE_DIR/bin:$PATH"
    corepack enable --install-directory "$NODE_DIR/bin" >/dev/null

    mkdir -p /work
    tar -C /src --exclude=node_modules --exclude=.git --exclude=.turbo --exclude=./dist \
      --exclude=apps/desktop/release --exclude=apps/desktop/dist -cf - . | tar -C /work -xf -
    cd /work
    pnpm config set store-dir /cache/pnpm-store >/dev/null
    pnpm install --frozen-lockfile --filter "@sampledge/desktop..."

    cd apps/desktop
    if [ -n "$DEFAULT_CONFIG" ]; then
      mkdir -p build && printf "%s\n" "$DEFAULT_CONFIG" > build/default-config.json
    fi
    pnpm run build
    if [ "$TARGET" = linux ] || [ "$TARGET" = all ]; then
      pnpm exec electron-builder $LINUX_ARGS --publish never
    fi
    if [ "$TARGET" = win ] || [ "$TARGET" = all ]; then
      pnpm exec electron-builder $WIN_ARGS --publish never
    fi

    shopt -s nullglob
    files=(release/*.AppImage release/*.deb release/*.rpm release/*.exe release/latest*.yml release/*.blockmap)
    cp -f "${files[@]}" /out/
    chown "$HOST_UID:$HOST_GID" /out "${files[@]/#release//out}"
  '

echo "Done. Installers in $OUT:"
ls -lh "$OUT"
