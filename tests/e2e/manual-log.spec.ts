import { expect, test, type Page } from '../fixtures/test'
import { logInToHome, onMockAdapter, requireScreens, signUpToOnboarding } from '../fixtures/app'
import { denyAllPermissions } from '../fixtures/permissions'

// F3 + §13 "deny camera, location, face consent in turn; manual logging still works".
const FORBIDDEN_CLIENT_FIELDS = ['verified', 'confirmed', 'points', 'riskLevel', 'faceId', 'userId']

async function openLog(page: Page) {
  await logInToHome(page)
  await page.getByTestId('log-button').click()
}

/** Status radios are sr-only; tap the visible label like a user, then confirm the radio took it. */
async function pickStatus(page: Page, status: 'done' | 'shorter' | 'skipped') {
  const radio = page.getByTestId(`log-status-${status}`)
  await page.locator('label', { has: radio }).click()
  await expect(radio).toBeChecked()
}

async function fillAndSave(page: Page, status: 'done' | 'shorter' | 'skipped') {
  await pickStatus(page, status)
  await page.getByTestId('log-energy').selectOption('3')
  await page.getByTestId('log-motivation').selectOption('4')
  await page.getByTestId('log-sleep').fill('7.5')
  if (status === 'skipped') await page.getByTestId('log-reason-preset').selectOption('no_time')
  await page.getByTestId('log-submit').click()
  await expect(page.getByTestId('log-saved')).toBeVisible()
}

test.describe('manual log (F3)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await openLog(page)
  })

  for (const status of ['done', 'shorter', 'skipped'] as const) {
    test(`saves a ${status} session`, async ({ page }) => {
      await fillAndSave(page, status)
    })
  }

  test('no status picked → error, nothing saved', async ({ page }) => {
    await page.getByTestId('log-submit').click()
    await expect(page.getByTestId('log-error-status')).toBeVisible()
    await expect(page.getByTestId('log-saved')).toHaveCount(0)
  })

  for (const sleep of ['14.5', '-1', '7.3']) {
    test(`sleep ${sleep} is rejected (0–14 in half-hour steps)`, async ({ page }) => {
      await pickStatus(page, 'done')
      await page.getByTestId('log-sleep').fill(sleep)
      await page.getByTestId('log-submit').click()
      await expect(page.getByTestId('log-error-sleep')).toBeVisible()
      await expect(page.getByTestId('log-saved')).toHaveCount(0)
    })
  }

  for (const sleep of ['0', '14']) {
    test(`sleep ${sleep} is accepted`, async ({ page }) => {
      await pickStatus(page, 'done')
      await page.getByTestId('log-sleep').fill(sleep)
      await page.getByTestId('log-submit').click()
      await expect(page.getByTestId('log-saved')).toBeVisible()
    })
  }

  test('pain or injury shows see-a-professional advice', async ({ page }) => {
    await page.getByTestId('log-reason-preset').selectOption('pain_injury')
    await expect(page.getByTestId('pain-advice')).toContainText('qualified professional')
  })

  test('request body never carries server-decided fields', async ({ page }) => {
    test.fixme(
      await onMockAdapter(page),
      'mock API adapter makes no network requests; runs once VITE_API_URL points at a backend',
    )
    const bodies: string[] = []
    page.on('request', (r) => {
      const body = r.postData()
      if (r.method() !== 'GET' && body) bodies.push(body)
    })
    await fillAndSave(page, 'done')
    expect(bodies.length).toBeGreaterThan(0)
    for (const body of bodies) {
      const keys = Object.keys(JSON.parse(body) as object)
      for (const f of FORBIDDEN_CLIENT_FIELDS) expect(keys).not.toContain(f)
    }
  })
})

test.describe('manual log still works with permissions denied (§13)', () => {
  for (const denied of ['camera', 'location'] as const) {
    test(`with ${denied} denied`, async ({ page, context }) => {
      await denyAllPermissions(context)
      await requireScreens(page)
      await openLog(page)
      await fillAndSave(page, 'done')
    })
  }

  test('with face consent denied (skipped at setup)', async ({ page }) => {
    await requireScreens(page)
    await signUpToOnboarding(page)
    await page.getByTestId('onboarding-name').fill('Sample User')
    await page.getByTestId('onboarding-submit').click()
    await page.getByTestId('about-you-skip').click() // optional §6.8 step
    await expect(page.getByTestId('setup-screen')).toBeVisible()
    await page.getByTestId('consent-face-skip').click()
    await page.getByTestId('setup-done').click()
    await expect(page.getByTestId('home-screen')).toBeVisible()
    await page.getByTestId('log-button').click()
    await fillAndSave(page, 'done')
  })
})
