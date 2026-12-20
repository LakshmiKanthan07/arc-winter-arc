# ARC — pitch outline (5 minutes)

> **Don't just start your Winter Arc. Finish it.**

Rule for every slide: only claim what we can show. No accuracy or retention numbers. We have not measured them, and the spec says a 4-day test can't show them.

---

## 1. Hook (20 s)

Everyone starts a "Winter Arc" in December. By week three, college or work pressure, tiredness and slow results turn one missed session into five. Most fitness apps **record** the miss. ARC **responds** to it.

## 2. The problem (30 s)

- Motivation fades and the routine slips quietly. Nobody notices until it's gone.
- Generic reminders ("Time to work out!") ignore _why_ someone is slipping.
- Logging is tedious, so people stop logging, then stop going.

## 3. What ARC does (40 s): four ideas

1. **Early warning:** compares you with _your own_ last 14 days and gives a Low / Moderate / High drop-off risk **with the reasons**.
2. **One manageable fix:** a single suggestion matched to the signal (restart gradually, lighter session, shorter workout, move a day, lower the target). You accept or reject it.
3. **Fun, honest logging:** the phone camera counts reps on-device and builds a fire effect as you keep going. Sets log themselves.
4. **Turning up counts:** location-confirmed gym check-ins earn a **Winter Determination Score**, more when it's cold or early. Only sets the camera counted are logged, which keeps a friends' leaderboard fair.

## 4. Live demo (2 min 30 s): spec §14, sample data, labelled on screen

1. Sample user "Arjun": a steady 4 sessions/week slides to 2, then 1. ARC flags **High risk** and shows _why_: "Only 2 of 8 planned sessions done in the last 14 days" and "3 planned sessions missed in a row".
2. Accept the suggestion: a 2-session weekly target. The goal history doesn't rewrite past weeks.
3. Cold-morning check-in: points breakdown (base + cold + early).
4. Live squats with a target of 3. Blue flames start at the feet, turn gold, and burst on the last rep. The set logs as **Verified**.
5. A teammate steps into frame: the set saves as **unverified** and doesn't count on the leaderboard.
6. The friends' leaderboard updates (verified data only).

**Live demo:** open the app at `/?demo=1`.
**Backup:** `demo-assets/arc-demo-backup-2026-12-18.webm` (local, not in git). Re-record with `npx playwright test --project=demo-video`.

## 5. How it's built (40 s)

```mermaid
flowchart LR
  subgraph Phone["Phone browser (React + TS, HTTPS)"]
    UI[Screens + Recharts]
    Pose["MediaPipe Pose (on-device)<br/>rep counting + fire canvas"]
  end
  UI -->|Cognito JWT| APIGW[API Gateway HTTP API<br/>JWT authoriser + throttling]
  APIGW --> L[Lambda (TypeScript)<br/>profile · sessions · insights<br/>checkins · groups]
  L --> DDB[(DynamoDB)]
  L --> OM[Open-Meteo weather]
  Cognito[Cognito user pool] -.-> UI
  Amplify[Amplify Gen 2 + Hosting] -.-> L
```

- **What counts as AI:** MediaPipe pose estimation (on the phone). It is the only AI in ARC.
- **What's rules:** risk, suggestions, streaks and the Determination Score are transparent rules in `shared/rules/`, shared by the frontend and the Lambdas, so we can always explain a result.
- **AWS:** Amplify Gen 2, Cognito, API Gateway, Lambda, DynamoDB.

## 6. Responsible by design (30 s)

- Workout video never leaves the phone, and ARC has no face recognition.
- Location is read only on tap. We store the distance and the result, never a location history.
- Location is a separate opt-in (India's DPDP Act 2023). One tap deletes everything.
- No shaming. Rest days never break a streak. Pain or injury → "see a qualified professional". No pushing extra reps.
- Friends see only name, streak, consistency % and Determination Score. Never risk, sleep or mood.

## 7. Engineering quality (15 s)

- Built by four specialist AI agents (frontend, backend, data, QA) with a human lead reviewing every merge.
- Hundreds of unit and handler tests on the rules and APIs, plus mobile browser tests in Chromium and WebKit. Quote the **current** numbers from `docs/test-report.md` on the day; don't round up.

## 8. Limits & next (15 s)

- **Limits:**
  - sleep and reasons are self-reported
  - camera counts can be wrong
  - GPS can be spoofed
  - ARC can't tell who is on camera
  - risk thresholds are starting points, not validated predictions
- **Next:**
  - wearables
  - more exercises
  - a native app for stronger location checks
  - learning which suggestions actually help each user

## Likely judge questions

| Question                               | Answer                                                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Is the risk model ML?"                | No, and on purpose: transparent rules we can explain. ML needs real longitudinal data we don't have yet.                                                                                                |
| "How accurate is rep counting?"        | We measure it with our real-device test script (10 reps × several people); quote only the measured result.                                                                                              |
| "Can't someone fake the gym check-in?" | Yes, with GPS spoofing; it's in our limits. It only affects the leaderboard score, never the user's own streak.                                                                                         |
| "Can't someone fake a workout?"        | Reps can't be typed in: only sets the camera counted are logged, and a second person in frame makes the set unverified. Someone else could still do the reps alone on your phone; that's in our limits. |
| "Cost?"                                | Counting runs on the phone, so reps add no AWS cost. The backend is serverless; see `docs/deploy.md`.                                                                                                   |
