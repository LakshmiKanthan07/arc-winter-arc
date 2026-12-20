import { expect, test } from '../fixtures/test'
import { logInToHome, openSetup, requireScreens } from '../fixtures/app'
import { POSITIONS } from '../fixtures/geolocation'
import { denyGeolocationInPage, grantGeolocation } from '../fixtures/permissions'

// F8/F9 check-in screen. 149 m / 151 m / accuracy classification is decided by the server and
// covered in tests/unit/rules/checkin.test.ts; on the mock adapter the result is sample data.
test.describe('gym check-in (F8, F9)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
  })

  test('without the location opt-in → asks for setup, recording still offered', async ({
    page,
  }) => {
    await page.getByTestId('checkin-button').click()
    await page.getByTestId('checkin-now').click()
    await expect(page.getByTestId('checkin-error')).toContainText(/location/i)
    await expect(page.getByTestId('checkin-error')).toContainText(
      /still record and log your workout/i,
    )
    await expect(page.getByTestId('checkin-result')).toHaveCount(0)
  })

  test('opt in, save gym, check in → result shows distance, weather and points', async ({
    page,
    context,
  }) => {
    await grantGeolocation(context, POSITIONS.inside149m)
    await openSetup(page)
    await page.getByTestId('consent-location-optin').click()
    await expect(page.getByTestId('location-message')).toContainText(/opt-in saved/i)
    await page.getByTestId('gym-save').click()
    await expect(page.getByTestId('location-message')).not.toContainText(/denied|couldn/i)
    await page.getByTestId('setup-done').click()

    await page.getByTestId('checkin-button').click()
    await page.getByTestId('checkin-now').click()
    const result = page.getByTestId('checkin-result')
    await expect(result).toBeVisible()
    await expect(result).toHaveAttribute('data-confirmed', /^(true|false)$/)
    await expect(page.getByTestId('checkin-distance')).toHaveText(/^\d+ m$/)
    await expect(page.getByTestId('checkin-points')).toHaveText(/^\+\d+$/)
    await expect(page.getByTestId('checkin-weather')).not.toBeEmpty()
  })

  test('location permission denied → clear message, recording still offered', async ({
    page,
    context,
  }) => {
    await grantGeolocation(context, POSITIONS.inside149m)
    await openSetup(page)
    await page.getByTestId('consent-location-optin').click()
    await page.getByTestId('gym-save').click()
    await page.getByTestId('setup-done').click()
    await denyGeolocationInPage(page)

    await page.getByTestId('checkin-button').click()
    await page.getByTestId('checkin-now').click()
    await expect(page.getByTestId('checkin-error')).toContainText(/denied/i)
    await expect(page.getByTestId('checkin-error')).toContainText(/still record/i)
  })
})
