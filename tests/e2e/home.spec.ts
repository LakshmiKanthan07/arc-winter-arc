import { expect, test } from '@playwright/test'
import { logInToHome, onMockAdapter, requireScreens } from '../fixtures/app'

// F4/F5/F6 on Home. On the mock adapter the data is the sample user (4 → 1 sessions/week),
// so risk is high with reasons and a pending suggestion; with a real backend the values vary.
test.describe('Home (F4–F6)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
  })

  test('loading resolves to a risk level with plain-word reasons (no error)', async ({ page }) => {
    // Loading may already be gone; when present it must resolve to content, not an error.
    await expect(page.getByTestId('loading')).toHaveCount(0)
    await expect(page.getByTestId('load-error')).toHaveCount(0)
    const risk = page.getByTestId('risk-level')
    await expect(risk).toHaveAttribute('data-risk', /^(insufficient_data|low|moderate|high)$/)
    if ((await risk.getAttribute('data-risk')) !== 'insufficient_data') {
      await expect(page.getByTestId('risk-reasons').getByRole('listitem').first()).toBeVisible()
    }
  })

  test('says risk comes from rules, not AI (CLAUDE.md principle 6)', async ({ page }) => {
    await expect(page.getByText(/simple rules/i)).toBeVisible()
    await expect(page.getByText(/not AI/)).toBeVisible()
  })

  test('streak and Determination Score are whole numbers ≥ 0', async ({ page }) => {
    for (const id of ['streak', 'determination-score']) {
      await expect(page.getByTestId(id)).toHaveText(/^\d+$/)
    }
  })

  test('sample data is labelled as sample data', async ({ page }) => {
    test.skip(!(await onMockAdapter(page)), 'connected to a real backend')
    await expect(page.getByTestId('sample-data-banner')).toContainText(/sample data/i)
  })

  test('sample user: high risk, reasons name the misses, one suggestion', async ({ page }) => {
    test.skip(!(await onMockAdapter(page)), 'values only fixed on the mock adapter')
    await expect(page.getByTestId('risk-level')).toHaveAttribute('data-risk', 'high')
    await expect(page.getByTestId('risk-reasons')).toContainText(/missed in a row/)
    await expect(page.getByTestId('suggestion')).toHaveCount(1)
    await expect(page.getByTestId('suggestion')).toHaveAttribute('data-type', /\w+/)
  })

  for (const [button, reply] of [
    ['suggestion-accept', /accepted/i],
    ['suggestion-reject', /later/i],
  ] as const) {
    test(`answering the suggestion with ${button} is final`, async ({ page }) => {
      await expect(page.getByTestId('risk-level')).toBeVisible() // insights loaded
      const suggestion = page.getByTestId('suggestion')
      test.skip((await suggestion.count()) === 0, 'no suggestion for this user today')
      await page.getByTestId(button).click()
      await expect(page.getByTestId('suggestion-response')).toHaveText(reply)
      // Terminal once answered: both buttons gone.
      await expect(page.getByTestId('suggestion-accept')).toHaveCount(0)
      await expect(page.getByTestId('suggestion-reject')).toHaveCount(0)
    })
  }

  test('Check in and Log workout are reachable from Home', async ({ page }) => {
    await page.getByTestId('log-button').click()
    await expect(page).toHaveURL(/\/log$/)
    await page.getByTestId('nav-home').click()
    await page.getByTestId('checkin-button').click()
    await expect(page).toHaveURL(/\/checkin$/)
  })

  test('no sideways scroll at 375 px', async ({ page }) => {
    await expect(page.getByTestId('risk-level')).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
