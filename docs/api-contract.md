# ARC API contract

Owner: backend-api. Source: spec §11 (`docs/ARC_Final_Project.md`). If this file and the spec disagree, the spec wins — tell backend-api.

Each route says **Day 1** / **Implemented** when built on `agent/backend`; a day in brackets means the shape is agreed and the handler is still to come.

## Conventions

- **Base URL:** the HTTP API URL from `amplify_outputs.json` → `custom.API.arcApi.endpoint` (no trailing slash).
- **Auth:** every route needs `Authorization: Bearer <Cognito ID token>`. API Gateway's JWT authoriser rejects missing/invalid tokens with `401` _before_ the Lambda runs (that body is API Gateway's `{"message":"Unauthorized"}`, not our error shape). The user ID is always the token `sub`; it is never read from the body, path or query.
- **Accounts (Cognito, pinned in `amplify/backend.ts`, asserted by `amplify/backend.synth.test.ts`):** passwords need 8+ characters with an uppercase letter, a lowercase letter, a number and a symbol, the same rule as the sign-up form (`src/forms` `newPasswordSchema`), enforced by Cognito itself, not only the form. The app client has `PreventUserExistenceErrors: ENABLED`, so sign-in and password-reset answers don't reveal whether an email has an account.
- **JSON:** request and response bodies are `application/json`. Bodies are validated with Zod; **unknown keys are rejected** (`400 validation_failed`). That includes server-computed fields: sending `userId`, `verified`, `unverifiedReason`, `confirmed`, `points`, `riskLevel`, `faceId` or `livenessPassed` is a `400`.
- **Dates:** `YYYY-MM-DD` in the user's own timezone (from the profile). Timestamps: ISO 8601 UTC (`2026-12-17T06:41:00.000Z`).
- **CORS:** allowed origins are the Amplify Hosting domain and `https://localhost:5173` / `http://localhost:5173` in dev.
- **Errors:** always

  ```json
  {
    "error": {
      "code": "validation_failed",
      "message": "energy: Too big: expected number to be <=5"
    }
  }
  ```

  No stack traces, no internal detail.

### Error codes

| Status | `code`              | When                                                                                     |
| ------ | ------------------- | ---------------------------------------------------------------------------------------- |
| 400    | `invalid_json`      | Body isn't valid JSON                                                                    |
| 400    | `validation_failed` | Body/query fails the schema (message names the first bad field)                          |
| 400    | `date_out_of_range` | `POST /sessions` for a date older than yesterday (user's timezone)                       |
| 401    | `unauthorized`      | No `sub` claim reached the Lambda (defence in depth; normally API Gateway answers first) |
| 403    | `consent_required`  | Location or face route without the matching consent flag                                 |
| 404    | `not_found`         | Record doesn't exist **or belongs to someone else** (we never say which)                 |
| 404    | `route_not_found`   | Unknown method/path in a function                                                        |
| 409    | `profile_required`  | Route needs a profile (`PUT /profile` first)                                             |
| 409    | `gym_not_set`       | Check-in before `PUT /gym`                                                               |
| 409    | `already_answered`  | Suggestion already accepted/rejected                                                     |
| 409    | `group_full`        | Group already has 20 members                                                             |
| 413    | `payload_too_large` | Still frame over 1 MB                                                                    |
| 422    | `low_accuracy`      | `PUT /gym` with accuracy ≥ 100 m                                                         |
| 422    | `liveness_failed`   | Enrolment liveness didn't pass                                                           |
| 500    | `internal_error`    | Anything unexpected (logged without PII)                                                 |

### Shared shapes

```ts
type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6 // 0 = Sunday
type SessionStatus = 'done' | 'shorter' | 'skipped' // done + shorter = completed
type Method = 'camera' | 'timer' | 'manual'
type Exercise = 'squat' | 'pushup' | 'curl'
type ReasonCode /* presets for the free-text `reason` */ =
  'no_time' | 'tired' | 'sick' | 'pain_injury' | 'other'
type UnverifiedReason =
  | 'no_face_enrolled'
  | 'liveness_failed'
  | 'face_mismatch'
  | 'tracking_lost'
  | 'second_person'
  | 'check_error'
  | 'check_reused'
  | 'no_consent'
type RiskLevel = 'insufficient_data' | 'low' | 'moderate' | 'high'
type SuggestionType =
  | 'restart_gradually'
  | 'lighter_or_rest'
  | 'shorter_workout'
  | 'move_day'
  | 'lower_target'
  | 'see_professional'
```

---

## Profile & goals (function `profile`)

### `PUT /profile` — Day 1 (F2)

Create or update the caller's profile. Idempotent.

Request:

```json
{
  "name": "Priya",
  "trainingDays": [1, 3, 5],
  "timezone": "Asia/Kolkata",
  "locationConsent": true,
  "faceConsent": false
}
```

| Field                            | Rule                                      |
| -------------------------------- | ----------------------------------------- |
| `name`                           | string, trimmed, 1–60 chars               |
| `trainingDays`                   | 1–7 unique integers 0–6                   |
| `timezone`                       | valid IANA zone                           |
| `locationConsent`, `faceConsent` | boolean, required (explicit opt-in, DPDP) |

**Body details (spec §6.8), all optional.** Leave a field out to keep its stored value; send `null` to clear it. Saving `weightKg` here does **not** add a weight-log entry.

| Field          | Rule                                                        |
| -------------- | ----------------------------------------------------------- |
| `heightCm`     | integer 100–250, or `null`                                  |
| `weightKg`     | number 25–350, at most one decimal place, or `null`         |
| `birthYear`    | integer 1925 to (current year − 13), or `null`              |
| `fitnessLevel` | `"beginner"` \| `"intermediate"` \| `"advanced"`, or `null` |

Anything outside these rules is a `400 validation_failed`. The UI may show lb and ft-in (`shared/rules/body.ts` has the conversions), but it always sends metric.

Response `200`:

```json
{
  "profile": {
    "name": "Priya",
    "trainingDays": [1, 3, 5],
    "timezone": "Asia/Kolkata",
    "locationConsent": true,
    "faceConsent": false,
    "gymSaved": false,
    "gymRadiusM": 150,
    "faceEnrolled": false,
    "createdAt": "2026-12-17T06:41:00.000Z",
    "heightCm": 175,
    "weightKg": 70.5,
    "birthYear": 1998,
    "fitnessLevel": "beginner",
    "bmi": 23
  }
}
```

The four body fields are always present (`null` when unset). `bmi` is server-computed with `shared/rules/body.ts` `bmi()`: `weightKg / (heightCm / 100)²`, one decimal. It is `null` when height or weight is missing, or when the user is under 18. Age is taken from the birth year only, as the age reached this calendar year in the user's timezone: born 2008 counts as 18 in 2026. An unknown birth year still shows BMI. When `birthYear` is set and the user is under 18, the UI shows the "adult BMI doesn't apply" note instead (`bmiApplies()`). No categories, colours or verdicts. The starting rep target for Live set is `suggestedTarget(exercise, fitnessLevel)` in `shared/rules/body.ts`, computed in the client.

Server-computed: `gymSaved`, `gymRadiusM`, `faceEnrolled`, `createdAt` (kept from first write), `bmi`. Raw gym coordinates and `faceId` are never returned.
Side effects: setting `locationConsent: false` clears the saved gym. Setting `faceConsent: false` while enrolled deletes the face from the collection.

### `GET /profile` — Day 1

Not in spec §11, added so the app can load onboarding state. Response `200`: the same `profile` as above, plus `currentGoal` (the goal in effect today, or `null` before onboarding) and `pendingGoal` (the plan starting next Monday, or `null`). See `PUT /goals` for the goal view. `404 not_found` if no profile yet.

_v1.16: `goal` was renamed `currentGoal`._

### `PUT /goals`: weekly plan (F2, spec §6.9)

Sets the weekly plan.

- **First plan** (the user has no goal yet, i.e. onboarding): it starts **today** (user's timezone).
- **Any later change** starts **next Monday** in the user's timezone: the coming Monday, or 7 days later when today is Monday. This week keeps the plan it started with.
- **Editing again before that Monday** replaces the pending plan.
- Goals stay append-only history: past and current weeks are never rewritten.
- The one exception is accepting a `lower_target` suggestion, which starts the same day (see `POST /suggestions/{id}/response`).

Request:

```json
{
  "weeklyGoal": 3,
  "trainingDays": [1, 3, 5],
  "plan": [
    { "exercise": "squat", "sets": 3, "reps": 12 },
    { "exercise": "pushup", "sets": 3, "reps": 8 }
  ]
}
```

| Field             | Rule                                                                                |
| ----------------- | ----------------------------------------------------------------------------------- |
| `weeklyGoal`      | integer 1–7, ≤ `trainingDays.length`                                                |
| `trainingDays`    | 1–7 unique integers 0–6. The goal's planned days are authoritative for risk/streak. |
| `plan`            | 1–3 items, each exercise at most once                                               |
| `plan[].exercise` | `squat \| pushup \| curl`                                                           |
| `plan[].sets`     | integer 1–10                                                                        |
| `plan[].reps`     | integer 1–100 (reps per set)                                                        |

`plan` is required. The server derives `dailyGoal` as the total planned sets (the sum of `plan[].sets`). Sending `dailyGoal`, or any other unknown key, is `400 validation_failed` (v1.17).

Response `200`: the same `currentGoal` / `pendingGoal` pair as `GET /profile`, so the UI can replace its state in one step:

```json
{
  "currentGoal": {
    "effectiveFrom": "2026-12-01",
    "weeklyGoal": 4,
    "dailyGoal": 6,
    "trainingDays": [1, 2, 4, 5],
    "plan": [
      { "exercise": "squat", "sets": 3, "reps": 10 },
      { "exercise": "curl", "sets": 3, "reps": 10 }
    ]
  },
  "pendingGoal": {
    "effectiveFrom": "2026-12-21",
    "weeklyGoal": 3,
    "dailyGoal": 6,
    "trainingDays": [1, 3, 5],
    "plan": [
      { "exercise": "squat", "sets": 3, "reps": 12 },
      { "exercise": "pushup", "sets": 3, "reps": 8 }
    ]
  }
}
```

**Goal view:** `{ effectiveFrom, weeklyGoal, dailyGoal, trainingDays, plan }`. `plan` is `null` on goals saved before §6.9; for those, the Live set target falls back to the §6.8 fitness-level suggestion. After the first plan, `pendingGoal` is non-null until that Monday arrives. On the first plan, the new goal is `currentGoal` and `pendingGoal` is `null`.

Errors: `400 validation_failed`, `409 profile_required` (needs the timezone).

### `DELETE /goals/pending` (spec §6.9)

Cancels the pending plan, i.e. any goal that starts after today, so the current plan simply carries on. Response `204`, also when nothing was pending. `409 profile_required` without a profile.

### `PUT /gym` — Implemented (F8)

Save the gym at the current position ("I'm at my gym now"). Needs `locationConsent`.

Request: `{ "lat": 13.0827, "lng": 80.2707, "accuracyM": 18 }` — lat −90..90, lng −180..180, accuracyM > 0.
Response `200`: `{ "gymSaved": true, "gymRadiusM": 150 }`.
Errors: `403 consent_required`, `409 profile_required`, `422 low_accuracy` (accuracy ≥ 100 m).

### Weight log (spec §6.8)

At most one weigh-in per local date. Own data only: the user comes from the token, and there is no other user's log to address. `GET` and `PUT` need a profile for the timezone; without one they return `409 profile_required`. There are no targets, streaks or points for weighing in.

#### `GET /weights?from=YYYY-MM-DD&to=YYYY-MM-DD`

Both are optional; the defaults are `to` = today and `from` = today − 365 days. Both must be valid dates with `from` ≤ `to`, else `400 validation_failed`.

Response `200`, oldest first:

```json
{
  "weights": [
    { "date": "2026-12-01", "weightKg": 71.2 },
    { "date": "2026-12-15", "weightKg": 70.5 }
  ]
}
```

#### `PUT /weights/{date}`

Request `{ "weightKg": 70.5 }`: 25–350 with at most one decimal place; no other keys. This creates the entry for that local date, or replaces it. Response `200 { "weight": { "date": "2026-12-15", "weightKg": 70.5 } }`.

- `400 validation_failed`: the path date isn't `YYYY-MM-DD`, or the body is invalid.
- `400 date_out_of_range`: the date is after today, or more than 365 days before today, in the user's timezone.

#### `DELETE /weights/{date}`

Removes that date's entry. Response `204`; it is also `204` when there was no entry. `400 validation_failed` for a bad date.

### `DELETE /me` — Implemented (F17)

Deletes the face from the Rekognition collection, every group membership (deleting groups left empty), and all Profile/Goal/Session/Set/CheckIn/Suggestion/**Weight** records, including the body fields on the profile. Response `204`, no body. The Cognito account is then deleted by the client with Amplify `deleteUser()`.

---

## Sessions (function `sessions`)

### `POST /sessions` — Day 1 (F3, F13, F16)

Save the session for a date and add sets to it. **One session per user per date:** if one exists, its check-in fields (`status`, `sleep`, `reason`, `durationSec`, `method`, `checkInId`) are replaced and the new `sets` are **appended** (so each finished camera set can be posted on its own). `date` may be today or yesterday in the user's timezone (`MAX_BACKFILL_DAYS = 1`); a future date is `400 validation_failed`, an older one `400 date_out_of_range`.

Request:

```json
{
  "date": "2026-12-17",
  "status": "done",
  "sleep": 7.5,
  "reason": "no_time",
  "durationSec": 2400,
  "method": "camera",
  "checkInId": "c1f0…",
  "sets": [
    {
      "exercise": "squat",
      "reps": 12,
      "durationSec": 45,
      "restSec": 90,
      "corrected": false,
      "method": "camera",
      "faceCheckId": "f9a1…"
    }
  ]
}
```

| Field                                  | Rule                                                                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `date`                                 | `YYYY-MM-DD`, not after today (user's timezone)                                                                                                                                |
| `status`                               | `done \| shorter \| skipped`                                                                                                                                                   |
| `energy`, `motivation`                 | **deprecated (§6.9)**: optional integer 1–5, stored if sent but read by no rule. New clients omit them.                                                                        |
| `sleep`                                | 0–14, steps of 0.5                                                                                                                                                             |
| `reason`                               | optional string, 1–200 chars: a `ReasonCode` preset (`pain_injury` drives the see-a-professional advice) or free text                                                          |
| `durationSec`                          | integer 0–86 400                                                                                                                                                               |
| `method`                               | `camera \| timer \| manual`                                                                                                                                                    |
| `checkInId`                            | optional; must be the caller's own check-in (`404 not_found` otherwise)                                                                                                        |
| `sets`                                 | optional, 0–100 items (default `[]`). §6.9: one item per set actually done, with the reps actually done (the Log screen prefills them from the plan); a skipped day sends none |
| `sets[].exercise`                      | `squat \| pushup \| curl`                                                                                                                                                      |
| `sets[].reps`                          | integer 0–500                                                                                                                                                                  |
| `sets[].durationSec`, `sets[].restSec` | integer 0–86 400 (use 0 when unknown)                                                                                                                                          |
| `sets[].corrected`                     | boolean — user edited the camera count                                                                                                                                         |
| `sets[].method`                        | `camera \| timer \| manual`                                                                                                                                                    |
| `sets[].faceCheckId`                   | optional, from `POST /face/verify`                                                                                                                                             |
| `sets[].trackingIssue`                 | optional `tracking_lost \| second_person` — what the on-device tracker saw (omit when tracking was fine)                                                                       |

Response `201` (new session) or `200` (existing session updated):

```json
{
  "session": {
    "sessionId": "8b2c…",
    "date": "2026-12-17",
    "status": "done",
    "sleep": 7.5,
    "reason": "no_time",
    "durationSec": 2400,
    "method": "camera",
    "checkInId": "c1f0…",
    "livenessPassed": false,
    "sets": [
      {
        "setId": "a71d…",
        "sessionId": "8b2c…",
        "exercise": "squat",
        "reps": 12,
        "durationSec": 45,
        "restSec": 90,
        "corrected": false,
        "method": "camera",
        "verified": false,
        "unverifiedReason": "no_face_enrolled"
      }
    ]
  }
}
```

Server-computed: `sessionId`, `setId`, `livenessPassed`, `verified`, `unverifiedReason`. Request/stored shapes are `SessionInput` / `Session` in `shared/types.ts`.
Set verification (spec §6.6), first match wins:

1. `sets[].method` isn't `camera` → `verified: false`, no `unverifiedReason` (not applicable; never penalised).
2. `trackingIssue` set → unverified with that reason.
3. No `faceConsent` → `no_consent`.
4. No face enrolled → `no_face_enrolled`.
5. No `faceCheckId` → `check_error`.
6. `faceCheckId` must be the caller's own check (not a liveness-session placeholder) from the session's `date`; otherwise `check_error`. One check verifies one set: a verified set stores its `faceCheckId`, and any later set (in this request or a later post for the same date) carrying that id → `check_reused`. A passed check → `verified: true`; a failed one → its reason (`face_mismatch` / `liveness_failed`).

A failed verification never rejects the request.

### `GET /sessions` — Day 1 (F4, F7)

Query: `from`, `to` (both `YYYY-MM-DD`, optional). Defaults: `to` = today, `from` = `to` − 41 days (six weeks). Max range 92 days.

Response `200`: `{ "sessions": [Session, …] }` — the caller's sessions only, newest date first, each with its `sets` (same shape as above). Empty list when none.

---

## Check-ins (function `checkins`)

### `POST /checkins` — Implemented (F8, F9)

Request: `{ "lat": 13.0829, "lng": 80.2709, "accuracyM": 22 }` (same ranges as `PUT /gym`). Coordinates are used for the distance and the weather lookup, then discarded — never stored.

Response `201` (always, even when not confirmed):

```json
{
  "checkIn": {
    "checkInId": "c1f0…",
    "timestamp": "…",
    "date": "2026-12-17",
    "distanceM": 31,
    "accuracyM": 22,
    "confirmed": true,
    "notConfirmedReason": null,
    "weather": { "status": "ok", "feelsLikeC": 12.4, "rain": false },
    "points": 25,
    "breakdown": { "base": 10, "cold": 10, "early": 5, "rain": 0, "cappedOut": false }
  }
}
```

Server-computed: everything. `notConfirmedReason ∈ outside_radius | low_accuracy | already_checked_in_today`; then `points: 0`, `weather.status: "skipped"`.
`weather.status: "unknown"` when Open-Meteo fails → base points only, `feelsLikeC`/`rain` `null`.
Weekly cap: after `weeklyGoal` confirmed check-ins this week, `points: 0` and `cappedOut: true`.
Errors: `403 consent_required`, `409 profile_required`, `409 gym_not_set`.

---

## Insights (function `insights`)

### `GET /insights` — Implemented (F4, F5, F6, F7, F9)

Response `200`:

```json
{
  "risk": {
    "level": "high",
    "reasons": [
      "Only 1 of 8 planned sessions done in the last 14 days",
      "3 planned sessions missed in a row"
    ],
    "completionPct": 12.5,
    "plannedDays": 8,
    "completedDays": 1,
    "missedInARow": 3
  },
  "suggestion": {
    "suggestionId": "s77…",
    "type": "lower_target",
    "riskLevel": "high",
    "reasons": ["…"],
    "response": "pending",
    "date": "2026-12-17",
    "proposedWeeklyGoal": 2
  },
  "streak": 0,
  "consistencyPct": 12.5,
  "week": [
    { "date": "2026-12-14", "outcome": "missed" },
    { "date": "2026-12-15", "outcome": "rest" },
    { "date": "2026-12-17", "outcome": "pending" }
  ],
  "determination": {
    "weekPoints": 25,
    "weekVerifiedPoints": 0,
    "weeklyCap": 3,
    "checkInsCounted": 1
  },
  "progress": [
    {
      "weekStart": "2026-11-09",
      "plannedDays": 4,
      "completedDays": 4,
      "reps": 240,
      "bestSet": { "exercise": "squat", "reps": 20 }
    }
  ]
}
```

- `risk.level: "insufficient_data"` with `reasons: []` for under 14 days of history.
- `suggestion` is the stored `Suggestion` from `shared/types.ts` minus `userId`. `proposedWeeklyGoal` is set only for `lower_target`, and `weekday` (0 = Sunday) only for `move_day`. It is `null` when no rule fires. One suggestion per day: the same pending one is returned until answered.
- `week`: the current week Mon→Sun in the user's timezone, all 7 days, `outcome ∈ completed | missed | pending | rest` (`DayOutcome`). Future planned days are `pending`; unplanned days are `rest` even if a session was logged.
- `progress`: last 6 weeks, oldest first.
- All values are rule outputs (spec §6), not AI.

### `GET /recap` — Implemented (Winter Arc recap + milestone badges; human-approved addition, not in spec v1)

The user's own season so far, for a shareable recap card. Rules only (`shared/rules/recap.ts`); every number is a count of the caller's own records. It never includes risk, reasons, sleep, energy or motivation, so the whole response is safe to put on a card the user chooses to share.

- **Season:** from the user's first day (profile creation, or an earlier session) to today, at most **180 days** back. Days before that window are not counted as misses.
- **Counting** follows Home: done and shorter count, skipped does not, and sessions on unplanned days add to `sessions` but not to `plannedDays`. Planned rest days are never misses. Today, not over yet, neither counts nor breaks a streak.
- **Errors:** `401` without a token, `409 profile_required` without a profile.

```json
{
  "seasonStart": "2026-10-01",
  "today": "2026-12-17",
  "days": 78,
  "sessions": 37,
  "minutes": 0,
  "plannedDays": 44,
  "completedPlannedDays": 37,
  "consistencyPct": 84.1,
  "bestStreak": 36,
  "currentStreak": 0,
  "reps": 0,
  "verifiedSets": 0,
  "bestSet": null,
  "checkIns": 0,
  "determinationPoints": 0,
  "coldestCheckIn": null,
  "badges": [
    { "id": "first_session", "earnedOn": "2026-10-01" },
    { "id": "first_verified_set", "earnedOn": null },
    { "id": "first_cold_checkin", "earnedOn": null },
    { "id": "four_week_streak", "earnedOn": "2026-10-25" },
    { "id": "comeback", "earnedOn": "2026-12-08" }
  ]
}
```

| Field                                        | Rule                                                                                                                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bestStreak` / `currentStreak`               | Longest / latest run of completed planned days (same rule as the Home streak; all sessions, not only verified).                                                                                           |
| `consistencyPct`                             | Completed ÷ finished planned days × 100, 1 decimal; `null` before the first finished planned day.                                                                                                         |
| `minutes`, `reps`, `verifiedSets`, `bestSet` | Over done/shorter sessions in the season. `bestSet` = most reps in one set.                                                                                                                               |
| `checkIns`, `determinationPoints`            | Confirmed check-ins in the season and the sum of their stored points (the weekly cap was already applied when each was saved). Personal total: unlike the leaderboard, not limited to face-verified days. |
| `coldestCheckIn`                             | The confirmed check-in with the lowest feels-like temperature; `null` when none has weather.                                                                                                              |
| `badges`                                     | Always all five, in this order; `earnedOn` is the local date it was first earned, or `null` while locked.                                                                                                 |

Badges:

- `first_session`: the first done/shorter session.
- `first_verified_set`: the first session with a face-verified set.
- `first_cold_checkin`: the first confirmed check-in with feels-like strictly below **10 °C** (the coldest Determination band).
- `four_week_streak`: **4** finished Mon–Sun weeks in a row, each with at least one planned day and no missed one. `earnedOn` is the 4th Sunday. The current week only counts once it is over.
- `comeback`: the first completed planned day right after a missed planned day.

### `POST /suggestions/{id}/response` — Implemented (F6)

Request: `{ "response": "accepted" }` (`accepted | rejected`).
Response `200`: `{ "suggestion": { …, "response": "accepted" }, "goal": Goal | null }` — `goal` is the new goal written when a `lower_target` suggestion is accepted. It is effective **today**, the one §6.9 exception to "changes start next Monday". It keeps today's training days and plan with the lower `weeklyGoal`. A pending plan for next Monday is left as it is, and still starts then.
Errors: `404 not_found` (missing or another user's), `409 already_answered`.

---

## Face (function `face`) — all except `DELETE /face` need `faceConsent` (`403 consent_required` otherwise)

### `POST /face/liveness-session` — Implemented (F14)

Request: `{}`. Response `200`: `{ "sessionId": "…", "region": "us-east-1" }` → pass to `FaceLivenessDetector`. The component streams with identity-pool credentials limited to `rekognition:StartFaceLivenessSession`.

### `POST /face/enroll` — Implemented (F14)

Request: `{ "sessionId": "…" }`. The server reads the liveness result, indexes the reference image (ExternalImageId = userId), stores only the `faceId`, keeps no image. Re-enrolling replaces the old face.
Response `200`: `{ "faceEnrolled": true }`. Errors: `422 liveness_failed`, `404 not_found` (unknown session).
The `422` `message` is meant for the user: it says what to change (too dark, eyes closed, face covered…), taken from Rekognition's feedback codes. Liveness passes at a Rekognition confidence of 70 or more, here and in `POST /face/verify`. The score is never returned.

### `POST /face/verify` — Implemented (F14)

Request, one of:

```json
{ "kind": "liveness", "sessionId": "…" }
{ "kind": "still", "imageBase64": "<JPEG, ≤ 1 MB>" }
```

Response `200` **even when the check fails** (a failed check never blocks the workout):

```json
{ "faceCheckId": "f9a1…", "passed": false, "reason": "face_mismatch", "validOn": "2026-12-17" }
```

`reason ∈ liveness_failed | face_mismatch | no_face_enrolled | check_error`. Pass = top match is the caller's `faceId` with similarity ≥ 95. `reason` is `null` when passed. A passed liveness check makes the session for that day `livenessPassed: true` (set by `POST /sessions`). The `faceCheckId` only counts for a set on the same local date (`validOn`); put it on the set in `POST /sessions`. The liveness `sessionId` must be one the caller created (`404 not_found` otherwise).
Errors: `413 payload_too_large`, `400 validation_failed` (not a JPEG), `404 not_found` (someone else's liveness session).

### `DELETE /face` — Implemented (F17)

Removes the face from the collection and clears `faceEnrolled`. Response `204`. Idempotent. Works without consent, so withdrawing consent can always remove the face.

---

## Groups (function `groups`)

### `POST /groups` — Implemented (F15)

Request: `{ "name": "Morning crew", "displayName": "Priya" }` — name 1–40, displayName 1–30.
Response `201`: `{ "group": { "groupId": "…", "name": "Morning crew", "inviteCode": "K7M2QX", "memberCount": 1 } }`. The creator is the first member.

### `GET /groups` — Implemented (F15)

Not in spec §11; added so the app remembers the caller's groups after a reload. Queried by membership (`byUser` GSI), no scan.
Response `200`: `{ "groups": [{ "groupId": "…", "name": "Morning crew", "inviteCode": "K7M2QX", "memberCount": 4, "myDisplayName": "Priya" }] }` — only groups the caller belongs to; `[]` when none.

### `POST /groups/join` — Implemented (F15)

Request: `{ "inviteCode": "K7M2QX", "displayName": "Priya" }` — 6 chars A–Z/2–9 without lookalikes, case-insensitive.
Response `200`: same `group` shape. Already a member → `200`, display name updated.
Errors: `404 not_found` (bad code), `409 group_full`.

### `GET /groups/{id}/leaderboard` — Implemented (F15)

Query: `metric = streak | consistency | determination` (default `streak`).
Response `200`:

```json
{
  "group": { "groupId": "…", "name": "Morning crew", "memberCount": 4 },
  "metric": "streak",
  "entries": [
    {
      "rank": 1,
      "displayName": "Priya",
      "streak": 6,
      "consistencyPct": 92.9,
      "determinationScore": 75,
      "isMe": true
    }
  ]
}
```

Only these fields are exposed — never risk, reasons, sleep, motivation or logs. `determinationScore` = this week's points from check-ins with a face-verified set that day. `streak` and `consistencyPct` here count only sessions with at least one face-verified set (§6.7); Home (`GET /insights`) still counts every session. Numbers come from stats stored on each membership. They are refreshed after POST /sessions, a confirmed POST /checkins, PUT /profile, PUT /goals and an accepted suggestion, and recomputed (then saved) when missing or from an earlier local day. A failed refresh never fails the save.
Errors: `404 not_found` (no such group **or** caller isn't a member).

### `DELETE /groups/{id}/me` — Implemented (F15)

Leave the group. Response `204`. A group left empty is deleted. Errors: `404 not_found` (not a member).

---

## Changelog

- 2026-12-20 — v1.19: the liveness pass mark drops from 90 to 70 for enrolment and the workout-start check (user decision, after real scores of ~78 in bright light). It makes photo and video spoofing easier. The face match stays at 95% similarity.
- 2026-12-20 — v1.18: `POST /face/enroll` `422 liveness_failed` messages say what went wrong instead of always blaming the light. Same code and shape; the pass rule (confidence ≥ 90) is unchanged.
- 2026-12-19 — v1.17: `PUT /goals` is strict `{ weeklyGoal, trainingDays, plan }`. `plan` is required; `dailyGoal` is rejected and always derived. The transitional dailyGoal-only body is gone.
- 2026-12-19 — v1.16: weekly plan (spec §6.9). `PUT /goals` takes `plan` (1–3 exercises × sets × reps); `dailyGoal` is derived by the server. A change starts next Monday, except the first plan, which starts today. New `DELETE /goals/pending`. `GET /profile` and `PUT /goals` return `currentGoal` and `pendingGoal` (`goal` renamed). `POST /sessions`: `energy` and `motivation` are optional and deprecated. Rules no longer read them: no motivation-trend risk, and lighter_or_rest comes from sleep only. The `GET /insights` shape is unchanged.
- 2026-12-19 — v1.15: body details (spec §6.8). `PUT/GET /profile` add `heightCm`, `weightKg`, `birthYear` and `fitnessLevel` (optional; `null` clears) plus a server-computed `bmi`. New `GET /weights`, `PUT /weights/{date}` and `DELETE /weights/{date}`. `DELETE /me` also removes weights. Body fields never appear on the leaderboard, group or recap responses.
- 2026-12-19 — v1.14: new `GET /recap` (Winter Arc season recap + 5 milestone badges), approved by the human as an addition beyond spec v1.
- 2026-12-18 — v1.13: Cognito password policy and user-enumeration protection pinned in code (security scan SEC-003/SEC-006); no API shape change.
- 2026-12-18 — v1.12: face checks are single-use across posts; new reason `check_reused`; verified sets return `faceCheckId` (QA B1).
- 2026-12-18 — v1.11: leaderboard streak/consistency count verified sessions only (QA B3).
- 2026-12-18 — v1.10: POST /sessions accepts only today and yesterday (QA B2; default pending the human).
- 2026-12-18 — v1.9: a face check verifies only one set (QA B1).
- 2026-12-18 — v1.8: leaderboard reads per-member stored stats (data's `MemberStats`); the 60 s cache is gone.
- 2026-12-18 — v1.7: leaderboard caches other members' numbers for 60 s; HTTP API stage throttled (20 req/s, burst 40 → `429`).
- 2026-12-17 — v1.6: groups and leaderboard implemented; every §11 route is now built.
- 2026-12-17 — v1.5: `POST /face/verify` returns `validOn` (local date) instead of `expiresAt`; `DELETE /face` needs no consent; liveness pass sets `livenessPassed` via `POST /sessions`.
- 2026-12-17 — v1.4: suggestion uses flat `proposedWeeklyGoal` / `weekday` (matches `shared/types.ts`).
- 2026-12-17 — v1.3: added `GET /groups` (frontend request).
- 2026-12-17 — v1.2: `GET /insights` gains `week` (frontend request).
- 2026-12-17 — v1.1: aligned `POST /sessions` with `shared/types.ts` (`reason` is a string, set durations required, `trackingIssue` added).
- 2026-12-17 — v1: all spec §11 routes. Added `GET /profile` (onboarding state). Day 1 routes implemented.
