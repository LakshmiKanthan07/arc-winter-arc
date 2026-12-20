---
name: arc-domain
description: ARC domain rules — entities, states, drop-off risk, suggestions, streaks, gym check-in, Winter Determination Score, set verification, leaderboard, validation and access rules. Load before writing or testing any ARC business logic, API, data model or UI that shows these values.
---

# ARC domain knowledge

Source of truth: `docs/ARC_Final_Project.md`. This file condenses it for implementation. If the two conflict, the spec wins; tell the organizer.

## 1. Entities and key fields

| Entity | Key fields | Notes |
|---|---|---|
| Profile | userId (PK), name, trainingDays (`0–6[]`, 0=Sun), timezone (IANA), gymLat, gymLng, gymRadiusM (=150), locationConsent, createdAt, heightCm?, weightKg?, birthYear?, fitnessLevel? | One per user. Body details (spec §6.8) are optional and private: never in risk, streak, score or any group view |
| WeightEntry | userId, localDate, weightKg, createdAt | At most one per local date; a new one replaces it |
| Goal | userId, effectiveFrom (date), weeklyGoal (1–7), trainingDays, plan (1–3 items: exercise, sets, reps), dailyGoal (derived: total planned sets) | **Append-only.** The goal active on date D is the one with the latest `effectiveFrom ≤ D`. The first plan starts today; a later edit starts next Monday (pending until then) (spec §6.9) |
| Session | sessionId, userId, date (local YYYY-MM-DD), status, sleep (hours 0–14, 0.5 steps), reason?, durationSec, method, checkInId? | One session per user per date: a re-post replaces the check-in fields and appends sets. Only today or yesterday can be logged. Old items may still hold energy/motivation; no rule reads them (§6.9) |
| Set | setId, sessionId, exercise, reps (1–500; old items may hold 0), durationSec, restSec, corrected, method, verified, unverifiedReason? | `verified` is set by the server |
| CheckIn | checkInId, userId, timestamp, distanceM, accuracyM, confirmed, feelsLikeC?, rain?, points | **No raw coordinates stored**. `confirmed`/`points` are set by the server |
| Suggestion | suggestionId, userId, date, type, riskLevel, reasons[], response | |
| Group | groupId, name (1–40 chars), inviteCode (6 chars, A–Z0–9 without lookalikes), ownerId, createdAt | Max 20 members |
| GroupMember | groupId, userId, displayName (1–30), joinedAt | |

## 2. Enums and states

- `Session.status`: `done | shorter | skipped`. Completed = `done` or `shorter`; each needs ≥ 1 camera set that day (else 400 `camera_set_required`). `skipped` needs none.
- `method`: new sets are `camera` only. `timer | manual` exist only in old stored records: read them, never accept or rewrite them.
- `exercise`: `squat | pushup | curl`.
- `riskLevel`: `insufficient_data | low | moderate | high`.
- `Suggestion.type`: `restart_gradually | lighter_or_rest | shorter_workout | move_day | lower_target | see_professional`.
- `Suggestion.response`: `pending → accepted | rejected`. Terminal once answered. Accepting `lower_target` writes a **new** Goal effective today (the one exception to "next Monday"); a pending plan is left in place.
- Set verification: `verified | unverified(reason)`. Reasons for new sets: `tracking_lost | second_person`. Old records may hold retired face reasons; they must still read.
- CheckIn: `confirmed | not_confirmed(outside_radius | low_accuracy | already_checked_in_today)`.
- Planned day outcome (derived, not stored): `completed | missed | pending (today, not over yet) | rest (not planned)`.

## 3. Rules

### 3.1 Drop-off risk (last 14 days, user's timezone)
- Less than 14 days since the first session/profile → `insufficient_data`.
- `completion = completed planned days / planned days` in the window. Planned days come from the Goal active on each date.
- **High:** completion < 50% **or** 3 planned sessions missed in a row.
- **Moderate:** 50% ≤ completion < 75%. (The motivation trend was removed, §6.9.)
- **Low:** completion ≥ 75% and no other trigger.
- Several match → take the highest. Always return the `reasons[]` that fired, in plain words.
- Unplanned-day sessions count in totals, not in completion.

### 3.2 Suggestion (pick one, in this priority)
1. Reason mentions pain/injury → `see_professional` (overrides everything)
2. First session after ≥7 days off → `restart_gradually`
3. Sleep < 6 h (latest session) → `lighter_or_rest`
4. Reason = "no time" → `shorter_workout`
5. Same planned weekday missed in 2 of the last 3 weeks → `move_day`
6. Low completion (risk moderate/high from completion) → `lower_target`

### 3.3 Streak
- Counts consecutive **planned** days completed, walking back from the latest finished planned day. Today, while still pending, neither counts nor breaks it.
- Rest days are skipped. Unplanned sessions neither extend nor break it. A missed planned day → 0.

### 3.4 Gym check-in
- Save the gym with "I'm at my gym now" → store lat/lng + 150 m radius on the Profile.
- Confirmed when the haversine distance is ≤ 150 m **and** accuracy < 100 m. One confirmed check-in per local day.
- The test boundaries are 149 m (pass) and 151 m (fail), and accuracy ≥ 100 m fails.

### 3.5 Winter Determination Score (per confirmed check-in, "feels like" at the gym)
- Base 10.
- Plus the **one** temperature bonus that applies:

  | Feels like | Bonus |
  |---|---|
  | < 10 °C | +15 |
  | < 15 °C | +10 |
  | < 20 °C | +5 |

- +5 if before 08:00 local.
- +5 if raining.
- The weather service fails → base 10, and the weather is marked unknown.
- Weekly cap: only the first `weeklyGoal` confirmed check-ins per week earn points.
- Leaderboard score counts only check-ins with a camera-verified set the same day. Other points show only to the user.
- Temperature bands are config (tune per city: Chennai vs Delhi).

### 3.6 Set verification (spec §6.6, changed 2026-12-20)
- Only camera-counted sets are saved. Planned sets are shown as progress, never prefilled as done.
- The user can lower the count, never raise it. A set needs ≥ 1 rep.
- During the set: exactly one tracked person. A second person, or tracking lost > 2 s with a rep counted afterwards → unverified. Tracking lost after the last rep is ignored.
- There is **no face recognition**: no face, liveness or biometric code, data or permissions.
- Known limit: the server trusts the phone's count, because video never leaves the phone.

### 3.7 Rep counting (on device)

| Exercise | Angle | Down | Up |
|---|---|---|---|
| squat | hip–knee–ankle | < 100° | > 160° |
| pushup | shoulder–elbow–wrist | < 90° | > 155° |
| curl | shoulder–elbow–wrist | < 50° | > 150° |

- One rep = a full down then up.
- The camera should be side-on.
- Animation run: under 4 s between reps grows the flames (blue at the feet → gold around the body); a pause of 4 s or more fades them. The target rep bursts once, then settles. Flames never cover or recolour the person.

### 3.8 Leaderboard
- Groups of max 20; join by a 6-char code; members can leave any time.
- Tabs:
  - current streak
  - consistency % (last 14 days)
  - Determination Score this week (verified only)
- Exposed fields: **only** displayName, streak, consistencyPct, determinationScore.

## 4. Validation rules
- Every body is parsed with Zod; unknown keys are rejected. Dates are `YYYY-MM-DD`; the timezone must be valid IANA.
- Ranges:
  - sleep is 0–14
  - reps are 1–500
  - weeklyGoal is 1–7 and ≤ trainingDays.length
  - plan has 1–3 items, each exercise once, sets 1–10, reps 1–100; dailyGoal is derived by the server
  - heightCm 100–250, weightKg 25–350 (one decimal), birthYear 1925 to (current year − 13)
- `reason` is free text ≤ 200 chars, plus the presets `no_time | tired | sick | pain_injury | other`.
- Lat in −90..90, lng in −180..180, accuracy > 0.
- The client may not send `verified`, `confirmed`, `points`, `riskLevel` or `userId`; reject or ignore them.

## 5. Permission / access rules
- Every route needs a Cognito JWT, and `userId = token.sub`.
- A user reads/writes only their own Profile, Goal, Session, Set, CheckIn, Suggestion and WeightEntry.
- Group leaderboard: only members of that group; only the exposed fields.
- Only the owner can delete their own data (`DELETE /me`). Leaving a group removes only the caller.
- Location endpoints need the location consent flag = true; otherwise return 403 `consent_required`.
- No admin role in v1.

## 6. Agent job mapping

| Agent | Job |
|---|---|
| frontend-ui | Screens, API client, pose/rep state machine, fire canvas, geolocation on tap, charts, loading/empty/error states |
| backend-api | Amplify auth + HTTP API + JWT authoriser, handlers, Zod validation, `shared/rules/*` (risk, suggestion, streak, score, haversine, verification), weather, API contract |
| data-dynamo | Tables/keys/GSIs, `shared/types.ts`, repositories, goal-history lookup, `deleteAllForUser`, demo seed, data-model doc |
| qa-tester | Test plan F1–F18, Playwright e2e (mobile), boundary + privacy assertions, fixtures, test report, merge gate |

## 7. Demo script (spec §14)
1. A sample user with 4 sessions/week falls to 1, which gives high risk with reasons.
2. They accept a 2-session target.
3. A cold-morning check-in earns points.
4. Camera squats with a low target show the flames, and the set is logged as verified.
5. A second person in frame makes a set unverified.
6. The leaderboard updates.

Label all sample data as sample data.
