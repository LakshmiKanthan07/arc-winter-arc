---
name: test-project
description: Run every ARC check (lint, typecheck, unit, e2e) and report real results.
---

1. Run `npm run lint` and capture the output.
2. Run `npm run typecheck` and capture the output.
3. Run `npm test -- --run` (Vitest: unit + handler tests) and capture the pass/fail counts.
4. If `src/` changed or $ARGUMENTS contains `e2e`, run `npm run test:e2e` (Playwright, mobile viewport).
5. Report a table with each step, the command, pass/fail and counts. For each failure give the file:line, test name and the error message.
6. Do not edit any file. Do not re-run with weakened assertions. Do not claim a pass for a step you didn't run; mark it "not run" with the reason.
