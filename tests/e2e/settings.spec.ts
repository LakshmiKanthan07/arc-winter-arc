import { expect, test } from '@playwright/test'
import { logInToHome, requireScreens } from '../fixtures/app'

// F17 Settings: remove face (only when enrolled), delete all data (behind a confirm), sign out.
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

  test('no face enrolled: no remove button, a link to Setup instead', async ({ page }) => {
    await expect(page.getByTestId('face-not-enrolled')).toBeVisible()
    await expect(page.getByTestId('remove-face')).toHaveCount(0)
  })

  test('remove face needs a confirm, reports it, and the button goes away', async ({ page }) => {
    // The mock user starts with no face: opt in and enrol one in Setup first.
    await page.getByTestId('settings-setup').click()
    // Controlled checkbox: it ticks once the opt-in is saved, so click and wait.
    await page.getByTestId('consent-face-optin').click()
    await expect(page.getByTestId('consent-face-optin')).toBeChecked()
    await page.getByTestId('face-enrol').click()
    await expect(page.getByTestId('face-message')).toContainText(/Face enrolled/)
    await page.getByTestId('setup-done').click()
    await page.getByTestId('nav-settings').click()
    await page.getByTestId('remove-face').click()
    await page.getByTestId('remove-face-confirm').click()
    await expect(page.getByTestId('settings-message')).toContainText(/face was removed/i)
    await expect(page.getByTestId('remove-face')).toHaveCount(0)
    await expect(page.getByTestId('face-not-enrolled')).toBeVisible()
  })

  test('sign out returns to the auth screen', async ({ page }) => {
    await page.getByTestId('sign-out').click()
    await expect(page).toHaveURL(/\/auth$/)
  })
})
