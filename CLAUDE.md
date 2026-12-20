# ARC — project rules (read first)

**ARC** is a mobile-first web app that spots when a gym routine is slipping and suggests one manageable fix. It also counts reps live with the phone camera, confirms gym visits by location, rewards cold-weather attendance (Winter Determination Score), and logs only camera-counted sets, which keeps a friends' leaderboard fair.
Tagline: *Don't just start your Winter Arc. Finish it.* Built for Amazon Winter Hacks (4 days).

- **Spec (source of truth):** `docs/ARC_Final_Project.md`. If code and spec disagree, the spec wins; if the spec is unclear, ask the human. Don't guess.
- **Domain rules:** load the `arc-domain` skill (`.claude/skills/arc-domain/SKILL.md`) before touching risk, streak, score, check-in, verification or leaderboard logic.
- **API contract:** `docs/api-contract.md` (owned by backend-api).
- **Shared types:** `shared/types.ts` (owned by data-dynamo).

## Stack

**Primary:** TypeScript 7 (strict) everywhere · React 19 + Vite 8 · Tailwind CSS v4 (`@tailwindcss/vite`) · AWS Amplify Gen 2 (backend defined in TypeScript under `amplify/`) · AWS Lambda (Node.js, TypeScript) · Amazon API Gateway HTTP API with Cognito JWT authoriser · Amazon DynamoDB · Amazon Cognito (user pool + identity pool).

**Secondary / tools:**
- Recharts (charts)
- MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`, `numPoses: 2`) on-device
- HTML Canvas particle effect
- MediaRecorder
- Browser Geolocation API
- Open-Meteo API (weather, no key)
- Zod (validation)
- AWS SDK v3

**Test / quality:**
- Vitest (unit + API handler tests)
- Playwright (UI / e2e, mobile viewport)
- oxlint + Prettier
- `tsc --noEmit`

**Package manager:** npm, single root `package.json` (Amplify Gen 2 layout).

## Repo layout & ownership

| Path | Owner agent |
|---|---|
| `src/` (React app, pose/AR, canvas, UI) | frontend-ui |
| `amplify/auth`, `amplify/functions/*` (handlers), `amplify/backend.ts` (API, IAM), `shared/rules/`, `docs/api-contract.md` | backend-api |
| `amplify/data` / DynamoDB table defs, `amplify/functions/_lib/db/` (repositories), `shared/types.ts`, `scripts/seed*`, `docs/data-model.md` | data-dynamo |
| `tests/e2e/`, `tests/fixtures/`, `docs/test-report.md`, `playwright.config.ts` | qa-tester |
| `CLAUDE.md`, `.claude/`, `.mcp.json`, `package.json` deps, merges to `main` | organizer (lead session) |

Need a change in someone else's area? Message that agent's session (or the organizer) with the exact change. Don't edit their files.

## Principles

1. **Plan before coding.** Write a short plan in your report, then build. Agents move through the phases continuously **without waiting for approval**; the human reviews via reports and GitHub.
2. **Small, reviewable phases.** One feature or slice at a time. Never generate the whole app in one go.
3. **AI writes code; the human reviews it.**
4. **After every phase**, report:
   - a summary
   - the files changed
   - the checks you ran (`npm run lint`, `npm run typecheck`, `npm test`, plus e2e where relevant)
   - the **real** results, pasting failures
   - the limitations
5. **Never invent test results.** Never say "tests pass" without running them in this phase. Never skip a requirement silently; list it as not done.
6. **Rules are transparent, not "AI".** The AI part is the on-device pose model. Risk, streak and score are rules, and the UI and pitch say so.

## Git & delivery

- Remote: GitHub `LakshmiKanthan07/arc-winter-arc` (private). `main` is always green.
- Each agent works on its own branch (`agent/frontend`, `agent/backend`, `agent/data`, `agent/qa`) in its own worktree.
- **Commit small and often.** Commit and push your branch after every finished feature, screen, endpoint, rule set or fix, not only at the end of a phase. Each push happens **only after** lint, typecheck and tests pass. Use Conventional Commits (`feat(frontend): …`).
- **AWS deployment comes last** (after Testing and Security). Until then, build against mocks and unit tests; don't block on AWS credentials.
- The organizer verifies, merges into `main`, pushes, and tells the human what landed.
- Never force-push `main`. Never commit `.env*`, `amplify_outputs.json`, credentials or photos of people.

## Business rules (summary — full detail in the `arc-domain` skill)

- **Ownership:** every record is scoped to `userId` from the Cognito token. Never take `userId` from the request body or path. Group data is visible only to its members.
- **Sessions:**
  - `status ∈ {done, shorter, skipped}`; `done` and `shorter` both count as completed.
  - Only sets counted by the camera can be logged (`method: camera`). Old `timer`/`manual` records stay readable.
  - `done`/`shorter` need at least one camera set that day. Planned sets are never prefilled as done. `skipped` can always be logged.
- **Planned rest days** are never misses and never break a streak. A planned day with no log by the end of the day (user's timezone) is a miss.
- **Goals** are append-only history (`effectiveFrom`). A new goal never rewrites past weeks.
- **The server decides** `verified`, `confirmed` and `points`. The client never sends them.
- **Determination points** are capped at the weekly goal's count of check-ins per week. Only check-ins with a camera-verified set that day count for the leaderboard.
- **Leaderboard** exposes only displayName, streak, consistency % and Determination Score. Never risk, reasons, sleep, motivation or logs.
- **No face recognition** (removed 2026-12-20): no face or biometric code, data or permissions. A set with a second person, or with tracking lost before a later rep, is saved as `unverified` with the reason.
- **Location** is read only on tap. Store distance + result, never a location history.
- **Consent:** location needs a separate, explicit opt-in (DPDP Act 2023). `DELETE /me` removes group memberships and all records.
- **Safety & tone:**
  - No medical advice, no shaming, no pushing extra reps or training through pain.
  - A reason of pain/injury → advise seeing a qualified professional.

## Code rules

**Frontend**
- Strict TS; no `any` without a comment.
- Every data view has **loading, empty and error** states.
- Mobile-first (test at 375×812).
- Respect `prefers-reduced-motion`; no sound, flashing or shake in animations.
- Camera or pose failure: say so plainly and offer another try. Location failure never blocks a workout.
- Video frames never leave the device.
- Style tokens:
  - dark theme: canvas `#101214`, surface `#1B1F22`, primary `#C7FF3D` (actions), secondary `#FF6B35` (achievements/fire/warnings), ink `#F5F5F0`, muted `#92999B`, line `#303538`
  - Barlow Condensed (headings), Barlow (text)

**Backend**
- One Lambda per route group.
- Validate every input with Zod at the handler boundary.
- Return `{ error: { code, message } }` with correct status codes. **No stack traces** in responses.
- Log with no PII and no image data.
- Least-privilege IAM per function.
- Pure rule logic lives in `shared/rules/` with unit tests; handlers stay thin.

**Database (DynamoDB)**
- Schema changes go through code (Amplify/CDK), never console edits.
- Document every table, key and GSI in `docs/data-model.md`.
- Every query is keyed by `userId` (or by `groupId` after a membership check).
- No scans on hot paths.
- Use parameterised SDK expressions; never build expressions from raw user strings.

**Testing**
- Unit tests for every rule (boundaries from spec §13).
- Handler tests for every endpoint: auth missing → 401, bad input → 400, other user's data → 403/404.
- Playwright e2e for the core flows on a mobile viewport.
- No real AWS calls in unit tests; mock the SDK.

## Security

- Secrets and config only from environment variables / Amplify secrets. Nothing hardcoded; `.env*` is gitignored.
- Cognito JWT authoriser on every route.
- CORS restricted to the Amplify domain and localhost in dev.
- HTTPS everywhere; camera and location require it.
- Never connect any tool or MCP to production data.

## Definition of done (per phase/feature)

- [ ] Meets the spec requirement IDs it claims (list them)
- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass (output pasted); e2e run where UI changed
- [ ] Security checklist above reviewed for the change
- [ ] Docs updated (api-contract / data-model / README as relevant)
- [ ] Demo path verified manually or via Playwright, with what was and wasn't verified stated
- [ ] Branch pushed; the organizer has been told

## Commands

- `npm run dev` — local Vite (HTTPS)
- `npm run lint`
- `npm run typecheck`
- `npm test` — Vitest
- `npm run test:e2e` — Playwright
- `npm run build`
- `npx ampx sandbox` — personal AWS dev backend (needs AWS credentials)
- `npm run fix-lock` — **run after every `npm install`** that adds or changes a dependency, then check `npm ci` passes (npm rewrites bundled Amplify deps in the lockfile otherwise)

Slash commands: `/test-project`, `/build-project`, `/review-project`, `/deploy-dev`, `/push-phase`.
