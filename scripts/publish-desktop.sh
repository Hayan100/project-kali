#!/usr/bin/env bash
# Puts the installers from the latest "desktop" GitHub build on the website (/downloads), writes latest.json for
# the apps' self-update, then deploys the website. Needs gh signed in.
set -euo pipefail
cd "$(dirname "$0")/.."
env_of() { grep -m1 "^$1=" apps/web/.env.production | cut -d= -f2-; }
name=$(env_of VITE_DOWNLOAD_PREFIX); site=$(env_of VITE_SITE_URL)
[ -n "$name" ] && [ -n "$site" ] || { echo "Set VITE_DOWNLOAD_PREFIX and VITE_SITE_URL in apps/web/.env.production"; exit 1; }
# RUN / ARUN pick a build; default: the latest successful one.
run=${RUN:-$(gh run list -w desktop.yml -s success -L 1 --json databaseId -q '.[0].databaseId')}
[ -n "$run" ] || { echo "No successful desktop build yet"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
gh run download "$run" -D "$tmp"
# Never publish the admin edition: its folders start with ADMIN-.
if ls "$tmp" | grep -q '^ADMIN-'; then echo "The latest desktop build is the admin edition. Run a student build first."; exit 1; fi

out=apps/web/public/downloads; rm -rf "$out"; mkdir -p "$out"
pick() { find "$tmp" -name "$1" | head -1; }
cp "$(pick '*-setup.exe')" "$out/$name-Setup.exe"
cp "$(pick '*-setup.exe.sig')" "$out/$name-Setup.exe.sig"
cp "$(pick '*.dmg')" "$out/$name.dmg"
cp "$(pick '*.app.tar.gz')" "$out/$name.app.tar.gz"
cp "$(pick '*.app.tar.gz.sig')" "$out/$name.app.tar.gz.sig"
# No Linux build any more (dropped 2026-12-11): the .deb and .rpm are no longer published.

# The Android APK from the latest Android build: the app checks android-release.json for updates.
arun=${ARUN:-$(gh run list -w android.yml -s success -L 1 --json databaseId -q '.[0].databaseId')}
[ -n "$arun" ] || { echo "No successful Android build yet"; exit 1; }
gh run download "$arun" -D "$tmp/android"
apk=$(find "$tmp/android" -name '*.apk' | head -1)
version=$(node -p 'require("./apps/desktop/package.json").version')
cp "$apk" "$out/$name.apk"
cp "$apk" "$out/$name-$version.apk"
printf '{\n  "version": "%s",\n  "file": "%s",\n  "sha256": "%s"\n}\n' "$version" "$name-$version.apk" "$(sha256sum "$apk" | cut -d' ' -f1)" > "$out/android-release.json"

# Cloudflare Pages serves files up to 25 MiB.
for f in "$out"/*; do [ "$(stat -c %s "$f")" -lt 26214400 ] || { echo "Too big for Pages: $f"; exit 1; }; done

node -e '
const fs = require("fs"), [dir, name, siteUrl] = process.argv.slice(1), site = `${siteUrl}/downloads/`;
const sig = f => fs.readFileSync(`${dir}/${f}.sig`, "utf8");
const win = { signature: sig(`${name}-Setup.exe`), url: site + `${name}-Setup.exe` };
const mac = { signature: sig(`${name}.app.tar.gz`), url: site + `${name}.app.tar.gz` };
const version = require("./apps/desktop/package.json").version;
fs.writeFileSync(`${dir}/latest.json`, JSON.stringify({ version, pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": win, "darwin-x86_64": mac, "darwin-aarch64": mac } }, null, 2));
' "$out" "$name" "$site"
ls -la "$out"
scripts/deploy-web.sh
