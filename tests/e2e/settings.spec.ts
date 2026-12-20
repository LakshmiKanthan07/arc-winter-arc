import { expect, test } from '../fixtures/test'
import { logInToHome, requireScreens } from '../fixtures/app'

// F17 Settings: delete all data (behind a confirm), sign out.
test.describe('settings (F17)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
    await page.getByTestId('nav-settings').click()
  })

  test('delete all data needs a confirm, then returns to sign-up', async ({ page }) => {
    await expect(page.getByTestId('delete-all-confirm')).toHaveCount(0)
    await page.getByTestId('delete-all').click()
    await page.getByTestId('delete-all-confirm').click()
    await expect(page).toHaveURL(/\/auth$/)
    await expect(page.getByTestId('auth-email')).toBeVisible()
  })

  test('sign out returns to the auth screen', async ({ page }) => {
    await page.getByTestId('sign-out').click()
    await expect(page).toHaveURL(/\/auth$/)
  })
})
