# Question bank app

A free, fast question bank app for Step 1, Step 2 CK and Step 3, with multiple banks and progress kept separately per bank.

## Private config (not in git)

The app's name, identifiers and live addresses stay out of this repository:

- `apps/web/.env.production`: Supabase, API and site URLs plus the `VITE_APP_NAME`-style brand values (see `.env.example`). A production build refuses to run without them.
- `apps/desktop/src-tauri/tauri.brand.json`: product name, app identifier, link scheme and update URL, merged over `tauri.conf.json`.
- `apps/api/wrangler.jsonc`: copy `wrangler.example.jsonc` and fill it in.

CI reads the first two from the `WEB_ENV` and `TAURI_BRAND` repository secrets (`scripts/apply-brand.mjs`).

## Layout

```
apps/web/          React app (Vite). One folder per feature in src/features/
apps/api/          Cloudflare Worker (Hono): content keys, progress backups, answer stats
packages/core/     shared question/bank schema (Zod), HTML sanitizer, content encryption
content/           sample banks for development (banks.json + one JSON file per bank)
db/migrations/     Postgres schema (Supabase)
scripts/           import questions into the database, publish an encrypted bank release
```

## Run locally

This machine has no global npm, so commands go through corepack:

```bash
corepack pnpm install
corepack pnpm dev
```

The app opens at http://localhost:5173. With no Supabase settings it runs signed in as "local developer". To use Google sign-in, copy `.env.example` to `apps/web/.env.local` and fill in the Supabase values.

### With the server (encrypted content, backups, shared stats)

1. Put a master key in the root `.env.local` and in `apps/api/.dev.vars` (same value), plus `DEV_NO_AUTH=1` in `.dev.vars`:
   `CONTENT_MASTER_KEY=` + the output of `openssl rand -base64 32`.
2. Publish the sample banks (writes to `apps/web/public/releases/`):

   ```bash
   corepack pnpm publish-bank step1-sample content/step1-sample.json
   ```

3. Start the Worker (`corepack pnpm api`, http://localhost:8787) and set `VITE_API_URL=http://localhost:8787` in `apps/web/.env.local`.

4. Restricted banks: put `ADMIN_TOKEN` (any long random string) in both env files, then grant access:

   ```bash
   corepack pnpm grant step2ck-sample student@example.com --days 90
   ```

   `--revoke` removes access, `--list` shows grants.

5. Uploading a release to R2 (after `wrangler login`; add `--local` to try it against the local Worker):

   ```bash
   corepack pnpm upload-release step1-sample
   ```

   Only new files are uploaded; the manifest goes last.

Without `VITE_API_URL` the app reads plain JSON from `content/` and needs no server.

## Checks

```bash
corepack pnpm test
corepack pnpm lint
corepack pnpm build
```

## Adding a sample bank

Add an entry to `content/banks.json` and a matching `content/<bank-id>.json` file with an array of questions. The format is defined in `packages/core/src/question.ts`, and the tests check every file in `content/`.

Content must be original or licensed. Images need a `credit`.
