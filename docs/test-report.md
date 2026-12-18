# ARC test report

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
