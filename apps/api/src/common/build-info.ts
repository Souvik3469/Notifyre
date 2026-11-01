import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Identity of the running build, resolved once at module load.
 *
 * `version` answers "which release is this" but moves only when someone bumps
 * package.json, so on its own it cannot tell you whether the last push went
 * live. `commit` is the signal that actually does: Render injects
 * RENDER_GIT_COMMIT into every deploy, so a changed SHA means new code is
 * serving. Locally there is no such variable and it reports 'unknown'.
 */
function resolveVersion(): string {
  // dist/common/ and src/common/ are both two levels below apps/api, so this
  // one path works for the compiled build and for ts-node/jest alike.
  try {
    const pkg = readFileSync(join(__dirname, '../../package.json'), 'utf8');
    return (JSON.parse(pkg) as { version?: string }).version ?? 'unknown';
  } catch {
    return process.env.npm_package_version ?? 'unknown';
  }
}

const startedAt = new Date();

export const BUILD_INFO = {
  version: resolveVersion(),
  commit: (process.env.RENDER_GIT_COMMIT ?? 'unknown').slice(0, 7),
  startedAt: startedAt.toISOString(),
} as const;

/** Seconds since this process booted — resets to ~0 on every redeploy. */
export function uptimeSeconds(): number {
  return Math.floor(process.uptime());
}
