---
name: push-phase
description: After a finished phase or feature, run all checks, commit with a Conventional Commit and push this agent's branch, then report to the organizer.
---

1. Run `git status` and `git diff --stat`. Make sure only files in your own area (per CLAUDE.md ownership) changed; stop and report if not.
2. Run `/test-project`. If anything fails, stop: fix it or report it. Never push failing work.
3. Stage only the relevant files (never `.env*`, `amplify_outputs.json`, credentials or images).
4. Commit `type(scope): summary` with a body listing the spec requirement IDs (F#) covered and the test results, ending with:
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
5. Run `git push -u origin HEAD`.
6. Report:
   - the branch and commit SHA
   - the files changed
   - the real test results
   - the limitations
   - what other agents need to know (contract or type changes)

   This final message reaches the organizer session, which merges into `main` after verifying.
