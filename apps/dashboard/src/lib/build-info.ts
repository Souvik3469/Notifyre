/**
 * Identity of the bundle the browser is currently running.
 *
 * `commit` is the useful half: Vercel injects VERCEL_GIT_COMMIT_SHA into every
 * build, so comparing this against the SHA you pushed tells you whether the
 * deploy actually landed, which `version` cannot do on its own — it only moves
 * when package.json is bumped. Both are frozen into the bundle at build time,
 * so a stale cached bundle reports its own (old) values, not the live ones.
 */
export const BUILD_INFO = {
  version: __APP_VERSION__,
  commit: __APP_COMMIT__,
} as const

// Lets you read the deployed build straight from the browser console on any
// page, without needing the status page to be reachable.
if (typeof window !== 'undefined') {
  ;(window as unknown as { __NOTIFYRE_BUILD__: typeof BUILD_INFO }).__NOTIFYRE_BUILD__ = BUILD_INFO
}
