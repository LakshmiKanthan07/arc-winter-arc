// Demo mode (spec §14): ?demo=1 runs the app signed in as the sample user on the mock adapter.
// It is kept for this tab across reloads; ?demo=0 turns it off. Everything shown is sample data.
const KEY = 'arc:demo'

export function readDemoFlag(search = typeof location === 'undefined' ? '' : location.search) {
  const q = new URLSearchParams(search).get('demo')
  if (q === '1') sessionStorage.setItem(KEY, '1')
  if (q === '0') sessionStorage.removeItem(KEY)
  return sessionStorage.getItem(KEY) === '1'
}

export const isDemo = () => sessionStorage.getItem(KEY) === '1'

/** Demo and a real account never mix: a real sign-in or sign-up turns demo mode off. */
export const clearDemo = () => sessionStorage.removeItem(KEY)

/** Leave demo mode with a full page load, so the app restarts on the real (or mock) adapter. */
export function exitDemo() {
  clearDemo()
  location.assign('/auth?demo=0')
}

export const DEMO_NAME = 'Sample: Arjun'

/** Presenter controls. `teammate`: someone else holds the phone, so mock face checks fail (§14 step 6). */
export const demoControls = { teammate: false }
