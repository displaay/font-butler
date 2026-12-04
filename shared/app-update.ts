import {
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  APP_UPDATE_GITHUB_OWNER,
  APP_UPDATE_GITHUB_REPO,
  APP_UPDATE_GITHUB_RELEASES_URL,
  RETAIL_EULA_EXTERNAL_URL,
  appUpdateRowLabel,
  compareVersions,
  isAllowedAppUpdateUrl,
  isNewerVersion,
  normalizeVersion,
  parseSemver,
} from '../electron/app-update.mjs'

export {
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  APP_UPDATE_GITHUB_OWNER,
  APP_UPDATE_GITHUB_REPO,
  APP_UPDATE_GITHUB_RELEASES_URL,
  RETAIL_EULA_EXTERNAL_URL,
  appUpdateRowLabel,
  compareVersions,
  isAllowedAppUpdateUrl,
  isNewerVersion,
  normalizeVersion,
  parseSemver,
}

/** Auto-download / auto-install stay off until Apple signing and notarization land. */
export const APP_UPDATE_AUTO_INSTALL = 'parked' as const

export const APP_UPDATE_CACHE_MS = 60 * 60 * 1000
export const APP_UPDATE_FETCH_TIMEOUT_MS = 4000
export const APP_UPDATE_NOTES_LIMIT = 32 * 1024

export const PARKED_AUTO_INSTALL_MESSAGE =
  'Cuttler does not download or install an update on its own. Click Update next to Settings.'

export const PARKED_AUTO_INSTALL_NOTICE =
  'Click Update next to Settings to download and install this version. Nothing is downloaded until you click.'

export type AppUpdateAsset = {
  name: string
  url: string
  contentType?: string
  size?: number
}

export type AppUpdateStatus = {
  currentVersion: string
  latestVersion: string | null
  updateAvailable: boolean
  releaseName: string | null
  releaseNotes: string | null
  htmlUrl: string | null
  publishedAt: string | null
  assets: AppUpdateAsset[]
  preferredAsset: AppUpdateAsset | null
  autoInstall: typeof APP_UPDATE_AUTO_INSTALL
  checkedAt: number
  error?: string
  testFeedBuild?: boolean
  /** Library root for a marked test build. Shown in Settings so it can be confirmed. */
  testFeedDataDir?: string
}

export type AppUpdatePlatform = {
  platform: string
  arch: string
}

export function sanitizeAppUpdateUrl(url: string | null | undefined): string | null {
  const value = (url ?? '').trim()
  if (!value || !isAllowedAppUpdateUrl(value)) return null
  return value
}

export function currentPlatform(): AppUpdatePlatform {
  return {
    platform: 'darwin',
    arch: 'arm64',
  }
}

function assetScore(asset: AppUpdateAsset, platform: AppUpdatePlatform): number {
  const name = asset.name.toLowerCase()
  let score = 0
  if (name.endsWith('.dmg')) score += 20
  else if (name.endsWith('.zip')) score += 10
  else return 0
  const arch = platform.arch.toLowerCase()
  if (arch === 'arm64' && /arm64|aarch64|apple-silicon/.test(name)) score += 8
  if ((arch === 'x64' || arch === 'ia32') && /x64|amd64|x86_64|intel/.test(name)) score += 8
  if (/universal/.test(name)) score += 4
  if (platform.platform === 'darwin' && /mac|darwin|osx/.test(name)) score += 2
  return score
}

export function preferredReleaseAsset(
  assets: AppUpdateAsset[],
  platform: AppUpdatePlatform = currentPlatform(),
): AppUpdateAsset | null {
  let best: AppUpdateAsset | null = null
  let bestScore = 0
  for (const asset of assets) {
    const score = assetScore(asset, platform)
    if (score > bestScore) {
      best = asset
      bestScore = score
    }
  }
  return best
}

export function emptyAppUpdateStatus(
  currentVersion: string,
  extra: Partial<AppUpdateStatus> = {},
): AppUpdateStatus {
  return {
    currentVersion: normalizeVersion(currentVersion) || currentVersion,
    latestVersion: null,
    updateAvailable: false,
    releaseName: null,
    releaseNotes: null,
    htmlUrl: APP_UPDATE_GITHUB_RELEASES_URL,
    publishedAt: null,
    assets: [],
    preferredAsset: null,
    autoInstall: APP_UPDATE_AUTO_INSTALL,
    checkedAt: extra.checkedAt ?? Date.now(),
    ...extra,
  }
}

/**
 * The Updates tab is for font updates. `otherUpdateCount` is the retail collection, where newer
 * bytes are still on the server and no local file has changed yet. An application release is not
 * a font update and does not belong on this tab.
 */
export function shouldShowUpdatesTab(fontUpdateCount: number, otherUpdateCount = 0): boolean {
  return fontUpdateCount > 0 || otherUpdateCount > 0
}

/** Resolve `work` or reject after `timeoutMs`. A hung fetch must not block boot. */
export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('GitHub Releases timed out')), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Automatic install stays off. A click on the Settings Update badge is the
 * only download. See docs/releases.md.
 */
export function startParkedAutoInstall(): never {
  throw new Error(PARKED_AUTO_INSTALL_MESSAGE)
}
