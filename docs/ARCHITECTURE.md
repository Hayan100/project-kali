# Architecture and tech stack

Goals: **almost free** to run, **no lag** with many students, **secure enough** that copying is slow and traceable, **easy to extend** one feature at a time, and **easy for another developer to pick up**.

## The shape of the system

```
┌──────────────────────────── Student's browser (installable PWA) ───────────────────────────┐
│  React app  ──  test engine, timer, highlights, notes, analytics                          │
│     │            all saved in the browser's local database (IndexedDB via Dexie)           │
│     │  only small background requests ▼                                                    │
└─────┼──────────────────────────────────────────────────────────────────────────────────────┘
      │
      ├──► Cloudflare Pages (CDN) ........ the app's files              → free, unlimited traffic
      ├──► Cloudflare R2 (CDN) ........... encrypted question chunks,   → free downloads
      │                                    images, videos
      ├──► Cloudflare Worker "api" ....... keys, check-ins, backups,    → free up to 100k req/day,
      │                                    stats, admin endpoints          then $5/month
      └──► Supabase ...................... sign-in (Google), Postgres   → free up to 50k users/month
```

**Why it doesn't lag:** clicks never wait for the network. The server only gets a few tiny requests per student per hour, and Cloudflare runs them in 300+ cities.

## Tech stack

| Need                                                | Library or service                                            | Why this one                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Language                                            | **TypeScript** everywhere                                     | One language, with types that catch mistakes                                                    |
| Student and admin app                               | **React 19 + Vite** (single-page app)                         | The app runs fully in the browser; it doesn't need Next.js server features. Faster and simpler. |
| Pages and URLs                                      | **React Router**                                              | The most widely known router, so it's easy to hand over                                         |
| Styling                                             | **Tailwind CSS**                                              | No custom CSS files to maintain                                                                 |
| UI parts (dialogs, menus, switches, tabs, tooltips) | **shadcn/ui** (built on Radix)                                | Accessible, ready-made, editable                                                                |
| Icons                                               | **Lucide**                                                    | Clean outline icons that suit the toolbar style                                                 |
| Local database                                      | **Dexie.js** (IndexedDB)                                      | Stores tests, answers and analytics on the device, with live-updating queries                   |
| Test-player state                                   | **Zustand**                                                   | Tiny and simple                                                                                 |
| Data validation (question format, API)              | **Zod**                                                       | One schema shared by the importer, app and server                                               |
| Tables (Previous Tests, reports)                    | **TanStack Table**                                            | Sorting, search, column picker and pagination built in                                          |
| Charts                                              | **Recharts**                                                  | Performance graphs                                                                              |
| Text highlighting                                   | **web-highlighter**                                           | Saves and restores highlights                                                                   |
| Flashcard scheduling                                | **ts-fsrs**                                                   | Modern spaced-repetition algorithm                                                              |
| HTML safety                                         | **DOMPurify** (browser) + **sanitize-html** (import)          | Never render unsafe HTML                                                                        |
| Installable and offline shell                       | **vite-plugin-pwa**                                           | Install button, cached app files                                                                |
| Server code                                         | **Cloudflare Workers + Hono**                                 | Tiny, fast router; scales automatically                                                         |
| Sign-in                                             | **Supabase Auth** (Google)                                    | Free, nothing to build                                                                          |
| Database schema and queries                         | **Drizzle ORM** on Supabase Postgres                          | Readable schema, generated migrations                                                           |
| Encryption                                          | **Web Crypto (AES-GCM)** built into browsers and Workers      | Standard, so no crypto library is needed                                                        |
| Token checks                                        | **jose**                                                      | Verifies sign-in tokens in the Worker                                                           |
| Bot check                                           | **Cloudflare Turnstile**                                      | Free, invisible                                                                                 |
| Rate limits and daily key limits                    | **Cloudflare Rate Limiting + Durable Objects**                | Counters with no database load                                                                  |
| File storage                                        | **Cloudflare R2**                                             | Free downloads                                                                                  |
| Tests                                               | **Vitest** (logic), **Playwright** (clicking through the app) | Standard tools                                                                                  |
| Lint and format                                     | **Biome**                                                     | One fast tool instead of ESLint + Prettier                                                      |
| Monorepo                                            | **pnpm workspaces**                                           | One repo, separate apps, shared code                                                            |

## Folder structure

```
usmle-prep/
├─ apps/
│  ├─ web/                    React app (students + admin)
│  │  └─ src/
│  │     ├─ app/              routes, layout, sidebar, top bar
│  │     ├─ features/         ONE FOLDER PER FEATURE
│  │     │  ├─ player/        question screen, navigator, explanation, highlights
│  │     │  ├─ create-test/
│  │     │  ├─ previous-tests/
│  │     │  ├─ performance/
│  │     │  ├─ notes/ flashcards/ planner/ settings/ admin/ ...
│  │     ├─ components/ui/    shadcn components (shared look)
│  │     └─ lib/              local database, API client, auth, decryption
│  └─ api/                    Cloudflare Worker (Hono): keys, check-in, backup, stats, admin
├─ packages/
│  └─ core/                   shared: Zod question schema, types, crypto helpers
├─ db/                        Drizzle schema + migrations
├─ scripts/                   import questions, publish a bank release
├─ content/                   sample bank for development
└─ docs/                      PLAN.md, ARCHITECTURE.md, one note per big decision
```

A new feature is a new folder in `features/` plus one route line, so it doesn't spread across the codebase. A developer reads this file and `docs/PLAN.md` and knows where everything is.

## Rules we follow

- **Use a library before writing our own code.** Only the small glue that connects libraries is written by hand.
- **Smallest working code:** no unused options, abstractions or "for later" code.
- **One feature per phase.** Each phase ends with a working demo for you, and the next phase starts only after you approve it.
- **Each phase includes tests** for its logic: grading, timer, pools, encryption.
- **Content access goes through one module** (`lib/content`). The player is built against a plain sample bank first; switching to encrypted banks later changes only that module.

## Interface direction

The test player has two looks, switched under **Settings → Appearance**: a UWorld-style look (dark slate toolbars, "n/N" navigator, split-screen explanation) and an NBME-style look (blue toolbars, Question Status column, boxed choices with strike-out). Both share one question screen (`features/player/question-view.tsx`); only the toolbars differ (`uworld-chrome.tsx`, `nbme-chrome.tsx`). The bank pages use a dashboard with a foldable sidebar (`app/bank-shell.tsx`). Layout and behaviour follow the references; the name, logo, icons (Lucide) and all question content are our own.

Sample content: `content/step1-sample.json` holds 57 original questions for testing features and speed. Every new feature should come with enough sample content to exercise it.

## Phases (each one needs your approval before the next)

| Phase                                 | What you'll be able to try                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **0. Foundation**                     | Restructured repo, Google sign-in, app shell (sidebar, bank switcher), sample bank loaded                                        |
| **1. Test player**                    | Answer, submit, explanation, navigator, mark, timer, highlights, font size, light/dark/sepia, keyboard shortcuts, suspend/resume |
| **2. Create Test and Previous Tests** | Pools, subject/system filters with counts, tutor/timed, results, review, retake incorrect, rename                                |
| **3. Security**                       | Encrypted bank publishing, key server, check-ins, one session, limits, watermark                                                 |
| **4. Performance**                    | Overall, reports, graphs, % of others, percentiles (nightly stats)                                                               |
| **5. Notes, Notebook, Flashcards**    | Selection menu, notes page, decks with spaced repetition                                                                         |
| **6. Planner, Search, Lab values**    | Study planner, search used questions, lab reference                                                                              |
| **7. Admin portal**                   | Banks, import, edit, versions, reports, users                                                                                    |
| **8. Hardening and launch**           | Suspicion score, trap questions, load test of 10,000 students, launch                                                            |

## Running cost

| Scale                                  | Monthly                     |
| -------------------------------------- | --------------------------- |
| Development to a few thousand students | **$0**                      |
| Tens of thousands of students          | **~$5** (Workers paid plan) |
| Very large (100k+)                     | **~$30** (+ Supabase Pro)   |
