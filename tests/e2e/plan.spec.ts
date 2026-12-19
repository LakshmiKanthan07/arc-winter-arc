import { expect, test } from '../fixtures/test'
import { logInToHome, requireScreens } from '../fixtures/app'

// Spec §6.9 weekly plan and sets × reps daily log, on a 375×812 phone.
const noOverflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > innerWidth)

test.describe('weekly plan (§6.9)', () => {
  test('set a plan, log its sets × reps; a same-day edit replaces it', async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
    await page.getByTestId('nav-settings').click()
    await expect(page.getByTestId('plan-empty')).toBeVisible()
    await page.getByTestId('plan-edit').click()
    await page.getByTestId('plan-sets-squat').fill('2')
    await page.getByTestId('plan-reps-squat').fill('12')
    await page.getByTestId('plan-sets-pushup').fill('1')
    await page.getByTestId('plan-reps-pushup').fill('10')
    await page.getByTestId('plan-save').click()
    await expect(page.getByTestId('plan-current')).toContainText('Squats 2 × 12')

    await page.getByTestId('nav-log').click()
    await expect(page.getByTestId('log-row-squat')).toHaveCount(2)
    await expect(page.getByText(/Energy|Motivation/)).toHaveCount(0)
    await expect(page.getByTestId('log-reps-squat-0')).toHaveValue('12')
    await page.getByTestId('log-reps-squat-1').fill('10')
    await page.getByTestId('log-add-pushup').click()
    await expect(page.getByTestId('log-row-pushup')).toHaveCount(2)
    expect(await noOverflow(page)).toBe(false)
    const radio = page.getByTestId('log-status-done')
    await page.locator('label', { has: radio }).click()
    await page.getByTestId('log-submit').click()
    await expect(page.getByTestId('log-saved')).toBeVisible()
    await expect(page.getByTestId('set-row')).toHaveCount(4)

    // Set today → a same-day edit replaces it (the server's "no goal before today" rule).
    await page.getByTestId('nav-settings').click()
    await page.getByTestId('plan-edit').click()
    await page.getByTestId('plan-reps-squat').fill('15')
    await page.getByTestId('plan-save').click()
    await expect(page.getByTestId('plan-current')).toContainText('Squats 2 × 15')
    await expect(page.getByTestId('plan-pending')).toHaveCount(0)
  })

  test('demo: a change to an older plan waits for Monday, and can be cancelled', async ({
    page,
  }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await page.getByTestId('nav-settings').click()
    await expect(page.getByTestId('plan-current')).toContainText('Squats 3 × 12')
    await page.getByTestId('plan-edit').click()
    await page.getByTestId('plan-reps-squat').fill('15')
    await page.getByTestId('plan-save').click()
    await expect(page.getByTestId('plan-pending')).toContainText(
      /Your new plan starts Mon \d+ \w+\. This week stays as it is\./,
    )
    await expect(page.getByTestId('plan-current')).toContainText('Squats 3 × 12')
    expect(await noOverflow(page)).toBe(false)
    await page.getByTestId('plan-cancel-pending').click()
    await expect(page.getByTestId('plan-pending')).toHaveCount(0)
  })

  test('demo: Arjun’s plan fills the Log rows and sets the Live set target', async ({ page }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await page.getByTestId('nav-log').click()
    for (const e of ['squat', 'pushup', 'curl'])
      await expect(page.getByTestId(`log-group-${e}`)).toBeVisible()
    await page.getByTestId('nav-home').click()
    await page.getByRole('link', { name: 'Start workout' }).click()
    await page.getByTestId('exercise-pushup').click()
    await expect(page.getByTestId('target-reps')).toHaveValue('10')
  })
})
