// Builds a dated context package for moving to another machine or account:
//   node scripts/export-context.mjs   →   exports/context-export-YYYY-MM-DD-HHMM/
// Copies CONTEXT_TRANSFER/ (update it first, see its EXPORT_WORKFLOW.md), then refreshes the parts
// Git and the repo can answer. It can't export live sessions; their knowledge is in the handoffs.
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, join } from 'node:path'

const raw = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 })
const git = (...a) => raw(...a).trim()
process.chdir(git('rev-parse', '--show-toplevel'))

const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '') // UTC
const out = join('exports', `context-export-${stamp}`)
if (existsSync(out)) throw new Error(`${out} already exists; wait a minute and run again`)

// Required files and a handoff for every bundle, checked before anything is written.
const src = 'CONTEXT_TRANSFER'
const bundles = readdirSync(join(src, 'agent_context'))
const required = [
  ...['README', 'RECEIVING_ACCOUNT_PROMPT', 'MASTER_CONTEXT', 'ARCHITECTURE', 'CODEBASE_MAP'],
  ...['TASK_STATE', 'DECISION_LOG', 'KNOWN_ISSUES', 'AGENT_REGISTRY', 'AGENT_TOPOLOGY'],
  ...['SESSION_INVENTORY', 'AGENT_CONTEXT_ASSIGNMENTS', 'PROJECT_GOALS_AND_ROADMAP'],
  ...bundles.flatMap((b) => [`agent_handoffs/${b}`, `agent_context/${b}/START_HERE`]),
].map((f) => `${f}.md`)
const missing = required.filter((f) => !existsSync(join(src, f)))
if (missing.length) throw new Error(`Missing in ${src}: ${missing.join(', ')}`)
const drifted = bundles.filter(
  (b) =>
    readFileSync(join(src, 'agent_handoffs', `${b}.md`), 'utf8') !==
    readFileSync(join(src, 'agent_context', b, 'SESSION_HANDOFF.md'), 'utf8'),
)
if (drifted.length) throw new Error(`Handoff and bundle copy differ: ${drifted.join(', ')}`)

mkdirSync('exports', { recursive: true })
cpSync(src, out, { recursive: true })

// Fresh copies of the repo's own configuration.
cpSync('.claude/agents', join(out, 'agent_configs'), { recursive: true })
cpSync('.claude/skills', join(out, 'skills_and_hooks/skills'), { recursive: true })
cpSync('.claude/commands', join(out, 'skills_and_hooks/commands'), { recursive: true })
cpSync('CLAUDE.md', join(out, 'tooling/CLAUDE.md.copy'))
cpSync('.mcp.json', join(out, 'tooling/mcp.json'))
cpSync('docs/HARNESS.md', join(out, 'tooling/HARNESS.md'))

// Fresh Git state and one diff per worktree with uncommitted work. Untracked files: names only.
const evidence = join(out, 'evidence')
for (const f of readdirSync(evidence)) if (f.startsWith('worktree_')) rmSync(join(evidence, f))
const trees = [...git('worktree', 'list', '--porcelain').matchAll(/^worktree (.+)$/gm)].map(
  (m) => m[1],
)
let state = `Captured ${new Date().toISOString()}\n\n${git('branch', '-avv')}\n\nStashes: ${git('stash', 'list') || 'none'}\n`
for (const t of trees) {
  state += `\n## ${t}\n${git('-C', t, 'log', '-1', '--oneline')}\n${git('-C', t, 'status', '-sb')}\n`
  const diff = raw('-C', t, 'diff', '--binary', 'HEAD') // untrimmed, so it still applies
  if (diff) writeFileSync(join(evidence, `worktree_${basename(t)}.diff.txt`), diff)
}
writeFileSync(join(evidence, 'git_state.txt'), state)

// Secret scan over everything written. A hit deletes this new export, never the source.
const SECRET =
  /AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_\w{30,}|github_pat_\w{30,}|xox[abprs]-\w{10,}|eyJ[\w-]{15,}\.eyJ[\w-]{15,}|(password|secret|api_?key)\s*[:=]\s*['"][^'"\s]{8,}['"]/i
const files = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name))
const bad = files.filter(
  (f) => /\.env|amplify_outputs/.test(basename(f)) || SECRET.test(readFileSync(f, 'utf8')),
)
if (bad.length) {
  rmSync(out, { recursive: true })
  throw new Error(`Possible secrets, export removed. Check:\n${bad.join('\n')}`)
}

const list = files.map((f) => f.slice(out.length + 1).replaceAll('\\', '/')).sort()
writeFileSync(
  join(out, 'MANIFEST.md'),
  `# Manifest

| Field | Value |
|---|---|
| Created (UTC) | ${new Date().toISOString()} |
| Source | ${git('remote', 'get-url', 'origin')} |
| Commit | ${git('rev-parse', '--abbrev-ref', 'HEAD')} @ ${git('rev-parse', 'HEAD')} |
| Session bundles | ${bundles.join(', ')} |
| Required files | all ${required.length} present |
| Secret scan | no matches |
| Not included | source code (use Git), raw transcripts, \`.env*\`, \`amplify_outputs.json\`, \`demo-assets/\` |
| Not checked | tests, AWS, and whether the written documents are up to date |

${list.map((f) => `- ${f}`).join('\n')}
`,
)
console.log(`${out}: ${files.length} files`)
