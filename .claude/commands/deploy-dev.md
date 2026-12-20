---
name: deploy-dev
description: Deploy ARC to the personal AWS dev sandbox (never production) and smoke-test it.
---

1. Confirm the AWS credentials are a dev profile: run `npx ampx sandbox --help` and check `AWS_PROFILE`. If none are configured, stop and tell the user what's missing.
2. Run `/test-project`. Stop if anything fails.
3. Run `npx ampx sandbox --once` to deploy the backend to the personal sandbox and generate `amplify_outputs.json` (gitignored).
4. Optionally seed: `npx tsx scripts/seed-demo.ts` (sample data, dev only).
5. Run `npm run dev` and smoke-test sign-in, the workout log and `GET /insights`, using the Playwright MCP or `npm run test:e2e`.
6. Report the stack outputs (API URL, region), the smoke results and anything not verified. Never deploy or point at production. Frontend hosting deploys through Amplify Hosting from the `main` branch once it's connected in the console.
