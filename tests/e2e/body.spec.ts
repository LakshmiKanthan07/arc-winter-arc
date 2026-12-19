import { expect, test } from '../fixtures/test'
import { logInToHome, requireScreens, signUpToOnboarding } from '../fixtures/app'

// Spec §6.8 body details on a 375×812 phone: optional, private, metric under the hood.
const noOverflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > innerWidth)

test.describe('body details (§6.8)', () => {
  test('onboarding: "About you" in ft/in + lb, then Live set targets: plan first, else level', async ({
    page,
  }) => {
    await requireScreens(page)
    await signUpToOnboarding(page)
    await page.getByTestId('onboarding-name').fill('Sample User')
    await page.getByTestId('onboarding-submit').click()
    await expect(page.getByTestId('body-privacy')).toContainText('private to you')
    expect(await noOverflow(page)).toBe(false)
    await page.getByTestId('unit-ftin').click()
    await page.getByTestId('body-height-ft').fill('5')
    await page.getByTestId('body-height-in').fill('10')
    await page.getByTestId('unit-lb').click()
    await page.getByTestId('body-weight').fill('160')
    await page.getByText('Advanced', { exact: true }).click()
    await page.getByTestId('body-save').click()
    await expect(page.getByTestId('setup-screen')).toBeVisible()
    await page.getByTestId('consent-face-skip').click()
    await page.getByTestId('setup-done').click()
    await page.getByRole('link', { name: 'Start workout' }).click()
    // §6.9: squats are in the plan (beginner start, 8); curls aren't, so the advanced level's 15.
    await expect(page.getByTestId('target-reps')).toHaveValue('8')
    await page.getByTestId('exercise-curl').click()
    await expect(page.getByTestId('target-reps')).toHaveValue('15')
    await page.getByTestId('target-reps').fill('9')
    await expect(page.getByTestId('target-reps')).toHaveValue('9')
  })

  test('Progress: log a weigh-in, see the neutral trend and BMI note; Settings can clear it', async ({
    page,
  }) => {
    await requireScreens(page)
    await logInToHome(page)
    await page.getByTestId('nav-settings').click()
    await page.getByTestId('about-you-edit').click()
    await page.getByTestId('body-height-cm').fill('180')
    await page.getByTestId('body-weight').fill('81')
    await page.getByTestId('body-save').click()
    await expect(page.getByTestId('about-you-values')).toContainText('180 cm')

    await page.getByTestId('nav-progress').click()
    const card = page.getByTestId('weight-card')
    await expect(card.getByTestId('weight-empty')).toBeVisible()
    await card.getByText('Yesterday', { exact: true }).click()
    await card.getByTestId('weight-input').fill('81.4')
    await card.getByTestId('weight-log').click()
    await expect(card.getByTestId('weight-saved')).toContainText('81.4 kg')
    await card.getByTestId('weight-input').fill('81')
    await card.getByText('Today', { exact: true }).click()
    await card.getByTestId('weight-log').click()
    await expect(card.getByTestId('chart-summary')).toContainText('2 weigh-ins')
    await expect(card.getByTestId('bmi')).toContainText('BMI 25')
    await expect(card.getByTestId('bmi')).toContainText('not a verdict on your health')
    await expect(card).not.toContainText(/gain|lose|target|streak|points/i)
    expect(await noOverflow(page)).toBe(false)

    await page.getByTestId('nav-settings').click()
    await page.getByTestId('about-you-edit').click()
    await page.getByTestId('about-you-clear').click()
    await expect(page.getByTestId('about-you-message')).toHaveText('Cleared.')
    await page.getByTestId('nav-progress').click()
    await expect(page.getByTestId('weight-card').getByTestId('weight-trend')).toBeVisible()
    await expect(page.getByTestId('bmi')).toHaveCount(0)
  })

  test('demo: Arjun’s weigh-ins and BMI show on Progress, never on the leaderboard', async ({
    page,
  }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await page.getByTestId('nav-progress').click()
    await expect(page.getByTestId('weight-card').getByTestId('chart-summary')).toContainText(
      'weigh-ins from',
    )
    await expect(page.getByTestId('bmi')).toBeVisible()
    await page.getByTestId('nav-groups').click()
    await expect(page.locator('main')).not.toContainText(/kg|BMI|cm\b|Intermediate/)
  })
})
