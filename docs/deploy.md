# Deploying ARC to AWS: copy-paste checklist

AWS deployment is the **last** step, after testing and the security review. Deploy to **your own sandbox** first, and never point any tool at production data.

Everything is defined in `amplify/`: Cognito, the HTTP API, 6 Lambdas, the DynamoDB table, the Rekognition collection and IAM. Nothing is created by hand in the console. `amplify/backend.synth.test.ts` already synthesises the whole backend without credentials in `npm test`, so CDK errors show up before you deploy.

Commands are PowerShell, run from the repo root. Tick each box as you go.

## A. One-time setup (≈15 min)

- [ ] **Install the AWS CLI** (then open a new terminal):
  ```powershell
  winget install -e --id Amazon.AWSCLI
  ```
- [ ] **Create a profile `arc-dev`**. You type the access key yourself; never paste it into chat or commit it. Use an IAM user or role in **your own dev account** with admin rights, which the first CDK deploy needs.
  ```powershell
  aws configure --profile arc-dev
  ```
  When asked for the default region, enter the one you pick in the next step. Output format: `json`.
  (If your account uses IAM Identity Center, run `aws configure sso --profile arc-dev` instead.)
- [ ] **Pick the region.** It must support **Rekognition Face Liveness**. Check the AWS regional services list before choosing. `us-east-1` supports it. For India (latency or DPDP data residency), use `ap-south-1` only after confirming Face Liveness is listed there. All of ARC goes in this one region.
- [ ] **Check the profile works** (prints your account number):
  ```powershell
  aws sts get-caller-identity --profile arc-dev --query Account --output text
  ```
- [ ] **Bootstrap CDK** once per account and region (replace both values):
  ```powershell
  npx cdk bootstrap aws://<ACCOUNT_ID>/<REGION> --profile arc-dev
  ```
- [ ] **Set a budget alert** (for example $5) in the AWS Billing console. See the cost notes in section E.
- [ ] Local checks pass:
  ```powershell
  npm ci; npm run lint; npm run typecheck; npm test
  ```

## B. Deploy your sandbox (≈10 min first time)

- [ ] Start the sandbox and leave it running. It redeploys when files in `amplify/` change.
  ```powershell
  npx ampx sandbox --profile arc-dev
  ```
  Wait for `Deployment completed`. It writes **`amplify_outputs.json`** in the repo root. That file is gitignored; **never commit it**.
  CORS always allows `localhost:5173`. To allow another origin, such as a phone on your LAN, set `$env:ARC_ALLOWED_ORIGINS = "https://192.168.1.20:5173"` in the same terminal **before** `ampx sandbox`. It's read at synth time, comma-separated, with no trailing slash.
- [ ] In a **second terminal**, load the outputs for the next steps:
  ```powershell
  $o = Get-Content amplify_outputs.json | ConvertFrom-Json; $env:AWS_PROFILE = "arc-dev"; $env:AWS_REGION = $o.auth.aws_region; $o.custom
  ```
  You should see `API.arcApi.endpoint`, `arcTable` and `arcFaceCollection`.
- [ ] **Auth check.** With no token, the API must answer **401**:
  ```powershell
  curl.exe -s -o NUL -w "%{http_code}`n" "$($o.custom.API.arcApi.endpoint)profile"
  ```

## C. Seed the demo (≈5 min)

- [ ] Run the app and **sign up a dedicated demo account** (not your personal email; the seed's `--reset` wipes that user's data):
  ```powershell
  npm run dev
  ```
  Open http://localhost:5173, sign up, confirm the emailed code, and finish onboarding.
- [ ] Get that account's Cognito `sub` (replace the email):
  ```powershell
  $sub = aws cognito-idp admin-get-user --user-pool-id $o.auth.user_pool_id --username demo@example.com --query "UserAttributes[?Name=='sub'].Value" --output text; $sub
  ```
- [ ] Seed the sample data into **your sandbox table** under that user. This adds 6 weeks of history, a cold-morning check-in, verified sets and a demo group with 3 sample friends:
  ```powershell
  $env:ARC_TABLE = $o.custom.arcTable; npx tsx scripts/seed-demo.ts --sandbox --user $sub --reset
  ```
  `--reset` first clears that user's own records. Leave it off to add to existing data. Add a date (`2026-12-20`) to seed relative to the demo day; the default is today in Asia/Kolkata. (`--user` landed on `agent/data` as e006365; if `main` doesn't have it yet, merge that first.)
- [ ] Reload the app: Home shows the streak, risk and a suggestion; the Group tab shows the demo leaderboard.

## D. Smoke test (≈10 min, on a phone over HTTPS for camera/location/liveness)

For a phone on the same Wi-Fi: `$env:HTTPS = "1"; npm run dev`, then open the LAN URL it prints and accept the self-signed certificate. Add that origin to `ARC_ALLOWED_ORIGINS` (section B).

- [ ] Log a manual session → it appears on Home and in history.
- [ ] Opt in to location, set the gym at the gym, and check in → confirmed, with points shown.
- [ ] Opt in to face, enrol (liveness), and do a camera set with verification → the set is marked verified.
- [ ] Join the demo group from a second account → the leaderboard shows only name, streak, consistency % and Determination Score.
- [ ] Delete the second account (Settings → delete) → its face is gone:
  ```powershell
  aws rekognition list-faces --collection-id $o.custom.arcFaceCollection --query "Faces[].ExternalImageId"
  ```
- [ ] Logs are clean: in CloudWatch, the `/aws/lambda/*arc*` logs contain no names, emails, coordinates or images, and no `AccessDeniedException`. An access error means a repository call outgrew its IAM list: update `TABLE_ACTIONS` in `amplify/iam.ts` and `REPO_ACTIONS` in `amplify/iam.test.ts`.

**Tear down** when you're done. In sandbox mode Amplify **deletes the table too** (the `RETAIN` in `tables.ts` applies to branch deploys only); re-run section C to rebuild it.

```powershell
npx ampx sandbox delete --profile arc-dev
```

## E. Hosted deploy (Amplify Hosting, branch `main`), after the sandbox works

- [ ] Amplify console → **Create app → GitHub** → `LakshmiKanthan07/arc-winter-arc`, branch `main`, in the same region. It picks up **`amplify.yml`** from the repo: `npm ci`, then `ampx pipeline-deploy`, then `npm run build`, serving `dist/` on Node 22.
- [ ] **Environment variables:** `ARC_ALLOWED_ORIGINS` = `https://main.<appId>.amplifyapp.com` (plus any custom domain, comma-separated). The `<appId>` is in the app's URL; set the variable, then **Redeploy this version**.
- [ ] **Rewrites and redirects** (a console/CLI setting; `amplify.yml` can't hold it). Rules live in `amplify-rewrites.json`: (1) the app's own routes rewrite to `/index.html` (200); (2) any other path without a dot (`/^\/[^.]+$/`, which deliberately excludes `/`, or it loops) redirects 302 to `/`, so a mistyped page never shows a blank browser error. Paths with a dot (`/.env`, missing assets) get Amplify's real 404, which the app's chunk-reload logic relies on. Amplify's `404` rule type redirects to a page that answers 200, so don't use it. Apply with:
      `aws amplify update-app --app-id <appId> --custom-rules file://amplify-rewrites.json`
      When you add a route in `src/App.tsx`, add it to the first rule too.
- [ ] Run section D against the hosted URL. Branch deploys **keep** the table on delete.

## What the deploy creates

| Resource                                                                                         | Defined in                                       | Checked by                                     |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------- |
| Cognito user pool (email) + identity pool; signed-in role may only start a liveness stream       | `amplify/auth/resource.ts`, `amplify/backend.ts` | `backend.synth.test.ts`                        |
| HTTP API `arcApi`, JWT authoriser on all 19 routes, CORS allow-list                              | `amplify/api.ts`                                 | `api.test.ts`, `backend.synth.test.ts`, step B |
| Stage throttling 20 req/s, burst 40 (per stage, not per user) → `429`                            | `amplify/api.ts` `THROTTLE`                      | both synth tests                               |
| 6 Lambdas, Node 22, 10 s; 1024 MB (profile, sessions, insights, checkins), 512 MB (groups, face) | `amplify/functions/*/resource.ts`                | `backend.synth.test.ts`                        |
| Per-function DynamoDB actions on the table + indexes only (no Scan)                              | `amplify/iam.ts`                                 | `iam.test.ts`, `backend.synth.test.ts`, step D |
| DynamoDB table, `byUser` GSI, TTL on `ttl`                                                       | `amplify/data/tables.ts`                         | `backend.synth.test.ts`                        |
| Rekognition collection (face vectors only; no images)                                            | `amplify/backend.ts`                             | `backend.synth.test.ts`, step D                |

## Cost notes (approximate; check current AWS pricing)

- **Rekognition Face Liveness** is the main cost: billed per check (each enrol and each liveness-verified set). It's a cent or two per check in us-east-1 at the time of writing, with a limited free tier for new accounts.
- **Face search / IndexFaces / stored faces:** well under a cent per call, plus a small monthly charge per stored face (one per opted-in user).
- **Lambda, HTTP API, DynamoDB on-demand, Cognito:** a hackathon demo stays in or near the free tier. **Open-Meteo** is free with no key.
- Delete the sandbox and the hosted branch after judging if you don't need them.

## Known limits

- The open human questions (early bonus when the weather API is down; the "3 in a row" rule; how far back sessions can be logged, currently today + yesterday) ship with the current defaults. See `docs/api-contract.md`.
- Leaderboard numbers are stored on each membership and refreshed on every write. If a refresh fails, the old numbers show until that member's next write or the next day.
- Not covered without AWS: Face Liveness region support, IAM at runtime, service quotas. Sections B–D cover these.
