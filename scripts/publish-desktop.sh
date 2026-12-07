#!/usr/bin/env bash
# Puts the installers from the latest "desktop" GitHub build on the website (/downloads), writes latest.json for
# the apps' self-update, then deploys the website. Needs gh signed in.
set -euo pipefail
cd "$(dirname "$0")/.."
run=$(gh run list -w desktop.yml -s success -L 1 --json databaseId -q '.[0].databaseId')
[ -n "$run" ] || { echo "No successful desktop build yet"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
gh run download "$run" -D "$tmp"

out=apps/web/public/downloads; rm -rf "$out"; mkdir -p "$out"
pick() { find "$tmp" -name "$1" | head -1; }
cp "$(pick '*-setup.exe')" "$out/AortaMed-Setup.exe"
cp "$(pick '*-setup.exe.sig')" "$out/AortaMed-Setup.exe.sig"
cp "$(pick '*.dmg')" "$out/AortaMed.dmg"
cp "$(pick '*.app.tar.gz')" "$out/AortaMed.app.tar.gz"
cp "$(pick '*.app.tar.gz.sig')" "$out/AortaMed.app.tar.gz.sig"
cp "$(pick '*.deb')" "$out/AortaMed.deb"
cp "$(pick '*.rpm')" "$out/AortaMed.rpm"

# Cloudflare Pages serves files up to 25 MiB.
for f in "$out"/*; do [ "$(stat -c %s "$f")" -lt 26214400 ] || { echo "Too big for Pages: $f"; exit 1; }; done

node -e '
const fs = require("fs"), dir = process.argv[1], site = "https://usmle-prep-9r8.pages.dev/downloads/";
const sig = f => fs.readFileSync(`${dir}/${f}.sig`, "utf8");
const win = { signature: sig("AortaMed-Setup.exe"), url: site + "AortaMed-Setup.exe" };
const mac = { signature: sig("AortaMed.app.tar.gz"), url: site + "AortaMed.app.tar.gz" };
const version = require("./apps/desktop/package.json").version;
fs.writeFileSync(`${dir}/latest.json`, JSON.stringify({ version, pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": win, "darwin-x86_64": mac, "darwin-aarch64": mac } }, null, 2));
' "$out"
ls -la "$out"
scripts/deploy-web.sh
