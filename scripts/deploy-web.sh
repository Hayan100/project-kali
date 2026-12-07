#!/usr/bin/env bash
# Production build of the web app, uploaded to Cloudflare Pages. Banks are not part of the site any more: the admin
# portal's Publish button puts encrypted releases in R2, served by the API at /content.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm build
rm -rf apps/web/dist/releases # the local development copy, encrypted with the development key
cd apps/web && ../api/node_modules/.bin/wrangler pages deploy dist --project-name usmle-prep --branch main --commit-dirty=true
