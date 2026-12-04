export const APP_UPDATE_FEED_ENV: 'FONT_BUTLER_UPDATE_FEED_URL'
export const APP_UPDATE_FEED_FILE: 'latest-mac.json'
export const APP_UPDATE_FEED_URL: string
export const APP_UPDATE_AUTO_INSTALL: 'parked'
export const APP_UPDATE_CACHE_MS: number
export const APP_UPDATE_FETCH_TIMEOUT_MS: number
export const APP_UPDATE_DOWNLOAD_RESPONSE_TIMEOUT_MS: number
export const APP_UPDATE_DOWNLOAD_IDLE_TIMEOUT_MS: number
export const APP_UPDATE_DOWNLOAD_TIMEOUT_MS: number
export const APP_UPDATE_NOTES_LIMIT: number
export const MAX_FEED_BYTES: number

export { compareVersions, isNewerVersion, parseSemver } from './app-update.mjs'
export function safeManifestAssetName(value: unknown): string | null
export function normalizeSha512Base64(raw: unknown): string | null

export type AppUpdateRuntimeFacts = {
  packaged?: boolean
  developerId?: boolean
  teamId?: string | null
  signatureUnreadable?: boolean
  adhoc?: boolean
  translocated?: boolean
  readOnly?: boolean
  bundleWritable?: boolean
  appPath?: string | null
  testFeedBuild?: boolean
}

export type AppUpdateFeedAssetEntry = {
  arch: string
  kind: 'zip' | 'dmg'
  name: string
  url: string
  sha512: string
  size: number
}

export type ParsedAppUpdateFeedJson = {
  version: string
  releaseName: string
  releaseNotes: string | null
  htmlUrl: string
  publishedAt: string | null
  byArch: Record<string, { zip?: AppUpdateFeedAssetEntry; dmg?: AppUpdateFeedAssetEntry }>
  assets: { name: string; url: string; size?: number }[]
  preferredAsset: { name: string; url: string; size?: number } | null
}

export function resolveUpdateFeedUrl(
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
  runtime: AppUpdateRuntimeFacts,
): string | null

export function detectAppUpdateRuntime(execPath?: string): AppUpdateRuntimeFacts

export const APP_PRODUCT_BUNDLE: 'Cuttler.app'
export const LEGACY_APP_PRODUCT_BUNDLE: 'Font Buttler.app'
export const TEST_FEED_APP_BUNDLE: 'Font Buttler Test.app'
export const LEGACY_MAC_ARCHIVE_STEM: 'Font-Buttler'
export const MAC_ARCHIVE_STEM: 'Cuttler'

export function isFontButlerAppBundle(appPath: string | null | undefined): boolean
export function macArm64ArchiveName(version: string, ext: string): string
export function macArm64ArchiveNames(version: string, ext: string): string[]
export function resolveUpdateInstallAppPath(
  currentApp: string | null | undefined,
  options?: { testFeedBuild?: boolean },
): string | null
export function findUpdateAppBundle(root: string): string | null
export function buildMacSwapScript(input: {
  pid: number
  currentApp: string
  nextApp: string
  installApp?: string
  tempDir: string
  scriptPath: string
  testFeedBuild?: boolean
}): string

export type UpdateCheckFetch = (
  url: string,
  init?: {
    headers?: Record<string, string>
    redirect?: string
    signal?: AbortSignal
    timeoutMs?: number
    responseTimeoutMs?: number
  },
) => Promise<{
  ok: boolean
  status: number
  statusText?: string
  headers?: { get?: (name: string) => string | null }
  text?: () => Promise<string>
  json?: () => Promise<unknown>
  stream?: AsyncIterable<Uint8Array> | null
}>

export function nodeManualFetch(
  url: string,
  init?: {
    headers?: Record<string, string>
    redirect?: string
    signal?: AbortSignal
    timeoutMs?: number
    responseTimeoutMs?: number
  },
): Promise<{
  ok: boolean
  status: number
  headers: { get: (name: string) => string | null }
  stream: AsyncIterable<Uint8Array> | null
}>

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, timeoutUrl?: string): Promise<T>

export function parseAppUpdateFeedJson(
  text: string,
  options?: {
    feedUrl?: string
    feedOrigin?: string | null
    allowedFeedOrigin?: string | null
    arch?: string
  },
): ParsedAppUpdateFeedJson

export function selectInstallEntryFromFeed(
  parsedFeed: ParsedAppUpdateFeedJson,
  options?: { mode?: 'inplace' | 'dmg'; arch?: string },
): { mode: 'inplace' | 'dmg'; entry: AppUpdateFeedAssetEntry }

export function loadUpdateFeed(
  feedUrl: string,
  fetchImpl: UpdateCheckFetch,
): Promise<{ version: string; assets: { name: string; url: string; size?: number }[] }>

export function createMainAppUpdateChecker<TStatus = unknown>(options?: {
  cacheMs?: number
  timeoutMs?: number
  currentVersion?: string | (() => string)
  feedUrl?: string
  arch?: string
  env?: NodeJS.ProcessEnv
  runtime?: AppUpdateRuntimeFacts
  probeRuntime?: () => AppUpdateRuntimeFacts
  fetch?: UpdateCheckFetch
  onEvent?: (status: TStatus) => void
  onLog?: (level: 'warn' | 'error', message: string) => void
}): {
  check: (input?: {
    currentVersion?: string
    fetch?: UpdateCheckFetch
    now?: number
    refresh?: boolean
    skipNetworkInTest?: boolean
    timeoutMs?: number
    feedUrl?: string
    arch?: string
    env?: NodeJS.ProcessEnv
    runtime?: AppUpdateRuntimeFacts
    onLog?: (level: 'warn' | 'error', message: string) => void
  }) => Promise<TStatus>
  reset: () => void
  snapshot: () => TStatus | null
}
