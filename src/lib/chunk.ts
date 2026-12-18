const RELOAD_KEY = 'arc:chunk-reload'
const RELOAD_GAP_MS = 60_000

/** A lazy screen's file failed to download (flaky network, or a redeploy removed the old hash). */
export function isChunkError(e: unknown) {
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e)
  return /dynamically imported module|module script failed|ChunkLoadError|Loading chunk/i.test(m)
}

/** Reload once to pick up the new build; a second failure within a minute shows the error instead. */
export function reloadOnceForChunk(now = Date.now(), reload = () => location.reload()) {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
  if (now - last < RELOAD_GAP_MS) return false
  sessionStorage.setItem(RELOAD_KEY, String(now))
  reload()
  return true
}
