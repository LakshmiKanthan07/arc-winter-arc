// `npm install` rewrites the bundled deps of @aws-amplify/data-construct and
// graphql-api-construct in package-lock.json, which then makes `npm ci` fail.
// Run `npm run fix-lock` after any `npm install` to restore the entries npm ci accepts.
// shortcut: pins taken from a known-good lock; regenerate them if those packages are upgraded.
import { readFileSync, writeFileSync } from 'node:fs'

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const pins = JSON.parse(readFileSync(new URL('./lock-bundled-pins.json', import.meta.url), 'utf8'))
let changed = 0
for (const [key, entry] of Object.entries(pins)) {
  if (JSON.stringify(lock.packages[key]) !== JSON.stringify(entry)) {
    lock.packages[key] = entry
    changed++
  }
}
writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n')
console.log(`fix-lock: ${changed} entr${changed === 1 ? 'y' : 'ies'} restored`)
