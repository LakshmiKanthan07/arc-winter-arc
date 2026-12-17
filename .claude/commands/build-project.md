---
name: build-project
description: Typecheck and build the ARC frontend and backend; report errors with file paths.
---

1. Run `npm ci` if `node_modules` is missing or `package-lock.json` changed.
2. Run `npm run typecheck`.
3. Run `npm run build` (Vite production build).
4. If AWS credentials are available, run `npx ampx sandbox --once` only when $ARGUMENTS contains `backend`; otherwise say the backend synth/deploy was not run.
5. Report the result of each step, the bundle size from the Vite output, and every error with its file:line.
6. Do not modify source files to "fix" the build unless asked; list the needed fixes and the owning agent instead.
