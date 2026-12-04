const OWNER = 'displaay'
export const APP_UPDATE_GITHUB_OWNER = OWNER
export const APP_UPDATE_GITHUB_REPO = 'font-butler'
export const APP_UPDATE_GITHUB_REPO_PATH = `/${OWNER}/${APP_UPDATE_GITHUB_REPO}`
export const APP_UPDATE_GITHUB_RELEASES_URL = `https://github.com/${OWNER}/${APP_UPDATE_GITHUB_REPO}/releases`

/**
 * Single config constant for the static app-update manifest.
 * Defaults to the static asset published alongside each GitHub Release so no
 * separate server is required, and can be pointed at another HTTPS host
 * (such as displaay.net) by changing this one URL.
 */
export const APP_UPDATE_FEED_FILE = 'latest-mac.json'
export const APP_UPDATE_FEED_URL = `https://github.com/${OWNER}/${APP_UPDATE_GITHUB_REPO}/releases/latest/download/${APP_UPDATE_FEED_FILE}`

/** Pinned Displaay EULA page opened from the retail sync consent dialog. Keep in sync with `RETAIL_EULA_URL`. */
export const RETAIL_EULA_EXTERNAL_URL = 'https://displaay.net/help/licenses#read-full-terms'

export function configuredFeedBaseUrl(feedUrl = APP_UPDATE_FEED_URL) {
  let parsed
  try {
    parsed = new URL(String(feedUrl ?? '').trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null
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
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false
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

export function formatAppUpdateErrorMessage(error, { fallbackUrl } = {}) {
  const classified = classifyAppUpdateConnectionError(error, fallbackUrl)
  if (classified) return classified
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
