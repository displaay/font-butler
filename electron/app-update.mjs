const OWNER = 'displaay'
export const APP_UPDATE_GITHUB_OWNER = OWNER
export const APP_UPDATE_GITHUB_REPO = 'font-butler'
export const APP_UPDATE_GITHUB_REPO_PATH = `/${OWNER}/${APP_UPDATE_GITHUB_REPO}`
export const APP_UPDATE_GITHUB_RELEASES_URL = `https://github.com/${OWNER}/${APP_UPDATE_GITHUB_REPO}/releases`

/**
 * Single config constant for the static app-update manifest.
 * Defaults to the static asset published alongside each GitHub Release so no
 * separate server is required, and can be pointed at another HTTPS host
 * (such as displaay.net) by changing this one URL. A custom feed URL must be
 * HTTPS on port 443, which the code enforces.
 */
export const APP_UPDATE_FEED_FILE = 'latest-mac.json'
export const APP_UPDATE_FEED_URL = `https://github.com/${OWNER}/${APP_UPDATE_GITHUB_REPO}/releases/latest/download/${APP_UPDATE_FEED_FILE}`

/** Pinned Displaay EULA page opened from the retail sync consent dialog. Keep in sync with `RETAIL_EULA_URL`. */
export const RETAIL_EULA_EXTERNAL_URL = 'https://displaay.net/help/licenses#read-full-terms'

const MAX_SEMVER_LENGTH = 64
const SEMVER_PATTERN =
  /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
const NUMERIC_PRERELEASE_PATTERN = /^(0|[1-9]\d{0,8})$/

export function normalizeVersion(raw) {
  return String(raw ?? '').trim().replace(/^v/i, '')
}

export function parseSemver(raw) {
  if (typeof raw !== 'string') return null
  const normalized = normalizeVersion(raw)
  if (!normalized || normalized.length > MAX_SEMVER_LENGTH) return null
  const match = SEMVER_PATTERN.exec(normalized)
  if (!match) return null
  const major = Number.parseInt(match[1], 10)
  const minor = Number.parseInt(match[2], 10)
  const patch = Number.parseInt(match[3], 10)
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null
  }
  const preRaw = match[4] ?? ''
  const prerelease = []
  if (preRaw) {
    for (const part of preRaw.split('.')) {
      if (!part) return null
      if (/^\d+$/.test(part)) {
        if (!NUMERIC_PRERELEASE_PATTERN.test(part)) return null
        const value = Number.parseInt(part, 10)
        if (!Number.isSafeInteger(value)) return null
        prerelease.push({ numeric: true, value })
      } else {
        prerelease.push({ numeric: false, value: part })
      }
    }
  }
  return {
    normalized,
    major,
    minor,
    patch,
    core: [major, minor, patch],
    prerelease,
    isPrerelease: prerelease.length > 0,
  }
}

function compareParsedSemver(left, right) {
  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] < right.core[i]) return -1
    if (left.core[i] > right.core[i]) return 1
  }
  if (!left.isPrerelease && !right.isPrerelease) return 0
  if (!left.isPrerelease) return 1
  if (!right.isPrerelease) return -1
  const len = Math.min(left.prerelease.length, right.prerelease.length)
  for (let i = 0; i < len; i += 1) {
    const a = left.prerelease[i]
    const b = right.prerelease[i]
    if (a.numeric && b.numeric) {
      if (a.value < b.value) return -1
      if (a.value > b.value) return 1
      continue
    }
    if (a.numeric !== b.numeric) return a.numeric ? -1 : 1
    if (a.value < b.value) return -1
    if (a.value > b.value) return 1
  }
  if (left.prerelease.length < right.prerelease.length) return -1
  if (left.prerelease.length > right.prerelease.length) return 1
  return 0
}

/** Strict semver comparison. Returns -1 if a < b, 0 if equal (or invalid), 1 if a > b. Never NaN. */
export function compareVersions(a, b) {
  const left = parseSemver(typeof a === 'string' ? a : String(a ?? ''))
  const right = parseSemver(typeof b === 'string' ? b : String(b ?? ''))
  if (!left || !right) return 0
  return compareParsedSemver(left, right)
}

/** True only when both versions are valid semver, `latest` > `current`, and stable users do not receive prereleases. */
export function isNewerVersion(latest, current) {
  const left = parseSemver(typeof latest === 'string' ? latest : String(latest ?? ''))
  const right = parseSemver(typeof current === 'string' ? current : String(current ?? ''))
  if (!left || !right) return false
  if (left.isPrerelease && !right.isPrerelease) return false
  return compareParsedSemver(left, right) > 0
}

export function configuredFeedBaseUrl(feedUrl = APP_UPDATE_FEED_URL) {
  let parsed
  try {
    parsed = new URL(String(feedUrl ?? '').trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.username || parsed.password) {
    return null
  }
  if (parsed.hostname === 'github.com') return null
  return new URL('./', parsed).href
}

export function configuredFeedOrigin(feedUrl = APP_UPDATE_FEED_URL) {
  const base = configuredFeedBaseUrl(feedUrl)
  return base ? new URL(base).origin : null
}

export function isAllowedAppUpdateUrl(url, feedUrl = APP_UPDATE_FEED_URL) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '' || parsed.username || parsed.password) {
    return false
  }
  if (url === RETAIL_EULA_EXTERNAL_URL) return true
  const customFeedBase = configuredFeedBaseUrl(feedUrl)
  if (customFeedBase) {
    const normalized = parsed.href
    if (normalized === feedUrl || normalized.startsWith(customFeedBase)) return true
  }
  if (parsed.hostname !== 'github.com') return false
  return (
    parsed.pathname === APP_UPDATE_GITHUB_REPO_PATH ||
    parsed.pathname.startsWith(`${APP_UPDATE_GITHUB_REPO_PATH}/`)
  )
}

const FIREWALL_CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ECONNABORTED',
  'EPIPE',
  'ERR_NETWORK',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
])

const DNS_CONNECTION_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN'])

const FS_ERROR_MESSAGES = {
  ENOSPC: 'There is not enough free disk space to install the update.',
  EACCES: 'Cuttler does not have permission to write the update files.',
  EPERM: 'Cuttler does not have permission to write the update files.',
  EROFS: 'The destination folder is read-only and cannot be updated in place.',
  ENOENT: 'A required update file could not be found on disk.',
  EEXIST: 'An existing temporary update file conflicted with the update.',
  EBUSY: 'An update file is currently in use by another process.',
  ETXTBSY: 'An update file is currently in use by another process.',
  EMFILE: 'Too many files are open to finish writing the update.',
  ENFILE: 'Too many files are open to finish writing the update.',
  ENOTDIR: 'The update destination path is not in the expected format.',
  EISDIR: 'The update destination path is not in the expected format.',
  EIO: 'A disk read or write error occurred while preparing the update.',
}

export function urlHostname(url) {
  try {
    return new URL(String(url ?? '').trim()).hostname || null
  } catch {
    return null
  }
}

export function errorCodeOf(error) {
  if (!error || typeof error !== 'object') return null
  const direct = typeof error.code === 'string' && error.code ? error.code : null
  if (direct) return direct
  const cause = error.cause && typeof error.cause === 'object' ? error.cause : null
  return cause && typeof cause.code === 'string' && cause.code ? cause.code : null
}

export function errorErrnoOf(error) {
  if (!error || typeof error !== 'object') return null
  if (typeof error.errno === 'number' || typeof error.errno === 'string') return error.errno
  const cause = error.cause && typeof error.cause === 'object' ? error.cause : null
  if (cause && (typeof cause.errno === 'number' || typeof cause.errno === 'string')) return cause.errno
  return null
}

export function classifyAppUpdateConnectionError(error, fallbackUrl) {
  const code = errorCodeOf(error)
  const message = error instanceof Error ? error.message : String(error ?? '')
  const host =
    (error && typeof error === 'object' && typeof error.updateHost === 'string' && error.updateHost) ||
    urlHostname(error && typeof error === 'object' ? error.updateUrl : null) ||
    urlHostname(fallbackUrl)
  if (!host) return null

  const isTimeout =
    code === 'ETIMEDOUT' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) ||
    /timed out/i.test(message)
  const isBlockedConnection =
    isTimeout ||
    (code ? FIREWALL_CONNECTION_CODES.has(code) : false) ||
    /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNABORTED|EPIPE)\b|socket hang up|connection reset|connection refused|network.*unreachable|host.*unreachable/i.test(
      message,
    )

  if (isBlockedConnection) {
    const reason = code || (isTimeout ? 'timed out' : 'connection failed')
    return `Could not reach the update server (${host}), possibly blocked by a firewall (${reason}).`
  }
  if (code && DNS_CONNECTION_CODES.has(code)) {
    return `Could not resolve the update server (${host}), possibly blocked by DNS or a firewall (${code}).`
  }
  return null
}

export function classifyAppUpdateFsError(error) {
  const code = errorCodeOf(error)
  if (code && Object.prototype.hasOwnProperty.call(FS_ERROR_MESSAGES, code)) {
    return FS_ERROR_MESSAGES[code]
  }
  if (
    error &&
    typeof error === 'object' &&
    (typeof error.syscall === 'string' || typeof error.path === 'string')
  ) {
    return 'A file system error occurred while preparing the update.'
  }
  return null
}

export function formatAppUpdateErrorMessage(error, { fallbackUrl } = {}) {
  const classified = classifyAppUpdateConnectionError(error, fallbackUrl)
  if (classified) return classified
  const fsMessage = classifyAppUpdateFsError(error)
  if (fsMessage) return fsMessage
  if (error instanceof Error && error.message.trim()) return error.message.trim()
  return 'The update could not be checked.'
}

export function formatAppUpdateLogEntry({ step, error, url, filePath } = {}) {
  const code = errorCodeOf(error)
  const errno = errorErrnoOf(error)
  const effectiveUrl = (error && typeof error === 'object' && error.updateUrl) || url || null
  const host =
    (error && typeof error === 'object' && typeof error.updateHost === 'string' && error.updateHost) ||
    urlHostname(effectiveUrl)
  const targetPath =
    (error && typeof error === 'object' && typeof error.path === 'string' && error.path) || filePath || null
  const parts = []
  if (step) parts.push(`step=${step}`)
  if (code) parts.push(`code=${code}`)
  if (errno !== null && errno !== undefined && errno !== code) parts.push(`errno=${errno}`)
  if (host) parts.push(`host=${host}`)
  if (effectiveUrl) parts.push(`url=${effectiveUrl}`)
  if (targetPath) parts.push(`path=${targetPath}`)
  const message = error instanceof Error ? error.message : String(error ?? 'Unknown error')
  return parts.length > 0 ? `[${parts.join(' ')}] ${message}` : message
}

export function appUpdateRowLabel(status) {
  if (!status?.updateAvailable || !status.latestVersion) return ''
  return `Cuttler ${status.latestVersion}`
}

export function trayTooltip({ hasUnread = false, hasUpdates = false, hasAppUpdate = false, fontUpdateCount = 0 } = {}) {
  if (hasUnread) {
    if (hasUpdates && hasAppUpdate) return 'Cuttler — unread activity, font updates, and an app update'
    if (hasUpdates) return 'Cuttler — unread activity and updates'
    if (hasAppUpdate) return 'Cuttler — unread activity and an app update'
    return 'Cuttler — unread activity'
  }
  if (hasUpdates && hasAppUpdate) {
    return `Cuttler — ${fontUpdateCount} font ${fontUpdateCount === 1 ? 'update' : 'updates'} and an app update`
  }
  if (hasAppUpdate) return 'Cuttler — app update available'
  if (hasUpdates) return `Cuttler — ${fontUpdateCount} updates`
  return 'Cuttler'
}
