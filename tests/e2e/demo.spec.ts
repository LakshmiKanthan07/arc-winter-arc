import { expect, test, type Page } from '../fixtures/test'
import { logInToHome, openSetup, requireScreens } from '../fixtures/app'
import { POSITIONS } from '../fixtures/geolocation'
import { grantCamera, grantGeolocation, stubCamera } from '../fixtures/permissions'
import { cachePoseAssets } from '../fixtures/pose-cache'

// Spec §14 demo, end to end. The `demo-video` project (playwright.config.ts) runs this file with
// video on and slowMo to record the backup demo video (§14 step 8; docs/test-plan.md says where it lands).
//
// The full walk uses frontend-ui's `?demo=1` mode: it signs in as "Sample: Arjun" on the mock adapter,
// with location opted in, gym saved and the sample group joined. In demo mode only, the R key
// counts a rep, because the fake camera shows no person. It self-unlocks once demo mode is on the build.
// The first camera set needs the pose model from the CDN, so run with network access.
const PRIVATE = /risk|reason|sleep|motivation|energy|missed/i

async function enterDemo(page: Page): Promise<boolean> {
  await page.goto('/?demo=1')
  await expect(page.getByTestId('sample-data-banner')).toBeVisible()
  return (await page.locator('[data-testid="sample-data-banner"][data-demo="true"]').count()) > 0
}

async function checkHighRiskAndAccept(page: Page) {
  await test.step('2. attendance falls to 1 → high risk, with reasons', async () => {
    await expect(page.getByTestId('risk-level')).toHaveAttribute('data-risk', 'high')
    const reasons = page.getByTestId('risk-reasons')
    await expect(reasons).toContainText(/\d+ of \d+ planned/i)
    await expect(reasons).toContainText(/in a row/i)
    await expect(page.getByText(/simple rules.*not AI/i)).toBeVisible()
  })
  await test.step('3. accept the 2-session target', async () => {
    await expect(page.getByTestId('suggestion')).toContainText(/try 2 a week/i)
    await page.getByTestId('suggestion-accept').click()
    await expect(page.getByTestId('suggestion-response')).toHaveText(/accepted/i)
  })
}

async function checkInCold(page: Page) {
  await page.getByTestId('checkin-button').click()
  await page.getByTestId('checkin-now').click()
  await expect(page.getByTestId('checkin-result')).toHaveAttribute('data-confirmed', 'true')
  await expect(page.getByTestId('checkin-breakdown')).toContainText(
    /Cold: feels like -?\d+ °C\s*\+\d+/,
  )
  const points = Number(
    (await page.getByTestId('checkin-points').innerText()).replace(/[^\d]/g, ''),
  )
  expect(points, 'cold bonus on top of the 10-point base').toBeGreaterThan(10)
}

async function checkLeaderboard(page: Page) {
  await page.getByTestId('board-tab-determination').click()
  const board = page.getByTestId('leaderboard')
  await expect(page.getByTestId('leaderboard-row')).toHaveCount(4)
  await expect(board).toContainText('(you)')
  await expect(board).not.toContainText(PRIVATE)
  await expect(page.getByText(/camera-verified/i).first()).toBeVisible()
}

/** Live set in demo mode: R counts reps (fake camera), then save. */
async function cameraSet(page: Page, reps: number, issue: 'none' | 'second_person' = 'none') {
  await page.getByTestId('nav-home').click()
  await page.getByRole('link', { name: 'Start workout' }).click()
  await page.getByTestId('exercise-squat').click()
  await page.getByTestId('target-reps').fill(String(reps))
  await page.getByTestId('start-camera').click()
  // The first camera set downloads the pose model.
  await expect(page.getByTestId('finish-set')).toBeVisible({ timeout: 90_000 })
  const count = page.getByTestId('rep-count')
  await expect(count).toHaveText('0')
  // The R listener attaches just after the live phase renders: retry the first rep until it counts.
  await expect(async () => {
    await page.keyboard.press('r')
    await expect(count).toHaveText('1', { timeout: 500 })
  }).toPass()
  for (let i = 2; i <= reps; i++) {
    await page.keyboard.press('r')
    await expect(count).toHaveText(String(i))
  }
  await expect(page.getByTestId('target-reached')).toBeVisible()
  await page.getByTestId('finish-set').click()
  await expect(page.getByTestId('set-verdict')).toHaveAttribute('data-issue', issue)
  await page.getByTestId('save-set').click()
  await expect(page.getByText(/set (added to today’s log|saved on this phone)/i)).toBeVisible()
}

test.describe('spec §14 demo', () => {
  test('demo mode walk, steps 1–5 and 7 (the backup video)', async ({
    page,
    context,
    browserName,
  }) => {
    test.fixme(!(await enterDemo(page)), 'frontend-ui ?demo=1 mode not on this build yet')
    test.setTimeout(180_000) // the pose model downloads from the CDN on the first camera set
    await grantGeolocation(context, POSITIONS.inside149m)

    await test.step('1. fictional user, labelled as sample data', async () => {
      await expect(page.getByTestId('home-screen')).toBeVisible()
      await expect(page.getByTestId('sample-data-banner')).toContainText(/sample/i)
    })
    await checkHighRiskAndAccept(page)
    await test.step('4. check in at the gym on a cold morning → Determination points', () =>
      checkInCold(page))

    // The fake camera device is Chromium-only (WebKit on Windows has no mediaDevices).
    if (browserName === 'chromium') {
      await grantCamera(context)
      await cachePoseAssets(page)
      await test.step('5. live squats hit a low target, logged as verified', async () => {
        await cameraSet(page, 3)
        // No session yet today, so the set waits on the phone until the day's log is saved.
        await page.getByTestId('nav-log').click()
        await expect(page.getByTestId('log-progress-squat')).toHaveText(
          'Squats: 1 of 3 sets recorded',
        )
        await expect(page.locator('[data-testid="set-row"][data-verified="pending"]')).toHaveCount(
          1,
        )
        await page.locator('label', { has: page.getByTestId('log-status-done') }).click()
        await expect(page.getByTestId('log-status-done')).toBeChecked()
        await page.getByTestId('log-submit').click()
        // Only the set the camera counted is saved, never the rest of the plan.
        const saved = page.getByTestId('log-saved')
        await expect(saved.getByTestId('set-row')).toHaveCount(1)
        const verified = saved.locator('[data-testid="set-row"][data-verified="true"]')
        await expect(verified).toHaveCount(1)
        await expect(verified).toContainText(/✓ verified/i)
      })
    } else {
      test.info().annotations.push({
        type: 'skipped steps',
        description: '5 needs the fake camera device (Chromium only)',
      })
    }

    await test.step('7. friends’ leaderboard', async () => {
      await page.getByTestId('nav-groups').click()
      await page.getByRole('link', { name: /Winter Arc Crew/ }).click()
      await checkLeaderboard(page)
    })
  })

  test('step 6: a teammate steps into view → the set is saved unverified', async ({ page }) => {
    await stubCamera(page, 2)
    test.fixme(!(await enterDemo(page)), 'frontend-ui ?demo=1 mode not on this build yet')
    await cameraSet(page, 2, 'second_person')
    await page.getByTestId('nav-log').click()
    await page.locator('label', { has: page.getByTestId('log-status-done') }).click()
    await page.getByTestId('log-submit').click()
    const row = page.getByTestId('log-saved').getByTestId('set-row')
    await expect(row).toHaveCount(1)
    await expect(row).toHaveAttribute('data-verified', 'false')
    await expect(row).toContainText(/unverified: someone else was in view/i)
  })

  test('mock adapter (no demo mode), steps 1–4 and 7', async ({ page, context }) => {
    await requireScreens(page)
    await logInToHome(page)

    await test.step('1. fictional user, labelled as sample data', async () => {
      await expect(page.getByTestId('sample-data-banner')).toBeVisible()
    })
    await checkHighRiskAndAccept(page)
    await test.step('4. opt in, save gym, cold check-in → Determination points', async () => {
      await grantGeolocation(context, POSITIONS.inside149m)
      await openSetup(page)
      await page.getByTestId('consent-location-optin').click()
      await expect(page.getByTestId('location-message')).toContainText(/opt-in saved/i)
      await page.getByTestId('gym-save').click()
      await expect(page.getByTestId('location-message')).not.toContainText(/denied|couldn/i)
      await page.getByTestId('setup-done').click()
      await checkInCold(page)
    })
    await test.step('7. join the sample group → leaderboard', async () => {
      await page.getByTestId('nav-groups').click()
      await page.getByTestId('join-code').fill('WNTR26')
      await page.getByTestId('join-name').fill('Aria (sample)')
      await page.getByTestId('join-submit').click()
      await checkLeaderboard(page)
    })
  })
})
