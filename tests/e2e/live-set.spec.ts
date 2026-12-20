import { expect, test } from '../fixtures/test'
import { logInToHome, requireScreens } from '../fixtures/app'
import { denyCameraInPage, grantCamera, stubCamera } from '../fixtures/permissions'

// F10–F13, F16 on the Live set screen. Real rep counting needs the MediaPipe model (CDN) and a video of
// a person exercising, so it is a manual real-device check (docs/test-plan.md, script M1); rep logic is
// unit-tested in src/pose/*.test.ts. These tests cover the paths that must always work.
const POSE_CDNS = ['**/cdn.jsdelivr.net/**', '**/storage.googleapis.com/**']

test.describe('live set (F10–F13, F16)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
    // Auth is in memory, so reach /live by clicking from Home rather than page.goto.
    await page.getByRole('link', { name: 'Start workout' }).click()
    await expect(page).toHaveURL(/\/live$/)
  })

  test('camera permission denied → says so and offers Try again, no hand count', async ({
    page,
  }) => {
    await denyCameraInPage(page)
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('camera-error')).toContainText(/camera isn’t available/i)
    await expect(page.getByTestId('start-camera')).toHaveText('Try again')
    await expect(page.getByTestId('reps-plus')).toHaveCount(0)
  })

  test('pose model unavailable → says so and offers Try again', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'fake camera device is Chromium-only')
    await grantCamera(context)
    for (const url of POSE_CDNS) await page.route(url, (r) => r.abort())
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('camera-error')).toContainText(/pose model couldn’t load/i)
    await expect(page.getByTestId('start-camera')).toHaveText('Try again')
  })

  test('video never leaves the device: no request carries frames while the camera runs', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'fake camera device is Chromium-only')
    await grantCamera(context)
    for (const url of POSE_CDNS) await page.route(url, (r) => r.abort())
    const uploads: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET') uploads.push(`${r.method()} ${r.url()}`)
    })
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('camera-error')).toBeVisible()
    expect(uploads).toEqual([])
  })
})

test.describe('live set with a stubbed camera (both engines)', () => {
  test('outside demo mode: R counts nothing, and a set with no reps can’t be saved', async ({
    page,
  }) => {
    await stubCamera(page, 0)
    await requireScreens(page)
    await logInToHome(page)
    await page.getByRole('link', { name: 'Start workout' }).click()
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('finish-set')).toBeVisible()
    await page.keyboard.press('r')
    await expect(page.getByTestId('rep-count')).toHaveText('0')
    await page.getByTestId('finish-set').click()
    await expect(page.getByTestId('save-set')).toBeDisabled()
    await expect(page.getByTestId('reps-plus')).toHaveCount(0)
    await page.getByTestId('discard-set').click()
    await expect(page.getByTestId('start-camera')).toBeVisible()
  })

  test('the count can be lowered, never raised above the camera’s, then logged', async ({
    page,
  }) => {
    await stubCamera(page, 0)
    await page.goto('/?demo=1') // the scripted R key counts reps in demo mode only
    await page.getByTestId('start-button').click()
    await page.getByTestId('start-camera').click()
    const count = page.getByTestId('rep-count')
    await expect(async () => {
      await page.keyboard.press('r')
      await expect(count).not.toHaveText('0', { timeout: 500 })
    }).toPass()
    await page.keyboard.press('r')
    const counted = Number(await count.innerText())
    await page.getByTestId('finish-set').click()
    await expect(page.getByTestId('reps-plus')).toBeDisabled()
    await page.getByTestId('reps-minus').click()
    await expect(page.getByTestId('reps-value')).toHaveText(String(counted - 1))
    await page.getByTestId('save-set').click()
    await expect(page.getByTestId('set-note')).toContainText(/set saved on this phone/i)
    await page.getByTestId('nav-log').click()
    await expect(page.getByTestId('set-row')).toContainText(
      `Squats: ${counted - 1} reps (corrected)`,
    )
  })
})
