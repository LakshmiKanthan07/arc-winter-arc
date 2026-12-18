import { expect, test } from '../fixtures/test'
import { requireScreens } from '../fixtures/app'

// SEC-001/002/003/004/008 on the mock auth. Mock hooks: "+exists" signs up as an existing
// account, "+unconfirmed" logs in to an account whose email code was never entered.
const banner = '[data-testid="sample-data-banner"][data-demo="true"]'

test.describe('demo mode and real auth never mix', () => {
  test('in demo, /auth has no forms; Exit demo clears it and survives a reload', async ({
    page,
  }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await expect(page.locator(banner)).toBeVisible()
    await page.goto('/auth')
    await expect(page.getByTestId('auth-demo-notice')).toContainText(
      /Exit demo to sign up or log in/,
    )
    await expect(page.getByTestId('auth-email')).toHaveCount(0)
    await page.getByTestId('auth-exit-demo').click()
    await expect(page.getByTestId('auth-email')).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('auth-email')).toBeVisible()
    await expect(page.locator(banner)).toHaveCount(0)
    expect(await page.evaluate(() => sessionStorage.getItem('arc:demo'))).toBeNull()
  })

  test('banner Exit demo and sign out both leave demo mode for good', async ({ page }) => {
    await requireScreens(page)
    await page.goto('/?demo=1')
    await page.getByTestId('exit-demo').click()
    await expect(page.getByTestId('auth-email')).toBeVisible()
    await page.reload()
    await expect(page.locator(banner)).toHaveCount(0)

    await page.goto('/settings?demo=1')
    await page.getByTestId('sign-out').click()
    await expect(page.getByTestId('auth-email')).toBeVisible()
    await page.reload()
    await expect(page.locator(banner)).toHaveCount(0)
  })
})

test.describe('unconfirmed accounts and error wording', () => {
  test('log in to an unconfirmed account → confirm step with Resend code', async ({ page }) => {
    await requireScreens(page)
    await page.goto('/auth')
    await page.getByTestId('auth-toggle').click()
    await page.getByTestId('auth-email').fill('asha+unconfirmed@example.com')
    await page.getByTestId('auth-password').fill('Winter-arc1')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByText(/6-digit code to asha\+unconfirmed@example.com/)).toBeVisible()
    await page.getByTestId('auth-resend').click()
    await expect(page.getByTestId('auth-notice')).toContainText(/sent a new code/)
  })

  test('sign up with an existing email offers Confirm your email', async ({ page }) => {
    await requireScreens(page)
    await page.goto('/auth')
    await page.getByTestId('auth-email').fill('asha+exists@example.com')
    await page.getByTestId('auth-password').fill('Winter-arc1')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-error')).toHaveText('That email is already signed up.')
    await expect(page.getByTestId('auth-error')).not.toContainText(/User already exists/)
    await page.getByTestId('auth-confirm-existing').click()
    await expect(page.getByTestId('auth-resend')).toBeVisible()
    await expect(page.getByTestId('auth-code')).toBeVisible()
  })
})
