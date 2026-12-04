export const APP_UPDATE_GITHUB_OWNER: 'displaay'
export const APP_UPDATE_GITHUB_REPO: 'font-butler'
export const APP_UPDATE_GITHUB_REPO_PATH: string
export const APP_UPDATE_GITHUB_RELEASES_URL: string
export const APP_UPDATE_FEED_FILE: 'latest-mac.json'
export const APP_UPDATE_FEED_URL: string
export const RETAIL_EULA_EXTERNAL_URL: string

export type ParsedSemver = {
  normalized: string
  major: number
  minor: number
  patch: number
  core: [number, number, number]
  prerelease: { numeric: boolean; value: number | string }[]
  isPrerelease: boolean
}

export function normalizeVersion(raw: string | null | undefined): string
export function parseSemver(raw: string | null | undefined): ParsedSemver | null
export function compareVersions(a: string, b: string): number
export function isNewerVersion(latest: string, current: string): boolean
export function configuredFeedBaseUrl(feedUrl?: string): string | null
export function configuredFeedOrigin(feedUrl?: string): string | null
export function isAllowedAppUpdateUrl(url: string, feedUrl?: string): boolean
export function urlHostname(url: unknown): string | null
export function errorCodeOf(error: unknown): string | null
export function errorErrnoOf(error: unknown): string | number | null
export function classifyAppUpdateConnectionError(error: unknown, fallbackUrl?: string): string | null
export function classifyAppUpdateFsError(error: unknown): string | null
export function formatAppUpdateErrorMessage(error: unknown, options?: { fallbackUrl?: string }): string
export function formatAppUpdateLogEntry(options?: {
  step?: string
  error?: unknown
  url?: string | null
  filePath?: string | null
}): string
export function appUpdateRowLabel(status: {
  updateAvailable?: boolean
  latestVersion?: string | null
}): string
export function trayTooltip(options?: {
  hasUnread?: boolean
  hasUpdates?: boolean
  hasAppUpdate?: boolean
  fontUpdateCount?: number
}): string
