Code shared by the frontend (`src/`) and the Lambdas (`amplify/functions/`).

- `types.ts` — entities, enums and Zod schemas (owner: data-dynamo)
- `rules/` — pure business rules: risk, suggestion, streak, score, haversine (owner: backend-api)

Keep everything here pure: no AWS SDK, no DOM, no I/O.
