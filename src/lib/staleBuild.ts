// A tab that outlives a deploy (or a dev-server restart) still references the old build's code files, which no longer
// exist, so opening a screen it hasn't loaded yet fails with "Failed to fetch dynamically imported module". The fix is
// to load the current build: reload the page once. A short guard stops a reload loop when the file is really missing.

const KEY = 'cv:stale-build-reload';
const GUARD_MS = 30_000;

const PATTERNS = [
  /Failed to fetch dynamically imported module/i, // Chromium
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite's CSS preload
];

/** Whether `error` is a code file of this app failing to load (not an error inside the screen itself). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return PATTERNS.some((p) => p.test(message));
}

/** Reloads the page to fetch the current build, unless that was just tried. Returns whether it reloaded. */
export function reloadForNewBuild(): boolean {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    // Storage blocked: still reload once per page life (the guard below resets with the page).
  }
  const now = Date.now();
  if (now - last < GUARD_MS) return false;
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    // ignore
  }
  window.location.reload();
  return true;
}
