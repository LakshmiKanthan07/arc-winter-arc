import { expect, test, type Page } from '../fixtures/test'
import { requireScreens, signUpToOnboarding } from '../fixtures/app'

// Onboarding now goes to the consent/setup screen (spec §5 step 2) before Home.
async function finishSetup(page: Page) {
  await page.getByTestId('about-you-skip').click() // optional §6.8 step
  await expect(page.getByTestId('setup-screen')).toBeVisible()
  await page.getByTestId('setup-done').click()
}

// F2 — onboarding. Mon/Wed/Fri (1, 3, 5) are preselected by the screen.
test.describe('onboarding (F2)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await signUpToOnboarding(page)
    await page.getByTestId('onboarding-name').fill('Sample User')
  })

  test('saves name, training days, weekly goal and plan (§6.9) and lands on Home', async ({
    page,
  }) => {
    await expect(page.getByTestId('training-day-1')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('weekly-goal').fill('3')
    await page.getByTestId('plan-sets-squat').fill('4')
    await page.getByTestId('onboarding-submit').click()
    await finishSetup(page)
    await expect(page.getByTestId('home-screen')).toBeVisible()
  })

  test('rejects a weekly goal larger than the number of training days', async ({ page }) => {
    await page.getByTestId('training-day-5').click() // now Mon + Wed only
    await expect(page.getByTestId('training-day-5')).toHaveAttribute('aria-pressed', 'false')
    await page.getByTestId('weekly-goal').fill('3')
    await page.getByTestId('onboarding-submit').click()
    await expect(page.getByTestId('plan-error-weeklyGoal')).toBeVisible()
    await expect(page.getByTestId('home-screen')).toHaveCount(0)
  })

  for (const sets of ['0', '11']) {
    test(`rejects ${sets} sets (allowed 1–10, §6.9)`, async ({ page }) => {
      await page.getByTestId('weekly-goal').fill('1')
      await page.getByTestId('plan-sets-squat').fill(sets)
      await page.getByTestId('onboarding-submit').click()
      await expect(page.getByTestId('plan-error-sets-squat')).toBeVisible()
      await expect(page.getByTestId('home-screen')).toHaveCount(0)
    })
  }

  for (const sets of ['1', '10']) {
    test(`accepts ${sets} sets`, async ({ page }) => {
      await page.getByTestId('weekly-goal').fill('1')
      await page.getByTestId('plan-sets-squat').fill(sets)
      await page.getByTestId('onboarding-submit').click()
      await finishSetup(page)
      await expect(page.getByTestId('home-screen')).toBeVisible()
    })
  }

  test('location and face consent can both be skipped', async ({ page }) => {
    await page.getByTestId('weekly-goal').fill('1')
    await page.getByTestId('onboarding-submit').click()
    await page.getByTestId('about-you-skip').click() // optional §6.8 step
    await expect(page.getByTestId('setup-screen')).toBeVisible()
    await page.getByTestId('consent-location-skip').click()
    await page.getByTestId('consent-face-skip').click()
    await page.getByTestId('setup-done').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
  })
})
