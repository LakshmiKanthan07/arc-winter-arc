import { expect, test, type Page } from '../fixtures/test'
import { logInToHome, openSetup, requireScreens } from '../fixtures/app'
import { POSITIONS } from '../fixtures/geolocation'
import { grantGeolocation } from '../fixtures/permissions'

// Run 11 retest findings (docs/test-report.md). Each test asserts the CORRECT behaviour and is marked
// test.fail while the bug is open: it passes now and turns red when the fix lands → then drop test.fail.
// The Live set chunk path is the dev server's (the e2e build); production names it assets/LiveSet-<hash>.js.
const LIVESET_MODULE = '**/src/screens/LiveSet.tsx*'

async function demoHome(page: Page) {
  await page.goto('/?demo=1')
  await expect(page.getByTestId('home-screen')).toBeVisible()
}

/** WCAG contrast of an element's text against its (opaque, possibly stacked) background. */
const contrastOf = (el: Element) => {
  const cv = document.createElement('canvas')
  const ctx = cv.getContext('2d', { willReadFrequently: true })!
  const rgba = (c: string) => {
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = c
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    return [r!, g!, b!, a! / 255] as const
  }
  const blend = (t: readonly number[], b: number[]) =>
    [0, 1, 2].map((i) => t[i]! * t[3]! + b[i]! * (1 - t[3]!))
  const stack: (readonly number[])[] = []
  for (let e: Element | null = el; e; e = e.parentElement) {
    const c = rgba(getComputedStyle(e).backgroundColor)
    if (c[3] > 0) stack.push(c)
    if (c[3] === 1) break
  }
  let bg = [255, 255, 255]
  for (const c of stack.reverse()) bg = blend(c, bg)
  const fg = blend(rgba(getComputedStyle(el).color), bg)
  const L = (c: number[]) =>
    c
      .map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0)
  const [a, b] = [L(fg), L(bg)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

test.describe('Run 11 findings', () => {
  test('R11-1: a screen chunk that fails to load shows an error with a way back, not a blank app', async ({
    page,
  }) => {
    test.fail(
      true,
      'R11-1 open (frontend-ui): no error boundary around lazy routes; #root goes empty',
    )
    await demoHome(page)
    await page.route(LIVESET_MODULE, (r) => r.abort())
    await page.getByTestId('start-button').click()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(page.getByRole('alert')).toBeVisible()
  })

  test('R11-2: tapping a lazy screen shows loading feedback while it downloads', async ({
    page,
  }) => {
    test.fail(
      true,
      'R11-2 open (frontend-ui): the old screen stays up with no indicator until the chunk loads',
    )
    await demoHome(page)
    // Home's own loading states must be gone first, so only the navigation can show one.
    await expect(page.getByTestId('risk-level')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: /loading/i })).toHaveCount(0)
    await page.route(LIVESET_MODULE, async (r) => {
      await new Promise((ok) => setTimeout(ok, 4000))
      await r.continue()
    })
    await page.getByTestId('start-button').click()
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: /loading/i })
        .first(),
    ).toBeVisible({
      timeout: 1500,
    })
  })

  test('R11-3: if Start workout reads location, the location consent says so', async ({
    page,
    context,
  }) => {
    test.fail(true, 'R11-3 open (frontend-ui): consent copy says "only when you tap Check in"')
    await requireScreens(page)
    await logInToHome(page)
    await grantGeolocation(context, POSITIONS.inside149m)
    await openSetup(page)
    await page.getByTestId('consent-location-optin').click()
    await expect(page.getByTestId('location-message')).toContainText(/opt-in saved/i)
    await page.getByTestId('gym-save').click()
    await expect(page.getByTestId('location-message')).not.toContainText(/denied|couldn/i)
    const consent = await page.getByTestId('consent-location').innerText()
    await page.getByTestId('setup-done').click()

    await page.evaluate(() => {
      const w = window as unknown as { __reads: number }
      w.__reads = 0
      const real = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
      navigator.geolocation.getCurrentPosition = (...a) => {
        w.__reads++
        real(...a)
      }
    })
    await page.getByRole('link', { name: 'Start workout' }).click()
    await page.getByTestId('start-timer').click()
    await expect(page.getByTestId('gym-status')).toBeVisible()
    const reads = await page.evaluate(() => (window as unknown as { __reads: number }).__reads)
    expect(reads, 'Start workout read the location').toBeGreaterThan(0)
    expect(consent, 'consent copy must cover the workout-start read').toMatch(/workout/i)
  })

  test('R11-4: Groups join/create inputs have visible, programmatic labels', async ({ page }) => {
    test.fail(true, 'R11-4 open (frontend-ui): placeholder-only inputs (WCAG 1.3.1, 3.3.2)')
    await demoHome(page)
    await page.getByTestId('nav-groups').click()
    await expect(page.getByLabel(/invite code/i)).toBeVisible()
    await expect(page.getByLabel(/group name/i)).toBeVisible()
  })

  test('R11-5: a session on an unplanned day counts in "sessions this week" (spec §6.3)', async ({
    page,
  }) => {
    test.fail(
      true,
      'R11-5 open (backend-api insights week / frontend-ui Home): unplanned day stays "rest"',
    )
    // Friday: a rest day for the demo user (Mon, Tue, Thu, Sat).
    await page.clock.setFixedTime(new Date('2026-12-18T10:00:00+05:30'))
    await demoHome(page)
    const week = page.getByText(/^\d+ of \d+$/).first()
    await expect(week).toHaveText('0 of 4')
    await page.getByTestId('nav-log').click()
    await page.locator('label', { has: page.getByTestId('log-status-done') }).click()
    await page.getByTestId('log-submit').click()
    await expect(page.getByTestId('log-saved')).toBeVisible()
    await page.getByTestId('nav-home').click()
    await expect(page.getByText(/^\d+ of \d+$/).first()).toHaveText('1 of 4')
  })

  test('R11-6: orange actions meet WCAG AA contrast', async ({ page }) => {
    test.fail(true, 'R11-6 open (frontend-ui): #F97316 gives 2.8:1 with white')
    await demoHome(page)
    const start = await page.getByTestId('start-button').evaluate(contrastOf)
    expect(start, 'Start workout: large bold text needs 3:1').toBeGreaterThanOrEqual(3)
    await page.getByTestId('nav-settings').click()
    const del = await page.getByTestId('delete-all').evaluate(contrastOf)
    expect(del, 'Delete all my data: 16px text needs 4.5:1').toBeGreaterThanOrEqual(4.5)
  })
})
