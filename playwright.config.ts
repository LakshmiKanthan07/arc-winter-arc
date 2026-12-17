import { defineConfig, devices } from '@playwright/test'

const PORT = 5173
// Dev server is plain http on localhost today (a secure context, so camera/geolocation work).
// If frontend switches `npm run dev` to HTTPS, change to https and keep ignoreHTTPSErrors.
const baseURL = `http://localhost:${PORT}`

const MOBILE = { width: 375, height: 812 }

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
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
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
