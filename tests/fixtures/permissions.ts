import type { BrowserContext } from '@playwright/test'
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
