import type { BrowserContext, Page } from '@playwright/test'
import type { MockPosition } from './geolocation'

/** Grant location and place the device at `pos`. */
export async function grantGeolocation(context: BrowserContext, pos: MockPosition) {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation(pos)
}

/** Deny every permission: geolocation/camera prompts are refused in headless runs. */
export async function denyAllPermissions(context: BrowserContext) {
  await context.clearPermissions()
}

/** Grant the camera (Chromium serves a fake device via the launch flags in playwright.config.ts). */
export async function grantCamera(context: BrowserContext) {
  await context.grantPermissions(['camera'])
}

/**
 * Make the page's geolocation answer PERMISSION_DENIED from now on. Deterministic in every engine:
 * WebKit keeps serving positions after context.clearPermissions() mid-test.
 */
export async function denyGeolocationInPage(page: Page) {
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({
        code: 1,
        message: 'denied',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError)
  })
}

/**
 * Make getUserMedia reject with NotAllowedError (what a "Block" tap gives). Needed because Chromium's
 * --use-fake-ui-for-media-stream (playwright.config.ts) auto-accepts every camera prompt.
 */
export async function denyCameraInPage(page: Page) {
  await page.evaluate(() => {
    // Playwright's WebKit on Windows has no mediaDevices at all, which the app also treats as no camera.
    if (!navigator.mediaDevices) return
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
  })
}
