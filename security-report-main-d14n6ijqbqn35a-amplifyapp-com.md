# Security & Quality Re-assessment: round 2

**Target:** https://main.d14n6ijqbqn35a.amplifyapp.com and its API (`345j2moky6.execute-api.us-east-1.amazonaws.com`)
**Date:** 2026-12-19 · **Code:** `main` @ `cfed379` · **Build live:** Amplify job 8
**Method:** black-box only, with no sign-in: curl probes, the in-app browser, and AWS CLI reads of the dev account's config. Non-destructive: no accounts were created, no passwords were typed, and no data was changed.

## Summary

All 8 findings from round 1 are closed, or need no fix by design. Round 2 found no new Critical, High or Medium issues.

| ID      | Severity | Finding                                                                           | Status        | Fix                                                                                                                                                            | Verified live                                                                                                                                                |
| ------- | -------- | --------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-001 | Critical | Demo mode skips email confirmation on sign-up                                     | Fixed         | Demo and real sign-in are kept apart. In demo, `/auth` shows only "Exit demo". Exiting, signing out and a real sign-in all clear the flag (frontend `2c6917a`) | Yes: in demo, `/auth` showed no forms; after Exit and a reload the flag was `null` and there was no banner                                                   |
| SEC-002 | Critical | Unconfirmed accounts get stuck                                                    | Fixed         | "Resend code" button. A login that needs confirmation and an "already signed up" sign-up both open the confirm step (`2c6917a`)                                | Mock e2e only: confirming needs a real unconfirmed account                                                                                                   |
| SEC-003 | High     | Raw Cognito errors reveal which emails have accounts                              | Fixed         | `src/auth/errors.ts` maps errors to fixed text. Forgot password always shows the same notice. Cognito `PreventUserExistenceErrors=ENABLED` (backend `51e29be`) | Yes: a made-up email shows "If an account exists for that email, we've sent a reset code." CLI confirms `ENABLED`                                            |
| SEC-004 | High     | Sign-up behaves differently in demo mode                                          | Fixed         | Same fix as SEC-001                                                                                                                                            | Yes                                                                                                                                                          |
| SEC-005 | Medium   | Soft 404: every path returned 200                                                 | Fixed         | Only the app's real routes rewrite to `index.html` (`amplify-rewrites.json`, `cfed379`)                                                                        | Yes: `/auth`, `/log`, `/groups/abc` give 200; `/admin/`, `/.env`, `/robots.txt` and missing assets give 404 (`/admin` gets Amplify's 301 to `/admin/` first) |
| SEC-006 | Low      | Password rule not visibly enforced on the server                                  | Fixed         | Policy set in `amplify/backend.ts` and covered by a synth test (`51e29be`)                                                                                     | Yes: CLI shows min 8 characters, with upper case, lower case, a number and a symbol required                                                                 |
| SEC-007 | Info     | Cognito and API IDs in the JS bundle                                              | No fix needed | Amplify needs them on the client. The API refuses unauthenticated calls                                                                                        | Yes: every route probed returns 401 without a token or with a forged token                                                                                   |
| SEC-008 | Info     | Demo flag survives Exit                                                           | Fixed         | Same fix as SEC-001                                                                                                                                            | Yes                                                                                                                                                          |
| Extra   | High     | Phone login crash: "Failed to fetch dynamically imported module" after a redeploy | Fixed         | A failed auth import is no longer cached. The page reloads once, then shows a plain "app was updated" message (`5247e30`)                                      | Unit test only. Root cause confirmed live: the old chunk returns 404                                                                                         |

## Clean areas (round 2)

- **Transport:** `http` redirects (301) to `https`. HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy and CSP (frame-ancestors, object-src, base-uri) are present on pages and assets.
- **API auth:** `/sessions`, `/insights`, `/groups`, `/groups/x/leaderboard`, `/checkins`, `/profile` and `DELETE /me` all return 401 without a token, and 401 with an unsigned `alg:none` token. Unknown routes return a plain `{"message":"Not Found"}` with no stack trace.
- **Bundle:** no source maps are served, and no secret-key patterns (AKIA…, private keys, secretAccessKey) were found.
- **Demo app on a 375 px phone:** Home, Progress, Groups, Settings and Log load with no console errors and no sideways scroll.
- **Code checks on `main`:** lint, typecheck and unit tests pass (543 passed, 2 todo). Playwright: 118 passed, 4 skipped, 0 failed.

## Not tested (needs credentials or tools I don't have)

- Anything after sign-in on the live site: IDOR between users, group membership checks, face and check-in flows. My credential rules don't allow typing the QA password on `main.…amplifyapp.com`. Either run `npx playwright test --project=live` yourself, or set up a `staging.` branch for me to test.
- Confirming SEC-002's resend-code flow against real Cognito; that needs a real unconfirmed account.
- Rate limiting and brute-force resistance: out of scope for a non-destructive scan. Cognito has its own lockout, and the API stage is throttled at 20 req/s.
- Strix-based skills (owasp-top-10-testing, api-security-testing, application-security-testing, find/fix-…-with-strix) were not used: they need the Strix CLI, which isn't installed here. Firebase, Kubernetes, GCP-WAF and Better Auth skills don't apply to this AWS/Cognito stack. The CI/CD skill doesn't apply either, because there are no `.github/workflows` files.

## Remaining low-priority items

1. A full Content-Security-Policy (`default-src`/`script-src`) needs a Report-Only trial first, so it doesn't break MediaPipe, Liveness or Cognito.
2. When a route is added in `src/App.tsx`, it must also be added to `amplify-rewrites.json`, or deep links to it will 404. This is noted in `docs/deploy.md`.
