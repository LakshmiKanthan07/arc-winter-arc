import { expect, test } from '../fixtures/test'
import { logInToHome, onMockAdapter, requireScreens } from '../fixtures/app'

// F15 + §13 "the leaderboard never shows risk, reasons, sleep or motivation".
const PRIVATE = /risk|reason|sleep|motivation|energy|missed/i

test.describe('groups and leaderboard (F15)', () => {
  test.beforeEach(async ({ page }) => {
    await requireScreens(page)
    await logInToHome(page)
    await page.getByTestId('nav-groups').click()
  })

  test('no groups yet → empty state', async ({ page }) => {
    await expect(page.getByTestId('empty')).toBeVisible()
  })

  test('join by code → leaderboard with three tabs, no private fields', async ({ page }) => {
    test.skip(!(await onMockAdapter(page)), 'invite code WNTR26 exists only in sample data')
    await page.getByTestId('join-code').fill('WNTR26')
    await page.getByTestId('join-name').fill('Sample Me')
    await page.getByTestId('join-submit').click()

    const board = page.getByTestId('leaderboard')
    for (const metric of ['streak', 'consistency', 'determination']) {
      await page.getByTestId(`board-tab-${metric}`).click()
      await expect(page.getByTestId(`board-tab-${metric}`)).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByTestId('leaderboard-row').first()).toBeVisible()
      await expect(page.getByTestId('leaderboard-row')).toHaveCount(4)
      await expect(board).not.toContainText(PRIVATE)
    }
    await expect(page.getByText(/camera-verified/i)).toBeVisible() // determination tab note
    await expect(board).toContainText('(you)')
  })

  test('unknown invite code → error, no leaderboard', async ({ page }) => {
    await page.getByTestId('join-code').fill('ZZZZZZ')
    await page.getByTestId('join-name').fill('Sample Me')
    await page.getByTestId('join-submit').click()
    await expect(page.getByTestId('group-error')).toBeVisible()
    await expect(page.getByTestId('leaderboard')).toHaveCount(0)
  })

  test('create a group → 6-character invite code listed', async ({ page }) => {
    await page.getByTestId('create-name').fill('Morning crew (sample)')
    await page.getByTestId('create-display-name').fill('Sample Me')
    await page.getByTestId('create-submit').click()
    await expect(page.getByTestId('leaderboard')).toBeVisible()
    await page.getByTestId('nav-groups').click()
    await expect(page.getByTestId('invite-code')).toHaveText(/^Code [A-Z0-9]{6}$/)
  })

  test('leave a group → back to the list, group gone', async ({ page }) => {
    await page.getByTestId('create-name').fill('Morning crew (sample)')
    await page.getByTestId('create-display-name').fill('Sample Me')
    await page.getByTestId('create-submit').click()
    await expect(page.getByTestId('leaderboard')).toBeVisible()
    await page.getByTestId('leave-group').click()
    await expect(page).toHaveURL(/\/groups$/)
    await expect(page.getByTestId('empty')).toBeVisible()
  })
})
