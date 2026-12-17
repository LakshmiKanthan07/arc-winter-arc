# ARC data model (DynamoDB)

Owner: data-dynamo. The source entities are spec §10, and the types live in `shared/types.ts`. The table is defined in `amplify/data/tables.ts` (`defineArcTable`), and the repositories are in `amplify/functions/_lib/db/`.

**One table, `ArcTable`.**

- Keys: `pk` (S) and `sk` (S).
- One sparse GSI, `byUser`, keyed on `gsi1pk` / `gsi1sk`.
- Billing is on-demand, with point-in-time recovery on.
- TTL attribute `ttl` (epoch seconds); only FaceCheck items set it.

Every request path uses `GetItem`, `Query`, `PutItem`, `UpdateItem`, `TransactWriteItems` or `BatchWriteItem`. **There are no Scans.** `userId` always comes from the Cognito token (`sub`).

## 1. Access patterns (spec §11)

| #   | Route                                                       | Access pattern                                                          | Operation                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A1  | `PUT /profile`                                              | Create or update the caller's profile                                   | `PutItem pk=USER#u, sk=PROFILE` (full replace; the handler merges with A2 first so faceId and gym fields are kept)                                                                                                 |
| A2  | any route                                                   | Read the caller's profile (timezone, consents, gym, faceId)             | `GetItem USER#u / PROFILE`                                                                                                                                                                                         |
| A3  | `PUT /goals`                                                | Append a goal effective today                                           | `PutItem USER#u / GOAL#<effectiveFrom>`                                                                                                                                                                            |
| A4  | `GET /insights`, risk rules                                 | Goal active on date D (latest `effectiveFrom ≤ D`)                      | `Query pk=USER#u, sk BETWEEN 'GOAL#' AND 'GOAL#D'`, `ScanIndexForward=false`, `Limit=1`                                                                                                                            |
| A5  | risk over 14 days                                           | All goals (to resolve the goal for each day)                            | `Query pk=USER#u, begins_with(sk,'GOAL#')` (tiny, append-only)                                                                                                                                                     |
| A6  | `PUT /gym`                                                  | Save gym lat/lng and the 150 m radius on the profile                    | `UpdateItem USER#u / PROFILE`                                                                                                                                                                                      |
| A7  | `POST /checkins`                                            | Today's confirmed check-in exists?                                      | `PutItem USER#u / CHECKIN_DAY#<localDate>` with `attribute_not_exists(pk)` inside the same transaction as A8 (one confirmed check-in per local day)                                                                |
| A8  | `POST /checkins`                                            | Save the check-in                                                       | `PutItem USER#u / CHECKIN#<checkInId>` (`checkInId = <localDate>_<uuid>`, so it sorts by day and `getCheckIn` is a GetItem)                                                                                        |
| A9  | `POST /checkins` (weekly cap), `GET /insights`, leaderboard | Check-ins in a date range (this week)                                   | `Query pk=USER#u, sk BETWEEN 'CHECKIN#<from>' AND 'CHECKIN#<to>~'`                                                                                                                                                 |
| A10 | `POST /sessions`                                            | Save the session and its sets (one per user per date)                   | `PutItem USER#u / SESSION#<date>`; the sets are embedded in the item                                                                                                                                               |
| A11 | `GET /sessions`                                             | History for a date range                                                | `Query pk=USER#u, sk BETWEEN 'SESSION#<from>' AND 'SESSION#<to>'`                                                                                                                                                  |
| A12 | `GET /insights`                                             | Latest suggestion                                                       | `Query pk=USER#u, begins_with(sk,'SUGGESTION#')`, `ScanIndexForward=false`, `Limit=1`                                                                                                                              |
| A13 | `GET /insights`                                             | Save a new suggestion                                                   | `PutItem USER#u / SUGGESTION#<suggestionId>`                                                                                                                                                                       |
| A14 | `POST /suggestions/{id}/response`                           | Answer the caller's own suggestion (pending only)                       | `UpdateItem USER#u / SUGGESTION#<id>` with `response = 'pending'` (the key scopes it to the caller; another user's id → not found)                                                                                 |
| A15 | `POST /face/enroll`, `DELETE /face`                         | Set or clear `faceId`                                                   | `UpdateItem USER#u / PROFILE`                                                                                                                                                                                      |
| A16 | `POST /face/verify`                                         | Read the caller's faceId                                                | A2                                                                                                                                                                                                                 |
| A17 | `POST /groups`                                              | Create a group with a unique invite code, and add the owner as a member | `TransactWrite`: Put `INVITE#<code> / INVITE` (`attribute_not_exists`, retry on clash) + Put `GROUP#g / META` + Put `GROUP#g / MEMBER#u`                                                                           |
| A18 | `POST /groups/join`                                         | Invite code → group                                                     | `GetItem INVITE#<code> / INVITE` → `groupId`                                                                                                                                                                       |
| A19 | `POST /groups/join`                                         | Join (max 20, no duplicates)                                            | `TransactWrite`: Update `GROUP#g / META` `memberCount < 20` +1, Put `GROUP#g / MEMBER#u` `attribute_not_exists`                                                                                                    |
| A20 | `GET /groups/{id}/leaderboard`                              | Is the caller a member?                                                 | `GetItem GROUP#g / MEMBER#u` (missing → 404)                                                                                                                                                                       |
| A21 | `GET /groups/{id}/leaderboard`                              | Members of a group                                                      | `Query pk=GROUP#g, begins_with(sk,'MEMBER#')`                                                                                                                                                                      |
| A22 | `GET /groups/{id}/leaderboard`                              | Each member's streak, consistency and score                             | For each member (≤ 20, in parallel): A5 + A11 (last 14 days) + A9 (this week). Only `LeaderboardEntry` fields leave the handler                                                                                    |
| A23 | `DELETE /groups/{id}/me`                                    | Leave a group                                                           | `TransactWrite`: Delete `GROUP#g / MEMBER#u` (`attribute_exists`) + Update META `memberCount -1`                                                                                                                   |
| A24 | Home ("my groups")                                          | The caller's groups                                                     | `Query index byUser, gsi1pk=USER#u`                                                                                                                                                                                |
| A25 | `DELETE /me`                                                | Delete everything for the user (`deleteAllForUser`)                     | `Query pk=USER#u` (paged) → `BatchWrite` deletes; `Query byUser gsi1pk=USER#u` → A23 for each group; the last member out also deletes `META` + `INVITE`. The Rekognition `DeleteFaces` call is made by the handler |
| A26 | `POST /face/liveness-session`, `/face/verify`               | Record a face check (pass/fail only)                                    | `PutItem USER#u / FACECHECK#<checkId>` with `ttl` = now + 2 days                                                                                                                                                   |
| A27 | `POST /face/verify`, `POST /sessions`                       | Resolve a liveness session or a set's `faceCheckId` for the caller only | `GetItem USER#u / FACECHECK#<checkId>` (another user's id → not found)                                                                                                                                             |
| A28 | `POST /face/verify`                                         | Has liveness passed today?                                              | `Query pk=USER#u, begins_with(sk,'FACECHECK#<localDate>_')`                                                                                                                                                        |

## 2. Item layout

| Entity           | pk                | sk                          | GSI `byUser`                                     | Notes                                                                                                                                                  |
| ---------------- | ----------------- | --------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Profile          | `USER#<userId>`   | `PROFILE`                   | —                                                | `gymRadiusM` = 150. No location history: only the saved gym point the user chose                                                                       |
| Goal             | `USER#<userId>`   | `GOAL#<effectiveFrom>`      | —                                                | Append-only. A same-day re-save replaces that day's entry; past days are never touched because handlers only write `effectiveFrom = today`             |
| Session (+ Sets) | `USER#<userId>`   | `SESSION#<date>`            | —                                                | The key enforces one per user per local date. **Last write wins**: re-posting a date replaces the whole session including `sets[]`                     |
| CheckIn          | `USER#<userId>`   | `CHECKIN#<checkInId>`       | —                                                | `checkInId = <localDate>_<uuid>` (`newDatedId`). Stores `distanceM`, `accuracyM`, `confirmed`, weather and points. **No raw lat/lng**                  |
| CheckIn day lock | `USER#<userId>`   | `CHECKIN_DAY#<localDate>`   | —                                                | Written only for a confirmed check-in, in the same transaction; it holds `checkInId`                                                                   |
| Suggestion       | `USER#<userId>`   | `SUGGESTION#<suggestionId>` | —                                                | `suggestionId = <date>_<random>`, so the ids sort by date (A12) and are directly addressable (A14)                                                     |
| FaceCheck        | `USER#<userId>`   | `FACECHECK#<checkId>`       | —                                                | `checkId = <localDate>_<uuid>` (liveness sessions: `<localDate>_ls_<rekognitionSessionId>`). Pass/fail + reason only; **expires via TTL after 2 days** |
| Group            | `GROUP#<groupId>` | `META`                      | —                                                | `memberCount` (0–20) is guarded by a condition                                                                                                         |
| GroupMember      | `GROUP#<groupId>` | `MEMBER#<userId>`           | `gsi1pk=USER#<userId>`, `gsi1sk=GROUP#<groupId>` | `displayName` is per group                                                                                                                             |
| Invite           | `INVITE#<code>`   | `INVITE`                    | —                                                | `groupId`; uniqueness comes from `attribute_not_exists`                                                                                                |

The entity attributes are stored flat next to the key attributes. Repositories strip `pk`, `sk`, `gsi1pk` and `gsi1sk` before they return anything.

### Additions to the §10 fields

All additions are in `shared/types.ts`:

- `CheckIn.localDate`: used for the one-per-day rule and the weekly cap.
- `CheckIn.notConfirmedReason`
- `Suggestion.proposedWeeklyGoal` (lower_target) and `Suggestion.weekday` (move_day)
- `Group.memberCount`: used for the 20-member cap.
- `Session.sets[]`: the embedded `Set` records.
- `sample: true` on seeded Profile and Group items.

## 3. Ownership and privacy

- Every user item sits under `pk = USER#<token.sub>`, so a user cannot address another user's items.
- Group items are read only after the A20 membership check.
- The leaderboard returns only `displayName`, `streak`, `consistencyPct` and `determinationScore`.
- No face images and no coordinate trails are stored. `faceId` is the only biometric reference.

## 4. Known trade-offs

- A22 runs up to 60 small Queries per leaderboard request at 20 members. That is fine for the demo. If it gets slow, denormalise per-member stats onto the `MEMBER#` items when a session or check-in is saved.
- Deleting a group owner (A25) leaves the group for the remaining members, with `ownerId` pointing to the deleted user. v1 has no owner-only actions, so this is harmless.

## 5. Repository functions (`amplify/functions/_lib/db`)

Reads return `undefined` when an item is missing. Import everything from `_lib/db` (`index.ts`).

| Area       | Functions                                                                                                                                                                                                                                    | Access pattern  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Profile    | `getProfile`, `putProfile` (full replace; merge first)                                                                                                                                                                                       | A1, A2, A6, A15 |
| Goal       | `addGoal` (same-day overwrite), `getActiveGoal(userId, date)`, `listGoals`                                                                                                                                                                   | A3–A5           |
| Session    | `putSession` (last write wins, sets included), `getSession`, `listSessions(userId, {from, to})`                                                                                                                                              | A10, A11        |
| CheckIn    | `putCheckIn` → `'saved' \| 'already_checked_in_today'`, `getCheckIn`, `listCheckIns(userId, {from, to})`                                                                                                                                     | A7–A9           |
| Suggestion | `putSuggestion`, `getSuggestion`, `getLatestSuggestion`, `respondToSuggestion` → `ok \| not_found \| already_answered`                                                                                                                       | A12–A14         |
| Group      | `createGroup(group, owner)` → `false` on invite clash, `getGroupIdByInvite`, `getGroup`, `getMember`, `listMembers`, `joinGroup(member)` → `joined \| already_member \| full`, `listMyGroups`, `removeGroupMember` → `false` if not a member | A17–A24         |
| Account    | `deleteAllForUser` (leaves every group, then deletes the whole `USER#` partition; safe to re-run)                                                                                                                                            | A25             |
| Ids        | `newDatedId(date)` for `checkInId` and `suggestionId`                                                                                                                                                                                        | —               |

The leaderboard (A22) has no dedicated function. The handler calls `getMember` (gate), then `listMembers`, then `listGoals`, `listSessions` and `listCheckIns` for each member, and returns only `LeaderboardEntry` fields.
