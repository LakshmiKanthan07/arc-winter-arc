# ARC — Finish your Winter Arc

ARC is a mobile-first web app that notices when a gym routine is slipping and suggests one manageable fix. It counts reps with the phone camera, confirms gym visits by location, rewards cold-weather attendance with a Winter Determination Score, and verifies faces for a friends' leaderboard.

Built for Amazon Winter Hacks. Stack: React + TypeScript + Vite + Tailwind, AWS Amplify Gen 2, Lambda, API Gateway, DynamoDB, Cognito, Rekognition.

- Spec: [docs/ARC_Final_Project.md](docs/ARC_Final_Project.md)
- Project rules for AI agents: [CLAUDE.md](CLAUDE.md)
- Harness setup (agents, skills, MCP, commands): [docs/HARNESS.md](docs/HARNESS.md)

## Run locally

```bash
npm install
npm run dev
npm run lint && npm run typecheck && npm test
```
