import { expect, test } from '@playwright/test'
import { logInToHome, openSetup, requireScreens } from '../fixtures/app'
import { POSITIONS } from '../fixtures/geolocation'
import { grantCamera, grantGeolocation } from '../fixtures/permissions'

// Spec §14 demo, end to end. The `demo-video` project (playwright.config.ts) runs this file with
// video on and slowMo to record the backup demo video (§14 step 8; docs/test-plan.md says where it lands).
//
// Today this runs on the mock adapter's sample data. Steps 5–6 need frontend-ui's `?demo=1` mode
// (data-dynamo's buildDemoData dataset with face consent and a scripted rep count): the fake camera
// shows no person, and the mock adapter marks every camera set unverified (src/api/client.ts).
// When demo mode lands, switch the walk to `/?demo=1`, drop the fixmes and fold 5–6 into the walk.
const PRIVATE = /risk|reason|sleep|motivation|energy|missed/i

test.describe('spec §14 demo', () => {
  test('steps 1–4 and 7: sample user, high risk, 2-session target, cold check-in, leaderboard', async ({
    page,
    context,
  }) => {
    await requireScreens(page)
    await logInToHome(page)

    await test.step('1. fictional user, labelled as sample data', async () => {
      await expect(page.getByTestId('sample-data-banner')).toBeVisible()
    })

    await test.step('2. attendance falls to 1 → high risk, with reasons', async () => {
      await expect(page.getByTestId('risk-level')).toHaveAttribute('data-risk', 'high')
      const reasons = page.getByTestId('risk-reasons')
      await expect(reasons).toContainText(/1 of \d+ planned/i)
      await expect(reasons).toContainText(/in a row/i)
      await expect(page.getByText(/simple rules.*not AI/i)).toBeVisible()
    })

    await test.step('3. accept the 2-session target', async () => {
      await expect(page.getByTestId('suggestion')).toContainText(/try 2 a week/i)
      await page.getByTestId('suggestion-accept').click()
      await expect(page.getByTestId('suggestion-response')).toHaveText(/accepted/i)
    })

    await test.step('4. check in at the gym on a cold morning → Determination points', async () => {
      await grantGeolocation(context, POSITIONS.inside149m)
      await openSetup(page)
      await page.getByTestId('consent-location-optin').click()
      await expect(page.getByTestId('location-message')).toContainText(/opt-in saved/i)
      await page.getByTestId('gym-save').click()
      await expect(page.getByTestId('location-message')).not.toContainText(/denied|couldn/i)
      await page.getByTestId('setup-done').click()

      await page.getByTestId('checkin-button').click()
      await page.getByTestId('checkin-now').click()
      await expect(page.getByTestId('checkin-result')).toHaveAttribute('data-confirmed', 'true')
      await expect(page.getByTestId('checkin-breakdown')).toContainText(
        /Cold: feels like -?\d+ °C\s*\+\d+/,
      )
      const points = Number((await page.getByTestId('checkin-points').innerText()).replace('+', ''))
      expect(points, 'cold bonus on top of the 10-point base').toBeGreaterThan(10)
    })

    await test.step('7. friends’ leaderboard', async () => {
      await page.getByTestId('nav-groups').click()
      await page.getByTestId('join-code').fill('WNTR26')
      await page.getByTestId('join-name').fill('Aria (sample)')
      await page.getByTestId('join-submit').click()
      await page.getByTestId('board-tab-determination').click()
      const board = page.getByTestId('leaderboard')
      await expect(page.getByTestId('leaderboard-row')).toHaveCount(4)
      await expect(board).toContainText('(you)')
      await expect(board).not.toContainText(PRIVATE)
      await expect(page.getByText(/face-verified/i)).toBeVisible()
    })
  })

  test('step 5: face check passes, live squats hit a low target with fire, set logged as verified', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'fake camera device is Chromium-only')
    test.fixme(
      true,
      'needs ?demo=1 (frontend-ui): scripted reps + passing face check; the log shows no verified flag yet',
    )
    await grantCamera(context)
    await page.goto('/?demo=1')
    await page.getByRole('link', { name: 'Start workout' }).click()
    await page.getByTestId('exercise-squat').click()
    await page.getByTestId('target-reps').fill('3')
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('face-badge')).toHaveText(/face matched/i)
    await expect(page.getByTestId('target-reached')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('finish-set').click()
    await page.getByTestId('save-set').click()
    await page.getByTestId('nav-log').click()
    await expect(page.getByTestId('log-sets')).toContainText(/verified/i)
    await expect(page.getByTestId('log-sets')).not.toContainText(/unverified/i)
  })

  test('step 6: teammate takes the phone → face check fails, set saved as unverified', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'fake camera device is Chromium-only')
    test.fixme(true, 'needs ?demo=1 (frontend-ui) with a teammate/mismatch path')
    await grantCamera(context)
    await page.goto('/?demo=1')
    await page.getByRole('link', { name: 'Start workout' }).click()
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('face-badge')).toHaveText(/didn’t match/i)
    await page.getByTestId('finish-set').click()
    await page.getByTestId('save-set').click()
    await page.getByTestId('nav-log').click()
    await expect(page.getByTestId('log-sets')).toContainText(/unverified/i)
  })
})
