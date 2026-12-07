#!/bin/sh
# VSCodium check (hosts.yml, PLAN.md M62): the extension's integration tests
# in VSCodium RELEASE (a tag such as 1.99.32846, or `latest`, read from
# VSCodium's own version feed), downloaded into WORK. Needs the dev build
# (`npm run build:dev`) and a display (xvfb-run on Linux).
#
#   sh test/hosts/run-vscodium.sh RELEASE WORK
set -eu
release="$1"
work="$2"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$work/vscodium"
expected_sha=""
if [ "$release" = latest ]; then
  curl -fsSL -o "$work/latest.json" \
    https://raw.githubusercontent.com/VSCodium/versions/master/stable/linux/x64/latest.json
  release="$(node -e 'const fs=require("node:fs");process.stdout.write(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).name)' "$work/latest.json")"
  expected_sha="$(node -e 'const fs=require("node:fs");process.stdout.write(JSON.parse(fs.readFileSync(process.argv[1],"utf8")).sha256hash ?? "")' "$work/latest.json")"
fi
archive="VSCodium-linux-x64-$release.tar.gz"
curl -fsSL -o "$work/vscodium.tar.gz" \
  "https://github.com/VSCodium/vscodium/releases/download/$release/$archive"
if [ -z "$expected_sha" ]; then
  curl -fsSL -o "$work/vscodium.tar.gz.sha256" \
    "https://github.com/VSCodium/vscodium/releases/download/$release/$archive.sha256"
  expected_sha="$(awk '{print $1; exit}' "$work/vscodium.tar.gz.sha256")"
fi
printf '%s  %s\n' "$expected_sha" "$work/vscodium.tar.gz" | sha256sum -c -
tar -xzf "$work/vscodium.tar.gz" -C "$work/vscodium"
echo "VSCodium $release"
cd "$here/../.."
HOST_BIN="$work/vscodium/codium" HOST_LABEL=vscodium npx vscode-test --config test/hosts/installed.vscode-test.mjs
