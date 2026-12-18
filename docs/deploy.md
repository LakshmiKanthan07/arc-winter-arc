# Deploying ARC to AWS

AWS deployment is the **last** step, after testing and the security review. Deploy to your own `ampx sandbox` first; never point any tool at production data.

Everything (Cognito, the HTTP API, 6 Lambdas, the DynamoDB table, the Rekognition collection, IAM) is defined in `amplify/`. Nothing is created by hand in the console.

## 0. Before you start

- An AWS account and a profile with admin rights for the first deploy (`aws configure sso` or `aws configure --profile arc`).
- Node 22 (Lambdas run on Node 22), with `npm ci` passing.
- `npm run lint && npm run typecheck && npm test` passing.
- **Pick a region where Rekognition Face Liveness is available.** Not every region has it. Check the "Face Liveness" row of the AWS regional services list before you choose. `us-east-1` has it. If you want India for latency or DPDP data residency, confirm `ap-south-1` is listed before using it. Cognito, API Gateway, Lambda and DynamoDB all live in the same region.
- Bootstrap CDK once per account and region: `npx cdk bootstrap aws://<ACCOUNT_ID>/<REGION>`. The sandbox will also prompt for this.

## 1. Personal sandbox (dev)

```powershell
$env:AWS_PROFILE = "arc"; $env:AWS_REGION = "us-east-1"
```

```powershell
$env:ARC_ALLOWED_ORIGINS = ""; npx ampx sandbox
```

- This deploys a stack named after your user and writes `amplify_outputs.json` in the repo root. That file is gitignored; **never commit it**.
- `amplify_outputs.json` → `custom.API.arcApi.endpoint` is the API URL the frontend reads. Cognito config is under `auth`.
- CORS: `localhost:5173` (http and https) is always allowed. Extra origins come from `ARC_ALLOWED_ORIGINS` (comma-separated, no trailing slash). It is read **at synth time** in `amplify/backend.ts`, so it must be set in the shell that runs `ampx sandbox` / the build, not on the Lambda.
- Seed the demo data into **your sandbox table only**:
  ```powershell
  $env:ARC_TABLE = "<table name from the data stack>"; npx tsx scripts/seed-demo.ts --sandbox
  ```
- Run the app against it: `npm run dev`, then open it over HTTPS (camera, location and liveness all need a secure context).
- Tear down: `npx ampx sandbox delete`. The DynamoDB table has `RemovalPolicy.RETAIN`, so delete it by hand afterwards if you want it gone (it holds only sandbox data).

## 2. Hosted deploy (Amplify Hosting, branch `main`)

1. In the Amplify console, **Create app → GitHub** and pick `LakshmiKanthan07/arc-winter-arc`, branch `main`. Choose the region from step 0.
2. Under **Environment variables**, add
   `ARC_ALLOWED_ORIGINS = https://main.<appId>.amplifyapp.com` (plus any custom domain, comma-separated). You learn the `<appId>` after creating the app; set the variable, then redeploy.
3. Build settings (`amplify.yml`, add it to the repo or paste it in the console):
   ```yaml
   version: 1
   backend:
     phases:
       build:
         commands:
           - npm ci
           - npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID
   frontend:
     phases:
       build:
         commands:
           - npm run build
     artifacts:
       baseDirectory: dist
       files:
         - '**/*'
     cache:
       paths:
         - node_modules/**/*
   ```
   `pipeline-deploy` deploys the backend and writes `amplify_outputs.json` before the frontend build, so Vite bundles the right config.
4. Push to `main` (the organizer does this). Watch the build in the console.
5. SPA rewrite: in **Rewrites and redirects**, add `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|wasm|task)$)([^.]+$)/>` → `/index.html` (200), so deep links like `/live` load.

## 3. What the deploy creates (and what to check)

| Resource                                                                  | Where                             | Check after deploy                                                                                                                                |
| ------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cognito user pool (email login) + identity pool                           | `amplify/auth/resource.ts`        | Sign up a test user; the authenticated role may call only `rekognition:StartFaceLivenessSession`                                                  |
| HTTP API `arcApi`, JWT authoriser on every route                          | `amplify/api.ts`                  | `curl <endpoint>/profile` with no token → **401**                                                                                                 |
| Stage throttling 20 req/s, burst 40 (account-wide per stage)              | `amplify/api.ts` `THROTTLE`       | Raise only if the demo hits 429s                                                                                                                  |
| 6 Lambdas, Node 22, 10 s, 256 MB                                          | `amplify/functions/*/resource.ts` | CloudWatch logs contain no names, emails, coordinates or images                                                                                   |
| Per-function DynamoDB actions on the table and its indexes only (no Scan) | `amplify/iam.ts`                  | An `AccessDeniedException` in a Lambda log means a repo call outgrew its list: update `TABLE_ACTIONS` and `REPO_ACTIONS` in `amplify/iam.test.ts` |
| DynamoDB table + `byUser` GSI, TTL on `ttl`                               | `amplify/data/tables.ts`          | Face-check records expire on their own                                                                                                            |
| Rekognition collection `arc-faces-<stack>`                                | `amplify/backend.ts`              | Created by CDK, deleted with the stack. Do not create it by hand                                                                                  |

## 4. Smoke test (sandbox or hosted)

1. Sign up, finish onboarding → `GET /profile` returns the profile.
2. Log a manual session → appears on Home and in `GET /insights`.
3. Opt in to location, set the gym, check in at the gym → `confirmed: true`, points shown.
4. Opt in to face, enrol (liveness), log a set with verification → `verified`.
5. Create a group, join from a second account, open the leaderboard → only name, streak, consistency %, Determination Score are visible.
6. `DELETE /me` → the face is gone from the collection (`aws rekognition list-faces --collection-id <id>` shows no face for that user) and the user's records are gone.

## 5. Cost notes (approximate; check current AWS pricing before relying on them)

- **Rekognition Face Liveness** is billed per liveness check and is the main cost driver. Each enrol and each liveness-verified set is one check. It is a cent or two per check in us-east-1 at the time of writing; there is a limited free tier for new accounts.
- **Face search / IndexFaces / face storage**: billed per image API call (well under a cent each) plus a small monthly charge per stored face. We store one face vector per opted-in user.
- **Lambda, API Gateway HTTP API, DynamoDB on-demand, Cognito**: a hackathon demo stays inside or close to the free tier.
- **Open-Meteo** is free and needs no key.
- Set an **AWS Budget** alert (for example $5) on the account before the demo.
- Delete the sandbox and the hosted branch after judging if you don't need them.

## 6. Known limits

- The open human questions (early bonus when the weather API is down; the "3 in a row" rule) ship with the current defaults. See `docs/api-contract.md`.
- Leaderboard numbers are stored on each membership and refreshed on every write. If a refresh fails, the old numbers show until that member's next write or the next day.
- Throttling is per stage, not per user.
