# ARC — Finish your Winter Arc

> **Don't just start your Winter Arc. Finish it.** Built for Amazon Winter Hacks.

ARC is a mobile-first web app that notices when a gym routine is slipping and suggests **one manageable fix** before you quit.

- **Drop-off risk with reasons:** Low / Moderate / High, worked out against _your own_ last 14 days.
- **One suggestion** matched to the signal (restart gradually, lighter session, shorter workout, move a day, lower the target). You accept or reject it.
- **AR rep counter:** the phone camera counts squats, push-ups and curls on-device, and a fire effect builds as you keep going. Sets log themselves.
- **Gym check-in by location** and a **Winter Determination Score** that rewards turning up when it's cold or early.
- **Camera-verified sets** keep a private **friends' leaderboard** fair: only sets the camera counted are logged.

Reps can't be typed in. A skipped day can always be logged, and nobody loses a streak for not sharing location.

## What's AI and what's rules

| AI                                   | Transparent rules (`shared/rules/`)                                |
| ------------------------------------ | ------------------------------------------------------------------ |
| MediaPipe pose estimation, on-device | Drop-off risk and its reasons                                      |
|                                      | Suggestion choice, streaks, Determination Score, check-in distance |

## Architecture

React + TypeScript + Vite + Tailwind on the phone → API Gateway HTTP API (Cognito JWT, throttled) → TypeScript Lambdas → DynamoDB, Open-Meteo. The backend is defined with AWS Amplify Gen 2, and the frontend is hosted on Amplify Hosting. Diagram: [docs/PITCH.md](docs/PITCH.md#5-how-its-built-40-s).

## Privacy & safety

- Workout video never leaves the phone. ARC has no face recognition.
- Location is read only on tap; no location history.
- Location is a separate opt-in. One tap deletes everything.
- No shaming, no medical advice. Pain or injury → see a qualified professional.

## Run locally

```bash
npm ci
npm run dev                 # mock API + sample data; no AWS needed
npm run lint && npm run typecheck && npm test
npm run test:e2e            # Playwright, mobile Chromium + WebKit
```

After any `npm install` that changes dependencies, run `npm run fix-lock` (see [CLAUDE.md](CLAUDE.md)).

## Docs

| Doc                                                                                 | What                                                           |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [docs/ARC_Final_Project.md](docs/ARC_Final_Project.md)                              | Product spec (source of truth)                                 |
| [docs/api-contract.md](docs/api-contract.md)                                        | Every API route, request/response, errors                      |
| [docs/data-model.md](docs/data-model.md)                                            | DynamoDB tables, keys, access patterns                         |
| [docs/test-plan.md](docs/test-plan.md) · [docs/test-report.md](docs/test-report.md) | Requirement → test map; latest real results                    |
| [docs/deploy.md](docs/deploy.md)                                                    | AWS deploy checklist                                           |
| [docs/PITCH.md](docs/PITCH.md)                                                      | Demo script and pitch outline                                  |
| [docs/HARNESS.md](docs/HARNESS.md)                                                  | How the AI agent team is set up (agents, skill, MCP, commands) |

## Limits

- Camera counts can be wrong, GPS can be spoofed, and ARC can't tell who is on camera.
- Risk thresholds are starting points to test, not validated predictions.
