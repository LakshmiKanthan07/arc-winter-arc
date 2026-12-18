import { expect, test } from '../fixtures/test'
import { requireScreens, SAMPLE_USER } from '../fixtures/app'

// Forgot password on the mock auth (its reset code is 123456; a test value, not a credential).
test.describe('forgot password', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await page.goto('/auth')
    await page.getByTestId('auth-toggle').click()
    await page.getByTestId('auth-forgot').click()
    await page.getByTestId('auth-email').fill(SAMPLE_USER.email)
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-notice')).toContainText(
      /If an account exists for that email/,
    )
  })

  test('code + new password resets it and returns to log in', async ({ page }) => {
    await page.getByTestId('auth-code').fill('123456')
    await page.getByTestId('auth-password').fill('Winter-arc1')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-notice')).toContainText(/Password changed/)
    await expect(page.getByTestId('auth-submit')).toHaveText('Log in')
  })

  test('a wrong code is explained', async ({ page }) => {
    await page.getByTestId('auth-code').fill('000000')
    await page.getByTestId('auth-password').fill('Winter-arc1')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByTestId('auth-error')).toContainText(/code doesn’t match/)
  })
})
