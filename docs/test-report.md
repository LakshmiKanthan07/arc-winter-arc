# ARC test report

## Check on main 4df5bd9 — 2026-12-19 (body details, spec §6.8)

Frontend's one-line `about-you-skip` edits in `onboarding.spec.ts`, `manual-log.spec.ts` and `live/signed-in.live.spec.ts` are kept, and so is the new `body.spec.ts`. The §6.8 rules are mapped to their tests in `docs/test-plan.md` under "§6.8 body details".

Checks after a clean `npm ci`:

- lint: 0 warnings
- typecheck: exit 0
- `npm test`: 63 files, **660 passed**, 2 todo
- `npm run test:e2e`, run 1: 127 passed, **1 failed**, 4 skipped. The failure was `checkin.spec.ts` "location permission denied" on mobile-webkit: `locator.count: Target crashed`, the WebKit browser process dying. That test file rerun 5 times in WebKit: 15/15 passed.
- `npm run test:e2e`, run 2: **128 passed**, 4 skipped, 0 failed.

§6.8 gaps found, none are product bugs:

- The handler test asserts 100 cm, 350 kg and 1925 as accepted, but not the other edges: 250 cm, 25 kg and (current year − 13).
- Under-18 BMI has no e2e test; unit, handler and RTL tests cover it.
- "ARC never raises a target on its own" has no test, because no code writes the target. It's a code-review item.

## Run 11 — 2026-12-18 (full retest: main @9b10a33, rebased to a7718d4; live site + local mock)

**Targets:**

- Live: `https://main.d14n6ijqbqn35a.amplifyapp.com`, using `?demo=1` for signed-in flows. I didn't sign up or log in there, because it's a real Cognito pool.
- Local: `npm run dev -- --mode test` on mocks.
- Viewports: 375×812 in Chromium and WebKit, and 1280×800 in Chromium.

**How:** a Playwright sweep over every screen:

- auth, onboarding (via e2e), setup, home, log, live set (including auto gym check-in), check-in and result, progress, groups, group board, settings
- each screen: console and page errors, failed requests, sideways overflow, h1, unlabeled controls, tap-target size and focus order
- WCAG contrast, with colours resolved through a canvas (Tailwind v4 emits oklch/color-mix)
- reduced motion, throttled and failed chunk loads, and a code read against `docs/ARC_Final_Project.md`

Screenshots are in `tests/screenshots/run11/`.

**Clean:**

- no console errors or page errors on any screen, live or local
- no sideways scroll at 375 or 1280 px
- one h1 per screen
- logical focus order with a visible focus ring
- reduced motion respected: the fire canvas goes still, and the 3 CSS animations are `motion-safe`
- SPA deep links return 200 on the live host
- live API traffic in demo mode: none, as expected; Cognito identity calls only

**Every spec Must is present:** F1–F10, F12, F13 and F17. Live sign-up/login (F1) isn't verified end to end, because we have no test account; that's the user's decision. F18 (Could) isn't built.

**Fixed since the sweep (a7718d4, frontend), re-checked:**

- Forgot password: on the live `/auth` → "Forgot password?", the reset screen opens ("Enter your email and we'll send a code…"). Checked by probe with no email entered; e2e `auth-reset.spec.ts` covers it on mocks.
- Show-password toggle: on live, the button switches the field from `password` to `text` (`aria-pressed` false → true). No console errors.
- Settings face state: e2e `settings.spec.ts` (frontend) passes on mocks. On the live site it is covered by the signed-in spec below, which hasn't been run yet.

**Signed-in flows on the live site:** they're in `tests/e2e/live/signed-in.live.spec.ts`. The walk:

1. log in → onboarding → setup (location opt-in near 28.6139, 77.209; face skipped)
2. Home shows "Not enough data yet"
3. manual log → Recent sessions
4. check in → result
5. create a group → leaderboard JSON holds only the allowed keys
6. Settings: no face enrolled
7. sign out → log in → data still there
8. no API ≥400, failed requests or console errors
9. Delete all my data, then the same login must fail

About the spec:

- It runs only with `npx playwright test --project=live`. `npm run test:e2e` ignores `*.live.spec.ts`, and the live project starts no dev server.
- Credentials come from `.env.qa.local` (gitignored) or the environment. It skips if they're missing; verified with blank vars: 1 skipped.
- Trace, screenshots and video are off for this project, so the password can't land in artifacts.
- **Not run by qa-tester:** it types a password into the deployed `main` site. The user starts it.

### Re-check on main 0df8e75 (2026-12-19)

R11-1 to R11-6 are **fixed**. Commits 77e31e1, c8c2c74 and c8a7b42 removed only the `test.fail` lines from `run11-findings.spec.ts`; every assertion is unchanged (`git diff af46884 0df8e75`). All six now pass in Chromium and WebKit on mocks.

Checks after a clean `npm ci`:

- lint: 0 warnings
- typecheck: exit 0
- `npm test`: 54 files, **543 passed**, 2 todo
- `npm run test:e2e`: **118 passed**, 4 skipped, 0 failed

`auth-reset.spec.ts` uses frontend's SEC-003 wording, "If an account exists for that email". The live signed-in spec still hasn't been run; the user runs it.

### Bugs

New tests are in `tests/e2e/run11-findings.spec.ts`. Each asserts the correct behaviour, is `test.fail` while the bug is open, and was confirmed to fail on its bug assertion in Chromium and WebKit with the `test.fail` removed.

| ID     | Sev              | Screen                               | Steps                                                                                                                              | Expected                                                                                | Actual                                                                                                                                                                                                                                                                                                                | Owner                                         | Evidence                                                                                                                    |
| ------ | ---------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| R11-1  | **High**         | Any lazy screen (Live set, Progress) | Live site, `?demo=1`, block `assets/LiveSet-*.js` (or redeploy while the app is open: old chunk hashes 404), tap **Start workout** | An error message with Retry, and the nav still visible                                  | The whole app goes blank: `#root` empty, no nav, console "Failed to fetch dynamically imported module". Only a reload recovers. There's no error boundary around the lazy routes in `src/App.tsx`                                                                                                                     | frontend-ui                                   | `tests/screenshots/run11/live/chromium-375-live-chunk-failed.png`; e2e R11-1                                                |
| R11-2  | Medium           | Navigation to Progress / Live set    | Live site, tap **Progress**                                                                                                        | Immediate feedback (route loading state)                                                | The URL changes, but the old screen stays up with no indicator for 7.6 s on the live site. The `Suspense` fallback never shows because router navigation is a transition                                                                                                                                              | frontend-ui                                   | `tests/screenshots/run11/live/chromium-375-progress.png` (shows Log at `/progress`); e2e R11-2                              |
| R11-3  | Medium (privacy) | Setup → Live set                     | Opt in to location, save the gym, Start workout → timer                                                                            | The consent copy covers every location read (DPDP)                                      | Setup says "ARC reads your location only when you tap Check in" (`src/screens/Setup.tsx:96`), but the auto gym check-in (7b87236) reads it on **Start**. Spec §4 says the same as the old copy                                                                                                                        | frontend-ui (copy); organizer (spec decision) | e2e R11-3                                                                                                                   |
| R11-4  | Medium (a11y)    | Groups                               | Open Groups                                                                                                                        | Join/create inputs have labels                                                          | 4 inputs are placeholder-only (`join-code`, `join-name`, `create-name`, `create-display-name`); the two "Your name in this group" inputs share one placeholder. WCAG 1.3.1 / 3.3.2 / 4.1.2                                                                                                                            | frontend-ui                                   | `tests/screenshots/run11/local/chromium-375-groups.png`; e2e R11-4                                                          |
| R11-5  | Medium (spec)    | Home                                 | Demo, Friday (a rest day for Arjun): log Done → Home                                                                               | Spec §6.3: "A session on an unplanned day adds to totals" → "1 of 4 sessions this week" | Still "0 of 4", and the Friday chip still says "rest". The session does appear in the feed. `shared/rules/insights.ts` marks unplanned sessions `rest`, and Home counts only `completed`                                                                                                                              | backend-api (rules), frontend-ui (label)      | e2e R11-5                                                                                                                   |
| R11-6  | Medium (a11y)    | Home, Live set, Settings, Groups     | Contrast check                                                                                                                     | AA: 4.5:1 for text, 3:1 for large text                                                  | Orange `#F97316`: white on orange 2.80:1 (Start workout, Start with camera, rank-1 badge); orange text 2.80:1 (Remove my face, Delete all my data), Leave group 2.51:1. Also navy at 50–60% for small text: 3.19–4.40:1 (stat labels, dates, rest chips, "Worked out by simple rules…", "Points follow fixed rules…") | frontend-ui                                   | `tests/screenshots/run11/local/chromium-375-home.png`, `tests/screenshots/run11/local/chromium-375-settings.png`; e2e R11-6 |
| R11-7  | Low (hosting)    | All                                  | `curl -I` on the live site                                                                                                         | Long cache on hashed assets; security headers                                           | `/assets/*.js` sends `Cache-Control: public, max-age=0`, so every visit revalidates. There's no HSTS, CSP, `X-Content-Type-Options` or frame-ancestors header. Fix via `customHeaders` in `amplify.yml`                                                                                                               | organizer / backend-api                       | curl output in this run                                                                                                     |
| R11-8  | Low (perf)       | All                                  | Cold load on a slow link                                                                                                           | Text renders without waiting on a third-party CDN                                       | `src/index.css:1` `@import`s Google Fonts, which is render-blocking. The font CSS and files took up to 5.7 s and 10.7 s here, which also made `page.goto` time out in e2e. Self-host (`@fontsource`) or preload                                                                                                       | frontend-ui                                   | probe timings in this run                                                                                                   |
| R11-9  | Low (a11y)       | Demo banner                          | Measure                                                                                                                            | Tap target ≥ 24×24 (WCAG 2.5.8)                                                         | "Exit demo" is 53×14 px                                                                                                                                                                                                                                                                                               | frontend-ui                                   | —                                                                                                                           |
| R11-10 | Low (a11y)       | Progress                             | Screen reader                                                                                                                      | Charts have a text alternative                                                          | The Recharts SVGs have no summary or table; "What changed" covers only part of it                                                                                                                                                                                                                                     | frontend-ui                                   | `tests/screenshots/run11/local/chromium-375-progress.png`                                                                   |

### Functionality gaps (spec)

- **G1:** Settings has no **Notifications** entry (spec §8 Settings: "Notifications, reset gym location, remove face, delete all data").
- **G2:** The UI can't log **yesterday**. The backend allows today + yesterday (B2), but `LogWorkout` always posts `localDate()`.
- **G3:** The live site's auth screen has no way into the demo. Judges must know to add `?demo=1`, and without a test account the live site stops at sign-up.
- **G4:** F18 clip save (Could) isn't built. This is expected and is the first thing to cut.

### Design improvements

- Add a darker action-orange for text and buttons (e.g. `#C2410C`, 5.2:1 on white), and keep `#F97316` for fire.
- Use navy at 70% or more for small text.
- Add a "today" marker on the Home week strip. M T W T F S S is ambiguous visually; screen readers do get "W rest".
- Put the group name (h1) above the ranking tabs on the group board.
- Show a unit on session time ("40 min" rather than "40:00").
- Hide "Reps 0 · Time 0:00 · Sets 0" on hand-logged feed items.
- The Log screen gives no hint that today is already logged. A second save quietly updates it; the server merges sets, so no data is lost.

### Suggested features

- A **"Try the demo"** button on the auth screen.
- Invite by **link** (deep link with the code), not just a code.
- Weekly recap or reminder notifications (fills G1).
- A **"Log yesterday"** toggle (fills G2).
- An offline/pending indicator for sets saved on the phone but not yet sent.

### Checks this run (on a7718d4 + this branch, after a clean `npm ci`)

| Check                                                    | Result                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`                                           | exit 0, no warnings                                                                                                                                     |
| `npm run typecheck`                                      | exit 0                                                                                                                                                  |
| `npm test`                                               | 49 files, **516 passed**, 2 todo                                                                                                                        |
| `npm run test:e2e` (run 1)                               | **110 passed**, 4 skipped, 0 failed (3.1 min)                                                                                                           |
| `npm run test:e2e` (run 2)                               | **110 passed**, 4 skipped, 0 failed (3.0 min)                                                                                                           |
| `--project=live`, creds blank                            | 1 skipped (gate works)                                                                                                                                  |
| `run11-findings.spec.ts` with every `test.fail` stripped | **12 of 12 fail** on their bug assertion (6 bugs × Chromium + WebKit); with `test.fail` in place they count as expected failures and the suite is green |

The 4 skips are the existing `fixme`/env-gated tests from earlier runs (unchanged).

**Test infrastructure change:** a new `tests/fixtures/test.ts` auto-fixture answers `fonts.googleapis.com` / `fonts.gstatic.com` with an empty stylesheet. Every spec imports `test` from it. Before it, `page.goto` waited on the Google Fonts CDN (up to 10.7 s per file here) and 7 tests timed out at random in two separate runs. The demo-video project keeps the real fonts.

## Run 10 — 2026-12-18 (main @1cd49db + §14 demo walk on `?demo=1`)

`demo.spec.ts` now walks all of §14 in demo mode, using frontend's hooks (now on main):

- R key reps
- a `demo-teammate` face mismatch
- `set-row[data-verified]` in the log

It self-fixmes on a build without demo mode. Steps 5 and 6 run only on Chromium. This was rebased onto the organizer's 1cd49db and keeps its stricter check-in breakdown regex.

| Command (main @1cd49db + this branch)      | Result                                                                                                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| lint / typecheck                           | pass / pass                                                                                                                                                     |
| `npm test`                                 | 47 files · **499 passed, 0 failed, 2 todo**                                                                                                                     |
| `npm run test:e2e`, 5 full runs            | Runs 3–5 (after the fix below): each **92 passed, 4 skipped, 0 failed**. Run 1: 90 passed, 2 failed (the demo step 2 wording below). Run 2: 84 passed, 8 failed |
| `npx playwright test --project=demo-video` | Before the fix: 1 passed, 1 failed (step 2). After: **2 passed**. The backup video is 2.4 MB                                                                    |

The 4 skips are the same as in Run 9: the request-body check ×2 on the mock adapter, and the WebKit fake camera ×2.

**Run 2's 8 failures:**

- 2 were the demo step 2 wording.
- The other 6 were spread across files: smoke ×2, onboarding ×2, settings ×2. They didn't recur in 3 isolated runs of those files (26 of 26 passed each time) or in 3 more full runs. The run's report was overwritten before I could read the errors, so this is an **unexplained flake cluster**, most likely machine load from other sessions.

**Demo step 2 wording:** main's demo mode now uses data-dynamo's dataset. Its reason reads "Only 2 of 8 planned sessions done in the last 14 days". That's the 14-day rule window: the latest week has 1 session, the week before has 1. The assertion is now `N of M planned` plus high risk and "in a row". This isn't a bug, but the on-screen number differs from §14's "falling to 1 session" wording.

### Fixes found while making the walk pass

- **Pose model timeouts.** Before the fix, one full run and one later run timed out on step 5: the page sat on "Starting camera and pose model…" for 90 s. Each camera test downloads about 21 MB (wasm and model) from the CDNs, and two workers did it at once.
  - New `tests/fixtures/pose-cache.ts` fetches each file once and serves it from `node_modules/.cache/arc-e2e-pose/`. After that: 3 of 3 runs were clean.
  - The `demo-video` project is now built only when named (`--project=demo-video`), using the env var `ARC_DEMO_VIDEO`, which worker processes inherit. Gating on the CLI args alone broke the workers ("project not found").
- **Scripted reps.** The R key listener attaches just after the live phase renders, so the first R press could be lost (seen on the teammate set). The first rep now retries until the count reads 1.
- **Verification shows on save.** The verified set appears in the log only after the day's log is saved: before that it's `pending` (on the phone). Step 5 saves the log as Done and asserts on the Logged screen. Step 6's set posts at once, because the session exists by then.

## Run 9 — 2026-12-18 (main @d95ad48 + §14 demo spec and `demo-video` project)

| Command                                     | Result                                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint` / `npm run typecheck`        | pass / pass                                                                                                                             |
| `npm test`                                  | 42 files · **454 passed, 0 failed, 2 todo**. No expected fails are left: backend flipped B1–B3 to `it` in 4836c99, and all of them pass |
| `npm run test:e2e` (1 full run, 3 projects) | **91 passed, 10 skipped, 0 failed** (3.2 min)                                                                                           |
| `npx playwright test --project=demo-video`  | 1 passed, 2 skipped (fixme). Video recorded: 1.0 MB `.webm`, about 26 s                                                                 |

Skipped, with reasons:

- 4 skips carried over from earlier runs: the request-body check ×2 (mock adapter), and the WebKit fake camera ×2
- demo step 5 ×3 projects and step 6 ×3: `test.fixme` until frontend's `?demo=1` mode lands. On WebKit they're also skipped, because the fake camera only exists in Chromium

### New

- `tests/e2e/demo.spec.ts`: the §14 walk on the mock adapter's sample data:
  - sample banner
  - high risk with the "1 of 8 planned" and "in a row" reasons, plus the "simple rules, not AI" line
  - accept "Try 2 a week"
  - location opt-in, save the gym, check in → confirmed, with a `cold` bonus in the breakdown and points above 10
  - join WNTR26 → Determination tab shows 4 rows, "(you)" and no private fields
- Steps 5 and 6 are written but `test.fixme`'d.
- New `demo-video` Playwright project: runs only `demo.spec.ts`, with Pixel 5 Chromium at 375×812, video `on`, slowMo 400 ms and the fake camera. Output goes to `test-results/demo-video/` (documented in `docs/test-plan.md`).

### Gaps filed to frontend-ui (§14 step 5)

- The log never shows whether a set was verified (`LogWorkout.tsx` lists only exercise, reps and method), so "the set fills in the log as verified" can't be shown or tested.
- The demo needs a `?demo=1` hook: rep counting that works with the fake camera, a passing face check, and a teammate face-mismatch path.

## Run 8 — 2026-12-18 (tests for review findings B1–B3)

New `tests/unit/handlers/review-fixes.test.ts`: black-box through the real sessions and groups handlers on one shared in-memory repo. While a bug is still present, its test is `it.fails`. That keeps the build green, and the test turns red as soon as the fix lands, so it has to be flipped to `it`. Every `it.fails` was probed as a plain `it` to confirm it fails on the bug assertion itself, not on setup.

| Test                                                       | main @e3b1d9b                  | `agent/backend` (with 3de162d)                                          |
| ---------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------- |
| B1 control: own passed check → verified                    | pass                           | pass                                                                    |
| B1 one faceCheckId on 3 sets → ≤ 1 verified                | expected fail (got 3)          | **fixed** → shows as a failure until flipped to `it`                    |
| B1 same faceCheckId in a later POST → not verified again   | expected fail (`[true, true]`) | expected fail (backend needs `WorkoutSet.faceCheckId` from data-dynamo) |
| B2 today → 201, yesterday → 201, tomorrow → 400            | pass                           | pass                                                                    |
| B2 2 days ago → 400                                        | expected fail (got 201)        | expected fail (waiting on the human)                                    |
| B3 control: verified sessions on 3 planned days → streak 3 | pass                           | pass                                                                    |
| B3 manual-only sessions → streak 0, consistency 0          | expected fail                  | expected fail (waiting on the human, per backend)                       |

On this branch: `npx vitest run tests/unit/handlers` → **7 passed, 4 expected fail, 0 failed**.

**Merge note:** when `agent/backend` @3de162d (or later) lands, flip `it.fails('reusing one faceCheckId on 3 sets …')` to `it`. It will fail on main until then, by design.

B4 is closed as won't-fix for now. Every function writes to the table (backend-api), so read-write is the narrowest grant at table level; leading-key IAM conditions would be later hardening.

## Run 7 — 2026-12-18 (main @e3b1d9b + `agent/qa` @7af4816)

| Command                              | Result                                                                                                                                                                                                                                                                                    |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                             | exit 0                                                                                                                                                                                                                                                                                    |
| `npm run lint` / `npm run typecheck` | pass / pass                                                                                                                                                                                                                                                                               |
| `npm test`                           | 40 files · **418 passed, 0 failed, 2 todo**                                                                                                                                                                                                                                               |
| `npm run test:e2e`, 5 full runs      | 4 runs: **88 passed, 4 skipped, 0 failed**. 1 run: 87 passed, 1 failed (an `expect(...).toEqual` deep-equality failure, not caught in detail). It didn't recur in 15 repeats of the suspect test (`live-set` "video never leaves") or 3 more full runs. Reported as an unexplained flake. |

Skipped, with reasons:

- request-body field check ×2: mock API adapter, no network calls
- live-set "pose model unavailable" and "video never leaves" on WebKit ×2: Chromium's fake camera device only

### Fixes and new tests

- **WebKit onboarding skips on main** (organizer's 79/5): `requireScreens()` still raced. `#root > *` matched the sample-data banner, which paints before the `/auth` redirect renders the form. It now waits for the ARC heading. 3 runs → 82 passed / 2 skipped (before Live set was added).
- `tests/e2e/live-set.spec.ts` (F10–F13, F16):
  - timer set → count by hand (+ correction) → save → shows under Log → Today's sets as "5 reps (timer"
  - camera denied → timer fallback, and the set saves
  - pose model unreachable (CDN blocked) → timer fallback, and the set saves
  - no non-GET request while the camera runs
- `denyCameraInPage()`: Chromium's `--use-fake-ui-for-media-stream` auto-accepts camera prompts, so a real denial has to be stubbed.
- **Not automatable here (now manual script M1/M2):** real rep counting and the verified badge. They need the MediaPipe model plus a recorded video of a real person, and Rekognition. Rep logic is unit-tested in `src/pose/*.test.ts`.
- `docs/test-plan.md` → new "Manual real-device scripts":
  - M1: rep accuracy, 10 reps × ≥ 3 people × exercise, pass bar 80 % exact for squats
  - M2: face cases — enrol, owner, other person, printed photo, video replay, second person, tracking lost, remove face
  - M3: iPhone Safari + Android

### /review-project of main @e3b1d9b (read-only)

| #   | Severity                  | Owner               | Finding                                                                                                                                                                                      |
| --- | ------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | medium                    | backend-api         | `amplify/functions/sessions/sessions.ts:72-76`: one passed face check (`faceCheckId`) verifies any number of sets. Spec §6.6 has one still frame per set.                                    |
| B2  | medium (spec question)    | backend-api / human | `sessions.ts:62` accepts any past date, so a missed planned day can be backfilled later and changes streak, consistency, risk and the leaderboard. Spec §6.1: no log by end of day = missed. |
| B3  | low (spec drift question) | backend-api / human | Leaderboard streak and consistency count unverified sessions (`shared/rules/insights.ts:41-56,143` → `groups.ts:60-61`). Spec §6.7 says "Only verified data counts".                         |
| B4  | low                       | backend-api         | `amplify/backend.ts:44-53`: every function gets read-write on the whole table, including any that only read.                                                                                 |
| F1  | nit                       | frontend-ui         | `src/screens/LiveSet.tsx`: duplicate `data-testid="live-timer"` (hidden camera overlay + timer).                                                                                             |
| L1  | info                      | —                   | `trackingIssue` (second person / tracking lost) is reported by the client, which is inherent to on-device pose. A modified client can omit it. Noted for the pitch's limits.                 |

Passed:

- userId comes only from the JWT (`_lib/http.ts` router), and non-members get 404.
- Zod strict on every input, with no stack traces in responses.
- No secrets, `.env*` or `amplify_outputs.json` committed.
- CORS is localhost + `ARC_ALLOWED_ORIGINS`.
- The server decides `verified`, `confirmed` and `points`.
- Leaderboard field whitelist.
- Check-in coordinates are discarded, and weather lookups are rounded to 0.01°.
- Consent is checked on the face and location routes, and withdrawing consent deletes the gym or the face.
- `DELETE /me` covers face, groups and records.
- Reduced motion; loading, empty and error states; timer/manual fallbacks.
- Pain → see a professional, with no shaming copy.
- Rep thresholds and the 2 s tracking-lost rule match the spec.

## Run 6 — 2026-12-18 (`agent/qa` rebased on main @7bcade5, all agent branches merged)

| Command                                     | Result                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm ci`                                    | exit 0                                                                                                                                                                                                 |
| `npm run lint`                              | pass, 0 warnings                                                                                                                                                                                       |
| `npm run typecheck` (now includes `tests/`) | pass                                                                                                                                                                                                   |
| `npm test`                                  | 38 files · **396 passed, 0 failed, 2 todo**                                                                                                                                                            |
| `npm run test:e2e`, 10 full runs            | 9 runs: **82 passed, 2 skipped, 0 failed**. 1 run: 81 passed, 1 failed (`toBeVisible` element not found), which didn't recur in 4 re-runs while I tried to catch it. Reported as an unexplained flake. |

### e2e determinism fixes

- **Root cause of varying skip/fail counts: port sharing.** `webServer.reuseExistingServer` was on, so when another session had a dev server on 5173 the suite silently tested that app (other checkouts' code), skipping or failing at random. The suite now uses its own port (`E2E_PORT`, default 5199) and never reuses a server: a busy port fails loudly. Two `playwright test` runs at once in the same checkout still clash, so don't overlap runs.
- **Gate race:** `requireScreens()` counted `auth-email` before React had rendered. It now waits for the first rendered element under `#root`.
- `workers: 2`; retries stay CI-only.
- WebKit keeps serving positions after `context.clearPermissions()`, so the "location denied" check-in test now stubs `getCurrentPosition` to return PERMISSION_DENIED (`denyGeolocationInPage`).

### New tests

- `tests/e2e/checkin.spec.ts` (F8/F9):
  - no opt-in → asks for setup and still offers a manual log
  - opt in → save gym → check in → result with distance, weather and points
  - permission denied → clear message and the manual-log offer
- `tests/e2e/groups.spec.ts` (F15):
  - empty state
  - join by code → 3 tabs × 4 rows, with no risk/reason/sleep/motivation/energy text, and the "face-verified" note
  - unknown code → error
  - create → 6-character invite code
  - leave → group gone
- `tests/e2e/settings.spec.ts` (F17):
  - delete all (behind a confirm) → back to auth
  - remove face (behind a confirm)
  - sign out
- `manual-log.spec.ts`: logging still works when face consent is skipped at setup (was fixme).
- `tests/unit/handlers/delete-me.test.ts` (§13): `DELETE /me` through the **real** profile handler + real DynamoDB repository (SDK mocked). It checks that the face is deleted, the caller leaves every group (member row deleted and memberCount decremented in each), and only `USER#u1` keys are batch-deleted. With no token: 401 and nothing deleted. The in-memory test repo doesn't model memberships on delete, so this goes through the real repo.
- Leaderboard four-field whitelist: already asserted by backend at `amplify/functions/groups/groups.test.ts:192` (the four fields plus derived `rank` and `isMe`, with no risk/sleep/motivation/energy/userId). The e2e above adds the UI-side check.

### Still skipped

- "request body never carries server-decided fields" ×2: the app runs on the mock API adapter (no network calls).

### Bugs filed

None this run.

## Run 5 — 2026-12-17 (`agent/backend` @07b6727, all §11 handlers)

| Command (throwaway worktree of `origin/agent/backend`, with QA `tests/` copied in) | Result                                      |
| ---------------------------------------------------------------------------------- | ------------------------------------------- |
| `npm ci`                                                                           | exit 0                                      |
| `npm run lint` / `npm run typecheck`                                               | pass / pass                                 |
| `npx vitest run tests/unit` (QA rule suites)                                       | 6 files · **86 passed, 0 failed, 2 todo**   |
| `npm test` (backend's own + QA suites)                                             | 28 files · **365 passed, 0 failed, 2 todo** |

- Bug 3 (move_day with a one-weekday plan) is verified fixed by 5575ae9.
- Quick look at backend's handler tests (I read the test names, not every assertion):
  - 401 is asserted across the route tests (14 places).
  - The leaderboard is members-only, with 404 for non-members.
  - `DELETE /me` removes the face and every record of the caller only.
  - Error bodies are checked for no stack traces.
  - The checkins, sessions and groups tests mention the server-decided fields.
- Not yet checked by QA: whether the leaderboard test asserts the exact field whitelist, and whether `DELETE /me` removes every group membership. Both are next.
- Open-question todos (2) unchanged.

## Run 4 — 2026-12-17 (rule suites vs `agent/backend` @1ca3eab, after fixes)

`agent/qa-rules` is rebased on main @2a5190b. Changes:

- The "older run of 3 misses" case is back to an OPEN QUESTION todo, as the organizer asked.
- New suggestion tests: "Spain" / "painful" / "injured", and `move_day` vs `lower_target` with `completedPlannedDates` (backend 8162d96).

Run in a throwaway worktree of `origin/agent/backend` @1ca3eab:

| Command                          | Result                                    |
| -------------------------------- | ----------------------------------------- |
| `npm ci`                         | **exit 0** → bug 2 verified fixed         |
| `npx tsc -p tests/tsconfig.json` | pass                                      |
| `npx vitest run tests/unit`      | 6 files · **85 passed, 1 failed, 2 todo** |

- Bug 1 (pain regex) verified fixed: the "painting" test now passes.
- New failure, bug 3, filed to backend-api: `pickSuggestion` with a Monday-only plan and 2 of 3 Mondays missed returns `null`. Expected `move_day` (spec §6.2). The "other weekdays ≥ 50 % kept" check can't pass when there are no other weekdays, and `lower_target` is blocked by weeklyGoal 1, so the user gets no suggestion at all. Test: `tests/unit/rules/suggestion.test.ts`, "Monday-only plan…".
- Todos (2): weather down at 7 am, and the older run of 3 misses. Both are open questions with the human.

## Run 3 — 2026-12-17 (rule boundary suites vs `agent/backend` @0be118e)

The `it.todo` rule tests are now real tests:

- `tests/unit/rules/{risk,streak,checkin,score}.test.ts`
- new `suggestion.test.ts` (§6.2 priority order)
- `days.ts` pattern helper

They import `shared/rules/*`, which is only on `agent/backend`, so they live on branch **`agent/qa-rules`** (on top of `agent/qa`). Merge it after `agent/backend`. `agent/qa` itself stays green on main.

Run in a throwaway worktree of `origin/agent/backend` with `tests/` copied in:

| Command                                      | Result                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                     | **fails**: `EUSAGE`, "lock file's zod@3.24.2 does not satisfy zod@3.25.17", "Missing: @opentelemetry/core@2.0.0 from lock file" → bug 2 |
| `npm install` (scratch copy only, discarded) | exit 0                                                                                                                                  |
| `npx tsc -p tests/tsconfig.json`             | pass                                                                                                                                    |
| `npx vitest run tests/unit`                  | 6 files · **78 passed, 1 failed, 1 todo**                                                                                               |

Failure, `tests/unit/rules/suggestion.test.ts:72`:
`pickSuggestion({ latestReason: 'no time, was painting the flat', … })` → expected `shorter_workout`, got `see_professional`.

### Bugs filed (to backend-api)

1. `shared/rules/suggestion.ts`, `PAIN = /pain|injur/i`, matches any word containing "pain" (painting, Spain), which overrides the real suggestion. Spec §6.2 overrides only for a pain/injury reason.
2. `npm ci` fails on `agent/backend`: `package.json` and `package-lock.json` are out of sync. Also flagged to the organizer, who owns deps.

### Open questions (sent to organizer)

- §6.1 "3 planned sessions missed in a row": backend counts only the most recent run. `risk.test.ts` pins that behaviour ("older run of 3 … does not fire") until the human decides.
- §6.5 weather down at 7 am: 10 or 15. Backend isolated it in `earlyBonusWhenWeatherUnknown` (default true = 15). Both flag values are tested; the default stays a todo.

### Coverage notes

- §13 risk boundaries 49/50/74/75 %: covered by 6/14, 7/14, 7/10 and 3/4, each with its stats pinned. Exact 49 % / 74 % can't be made from ≤ 14 planned days.
- "Done and shorter both count" is not testable at the rule layer (input is a `completed` boolean). It moves to the `POST /sessions` → insights handler tests.

## Run 2 — 2026-12-17 (rebased on `main` @0185dc5, frontend phase 1 merged)

| Command                          | Result                                                                                                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                         | exit 0 (main added `react-router`)                                                                                                                                                                                |
| `npm run lint`                   | pass (exit 0); 3 warnings, all in frontend code: `react(only-export-components)` in `src/auth/auth.tsx:17` and `src/components/AsyncView.tsx:6`, `react(set-state-in-effect)` in `src/components/AsyncView.tsx:9` |
| `npm run typecheck`              | pass (exit 0)                                                                                                                                                                                                     |
| `npx tsc -p tests/tsconfig.json` | pass (exit 0)                                                                                                                                                                                                     |
| `npm test`                       | 3 files passed, 4 skipped · **14 passed, 51 todo, 0 failed**                                                                                                                                                      |
| `npm run test:e2e`               | **56 passed, 6 skipped, 0 failed** (28 / 3 per project)                                                                                                                                                           |

- Onboarding and manual-log specs now run on main without edits: `requireScreens()` lifted the skip by itself.
- New `tests/e2e/home.spec.ts` (9 tests × 2 projects, all pass):
  - loading resolves to a risk level with reasons
  - the "simple rules … not AI" label
  - streak and score are whole numbers
  - sample data is labelled
  - sample user is high risk with the misses named and one suggestion
  - accept and reject each give a final answer (buttons gone)
  - Home links to log and check-in
  - no sideways scroll
- The first run of the accept/reject tests skipped silently: the test counted the suggestion before the 300 ms mock load had finished. It now waits for the loaded content, and all 4 runs pass. It was a test bug, not a product bug.
- Still skipped, for the same reasons as Run 1: consent skip ×2, face-consent-denied log ×2, request-body field check ×2 (mock adapter).
- Bugs filed: none. The lint warnings are noted for frontend-ui (low priority, no user-visible effect).
- The weather-down + before-8 am score question is still open with the human.

## Run 1 — 2026-12-17 (QA phase 1)

Branch `agent/qa`, base `main` @28f0c0d (shell only: `src/App.tsx` placeholder). Windows 11, Node via npm scripts. All results below are from commands run in this phase.

### Setup

| Step                                     | Result                                                                                                                                                                                                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx playwright install chromium webkit` | OK (exit 0). Both browsers installed.                                                                                                                                                                                                                 |
| `npm ci` in this worktree                | Needed: the shared `node_modules` was missing `whatwg-url`, so `src/App.test.tsx` (jsdom) failed to start with `Cannot find module 'whatwg-url/webidl2js-wrapper'`. A clean `npm ci` fixed it; no lockfile change. Environment issue, not a code bug. |

### Results on `agent/qa`

| Command                          | Result                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`                   | pass (exit 0, no findings)                                                                                                               |
| `npm run typecheck`              | pass (exit 0)                                                                                                                            |
| `npx tsc -p tests/tsconfig.json` | pass (exit 0) — tests aren't in the root `tsc -b` yet, see Limitations                                                                   |
| `npm test`                       | 2 files passed, 4 skipped · **6 passed, 51 todo, 0 failed**                                                                              |
| `npm run test:e2e`               | **2 passed, 42 skipped, 0 failed** (smoke on mobile-chromium + mobile-webkit; the rest self-skip because this branch has only the shell) |

The 6 passing unit tests: `src/App.test.tsx` (1, pre-existing) and `tests/unit/fixtures.test.ts` (5: geolocation fixtures are 149 / 151 / 0 / 0 m from the gym by an independent haversine; weather fixtures cover each band edge).

The 51 todos are the §13 rule boundaries in `tests/unit/rules/{risk,streak,checkin,score}.test.ts`, written with the exact expected values. They wait on `shared/rules/*` (backend-api, Day 2; signatures agreed by message).

### Same e2e specs against `origin/agent/frontend` @195285b

Run in a throwaway worktree with this branch's `tests/` + `playwright.config.ts` copied in.

| Project                               | Passed | Skipped (fixme) | Failed |
| ------------------------------------- | ------ | --------------- | ------ |
| mobile-chromium (375×812)             | 19     | 3               | 0      |
| mobile-webkit (iPhone 12 UA, 375×812) | 19     | 3               | 0      |
| **Total**                             | **38** | **6**           | **0**  |

Covered: smoke; onboarding happy path, weekly goal > training days rejected, daily goal 0/31 rejected and 1/30 accepted; manual log done/shorter/skipped saved, no status → error, sleep 14.5 / −1 / 7.3 rejected and 0 / 14 accepted, pain/injury shows see-a-professional advice; manual log with camera denied and with location denied.

Skipped, with reasons:

- consent skip + face-consent-denied log (×2 projects): consent screen not built yet.
- request body never carries `verified/confirmed/points/riskLevel/faceId/userId` (×2): the app runs on the mock API adapter, which makes no network calls. Runs once `VITE_API_URL` points at a backend.

First WebKit run failed 10 tests at `locator.check({ force: true })` on the sr-only status radios ("Clicking the checkbox did not change its state"). That was the test forcing a click on a 1-px hidden input; the specs now tap the visible label (what a user does) and assert the radio is checked. Not a product bug.

### Bugs filed

None this run. No product defects found in the screens tested.

### Open questions (sent to organizer)

- §6.5: with the weather service down, is a 7 am check-in worth 10 (spec: "award the base 10 points") or 15 (backend plan: +5 before 8 am still applies)? `score.test.ts` has this as an OPEN QUESTION todo.

### Limitations

- `tests/**` and `playwright.config.ts` aren't in the root `tsc -b` (tsconfig.app.json includes only `src`, `shared`). `tests/tsconfig.json` exists; the organizer needs to add `{ "path": "./tests" }` to the root `tsconfig.json` references so `npm run typecheck` covers them.
- 49 % and 74 % can't be produced exactly from ≤ 14 planned days; the window cases use the nearest ratios (6/14, 7/14, 7/10, 3/4), plus exact 0.49/0.50/0.74/0.75 if backend exposes a percentage-level helper.
- No handler tests yet (handlers not merged). No AWS, so F1 real auth, F9 live weather, F14 Rekognition are untested.
- Manual checks (rep accuracy, face spoofing, real iPhone Safari) not done; they need the camera and face features.
