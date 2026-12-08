# Product and build plan

The app is free, fast and nearly free to run. It offers QBank features at the level of the big commercial QBanks, with our own design and **original content only**.

## Architecture (decided)

- **The app** is static files on a CDN, installable as a PWA. **Online-only:** it needs a connection to fetch keys, and it checks in every ~5 minutes.
- **Content:** each bank is published as encrypted chunks plus encrypted images and videos on Cloudflare R2 behind the CDN. Each question has its own key.
- **Key server:** Cloudflare Workers. It verifies the signed sign-in token and issues per-question keys valid for 2 hours. Issuing keys doesn't touch the database.
- **On the student's device:** the test engine, timer, highlights, notes and analytics, stored in IndexedDB. Clicks never wait on the network.
- **Server state:** small and batched. Progress backups are one JSON object per (user, bank) in R2, written at most every 5 minutes (and when the tab is hidden), with ETag checks so two devices never overwrite each other. The Worker counts R2 operations and stored bytes and pauses backups at 90% of the free tier, so R2 never bills. Anonymous answer counts are sent when a test ends and kept in one Durable Object per bank, served from the edge cache (10 minutes). Bank access grants and devices live in Durable Objects.
- **Auth:** Supabase (Google, optionally email).
- **Expected cost:** about $0 a month at launch and about $5–30 a month at large scale.

## Multiple banks

- `banks`: id, name, exam (step1 | step2ck | step3 | other), description, published, sort order, release version, **features** (which optional tools are switched on).
- **My QBanks launcher** is the start screen after sign-in. Banks are grouped by exam, each with a Launch button. Every page lives under `/bank/:bankId/…`, and "Switch QBank" in the sidebar returns to the launcher.
- **One interface, features switched per bank:** core pages are always on; optional tools (flashcards, notebook, planner, lab values, and later e.g. Step 3 CCS cases) show only if the bank lists them. A bank-specific tool is a new folder in `features/`, switched on for that bank.

### Bank access and downloads (built in Phase 3)

- **Access:** a bank is either `open` (every signed-in student) or `restricted` (only accounts granted access by the admin, e.g. a beta bank or a specific batch of students). Grants can expire. Kept per bank in the Worker's `Access` Durable Object, managed with `pnpm grant`.
- **What the launcher shows per card:**

  | State                     | Card shows                                                              |
  | ------------------------- | ----------------------------------------------------------------------- |
  | No access (restricted)    | Locked, with a "Request access" note (or hidden, set per bank)          |
  | Access, not downloaded    | **Download** (size shown, e.g. "12 MB")                                 |
  | Downloading               | Progress bar                                                            |
  | Ready                     | **Launch**, plus progress ("320 / 2,400 used · 68%") and "last studied" |
  | New release available     | **Update** (downloads only the changed chunks)                          |
  | Access revoked or expired | Locked; the downloaded copy becomes unreadable at the next key check    |

- **Download flow:**
  1. The student taps Download.
  2. The app asks the key server whether this account can access the bank (a grant check).
  3. The app downloads the bank's **encrypted** chunks and images from the CDN into the device's local storage.
  4. On Launch and while studying, questions are unlocked with short-lived per-question keys from the key server (Phase 3 security).
- **Why access control works with downloads:** downloaded files are useless without keys, and keys are issued only to accounts with access. Revoking access in the admin portal locks that bank on the student's device at the next check-in, within minutes.
- **Remove download:** frees storage on the device. Progress stays (it's backed up per bank).
- **Progress per bank:** pools, tests and analytics are separate per bank, and switching banks never mixes or resets progress. Everything is backed up per (user, bank).
- **Bank releases:** a new version downloads only the changed chunks. Answer history stays tied to the question version the student saw.

## Student features

### Dashboard

- Per bank: % correct, % of the bank used (used, unused, total), tests created and completed, study streak, percentile.

### Create Test

- Modes: **tutor** (explanation after each answer) or **timed** (explanations at the end); timed or untimed.
- Question pools, combinable: unused, incorrect, marked, omitted, correct, or all.
- Subject and system filters as a tree with counts per pool. Optionally filter by topic.
- Question count (up to the block maximum, e.g. 40), with available counts updating live.
- Custom test from question IDs (to retake specific questions).

### Test player

- Top bar: question number out of total, mark flag, previous and next, full screen, tools.
- **Navigator panel:** question list with answered, marked and current states; jump to any question.
- **Timer:** block time remaining (timed) or elapsed (untimed), plus time spent on each question.
- **Answer choices:** select, then submit; click to strike out a wrong choice.
- **Highlighter:** select text to highlight it in colour; click to remove.
- **Font size** and light/dark theme.
- **Tools:** lab values reference (serum, CSF, blood, urine and BMI, searchable), calculator, notes on the question, flashcard from a selection.
- Feedback and report-a-question button.
- **Suspend and resume.** End block with confirmation. Keyboard shortcuts (A–E, Enter, arrow keys, M to mark).
- **Explanation view:** correct and incorrect choices shown, % of others who chose each option, explanation with exhibits (zoomable images), educational objective, subject/system/topic, time spent, and the student's own notes and flashcards.
- **Split view:** question and explanation side by side.

### Previous Tests

- List with date, mode, score, question count, bank and status. Actions: resume, review, results, retake incorrect, rename and delete.
- Results page: score versus average, and a per-question table (correct or incorrect, % of others, time, subject/system). Filters: all, incorrect, marked, omitted.

### Performance

- Overview: % correct, answer changes (correct → incorrect and the reverse), percentile rank, average time per question.
- Reports by subject, system and topic: used, correct, incorrect, omitted and % versus peers, with sortable, expandable rows.
- Graphs: score over time, and performance versus peers.

### Search

- Search my notes and the **questions I have already seen** (not the whole bank, which protects the content).

### Notes and flashcards

- Notes on any question, listed and searchable on a "My Notes" page.
- Flashcards with spaced repetition (Again/Hard/Good/Easy), built from selections or images, organised into decks per bank.

### Study tools (later)

- Study planner (exam date, then daily question targets), self-assessments (fixed forms, block timing, score report), and the lab values page.

### Settings

- Theme, font size, keyboard shortcuts, devices (list and remove), export my notes, reset progress per bank (with confirmation).

## Additions from the demo review (2026-12-07)

These are features seen in a commercial QBank demo, described in our own words. They will be built with our own design and text.

**Dashboard**

- A "focus areas" list: the weakest subjects and systems ranked by score, each with a shortcut to create a test from them.
- A planner widget (today's tasks, overdue count) and a plan progress ring.

**Create Test**

- Question modes: **Standard** (pools), **Weighted** (draws more often from high-yield or weak areas) and **Custom** (paste question IDs).
- **Difficulty filter** (easy, medium, hard), derived from the % of peers answering correctly in our own stats.
- Topic search next to the subject and system trees. Every filter shows live counts. A "max per block" limit and a short "how to use" tutorial.

**Previous Tests**

- A table with a column picker, search, sorting and pagination. Rename a test, switch its mode (tutor ↔ timed) after creation, copy the test ID, open results, and open **analysis** (performance by subject and system for that test).

_Status (Phase 2, 2026-12-07):_ built Create Test (Standard pools, Custom IDs, subject and system filters with live counts, 40 per block), Previous Tests (search, paging, resume/review, results, analysis, rename, retake incorrect, copy ID, delete) and the Results/Analysis page. Still to do: Weighted mode, difficulty and "score vs average" (need Phase 3 peer stats), topic search, column picker and sorting, switching mode after creation, answer-change counts.

**Performance**

- **Overall:** correct, incorrect and omitted; answer changes split into 3 kinds (correct→incorrect, incorrect→correct, incorrect→incorrect); used and unused; tests created, completed and suspended; percentile rank with the median; my average time vs. others'; print.
- **Reports:** tabs for subjects, systems and topics, plus a recommendations tab. Each row shows usage, correct, incorrect, omitted and a per-row percentile rank. Searchable.
- **Graphs:** performance by date (with a date range) and by test.

_Status (Phase 4, 2026-12-07):_ built the Performance page: score with correct/incorrect/omitted, usage, tests created/completed/suspended, average time per question, the 3 kinds of answer changes (recorded from now on), score by test chart, and sortable, searchable subject/system/topic reports with others' % on the same questions; print. Then matched UWorld's layout and colors (correct #69c869, incorrect #f05a5b, omitted #689bf7): ring charts, Overall/Reports/Graphs pages under Performance, percentile rank with median on a bell curve, others' average time, P-Rank per subject/system, Study Recommendations, performance by date and by test, and the results page score bar plus Test Analysis. The server now keeps per-student score histograms (stats cache v2).

_Status (Phase 5, 2026-12-07):_ built Search (used questions only: ID, keywords, subject/system/topic filters, % correct, View opens the question; keywords come from a local word index made when a test opens, never the stored text), Notes (one per question from the player's Notes button; Notes page with search, sort, edit, delete, print, paging), Flashcards copied from UWorld's MCAT trial (Browse and Study tabs, create/rename/delete decks, card editor with rich text, swap and tags, study window with double/single side view, new + learning + review counts, Again <1m / Good <10m / Easy 4d learning steps, Statistics) and My Notebook (page tree with sub-pages, rich-text pages, tags, search; select text in a test to add it to a flashcard or a notebook page). All of it backs up with the tests. Fixed: backups after the first one were blocked by CORS (If-Match header). Still to do: ready-made flashcard decks (need our own content), reordering notebook pages by drag, images in clips.

_Status (Phase 6, 2026-12-07):_ built Lab Values (our own reference ranges: Serum, Cerebrospinal, Blood, Urine and BMI tabs, search, SI switch; a sidebar page and a side panel in the test), a Calculator in the test (drag to move, memory keys, keyboard input), the Study Planner (start/end dates, hours per weekday, days off, time needed vs allocated, a month calendar with daily question targets; flexible: missed work moves to the days left; a question counts on the day it is first used) and Reset Options in the user menu (Test Data, Flashcards, My Notebook, Study Planner, each with a confirm; resets reach the backup too). Plans back up with the tests. Still to do: UWorld's Expert-Led plan type, catch-up days, ubooks-style tasks in the planner.

_Status (Phase 7, 2026-12-07):_ Study Planner rebuilt from UWorld's MCAT trial: choose Flexible (daily new-question targets) or Custom (a blank calendar you fill with your own tasks), study pace (minutes per question, flashcards per minute), days off, catch-up days, tasks on any day (questions, flashcards, reading, other) with done checkboxes, overdue tasks with "Move to today", and a Study Planner widget on the dashboard. Medical Library: a reader for the student's **own** copy of First Aid. The book file and an optional catalog file stay on their device (IndexedDB) and are never uploaded or bundled in the app; the contents come from the catalog (checked against the book's SHA-256) or else the book's own bookmarks. It has deep links by topic id, printed page labels, previous/next topic, zoom (fit width on open), the book's internal links, topic and full-text search with hit count and previous/next, highlights in 5 colors with annotations, Add to My Notebook, Add to new or existing flashcard, figure capture (drag a box, zoomable preview, to the notebook or either flashcard side), pen handwriting (stylus/Apple Pencil pressure, palm rejection once a stylus is used, 4 colors, 3 widths, eraser, undo) and resume where you left off. Highlights, figures and handwriting are stored in page coordinates (they line up after zoom and reload) and back up per bank; Reset Options can clear them. Checked: Chromatin structure → printed p. 32 (book page 54), Cardiovascular → pp. 283–328. Still to do: images in notebook clips count toward the 5 MB backup cap (about 50 KB each); the book must be opened again on each new device.

_Update (2026-12-07):_ The library now works like an ebook. Its home page (like UWorld's) has a subject picker, book progress, "You Left Off With" plus Resume, topic search (Enter searches the whole book), and sections with read checkmarks. Front matter, back matter and exam-prep pages are left out, so the book starts at the study content. The reader scrolls the whole book in one continuous view (only pages near the screen are drawn); the topic title, breadcrumb and page number follow the scroll, and the link updates with them. There is a contents drawer for any subject. The toolbar is now one palette: select, pen, highlighter, eraser, figure capture, and undo/redo (Ctrl+Z / Ctrl+Shift+Z). The pen and highlighter each have 5 colours and 3 sizes, with smooth pressure ink.

_Update (2026-12-07, planner):_ The Study Planner now looks and works like UWorld's (checked against the USMLE demo and the MCAT trial). There is a toolbar with Today, previous/next, the month label, Overdue Tasks (red count and a dialog with Mark All as Complete or Move to today), Day/Week/Month view, a Filter (task type and status) and a settings menu (Add Task, Manage Plan Settings, Delete Plan). Week view lists days you can collapse: today has a blue circle, each day shows its total time and a ⋮ menu (Add Task, Mark All as Complete, Move All Tasks), and each row has a check circle (red when overdue), title, coloured type tag, amount and time. Month view is a grid with coloured task chips. Plan setup is now a choice of plan cards plus Get Started, then collapsible sections with a floating "time needed" card. On the dashboard, a Study Planner card has Upcoming/Overdue tabs and View Plan, next to a Study Plan Progress card (day X of Y, days remaining, and a Completed/Overdue/Incomplete ring). Drag a task you made onto another day (week, day or month view) to move it. Still to do: Task Type Settings (tag colours and order), and flashcard review targets in flexible plans.

**Search:** only questions the student has already used, by question ID or keyword, with a topic filter.
**Notes page:** search, filter by question ID, edit, delete, print.
**Flashcards:** "My Decks" (student-made) and **ready-made decks** that we write per bank.
**My Notebook:** a personal notebook. Selected text from questions or explanations can be added to it, then organised and searched.
**Study Planner:** set an exam date and get daily tasks (practice questions, flashcard review, tutorial) with time estimates, upcoming and overdue lists, and a progress chart.
**Reference library (optional, later):** our own short topic articles with search, bookmarks and "mark as read". A selection can be added to flashcards or the notebook.

**Test player: extra controls**

- Header: item X of Y, mark, previous and next, block timer, and subject/system/topic tags shown after answering.
- Toolbar: lab values, notes, calculator, notebook, flashcards, settings, help or tutorial, feedback, change test mode, suspend, end block.
- **Selection menu:** select text and choose highlight (several colours), add to a new or existing flashcard, add to notebook, or annotate.

**Player settings**

- Two looks: a plain **exam-style** theme (close to the real exam screen) and our default theme.
- Font size (minus, default, plus) and colour modes: light, dark and sepia.
- Toggles: show timer, split-screen explanations, automatic night mode with start and end times, confirm before leaving a question unanswered, default highlighter colour, multicolour highlighting, hide "% answered correctly", and which actions appear in the selection menu.

## Admin features (ported from the CME app)

- Create and manage banks, and publish releases.
- Import questions in bulk (JSON plus an images folder) with validation and all-or-nothing import. Edit questions, preview them as a student, view version history, publish, unpublish and archive.
- Question reports from students. Users: search, suspend, ban, and view the suspicion score.
- Audit log of every admin action.

_Status (Phase 9, 2026-12-07):_ built the admin portal inside the app (user menu → Admin). Only accounts listed in the API's `ADMIN_EMAILS` (wrangler.jsonc) see it, and the API checks every call; scripts can still use `ADMIN_TOKEN`.
- **Storage:** questions, old versions, reports and the audit log live in one Durable Object (`apps/api/src/content.ts`). Original images are in the private backups bucket under `admin/images/`. The bank list now comes from the server at check-in instead of `content/banks.json`, which only seeded it once.
- **Banks:** create and edit (name, exam, description, extra pages, open or restricted, hide as a draft), and manage the access list for restricted banks (grant by email, with an optional number of days, or remove).
- **Questions:** search by id, subject, system, topic or text; filter by status; mark many as Ready, Draft or Archived at once. The editor covers the stem, choices with the correct answer, why each choice is right or wrong, explanation, objective, images (upload, label, where shown, credit), a student-style preview and earlier versions. Saving a changed question gives it a new version and keeps the old one.
- **Import:** pick question .json files and their images together. If any question has a problem, nothing is saved and you get the full list.
- **Publish:** the admin's browser builds the encrypted release with per-question keys from the API (the master key stays on the server). It uploads only new files to R2 (`usmle-prep-content`), then the manifest. Students load releases from the API at `/content`, cached at the edge. The page shows how many questions changed since the last publish. `pnpm publish-bank` uses the same code (`packages/core/src/release.ts`).
- **Reports:** the player's Feedback button sends a report (wrong answer or fact, unclear, image problem, other) with the question version. Reports has an open/done list linking to the editor.
- **Users:** search by email; flagged accounts with their score and reasons. Each account shows its devices, questions today and live score, and can be suspended or reinstated.
- **Activity:** every admin change: imports, edits, status changes, publishes, access grants, suspensions and report status.
- **Live switch:** the live sample banks (release 18) were copied to R2, and their questions and images imported, so the change was invisible to students. `pnpm deploy:web` no longer publishes banks.

Limits:
- Workers' free plan allows 100,000 requests a day, and content requests now count toward it. When it runs out, requests fail until the next day; nothing is billed.
- Question HTML is cleaned when the release is built and again when shown, not when saved.
- User search reads every account (fine up to tens of thousands).
- The editor has no drag-to-reorder for choices.
- `db/migrations` (the Postgres design) and `scripts/import-questions.ts` are no longer used.

## Security (from an attacker's point of view)

| Attack                             | Defence                                                                                                                                         | When                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Copy keys or content from DevTools | Per-question keys, 2-hour expiry, in memory only, obfuscated build, daily key limit (~300 questions)                                            | Launch                                |
| Bot clicks through the bank        | Cloudflare Turnstile on test start; suspicion score (fast skips, volume, regular timing, odd hours) leading to slow-down, then review, then ban | Turnstile at launch, score soon after |
| Many accounts                      | New accounts start with low limits; device and network grouping; phone verification for flagged accounts                                        | Slow start at launch, rest later      |
| Account sharing                    | One active session; 2–3 registered devices                                                                                                      | Launch                                |
| Screenshots or OCR                 | Faint visible watermark (the user's email or ID) on questions, images and video                                                                 | Launch                                |
| Leaked bank                        | Hidden per-account mark in copied text (zero-width characters) that names the leaker; no trap questions (decided 2026-12-07)                     | Built (Phase 8)                       |
| Server or admin compromise         | Master keys only in Cloudflare secrets; 2FA on every account; admin role checks; audit log; rate limits and WAF; dependency updates             | Launch                                |
| Leak found online                  | Terms of use, copyright notice, DMCA takedowns, monthly automated phrase search                                                                 | Launch / later                        |

## Build order

1. Question format (HTML, letter choices, images) with validator, importer and banks schema.
2. Bank publisher: sanitize, chunk, encrypt, upload to R2, write the release manifest.
3. Key Worker: signed tokens, per-question keys, limits, check-in, single session.
4. Local engine: IndexedDB store, bank switcher, Create Test, test player, results.
5. Previous Tests, Performance, notes and flashcards.
6. Stats pipeline and progress backup.

_Status (Phase 3, 2026-12-07):_ built and tested locally: `pnpm publish-bank` (encrypted chunks and images + manifest), the API Worker in `apps/api` (Supabase token check, per-question keys with a daily limit, backups, answer stats, restricted banks with `pnpm grant`, up to 3 devices with one active at a time, Turnstile when a device is new), `pnpm upload-release` to R2, and in the app: encrypted loading, backup sync, shared "% answered" and the launcher's Locked / Download / Update / Remove states. Deployed 2026-12-07: site on Cloudflare Pages, API Worker with R2 backups (capped at 90% of the free tier), Supabase sign-in with Google (Google's own button, so its screen names our site) and verified email + password. Rebranded to Aorta Med (logo red #e5484d, graphite sidebar). aortamed.pk DNS moved to Cloudflare (WAF/HTTPS/bot settings set; waiting on the .pk registry) with Pages, Google and Supabase already allowing it; API limited to 60 requests per 10 s per IP. Still to do: once the registry delegates aortamed.pk, set it as Supabase Site URL, move the API to api.aortamed.pk, submit Google brand verification; steps 7 and 8, Turnstile keys, own SMTP for sign-up emails.
7. Watermarks and the suspicion score.

_Status (Phase 8, 2026-12-07):_ built anti-leak security, without trap questions (the owner decided against them).
- **Account mark:** the API gives each account a mark (8 hex digits of an HMAC of its id) at check-in and remembers which account owns it.
- **Watermark:** the test player shows a faint repeated "email · mark" over questions and images, so a screenshot names its account.
- **Copy mark:** text copied from the player carries the mark twice as invisible zero-width characters (`packages/core/src/mark.ts`).
- **Suspicion score** (`apps/api/src/suspicion.ts`), with these signs:
  - near the daily limit (+25)
  - 12 or more blocks in 10 minutes (+25)
  - 60% or more of the last 40+ answers under 4 s (+35)
  - answer times too regular (+25)

  At 25 points, key requests slow down (up to 4 s per block). At 50, today's limit is halved and the account is flagged once a day.
- **Suspended accounts:** they see an "Account suspended" screen, get no keys, and their answers stop counting in shared stats.
- **Admin:** `pnpm security find <file|text>` names the account behind a leaked copy, `pnpm security flags` lists flagged accounts, and `pnpm security ban <user> [--undo]` suspends or reinstates one.

All of this was checked on the local API. A simulated scraper was flagged at score 50 after 11 blocks and slowed to 3 s; normal requests took about 20 ms. The API and site are deployed.

Limits: a retyped copy or a phone photo of the screen carries no invisible mark (the watermark covers photos); a skilled user can remove the overlay in DevTools. To use the admin script on the live site, set API_URL in `.env.local` to the live API.

_Update (2026-12-07): landing page and installed app._ aortamed.pk is now a landing page with the features, install steps for each browser, and an FAQ (`apps/web/src/features/landing`). The full app opens only when installed as a web app: `public/manifest.webmanifest`, and `src/main.tsx` checks for `display-mode: standalone`. Install uses the browser's own dialog in Chrome and Edge (`src/lib/install.ts`), File → Add to Dock in Safari, and Firefox is told to use another browser. Sign-in links (email confirmation, password reset, Google) still open the app in a browser tab so they can finish. In development the app opens as before; add `?landing` to see the landing page.
- Not done: donate or support button (the owner set it aside for later; the plan is to link to a charity's own donation page).
- Known limits: the app is no longer usable in an ordinary browser tab. In Safari's Dock app, Google sign-in opens in Safari and doesn't carry back, so Safari users should sign in with email. A real installer (.exe or .dmg, Tauri) was not built; it would need paid code signing.
8. Load test (10,000 simulated students), then launch.

_Status (app polish, 2026-12-08, branch `claude/app-polish`, worktree `../aortamed-polish`; not deployed or committed):_

- **Sync bug (root cause of the planner and progress resetting):** every backup save on the live site returned 412. Cloudflare weakens ETags on compressed responses (`W/"…"`) and R2's `etagMatches` never matched, so no progress had ever synced. Fixed in `apps/api` (`bareEtag`); needs `pnpm deploy:api`. The app also waits for the first backup read before offering a new plan, and Sign out sends unsaved changes first.
- **Android:** taller top bar with a menu button, and a floating bottom bar (Dashboard, Planner, raised Create Test, Library, Performance) with custom icons. App icons regenerated from the logo mark; the Android CI job now runs `tauri icon app-icon.png`.
- **Planner:** blank fields by default; asks which QBanks to finish and which NBME forms to take, and places exams on study days (first about a third of the way in, last a few days before the exam date). The dashboard widget looks the same with or without a plan.
- **NBME section** in each bank's sidebar (Exams, Performance); asks the student to download the NBME bank first.
- **Other:** visible watermark removed (owner's request; the hidden copy mark stays); skeleton loaders and a test loading screen; UWorld-style topics under each system in Create Test with a 40-question block cap; Lab Values only in the player; sidebar sized like UWorld; clicking a group opens its first page; PDF books read by byte range instead of loading the whole file; question keys and chunks load in parallel; premium login and QBanks pages.
- **Third-party logos in the question views:** not added (trademark risk). The launcher's existing `/qbank-logos` carry the same risk.
- **Security check:** every private endpoint returns 401 without a valid sign-in; the only key in the web bundle is the Supabase publishable key; content chunks are ciphertext. Added site-wide security headers (`apps/web/public/_headers`).
- **Load test (local worker, 1,000 simulated students):** all check-in, key, backup and answer calls succeeded. A scripted account (fast, even answers, back-to-back blocks) was flagged at once: limit halved, each block slowed 3.6–4 s.
- **Rate limit change:** the per-IP limit (60 requests / 10 s) now skips content served from the edge cache. Before this, one UWorld download (73 chunks, 4,395 images) took at least 12 minutes and students on one campus IP shared that budget. Cache misses, such as made-up file names, are still limited.
- **Local dev:** wrangler's SQLite fails on the external drive (`SQLITE_IOERR_SHMMAP`); run it with `--persist-to` a folder on the internal disk.

_Status (app 0.3.0, 2026-12-08, branch `claude/app-polish-2`):_

- **Account setup:** after the first sign-in, "Let's set up your account" asks for name, WhatsApp, Pakistani or international student, country, college (searchable lists in `features/setup/colleges.ts`, students may type their own) and the exam (Step 1, 2 CK or 3). Saved in the Supabase account's metadata and sent with every check-in.
- **QBanks pages:** My QBanks lists downloaded banks with their logos; with none, one card links to the QBank Library (`/get`), filtered to the student's exam.
- **Downloads:** a resumed download first checks the files already saved, so progress counts only the megabytes left. Downloads not paused by the student restart when the app returns to the foreground or the connection comes back (Android may stop network use in the background; true background downloads would need a native Android service).
- **Phone menu:** the menu button opens the sidebar from the left.
- **NBME Exams:** one card per form with status, score and Start, Resume, Retake or Review; exam or tutor mode.
- **Updates:** a banner in the desktop and Android apps says an update is available and that progress is kept. Desktop installs and restarts; Android opens the new APK (same signing key, so data stays). Android reads `/downloads/android-release.json` (`{ "file", "sha256", "version" }`).
- **Crash reports:** the app sends uncaught errors and page crashes to `POST /crash`, grouped by kind in the Content object. Read them in Admin → Crashes ("Copy for AI") or with `pnpm crashes` (`pnpm crashes fixed <key>`).
- **Admin portal:** sidebar layout with Overview (student counts, exams, countries, colleges, open items, announcement to every student), Students (directory with WhatsApp links, filters, CSV export, sign out all devices, suspend), QBanks, Media, Question reports, Feedback, Security, Crashes, Activity log.
- **App only:** a browser tab shows only the download site; email links finish on a small page that says to open the app. The API accepts only the apps' origins (`ALLOWED_ORIGIN`); the web manifest was removed so the site cannot be installed as a web app.
- **Not done, needs the owner:** in-app Google sign-in on Android (needs an Android OAuth client in Google Cloud with the APK signing key's SHA-1); Google's consent screen name and logo (Google Cloud → OAuth consent screen → branding; logo needs Google verification; showing our domain instead of Supabase's needs a Supabase custom domain, paid); stronger DDoS protection (API on a custom domain in a Cloudflare zone with a WAF rate-limit rule; the Workers free plan stops for the day after 100,000 requests).
