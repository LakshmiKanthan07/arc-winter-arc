import { expect, test, type Page } from './test'

// Sample account for the frontend's mock auth (accepts any email + 8-char password). Not a real credential.
export const SAMPLE_USER = {
  email: 'sample.user@example.test',
  password: 'sample-pass-123',
} as const

/**
 * Marks the test fixme while the build has no auth screen (the pre-frontend shell).
 * Self-unlocks once frontend-ui's screens are on the branch under test.
 */
export async function requireScreens(page: Page) {
  await page.goto('/')
  // Wait for the ARC heading before counting: both the pre-frontend shell and the auth screen render
  // it in the same paint as their content. (#root > * was not enough: the sample-data banner paints
  // before the redirect to /auth renders the form, so tests skipped at random.)
  await expect(page.getByRole('heading', { level: 1, name: 'ARC' })).toBeVisible()
  test.fixme(
    (await page.getByTestId('auth-email').count()) === 0,
    'auth/onboarding/log screens not on this branch yet',
  )
}

/** Auth state is in memory (mock), so navigate by clicking only; a page.goto() would sign the user out. */
async function submitAuth(page: Page, mode: 'signup' | 'login') {
  await page.goto('/auth')
  if (mode === 'login') await page.getByTestId('auth-toggle').click()
  await page.getByTestId('auth-email').fill(SAMPLE_USER.email)
  await page.getByTestId('auth-password').fill(SAMPLE_USER.password)
  await page.getByTestId('auth-submit').click()
}

export async function signUpToOnboarding(page: Page) {
  await submitAuth(page, 'signup')
  await expect(page).toHaveURL(/\/onboarding$/)
}

export async function logInToHome(page: Page) {
  await submitAuth(page, 'login')
  await expect(page.getByTestId('home-screen')).toBeVisible()
}

/** True while the app runs on the mock API adapter (no network calls to check). */
export async function onMockAdapter(page: Page) {
  return (await page.getByTestId('sample-data-banner').count()) > 0
}

/** Home → Settings → Setup (location opt-in). */
export async function openSetup(page: Page) {
  await page.getByTestId('nav-settings').click()
  await page.getByTestId('settings-setup').click()
  await expect(page.getByTestId('setup-screen')).toBeVisible()
}

/**
 * Leave a camera set on this phone's queue, as Live set does after Save set (src/lib/todaySets.ts).
 * For Log tests that need a recorded set; the camera path itself is covered in live-set and demo.
 */
export async function queueCameraSet(page: Page, exercise = 'squat', reps = 12) {
  await page.evaluate(
    ([exercise, reps]) => {
      // Demo mode keeps its own queue.
      const prefix = sessionStorage.getItem('arc:demo') === '1' ? 'arc:demo:' : 'arc:'
      const key = `${prefix}sets:${new Date().toLocaleDateString('en-CA')}`
      const sets = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[]
      const set = {
        exercise,
        reps,
        durationSec: 30,
        restSec: 0,
        corrected: false,
        method: 'camera',
      }
      localStorage.setItem(key, JSON.stringify([...sets, set]))
    },
    [exercise, reps] as const,
  )
}
