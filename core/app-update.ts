import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { emitEvent } from './events.ts'
import {
  createMainAppUpdateChecker,
  type AppUpdateRuntimeFacts,
  type UpdateCheckFetch,
} from '../electron/app-update-install.mjs'
import {
  APP_UPDATE_AUTO_INSTALL,
  APP_UPDATE_CACHE_MS,
  APP_UPDATE_FETCH_TIMEOUT_MS,
  type AppUpdateStatus,
} from '../shared/app-update.ts'

export {
  APP_UPDATE_AUTO_INSTALL,
  APP_UPDATE_CACHE_MS,
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  APP_UPDATE_FETCH_TIMEOUT_MS,
  APP_UPDATE_GITHUB_OWNER,
  APP_UPDATE_GITHUB_RELEASES_URL,
  APP_UPDATE_GITHUB_REPO,
  PARKED_AUTO_INSTALL_MESSAGE,
  PARKED_AUTO_INSTALL_NOTICE,
  appUpdateRowLabel,
  compareVersions,
  isAllowedAppUpdateUrl,
  isNewerVersion,
  normalizeVersion,
  parseGithubRelease,
  preferredReleaseAsset,
  shouldShowUpdatesTab,
  startParkedAutoInstall,
  withTimeout,
} from '../shared/app-update.ts'
export type { AppUpdateAsset, AppUpdateStatus, GithubReleaseJson } from '../shared/app-update.ts'

export type AppUpdateFetch = UpdateCheckFetch

export type CheckAppUpdateOptions = {
  currentVersion?: string
  fetch?: AppUpdateFetch
  now?: number
  refresh?: boolean
  feedUrl?: string
  arch?: string
  skipNetworkInTest?: boolean
  timeoutMs?: number
  /** Test seam. Production reads `process.env` and probes the running app. */
  env?: NodeJS.ProcessEnv
  runtime?: AppUpdateRuntimeFacts
}

export function readAppVersion(): string {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const candidates = [
    path.resolve(here, '../package.json'),
    path.resolve(process.cwd(), 'package.json'),
  ]
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: string }
      if (pkg.version && typeof pkg.version === 'string') return pkg.version
    } catch {
      // Try the next location.
    }
  }
  return process.env.npm_package_version || '0.0.0'
}

export function createAppUpdateChecker(options: { cacheMs?: number; timeoutMs?: number } = {}) {
  return createMainAppUpdateChecker<AppUpdateStatus>({
    cacheMs: options.cacheMs ?? APP_UPDATE_CACHE_MS,
    timeoutMs: options.timeoutMs ?? APP_UPDATE_FETCH_TIMEOUT_MS,
    currentVersion: () => readAppVersion(),
    onEvent: (status) => emitEvent({ type: 'app-update', update: status }),
  })
}

export const appUpdateChecker = createAppUpdateChecker()

export async function checkAppUpdate(options: CheckAppUpdateOptions = {}): Promise<AppUpdateStatus> {
  return appUpdateChecker.check(options)
}

export function parkedAutoInstallState(): {
  autoInstall: typeof APP_UPDATE_AUTO_INSTALL
  reason: string
} {
  return {
    autoInstall: APP_UPDATE_AUTO_INSTALL,
    reason:
      'Automatic download and install stay off. The Update badge downloads only after a click, then installs in place for a packaged Developer ID build on team A7WWML89LQ or opens a verified DMG otherwise. See docs/releases.md.',
  }
}
