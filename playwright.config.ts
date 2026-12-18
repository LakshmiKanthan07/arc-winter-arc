import { defineConfig, devices } from '@playwright/test'

// Own port, never reused: with reuseExistingServer the suite silently tested whatever app another
// session had on 5173 (other checkouts), which made skip/fail counts vary between runs.
const PORT = Number(process.env.E2E_PORT ?? 5199)
// Dev server is plain http on localhost today (a secure context, so camera/geolocation work).
// If frontend switches `npm run dev` to HTTPS, change to https and keep ignoreHTTPSErrors.
const baseURL = `http://localhost:${PORT}`

const MOBILE = { width: 375, height: 812 }
// The demo-video project runs only when named (`--project=demo-video`). In the full suite it loaded the
// pose model from the CDN at the same time as mobile-chromium's demo walk and timed out once.
// Set as an env var so worker processes (which don't get the CLI args) build the same project list.
if (process.argv.some((a) => a.includes('demo-video'))) process.env.ARC_DEMO_VIDEO = '1'
const DEMO_VIDEO = process.env.ARC_DEMO_VIDEO === '1'
// The live project (deployed site + QA account) also runs only when named: `--project=live`.
// It never starts the local dev server, so CI and other agents can't hit AWS by accident.
if (process.argv.some((a) => /^(--project=)?live$/.test(a))) process.env.ARC_LIVE = '1'
const LIVE = process.env.ARC_LIVE === '1'
const LIVE_SITE = process.env.ARC_QA_SITE ?? 'https://main.d14n6ijqbqn35a.amplifyapp.com'

export default defineConfig({
  testDir: 'tests/e2e',
  testIgnore: LIVE ? [] : /\.live\.spec\.ts$/,
  fullyParallel: true,
  // One Vite dev server serves every worker; more than 2 slowed first paint enough to flake.
  // Don't run two `playwright test` processes at once: they share the server on this port.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    // No permissions by default; specs grant them via tests/fixtures/permissions.ts.
    permissions: [],
  },
  projects: [
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 5'],
        viewport: MOBILE,
        launchOptions: {
          // Fake camera so camera specs run without hardware; still needs grantCamera().
          args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
        },
      },
    },
    {
      name: 'mobile-webkit',
      use: { ...devices['iPhone 12'], viewport: MOBILE },
    },
    ...(LIVE
      ? [
          {
            name: 'live',
            testMatch: /\.live\.spec\.ts$/,
            retries: 0,
            use: {
              ...devices['Pixel 5'],
              viewport: MOBILE,
              baseURL: LIVE_SITE,
              // The spec types the QA password: keep it out of traces, screenshots and videos.
              trace: 'off' as const,
              screenshot: 'off' as const,
              video: 'off' as const,
            },
          },
        ]
      : []),
    ...(DEMO_VIDEO
      ? [
          {
            // Backup demo video (spec §14 step 8): `npx playwright test --project=demo-video`.
            // The video lands in test-results/demo-video/<test folder>/video.webm (gitignored).
            name: 'demo-video',
            testMatch: /demo\.spec\.ts$/,
            outputDir: 'test-results/demo-video',
            use: {
              ...devices['Pixel 5'],
              viewport: MOBILE,
              video: { mode: 'on' as const, size: MOBILE },
              launchOptions: {
                slowMo: 400, // readable on screen
                args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
              },
            },
          },
        ]
      : []),
  ],
  webServer: LIVE
    ? undefined
    : {
        command: `npm run dev -- --mode test --port ${PORT} --strictPort`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
      },
})
