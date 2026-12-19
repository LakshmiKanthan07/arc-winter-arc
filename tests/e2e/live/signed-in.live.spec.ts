import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test, type Page } from '../../fixtures/test'
import { grantGeolocation } from '../../fixtures/permissions'

// Signed-in walk on the deployed site with the disposable QA account (organizer, Run 11 add-on).
// Runs only with `npx playwright test --project=live`; never in `npm run test:e2e` or CI.
// Credentials come from .env.qa.local at the main checkout root (gitignored) or the environment.
// Never log them: the live project has trace/screenshot/video off, and no step title holds a value.
// The last step deletes all data and the Cognito user, so the account must be recreated to rerun.

function qaEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env }
  let root = process.cwd()
  try {
    // Worktrees share the main checkout's .git; the env file lives next to it.
    root = dirname(
      execSync('git rev-parse --path-format=absolute --git-common-dir').toString().trim(),
    )
  } catch {
    /* not a git checkout: use cwd */
  }
  const file = join(root, '.env.qa.local')
  if (existsSync(file))
    for (const line of readFileSync(file, 'utf8')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  return env
}

const { ARC_QA_EMAIL: EMAIL, ARC_QA_PASSWORD: PASSWORD } = qaEnv()
const ALLOWED_ENTRY_KEYS = [
  'rank',
  'displayName',
  'streak',
  'consistencyPct',
  'determinationScore',
  'isMe',
]
const DELHI = { latitude: 28.6139, longitude: 77.209, accuracy: 20 }

async function logIn(page: Page) {
  await page.goto('/auth')
  await page.getByTestId('auth-toggle').click()
  await page.getByTestId('auth-email').fill(EMAIL!)
  await page.getByTestId('auth-password').fill(PASSWORD!)
  await page.getByTestId('auth-submit').click()
}

test.describe('live site, signed in (QA account)', () => {
  test.skip(!EMAIL || !PASSWORD, 'ARC_QA_EMAIL / ARC_QA_PASSWORD not set (.env.qa.local)')
  test.setTimeout(240_000)

  test('log in → onboarding → setup → log → check in → group → settings → relogin → delete all', async ({
    page,
    context,
  }) => {
    const apiErrors: string[] = []
    const consoleErrors: string[] = []
    page.on('response', (r) => {
      // API Gateway, Cognito and Rekognition calls; static assets are covered by the sweep.
      if (/execute-api|cognito|amazonaws\.com/.test(r.url()) && r.status() >= 400)
        apiErrors.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
    })
    page.on('requestfailed', (r) => {
      if (/execute-api|amazonaws\.com/.test(r.url()))
        apiErrors.push(
          `failed ${r.method()} ${new URL(r.url()).pathname}: ${r.failure()?.errorText}`,
        )
    })
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
    page.on('pageerror', (e) => consoleErrors.push(e.message))
    await grantGeolocation(context, DELHI)

    await test.step('log in', async () => {
      await logIn(page)
      await expect(page).toHaveURL(/\/(onboarding|home)?$/, { timeout: 30_000 })
      await expect(page.getByTestId('auth-error')).toHaveCount(0)
    })

    await test.step('onboarding: name, days, goal', async () => {
      await expect(page.getByTestId('onboarding-name')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('onboarding-name').fill('QA Tester')
      await page.getByTestId('weekly-goal').fill('2')
      await page.getByTestId('plan-sets-squat').fill('3') // §6.9 plan replaces the daily goal
      await page.getByTestId('onboarding-submit').click()
      await page.getByTestId('about-you-skip').click() // optional §6.8 step
    })

    await test.step('setup: location opt-in + gym, face skipped', async () => {
      await expect(page.getByTestId('setup-screen')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('consent-location-optin').click()
      await expect(page.getByTestId('location-message')).toContainText(/opt-in saved/i)
      await page.getByTestId('gym-save').click()
      await expect(page.getByTestId('location-message')).not.toContainText(/denied|couldn|error/i)
      await page.getByTestId('consent-face-skip').click()
      await page.getByTestId('setup-done').click()
    })

    await test.step('home: not enough data yet', async () => {
      await expect(page.getByTestId('risk-level')).toHaveAttribute(
        'data-risk',
        'insufficient_data',
        {
          timeout: 30_000,
        },
      )
      await expect(page.getByTestId('load-error')).toHaveCount(0)
    })

    await test.step('log a manual workout → it is in Recent sessions', async () => {
      await page.getByTestId('log-button').click()
      const radio = page.getByTestId('log-status-done')
      await page.locator('label', { has: radio }).click()
      await expect(radio).toBeChecked()
      await page.getByTestId('log-submit').click()
      await expect(page.getByTestId('log-saved')).toBeVisible({ timeout: 30_000 })
      await page.getByTestId('nav-home').click()
      await expect(page.getByTestId('feed-entry').first()).toBeVisible({ timeout: 30_000 })
    })

    await test.step('check in → result', async () => {
      await page.getByTestId('checkin-button').click()
      await page.getByTestId('checkin-now').click()
      await expect(page.getByTestId('checkin-result')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('checkin-result')).toHaveAttribute('data-confirmed', 'true')
      await expect(page.getByTestId('checkin-distance')).toHaveText(/^\d+ m$/)
      await expect(page.getByTestId('checkin-points')).toHaveText(/^\+\d+$/)
    })

    await test.step('groups: create → leaderboard exposes only allowed fields', async () => {
      await page.getByTestId('nav-groups').click()
      await page.getByTestId('create-name').fill('QA live group')
      await page.getByTestId('create-display-name').fill('QA')
      const board = page.waitForResponse((r) => /\/leaderboard\?/.test(r.url()) && r.ok(), {
        timeout: 30_000,
      })
      await page.getByTestId('create-submit').click()
      const body = (await (await board).json()) as { entries: Record<string, unknown>[] }
      await expect(page.getByTestId('leaderboard-row')).toHaveCount(1)
      expect(body.entries.length).toBe(1)
      for (const e of body.entries)
        expect(Object.keys(e).filter((k) => !ALLOWED_ENTRY_KEYS.includes(k))).toEqual([])
    })

    await test.step('settings: no face enrolled', async () => {
      await page.getByTestId('nav-settings').click()
      await expect(page.getByTestId('face-not-enrolled')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('remove-face')).toHaveCount(0)
    })

    await test.step('sign out → log in again → data still there', async () => {
      await page.getByTestId('sign-out').click()
      await expect(page.getByTestId('auth-email')).toBeVisible()
      await logIn(page)
      await expect(page.getByTestId('home-screen')).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('feed-entry').first()).toBeVisible({ timeout: 30_000 })
    })

    await test.step('no failed API calls, no console errors so far', async () => {
      expect(apiErrors).toEqual([])
      expect(consoleErrors).toEqual([])
    })

    await test.step('settings: delete all my data → account gone', async () => {
      await page.getByTestId('nav-settings').click()
      await page.getByTestId('delete-all').click()
      await page.getByTestId('delete-all-confirm').click()
      await expect(page.getByTestId('auth-email')).toBeVisible({ timeout: 30_000 })
      // The Cognito user is deleted too, so the same login must now fail.
      await logIn(page)
      await expect(page.getByTestId('auth-error')).toBeVisible({ timeout: 30_000 })
    })
  })
})
