# ARC: AI-powered fitness consistency and drop-off prevention

**Tagline:** Don't just start your Winter Arc. Finish it.

## 1. Overview

ARC notices when someone's gym routine starts slipping and suggests one manageable fix before they quit. The phone camera counts reps live and builds an animated effect as you keep going. ARC confirms gym visits by location, rewards turning up on cold days with a Winter Determination Score, and logs only the sets the camera counted, so a friends' leaderboard stays fair.

**Problem:** People begin with big goals. College or work pressure, tiredness and slow results lead to one missed session, then several. Many fitness apps record the miss. ARC also tries to respond to it.

**Users:** Students and working people who want to keep a gym routine.

## 2. Features

### Workout tracking
1. **AR rep counter:** counts reps for each exercise live through the phone camera.
2. **AR rep animation:** an animated effect builds up as you keep doing reps without stopping.
3. **AR set logging:** sets counted by the camera are saved to your workout log automatically.
4. **Daily log:** a quick record of each day's workout and how you felt.

### Goals and progress
5. **Targets:** set weekly and daily goals that fit your schedule.
6. **Progress tracking:** charts of your consistency, reps and improvement over time.
7. **Streaks:** keep your streak going; planned rest days don't break it.

### Smart verification
8. **Gym check-in by location:** instead of asking whether you went, ARC confirms your visit using your phone's location at the gym.
9. **Winter Determination Score:** ARC checks the local weather when you check in at the gym. Turning up despite the cold earns a higher score.
10. **Camera-verified sets:** only sets the camera counted are logged, so a workout can't be typed in. Only camera-verified sets count towards the leaderboard and its Determination Score.

### Community
11. **Friends' leaderboard:** create a private group with friends and compete on streaks, consistency and Determination Score.

### Core (from the original scope)
- **Drop-off risk:** low, moderate or high risk with the reasons behind it.
- **One suggestion:** a single manageable fix the user accepts or rejects.

## 3. Functional requirements

| ID | Requirement | Feature | Priority |
| --- | --- | --- | --- |
| F1 | Sign-up and login | 10, 11 | Must |
| F2 | User creates a profile, picks training days and sets a weekly plan: sessions per week, and sets × reps per exercise (§6.9) | 5 | Must |
| F3 | User logs a session as done, shorter or skipped, with the sets the camera recorded, sleep and an optional reason | 4 | Must |
| F4 | App calculates attendance, completion, missed sessions in a row and streak | 6, 7 | Must |
| F5 | App shows low, moderate or high drop-off risk with reasons | Core | Must |
| F6 | App suggests one action; user accepts or rejects it | Core | Must |
| F7 | Progress screen shows the last six weeks of consistency, reps and best sets | 6 | Must |
| F8 | User saves their gym location; a check-in inside the gym radius marks the visit as confirmed | 8 | Must |
| F9 | Each confirmed check-in records the weather and earns Determination points | 9 | Must |
| F10 | Camera counts squat reps; user can lower the count but not raise it | 1 | Must |
| F11 | Camera counts push-ups and bicep curls | 1 | Should |
| F12 | Rep animation grows with each rep in an unbroken run and resets after a pause | 2 | Must |
| F13 | A finished camera set is added to today's log automatically | 3 | Must |
| F14 | Only camera-counted sets are logged; each is marked verified or unverified (second person, tracking lost) | 10 | Must |
| F15 | User creates or joins a private group by invite code and sees a leaderboard | 11 | Should |
| F16 | Set timer records set duration and rest time | 3 | Should |
| F17 | User deletes their data | Privacy | Must |
| F18 | User saves a clip on their own device | 2 | Could |

A workout counts only when the camera recorded it (decided 2026-12-20; this replaces "manual logging must always work"). A skipped day can always be logged with a reason. Nobody is marked inactive, or loses a streak, for not sharing location.

## 4. Non-functional requirements

- **Fast logging:** a check-in takes under 30 seconds.
- **Mobile first:** works on a phone browser over HTTPS (camera and location need HTTPS).
- **Privacy:**
  - Workout video is processed on the phone and never uploaded. Saved clips stay on the device.
  - Location is read only when the user taps Check in or starts a workout (the start tap also checks the gym visit, without blocking the workout). There is no background tracking. ARC stores the distance and the inside/outside result, not a location history.
  - Location use needs a separate, clear opt-in (consent required under India's DPDP Act 2023).
  - ARC has no face recognition and collects no biometric data (removed 2026-12-20).
- **Leaderboard privacy:** friends see only display name, streak, consistency % and Determination Score. Risk level, reasons, sleep, motivation and logs are never shared.
- **Comfort:** the animation has no sound, flashing or screen shake, and respects the reduced motion setting.
- **Safety:** no medical advice and no encouragement to train through pain or add extra reps. Determination points are capped at the weekly goal, so extra visits don't earn more.
- **Tone:** no shaming. Planned rest days are never misses and never break a streak.
- **Fallback:** if location or weather fails, the workout still counts. If the camera or pose model fails, ARC says so and offers another try; a set that wasn't recorded can't be logged.

## 5. User flow

1. Sign up, then set a profile, training days and a weekly plan (§6.9).
2. Optional: save the gym location (with its own consent screen).
3. At the gym, tap **Check in**. ARC confirms the location, records the weather and adds Determination points.
4. Start a workout.
5. Record sets with the camera. It counts reps while the flames build around you.
6. Save the session with the recorded sets and a short check-in (sleep, reason).
7. The backend recalculates risk, streak and score.
8. Home shows the level, reasons, one suggestion and the streak. The user accepts or rejects the suggestion.
9. The leaderboard updates for the user's groups.

## 6. Rules

These are starting thresholds to test, not validated predictions.

### 6.1 Drop-off risk

| Risk | Trigger |
| --- | --- |
| Not enough data | Less than 2 weeks of history |
| Low | At least 75% of planned sessions done in the last 14 days, and no other trigger |
| Moderate | 50% to under 75% |
| High | Under 50%, or 3 planned sessions missed in a row |

- If more than one row applies, use the higher risk.
- Done and shorter both count as completed. Each needs at least one camera-recorded set that day.
- A planned day with no log by the end of that day (user's local timezone) counts as missed.
- A plan the user edits starts next Monday (§6.9); a lower target accepted from a suggestion starts the same day. Neither rewrites past weeks (stored in the Goal history).
- Sleep is in hours. Energy and motivation were removed on 2026-12-19 (§6.9); older sessions may still hold them, but no rule reads them.

### 6.2 Suggestions

| Main signal | Suggestion |
| --- | --- |
| Low completion | Lower the weekly target |
| Reason is "no time" | Try a shorter workout |
| Same planned day missed in 2 of the last 3 weeks | Move that day |
| Under 6 hours' sleep | Do a lighter session or rest |
| First session after 7 or more days off | Restart gradually |

If several apply, show one, in this order: returning after a break, low sleep, no time, missed day, low completion. If the reason is pain or injury, show advice to see a qualified professional instead.

### 6.3 Streaks

- The streak counts consecutive **planned** training days that were completed.
- Rest days are skipped over and never break the streak.
- A session on an unplanned day adds to totals but doesn't extend or break the streak.
- A missed planned day resets the streak to 0.

### 6.4 Gym check-in

- The user saves the gym by tapping **I'm at my gym now** once. ARC stores the coordinates and a 150 m radius.
- A check-in is confirmed when the phone's reported position is within the radius **and** its accuracy is better than 100 m.
- One confirmed check-in per day counts.

### 6.5 Winter Determination Score

Points per confirmed check-in, using the "feels like" temperature at the gym at check-in time:

| Condition | Points |
| --- | --- |
| Confirmed check-in | 10 |
| Feels like under 20 °C | +5 |
| Feels like under 15 °C | +10 (replaces +5) |
| Feels like under 10 °C | +15 (replaces +10) |
| Check-in before 8 am | +5 |
| Rain at check-in | +5 |

- Only check-ins with a camera-verified set that day count for the leaderboard score. Other check-ins still show on the user's own screen.
- Points count for at most the weekly goal's number of check-ins per week, so going more often doesn't earn more.
- Tune the temperature bands for your city; Chennai and Delhi have very different "cold".
- If the weather service fails, award the base 10 points and mark the weather as unknown.

### 6.6 Set verification (changed 2026-12-20)

- **Only camera sets are saved.** The API rejects sets entered by hand or by timer. Sets saved that way before this change stay in the user's history.
- **The count can be lowered, not raised.** A set needs at least 1 rep.
- **During the set:** the pose model must track exactly one person continuously. If a second person appears, or tracking is lost for more than 2 seconds and a rep is counted after that, the set is saved as unverified with the reason. Losing sight of the user after their last rep (walking up to the phone to tap Finish) changes nothing. It stays in the user's log but doesn't count on the leaderboard.
- **Limit:** counting happens on the phone and the video is never sent, so the server trusts the phone's count. ARC also can't tell who is in front of the camera.

### 6.7 Leaderboard

- Any user can create a group; it gets a 6-character invite code. Groups are capped at 20 members.
- Rankings (switchable): current streak, consistency % over the last 14 days, Determination Score this week.
- Only verified data counts. Members can leave a group at any time.

### 6.8 Body details (added 2026-12-19)

- **Fields, all optional:** height (cm), weight (kg), birth year, and fitness level (`beginner | intermediate | advanced`).
  - Asked as a skippable onboarding step, and editable in Settings.
  - The UI offers kg/lb and cm/ft-in; storage is always metric.
- **Valid ranges:**
  - height 100–250 cm
  - weight 25–350 kg, one decimal place
  - birth year from 1925 to (current year − 13)
- **Weight log:**
  - Optional weigh-ins, at most one per local date; a new entry for the same date replaces the old one.
  - Progress shows a neutral trend chart.
  - No target weight, no "gain/lose" wording, no streak or points for weighing in.
- **BMI:**
  - Shown only when height and weight are both set: `weight / (height m)²`, rounded to one decimal place.
  - Shown as a plain number with the note: "BMI is a rough population measure, not a verdict on your health. For advice, talk to a qualified professional."
  - No category labels, colours or judgement.
  - If the user is under 18 (from birth year), BMI is not shown; a note explains that adult BMI doesn't apply.
- **Starting rep target:** only a suggestion. It is the default in Live set, and the user can always change it.

  | Level | Squats | Push-ups | Curls |
  |---|---|---|---|
  | No level / beginner | 8 | 5 | 8 |
  | Intermediate | 12 | 10 | 12 |
  | Advanced | 15 | 15 | 15 |

  ARC never raises a target on its own.
- **Privacy:**
  - Body details are never shared: not on the leaderboard, group pages or the recap share card.
  - They are never used in risk, streak or score.
  - `DELETE /me` removes them, along with the weight log.
- **Sex** is not collected: nothing uses it. Add it only if calorie estimates are added later.

### 6.9 Weekly plan and daily logs (added 2026-12-19)

- **Plan:**
  - Sessions per week (≤ the number of training days), the training days, and 1–3 exercises from squats, push-ups and curls.
  - Each exercise in the plan has sets (1–10) and reps per set (1–100).
  - The first plan is set at onboarding and starts the same day.
- **Changing the plan:**
  - The user can edit the plan any time in Settings › Your plan.
  - A change always starts **next Monday**, in the user's timezone. This week keeps the plan it started with, so the week stays consistent.
  - Until then, the app shows "New plan starts Mon <date>" with the pending plan. Editing again before Monday replaces the pending plan, and the user can cancel it.
  - Goals stay append-only history (`effectiveFrom`).
  - A lower weekly target accepted from a suggestion (§6.2) is the one exception: it starts the same day.
- **Daily log:**
  - Log workout shows today's plan as progress, e.g. "Squats: 1 of 3 sets recorded". Planned sets are never prefilled as done.
  - Only sets recorded by the camera in Live set are saved. Reps can't be typed in.
  - Saving as done or shorter needs at least one recorded set that day.
  - Sets recorded yesterday but not yet saved can still be saved under Yesterday.
  - A skipped day saves no sets.
- **Rep target in Live set:** the planned reps for that exercise. If the plan doesn't include the exercise, the fitness-level suggestion from §6.8 applies.
- **Energy and motivation removed:**
  - The Log screen no longer asks for them, and the API no longer requires them.
  - The motivation-trend risk trigger (§6.1) and the low-energy suggestion (§6.2) are gone.
  - Risk now comes from completion and missed days; the lighter-session suggestion now comes from sleep only.

## 7. AR rep counting

1. Ask for camera permission.
2. Show a guide for where to stand (side-on for all three exercises).
3. Check that the joints the exercise needs are visible.
4. Count one rep for each full down and up, using joint angles:

| Exercise | Joint angle | "Down" | "Up" |
| --- | --- | --- | --- |
| Squat | Knee (hip–knee–ankle) | below 100° | above 160° |
| Push-up | Elbow (shoulder–elbow–wrist) | below 90° | above 155° |
| Bicep curl | Elbow (shoulder–elbow–wrist) | below 50° | above 150° |

5. Start with these thresholds, then tune them on real people.
6. **Rep animation:** flames rise around the body in an anime style: small and blue at the feet at first, climbing and turning gold as the unbroken run grows (under 4 seconds between reps). A pause of 4 seconds or more fades them back. The last rep of the target gives one burst, then settles. The flames never cover or recolour the person.
7. If the body can't be found, draw the flames along the bottom edge.
8. On **Finish**, show the count (it can be lowered), then add the set to today's log with its verification result.

## 8. Screens

| Screen | Contents |
| --- | --- |
| Sign up / log in | Email and password |
| Onboarding | Name, training days, sessions per week, exercises with sets × reps (§6.9); optional body details (§6.8) |
| Consent and setup | Location opt-in and "I'm at my gym now" (skippable) |
| Home | Weekly arc, streak, Determination Score, risk and reasons, suggestion, Check in and Start buttons |
| Check-in result | Confirmed or not, distance, weather, points earned |
| Live set | Exercise picker, camera, rep count, flames, finish button |
| Log workout | Status, recorded sets against the plan, sleep, reason |
| Progress | Six-week chart, reps per exercise, usual week, best set, what changed |
| Groups | Create or join by code, leaderboard with three ranking tabs |
| Settings | Account, your plan, about you, gym location, delete all data |

**Style:** dark theme (Athletic Tech): near-black background (#101214), charcoal cards (#1B1F22), neon lime for actions, active states and progress (#C7FF3D), orange for achievements, fire and warnings (#FF6B35), off-white text (#F5F5F0), muted grey text (#92999B), dark grey dividers (#303538). Barlow Condensed for headings and Barlow for text.

[Screen mockups](https://claude.ai/artifact/W5Qzg6NgSL9aMhmtrzgwTr) (sample data, no working camera; does not yet include the new screens).

## 9. Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | Quick setup, one language across the project |
| Styling | Tailwind CSS | Fast mobile layouts |
| Charts | Recharts | Simple bar and line charts |
| Pose tracking | MediaPipe Pose Landmarker (`numPoses: 2`) | Runs in the browser, gives joints and a body mask; detecting 2 poses lets ARC notice a second person |
| Rep animation | HTML Canvas with a particle effect | Draws video, fire and body cut-out together |
| Recording | MediaRecorder | Records the canvas; format support varies by browser |
| Location | Browser Geolocation API | Built in, no extra service; distance checked in Lambda with the haversine formula |
| Weather | Open-Meteo API | Free, no key; called from Lambda with the gym coordinates |
| Login | Amazon Cognito | Managed auth |
| Backend definition | AWS Amplify Gen 2 | Defines auth, functions and data in TypeScript, deploys from Git |
| Hosting | AWS Amplify Hosting | Deploys from Git with HTTPS |
| API | Amazon API Gateway (HTTP API) with Cognito JWT authoriser | Small, simple endpoints; user ID comes from the token |
| Backend | AWS Lambda with TypeScript | No server to manage; shares rule code with the frontend |
| Database | Amazon DynamoDB | Fits per-user logs, groups and check-ins |

Skip SageMaker, SNS, EventBridge and a separate native app for this version.

**What counts as AI:** the pose model, which runs on the device. Drop-off risk, streaks and the Determination Score use transparent rules, and the pitch should say so.

**Region:** put Cognito, Lambda and DynamoDB in the same region.

**Cost:** the pose model runs on the phone, so counting reps adds no AWS cost.

## 10. Data model

| Record | Fields |
| --- | --- |
| Profile | userId, name, trainingDays, timezone, gymLat, gymLng, gymRadiusM, locationConsent, createdAt, heightCm, weightKg, birthYear, fitnessLevel |
| Goal | userId, effectiveFrom, weeklyGoal, trainingDays, plan (exercise, sets, reps), dailyGoal |
| Session | sessionId, userId, date, status, sleep, reason, durationSec, method, checkInId |
| Set | setId, sessionId, exercise, reps, durationSec, restSec, corrected, method, verified, unverifiedReason |
| CheckIn | checkInId, userId, timestamp, distanceM, accuracyM, confirmed, feelsLikeC, rain, points |
| Suggestion | suggestionId, userId, date, type, riskLevel, reasons, response |
| Group | groupId, name, inviteCode, ownerId, createdAt |
| GroupMember | groupId, userId, displayName, joinedAt |
| WeightEntry | userId, localDate, weightKg, createdAt |

`method` is camera for every new set. Older records may hold timer or manual. `dailyGoal` is the total planned sets for a training day, derived from the plan.

## 11. API

All endpoints need a Cognito token. The user ID always comes from the token, never from the request body.

| Method and path | Purpose |
| --- | --- |
| `GET /profile` | Return the profile, the current plan and any pending plan |
| `PUT /profile` | Create or update name, days, timezone, consents and body details |
| `PUT /goals` | Save the weekly plan: the first starts today, a change starts next Monday (§6.9) |
| `DELETE /goals/pending` | Cancel the pending plan |
| `GET /weights`, `PUT /weights/{date}`, `DELETE /weights/{date}` | Read, save or remove weigh-ins (§6.8) |
| `PUT /gym` | Save the gym location |
| `POST /checkins` | Check the location, fetch weather, award points |
| `POST /sessions` | Save a session and its camera-recorded sets |
| `GET /sessions` | List history |
| `GET /insights` | Return risk, reasons, suggestion, streak and score |
| `GET /recap` | Return the season recap and badges |
| `POST /suggestions/{id}/response` | Save accept or reject |
| `GET /groups` | List the caller's groups |
| `POST /groups` | Create a group |
| `POST /groups/join` | Join by invite code |
| `GET /groups/{id}/leaderboard` | Rankings for members only |
| `DELETE /groups/{id}/me` | Leave a group |
| `DELETE /me` | Delete all of the user's data and group memberships |

`POST /sessions` and `POST /checkins` work out "verified" and "points" on the server. The client never sends those values.

## 12. Four-day plan

| Day | Work | Done when |
| --- | --- | --- |
| 1 | Amplify Gen 2 setup, Cognito login, profile, goals, manual logging, deploy | A logged-in user's session saves and reloads online |
| 2 | Risk rules, streaks, progress chart, gym check-in, weather and Determination Score | The sample user is flagged with reasons, and a check-in earns points |
| 3 | Squat counting, rep animation, auto set logging, set timer; push-ups and curls if time | A camera set fills in the log |
| 4 | Groups and leaderboard, testing, rehearsal | The demo runs without help |

If time runs short, cut in this order:
1. Clip recording
2. Push-ups and curls (keep squats)
3. Body cut-out (flames around the edges instead)
4. Real groups (show a leaderboard with clearly labelled sample friends)

## 13. Testing

- Check each risk boundary: 49%, 50%, 74%, 75% and 3 misses in a row.
- Confirm rest days never count as misses and never break a streak.
- Check-in at 149 m and 151 m from the gym, and with accuracy worse than 100 m.
- Determination Score at each temperature band, before and after 8 am, with the weather service down, and past the weekly cap.
- Ask several people to do 10 reps of each exercise and note how often the count is exactly right.
- A set entered by hand is rejected, and "done" without a recorded set can't be saved.
- A second person walks into frame during a set: the set is saved as unverified.
- The leaderboard never shows risk, reasons, sleep or motivation.
- `DELETE /me` removes the user's records and takes them out of every group.
- Deny location: workouts still count. Deny the camera: ARC explains why it can't record and offers another try.
- Test on an ordinary phone, including iPhone Safari if you can.

## 14. Demo

1. Show a fictional user, labelled as sample data, with a usual week of 4 sessions.
2. Show attendance falling to 1 session. ARC flags high risk and explains why.
3. The user accepts a 2-session target.
4. Check in "at the gym" on a cold morning and show the Determination points.
5. Do a few live squats with a low rep target so the flames build quickly. The set fills in the log as verified.
6. A teammate steps into frame: the set is saved as unverified and doesn't count on the leaderboard.
7. Show the friends' leaderboard updating.
8. Keep a backup video ready.

## 15. Limits and future work

**Limits:**
- Camera counts can be wrong, and sleep and reasons are self-reported.
- Only squats, push-ups and curls can be recorded, and a phone without a working camera can't log a workout.
- Location can be faked with GPS-spoofing apps.
- ARC can't tell whether the person on camera is the account owner.
- Pose tracking can vary with lighting, clothing and camera angle; test on a diverse group.
- A four-day test cannot show that ARC predicts quitting or improves retention.

**Future work:** wearable data, more exercises, friend challenges, a native app for stronger location checks, and learning which suggestions help each user.
