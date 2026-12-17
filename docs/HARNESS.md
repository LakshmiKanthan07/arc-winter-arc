# ARC Claude Code harness

| Piece | Where | Purpose |
|---|---|---|
| Project rules | `CLAUDE.md` | Onboarding guide: stack, ownership, rules, definition of done |
| Agents | `.claude/agents/frontend-ui.md`, `backend-api.md`, `data-dynamo.md`, `qa-tester.md` | One specialist per area |
| Skill | `.claude/skills/arc-domain/SKILL.md` | Domain rules, loaded on demand |
| MCP | `.mcp.json` | Tools: docs, browser, AWS docs |
| Commands | `.claude/commands/*.md` | `/test-project`, `/build-project`, `/review-project`, `/deploy-dev`, `/push-phase` |
| Master prompt | `docs/MASTER_PROMPT.md` | Paste to start an orchestrated build |

## MCP servers

Already in `.mcp.json` (project scope, approved on first use):

| Server | Purpose |
|---|---|
| context7 | Up-to-date library docs (React, Vite, Amplify, MediaPipe, Recharts) |
| playwright | Browser testing / UI automation |
| aws-docs | AWS documentation (Amplify Gen 2, Rekognition, DynamoDB) |

Equivalent CLI commands, if you prefer to add them yourself:

```powershell
claude mcp add --scope project context7 -- cmd /c npx -y @upstash/context7-mcp@latest
```
```powershell
claude mcp add --scope project playwright -- cmd /c npx -y @playwright/mcp@latest
```
```powershell
claude mcp add --scope project aws-docs -e FASTMCP_LOG_LEVEL=ERROR -- uvx awslabs.aws-documentation-mcp-server@latest
```

### Database MCP (DynamoDB): add once AWS dev credentials exist

Use a **dev-only IAM user/profile** with read-only DynamoDB access to your sandbox tables. Never production.

```powershell
claude mcp add --scope local dynamodb -e AWS_PROFILE=<<FILL_IN: arc-dev profile>> -e AWS_REGION=<<FILL_IN: region with Rekognition Face Liveness>> -e FASTMCP_LOG_LEVEL=ERROR -- uvx awslabs.dynamodb-mcp-server@latest
```

`--scope local` keeps it out of git, since it's tied to your machine's profile. Check the server's README for the read-only flag of the version you install.

### Filesystem / Git

These are built in. Claude Code already has file tools and git through the shell, and `gh` is authenticated as the repo owner. No extra MCP is needed.

## Prerequisites still to do (human)

| Item | Status | Action |
|---|---|---|
| Node, npm, git, gh, uv, Python | Installed | — |
| GitHub auth (`gh`) | Logged in | — |
| **AWS account + credentials** | **Missing** (no AWS CLI, no `~/.aws`) | Install AWS CLI v2, create a dev IAM user or SSO profile, run `aws configure --profile <<FILL_IN>>`. Needed for `npx ampx sandbox`, Cognito, DynamoDB and Rekognition |
| **AWS region** | <<FILL_IN>> | Pick one where Rekognition Face Liveness is available; put all services there |
| Rekognition cost check | <<FILL_IN>> | Check Face Liveness + SearchFacesByImage pricing and free tier |
| GitHub MCP / connector | Not authorised | Optional. `gh` covers what we need; authorise via `/mcp` if you want it |
| Amplify Hosting | Not connected | Connect the GitHub repo `main` branch in the Amplify console once AWS is ready |

## Agent sessions & git flow

- **Organizer (lead) session:** owns `CLAUDE.md`, `.claude/`, `package.json` dependency changes, and merges to `main`.
- **Agent sessions:** each runs in its own git worktree on its own branch:

  | Session | Branch |
  |---|---|
  | Frontend | `agent/frontend` |
  | Backend | `agent/backend` |
  | Data | `agent/data` |
  | QA | `agent/qa` |

- After each finished phase/feature, an agent runs `/push-phase` (checks → commit → push branch) and reports.
- The organizer runs the checks on the merged result, merges into `main`, pushes, and tells the human what landed.
