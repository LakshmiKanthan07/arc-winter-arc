import { expect, test, type Page } from '../fixtures/test'
import { logInToHome, requireScreens } from '../fixtures/app'
import { denyCameraInPage, grantCamera } from '../fixtures/permissions'

// F10–F13, F16 on the Live set screen. Real rep counting needs the MediaPipe model (CDN) and a video of
// a person exercising, so it is a manual real-device check (docs/test-plan.md, script M1); rep logic is
// unit-tested in src/pose/*.test.ts. These tests cover the paths that must always work.
const POSE_CDNS = ['**/cdn.jsdelivr.net/**', '**/storage.googleapis.com/**']

async function countAndSave(page: Page, reps: number) {
  for (let i = 0; i < reps; i++) await page.getByTestId('reps-plus').click()
  await page.getByTestId('reps-minus').click() // correct one down, like a user fixing a miscount
  await page.getByTestId('finish-set').click()
  await expect(page.getByTestId('reps-value')).toHaveText(String(reps - 1))
  await page.getByTestId('save-set').click()
}

test.describe('live set (F10–F13, F16)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
    // Auth is in memory, so reach /live by clicking from Home rather than page.goto.
    await page.getByRole('link', { name: 'Start workout' }).click()
    await expect(page).toHaveURL(/\/live$/)
  })

  test('timer set: count by hand, save → added to today’s log', async ({ page }) => {
    await page.getByTestId('exercise-squat').click()
    await page.getByTestId('start-timer').click()
    await expect(page.getByTestId('live-timer').filter({ visible: true })).toHaveText(/^\d+:\d{2}$/)
    await countAndSave(page, 6)
    await expect(page.getByText(/set (added to today’s log|saved on this phone)/i)).toBeVisible()

    await page.getByTestId('nav-log').click()
    await expect(page.getByTestId('log-sets')).toContainText('5 reps (timer')
    await expect(page.getByTestId('log-sets')).toContainText(/squat/i)
  })

  test('camera permission denied → falls back to timer, set still saves', async ({ page }) => {
    await denyCameraInPage(page)
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('set-note')).toContainText(/camera isn’t available/i)
    await countAndSave(page, 3)
    await expect(page.getByText(/set (added|saved)/i)).toBeVisible()
  })

  test('pose model unavailable → falls back to timer, set still saves', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'fake camera device is Chromium-only')
    await grantCamera(context)
    for (const url of POSE_CDNS) await page.route(url, (r) => r.abort())
    await page.getByTestId('start-camera').click()
    await expect(page.getByTestId('set-note')).toContainText(/pose model couldn’t load/i)
    await countAndSave(page, 3)
    await expect(page.getByText(/set (added|saved)/i)).toBeVisible()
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
    await expect(page.getByTestId('set-note')).toBeVisible()
    expect(uploads).toEqual([])
  })
})
