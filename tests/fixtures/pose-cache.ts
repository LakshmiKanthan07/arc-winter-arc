import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

// The pose model and its wasm (src/pose/camera.ts) come from public CDNs, at tens of MB per browser context.
// With 2 workers loading them at once the first camera set sometimes took over 90 s. This fetches each
// file once, keeps it on disk and serves it from there. It only caches; it never changes what the app gets.
// Outside test-results/, which Playwright wipes on every run. node_modules/ is gitignored.
const DIR = join('node_modules', '.cache', 'arc-e2e-pose')
const POSE_CDNS =
  /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/|storage\.googleapis\.com\/mediapipe-models\/)/

export async function cachePoseAssets(page: Page) {
  mkdirSync(DIR, { recursive: true })
  await page.route(POSE_CDNS, async (route) => {
    const key = join(DIR, createHash('sha1').update(route.request().url()).digest('hex'))
    if (!existsSync(`${key}.json`)) {
      const res = await route.fetch()
      if (!res.ok()) return route.fulfill({ response: res })
      writeFileSync(key, await res.body())
      // body() is already decoded, so drop the encoding/length headers. The .json goes last: it marks the entry complete.
      const { 'content-encoding': _e, 'content-length': _l, ...headers } = res.headers()
      writeFileSync(`${key}.json`, JSON.stringify({ status: res.status(), headers }))
    }
    const meta = JSON.parse(readFileSync(`${key}.json`, 'utf8')) as {
      status: number
      headers: Record<string, string>
    }
    await route.fulfill({ status: meta.status, headers: meta.headers, body: readFileSync(key) })
  })
}
