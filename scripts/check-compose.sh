#!/usr/bin/env sh
# Checks docker-compose.prod.yml is docker-compose.yml without `build:` (same services,
# images, networks, env files, volumes, profiles), and that no service publishes a port.
# Needs Docker Compose and python3; environment/*.env need not exist.
#   sh scripts/check-compose.sh
set -eu
cd "$(dirname "$0")/.."
render() {
  docker compose -f "$1" --profile '*' config --no-env-resolution --no-interpolate --format json
}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
render docker-compose.yml > "$tmp/dev.json"
render docker-compose.prod.yml > "$tmp/prod.json"
python3 - "$tmp/dev.json" "$tmp/prod.json" <<'PY'
import json, sys
dev, prod = (json.load(open(p)) for p in sys.argv[1:3])
problems = []
for name, svc in dev['services'].items():
    if 'build' not in svc:
        problems.append(f'docker-compose.yml: {name} has no build definition')
    if svc.get('image', '') != f'registry.sampledge.com/samp-intel-ai/{name}:1.0.0':
        problems.append(f'docker-compose.yml: {name} image is {svc.get("image")}')
for name, svc in prod['services'].items():
    if 'build' in svc:
        problems.append(f'docker-compose.prod.yml: {name} has a build definition')
for f, cfg in (('docker-compose.yml', dev), ('docker-compose.prod.yml', prod)):
    for name, svc in cfg['services'].items():
        if svc.get('ports'):
            problems.append(f'{f}: {name} publishes ports {svc["ports"]}')
    pw = cfg.get('networks', {}).get('publicweb', {})
    if not pw.get('external'):
        problems.append(f'{f}: publicweb must be external')
for svc in dev['services'].values():
    svc.pop('build', None)
dev.pop('name', None); prod.pop('name', None)
if dev != prod:
    problems.append('docker-compose.prod.yml differs from docker-compose.yml beyond build:')
    for k in sorted(set(dev['services']) | set(prod['services'])):
        if dev['services'].get(k) != prod['services'].get(k):
            problems.append(f'  service {k}')
if problems:
    print('\n'.join(problems)); sys.exit(1)
print(f'ok: {len(dev["services"])} services, no published ports, prod = dev without build')
PY
