# ARC test plan

Owner: qa-tester. Source: `docs/ARC_Final_Project.md` §3 (F1–F18) and §13. Updated each phase.

E2E specs gate themselves with `requireScreens()` (tests/fixtures/app.ts): they show as skipped on a build without the auth screen and run once frontend-ui's screens are merged.

Status values: `planned` (not written yet), `automated` (runs and asserts), `todo` (written as `it.todo`/`test.fixme` with the spec values; waits on product code), `manual` (real device / human), `blocked: <why>`.

Test types: **unit** = Vitest on `shared/rules/` · **handler** = Vitest on Lambda handlers with mocked AWS SDK · **e2e** = Playwright, 375×812 · **manual** = real phone.

## Functional requirements

| ID  | Requirement                                                          | Test(s)                                                                                                                                                                                                                                                         | Type               | Product owner                         | Status                                                                                                              |
| --- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| F1  | Sign-up and login                                                    | Unauthenticated user sees login; after login lands on onboarding/home. Every handler: no token → 401                                                                                                                                                            | e2e, handler       | frontend-ui, backend-api              | blocked: no Cognito/AWS credentials yet; handlers don't exist                                                       |
| F2  | Profile, training days, weekly + daily goals                         | `tests/e2e/onboarding.spec.ts` (happy path, weeklyGoal > days rejected, dailyGoal 1–30). Handler: `PUT /profile`, `PUT /goals` Zod ranges, unknown keys rejected                                                                                                | e2e, handler       | frontend-ui, backend-api              | e2e automated (passes on agent/frontend @195285b; consent-skip fixme); handler planned                              |
| F3  | Log session done/shorter/skipped + energy, motivation, sleep, reason | `tests/e2e/manual-log.spec.ts` (each status saves; energy/motivation 1–5; sleep 0–14; reason ≤ 200). Handler: `POST /sessions` 400 on out-of-range, rejects `verified`/`userId` in body                                                                         | e2e, handler       | frontend-ui, backend-api              | e2e automated (passes on agent/frontend @195285b; request-body check fixme on mock adapter); handler planned        |
| F4  | Attendance, completion, misses in a row, streak                      | `tests/unit/rules/streak.test.ts`, `risk.test.ts` (completion + misses in a row)                                                                                                                                                                                | unit               | backend-api                           | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend                                     |
| F5  | Low / moderate / high risk with reasons                              | `tests/unit/rules/risk.test.ts` (49/50/74/75 %, 3 misses, motivation trend, < 14 days → insufficient_data, reasons non-empty). e2e: Home shows risk + reasons                                                                                                   | unit, e2e          | backend-api, frontend-ui              | e2e automated (`tests/e2e/home.spec.ts`); unit todo                                                                 |
| F6  | One suggestion; accept/reject                                        | unit: suggestion priority order + pain → see_professional. Handler: `POST /suggestions/{id}/response` terminal once answered; accepting `lower_target` appends a Goal. e2e: accept/reject on Home                                                               | unit, handler, e2e | backend-api, frontend-ui              | e2e automated (`tests/e2e/home.spec.ts`); unit automated on `agent/qa-rules`; handler planned                       |
| F7  | Progress: 6 weeks consistency, reps, best sets                       | e2e: Progress chart renders with seeded user; loading/empty/error states                                                                                                                                                                                        | e2e                | frontend-ui                           | planned                                                                                                             |
| F8  | Save gym; check-in inside radius confirmed                           | `tests/unit/rules/checkin.test.ts` (149 m pass, 151 m fail, accuracy ≥ 100 m fail, once per day). e2e with `tests/fixtures/geolocation.ts`                                                                                                                      | unit, e2e          | backend-api, frontend-ui              | unit automated; e2e automated (`tests/e2e/checkin.spec.ts`)                                                         |
| F9  | Weather recorded; Determination points                               | `tests/unit/rules/score.test.ts` (each band, 8 am, rain, weather down, weekly cap). Handler: `POST /checkins` with `tests/fixtures/weather.ts`; client-sent `points`/`confirmed` ignored                                                                        | unit, handler      | backend-api                           | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend                                     |
| F10 | Camera counts squats; user can correct                               | manual: 10 reps × several people, note exact-count rate. e2e: camera denied → timer/manual fallback                                                                                                                                                             | manual, e2e        | frontend-ui                           | manual + planned                                                                                                    |
| F11 | Push-ups and curls                                                   | manual: 10 reps × several people                                                                                                                                                                                                                                | manual             | frontend-ui                           | manual                                                                                                              |
| F12 | Animation grows per rep, resets after pause                          | unit on the rep-run state machine (< 4 s grows, ≥ 4 s fades) once frontend exposes it; visual check manual                                                                                                                                                      | unit, manual       | frontend-ui                           | planned                                                                                                             |
| F13 | Finished camera set added to today's log                             | e2e with a stubbed pose source (needs a frontend test hook)                                                                                                                                                                                                     | e2e                | frontend-ui                           | blocked: needs a pose-source injection hook from frontend-ui                                                        |
| F14 | Face check; set verified / unverified                                | Handler: `POST /face/verify` similarity ≥ 95 pass, other faceId fail, no consent → 403 `consent_required`, failure never blocks save. Manual: owner passes, other person fails, printed photo / phone video fails liveness, second person walks in → unverified | handler, manual    | backend-api                           | planned / manual                                                                                                    |
| F15 | Groups by invite code + leaderboard                                  | Handler: join by code, cap 20, non-member → 403/404, response fields exactly {displayName, streak, consistencyPct, determinationScore}. e2e: leaderboard UI never shows risk/reasons/sleep/motivation                                                           | handler, e2e       | backend-api, frontend-ui              | handler automated (backend `groups.test.ts`); e2e automated (`tests/e2e/groups.spec.ts`)                            |
| F16 | Set timer records duration and rest                                  | e2e: start/stop set, rest time saved on the logged set                                                                                                                                                                                                          | e2e                | frontend-ui                           | planned                                                                                                             |
| F17 | Delete data incl. face                                               | Handler: `DELETE /me` calls `DeleteFaces`, removes every GroupMember row and all user records (mocked SDK). e2e: Settings → delete → back to sign-up                                                                                                            | handler, e2e       | backend-api, data-dynamo, frontend-ui | handler automated (`tests/unit/handlers/delete-me.test.ts` + backend); e2e automated (`tests/e2e/settings.spec.ts`) |
| F18 | Save clip on device                                                  | manual: record and download on Android Chrome + iPhone Safari                                                                                                                                                                                                   | manual             | frontend-ui                           | manual (Could; first to cut)                                                                                        |

## §13 checks

| §13 check                                                            | Test                                                                                 | Type          | Status                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------- |
| Risk boundaries 49 %, 50 %, 74 %, 75 %, 3 misses in a row            | `tests/unit/rules/risk.test.ts`                                                      | unit          | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend |
| Rest days never misses, never break streak                           | `risk.test.ts` + `streak.test.ts`                                                    | unit          | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend |
| Check-in at 149 m / 151 m / accuracy worse than 100 m                | `tests/unit/rules/checkin.test.ts` + `tests/fixtures/geolocation.ts`                 | unit, e2e     | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend |
| Score at each band, before/after 8 am, weather down, past weekly cap | `tests/unit/rules/score.test.ts` + `tests/fixtures/weather.ts`                       | unit, handler | unit automated on `agent/qa-rules` (78 pass, 1 bug) — merge after agent/backend |
| 10 reps of each exercise, several people                             | `docs/test-report.md` manual table                                                   | manual        | planned (day 3)                                                                 |
| Face: owner passes, other fails, photo/video fails liveness          | manual script in test-report                                                         | manual        | blocked: no AWS/Rekognition yet                                                 |
| Second person in frame → set unverified                              | manual; unit on pose tracker if frontend exposes the 2-person rule                   | manual, unit  | planned                                                                         |
| Leaderboard never shows risk, reasons, sleep, motivation             | handler response-shape assertion + e2e DOM text check                                | handler, e2e  | automated (backend `groups.test.ts:192` + `tests/e2e/groups.spec.ts`)           |
| `DELETE /me` removes face + all group memberships                    | handler test with mocked Rekognition + DynamoDB                                      | handler       | automated (`tests/unit/handlers/delete-me.test.ts`)                             |
| Deny camera, location, face consent in turn → manual log still works | `tests/e2e/manual-log.spec.ts` (permission-denied describe block)                    | e2e           | automated: camera, location, face consent skipped                               |
| Ordinary phone incl. iPhone Safari                                   | Playwright `mobile-webkit` project (iPhone 12 UA, 375×812) + manual on a real iPhone | e2e, manual   | WebKit automated; real device manual                                            |

## Cross-cutting checks (CLAUDE.md)

| Check                                                                                                            | Type                            | Status  |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------- |
| Every route: no token → 401; bad input → 400; other user's data → 403/404                                        | handler                         | planned |
| Client never sends `verified`, `confirmed`, `points`, `riskLevel`, `faceId`, `userId` (network assertion in e2e) | e2e                             | planned |
| No stack traces in error bodies                                                                                  | handler                         | planned |
| Every data view has loading / empty / error states                                                               | e2e                             | planned |
| `prefers-reduced-motion` respected                                                                               | e2e (`reducedMotion: 'reduce'`) | planned |

## §14 demo and backup video

`tests/e2e/demo.spec.ts` walks spec §14 in two tests. Both run in `npm run test:e2e` as regression checks.

| Test                                           | Steps                                                                                                                                                                                                                                                                                                                                                                                              | Status                                                                                                                              |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `demo mode walk, steps 1–7 (the backup video)` | Uses `/?demo=1` ("Sample: Arjun"): 1 sample label · 2 high risk + reasons · 3 accept "Try 2 a week" · 4 cold check-in, +30 with a cold bonus · 5 liveness auto-passes, R key ×3 to reach the target, save the log → set `data-verified="true"` · 6 tick `demo-teammate` → face badge fails, the set row is unverified with "didn’t match" · 7 sample group leaderboard (4 rows, no private fields) | Passes on main + `agent/frontend` (f772ed2). Self-fixmes on a build without demo mode. Steps 5–6 run only on Chromium (fake camera) |
| `mock adapter (no demo mode), steps 1–4 and 7` | Normal mock sign-in, location opt-in, gym save, join WNTR26                                                                                                                                                                                                                                                                                                                                        | Passes                                                                                                                              |

**Record the backup video (§14 step 8):** run `npx playwright test --project=demo-video`.

- The `demo-video` project exists only when named this way. The full suite leaves it out: it took 2 CDN pose-model loads at once and timed out once.
- It uses Pixel 5 Chromium at 375×812, with video on, slowMo 400 ms and the fake camera.
- It needs network access the first time, to fetch the pose model. `tests/fixtures/pose-cache.ts` then keeps the model and wasm in `node_modules/.cache/arc-e2e-pose/`.

**Where it lands:** `test-results/demo-video/<test folder>/video.webm`.

- The backup video is the folder whose name contains `demo-mo…steps-1–7-the-backup-video`. It's about 3 MB and around 45 s long.
- `test-results/` is gitignored and wiped on every Playwright run, so copy the file somewhere safe first.

## Manual real-device scripts

These need a real phone, real people and (for M2) AWS Rekognition. Run them on the deployed dev sandbox over HTTPS, never production. Record every result in `docs/test-report.md` with the date, device, browser and tester initials. Never record names, faces or video. Every participant gives verbal consent first and can stop at any time. Nobody does reps through pain.

### M1 — Rep counting accuracy (F10, F11, §13)

Setup: phone on a stand at hip height, 2–3 m away, side-on, whole body in view, good light. Live set → pick the exercise → target 10 → Start with camera. Face check off, unless running M2.

| Step | Do                                                                              | Record                                                           |
| ---- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1    | Each person does exactly 10 reps at a normal pace, counted aloud by an observer | the count on screen (`rep-count`)                                |
| 2    | Repeat once fast and once slow                                                  | both counts                                                      |
| 3    | Repeat with the phone at about 45° instead of side-on                           | the count (expected to be worse; this tells users how to set up) |

- People: at least 3 per exercise, with different heights and clothing (loose vs fitted).
- Exercises: squat (Must), push-up and curl (Should).
- Report per exercise: the number of sets counted exactly right out of the sets done, and the largest error.
- Pass bar: squats exact in ≥ 80 % of normal-pace sets. Below that, file a frontend-ui bug with the angle data.
- Also check:
  - the fire grows when reps come less than 4 s apart, and fades after a pause of 4 s or more
  - the target rep flares gently, with no flashing, shaking or sound
  - with _Reduce motion_ on, the animation is calm
  - Finish → Save → the set appears under Log workout → Today's sets (F13)

### M2 — Face verification (F14, §13). Needs Rekognition on the dev sandbox.

| #   | Case                   | Steps                                                                                | Expected                                                                                                               |
| --- | ---------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| 2a  | Enrol                  | Setup → face opt-in → enrol (liveness)                                               | Enrolled. Settings shows Remove my face. No image is stored: only the faceId, checked by backend-api in the collection |
| 2b  | Owner passes           | Owner starts a camera set                                                            | Badge "Face matched". The saved set is verified                                                                        |
| 2c  | Other person           | A second consenting person starts a camera set on the owner's phone                  | Badge says unverified (face_mismatch). The set still saves and the workout is not blocked                              |
| 2d  | Printed photo          | Hold a printed photo of the owner (owner's consent) up to the camera during liveness | Liveness fails (liveness_failed). Set unverified, not blocked                                                          |
| 2e  | Video on another phone | Play a video of the owner (owner's consent) to the camera during liveness            | Liveness fails. Set unverified                                                                                         |
| 2f  | Second person walks in | Owner verified, mid-set a second person walks into frame                             | The set saves as unverified (second_person)                                                                            |
| 2g  | Tracking lost          | Owner steps out of frame for more than 2 s mid-set                                   | The set saves as unverified (tracking_lost)                                                                            |
| 2h  | Remove face            | Settings → Remove my face → confirm                                                  | The next camera set shows unverified (no_face_enrolled). backend-api confirms the faceId is gone from the collection   |

Leaderboard follow-up: after 2b and 2c, the teammate's Determination Score on the leaderboard counts only verified days (spec §14 demo).

### M3 — iPhone Safari (and an ordinary Android) (§13)

On iPhone Safari (latest iOS) and one mid-range Android with Chrome:

1. Sign up → onboarding → setup: the location prompt appears only after tapping "I'm at my gym now". Allow it.
2. Check in at the gym → result with distance, weather and points. Repeat about 200 m away → not confirmed (outside_radius).
3. Settings → Safari site settings → deny location → check in → clear message, and manual logging still works.
4. Live set → camera prompt → allow → reps count. Then deny the camera → falls back to the timer.
5. Face enrolment liveness completes on iPhone (front camera, Safari).
6. Clip save (F18, Could): record and save to the phone's photos/files, if built.
7. Layout at the phone's real width: no sideways scroll, buttons at least 44 px, text readable in sunlight. Reduce Motion is respected.
8. Settings → Delete all data → back to sign-up. Logging in again finds no data.
