import { test as base } from '@playwright/test'

export * from '@playwright/test'

// src/index.css @imports Google Fonts, so the page's load event waits on that CDN. On a slow link
// page.goto timed out at random (Run 11). Tests get an empty stylesheet and fall back to system fonts; the demo video keeps the real ones.
export const test = base.extend<{ noWebFonts: void }>({
  noWebFonts: [
    async ({ context }, use, testInfo) => {
      if (testInfo.project.name !== 'demo-video')
        await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) =>
          // An empty 200 (not abort) so the smoke test's console-error check stays meaningful.
          r.fulfill({ status: 200, contentType: 'text/css', body: '' }),
        )
      await use()
    },
    { auto: true },
  ],
})
