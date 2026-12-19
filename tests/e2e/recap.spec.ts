import { expect, test } from '../fixtures/test'
import { logInToHome, requireScreens } from '../fixtures/app'

// Winter Arc recap (GET /recap, contract v1.14) on a 375×812 phone.
const BADGES = [
  'first_session',
  'first_verified_set',
  'first_cold_checkin',
  'four_week_streak',
  'comeback',
]

test.describe('Winter Arc recap', () => {
  test('demo: Progress → recap shows season totals and the five badges in order', async ({
    page,
  }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await page.getByTestId('nav-progress').click()
    await page.getByTestId('recap-link').click()
    await expect(page).toHaveURL(/\/recap$/)
    await expect(page.getByTestId('recap-hero')).toContainText(/sessions? since/)
    await expect(page.getByTestId('recap-stats')).toContainText('Planned days done')
    const ids = await page
      .getByTestId('badges')
      .locator('li')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(ids).toEqual(BADGES.map((b) => `badge-${b}`))
    await expect(page.getByTestId('recap-share')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflow).toBe(false)
  })

  test('mock: a locked badge says "Not yet", never "failed"; share falls back to an image', async ({
    page,
  }) => {
    await requireScreens(page)
    await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }))
    await logInToHome(page)
    await page.getByTestId('nav-progress').click()
    await page.getByTestId('recap-link').click()
    await expect(page.getByTestId('badge-four_week_streak')).toContainText('Not yet')
    await expect(page.locator('main')).not.toContainText(/failed/i)
    const download = page.waitForEvent('download')
    await page.getByTestId('recap-share').click()
    expect((await download).suggestedFilename()).toBe('winter-arc-recap.png')
    await expect(page.getByTestId('recap-share-message')).toHaveText(
      'Recap card saved as an image.',
    )
  })
})
