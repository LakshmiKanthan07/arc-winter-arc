import { expect, test } from '@playwright/test'

// Smoke test against the current shell (src/App.tsx). Update when the real Home lands.
test('shell loads on a 375×812 phone with no errors or sideways scroll', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto('/')

  await expect(page).toHaveTitle(/ARC/)
  await expect(page.getByRole('heading', { level: 1, name: 'ARC' })).toBeVisible()
  await expect(page.getByText("Don't just start your Winter Arc. Finish it.")).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  expect(errors).toEqual([])
})
