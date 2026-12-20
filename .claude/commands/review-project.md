---
name: review-project
description: Security, privacy and code review of the current branch's changes against CLAUDE.md and the arc-domain skill.
---

1. Read `CLAUDE.md` and load the `arc-domain` skill.
2. Get the diff: `git diff main...HEAD` (or the staged/working changes if on main).
3. Check each item and report pass/fail with file:line:
   - userId only from the JWT; no cross-user reads; group data member-only
   - Zod validation on every handler input; no stack traces in responses
   - no secrets, ARNs or account IDs in code; `.env*` and `amplify_outputs.json` not committed
   - CORS restricted; least-privilege IAM
   - the server decides `verified`, `confirmed` and `points`
   - leaderboard exposes only displayName, streak, consistencyPct, determinationScore
   - no images of people stored; no location history; consent checks on location routes
   - `DELETE /me` covers groups and all tables
   - loading/empty/error states; reduced-motion respected; only camera sets can be logged
   - safety and tone: no shaming, no medical advice, pain → see a professional
   - spec drift: a behaviour that differs from `docs/ARC_Final_Project.md`
4. Run `/test-project` and include its real results.
5. Output the findings ranked by severity with the owning agent. Do not edit files.
