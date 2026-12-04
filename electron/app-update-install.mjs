/**
 * Click-to-install for Font Buttler macOS updates.
 *
 * Nothing here runs until `start()` — there is no autoDownload and no
 * autoInstallOnAppQuit. The running app's signature chooses the path:
 * in-place only for a packaged Developer ID build on team A7WWML89LQ whose
 * bundle is writable and not translocated or read-only. Every other case
 * downloads the DMG, checks it, and opens it. The downloaded app is swapped
 * only after sha512, size, Developer ID team, a notarization staple, and
 * CFBundleShortVersionString equal to the feed version all match.
 *
 * Redirects: GitHub release assets answer 302. A public asset URL
 * (`https://github.com/<owner>/<repo>/releases/download/<tag>/<file>`)
 * redirects to `https://release-assets.githubusercontent.com/github-production-release-asset/...`.
 * Older assets used `https://objects.githubusercontent.com/...`.
 * We allowlist those hosts and check every hop, then still require the
 * sha512 and size from `latest-mac.yml`. The first URL must be this repo on
 * github.com (or the local feed origin). A CDN host is never a valid start.
 * Downloads are unauthenticated: no GitHub token is read or sent.
 *
 * `FONT_BUTLER_UPDATE_FEED_URL` points a non-release run at a local feed
 * (`http://127.0.0.1`, `http://localhost`, or `file://`) so a newer build can
 * be tried without publishing. A packaged Developer ID build ignores it
 * unless its package.json was stamped `fontButlerTestFeed: true` at pack
 * time. That marked build may use `http://127.0.0.1`, `http://localhost`, or
 * `https` only. The asset name, sha512, size, team, signature, staple, and
 * bundle-version checks still apply.
 */

import { spawn, spawnSync } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { finished } from 'node:stream/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { rawFs } from './raw-fs.mjs'
import {
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  APP_UPDATE_GITHUB_OWNER,
  APP_UPDATE_GITHUB_REPO,
  APP_UPDATE_GITHUB_RELEASES_URL,
  compareVersions,
  configuredFeedOrigin,
  formatAppUpdateErrorMessage,
  formatAppUpdateLogEntry,
  isAllowedAppUpdateUrl,
  isNewerVersion,
  normalizeVersion,
  parseSemver,
  urlHostname,
} from './app-update.mjs'

export {
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  compareVersions,
  isNewerVersion,
  parseSemver,
}
export const APP_UPDATE_AUTO_INSTALL = 'parked'
export const APP_UPDATE_CACHE_MS = 60 * 60 * 1000
export const APP_UPDATE_FETCH_TIMEOUT_MS = 4000
export const APP_UPDATE_DOWNLOAD_RESPONSE_TIMEOUT_MS = 30_000
export const APP_UPDATE_DOWNLOAD_IDLE_TIMEOUT_MS = 30_000
export const APP_UPDATE_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000
export const APP_UPDATE_NOTES_LIMIT = 32 * 1024
export const MAX_FEED_BYTES = 512 * 1024

export const DEVELOPER_ID_TEAM = 'A7WWML89LQ'
export const APP_UPDATE_FEED_ENV = 'FONT_BUTLER_UPDATE_FEED_URL'
/** Current product bundle. New installs and named-destination swaps land here. */
export const APP_PRODUCT_BUNDLE = 'Cuttler.app'
/**
 * Pre-rename bundle. 0.3.x clients only accept this name inside the update zip,
 * and running upgrades may still be this folder until the next in-place swap.
 */
export const LEGACY_APP_PRODUCT_BUNDLE = 'Font Buttler.app'
/** Test-feed builds rename the product so TCC stays off the real app. */
export const TEST_FEED_APP_BUNDLE = 'Font Buttler Test.app'

export function isFontButlerAppBundle(appPath) {
  if (!appPath) return false
  const name = path.basename(appPath)
  return (
    name === APP_PRODUCT_BUNDLE ||
    name === LEGACY_APP_PRODUCT_BUNDLE ||
    name === TEST_FEED_APP_BUNDLE
  )
}
export const GITHUB_OWNER = APP_UPDATE_GITHUB_OWNER
export const GITHUB_REPO = APP_UPDATE_GITHUB_REPO
export const MAX_UPDATE_BYTES = 1024 * 1024 * 1024
export const MAX_REDIRECTS = 5

/** Hosts a GitHub release-asset redirect may land on. Not valid as the first URL. */
export const GITHUB_RELEASE_ASSET_HOSTS = new Set([
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
])

const GITHUB_REPO_PREFIX = `/${GITHUB_OWNER}/${GITHUB_REPO}`

/** Primary archive stem. 0.3.x clients match this exact zip/dmg name. */
export const LEGACY_MAC_ARCHIVE_STEM = 'Font-Buttler'
/** Optional newer stem published alongside the legacy name. */
export const MAC_ARCHIVE_STEM = 'Cuttler'

export function macArm64ArchiveName(version, ext) {
  return `${LEGACY_MAC_ARCHIVE_STEM}-${version}-arm64.${ext}`
}

/** Legacy name first (required for 0.3.x), then the Cuttler alias when present in the feed. */
export function macArm64ArchiveNames(version, ext) {
  return [
    `${LEGACY_MAC_ARCHIVE_STEM}-${version}-arm64.${ext}`,
    `${MAC_ARCHIVE_STEM}-${version}-arm64.${ext}`,
  ]
}

/**
 * In-place updates always install into the product bundle name in the same
 * parent folder as the running app — not into whatever `current` is named.
 * Test-feed builds keep their isolated bundle name.
 */
export function resolveUpdateInstallAppPath(currentApp, { testFeedBuild = false } = {}) {
  if (!currentApp) return null
  const parent = path.dirname(currentApp)
  return path.join(parent, testFeedBuild === true ? TEST_FEED_APP_BUNDLE : APP_PRODUCT_BUNDLE)
}

export function normalizeReleaseVersion(raw) {
  return normalizeVersion(raw)
}

export function parseCodesignDisplay(output) {
  const text = String(output ?? '')
  const adhoc = /Signature=adhoc/i.test(text)
  const teamMatch = text.match(/^TeamIdentifier=(.*)$/m)
  const teamRaw = teamMatch ? teamMatch[1].trim() : ''
  const teamId = teamRaw && teamRaw.toLowerCase() !== 'not set' ? teamRaw : null
  const developerId = !adhoc && /Authority=Developer ID Application:/i.test(text)
  return { adhoc, developerId, teamId }
}

export function isTranslocatedAppPath(appPath) {
  return String(appPath ?? '').split(path.sep).includes('AppTranslocation')
}

export function canWriteBundle(appPath) {
  if (!appPath) return false
  try {
    fs.accessSync(appPath, fs.constants.W_OK)
    fs.accessSync(path.dirname(appPath), fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

export function outermostAppBundle(execPath) {
  let dir = path.dirname(path.resolve(execPath))
  let found = null
  while (dir !== path.dirname(dir)) {
    if (dir.endsWith('.app')) found = dir
    dir = path.dirname(dir)
  }
  return found
}

/**
 * In-place only when the running app is a packaged Developer ID build for
 * this team, and the bundle can actually be replaced. Version is not an input.
 */
export function selectInstallMode(facts) {
  if (!facts || facts.packaged !== true) return 'dmg'
  if (facts.translocated === true) return 'dmg'
  if (facts.readOnly === true) return 'dmg'
  if (facts.bundleWritable !== true) return 'dmg'
  if (facts.developerId !== true) return 'dmg'
  if (facts.teamId !== DEVELOPER_ID_TEAM) return 'dmg'
  return 'inplace'
}

export function isReleaseBuildRuntime(runtime) {
  if (runtime?.packaged === true && runtime?.signatureUnreadable === true) return true
  return Boolean(
    runtime?.packaged === true &&
      runtime?.developerId === true &&
      runtime?.teamId === DEVELOPER_ID_TEAM,
  )
}

export function normalizeLocalFeedUrl(raw) {
  let parsed
  try {
    parsed = new URL(String(raw ?? '').trim())
  } catch {
    return null
  }
  if (parsed.username || parsed.password) return null
  if (parsed.protocol === 'file:') {
    if (!parsed.pathname || parsed.pathname === '/') return null
    return parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  const host = parsed.hostname.replace(/^\[|\]$/g, '')
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') return null
  if (!parsed.pathname.endsWith('/')) parsed.pathname = `${parsed.pathname}/`
  parsed.search = ''
  parsed.hash = ''
  return parsed.href
}

function directoryFeedUrl(parsed) {
  if (parsed.username || parsed.password) return null
  if (!parsed.pathname.endsWith('/')) parsed.pathname = `${parsed.pathname}/`
  parsed.search = ''
  parsed.hash = ''
  return parsed.href
}

/**
 * Feed URL allowed on a Developer ID build stamped `fontButlerTestFeed`.
 * `http` is only 127.0.0.1 or localhost, any port. `https` is any host.
 * `file:` is not a test feed.
 */
export function normalizeTestFeedUrl(raw) {
  let parsed
  try {
    parsed = new URL(String(raw ?? '').trim())
  } catch {
    return null
  }
  if (parsed.username || parsed.password) return null
  if (parsed.protocol === 'https:') return directoryFeedUrl(parsed)
  if (parsed.protocol !== 'http:') return null
  if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return null
  return directoryFeedUrl(parsed)
}

/** Null when the env var is unset, not an allowed feed, or this is an unmarked release build. */
export function resolveUpdateFeedUrl(env, runtime) {
  const raw = String(env?.[APP_UPDATE_FEED_ENV] ?? '').trim()
  if (!raw) return null
  if (isReleaseBuildRuntime(runtime)) {
    if (runtime?.testFeedBuild !== true) return null
    return normalizeTestFeedUrl(raw)
  }
  return normalizeLocalFeedUrl(raw)
}

export function feedEntryName(url) {
  const trimmed = String(url ?? '').trim()
  if (!trimmed || trimmed.includes('\\') || trimmed.includes('\0')) return null
  const parts = trimmed.split('/')
  if (parts.includes('..')) return null
  const name = parts.at(-1) ?? ''
  if (!name || name === '.' || name !== path.posix.basename(name)) return null
  return name
}

export function safeManifestAssetName(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return null
  }
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('..')) return null
  return feedEntryName(trimmed) === trimmed ? trimmed : null
}

function assertDirectChildPath(parentDir, targetPath) {
  if (!parentDir || !targetPath) {
    throw new Error('Update file path escaped the download directory.')
  }
  const resolvedParent = path.resolve(parentDir)
  const resolvedTarget = path.resolve(targetPath)
  const base = path.basename(resolvedTarget)
  if (
    path.dirname(resolvedTarget) !== resolvedParent ||
    resolvedTarget === resolvedParent ||
    !safeManifestAssetName(base)
  ) {
    throw new Error('Update file path escaped the download directory.')
  }
}

export function feedAssetUrl(feedUrl, fileName) {
  const name = feedEntryName(fileName)
  if (!feedUrl || !name) return null
  if (feedUrl.startsWith('file:')) {
    const root = path.resolve(fileURLToPath(feedUrl))
    const file = path.resolve(root, name)
    const relative = path.relative(root, file)
    if (relative.startsWith('..') || path.isAbsolute(relative)) return null
    return pathToFileURL(file).href
  }
  const base = feedUrl.endsWith('/') ? feedUrl : `${feedUrl}/`
  return new URL(name, base).href
}

function unquoteYaml(value) {
  const trimmed = String(value ?? '').trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/** Subset of electron-builder's `latest-mac.yml` (one-line sha512 and size). */
export function parseLatestMacYml(text) {
  const files = []
  let version = ''
  let current = null
  let inFiles = false
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!inFiles) {
      const versionLine = line.match(/^version:\s*(.*)$/)
      if (versionLine) version = unquoteYaml(versionLine[1])
    }
    if (/^files:\s*$/.test(line)) {
      inFiles = true
      current = null
      continue
    }
    if (inFiles && /^[A-Za-z]/.test(line)) {
      inFiles = false
      current = null
    }
    if (!inFiles) continue
    const item = line.match(/^\s+-\s+url:\s*(.*)$/)
    if (item) {
      current = { url: unquoteYaml(item[1]), sha512: '', size: undefined }
      files.push(current)
      continue
    }
    const sha = line.match(/^\s+sha512:\s*(.*)$/)
    if (sha && current) {
      current.sha512 = unquoteYaml(sha[1])
      continue
    }
    const size = line.match(/^\s+size:\s*(\d+)\s*$/)
    if (size && current) current.size = Number(size[1])
  }
  const parsedVersion = parseSemver(version)
  return { version: parsedVersion ? parsedVersion.normalized : '', files }
}

export function ymlFileEntry(doc, fileName) {
  return (
    doc?.files?.find((entry) => feedEntryName(entry?.url) === fileName && entry.sha512 && typeof entry.size === 'number') ??
    null
  )
}

function githubRepoUrl(parsed) {
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' || parsed.port !== '') return false
  if (parsed.username || parsed.password) return false
  return parsed.pathname === GITHUB_REPO_PREFIX || parsed.pathname.startsWith(`${GITHUB_REPO_PREFIX}/`)
}

/**
 * Hop 0 is the URL we chose (this repo, the configured feed origin, or the local feed origin).
 * Later hops may be that same place or a GitHub release-asset host.
 */
export function isAllowedUpdateRequest(
  url,
  { hop = 0, feedOrigin = null, allowedFeedOrigin = configuredFeedOrigin() } = {},
) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.username || parsed.password) return false
  if (feedOrigin) {
    return parsed.origin === feedOrigin && (parsed.protocol === 'http:' || parsed.protocol === 'https:')
  }
  if (parsed.protocol !== 'https:' || parsed.port !== '') return false
  const matchesConfiguredOrigin = Boolean(allowedFeedOrigin && parsed.origin === allowedFeedOrigin)
  if (hop === 0) return githubRepoUrl(parsed) || matchesConfiguredOrigin
  if (GITHUB_RELEASE_ASSET_HOSTS.has(parsed.hostname)) return true
  if (parsed.hostname === 'github.com') return githubRepoUrl(parsed)
  return matchesConfiguredOrigin
}

export function updateDownloadHeaders() {
  return {
    Accept: 'application/octet-stream',
    'User-Agent': 'Font-Butler',
  }
}

export function updateFeedHeaders(version = '') {
  return {
    Accept: 'application/json',
    'User-Agent': version ? `Cuttler/${version}` : 'Cuttler',
  }
}

export function sameSha512(actual, expected) {
  let left
  let right
  try {
    left = Buffer.from(String(actual ?? ''), 'base64')
    right = Buffer.from(String(expected ?? ''), 'base64')
  } catch {
    return false
  }
  if (left.length === 0 || left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function detectAppUpdateRuntime(execPath = process.execPath, spawnImpl = spawnSync) {
  const appPath = outermostAppBundle(execPath)
  const product = isFontButlerAppBundle(appPath)
  if (!product || !appPath) {
    return {
      packaged: false,
      developerId: false,
      teamId: null,
      adhoc: false,
      signatureUnreadable: false,
      appPath: null,
      translocated: false,
      readOnly: false,
      bundleWritable: false,
    }
  }
  let output = ''
  let status = 1
  try {
    const result = spawnImpl('codesign', ['-dv', '--verbose=4', appPath], { encoding: 'utf8' })
    status = result?.status ?? 1
    output = `${result?.stdout ?? ''}\n${result?.stderr ?? ''}`
  } catch {
    output = ''
    status = 1
  }
  const parsed = parseCodesignDisplay(output)
  const bundleWritable = canWriteBundle(appPath)
  const signatureUnreadable = status !== 0 && !parsed.adhoc && !parsed.developerId
  return {
    packaged: true,
    developerId: parsed.developerId,
    teamId: parsed.teamId,
    adhoc: parsed.adhoc,
    signatureUnreadable,
    appPath,
    translocated: isTranslocatedAppPath(appPath),
    readOnly: !bundleWritable,
    bundleWritable,
    // Only true is a marked build. null on the running app stays unmarked.
    testFeedBuild: readAppTestFeedMarker(appPath) === true,
  }
}

export function packageJsonIsTestFeedBuild(pkg) {
  return pkg?.fontButlerTestFeed === true
}

/** Read one file out of an asar archive buffer. Electron's pickle header, no asar package. */
export function readAsarFile(archiveBuffer, fileName) {
  if (!Buffer.isBuffer(archiveBuffer) || archiveBuffer.length < 16) return null
  if (archiveBuffer.readUInt32LE(0) !== 4) return null
  const headerSize = archiveBuffer.readUInt32LE(4)
  if (headerSize < 8 || 8 + headerSize > archiveBuffer.length) return null
  const headerBuf = archiveBuffer.subarray(8, 8 + headerSize)
  const stringLength = headerBuf.readInt32LE(4)
  if (stringLength < 2 || 8 + stringLength > headerBuf.length) return null
  let header
  try {
    header = JSON.parse(headerBuf.subarray(8, 8 + stringLength).toString('utf8'))
  } catch {
    return null
  }
  const entry = header?.files?.[fileName]
  if (!entry || entry.unpacked || entry.offset == null || entry.size == null) return null
  const offset = Number(entry.offset)
  const size = Number(entry.size)
  if (!Number.isInteger(size) || size < 0 || !Number.isFinite(offset) || offset < 0) return null
  const start = 8 + headerSize + offset
  if (start + size > archiveBuffer.length) return null
  return Buffer.from(archiveBuffer.subarray(start, start + size))
}

/**
 * `true` when package.json has `fontButlerTestFeed: true`.
 * `false` when package.json was read and parsed and is not a test build.
 * `null` when the asar or package.json could not be read or parsed.
 * A missing loose package.json is normal; the packaged file lives in app.asar.
 */
export function readAppTestFeedMarker(appPath) {
  if (!appPath) return null
  const loose = readPackageJsonFile(path.join(appPath, 'Contents', 'Resources', 'app', 'package.json'))
  if (loose !== undefined && loose !== null && packageJsonIsTestFeedBuild(loose)) return true
  const packed = readAsarPackageJson(appPath)
  if (packed !== undefined && packed !== null) return packageJsonIsTestFeedBuild(packed)
  if (loose !== undefined && loose !== null && packed === undefined) return false
  return null
}

/** Parsed JSON, `undefined` when the file is absent, `null` when it cannot be read or parsed. */
function readPackageJsonFile(filePath) {
  let text
  try {
    text = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    return null
  }
  try {
    const parsed = JSON.parse(text)
    return parsed == null ? null : parsed
  } catch {
    return null
  }
}

/** Parsed asar package.json, `undefined` when app.asar is absent, `null` when it cannot be read. */
function readAsarPackageJson(appPath) {
  const asarPath = path.join(appPath, 'Contents', 'Resources', 'app.asar')
  let archive
  try {
    archive = rawFs().readFileSync(asarPath)
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    return null
  }
  const bytes = readAsarFile(archive, 'package.json')
  if (!bytes) return null
  try {
    const parsed = JSON.parse(bytes.toString('utf8'))
    return parsed == null ? null : parsed
  } catch {
    return null
  }
}

function attachRequestContext(error, url) {
  const base = error instanceof Error ? error : new Error(String(error ?? 'Update request failed'))
  if (url && !base.updateUrl) base.updateUrl = url
  const host = urlHostname(url)
  if (host && !base.updateHost) base.updateHost = host
  return base
}

export function nodeManualFetch(url, init = {}) {
  return new Promise((resolve, reject) => {
    let parsed
    try {
      parsed = new URL(url)
    } catch (error) {
      reject(error)
      return
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      reject(new Error('Unsupported update URL'))
      return
    }
    if (init.signal?.aborted) {
      const aborted = attachRequestContext(new Error('Update request timed out.'), parsed.href)
      aborted.code = 'ETIMEDOUT'
      reject(aborted)
      return
    }
    const lib = parsed.protocol === 'http:' ? http : https
    const timeoutMs =
      typeof init.timeoutMs === 'number' && init.timeoutMs > 0 ? init.timeoutMs : 30_000
    const responseTimeoutMs =
      typeof init.responseTimeoutMs === 'number' && init.responseTimeoutMs > 0
        ? init.responseTimeoutMs
        : timeoutMs
    let req = null
    let activeRes = null
    let activeSocket = null
    let settled = false
    let responseTimer = null
    const clearResponseTimer = () => {
      if (responseTimer) {
        clearTimeout(responseTimer)
        responseTimer = null
      }
    }
    const destroyWithTimeout = (message) => {
      clearResponseTimer()
      const timedOut = attachRequestContext(new Error(message), parsed.href)
      timedOut.code = 'ETIMEDOUT'
      if (activeRes && !activeRes.destroyed) activeRes.destroy(timedOut)
      if (req && !req.destroyed) req.destroy(timedOut)
      if (!settled) {
        settled = true
        cleanup()
        reject(timedOut)
      }
    }
    const onAbort = () => destroyWithTimeout('Update request timed out.')
    const cleanup = () => {
      clearResponseTimer()
      init.signal?.removeEventListener?.('abort', onAbort)
      if (activeSocket && !activeSocket.destroyed) activeSocket.setTimeout(0)
    }
    init.signal?.addEventListener?.('abort', onAbort, { once: true })
    responseTimer = setTimeout(() => {
      destroyWithTimeout('Update server took too long to respond.')
    }, responseTimeoutMs)
    req = lib.request(
      parsed,
      { method: 'GET', headers: init.headers ?? updateDownloadHeaders() },
      (res) => {
        clearResponseTimer()
        activeRes = res
        const status = res.statusCode ?? 0
        const headers = {
          get(name) {
            const value = res.headers[String(name).toLowerCase()]
            if (Array.isArray(value)) return value[0] ?? null
            return value ?? null
          },
        }
        res.on('close', cleanup)
        res.on('error', cleanup)
        if (status >= 300 && status < 400) {
          res.resume()
          settled = true
          cleanup()
          resolve({ status, ok: false, headers, stream: null })
          return
        }
        settled = true
        resolve({ status, ok: status >= 200 && status < 300, headers, stream: res })
      },
    )
    req.on('error', (error) => {
      cleanup()
      if (settled) return
      settled = true
      reject(attachRequestContext(error, parsed.href))
    })
    req.on('socket', (socket) => {
      activeSocket = socket
      socket.setTimeout(timeoutMs)
      socket.on('timeout', () => {
        destroyWithTimeout('The update request timed out.')
      })
    })
    req.end()
  })
}

async function readResponseText(response, maxBytes = MAX_FEED_BYTES, url = '') {
  const rawLength = response.headers?.get?.('content-length')
  if (rawLength != null && rawLength !== '') {
    const declared = Number(rawLength)
    if (Number.isFinite(declared) && declared > maxBytes) {
      response.stream?.destroy?.()
      throw attachRequestContext(new Error('Update feed exceeded maximum size.'), url)
    }
  }
  if (typeof response.text === 'function' && !response.stream) {
    const text = await response.text()
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw attachRequestContext(new Error('Update feed exceeded maximum size.'), url)
    }
    return text
  }
  if (response.stream) {
    const chunks = []
    let received = 0
    for await (const chunk of response.stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      received += buf.length
      if (received > maxBytes) {
        response.stream.destroy?.()
        throw attachRequestContext(new Error('Update feed exceeded maximum size.'), url)
      }
      chunks.push(buf)
    }
    return Buffer.concat(chunks).toString('utf8')
  }
  if (typeof response.arrayBuffer === 'function') {
    const buf = Buffer.from(await response.arrayBuffer())
    if (buf.length > maxBytes) {
      throw attachRequestContext(new Error('Update feed exceeded maximum size.'), url)
    }
    return buf.toString('utf8')
  }
  if (typeof response.json === 'function') {
    const text = JSON.stringify(await response.json())
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw attachRequestContext(new Error('Update feed exceeded maximum size.'), url)
    }
    return text
  }
  throw new Error('Update response had no body')
}

export async function fetchChecked(
  url,
  {
    fetch: fetchImpl,
    feedOrigin = null,
    allowedFeedOrigin = configuredFeedOrigin(),
    headers,
    timeoutMs,
    responseTimeoutMs,
    signal,
  },
) {
  let current = url
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedUpdateRequest(current, { hop, feedOrigin, allowedFeedOrigin })) {
      throw new Error('Blocked update URL')
    }
    let response
    try {
      response = await fetchImpl(current, {
        redirect: 'manual',
        headers: headers ?? updateDownloadHeaders(),
        ...(typeof timeoutMs === 'number' ? { timeoutMs } : {}),
        ...(typeof responseTimeoutMs === 'number' ? { responseTimeoutMs } : {}),
        ...(signal ? { signal } : {}),
      })
    } catch (error) {
      throw attachRequestContext(error, current)
    }
    const locationHeader = response.headers?.get?.('location') ?? response.headers?.get?.('Location')
    if (response.status >= 300 && response.status < 400) {
      if (!locationHeader) throw new Error('Update redirect had no Location')
      if (hop === MAX_REDIRECTS) throw new Error('Too many update redirects')
      current = new URL(locationHeader, current).href
      response.stream?.resume?.()
      continue
    }
    return { response, url: current }
  }
  throw new Error('Too many update redirects')
}

function copyVerifiedFile(url, dest, expectedSha512, expectedSize, tempDir = path.dirname(dest)) {
  assertDirectChildPath(tempDir, dest)
  const file = fileURLToPath(url)
  const bytes = fs.readFileSync(file)
  if (bytes.length !== expectedSize || !sameSha512(createHash('sha512').update(bytes).digest('base64'), expectedSha512)) {
    throw new Error('The download did not match the published checksum.')
  }
  fs.writeFileSync(dest, bytes)
  return dest
}

async function writeVerifiedBody(response, dest, expectedSize, onProgress, { tempDir = path.dirname(dest), signal } = {}) {
  assertDirectChildPath(tempDir, dest)
  const hash = createHash('sha512')
  let received = 0
  const out = fs.createWriteStream(dest)
  // Open and write failures are async. Keep the first one. A listener has to
  // exist before the next await, or the error is unhandled and the process exits.
  let streamError = null
  out.on('error', (error) => {
    streamError ??= error
  })
  let source
  try {
    if (signal?.aborted) {
      const timedOut = new Error('The update download timed out.')
      timedOut.code = 'ETIMEDOUT'
      throw timedOut
    }
    if (response.stream) source = response.stream
    else if (response.bodyBuffer) source = [response.bodyBuffer]
    else if (typeof response.arrayBuffer === 'function') source = [Buffer.from(await response.arrayBuffer())]
    else throw new Error('Update download had no body')

    for await (const chunk of source) {
      if (signal?.aborted) {
        const timedOut = new Error('The update download timed out.')
        timedOut.code = 'ETIMEDOUT'
        throw timedOut
      }
      // A write to a destroyed stream reports ERR_STREAM_DESTROYED only through
      // its callback, which is lost when no callback is passed. Refuse first.
      if (streamError || out.destroyed || out.errored || out.writableEnded) {
        throw streamError ?? out.errored ?? new Error('The download write closed before it could drain.')
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      received += buf.length
      if (received > expectedSize) throw new Error('The download was larger than the published size.')
      hash.update(buf)
      if (!out.write(buf)) await waitForWriteDrain(out)
      if (streamError) throw streamError
      if (onProgress) onProgress(received)
    }
    if (streamError) throw streamError
    out.end()
    if (streamError) throw streamError
    await finished(out)
  } catch (error) {
    source?.destroy?.()
    try {
      const cancel = response.body?.cancel?.()
      if (cancel && typeof cancel.then === 'function') cancel.catch(() => {})
    } catch {
      // The body is already closed.
    }
    if (response.stream && response.stream !== source) response.stream.destroy?.()
    out.destroy()
    try {
      assertDirectChildPath(tempDir, dest)
      fs.rmSync(dest, { force: true })
    } catch {
      // downloadVerifiedFile removes a partial file as well.
    }
    throw streamError ?? error
  }

  function waitForWriteDrain(stream) {
    return new Promise((resolve, reject) => {
      const closedError = () => streamError ?? stream.errored ?? new Error('The download write closed before it could drain.')
      if (streamError || stream.destroyed || stream.closed || stream.errored) {
        reject(closedError())
        return
      }
      let settled = false
      const finish = (settle) => {
        if (settled) return
        settled = true
        stream.off('drain', onDrain)
        stream.off('error', onError)
        stream.off('close', onClose)
        settle()
      }
      const onDrain = () => finish(resolve)
      const onError = (error) => {
        streamError ??= error
        finish(() => reject(streamError))
      }
      const onClose = () => {
        finish(() => reject(closedError()))
      }
      stream.on('drain', onDrain)
      stream.on('error', onError)
      stream.on('close', onClose)
    })
  }
  return { received, sha512: hash.digest('base64') }
}

export async function downloadVerifiedFile({
  url,
  dest,
  tempDir = path.dirname(dest),
  expectedSha512,
  expectedSize,
  fetch: fetchImpl,
  feedOrigin = null,
  allowedFeedOrigin = configuredFeedOrigin(),
  timeoutMs = APP_UPDATE_DOWNLOAD_IDLE_TIMEOUT_MS,
  responseTimeoutMs = APP_UPDATE_DOWNLOAD_RESPONSE_TIMEOUT_MS,
  signal,
  onProgress,
}) {
  assertDirectChildPath(tempDir, dest)
  if (
    !expectedSha512 ||
    typeof expectedSize !== 'number' ||
    !Number.isSafeInteger(expectedSize) ||
    expectedSize <= 0 ||
    expectedSize > MAX_UPDATE_BYTES
  ) {
    throw new Error('Update feed is missing a usable sha512 or size.')
  }
  if (url.startsWith('file:')) {
    return copyVerifiedFile(url, dest, expectedSha512, expectedSize, tempDir)
  }
  let verified = false
  try {
    const { response } = await fetchChecked(url, {
      fetch: fetchImpl,
      feedOrigin,
      allowedFeedOrigin,
      timeoutMs,
      responseTimeoutMs,
      signal,
    })
    if (!response.ok) throw new Error(`Update download failed (HTTP ${response.status}).`)
    const rawLength = response.headers?.get?.('content-length')
    if (rawLength != null && rawLength !== '') {
      const declared = Number(rawLength)
      if (!Number.isFinite(declared) || declared !== expectedSize) {
        response.stream?.resume?.()
        throw new Error('Update download size does not match the update feed.')
      }
    }
    const written = await writeVerifiedBody(response, dest, expectedSize, onProgress, { tempDir, signal })
    if (written.received !== expectedSize || !sameSha512(written.sha512, expectedSha512)) {
      throw new Error('The download did not match the published checksum.')
    }
    verified = true
    return dest
  } finally {
    if (!verified) {
      try {
        assertDirectChildPath(tempDir, dest)
        fs.rmSync(dest, { force: true })
      } catch {
        // The partial file is already gone.
      }
    }
  }
}

function assertInside(parent, child) {
  const root = fs.realpathSync(parent)
  const target = fs.realpathSync(child)
  const relative = path.relative(root, target)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Update contents escaped the download directory.')
  }
}

const UPDATE_APP_BUNDLE_NAMES = [APP_PRODUCT_BUNDLE, LEGACY_APP_PRODUCT_BUNDLE, TEST_FEED_APP_BUNDLE]

export function findUpdateAppBundle(root) {
  for (const name of UPDATE_APP_BUNDLE_NAMES) {
    const direct = path.join(root, name)
    if (fs.existsSync(direct)) return direct
  }
  let entries = []
  try {
    entries = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return null
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    for (const name of UPDATE_APP_BUNDLE_NAMES) {
      const nested = path.join(root, entry.name, name)
      if (fs.existsSync(nested)) return nested
    }
  }
  return null
}

export function verifyDownloadedDeveloperIdApp(appPath, spawnImpl = spawnSync) {
  const display = spawnImpl('codesign', ['-dv', '--verbose=4', appPath], { encoding: 'utf8' })
  const verify = spawnImpl('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], {
    encoding: 'utf8',
  })
  const staple = spawnImpl('xcrun', ['stapler', 'validate', appPath], { encoding: 'utf8' })
  const output = `${display?.stdout ?? ''}\n${display?.stderr ?? ''}`
  const parsed = parseCodesignDisplay(output)
  if ((verify?.status ?? 1) !== 0) return { ok: false, reason: 'The downloaded app failed codesign verification.' }
  if ((staple?.status ?? 1) !== 0) return { ok: false, reason: 'The downloaded app has no notarization staple.' }
  if (parsed.adhoc || !parsed.developerId) {
    return { ok: false, reason: 'The downloaded app is not signed with Developer ID.' }
  }
  if (parsed.teamId !== DEVELOPER_ID_TEAM) {
    return { ok: false, reason: 'The downloaded app is signed by a different team.' }
  }
  return { ok: true }
}

/** CFBundleShortVersionString from a bundle's Info.plist. Binary plists go through `plutil`. */
export function readBundleShortVersion(appPath, spawnImpl = spawnSync) {
  const plistPath = path.join(appPath, 'Contents', 'Info.plist')
  let raw
  try {
    raw = fs.readFileSync(plistPath)
  } catch {
    throw new Error('The downloaded app is missing Info.plist.')
  }
  const text = plistAsXml(raw, plistPath, spawnImpl)
  const version = shortVersionFromPlistXml(text)
  if (!version) throw new Error('The downloaded app has no CFBundleShortVersionString.')
  return version
}

export function shortVersionFromPlistXml(text) {
  const source = String(text ?? '')
  const keyAt = source.indexOf('>CFBundleShortVersionString<')
  const start = keyAt === -1 ? source.indexOf('CFBundleShortVersionString') : keyAt
  if (start === -1) return ''
  const match = source.slice(start).match(/<string>\s*([^<]*?)\s*<\/string>/)
  return match ? match[1].trim() : ''
}

function plistAsXml(raw, plistPath, spawnImpl) {
  const asText = raw.toString('utf8')
  if (!raw.includes(0) && asText.includes('<plist')) return asText
  const converted = spawnImpl('plutil', ['-convert', 'xml1', '-o', '-', plistPath], { encoding: 'utf8' })
  const stdout = String(converted?.stdout ?? '')
  if ((converted?.status ?? 1) !== 0 || !stdout.includes('<plist')) {
    throw new Error('The downloaded app Info.plist could not be read.')
  }
  return stdout
}

function assertDownloadedAppVersion(appPath, feedVersion, readImpl) {
  const actualRaw = (readImpl ?? readBundleShortVersion)(appPath)
  const expected = normalizeReleaseVersion(feedVersion)
  const actual = normalizeReleaseVersion(actualRaw)
  if (!expected || actual !== expected) {
    throw new Error(`The downloaded app is ${actual || 'an unknown version'}, not ${expected || 'the feed version'}.`)
  }
}

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'\\''`)}'`
}

/**
 * Replace the bundle only after this process exits.
 * Installs into `installApp` (named destination in the same parent folder),
 * which may differ from the running `currentApp` during the Font Buttler →
 * Cuttler rename. Any failure restores the original running bundle if it was
 * moved, then opens that app. An early `rm` failure is not left to `set -e`:
 * the ERR trap opens the original app. A cross-volume `mv` can leave a partial
 * destination; that directory is removed before the backup is moved back, and
 * only when this script has moved the original aside and the backup is a directory.
 */
export function buildMacSwapScript({
  pid,
  currentApp,
  nextApp,
  installApp,
  tempDir,
  scriptPath,
  testFeedBuild = false,
}) {
  const id = Number(pid)
  if (!Number.isInteger(id) || id <= 1) throw new Error('Invalid update process id.')
  const destination = installApp || currentApp
  if (!destination) throw new Error('Invalid update install path.')
  const samePath = path.resolve(currentApp) === path.resolve(destination)
  const current = shellQuote(currentApp)
  const install = shellQuote(destination)
  const next = shellQuote(nextApp)
  const temp = shellQuote(tempDir)
  const script = shellQuote(scriptPath)
  const currentBackup = shellQuote(`${currentApp}.font-butler-previous`)
  const installBackup = shellQuote(`${destination}.font-butler-previous`)
  // Same bundle id as the real app. `open -n` starts this bundle instead of
  // activating the copy that is already running. Only a marked test build.
  const openInstall = testFeedBuild === true ? `open -n ${install}` : `open ${install}`
  const openCurrent = testFeedBuild === true ? `open -n ${current}` : `open ${current}`
  if (samePath) {
    return `#!/bin/bash
set -euo pipefail
moved=0
reopen_original() {
  if [[ "$moved" -eq 1 && -d ${currentBackup} ]]; then
    rm -rf ${current} || true
    if [[ ! -e ${current} ]]; then
      mv ${currentBackup} ${current} || true
      moved=0
    fi
  fi
  ${openCurrent} || true
}
trap 'reopen_original; exit 1' ERR
while kill -0 ${id} 2>/dev/null; do
  sleep 0.2
done
rm -rf ${currentBackup}
if ! mv ${current} ${currentBackup}; then
  reopen_original
  exit 1
fi
moved=1
if ! mv ${next} ${current}; then
  reopen_original
  exit 1
fi
${openCurrent}
moved=0
rm -rf ${currentBackup}
rm -rf ${temp}
rm -f ${script}
`
  }
  return `#!/bin/bash
set -euo pipefail
moved_current=0
moved_next=0
reopen_original() {
  if [[ "$moved_next" -eq 1 ]]; then
    rm -rf ${install} || true
    if [[ -d ${installBackup} && ! -e ${install} ]]; then
      mv ${installBackup} ${install} || true
    fi
    moved_next=0
  fi
  if [[ "$moved_current" -eq 1 && -d ${currentBackup} ]]; then
    rm -rf ${current} || true
    if [[ ! -e ${current} ]]; then
      mv ${currentBackup} ${current} || true
      moved_current=0
    fi
  fi
  ${openCurrent} || true
}
trap 'reopen_original; exit 1' ERR
while kill -0 ${id} 2>/dev/null; do
  sleep 0.2
done
rm -rf ${currentBackup}
rm -rf ${installBackup}
if ! mv ${current} ${currentBackup}; then
  reopen_original
  exit 1
fi
moved_current=1
if [[ -e ${install} ]]; then
  if ! mv ${install} ${installBackup}; then
    reopen_original
    exit 1
  fi
fi
if ! mv ${next} ${install}; then
  reopen_original
  exit 1
fi
moved_next=1
${openInstall}
moved_current=0
moved_next=0
rm -rf ${currentBackup}
rm -rf ${installBackup}
rm -rf ${temp}
rm -f ${script}
`
}

export async function withTimeout(promise, timeoutMs, timeoutUrl = APP_UPDATE_FEED_URL) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = attachRequestContext(new Error('Update check timed out.'), timeoutUrl)
          error.code = 'ETIMEDOUT'
          reject(error)
        }, timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function loadUpdateFeed(feedUrl, fetchImpl) {
  const text = await readFeedYml(feedUrl, fetchImpl)
  return statusPiecesFromFeed(text, feedUrl)
}

async function readFeedFile(fileUrl, fetchImpl, feedOrigin, label, { timeoutMs, responseTimeoutMs, signal } = {}) {
  if (fileUrl.startsWith('file:')) {
    const localPath = fileURLToPath(fileUrl)
    const stat = fs.statSync(localPath)
    if (stat.size > MAX_FEED_BYTES) {
      throw new Error('Update feed exceeded maximum size.')
    }
    return fs.readFileSync(localPath, 'utf8')
  }
  const { response } = await fetchChecked(fileUrl, {
    fetch: fetchImpl,
    feedOrigin,
    timeoutMs,
    responseTimeoutMs,
    signal,
  })
  if (!response.ok) {
    const error = attachRequestContext(
      new Error(`${label} returned HTTP ${response.status}.`),
      fileUrl,
    )
    error.httpStatus = response.status
    throw error
  }
  return readResponseText(response, MAX_FEED_BYTES, fileUrl)
}

async function readFeedYml(feedUrl, fetchImpl, requestOptions = {}) {
  const ymlUrl = feedAssetUrl(feedUrl, 'latest-mac.yml')
  if (!ymlUrl) throw new Error('Local update feed URL is not usable.')
  const feedOrigin = ymlUrl.startsWith('file:') ? null : new URL(feedUrl).origin
  return readFeedFile(ymlUrl, fetchImpl, feedOrigin, 'Local update feed', requestOptions)
}

function defaultAppUpdateArch() {
  return process.platform === 'darwin' ? process.arch : 'arm64'
}

function localJsonFeedHasOnlyGitHubUrls(text) {
  try {
    const doc = JSON.parse(String(text ?? ''))
    const files = doc?.files
    if (!files || typeof files !== 'object' || Array.isArray(files)) return false
    let sawUrl = false
    for (const bucket of Object.values(files)) {
      if (!bucket || typeof bucket !== 'object') continue
      for (const kind of ['zip', 'dmg']) {
        const rawUrl = typeof bucket[kind]?.url === 'string' ? bucket[kind].url.trim() : ''
        if (!rawUrl) continue
        sawUrl = true
        if (!rawUrl.startsWith(`${APP_UPDATE_GITHUB_RELEASES_URL}/download/`)) return false
      }
    }
    return sawUrl
  } catch {
    return false
  }
}

async function readLocalFeed(feedUrl, fetchImpl, arch = defaultAppUpdateArch(), requestOptions = {}) {
  const jsonUrl = feedAssetUrl(feedUrl, APP_UPDATE_FEED_FILE)
  const feedOrigin = jsonUrl && !jsonUrl.startsWith('file:') ? new URL(feedUrl).origin : null
  if (jsonUrl) {
    let text = null
    try {
      text = await readFeedFile(jsonUrl, fetchImpl, feedOrigin, 'Local update feed', requestOptions)
      const feed = parseAppUpdateFeedJson(text, {
        feedUrl,
        feedOrigin,
        allowedFeedOrigin: configuredFeedOrigin(feedUrl),
        arch,
      })
      return { kind: 'json', feed }
    } catch (error) {
      const missing = error?.code === 'ENOENT' || error?.httpStatus === 404
      if (!missing && !(text != null && localJsonFeedHasOnlyGitHubUrls(text))) {
        throw error
      }
    }
  }
  const ymlText = await readFeedYml(feedUrl, fetchImpl, requestOptions)
  return { kind: 'yml', text: ymlText, doc: parseLatestMacYml(ymlText) }
}

function resolveFeedEntryUrl(rawUrl, feedUrl, { feedOrigin = null, allowedFeedOrigin = configuredFeedOrigin() } = {}) {
  const raw = String(rawUrl ?? '').trim()
  if (!raw) return null
  if (feedUrl && feedUrl.startsWith('file:')) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) return null
    return feedAssetUrl(feedUrl, raw)
  }
  let resolved
  try {
    resolved = new URL(raw, feedUrl || APP_UPDATE_FEED_URL).href
  } catch {
    return null
  }
  if (!isAllowedUpdateRequest(resolved, { hop: 0, feedOrigin, allowedFeedOrigin })) return null
  return resolved
}

export function normalizeSha512Base64(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^[0-9a-fA-F]{128}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex').toString('base64')
  }
  if (/^[A-Za-z0-9+/]{86}==$/.test(trimmed)) {
    const buf = Buffer.from(trimmed, 'base64')
    if (buf.length === 64 && buf.toString('base64') === trimmed) return trimmed
  }
  return null
}

function parseIsoReleaseDate(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(trimmed)) {
    return null
  }
  const ms = Date.parse(trimmed)
  return Number.isFinite(ms) ? trimmed : null
}

function parseManifestAsset(
  item,
  { arch, kind, feedUrl, feedOrigin, allowedFeedOrigin },
) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const url = resolveFeedEntryUrl(item.url, feedUrl, { feedOrigin, allowedFeedOrigin })
  const sha512 = normalizeSha512Base64(item.sha512)
  const size =
    typeof item.size === 'number' &&
    Number.isSafeInteger(item.size) &&
    item.size > 0 &&
    item.size <= MAX_UPDATE_BYTES
      ? item.size
      : null
  if (!url || !sha512 || size == null) return null
  let name
  if (item.name !== undefined && item.name !== null) {
    name = safeManifestAssetName(item.name)
    if (!name) return null
  } else {
    try {
      const derived = feedEntryName(new URL(url).pathname)
      name = derived ? safeManifestAssetName(derived) : null
    } catch {
      name = null
    }
  }
  if (!name) return null
  return { arch, kind, name, url, sha512, size }
}

export function parseAppUpdateFeedJson(
  text,
  {
    feedUrl = APP_UPDATE_FEED_URL,
    feedOrigin = null,
    allowedFeedOrigin = configuredFeedOrigin(feedUrl),
    arch = defaultAppUpdateArch(),
  } = {},
) {
  let doc
  try {
    doc = JSON.parse(String(text ?? ''))
  } catch {
    throw new Error('Update feed is not valid JSON.')
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('Update feed must be a JSON object.')
  }
  const parsedVersion = parseSemver(typeof doc.version === 'string' ? doc.version : '')
  if (!parsedVersion) throw new Error('Update feed has an invalid version.')
  const version = parsedVersion.normalized
  const filesInput = doc.files
  if (!filesInput || typeof filesInput !== 'object' || Array.isArray(filesInput)) {
    throw new Error('Update feed has no files map.')
  }

  const byArch = {}
  const assets = []
  const archKeys = Object.keys(filesInput)
  if (archKeys.length === 0) {
    throw new Error('Update feed has no usable release assets.')
  }
  const orderedArches = [
    ...(arch && Object.prototype.hasOwnProperty.call(filesInput, arch) ? [arch] : []),
    ...(arch !== 'universal' && Object.prototype.hasOwnProperty.call(filesInput, 'universal') ? ['universal'] : []),
    ...archKeys.filter((key) => key !== arch && key !== 'universal'),
  ]

  for (const key of orderedArches) {
    const bucket = filesInput[key]
    if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue
    const zip = parseManifestAsset(bucket.zip, {
      arch: key,
      kind: 'zip',
      feedUrl,
      feedOrigin,
      allowedFeedOrigin,
    })
    const dmg = parseManifestAsset(bucket.dmg, {
      arch: key,
      kind: 'dmg',
      feedUrl,
      feedOrigin,
      allowedFeedOrigin,
    })
    if (!zip && !dmg) continue
    byArch[key] = { ...(zip ? { zip } : {}), ...(dmg ? { dmg } : {}) }
    if (dmg) assets.push({ name: dmg.name, url: dmg.url, size: dmg.size })
    if (zip) assets.push({ name: zip.name, url: zip.url, size: zip.size })
  }

  if (assets.length === 0) {
    throw new Error('Update feed has no usable release assets.')
  }

  const archBucket = (arch && byArch[arch]) || byArch.universal || null
  const preferred = archBucket?.dmg ?? archBucket?.zip ?? assets[0] ?? null
  const preferredAsset = preferred ? { name: preferred.name, url: preferred.url, size: preferred.size } : null

  const rawHtmlUrl = typeof doc.htmlUrl === 'string' ? doc.htmlUrl.trim() : ''
  const htmlUrl =
    rawHtmlUrl && isAllowedAppUpdateUrl(rawHtmlUrl, feedUrl)
      ? rawHtmlUrl
      : APP_UPDATE_GITHUB_RELEASES_URL
  const releaseNotesRaw = typeof doc.releaseNotes === 'string' ? doc.releaseNotes.trim() : ''
  const releaseNotes = releaseNotesRaw ? releaseNotesRaw.slice(0, APP_UPDATE_NOTES_LIMIT) : null
  const releaseName =
    typeof doc.releaseName === 'string' && doc.releaseName.trim()
      ? doc.releaseName.trim()
      : `Cuttler ${version}`
  const publishedAt = parseIsoReleaseDate(doc.releaseDate)

  return {
    version,
    releaseName,
    releaseNotes,
    htmlUrl,
    publishedAt,
    byArch,
    assets,
    preferredAsset,
  }
}

export function selectInstallEntryFromFeed(parsedFeed, { mode, arch = defaultAppUpdateArch() } = {}) {
  const bucket = (arch && parsedFeed?.byArch?.[arch]) || parsedFeed?.byArch?.universal || null
  if (!bucket) {
    throw new Error(`The update feed has no ${arch || 'compatible'} build for Cuttler ${parsedFeed?.version ?? ''}.`.trim())
  }
  if (mode === 'inplace') {
    if (bucket.zip) return { mode: 'inplace', entry: bucket.zip }
    if (bucket.dmg) return { mode: 'dmg', entry: bucket.dmg }
  } else {
    if (bucket.dmg) return { mode: 'dmg', entry: bucket.dmg }
  }
  throw new Error(
    `The update feed is missing the ${arch || 'compatible'} ${mode === 'inplace' ? 'zip or DMG' : 'DMG'} for Cuttler ${parsedFeed?.version ?? ''}.`.trim(),
  )
}

function emptyStatus(currentVersion, extra = {}) {
  return {
    currentVersion: normalizeReleaseVersion(currentVersion) || currentVersion,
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

function statusFromParsedJsonFeed(parsed, currentVersion, now) {
  const current = normalizeReleaseVersion(currentVersion) || currentVersion
  const latest = normalizeReleaseVersion(parsed.version)
  return {
    currentVersion: current,
    latestVersion: latest || null,
    updateAvailable: latest ? isNewerVersion(latest, current) : false,
    releaseName: parsed.releaseName || latest || null,
    releaseNotes: parsed.releaseNotes ?? null,
    htmlUrl: parsed.htmlUrl || APP_UPDATE_GITHUB_RELEASES_URL,
    publishedAt: parsed.publishedAt ?? null,
    assets: parsed.assets,
    preferredAsset: parsed.preferredAsset,
    autoInstall: APP_UPDATE_AUTO_INSTALL,
    checkedAt: now,
  }
}

function statusFromLocalYmlFeed(pieces, currentVersion, now) {
  const current = normalizeReleaseVersion(currentVersion) || currentVersion
  const latest = normalizeReleaseVersion(pieces.version)
  const dmgName = latest ? macArm64ArchiveName(latest, 'dmg') : ''
  return {
    currentVersion: current,
    latestVersion: latest || null,
    updateAvailable: latest ? isNewerVersion(latest, current) : false,
    releaseName: latest ? `Cuttler ${latest}` : null,
    releaseNotes: null,
    htmlUrl: APP_UPDATE_GITHUB_RELEASES_URL,
    publishedAt: null,
    assets: pieces.assets,
    preferredAsset: pieces.assets.find((asset) => asset.name === dmgName) ?? pieces.assets[0] ?? null,
    autoInstall: APP_UPDATE_AUTO_INSTALL,
    checkedAt: now,
  }
}

function emitUpdateCheckLog(onLog, level, message) {
  if (typeof onLog === 'function') onLog(level, message)
  if (level === 'error') console.error(message)
  else console.warn(message)
}

export function createMainAppUpdateChecker(options = {}) {
  const cacheMs = options.cacheMs ?? APP_UPDATE_CACHE_MS
  const defaultTimeoutMs = options.timeoutMs ?? APP_UPDATE_FETCH_TIMEOUT_MS
  let cached = null
  let inFlight = null
  let inFlightRefresh = false
  let checkSeq = 0

  async function runCheck(input, seq) {
    const rawVersion =
      input.currentVersion ??
      (typeof options.currentVersion === 'function' ? options.currentVersion() : options.currentVersion) ??
      '0.0.0'
    const currentVersion = String(rawVersion).trim() || '0.0.0'
    const now = input.now ?? Date.now()
    if (!input.refresh && cached && now - cached.at < cacheMs) {
      return cached.status
    }
    const env = input.env ?? options.env ?? process.env
    const runtime =
      input.runtime ??
      (typeof options.probeRuntime === 'function' ? options.probeRuntime() : options.runtime) ??
      detectAppUpdateRuntime()
    const arch = input.arch ?? options.arch ?? defaultAppUpdateArch()
    const onLog = input.onLog ?? options.onLog
    const testFeedDataDir = String(env.FONT_BUTLER_DATA ?? '').trim()
    const stamp = (status) =>
      runtime?.testFeedBuild === true
        ? {
            ...status,
            testFeedBuild: true,
            ...(testFeedDataDir ? { testFeedDataDir } : {}),
          }
        : status
    const commitStatus = (status) => {
      if (seq !== checkSeq) return cached?.status ?? status
      cached = { at: now, status }
      options.onEvent?.(status)
      return status
    }
    const skipNetwork =
      input.skipNetworkInTest ?? (env.FONT_BUTLER_TEST === '1' && !input.fetch && !options.fetch)
    if (skipNetwork) {
      const status = stamp(emptyStatus(currentVersion, { checkedAt: now }))
      if (seq === checkSeq) cached = { at: now, status }
      return status
    }

    const fetchImpl = input.fetch ?? options.fetch ?? nodeManualFetch
    const localFeedUrl = String(env[APP_UPDATE_FEED_ENV] ?? '').trim()
      ? resolveUpdateFeedUrl(env, runtime)
      : null
    const prodFeedUrl = input.feedUrl ?? options.feedUrl ?? APP_UPDATE_FEED_URL
    const timeoutMs = input.timeoutMs ?? defaultTimeoutMs

    if (localFeedUrl) {
      const localController = new AbortController()
      try {
        const local = await withTimeout(
          readLocalFeed(localFeedUrl, fetchImpl, arch, {
            timeoutMs,
            responseTimeoutMs: timeoutMs,
            signal: localController.signal,
          }),
          timeoutMs,
          localFeedUrl,
        )
        const status = stamp(
          local.kind === 'json'
            ? statusFromParsedJsonFeed(local.feed, currentVersion, now)
            : statusFromLocalYmlFeed(statusPiecesFromFeed(local.text, localFeedUrl), currentVersion, now),
        )
        return commitStatus(status)
      } catch (error) {
        localController.abort()
        const errorMessage = formatAppUpdateErrorMessage(error, { fallbackUrl: localFeedUrl })
        emitUpdateCheckLog(
          onLog,
          'warn',
          formatAppUpdateLogEntry({ step: 'check-local-feed', error, url: localFeedUrl }),
        )
        if (!input.refresh && cached?.status) return cached.status
        if (input.refresh && cached?.status?.updateAvailable) {
          return stamp({ ...cached.status, error: errorMessage })
        }
        return stamp(emptyStatus(currentVersion, { checkedAt: now, error: errorMessage }))
      }
    }

    const controller = new AbortController()
    try {
      const result = await withTimeout(
        (async () => {
          const { response, url: finalUrl } = await fetchChecked(prodFeedUrl, {
            fetch: fetchImpl,
            feedOrigin: null,
            allowedFeedOrigin: configuredFeedOrigin(prodFeedUrl),
            headers: updateFeedHeaders(currentVersion),
            timeoutMs,
            responseTimeoutMs: timeoutMs,
            signal: controller.signal,
          })
          if (response.status === 404) {
            return { notFound: true, text: '', finalUrl }
          }
          if (!response.ok) {
            const host = urlHostname(finalUrl) ?? 'update server'
            const err = attachRequestContext(
              new Error(`Update feed (${host}) returned HTTP ${response.status}.`),
              finalUrl,
            )
            err.httpStatus = response.status
            throw err
          }
          const text = await readResponseText(response, MAX_FEED_BYTES, finalUrl)
          return { notFound: false, text, finalUrl }
        })(),
        timeoutMs,
        prodFeedUrl,
      )

      if (result.notFound) {
        return commitStatus(stamp(emptyStatus(currentVersion, { checkedAt: now })))
      }

      const parsed = parseAppUpdateFeedJson(result.text, {
        feedUrl: prodFeedUrl,
        feedOrigin: null,
        allowedFeedOrigin: configuredFeedOrigin(prodFeedUrl),
        arch,
      })
      return commitStatus(stamp(statusFromParsedJsonFeed(parsed, currentVersion, now)))
    } catch (error) {
      controller.abort()
      const errorMessage = formatAppUpdateErrorMessage(error, { fallbackUrl: prodFeedUrl })
      emitUpdateCheckLog(
        onLog,
        'warn',
        formatAppUpdateLogEntry({ step: 'check-feed', error, url: prodFeedUrl }),
      )
      if (!input.refresh && cached?.status) return cached.status
      if (input.refresh && cached?.status?.updateAvailable) {
        return stamp({ ...cached.status, error: errorMessage })
      }
      return stamp(emptyStatus(currentVersion, { checkedAt: now, error: errorMessage }))
    }
  }

  async function check(input = {}) {
    const isRefresh = input.refresh === true
    const hasCustomSeam = Boolean(
      input.fetch ||
        input.env ||
        input.runtime ||
        input.feedUrl ||
        input.currentVersion ||
        input.skipNetworkInTest !== undefined,
    )
    if (!hasCustomSeam && inFlight && (!isRefresh || inFlightRefresh)) {
      return inFlight
    }
    if (!isRefresh && cached && (input.now ?? Date.now()) - cached.at < cacheMs) {
      return cached.status
    }
    const seq = ++checkSeq
    const promise = runCheck(input, seq).finally(() => {
      if (inFlight === promise) {
        inFlight = null
        inFlightRefresh = false
      }
    })
    if (!hasCustomSeam) {
      inFlight = promise
      inFlightRefresh = isRefresh
    }
    return promise
  }

  return {
    check,
    reset() {
      checkSeq += 1
      cached = null
      inFlight = null
      inFlightRefresh = false
    },
    snapshot() {
      return cached?.status ?? null
    },
  }
}

export function createAppUpdateInstaller(deps) {
  let running = false
  let phase = 'idle'
  let percent
  let errorMessage
  const fetchImpl = deps.fetch ?? nodeManualFetch

  function status() {
    const snapshot = { phase }
    if (typeof percent === 'number') snapshot.percent = percent
    if (errorMessage) snapshot.error = errorMessage
    return snapshot
  }

  function note(payload) {
    const nextPhase = payload?.phase
    const known =
      nextPhase === 'idle' ||
      nextPhase === 'downloading' ||
      nextPhase === 'verifying' ||
      nextPhase === 'installing' ||
      nextPhase === 'opening' ||
      nextPhase === 'error'
    if (!known) {
      deps.onProgress?.(payload)
      return
    }
    const nextPercent = typeof payload.percent === 'number' ? payload.percent : undefined
    const nextError = typeof payload.error === 'string' ? payload.error : undefined
    if (nextPhase === phase && nextPercent === percent && nextError === errorMessage) return
    phase = nextPhase
    percent = nextPercent
    errorMessage = nextError
    deps.onProgress?.(payload)
  }

  async function start() {
    if (running) return { ok: false, ignored: true, ...status() }
    running = true
    note({ phase: 'downloading', percent: 0 })
    let tempDir = null
    let keepTemp = false
    const context = {
      step: 'init',
      url: deps.feedUrl ?? APP_UPDATE_FEED_URL,
      filePath: null,
    }
    try {
      tempDir = deps.makeTempDir
        ? deps.makeTempDir()
        : fs.mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
      const result = await runInstall({ ...deps, onProgress: note }, fetchImpl, tempDir, context)
      keepTemp = result.keepTemp === true
      note({ phase: 'idle' })
      return { ok: true, mode: result.mode }
    } catch (error) {
      const logLine = formatAppUpdateLogEntry({
        step: context.step,
        error,
        url: context.url,
        filePath: context.filePath,
      })
      deps.onLog?.('error', logLine)
      const message = formatAppUpdateErrorMessage(error, { fallbackUrl: context.url })
      if (tempDir == null) {
        // Nothing was created, so the installer is idle again. The returned
        // error is what this attempt shows; the next start() is not ignored.
        note({ phase: 'idle' })
      } else {
        note({ phase: 'error', error: message })
      }
      return { ok: false, error: message }
    } finally {
      running = false
      // In-place handoff sets keepTemp only after the swap script is launched,
      // so this cleanup does not remove tempDir before bash runs. A failed
      // exclusive create throws first and still deletes the directory.
      if (tempDir && !keepTemp) {
        try {
          if (deps.removeTemp) deps.removeTemp(tempDir)
          else rawFs().rmSync(tempDir, { recursive: true, force: true })
        } catch {
          // Electron's fs shim throws while walking app.asar. That must not
          // replace the { ok, error } this attempt already produced.
        }
      }
    }
  }

  return { start, status }
}

function runningAppVersion(deps) {
  const value = typeof deps.currentVersion === 'function' ? deps.currentVersion() : deps.currentVersion
  return String(value ?? '').trim()
}

function assertNewerRelease(version, deps) {
  const current = runningAppVersion(deps)
  if (!current) throw new Error('The running app version is unknown.')
  const latestSemver = parseSemver(version)
  const currentSemver = parseSemver(current)
  if (latestSemver?.isPrerelease && currentSemver && !currentSemver.isPrerelease) {
    throw new Error(`Font Buttler ${current} will not install prerelease ${version}.`)
  }
  if (!isNewerVersion(version, current)) {
    throw new Error(`Font Buttler ${current} will not install ${version}.`)
  }
}

function refuseUpdateMarker(message) {
  console.error(message)
  throw new Error(message)
}

async function runInstall(deps, fetchImpl, tempDir, context = {}) {
  context.step = 'probe-runtime'
  const runtime = await deps.probeRuntime()
  const initialMode = selectInstallMode(runtime)
  const arch = deps.arch ?? defaultAppUpdateArch()
  const localFeedUrl = resolveUpdateFeedUrl(deps.env ?? {}, runtime)
  const prodFeedUrl = deps.feedUrl ?? APP_UPDATE_FEED_URL
  const feedOrigin = localFeedUrl && !localFeedUrl.startsWith('file:') ? new URL(localFeedUrl).origin : null
  const allowedFeedOrigin = localFeedUrl
    ? configuredFeedOrigin(localFeedUrl)
    : configuredFeedOrigin(prodFeedUrl)
  const feedTimeoutMs =
    typeof deps.feedTimeoutMs === 'number' && deps.feedTimeoutMs > 0
      ? deps.feedTimeoutMs
      : APP_UPDATE_FETCH_TIMEOUT_MS
  const downloadResponseTimeoutMs =
    typeof deps.responseTimeoutMs === 'number' && deps.responseTimeoutMs > 0
      ? deps.responseTimeoutMs
      : APP_UPDATE_DOWNLOAD_RESPONSE_TIMEOUT_MS
  const downloadIdleTimeoutMs =
    typeof deps.idleTimeoutMs === 'number' && deps.idleTimeoutMs > 0
      ? deps.idleTimeoutMs
      : APP_UPDATE_DOWNLOAD_IDLE_TIMEOUT_MS
  const downloadTimeoutMs =
    typeof deps.downloadTimeoutMs === 'number' && deps.downloadTimeoutMs > 0
      ? deps.downloadTimeoutMs
      : APP_UPDATE_DOWNLOAD_TIMEOUT_MS
  let lastDownloadPercent = -1
  const reportDownloadPercent = (percent) => {
    if (percent === lastDownloadPercent) return
    lastDownloadPercent = percent
    deps.onProgress?.({ phase: 'downloading', percent })
  }

  let version
  let mode = initialMode
  let fileName
  let assetUrl
  let expectedSha512
  let expectedSize

  context.step = 'fetch-feed'
  if (localFeedUrl) {
    context.url = localFeedUrl
    const localController = new AbortController()
    let local
    try {
      local = await withTimeout(
        readLocalFeed(localFeedUrl, fetchImpl, arch, {
          timeoutMs: feedTimeoutMs,
          responseTimeoutMs: feedTimeoutMs,
          signal: localController.signal,
        }),
        feedTimeoutMs,
        localFeedUrl,
      )
    } catch (error) {
      localController.abort()
      throw error
    }
    if (local.kind === 'json') {
      version = local.feed.version
      assertNewerRelease(version, deps)
      const selected = selectInstallEntryFromFeed(local.feed, { mode: initialMode, arch })
      mode = selected.mode
      fileName = selected.entry.name
      assetUrl = selected.entry.url
      expectedSha512 = selected.entry.sha512
      expectedSize = selected.entry.size
    } else {
      const doc = local.doc
      version = doc.version
      if (!version) throw new Error('The local update feed has no version.')
      assertNewerRelease(version, deps)
      fileName = macArm64ArchiveName(version, initialMode === 'inplace' ? 'zip' : 'dmg')
      assetUrl = feedAssetUrl(localFeedUrl, fileName)
      if (!assetUrl) throw new Error(`The release is missing ${fileName}.`)
      const entry = ymlFileEntry(doc, fileName)
      if (!entry) throw new Error(`latest-mac.yml has no checksum for ${fileName}.`)
      expectedSha512 = entry.sha512
      expectedSize = entry.size
    }
  } else {
    context.url = prodFeedUrl
    const feedController = new AbortController()
    let parsed
    try {
      parsed = await withTimeout(
        (async () => {
          const { response, url: finalUrl } = await fetchChecked(prodFeedUrl, {
            fetch: fetchImpl,
            feedOrigin: null,
            allowedFeedOrigin,
            headers: updateFeedHeaders(runningAppVersion(deps)),
            timeoutMs: feedTimeoutMs,
            responseTimeoutMs: feedTimeoutMs,
            signal: feedController.signal,
          })
          if (!response.ok) {
            const host = urlHostname(finalUrl) ?? 'update server'
            const err = attachRequestContext(
              new Error(`Update feed (${host}) returned HTTP ${response.status}.`),
              finalUrl,
            )
            err.httpStatus = response.status
            throw err
          }
          const text = await readResponseText(response, MAX_FEED_BYTES, finalUrl)
          return parseAppUpdateFeedJson(text, {
            feedUrl: prodFeedUrl,
            feedOrigin: null,
            allowedFeedOrigin,
            arch,
          })
        })(),
        feedTimeoutMs,
        prodFeedUrl,
      )
    } catch (error) {
      feedController.abort()
      throw error
    }
    version = parsed.version
    assertNewerRelease(version, deps)
    const selected = selectInstallEntryFromFeed(parsed, { mode: initialMode, arch })
    mode = selected.mode
    fileName = selected.entry.name
    assetUrl = selected.entry.url
    expectedSha512 = selected.entry.sha512
    expectedSize = selected.entry.size
  }

  const safeName = safeManifestAssetName(fileName)
  if (!safeName) throw new Error('Update feed contains an invalid file name.')
  reportDownloadPercent(0)
  const dest = path.join(tempDir, safeName)
  assertDirectChildPath(tempDir, dest)
  context.step = 'download'
  context.url = assetUrl
  context.filePath = dest
  const downloadController = new AbortController()
  try {
    await withTimeout(
      downloadVerifiedFile({
        url: assetUrl,
        dest,
        tempDir,
        expectedSha512,
        expectedSize,
        fetch: fetchImpl,
        feedOrigin,
        allowedFeedOrigin,
        timeoutMs: downloadIdleTimeoutMs,
        responseTimeoutMs: downloadResponseTimeoutMs,
        signal: downloadController.signal,
        onProgress: (received) => {
          reportDownloadPercent(Math.min(100, Math.round((received / expectedSize) * 100)))
        },
      }),
      downloadTimeoutMs,
      assetUrl,
    )
  } catch (error) {
    downloadController.abort()
    throw error
  }

  deps.onProgress?.({ phase: 'verifying' })
  if (mode === 'dmg') {
    context.step = 'open-dmg'
    assertDirectChildPath(tempDir, dest)
    deps.onProgress?.({ phase: 'opening' })
    const opened = await deps.openPath(dest)
    if (typeof opened === 'string' && opened.trim()) throw new Error(opened)
    // shell.openPath returns when macOS accepts the request, before
    // DiskImageMounter attaches the image. Never delete here. The path is
    // recorded on disk and removed on a later launch only if it is not mounted.
    const remember =
      deps.rememberOpenedDmg ?? ((entry) => rememberOpenedDmg(entry, deps.openedDmgRecord))
    try {
      remember({ dmg: dest, tempDir })
    } catch (error) {
      // openPath already accepted the image. Losing the record must not
      // delete the DMG or turn this into a failed update.
      console.error('Could not record the opened update disk image', error)
    }
    return { mode, keepTemp: true }
  }

  context.step = 'unpack'
  const unpackDir = path.join(tempDir, 'unpacked')
  fs.mkdirSync(unpackDir)
  if (deps.unzip) await deps.unzip(dest, unpackDir)
  else await unpackZipArchive(dest, unpackDir)
  const nextApp = findUpdateAppBundle(unpackDir)
  if (!nextApp) {
    throw new Error(
      'The update zip does not contain Cuttler.app, Font Buttler.app, or Font Buttler Test.app.',
    )
  }
  assertInside(unpackDir, nextApp)
  context.step = 'verify-signature'
  context.filePath = nextApp
  const verified = deps.verifyDownloadedApp
    ? await deps.verifyDownloadedApp(nextApp)
    : verifyDownloadedDeveloperIdApp(nextApp)
  if (!verified?.ok) {
    throw new Error(verified?.reason || 'The downloaded app failed signature checks.')
  }
  context.step = 'verify-version'
  assertDownloadedAppVersion(nextApp, version, deps.readBundleShortVersion)
  context.step = 'verify-marker'
  const runningTestFeed = runtime.testFeedBuild === true
  const downloadedTestFeed = readAppTestFeedMarker(nextApp)
  // null is unreadable on either runtime. A parsed package.json with no
  // marker is false, so a normal release still matches and installs.
  if (downloadedTestFeed == null) {
    refuseUpdateMarker(
      runningTestFeed
        ? "Couldn't read the update's package marker (test build)"
        : "Couldn't read the update's package marker (release build)",
    )
  }
  if (downloadedTestFeed !== runningTestFeed) {
    refuseUpdateMarker(downloadedTestFeed ? 'Update is a test build' : 'Update is not a test build')
  }
  if (!runtime.appPath) throw new Error('The running app bundle could not be found.')
  const installApp = resolveUpdateInstallAppPath(runtime.appPath, {
    testFeedBuild: runtime.testFeedBuild === true,
  })
  if (!installApp) throw new Error('The update install path could not be resolved.')
  context.step = 'install'
  context.filePath = installApp
  deps.onProgress?.({ phase: 'installing' })
  const scriptPath = path.join(tempDir, 'swap.sh')
  const script = buildMacSwapScript({
    pid: deps.pid ?? process.pid,
    currentApp: runtime.appPath,
    nextApp,
    installApp,
    tempDir,
    scriptPath,
    testFeedBuild: runtime.testFeedBuild === true,
  })
  if (deps.spawnSwap) await deps.spawnSwap({ script, scriptPath })
  else spawnSwapScript({ script, scriptPath })
  deps.quit?.()
  return { mode, keepTemp: true }
}

/** macOS unpack. `ditto -x -k` keeps AppleDouble resource forks that `unzip` drops. */
export function unpackZipArchive(zipPath, destDir, spawnImpl = spawn) {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawnImpl('ditto', ['-x', '-k', zipPath, destDir], { stdio: 'ignore' })
    } catch (error) {
      reject(error)
      return
    }
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ditto exited ${code ?? 'unknown'}.`))
    })
  })
}

const UPDATE_TEMP_PREFIX = 'font-butler-update-'

/** Per-user record. A marked build's userData is already the test folder. */
export function openedUpdateDmgRecordFile(userDataDir) {
  return path.join(userDataDir, 'opened-update-dmgs.json')
}

/** A single path segment. Empty, `.`, `..`, slashes, and NUL are refused. */
function safeOpenedName(name) {
  if (typeof name !== 'string' || name.length === 0) return false
  if (name.includes('/') || name.includes('\0')) return false
  if (name === '.' || name === '..' || name.includes('..')) return false
  return true
}

function openedUpdateDirName(value) {
  if (typeof value !== 'string' || value.includes('\0')) return null
  const name = path.basename(value)
  if (!safeOpenedName(name) || !name.startsWith(UPDATE_TEMP_PREFIX)) return null
  return name
}

function openedUpdateDmgName(value) {
  if (typeof value !== 'string' || value.includes('\0')) return null
  const name = path.basename(value)
  if (!safeOpenedName(name) || !name.endsWith('.dmg')) return null
  return name
}

function callerUid(getuid) {
  try {
    const uid = getuid()
    return typeof uid === 'number' ? uid : null
  } catch {
    return null
  }
}

/** Regular `.dmg` inside that temp dir, or a missing file whose parent is that dir. */
function safeOpenedUpdateDmg(dmgPath, realTemp) {
  let stat
  try {
    stat = fs.lstatSync(dmgPath)
  } catch (error) {
    if (error?.code !== 'ENOENT') return false
    try {
      return fs.realpathSync(path.dirname(dmgPath)) === realTemp
    } catch {
      return false
    }
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return false
  try {
    return fs.realpathSync(path.dirname(dmgPath)) === realTemp
  } catch {
    return false
  }
}

/**
 * Rebuild `font-butler-update-*` / `*.dmg` names under the real temp directory.
 * Returns null when the names or the directory fail the ownership checks.
 */
function resolvedOpenedUpdate(entry, getuid) {
  if (!entry || !safeOpenedName(entry.dir) || !safeOpenedName(entry.dmg)) return null
  if (!entry.dir.startsWith(UPDATE_TEMP_PREFIX) || !entry.dmg.endsWith('.dmg')) return null
  let tmpRoot
  try {
    tmpRoot = fs.realpathSync(os.tmpdir())
  } catch {
    return null
  }
  const tempDir = path.join(tmpRoot, entry.dir)
  const dmgPath = path.join(tempDir, entry.dmg)
  let stat
  try {
    stat = fs.lstatSync(tempDir)
  } catch {
    return null
  }
  const uid = callerUid(getuid)
  if (!stat.isDirectory() || stat.isSymbolicLink() || uid == null || stat.uid !== uid) return null
  let realTemp
  try {
    realTemp = fs.realpathSync(tempDir)
  } catch {
    return null
  }
  if (path.dirname(realTemp) !== tmpRoot) return null
  if (!safeOpenedUpdateDmg(dmgPath, realTemp)) return null
  return { tempDir, dmgPath }
}

export function readOpenedDmgRecord(recordFile) {
  if (!recordFile) return []
  try {
    const parsed = JSON.parse(fs.readFileSync(recordFile, 'utf8'))
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry) => entry && typeof entry.dir === 'string' && typeof entry.dmg === 'string')
  } catch {
    return []
  }
}

export function rememberOpenedDmg(entry, recordFile) {
  if (!recordFile) return
  const dir = openedUpdateDirName(entry?.dir ?? entry?.tempDir)
  const dmg = openedUpdateDmgName(entry?.dmg)
  if (!dir || !dmg) return
  const pending = readOpenedDmgRecord(recordFile).filter((item) => item.dir !== dir || item.dmg !== dmg)
  pending.push({ dir, dmg })
  fs.mkdirSync(path.dirname(recordFile), { recursive: true })
  fs.writeFileSync(recordFile, JSON.stringify(pending))
}

function existingRealPath(filePath) {
  try {
    return fs.realpathSync(filePath)
  } catch {
    return null
  }
}

/** image-path values from `hdiutil info` text or plist. */
export function hdiutilImagePaths(output) {
  const text = String(output ?? '')
  const paths = []
  for (const match of text.matchAll(/<key>image-path<\/key>\s*<string>([^<]*)<\/string>/gi)) {
    const value = match[1].trim()
    if (value) paths.push(value)
  }
  for (const match of text.matchAll(/^\s*image-path\s*:\s*(.+?)\s*$/gm)) {
    const value = match[1].trim()
    if (value) paths.push(value)
  }
  return paths
}

export function isUpdateDmgMounted(dmgPath, spawnImpl = spawnSync) {
  const recorded = existingRealPath(dmgPath)
  if (!recorded) return false
  try {
    const result = spawnImpl('hdiutil', ['info'], { encoding: 'utf8' })
    if ((result?.status ?? 1) !== 0) return false
    const output = `${result?.stdout ?? ''}\n${result?.stderr ?? ''}`
    return hdiutilImagePaths(output).some((imagePath) => existingRealPath(imagePath) === recorded)
  } catch {
    return false
  }
}

/**
 * On a later launch, delete recorded DMGs that are no longer mounted.
 * `recordFile` is required. Without it this does nothing. There is no temp-directory record.
 */
export function cleanupOpenedUpdateDmgs({
  recordFile,
  isMounted = isUpdateDmgMounted,
  writeRecord = (file, text) => fs.writeFileSync(file, text),
  getuid = () => (typeof process.getuid === 'function' ? process.getuid() : undefined),
} = {}) {
  if (!recordFile) return []
  const pending = readOpenedDmgRecord(recordFile)
  const stillMounted = []
  for (const entry of pending) {
    const resolved = resolvedOpenedUpdate(entry, getuid)
    if (!resolved) continue
    if (isMounted(resolved.dmgPath)) {
      stillMounted.push({ dir: entry.dir, dmg: entry.dmg })
      continue
    }
    try {
      fs.rmSync(resolved.dmgPath, { force: true })
    } catch {
      // Already gone.
    }
    try {
      rawFs().rmSync(resolved.tempDir, { recursive: true, force: true })
    } catch {
      // raw-fs walks app.asar. A shim failure must not escape startup or
      // skip the rest of the recorded disk images.
    }
  }
  if (stillMounted.length === 0) {
    try {
      fs.rmSync(recordFile, { force: true })
    } catch {
      // No record to remove.
    }
  } else {
    try {
      writeRecord(recordFile, JSON.stringify(stillMounted))
    } catch (error) {
      console.error('Could not record which update disk images are still open', error)
    }
  }
  return stillMounted
}

function spawnSwapScript({ script, scriptPath }) {
  // 'wx' fails if the path exists, including a symlink, and does not follow it.
  fs.writeFileSync(scriptPath, script, { flag: 'wx', mode: 0o700 })
  const child = spawn('/bin/bash', [scriptPath], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
}

export function statusPiecesFromFeed(ymlText, feedUrl) {
  const doc = parseLatestMacYml(ymlText)
  const version = doc.version
  if (!version) return { version: '', assets: [], doc }
  const names = [...macArm64ArchiveNames(version, 'dmg'), ...macArm64ArchiveNames(version, 'zip')]
  const assets = []
  const seen = new Set()
  for (const name of names) {
    if (seen.has(name)) continue
    seen.add(name)
    const entry = ymlFileEntry(doc, name)
    const url = entry ? feedAssetUrl(feedUrl, name) : null
    if (!entry || !url) continue
    assets.push({ name, url, size: entry.size })
  }
  return { version, assets, doc }
}
