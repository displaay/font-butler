import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import { Readable, Writable } from 'node:stream'
import nodeFs from 'node:fs'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { releaseFeedOverrideFailures, updateFeedFailures } from '../scripts/assert-notarized-mac-release.mjs'
import { rewriteMacUpdateFeed } from '../scripts/mac-dmg-staple.mjs'
import { rawFs } from './raw-fs.mjs'
import { isNewerVersion as sharedIsNewerVersion } from '../shared/app-update.ts'
import {
  APP_UPDATE_FEED_ENV,
  APP_UPDATE_FEED_URL,
  DEVELOPER_ID_TEAM,
  MAX_FEED_BYTES,
  buildMacSwapScript,
  createAppUpdateInstaller,
  createMainAppUpdateChecker,
  detectAppUpdateRuntime,
  downloadVerifiedFile,
  findUpdateAppBundle,
  cleanupOpenedUpdateDmgs,
  isAllowedUpdateRequest,
  isNewerVersion,
  isUpdateDmgMounted,
  macArm64ArchiveName,
  nodeManualFetch,
  normalizeSha512Base64,
  normalizeTestFeedUrl,
  parseAppUpdateFeedJson,
  parseLatestMacYml,
  readAppTestFeedMarker,
  readAsarFile,
  readBundleShortVersion,
  rememberOpenedDmg,
  resolveUpdateFeedUrl,
  safeManifestAssetName,
  selectInstallEntryFromFeed,
  selectInstallMode,
  unpackZipArchive,
  updateDownloadHeaders,
  verifyDownloadedDeveloperIdApp,
} from './app-update-install.mjs'

const TEAM = DEVELOPER_ID_TEAM

function createArm64Installer(deps) {
  return createAppUpdateInstaller({ arch: 'arm64', ...deps })
}

function sha512(bytes) {
  return createHash('sha512').update(bytes).digest('base64')
}

function headerMap(map = {}) {
  const lower = new Map(Object.entries(map).map(([key, value]) => [key.toLowerCase(), value]))
  return { get: (name) => lower.get(String(name).toLowerCase()) ?? null }
}

function httpResponse({ status = 200, location, body = Buffer.alloc(0), contentLength } = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body)
  const headers = {}
  if (location) headers.location = location
  if (contentLength !== undefined) headers['content-length'] = String(contentLength)
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: headerMap(headers),
    bodyBuffer: buf,
    text: async () => buf.toString('utf8'),
  }
}

function yml(version, files) {
  const lines = [`version: ${version}`, 'files:']
  for (const file of files) {
    lines.push(`  - url: ${file.name}`, `    sha512: ${file.sha512}`, `    size: ${file.size}`)
  }
  return `${lines.join('\n')}\n`
}

function feedJsonText(version, files, { releaseNotes = null, htmlUrl } = {}) {
  const tag = `v${version}`
  const base = `https://github.com/displaay/font-butler/releases/download/${tag}`
  const arm64 = {}
  for (const file of files) {
    const kind = file.name.endsWith('.zip') ? 'zip' : file.name.endsWith('.dmg') ? 'dmg' : null
    if (!kind) continue
    arm64[kind] = {
      name: file.name,
      url: file.url ?? `${base}/${file.name}`,
      sha512: file.sha512,
      size: file.size,
    }
  }
  return JSON.stringify({
    version,
    releaseName: `Cuttler ${version}`,
    releaseNotes,
    htmlUrl: htmlUrl ?? `https://github.com/displaay/font-butler/releases/tag/${tag}`,
    releaseDate: '2026-09-08T12:00:00Z',
    files: { arm64 },
  })
}

function feedJsonFromYml(ymlText, baseUrl) {
  const parsed = parseLatestMacYml(ymlText)
  const cleanBase = baseUrl ? String(baseUrl).replace(/\/+$/, '') : null
  return feedJsonText(
    parsed.version,
    parsed.files.map((entry) => {
      const name = path.basename(entry.url)
      return {
        name,
        ...(cleanBase ? { url: `${cleanBase}/${name}` } : {}),
        sha512: entry.sha512,
        size: entry.size,
      }
    }),
  )
}

function infoPlist(version) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleShortVersionString</key>
  <string>${version}</string>
</dict></plist>
`
}

function writeUpdateApp(dest, version) {
  const contents = path.join(dest, 'Font Buttler.app', 'Contents')
  mkdirSync(contents, { recursive: true })
  writeFileSync(path.join(contents, 'Info.plist'), infoPlist(version))
}

async function writeUpdatePackageJson(dest, pkg) {
  const src = path.join(dest, 'asar-src')
  mkdirSync(src, { recursive: true })
  writeFileSync(path.join(src, 'package.json'), JSON.stringify(pkg))
  const resources = path.join(dest, 'Font Buttler.app', 'Contents', 'Resources')
  mkdirSync(resources, { recursive: true })
  const asar = await import('@electron/asar')
  await asar.createPackage(src, path.join(resources, 'app.asar'))
}

function signedRuntime(extra = {}) {
  return {
    packaged: true,
    developerId: true,
    teamId: TEAM,
    adhoc: false,
    signatureUnreadable: false,
    translocated: false,
    readOnly: false,
    bundleWritable: true,
    appPath: '/Applications/Font Buttler.app',
    ...extra,
  }
}

test('install mode follows the running signature, not the version', () => {
  assert.equal(selectInstallMode(signedRuntime()), 'inplace')
  assert.equal(selectInstallMode(signedRuntime({ packaged: false })), 'dmg')
  assert.equal(selectInstallMode(signedRuntime({ developerId: false, adhoc: true })), 'dmg')
  assert.equal(selectInstallMode(signedRuntime({ developerId: false, teamId: null })), 'dmg')
  assert.equal(selectInstallMode(signedRuntime({ teamId: 'OTHERTEAM1' })), 'dmg')
  assert.equal(
    selectInstallMode(signedRuntime({ translocated: true, appPath: '/private/var/folders/x/T/AppTranslocation/ABC/d/Font Buttler.app' })),
    'dmg',
  )
  assert.equal(selectInstallMode(signedRuntime({ readOnly: true })), 'dmg')
  assert.equal(selectInstallMode(signedRuntime({ bundleWritable: false })), 'dmg')
  assert.equal(selectInstallMode(undefined), 'dmg')
})

test('redirect policy allowlists GitHub release-asset hosts and checks every hop', () => {
  // Observed with curl -sI on a public release asset (electron v32.0.0 darwin arm64 zip):
  // HTTP 302 from github.com/.../releases/download/... to
  // https://release-assets.githubusercontent.com/github-production-release-asset/<id>/<uuid>?sp=r&sv=2018-11-09&...
  // Older assets redirected to objects.githubusercontent.com instead.
  const first = 'https://github.com/displaay/font-butler/releases/download/v0.3.9/Font-Buttler-0.3.9-arm64.dmg'
  const releaseAssets =
    'https://release-assets.githubusercontent.com/github-production-release-asset/1/abc?sp=r&sv=2018-11-09&sr=b'
  const objects =
    'https://objects.githubusercontent.com/github-production-release-asset-2e65be/1/abc?X-Amz-Algorithm=AWS4-HMAC-SHA256'
  assert.equal(isAllowedUpdateRequest(first, { hop: 0 }), true)
  assert.equal(isAllowedUpdateRequest(releaseAssets, { hop: 1 }), true)
  assert.equal(isAllowedUpdateRequest(objects, { hop: 1 }), true)
  assert.equal(isAllowedUpdateRequest(releaseAssets, { hop: 0 }), false)
  assert.equal(isAllowedUpdateRequest('https://evil.example/Font-Buttler-0.3.9-arm64.dmg', { hop: 1 }), false)
  assert.equal(isAllowedUpdateRequest('http://github.com/displaay/font-butler/releases/download/v0.3.9/a.dmg', { hop: 0 }), false)
  assert.equal(isAllowedUpdateRequest('https://github.com/displaay/other/releases/download/v0.3.9/a.dmg', { hop: 1 }), false)
  assert.equal(
    isAllowedUpdateRequest('http://127.0.0.1:9/feed/Font-Buttler-0.3.9-arm64.dmg', {
      hop: 0,
      feedOrigin: 'http://127.0.0.1:9',
    }),
    true,
  )
  assert.equal(
    isAllowedUpdateRequest(releaseAssets, { hop: 1, feedOrigin: 'http://127.0.0.1:9' }),
    false,
  )
  const headers = updateDownloadHeaders()
  assert.equal(headers.Authorization, undefined)
  assert.equal('authorization' in headers, false)
})

test('a checksum mismatch deletes the download and does not open or install it', async () => {
  const version = '0.4.0'
  const bytes = Buffer.from('not-the-real-bytes')
  const published = Buffer.from('the-real-dmg-bytes')
  const manifest = feedJsonText(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(published), size: published.length },
  ])
  const opened = []
  const swaps = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-mismatch-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: { GITHUB_TOKEN: 'should-not-be-sent', FONT_BUTLER_GITHUB_TOKEN: 'also-not-sent' },
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async (file) => {
      opened.push(file)
      return ''
    },
    spawnSwap: (swap) => {
      swaps.push(swap)
    },
    fetch: async (_url, init) => {
      assert.equal(init?.headers?.Authorization, undefined)
      if (_url === APP_UPDATE_FEED_URL) return httpResponse({ body: manifest })
      return httpResponse({ body: bytes, contentLength: bytes.length })
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, false)
  assert.match(result.error, /checksum/)
  assert.deepEqual(opened, [])
  assert.deepEqual(swaps, [])
  assert.equal(existsSync(dir), false)
})

test('an early write-stream error stays an installer error and removes the temp file', async () => {
  const version = '0.4.2'
  const bytes = Buffer.from('dmg-bytes-that-never-land')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(bytes), size: bytes.length },
  ])
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-write-error-'))
  const dest = path.join(dir, macArm64ArchiveName(version, 'zip'))
  const removed = []
  const originalCreate = nodeFs.createWriteStream
  const originalRm = nodeFs.rmSync
  const unhandled = []
  const onException = (error) => {
    unhandled.push(error)
  }
  const onRejection = (error) => {
    unhandled.push(error)
  }
  nodeFs.createWriteStream = () => {
    const failure = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
    const out = new Writable({
      write(_chunk, _encoding, callback) {
        out.once('error', () => callback(failure))
      },
    })
    process.nextTick(() => {
      out.destroy(failure)
    })
    return out
  }
  nodeFs.rmSync = function rmSyncSpy(target, options) {
    removed.push(String(target))
    return originalRm.call(this, target, options)
  }
  process.on('uncaughtException', onException)
  process.on('unhandledRejection', onRejection)
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      return httpResponse({ body: bytes, contentLength: bytes.length })
    },
  })
  try {
    const result = await installer.start()
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(result.ok, false)
    assert.equal(result.error, 'There is not enough free disk space to install the update.')
    assert.equal(installer.status().phase, 'error')
    assert.equal(existsSync(dest), false)
    assert.equal(existsSync(dir), false)
    assert.equal(removed.includes(dest), true)
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('uncaughtException', onException)
    process.off('unhandledRejection', onRejection)
    nodeFs.createWriteStream = originalCreate
    nodeFs.rmSync = originalRm
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a mid-download write error with no drain pending returns an installer error', async () => {
  const version = '0.4.3'
  const bytes = Buffer.from('partial-download-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(bytes), size: bytes.length },
  ])
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-mid-write-'))
  const originalCreate = nodeFs.createWriteStream
  const unhandled = []
  const onException = (error) => {
    unhandled.push(error)
  }
  const onRejection = (error) => {
    unhandled.push(error)
  }
  nodeFs.createWriteStream = () => {
    const failure = Object.assign(new Error('EACCES: permission denied, write'), { code: 'EACCES' })
    const out = new Writable({
      highWaterMark: 1024 * 1024,
      write(_chunk, _encoding, callback) {
        callback()
        process.nextTick(() => {
          out.emit('error', failure)
        })
      },
    })
    return out
  }
  process.on('uncaughtException', onException)
  process.on('unhandledRejection', onRejection)
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      return httpResponse({ body: bytes, contentLength: bytes.length })
    },
  })
  try {
    const result = await installer.start()
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(result.ok, false)
    assert.equal(result.error, 'Cuttler does not have permission to write the update files.')
    assert.equal(result.ignored, undefined)
    assert.equal(installer.status().phase, 'error')
    const second = await installer.start()
    assert.equal(second.ignored, undefined)
    assert.equal(second.ok, false)
    assert.equal(installer.status().phase, 'error')
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('uncaughtException', onException)
    process.off('unhandledRejection', onRejection)
    nodeFs.createWriteStream = originalCreate
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a write error during a pending drain wait rejects and the next start downloads again', async () => {
  const version = '0.4.6'
  const bytes = Buffer.from('drain-wait-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(bytes), size: bytes.length },
  ])
  const zipName = macArm64ArchiveName(version, 'zip')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-drain-wait-'))
  const originalCreate = nodeFs.createWriteStream
  const streams = []
  const destroyed = []
  const cancelled = []
  let zipFetches = 0
  const partialStillThere = []
  const unhandled = []
  const onException = (error) => {
    unhandled.push(error)
  }
  const onRejection = (error) => {
    unhandled.push(error)
  }
  const failure = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
  nodeFs.createWriteStream = (file) => {
    const out = new Writable({ write() {} })
    out.write = () => {
      writeFileSync(file, 'partial')
      process.nextTick(() => out.destroy(failure))
      return false
    }
    streams.push(out)
    return out
  }
  process.on('uncaughtException', onException)
  process.on('unhandledRejection', onRejection)
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => {
      partialStillThere.push(existsSync(path.join(target, zipName)))
      rmSync(target, { recursive: true, force: true })
    },
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      zipFetches += 1
      const stream = Readable.from([bytes])
      const originalDestroy = stream.destroy
      stream.destroy = function destroy(...args) {
        destroyed.push(stream)
        return originalDestroy.apply(this, args)
      }
      return {
        ...httpResponse({ body: bytes, contentLength: bytes.length }),
        stream,
        body: {
          cancel() {
            cancelled.push(stream)
          },
        },
      }
    },
  })
  try {
    const result = await Promise.race([
      installer.start(),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('drain wait hung')), 1000)
      }),
    ])
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(result.ok, false)
    assert.equal(result.error, 'There is not enough free disk space to install the update.')
    assert.equal(result.ignored, undefined)
    assert.equal(installer.status().phase, 'error')
    assert.equal(installer.status().error, 'There is not enough free disk space to install the update.')
    assert.equal(existsSync(dir), false)
    assert.equal(partialStillThere[0], false)
    assert.equal(zipFetches, 1)
    assert.ok(destroyed.length >= 1)
    assert.equal(cancelled.length, 1)
    assert.equal(streams[0].listenerCount('drain'), 0)
    assert.equal(streams[0].listenerCount('close'), 0)
    assert.equal(streams[0].listenerCount('error') <= 1, true)
    assert.deepEqual(unhandled, [])

    const second = await Promise.race([
      installer.start(),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('second download hung')), 1000)
      }),
    ])
    assert.equal(second.ignored, undefined)
    assert.equal(second.ok, false)
    assert.equal(zipFetches, 2)
    assert.equal(partialStillThere[1], false)
    assert.equal(existsSync(dir), false)
  } finally {
    process.off('uncaughtException', onException)
    process.off('unhandledRejection', onRejection)
    nodeFs.createWriteStream = originalCreate
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a stream that errors after a successful write rejects before the next write', async () => {
  const version = '0.4.7'
  const bytes = Buffer.from('already-closed-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(bytes), size: bytes.length },
  ])
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-drain-closed-'))
  const originalCreate = nodeFs.createWriteStream
  const failure = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
  let writes = 0
  let releaseNext = null
  const unhandled = []
  const onException = (error) => {
    unhandled.push(error)
  }
  const onRejection = (error) => {
    unhandled.push(error)
  }
  nodeFs.createWriteStream = () => {
    const out = new Writable({ write() {} })
    out.write = () => {
      writes += 1
      if (writes === 1) {
        process.nextTick(() => {
          out.destroy(failure)
          releaseNext?.()
        })
        return true
      }
      return false
    }
    return out
  }
  process.on('uncaughtException', onException)
  process.on('unhandledRejection', onRejection)
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      const stream = new Readable({
        read() {
          if (this.started) return
          this.started = true
          this.push(bytes.subarray(0, 8))
          releaseNext = () => {
            this.push(bytes.subarray(8))
            this.push(null)
          }
        },
      })
      return {
        ...httpResponse({ body: bytes, contentLength: bytes.length }),
        stream,
      }
    },
  })
  try {
    const result = await Promise.race([
      installer.start(),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('drain wait hung')), 1000)
      }),
    ])
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(result.ok, false)
    assert.equal(result.error, 'There is not enough free disk space to install the update.')
    assert.equal(writes, 1)
    assert.equal(installer.status().phase, 'error')
    assert.equal(existsSync(dir), false)
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('uncaughtException', onException)
    process.off('unhandledRejection', onRejection)
    nodeFs.createWriteStream = originalCreate
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an evil redirect is refused before the body is saved', async () => {
  const version = '0.4.1'
  const published = Buffer.from('dmg-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(published), size: published.length },
  ])
  const seen = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-redirect-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime({ packaged: false }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async () => '',
    fetch: async (url) => {
      seen.push(url)
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      if (String(url).startsWith('https://github.com/')) {
        return httpResponse({ status: 302, location: 'https://evil.example/stolen.dmg' })
      }
      return httpResponse({ body: published })
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, false)
  assert.match(result.error, /Blocked update URL/)
  assert.equal(seen.some((url) => url.startsWith('https://evil.example/')), false)
  assert.equal(existsSync(dir), false)
})

test('a real release-asset redirect hop is followed only after the host is allowlisted', async () => {
  const version = '0.4.2'
  const published = Buffer.from('verified-dmg')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(Buffer.from('zip')), size: 3 },
  ])
  const cdn =
    'https://release-assets.githubusercontent.com/github-production-release-asset/9384267/abc?sp=r&sv=2018-11-09'
  const seen = []
  let opened = ''
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-cdn-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime({ packaged: false, developerId: false, teamId: null }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async (file) => {
      opened = file
      return ''
    },
    fetch: async (url) => {
      seen.push(url)
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      if (String(url).startsWith('https://github.com/')) {
        return httpResponse({ status: 302, location: cdn })
      }
      assert.equal(url, cdn)
      return httpResponse({ body: published, contentLength: published.length })
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'dmg')
  assert.equal(seen.at(-2)?.startsWith('https://github.com/displaay/font-butler/'), true)
  assert.equal(seen.at(-1), cdn)
  assert.match(opened, /Font-Buttler-0\.4\.2-arm64\.dmg$/)
  assert.equal(existsSync(opened), true)
  rmSync(path.dirname(opened), { recursive: true, force: true })
})

test('a second click is ignored while a download is in progress', async () => {
  const version = '0.4.3'
  const published = Buffer.from('dmg')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(published), size: published.length },
  ])
  let releaseDownload
  let assetFetches = 0
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime({ packaged: false }),
    makeTempDir: () => mkdtempSync(path.join(os.tmpdir(), 'font-butler-busy-')),
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async () => '',
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      assetFetches += 1
      await new Promise((resolve) => {
        releaseDownload = resolve
      })
      return httpResponse({ body: published, contentLength: published.length })
    },
  })
  const first = installer.start()
  const second = await installer.start()
  assert.equal(second.ignored, true)
  assert.equal(second.ok, false)
  for (let attempt = 0; attempt < 20 && !releaseDownload; attempt += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.equal(typeof releaseDownload, 'function')
  releaseDownload()
  const result = await first
  assert.equal(result.ok, true)
  assert.equal(assetFetches, 1)
  assert.equal(installer.status().phase, 'idle')
})

test('a second start while the disk image is opening returns that phase', async () => {
  const version = '0.4.31'
  const published = Buffer.from('dmg-opening')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
  ])
  let releaseOpen
  let markOpenCalled
  const openCalled = new Promise((resolve) => {
    markOpenCalled = resolve
  })
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-opening-'))
  const record = path.join(dir, 'opened.json')
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime({ packaged: false }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    rememberOpenedDmg: (entry) => rememberOpenedDmg(entry, record),
    openPath: () =>
      new Promise((resolve) => {
        releaseOpen = () => resolve('')
        markOpenCalled()
      }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      return httpResponse({ body: published, contentLength: published.length })
    },
  })
  const first = installer.start()
  await Promise.race([openCalled, first])
  assert.equal(installer.status().phase, 'opening')
  const second = await installer.start()
  assert.equal(second.ok, false)
  assert.equal(second.ignored, true)
  assert.equal(second.phase, 'opening')
  assert.equal(typeof releaseOpen, 'function')
  releaseOpen()
  const result = await first
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'dmg')
  assert.equal(installer.status().phase, 'idle')
  rmSync(dir, { recursive: true, force: true })
})

test('a signed packaged app installs the zip in place and an ad-hoc app opens the dmg', async () => {
  const version = '0.4.4'
  const zipBytes = Buffer.from('zip-bytes')
  const dmgBytes = Buffer.from('dmg-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(dmgBytes), size: dmgBytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])

  async function run(runtime) {
    const swaps = []
    const opened = []
    const downloaded = []
    let verified = 0
    const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-mode-'))
    const installer = createArm64Installer({
    currentVersion: '0.0.0',
      env: { GITHUB_TOKEN: 'nope' },
      probeRuntime: () => runtime,
      makeTempDir: () => dir,
      removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
      unzip: async (_zip, dest) => {
        writeFileSync(path.join(dest, 'readme.txt'), 'unpacked')
        writeUpdateApp(dest, `v${version}`)
        await writeUpdatePackageJson(dest, { name: 'font-butler', version })
      },
      verifyDownloadedApp: async () => {
        verified += 1
        return { ok: true }
      },
      openPath: async (file) => {
        opened.push(file)
        return ''
      },
      spawnSwap: (swap) => swaps.push(swap),
      quit: () => {},
      pid: 4242,
      fetch: async (url, init) => {
        assert.equal(init?.headers?.Authorization, undefined)
        downloaded.push(url)
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        const name = String(url).split('/').at(-1)
        const body = name?.endsWith('.zip') ? zipBytes : dmgBytes
        return httpResponse({ body, contentLength: body.length })
      },
    })
    const result = await installer.start()
    return { result, swaps, opened, downloaded, verified, dir }
  }

  const inplace = await run(signedRuntime())
  assert.equal(inplace.result.mode, 'inplace')
  assert.equal(inplace.verified, 1)
  assert.equal(inplace.swaps.length, 1)
  assert.equal(inplace.swaps[0].scriptPath, path.join(inplace.dir, 'swap.sh'))
  assert.equal(existsSync(inplace.dir), true)
  assert.match(inplace.swaps[0].script, /mv .*Font Buttler\.app/)
  assert.match(inplace.swaps[0].script, /font-butler-previous/)
  assert.equal(inplace.opened.length, 0)
  assert.equal(inplace.downloaded.some((url) => url.endsWith('/Font-Buttler-0.4.4-arm64.zip')), true)
  assert.equal(inplace.downloaded.some((url) => url.includes('0.4.40')), false)
  assert.equal(inplace.downloaded.some((url) => url.includes('x64')), false)
  rmSync(inplace.dir, { recursive: true, force: true })

  const adhoc = await run(signedRuntime({ developerId: false, adhoc: true, teamId: null }))
  assert.equal(adhoc.result.mode, 'dmg')
  assert.equal(adhoc.swaps.length, 0)
  assert.equal(adhoc.verified, 0)
  assert.equal(adhoc.opened.length, 1)
  assert.match(adhoc.opened[0], /Font-Buttler-0\.4\.4-arm64\.dmg$/)
  rmSync(path.dirname(adhoc.opened[0]), { recursive: true, force: true })
})

test('a swap script is created only inside the update temp dir and an existing path fails closed', async () => {
  const version = '0.4.9'
  const zipBytes = Buffer.from('swap-script-zip')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(zipBytes), size: zipBytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const outside = mkdtempSync(path.join(os.tmpdir(), 'font-butler-swap-sentinel-'))
  const oldSentinel = path.join(outside, 'old-sentinel')
  const newSentinel = path.join(outside, 'new-sentinel')
  writeFileSync(oldSentinel, 'old-sentinel')
  writeFileSync(newSentinel, 'new-sentinel')
  const oldPath = path.join(os.tmpdir(), `font-butler-swap-${process.pid}.sh`)
  const roots = []
  const source = readFileSync(new URL('./app-update-install.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /font-butler-swap-\$\{/)

  async function attempt(plant) {
    const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-swap-root-'))
    roots.push(root)
    const dir = path.join(root, 'download')
    const current = path.join(root, 'running.app')
    mkdirSync(dir)
    mkdirSync(current)
    writeFileSync(path.join(current, 'marker'), 'original')
    plant(dir)
    let quit = false
    let planted = null
    const installer = createArm64Installer({
      currentVersion: '0.0.0',
      env: {},
      probeRuntime: () => signedRuntime({ appPath: current }),
      makeTempDir: () => dir,
      removeTemp: (target) => {
        const scriptFile = path.join(target, 'swap.sh')
        planted = {
          link: lstatSync(scriptFile).isSymbolicLink(),
          body: readFileSync(scriptFile, 'utf8'),
        }
        rmSync(target, { recursive: true, force: true })
      },
      unzip: async (_zip, dest) => {
        writeUpdateApp(dest, version)
        await writeUpdatePackageJson(dest, { name: 'font-butler', version })
      },
      verifyDownloadedApp: async () => ({ ok: true }),
      quit: () => {
        quit = true
      },
      pid: 4242,
      fetch: async (url) => {
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      },
    })
    const result = await installer.start()
    return { result, quit, planted, current }
  }

  try {
    const asFile = await attempt((dir) => {
      writeFileSync(oldPath, 'old-file')
      writeFileSync(path.join(dir, 'swap.sh'), 'new-file')
    })
    assert.equal(asFile.result.ok, false)
    assert.equal(typeof asFile.result.error, 'string')
    assert.equal(asFile.result.error.length > 0, true)
    assert.equal(asFile.quit, false)
    assert.equal(asFile.planted.link, false)
    assert.equal(asFile.planted.body, 'new-file')
    assert.equal(lstatSync(oldPath).isSymbolicLink(), false)
    assert.equal(readFileSync(oldPath, 'utf8'), 'old-file')
    assert.equal(readFileSync(path.join(asFile.current, 'marker'), 'utf8'), 'original')

    rmSync(oldPath, { force: true })
    const asLink = await attempt((dir) => {
      symlinkSync(oldSentinel, oldPath)
      symlinkSync(newSentinel, path.join(dir, 'swap.sh'))
    })
    assert.equal(asLink.result.ok, false)
    assert.equal(typeof asLink.result.error, 'string')
    assert.equal(asLink.quit, false)
    assert.equal(asLink.planted.link, true)
    assert.equal(asLink.planted.body, 'new-sentinel')
    assert.equal(lstatSync(oldPath).isSymbolicLink(), true)
    assert.equal(readFileSync(oldSentinel, 'utf8'), 'old-sentinel')
    assert.equal(readFileSync(newSentinel, 'utf8'), 'new-sentinel')
    assert.equal(readFileSync(path.join(asLink.current, 'marker'), 'utf8'), 'original')
  } finally {
    for (const root of roots) rmSync(root, { recursive: true, force: true })
    rmSync(oldPath, { force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('a failed signature check does not swap the running app', async () => {
  const version = '0.4.5'
  const zipBytes = Buffer.from('zip-bytes')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(zipBytes), size: zipBytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const swaps = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-sig-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      const { mkdirSync } = await import('node:fs')
      mkdirSync(path.join(dest, 'Font Buttler.app'))
    },
    verifyDownloadedApp: async () => ({ ok: false, reason: 'The downloaded app has no notarization staple.' }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {
      throw new Error('quit should not run')
    },
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, false)
  assert.match(result.error, /staple/)
  assert.deepEqual(swaps, [])
  assert.equal(existsSync(dir), false)
})

test('a signed zip whose bundle version is not the feed version is not installed', async () => {
  const version = '0.4.8'
  const stale = '0.3.0'
  const zipBytes = Buffer.from('stale-zip')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(zipBytes), size: zipBytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const swaps = []
  const phases = []
  let quit = false
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-stale-'))
  const dir = path.join(root, 'download')
  const current = path.join(root, 'running.app')
  mkdirSync(dir)
  mkdirSync(current)
  const installer = createArm64Installer({
    currentVersion: '0.4.0',
    env: {},
    probeRuntime: () => signedRuntime({ appPath: current }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, stale)
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {
      quit = true
    },
    onProgress: (payload) => phases.push(payload.phase),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, false)
  assert.match(result.error, new RegExp(`The downloaded app is ${stale}, not ${version}`))
  assert.deepEqual(swaps, [])
  assert.equal(quit, false)
  assert.equal(phases.includes('installing'), false)
  assert.equal(existsSync(current), true)
  assert.equal(existsSync(dir), false)
  assert.equal(installer.status().phase, 'error')
  rmSync(root, { recursive: true, force: true })
})

test('a temp directory failure leaves the installer idle so the next start is not ignored', async () => {
  let created = 0
  const removed = []
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => {
      created += 1
      if (created === 1) throw new Error('temp directory could not be created')
      return mkdtempSync(path.join(os.tmpdir(), 'font-butler-retry-'))
    },
    removeTemp: (target) => {
      removed.push(target)
      rmSync(target, { recursive: true, force: true })
    },
    fetch: async () => {
      throw new Error('feed unavailable')
    },
  })
  const first = await installer.start()
  assert.equal(first.ok, false)
  assert.equal(first.ignored, undefined)
  assert.match(first.error, /temp directory could not be created/)
  assert.deepEqual(installer.status(), { phase: 'idle' })
  assert.deepEqual(removed, [])
  const second = await installer.start()
  assert.equal(second.ignored, undefined)
  assert.equal(second.ok, false)
  assert.match(second.error, /feed unavailable/)
  assert.equal(created, 2)
  assert.equal(installer.status().phase, 'error')
  assert.equal(removed.length, 1)
})

test('readBundleShortVersion reads CFBundleShortVersionString and converts a binary plist', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-plist-'))
  const app = path.join(root, 'Font Buttler.app')
  const plistPath = path.join(app, 'Contents', 'Info.plist')
  mkdirSync(path.dirname(plistPath), { recursive: true })
  writeFileSync(plistPath, infoPlist('0.4.4'))
  assert.equal(readBundleShortVersion(app), '0.4.4')
  writeFileSync(plistPath, Buffer.concat([Buffer.from('bplist00'), Buffer.from([0])]))
  assert.equal(
    readBundleShortVersion(app, () => ({ status: 0, stdout: infoPlist('0.9.1') })),
    '0.9.1',
  )
  assert.throws(
    () => readBundleShortVersion(app, () => ({ status: 1, stdout: '' })),
    /could not be read/,
  )
  rmSync(root, { recursive: true, force: true })
})

test('the updater recognises a renamed Font Buttler Test app', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-test-app-'))
  try {
    const app = path.join(root, 'Font Buttler Test.app')
    const exe = path.join(app, 'Contents', 'MacOS', 'Font Buttler Test')
    mkdirSync(path.dirname(exe), { recursive: true })
    writeFileSync(exe, '')
    const runtime = detectAppUpdateRuntime(exe, () => ({ status: 1, stdout: '', stderr: '' }))
    assert.equal(runtime.packaged, true)
    assert.equal(runtime.appPath, app)

    const other = path.join(root, 'Other.app', 'Contents', 'MacOS', 'Other')
    mkdirSync(path.dirname(other), { recursive: true })
    writeFileSync(other, '')
    assert.equal(detectAppUpdateRuntime(other, () => ({ status: 0, stdout: '', stderr: '' })).packaged, false)

    const direct = path.join(root, 'unpacked')
    mkdirSync(path.join(direct, 'Font Buttler Test.app'), { recursive: true })
    assert.equal(findUpdateAppBundle(direct), path.join(direct, 'Font Buttler Test.app'))
    const nestedRoot = path.join(root, 'nested')
    const nested = path.join(nestedRoot, 'payload', 'Font Buttler Test.app')
    mkdirSync(nested, { recursive: true })
    assert.equal(findUpdateAppBundle(nestedRoot), nested)
    mkdirSync(path.join(direct, 'Cuttler.app'), { recursive: true })
    assert.equal(findUpdateAppBundle(direct), path.join(direct, 'Cuttler.app'))
    mkdirSync(path.join(direct, 'Font Buttler.app'), { recursive: true })
    assert.equal(findUpdateAppBundle(direct), path.join(direct, 'Cuttler.app'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the swap script restores the previous app if the new bundle cannot be moved', () => {
  const script = buildMacSwapScript({
    pid: 50,
    currentApp: '/Applications/Cuttler.app',
    nextApp: '/tmp/next/Cuttler.app',
    installApp: '/Applications/Cuttler.app',
    tempDir: '/tmp/font-butler-update',
    scriptPath: '/tmp/font-butler-swap.sh',
  })
  assert.match(script, /mv '\/tmp\/next\/Cuttler.app' '\/Applications\/Cuttler.app'/)
  assert.match(script, /mv '\/Applications\/Cuttler.app.font-butler-previous' '\/Applications\/Cuttler.app'/)
  assert.match(script, /open '\/Applications\/Cuttler.app'/)
  assert.match(script, /trap 'reopen_original; exit 1' ERR/)
  const reopen = script.slice(script.indexOf('reopen_original() {'), script.indexOf("trap 'reopen_original"))
  const removePartial = reopen.indexOf("rm -rf '/Applications/Cuttler.app'")
  const restoreBackup = reopen.indexOf(
    "mv '/Applications/Cuttler.app.font-butler-previous' '/Applications/Cuttler.app'",
  )
  assert.ok(removePartial !== -1 && restoreBackup > removePartial)
  assert.match(
    reopen,
    /"\$moved" -eq 1 && -d '\/Applications\/Cuttler.app.font-butler-previous'/,
  )
  assert.match(script, /if ! mv '\/tmp\/next\/Cuttler.app' '\/Applications\/Cuttler.app'; then\n  reopen_original/)
  assert.throws(() => buildMacSwapScript({ pid: 0, currentApp: '/a', nextApp: '/b', tempDir: '/t', scriptPath: '/s' }))
})

test('a marked swap relaunches with open -n and an unmarked swap keeps plain open', () => {
  const args = {
    pid: 50,
    currentApp: '/Applications/Font Buttler Test/Font Buttler.app',
    nextApp: '/tmp/next/Font Buttler.app',
    tempDir: '/tmp/font-butler-update',
    scriptPath: '/tmp/font-butler-swap.sh',
  }
  const openLines = (script) =>
    script
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('open '))
  const marked = buildMacSwapScript({ ...args, testFeedBuild: true })
  const unmarked = buildMacSwapScript(args)
  const quoted = "'/Applications/Font Buttler Test/Font Buttler.app'"
  assert.deepEqual(openLines(marked), [`open -n ${quoted} || true`, `open -n ${quoted}`])
  assert.deepEqual(openLines(unmarked), [`open ${quoted} || true`, `open ${quoted}`])
  assert.equal(marked.includes('open -n'), true)
  assert.equal(unmarked.includes('open -n'), false)
  const markedRestore = marked.slice(marked.indexOf('reopen_original() {'), marked.indexOf("trap 'reopen_original"))
  const unmarkedRestore = unmarked.slice(unmarked.indexOf('reopen_original() {'), unmarked.indexOf("trap 'reopen_original"))
  assert.match(markedRestore, /open -n /)
  assert.doesNotMatch(unmarkedRestore, /open -n /)
  assert.match(marked, /open -n '[^']+'\nmoved=0\n/)
  assert.match(unmarked, /open '[^']+'\nmoved=0\n/)
  assert.doesNotMatch(unmarked, /open -n /)
})

function runSwapFailure(fail, { testFeedBuild = false } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-swap-'))
  const bin = path.join(root, 'bin')
  const current = path.join(root, 'Font Buttler.app')
  const next = path.join(root, 'next.app')
  const tempDir = path.join(root, 'temp')
  mkdirSync(bin)
  mkdirSync(current)
  mkdirSync(next)
  mkdirSync(tempDir)
  writeFileSync(path.join(current, 'marker'), 'original')
  writeFileSync(path.join(next, 'marker'), 'new')
  const backup = `${current}.font-butler-previous`
  const before = statSync(current)
  const markerBefore = statSync(path.join(current, 'marker'))
  const openLog = path.join(root, 'opened')
  writeFileSync(
    path.join(bin, 'mv'),
    `#!/bin/bash
if [[ ${JSON.stringify(fail)} == "aside" && "$1" == ${JSON.stringify(current)} && "$2" == ${JSON.stringify(backup)} ]]; then
  exit 1
fi
if [[ "$1" == ${JSON.stringify(next)} ]]; then
  if [[ ${JSON.stringify(fail)} == "mv" ]]; then
    exit 1
  fi
  if [[ ${JSON.stringify(fail)} == "partial" ]]; then
    mkdir -p "$2"
    printf 'partial\\n' > "$2/marker"
    exit 1
  fi
fi
exec /bin/mv "$@"
`,
  )
  writeFileSync(
    path.join(bin, 'rm'),
    `#!/bin/bash
if [[ ${JSON.stringify(fail)} == "rm" ]]; then
  exit 1
fi
exec /bin/rm "$@"
`,
  )
  writeFileSync(
    path.join(bin, 'open'),
    `#!/bin/bash
target="$1"
if [[ "$1" == "-n" ]]; then
  target="$2"
fi
marker=""
if [[ -f "$target/marker" ]]; then
  marker=$(cat "$target/marker")
fi
if [[ ${JSON.stringify(fail)} == "open" && "$marker" == "new" ]]; then
  exit 1
fi
printf '%s\\n' "$target" >> ${JSON.stringify(openLog)}
`,
  )
  for (const name of ['mv', 'rm', 'open']) chmodSync(path.join(bin, name), 0o755)
  const dead = spawnSync('/bin/bash', ['-c', 'echo $$'], { encoding: 'utf8' })
  const pid = Number(dead.stdout.trim())
  const scriptPath = path.join(root, 'swap.sh')
  writeFileSync(
    scriptPath,
    buildMacSwapScript({ pid, currentApp: current, nextApp: next, tempDir, scriptPath, testFeedBuild }),
    { mode: 0o700 },
  )
  const result = spawnSync('/bin/bash', [scriptPath], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
  })
  const opened = existsSync(openLog) ? readFileSync(openLog, 'utf8').trim().split('\n') : []
  const markerPath = path.join(current, 'marker')
  const marker = existsSync(markerPath) ? readFileSync(markerPath, 'utf8') : ''
  return {
    result,
    opened,
    marker,
    current,
    root,
    before,
    markerBefore,
    after: existsSync(current) ? statSync(current) : null,
    markerAfter: existsSync(markerPath) ? statSync(markerPath) : null,
  }
}

test('a failing mv or rm reopens the original app', () => {
  const moved = runSwapFailure('mv')
  try {
    assert.notEqual(moved.result.status, 0)
    assert.equal(moved.marker, 'original')
    assert.deepEqual(moved.opened, [moved.current])
  } finally {
    rmSync(moved.root, { recursive: true, force: true })
  }
  const removed = runSwapFailure('rm')
  try {
    assert.notEqual(removed.result.status, 0)
    assert.equal(removed.marker, 'original')
    assert.deepEqual(removed.opened, [removed.current])
    assert.equal(existsSync(`${removed.current}.font-butler-previous`), false)
  } finally {
    rmSync(removed.root, { recursive: true, force: true })
  }
})

test('a failing final open restores and reopens the original bundle', () => {
  for (const testFeedBuild of [false, true]) {
    const failed = runSwapFailure('open', { testFeedBuild })
    try {
      assert.notEqual(failed.result.status, 0, failed.result.stderr)
      assert.equal(failed.marker, 'original')
      assert.deepEqual(failed.opened, [failed.current])
      assert.equal(existsSync(`${failed.current}.font-butler-previous`), false)
    } finally {
      rmSync(failed.root, { recursive: true, force: true })
    }
  }
})

test('a failed move aside leaves the original bundle untouched', () => {
  const aside = runSwapFailure('aside')
  try {
    assert.notEqual(aside.result.status, 0)
    assert.equal(aside.marker, 'original')
    assert.equal(aside.after?.ino, aside.before.ino)
    assert.equal(aside.markerAfter?.ino, aside.markerBefore.ino)
    assert.equal(existsSync(`${aside.current}.font-butler-previous`), false)
    assert.deepEqual(aside.opened, [aside.current])
  } finally {
    rmSync(aside.root, { recursive: true, force: true })
  }
})

test('rollback removes a partial destination before restoring the backup', () => {
  const partial = runSwapFailure('partial')
  try {
    assert.notEqual(partial.result.status, 0)
    assert.equal(partial.marker, 'original')
    assert.deepEqual(partial.opened, [partial.current])
    assert.equal(existsSync(`${partial.current}.font-butler-previous`), false)
    assert.equal(
      existsSync(path.join(partial.current, `${path.basename(partial.current)}.font-butler-previous`)),
      false,
    )
  } finally {
    rmSync(partial.root, { recursive: true, force: true })
  }
})

test('an equal or older release is not downloaded', async () => {
  const version = '0.4.8'
  const bytes = Buffer.from('should-not-download')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
  ])
  for (const currentVersion of [version, '0.4.9']) {
    const fetched = []
    const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-older-'))
    const installer = createArm64Installer({
      currentVersion,
      env: {},
      probeRuntime: () => signedRuntime({ packaged: false }),
      makeTempDir: () => dir,
      removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
      openPath: async () => {
        throw new Error('open should not run')
      },
      fetch: async (url) => {
        fetched.push(String(url))
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        return httpResponse({ body: bytes, contentLength: bytes.length })
      },
    })
    const result = await installer.start()
    assert.equal(result.ok, false)
    assert.match(result.error, /will not install/)
    assert.equal(fetched.some((url) => url.endsWith('.dmg') || url.endsWith('.zip')), false)
    assert.equal(existsSync(dir), false)
  }
  assert.equal(isNewerVersion('0.3.9', '0.3.9'), false)
  assert.equal(isNewerVersion('0.3.8', '0.3.9'), false)
  assert.equal(isNewerVersion('0.3.9', '0.3.8'), true)
  assert.equal(isNewerVersion('0.3.9', '0.3.8'), sharedIsNewerVersion('0.3.9', '0.3.8'))
  assert.equal(isNewerVersion('1.0.0-beta', '1.0.0'), sharedIsNewerVersion('1.0.0-beta', '1.0.0'))
})

test('download progress is reported only when the whole-number percent changes', async () => {
  const version = '0.4.9'
  const size = 1000
  const bytes = Buffer.alloc(size, 1)
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size },
  ])
  const progress = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-percent-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: {},
    probeRuntime: () => signedRuntime({ packaged: false }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    isDmgMounted: async () => false,
    openPath: async () => '',
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      const chunks = [bytes.subarray(0, 1), bytes.subarray(1, 2), bytes.subarray(2, 12), bytes.subarray(12)]
      return {
        status: 200,
        ok: true,
        headers: headerMap({ 'content-length': String(size) }),
        stream: (async function* () {
          for (const chunk of chunks) yield chunk
        })(),
      }
    },
    onProgress: (payload) => progress.push(payload),
  })
  const result = await installer.start()
  assert.equal(result.ok, true)
  assert.deepEqual(
    progress.filter((payload) => payload.phase === 'downloading').map((payload) => payload.percent),
    [0, 1, 100],
  )
})

test('opening a DMG does not delete it', async () => {
  const version = '0.5.0'
  const bytes = Buffer.from('dmg-bytes-ok')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
  ])
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dmg-record-'))
  const record = path.join(recordDir, 'opened-dmgs.json')
  let opened = ''
  try {
    const result = await createArm64Installer({
      currentVersion: '0.0.0',
      env: {},
      probeRuntime: () => signedRuntime({ packaged: false }),
      makeTempDir: () => tempDir,
      removeTemp: () => {
        throw new Error('the DMG must stay on disk after openPath')
      },
      rememberOpenedDmg: (entry) => rememberOpenedDmg(entry, record),
      openPath: async (file) => {
        opened = file
        return ''
      },
      fetch: async (url) => {
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        return httpResponse({ body: bytes, contentLength: bytes.length })
      },
    }).start()
    assert.equal(result.ok, true)
    assert.equal(existsSync(opened), true)
    assert.equal(existsSync(tempDir), true)
    const saved = JSON.parse(readFileSync(record, 'utf8'))
    assert.deepEqual(saved, [{ dir: path.basename(tempDir), dmg: path.basename(opened) }])
    assert.equal(JSON.stringify(saved).includes('/'), false)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('the next launch deletes an opened DMG that is not mounted', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmg = path.join(tempDir, 'Font-Buttler-0.3.9-arm64.dmg')
  writeFileSync(dmg, 'left-behind')
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dmg-unmounted-record-'))
  const record = path.join(recordDir, 'opened-dmgs.json')
  rememberOpenedDmg({ dmg, tempDir }, record)
  try {
    assert.equal(
      isUpdateDmgMounted(path.join(tempDir, 'missing.dmg'), () => ({
        status: 0,
        stdout: 'image-path: /tmp/missing.dmg\n',
        stderr: '',
      })),
      false,
    )
    const still = cleanupOpenedUpdateDmgs({
      recordFile: record,
      isMounted: (file) =>
        isUpdateDmgMounted(file, () => ({ status: 0, stdout: 'image-path: /other/disk.dmg\n', stderr: '' })),
    })
    assert.deepEqual(still, [])
    assert.equal(existsSync(dmg), false)
    assert.equal(existsSync(tempDir), false)
    assert.equal(existsSync(record), false)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('opened DMG cleanup rejects planted names with .., slashes, or an absolute path', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmgName = 'Font-Buttler.dmg'
  const dmg = path.join(tempDir, dmgName)
  const keep = path.join(tempDir, 'keep.txt')
  writeFileSync(dmg, 'keep-dmg')
  writeFileSync(keep, 'keep-dir')
  const base = path.basename(tempDir)
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-name-record-'))
  const record = path.join(recordDir, 'opened-update-dmgs.json')
  const attacks = [
    { dir: '..', dmg: dmgName },
    { dir: `../${base}`, dmg: dmgName },
    { dir: `${base}/..`, dmg: dmgName },
    { dir: `font-butler-update-foo/bar`, dmg: dmgName },
    { dir: tempDir, dmg: dmgName },
    { dir: base, dmg: dmg },
    { dir: base, dmg: `../${dmgName}` },
    { dir: `font-butler-update-\0hidden`, dmg: dmgName },
  ]
  try {
    for (const entry of attacks) {
      writeFileSync(record, JSON.stringify([entry]))
      const still = cleanupOpenedUpdateDmgs({ recordFile: record, isMounted: () => false })
      assert.deepEqual(still, [])
      assert.equal(readFileSync(keep, 'utf8'), 'keep-dir')
      assert.equal(readFileSync(dmg, 'utf8'), 'keep-dmg')
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('opened DMG cleanup does not delete through a symlink temp dir', () => {
  const realDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-target-'))
  const link = path.join(os.tmpdir(), `font-butler-update-link-${process.pid}-${Date.now()}`)
  symlinkSync(realDir, link)
  const dmgName = 'Font-Buttler.dmg'
  const dmg = path.join(realDir, dmgName)
  const keep = path.join(realDir, 'keep.txt')
  writeFileSync(dmg, 'keep-dmg')
  writeFileSync(keep, 'keep-dir')
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-link-record-'))
  const record = path.join(recordDir, 'opened-update-dmgs.json')
  writeFileSync(record, JSON.stringify([{ dir: path.basename(link), dmg: dmgName }]))
  try {
    cleanupOpenedUpdateDmgs({ recordFile: record, isMounted: () => false })
    assert.equal(lstatSync(link).isSymbolicLink(), true)
    assert.equal(existsSync(realDir), true)
    assert.equal(readFileSync(keep, 'utf8'), 'keep-dir')
    assert.equal(readFileSync(dmg, 'utf8'), 'keep-dmg')
  } finally {
    rmSync(link, { force: true })
    rmSync(realDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('opened DMG cleanup does not delete a temp dir with the wrong prefix', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-not-update-'))
  const dmgName = 'Font-Buttler.dmg'
  const dmg = path.join(tempDir, dmgName)
  writeFileSync(dmg, 'keep-dmg')
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-prefix-record-'))
  const record = path.join(recordDir, 'opened-update-dmgs.json')
  writeFileSync(record, JSON.stringify([{ dir: path.basename(tempDir), dmg: dmgName }]))
  try {
    cleanupOpenedUpdateDmgs({ recordFile: record, isMounted: () => false })
    assert.equal(existsSync(tempDir), true)
    assert.equal(readFileSync(dmg, 'utf8'), 'keep-dmg')
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('opened DMG cleanup does not delete a folder owned by a different uid', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmgName = 'Font-Buttler.dmg'
  const dmg = path.join(tempDir, dmgName)
  writeFileSync(dmg, 'keep-dmg')
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-uid-record-'))
  const record = path.join(recordDir, 'opened-update-dmgs.json')
  writeFileSync(record, JSON.stringify([{ dir: path.basename(tempDir), dmg: dmgName }]))
  const owner = lstatSync(tempDir).uid
  try {
    cleanupOpenedUpdateDmgs({
      recordFile: record,
      isMounted: () => false,
      getuid: () => owner + 1,
    })
    assert.equal(existsSync(tempDir), true)
    assert.equal(readFileSync(dmg, 'utf8'), 'keep-dmg')
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('opened DMG cleanup does nothing when no record path is provided', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmg = path.join(tempDir, 'Font-Buttler.dmg')
  writeFileSync(dmg, 'keep-dmg')
  const stray = [
    path.join(os.tmpdir(), 'opened-update-dmgs.json'),
    path.join(os.tmpdir(), 'font-butler-opened-dmgs.json'),
  ]
  const before = stray.map((file) => (existsSync(file) ? readFileSync(file) : null))
  const source = readFileSync(new URL('./app-update-install.mjs', import.meta.url), 'utf8')
  try {
    rememberOpenedDmg({ dmg, tempDir })
    assert.deepEqual(cleanupOpenedUpdateDmgs(), [])
    assert.deepEqual(
      stray.map((file) => (existsSync(file) ? readFileSync(file) : null)),
      before,
    )
    assert.equal(readFileSync(dmg, 'utf8'), 'keep-dmg')
    assert.doesNotMatch(source, /font-butler-opened-dmgs\.json/)
    assert.doesNotMatch(source, /tmpdir\(\),\s*['"]opened-update-dmgs/)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})

test('the next launch keeps a mounted DMG, including /var versus /private/var', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmgName = 'Font-Buttler-0.3.9-arm64.dmg'
  const privateFile = path.join(tempDir, dmgName)
  writeFileSync(privateFile, 'mounted')
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dmg-mounted-'))
  mkdirSync(path.join(root, 'private'))
  symlinkSync(tempDir, path.join(root, 'private', 'var'))
  symlinkSync(path.join(root, 'private', 'var'), path.join(root, 'var'))
  const recorded = path.join(root, 'var', dmgName)
  const record = path.join(root, 'opened-dmgs.json')
  rememberOpenedDmg({ dmg: recorded, tempDir }, record)
  try {
    assert.notEqual(recorded, privateFile)
    assert.equal(realpathSync(recorded), realpathSync(privateFile))
    const still = cleanupOpenedUpdateDmgs({
      recordFile: record,
      isMounted: (file) =>
        isUpdateDmgMounted(file, () => ({
          status: 0,
          stdout: `image-path      : ${recorded}\n`,
          stderr: '',
        })),
    })
    assert.deepEqual(still, [{ dir: path.basename(tempDir), dmg: dmgName }])
    assert.equal(existsSync(privateFile), true)
    assert.equal(readFileSync(privateFile, 'utf8'), 'mounted')
    assert.equal(existsSync(record), true)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
  }
})

test('the update zip is unpacked with ditto -x -k', async () => {
  let seen
  await unpackZipArchive('/tmp/Font-Buttler-0.3.9-arm64.zip', '/tmp/out', (command, args) => {
    seen = [command, args]
    const child = new EventEmitter()
    child.unref = () => {}
    queueMicrotask(() => child.emit('exit', 0))
    return child
  })
  assert.deepEqual(seen, ['ditto', ['-x', '-k', '/tmp/Font-Buttler-0.3.9-arm64.zip', '/tmp/out']])
})

test('publish still rejects a feed that does not match the stapled files and an extra draft asset', () => {
  const assertSource = readFileSync(new URL('../scripts/assert-notarized-mac-release.mjs', import.meta.url), 'utf8')
  const uploadSource = readFileSync(new URL('../scripts/upload-mac-release.mjs', import.meta.url), 'utf8')
  assert.match(assertSource, /export async function updateFeedFailures/)
  assert.match(assertSource, /export async function assertNotarizedMacRelease/)
  assert.match(assertSource, /releaseFeedOverrideFailures\(\)/)
  assert.match(assertSource, /\.dmg\.blockmap/)
  assert.equal(typeof updateFeedFailures, 'function')
  assert.match(uploadSource, /extra assets/)
  assert.match(uploadSource, /This command does not delete assets/)
})

test('release builds ignore FONT_BUTLER_UPDATE_FEED_URL and other builds can use a local feed', async () => {
  const feed = 'http://127.0.0.1:9/feed/'
  assert.equal(resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: feed }, signedRuntime()), null)
  assert.equal(
    resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: feed }, signedRuntime({ signatureUnreadable: true, developerId: false, teamId: null })),
    null,
  )
  assert.equal(
    resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: feed }, signedRuntime({ testFeedBuild: true })),
    feed,
  )
  assert.equal(
    normalizeTestFeedUrl('http://localhost:8765/feed'),
    'http://localhost:8765/feed/',
  )
  assert.equal(
    resolveUpdateFeedUrl(
      { [APP_UPDATE_FEED_ENV]: 'https://updates.example/feed' },
      signedRuntime({ testFeedBuild: true }),
    ),
    'https://updates.example/feed/',
  )
  assert.equal(
    resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: 'file:///tmp/feed/' }, signedRuntime({ testFeedBuild: true })),
    null,
  )
  assert.equal(
    resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: 'http://evil.example/feed/' }, signedRuntime({ testFeedBuild: true })),
    null,
  )
  assert.equal(resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: feed }, signedRuntime({ packaged: false })), feed)
  assert.equal(
    resolveUpdateFeedUrl({ [APP_UPDATE_FEED_ENV]: 'https://evil.example/feed/' }, { packaged: false }),
    null,
  )
  assert.deepEqual(releaseFeedOverrideFailures(), [])
  const assertSource = readFileSync(new URL('../scripts/assert-notarized-mac-release.mjs', import.meta.url), 'utf8')
  assert.match(assertSource, /releaseFeedOverrideFailures\(\)/)

  const version = '0.4.6'
  const dmg = Buffer.from('local-dmg')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(dmg), size: dmg.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(dmg), size: dmg.length },
  ])
  const seen = []
  let opened = ''
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-feed-'))
  const local = createArm64Installer({
    currentVersion: '0.0.0',
    env: { [APP_UPDATE_FEED_ENV]: feed, GITHUB_TOKEN: 'nope' },
    probeRuntime: () => signedRuntime({ packaged: false, developerId: false, teamId: null }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async (file) => {
      opened = file
      return ''
    },
    fetch: async (url, init) => {
      seen.push(url)
      assert.equal(init?.headers?.Authorization, undefined)
      if (url === `${feed}latest-mac.json`) return httpResponse({ status: 404 })
      if (url === `${feed}latest-mac.yml`) return httpResponse({ body: doc })
      if (url === `${feed}${macArm64ArchiveName(version, 'dmg')}`) {
        return httpResponse({ body: dmg, contentLength: dmg.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  const localResult = await local.start()
  assert.equal(localResult.mode, 'dmg')
  assert.equal(seen.some((u) => u.includes('api.github.com')), false)
  assert.match(opened, /Font-Buttler-0\.4\.6-arm64\.dmg$/)
  rmSync(path.dirname(opened), { recursive: true, force: true })

  const releaseSeen = []
  const published = Buffer.from('github-dmg')
  const githubDoc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(published), size: published.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(published), size: published.length },
  ])
  const releaseDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-release-feed-'))
  const releaseInstaller = createArm64Installer({
    currentVersion: '0.0.0',
    env: { [APP_UPDATE_FEED_ENV]: feed },
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => releaseDir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      await writeUpdatePackageJson(dest, { name: 'font-butler', version })
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: () => {},
    quit: () => {},
    pid: 7,
    fetch: async (url) => {
      releaseSeen.push(url)
      if (String(url).includes('127.0.0.1')) throw new Error('release build used the local feed')
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(githubDoc) })
      return httpResponse({ body: published, contentLength: published.length })
    },
  })
  const releaseResult = await releaseInstaller.start()
  assert.equal(releaseResult.mode, 'inplace')
  assert.equal(releaseSeen[0], APP_UPDATE_FEED_URL)
  assert.equal(releaseSeen.some((u) => u.includes('api.github.com')), false)
  rmSync(releaseDir, { recursive: true, force: true })
})

test('parseLatestMacYml reads electron-builder sha512 and size', () => {
  const doc = parseLatestMacYml(`version: 0.3.9
files:
  - url: Font-Buttler-0.3.9-arm64.zip
    sha512: abc+/=
    size: 10
  - url: Font-Buttler-0.3.9-arm64.dmg
    sha512: def==
    size: 20
path: Font-Buttler-0.3.9-arm64.zip
sha512: abc+/=
`)
  assert.equal(doc.version, '0.3.9')
  assert.equal(doc.files[1].sha512, 'def==')
  assert.equal(doc.files[1].size, 20)
})

test('a file feed is confined to its directory', async () => {
  const version = '0.4.7'
  const dmg = Buffer.from('file-feed-dmg')
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-file-feed-'))
  const name = macArm64ArchiveName(version, 'dmg')
  writeFileSync(path.join(root, name), dmg)
  writeFileSync(
    path.join(root, 'latest-mac.yml'),
    yml(version, [
      { name, sha512: sha512(dmg), size: dmg.length },
      { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(dmg), size: dmg.length },
    ]),
  )
  const feed = pathToFileURL(root).href
  let opened = ''
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-file-install-'))
  const installer = createArm64Installer({
    currentVersion: '0.0.0',
    env: { [APP_UPDATE_FEED_ENV]: feed },
    probeRuntime: () => ({ packaged: false, developerId: false, teamId: null, bundleWritable: false }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    openPath: async (file) => {
      opened = file
      return ''
    },
    fetch: async () => {
      throw new Error('file feed should not fetch')
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, true)
  assert.match(opened, new RegExp(`${name}$`))
  rmSync(path.dirname(opened), { recursive: true, force: true })
  rmSync(root, { recursive: true, force: true })
})

test('readAppTestFeedMarker reads fontButlerTestFeed from the packaged asar', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-marker-'))
  const src = path.join(root, 'pack')
  const app = path.join(root, 'Font Buttler.app')
  const resources = path.join(app, 'Contents', 'Resources')
  mkdirSync(src)
  mkdirSync(resources, { recursive: true })
  writeFileSync(
    path.join(src, 'package.json'),
    JSON.stringify({ name: 'font-butler', version: '0.3.9', fontButlerTestFeed: true }),
  )
  const asarPath = path.join(resources, 'app.asar')
  const asar = await import('@electron/asar')
  await asar.createPackage(src, asarPath)
  const packed = readAsarFile(readFileSync(asarPath), 'package.json')
  assert.equal(JSON.parse(packed.toString('utf8')).fontButlerTestFeed, true)
  assert.equal(readAppTestFeedMarker(app), true)
  writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'font-butler', version: '0.3.9' }))
  await asar.createPackage(src, asarPath)
  assert.equal(readAppTestFeedMarker(app), false)
  writeFileSync(asarPath, 'not-an-asar')
  assert.equal(readAppTestFeedMarker(app), null)
  rmSync(root, { recursive: true, force: true })
})

test('readAppTestFeedMarker reads app.asar when the Electron fs shim hides it', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-marker-shim-'))
  const src = path.join(root, 'pack')
  const app = path.join(root, 'Font Buttler.app')
  const resources = path.join(app, 'Contents', 'Resources')
  mkdirSync(src)
  mkdirSync(resources, { recursive: true })
  writeFileSync(
    path.join(src, 'package.json'),
    JSON.stringify({ name: 'font-butler', version: '0.3.9', fontButlerTestFeed: true }),
  )
  const asarPath = path.join(resources, 'app.asar')
  const asar = await import('@electron/asar')
  await asar.createPackage(src, asarPath)
  const original = nodeFs.readFileSync
  nodeFs.readFileSync = function asarShim(file, ...args) {
    if (String(file).includes('.asar')) {
      const error = new Error(`ENOENT: no such file or directory, open '${file}'`)
      error.code = 'ENOENT'
      throw error
    }
    return original.call(this, file, ...args)
  }
  try {
    assert.throws(
      () => nodeFs.readFileSync(asarPath),
      (error) => error?.code === 'ENOENT',
    )
    assert.equal(readAppTestFeedMarker(app), true)
  } finally {
    nodeFs.readFileSync = original
    rmSync(root, { recursive: true, force: true })
  }
})

test('recursive update cleanup deletes an app.asar when the Electron fs shim would stop', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const asarPath = path.join(tempDir, 'unpacked', 'Font Buttler.app', 'Contents', 'Resources', 'app.asar')
  const dmg = path.join(tempDir, 'update.dmg')
  const root = mkdtempSync(path.join(os.tmpdir(), 'font-butler-asar-rm-'))
  const record = path.join(root, 'opened.json')
  mkdirSync(path.dirname(asarPath), { recursive: true })
  writeFileSync(asarPath, 'asar-bytes')
  writeFileSync(dmg, 'dmg')
  writeFileSync(record, JSON.stringify([{ dir: path.basename(tempDir), dmg: path.basename(dmg) }]))
  const original = nodeFs.rmSync
  nodeFs.rmSync = function asarShim(target, options) {
    if (String(target).includes('.asar')) {
      const error = new Error(`ENOENT: no such file or directory, rm '${target}'`)
      error.code = 'ENOENT'
      throw error
    }
    if (options?.recursive) {
      const pending = [String(target)]
      while (pending.length) {
        const current = pending.pop()
        let entries = []
        try {
          entries = readdirSync(current, { withFileTypes: true })
        } catch {
          continue
        }
        for (const entry of entries) {
          const full = path.join(current, entry.name)
          if (full.includes('.asar')) {
            const error = new Error(`ENOENT: no such file or directory, rm '${full}'`)
            error.code = 'ENOENT'
            throw error
          }
          if (entry.isDirectory()) pending.push(full)
        }
      }
    }
    return original.call(this, target, options)
  }
  try {
    assert.throws(
      () => nodeFs.rmSync(tempDir, { recursive: true, force: true }),
      (error) => error?.code === 'ENOENT',
    )
    assert.equal(existsSync(asarPath), true)
    cleanupOpenedUpdateDmgs({ recordFile: record, isMounted: () => false })
    assert.equal(existsSync(asarPath), false)
  } finally {
    nodeFs.rmSync = original
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(root, { recursive: true, force: true })
  }
})

test('a marked Developer ID build installs from the loopback feed instead of GitHub', async () => {
  const version = '0.9.0'
  const feed = 'http://127.0.0.1:8765/'
  const zipBytes = Buffer.from('marked-zip')
  const seen = []
  const swaps = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-marked-'))
  const installer = createArm64Installer({
    currentVersion: '0.3.9',
    env: { [APP_UPDATE_FEED_ENV]: feed, GITHUB_TOKEN: 'nope' },
    probeRuntime: () => signedRuntime({ testFeedBuild: true }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      await writeUpdatePackageJson(dest, {
        name: 'font-butler',
        version,
        fontButlerTestFeed: true,
      })
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {},
    pid: 9,
    fetch: async (url) => {
      seen.push(url)
      if (url === `${feed}latest-mac.json`) {
        return httpResponse({
          body: JSON.stringify({
            version,
            files: {
              arm64: {
                zip: {
                  name: macArm64ArchiveName(version, 'zip'),
                  url: macArm64ArchiveName(version, 'zip'),
                  sha512: sha512(zipBytes),
                  size: zipBytes.length,
                },
              },
            },
          }),
        })
      }
      if (url === `${feed}${macArm64ArchiveName(version, 'zip')}`) {
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  const result = await installer.start()
  assert.equal(result.ok, true)
  assert.equal(result.mode, 'inplace')
  assert.equal(swaps.length, 1)
  assert.equal(seen.some((u) => u.includes('api.github.com')), false)
  rmSync(dir, { recursive: true, force: true })
})

test('a marked build refuses an unmarked download and an unmarked build still swaps', async () => {
  const version = '0.9.1'
  const feed = 'http://127.0.0.1:8765/'
  const zipBytes = Buffer.from('unmarked-zip')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  async function run(runtime, { localFeed = true } = {}) {
    const swaps = []
    let quit = false
    const phases = []
    const logs = []
    const realError = console.error
    console.error = (...args) => {
      logs.push(args.map((part) => String(part?.message ?? part)).join(' '))
    }
    const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-marker-swap-'))
    const installer = createArm64Installer({
      currentVersion: '0.3.9',
      env: localFeed ? { [APP_UPDATE_FEED_ENV]: feed } : {},
      probeRuntime: () => runtime,
      makeTempDir: () => dir,
      removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
      unzip: async (_zip, dest) => {
        writeUpdateApp(dest, version)
        await writeUpdatePackageJson(dest, { name: 'font-butler', version })
      },
      verifyDownloadedApp: async () => ({ ok: true }),
      spawnSwap: (swap) => swaps.push(swap),
      quit: () => {
        quit = true
      },
      pid: 11,
      onProgress: (payload) => phases.push(payload.phase),
      fetch: async (url) => {
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        if (String(url).endsWith('latest-mac.json')) return httpResponse({ status: 404 })
        if (String(url).endsWith('latest-mac.yml')) return httpResponse({ body: doc })
        if (String(url).endsWith(macArm64ArchiveName(version, 'zip'))) {
          return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
        }
        throw new Error(`unexpected ${url}`)
      },
    })
    let result
    try {
      result = await installer.start()
    } finally {
      console.error = realError
    }
    return { result, swaps, quit, phases, logs, dir, phase: installer.status().phase, error: result.error }
  }

  const marked = await run(signedRuntime({ testFeedBuild: true }))
  try {
    assert.equal(marked.result.ok, false)
    assert.equal(marked.result.error, 'Update is not a test build')
    assert.equal(marked.logs.includes('Update is not a test build'), true)
    assert.equal(marked.swaps.length, 0)
    assert.equal(marked.quit, false)
    assert.equal(marked.phases.includes('installing'), false)
    assert.equal(marked.phase, 'error')
    assert.equal(existsSync(marked.dir), false)
  } finally {
    rmSync(marked.dir, { recursive: true, force: true })
  }

  const unmarked = await run(signedRuntime(), { localFeed: false })
  try {
    assert.equal(unmarked.result.ok, true, unmarked.result.error)
    assert.equal(unmarked.result.mode, 'inplace')
    assert.equal(unmarked.swaps.length, 1)
  } finally {
    rmSync(unmarked.dir, { recursive: true, force: true })
  }
})

test('an unmarked build refuses a marked download before the swap', async () => {
  const version = '0.9.2'
  const zipBytes = Buffer.from('marked-zip-refused')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const swaps = []
  let quit = false
  const phases = []
  const logs = []
  const realError = console.error
  console.error = (...args) => {
    logs.push(args.map((part) => String(part?.message ?? part)).join(' '))
  }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-marked-zip-'))
  const installer = createArm64Installer({
    currentVersion: '0.3.9',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      await writeUpdatePackageJson(dest, {
        name: 'font-butler',
        version,
        fontButlerTestFeed: true,
      })
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {
      quit = true
    },
    pid: 12,
    onProgress: (payload) => phases.push(payload.phase),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      if (String(url).endsWith(macArm64ArchiveName(version, 'zip'))) {
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  try {
    const result = await installer.start()
    assert.equal(result.ok, false)
    assert.equal(result.error, 'Update is a test build')
    assert.equal(logs.includes('Update is a test build'), true)
    assert.equal(swaps.length, 0)
    assert.equal(quit, false)
    assert.equal(phases.includes('installing'), false)
    assert.equal(installer.status().phase, 'error')
    assert.equal(existsSync(dir), false)
  } finally {
    console.error = realError
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a throwing temp cleanup still returns the marker refusal', async () => {
  const version = '0.9.3'
  const zipBytes = Buffer.from('unreadable-marker-zip')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-cleanup-throw-'))
  const raw = rawFs()
  const originalRm = raw.rmSync
  let cleanupCalls = 0
  raw.rmSync = () => {
    cleanupCalls += 1
    const error = new Error(`ENOENT: no such file or directory, rm '${dir}'`)
    error.code = 'ENOENT'
    throw error
  }
  const logs = []
  const realError = console.error
  console.error = (...args) => {
    logs.push(args.map((part) => String(part?.message ?? part)).join(' '))
  }
  const installer = createArm64Installer({
    currentVersion: '0.3.9',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      const resources = path.join(dest, 'Font Buttler.app', 'Contents', 'Resources')
      mkdirSync(resources, { recursive: true })
      writeFileSync(path.join(resources, 'app.asar'), 'not-an-asar')
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: () => {
      throw new Error('refused update must not swap')
    },
    quit: () => {
      throw new Error('refused update must not quit')
    },
    pid: 13,
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      if (String(url).endsWith(macArm64ArchiveName(version, 'zip'))) {
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  try {
    const result = await installer.start()
    assert.equal(cleanupCalls, 1)
    assert.equal(result.ok, false)
    assert.equal(result.error, "Couldn't read the update's package marker (release build)")
    assert.equal(logs.includes(result.error), true)
    assert.equal(installer.status().phase, 'error')
    assert.equal(existsSync(dir), true)
  } finally {
    raw.rmSync = originalRm
    console.error = realError
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an unmarked runtime refuses an unreadable update package marker', async () => {
  await assertUnreadableMarkerRefused(signedRuntime(), false)
})

test('a marked runtime refuses an unreadable update package marker', async () => {
  await assertUnreadableMarkerRefused(signedRuntime({ testFeedBuild: true }), true)
})

async function assertUnreadableMarkerRefused(runtime, localFeed) {
  const version = '0.9.3'
  const zipBytes = Buffer.from('unreadable-marker-zip')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const swaps = []
  let quit = false
  const phases = []
  const logs = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-unreadable-marker-'))
  const realError = console.error
  console.error = (...args) => {
    logs.push(args.map((part) => String(part?.message ?? part)).join(' '))
  }
  const installer = createArm64Installer({
    currentVersion: '0.3.9',
    env: localFeed ? { [APP_UPDATE_FEED_ENV]: 'http://127.0.0.1:8765/' } : {},
    probeRuntime: () => runtime,
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      const resources = path.join(dest, 'Font Buttler.app', 'Contents', 'Resources')
      mkdirSync(resources, { recursive: true })
      writeFileSync(path.join(resources, 'app.asar'), 'not-an-asar')
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {
      quit = true
    },
    pid: 13,
    onProgress: (payload) => phases.push(payload.phase),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
      if (String(url).endsWith('latest-mac.json')) {
        return httpResponse({ body: feedJsonFromYml(doc, 'http://127.0.0.1:8765/') })
      }
      if (String(url).endsWith(macArm64ArchiveName(version, 'zip'))) {
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  try {
    const result = await installer.start()
    const message = localFeed
      ? "Couldn't read the update's package marker (test build)"
      : "Couldn't read the update's package marker (release build)"
    assert.equal(result.ok, false)
    assert.equal(result.error, message)
    assert.equal(logs.includes(message), true)
    assert.equal(logs.includes('Update is a test build'), false)
    assert.equal(logs.includes('Update is not a test build'), false)
    assert.equal(swaps.length, 0)
    assert.equal(quit, false)
    assert.equal(phases.includes('installing'), false)
    assert.equal(installer.status().phase, 'error')
    assert.equal(existsSync(dir), false)
  } finally {
    console.error = realError
    rmSync(dir, { recursive: true, force: true })
  }
}

test('a failed record of an opened DMG keeps the file and stays off the error phase', async () => {
  const version = '0.5.1'
  const bytes = Buffer.from('dmg-record-fail')
  const doc = yml(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
  ])
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dmg-record-fail-'))
  const phases = []
  const errors = []
  const realError = console.error
  console.error = (...args) => {
    errors.push(args.map((part) => String(part?.message ?? part)).join(' '))
  }
  let opened = ''
  try {
    const installer = createArm64Installer({
      currentVersion: '0.0.0',
      env: {},
      probeRuntime: () => signedRuntime({ packaged: false }),
      makeTempDir: () => tempDir,
      removeTemp: () => {
        throw new Error('the DMG must stay on disk when recording it fails')
      },
      rememberOpenedDmg: () => {
        throw new Error('disk full')
      },
      openPath: async (file) => {
        opened = file
        return ''
      },
      onProgress: (payload) => phases.push(payload.phase),
      fetch: async (url) => {
        if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: feedJsonFromYml(doc) })
        return httpResponse({ body: bytes, contentLength: bytes.length })
      },
    })
    const result = await installer.start()
    assert.equal(result.ok, true)
    assert.equal(result.mode, 'dmg')
    assert.equal(existsSync(opened), true)
    assert.equal(existsSync(tempDir), true)
    assert.equal(phases.includes('opening'), true)
    assert.equal(phases.includes('error'), false)
    assert.equal(installer.status().phase, 'idle')
    assert.match(errors.join('\n'), /Could not record the opened update disk image/)
  } finally {
    console.error = realError
    rmSync(tempDir, { recursive: true, force: true })
  }
})

test('cleanup of a still-mounted DMG logs a failed record write and startup guards that call', () => {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-update-'))
  const dmg = path.join(tempDir, 'Font-Buttler-0.3.9-arm64.dmg')
  writeFileSync(dmg, 'mounted')
  const recordDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dmg-write-fail-record-'))
  const record = path.join(recordDir, 'opened-dmgs.json')
  rememberOpenedDmg({ dmg, tempDir }, record)
  const errors = []
  const realError = console.error
  console.error = (...args) => {
    errors.push(args.map((part) => String(part?.message ?? part)).join(' '))
  }
  try {
    const still = cleanupOpenedUpdateDmgs({
      recordFile: record,
      isMounted: () => true,
      writeRecord: () => {
        throw new Error('disk full')
      },
    })
    assert.deepEqual(still, [{ dir: path.basename(tempDir), dmg: path.basename(dmg) }])
    assert.equal(existsSync(dmg), true)
    assert.equal(existsSync(tempDir), true)
    assert.match(errors.join('\n'), /Could not record which update disk images are still open/)
    const main = readFileSync(new URL('./main.mjs', import.meta.url), 'utf8')
    const ready = main.slice(main.indexOf('app.whenReady()'))
    const cleanupAt = ready.indexOf('cleanupOpenedUpdateDmgs(')
    const bootstrapAt = ready.indexOf('bootstrapApi()')
    assert.ok(cleanupAt > 0 && cleanupAt < bootstrapAt)
    assert.match(
      ready.slice(cleanupAt - 40, cleanupAt + 280),
      /try \{\s*cleanupOpenedUpdateDmgs\(\{[\s\S]*userData[\s\S]*\} catch/,
    )
  } finally {
    console.error = realError
    rmSync(tempDir, { recursive: true, force: true })
    rmSync(recordDir, { recursive: true, force: true })
  }
})

test('parseAppUpdateFeedJson and selectInstallEntryFromFeed validate arches, URLs, and DMG fallback', () => {
  const manifest = JSON.stringify({
    version: '0.4.5',
    releaseName: 'Cuttler 0.4.5',
    releaseNotes: 'Notes',
    htmlUrl: 'https://displaay.net/cuttler/release-0.4.5',
    releaseDate: '2026-12-01T00:00:00Z',
    files: {
      arm64: {
        zip: { name: 'Font-Buttler-0.4.5-arm64.zip', url: 'Font-Buttler-0.4.5-arm64.zip', sha512: sha512(Buffer.from('z')), size: 10 },
        dmg: { name: 'Font-Buttler-0.4.5-arm64.dmg', url: 'Font-Buttler-0.4.5-arm64.dmg', sha512: sha512(Buffer.from('d')), size: 20 },
      },
      x64: {
        dmg: { name: 'Font-Buttler-0.4.5-x64.dmg', url: 'https://displaay.net/cuttler/Font-Buttler-0.4.5-x64.dmg', sha512: sha512(Buffer.from('x')), size: 30 },
      },
      bad: {
        dmg: { name: 'evil.dmg', url: 'https://evil.example/evil.dmg', sha512: sha512(Buffer.from('e')), size: 40 },
      },
    },
  })
  const parsed = parseAppUpdateFeedJson(manifest, {
    feedUrl: 'https://displaay.net/cuttler/latest-mac.json',
    arch: 'arm64',
  })
  assert.equal(parsed.version, '0.4.5')
  assert.equal(parsed.htmlUrl, 'https://displaay.net/cuttler/release-0.4.5')
  assert.equal(parsed.preferredAsset?.url, 'https://displaay.net/cuttler/Font-Buttler-0.4.5-arm64.dmg')
  assert.equal(parsed.byArch.bad, undefined)
  assert.equal(selectInstallEntryFromFeed(parsed, { mode: 'inplace', arch: 'arm64' }).entry.name, 'Font-Buttler-0.4.5-arm64.zip')
  // When an arch only ships a DMG, inplace gracefully falls back to opening the DMG.
  const x64Selected = selectInstallEntryFromFeed(parsed, { mode: 'inplace', arch: 'x64' })
  assert.equal(x64Selected.mode, 'dmg')
  assert.equal(x64Selected.entry.name, 'Font-Buttler-0.4.5-x64.dmg')
})

test('installer reports blocked CDN redirect host and emits structured diagnostic logs', async () => {
  const version = '0.4.9'
  const zipBytes = Buffer.from('zip-never-arrives')
  const manifest = feedJsonText(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(zipBytes), size: zipBytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const cdnUrl = 'https://release-assets.githubusercontent.com/github-production-release-asset/1/zip'
  const logs = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-firewall-'))
  const installer = createArm64Installer({
    currentVersion: '0.4.3',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    onLog: (level, message) => logs.push({ level, message }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) return httpResponse({ body: manifest })
      if (String(url).startsWith('https://github.com/')) {
        return httpResponse({ status: 302, location: cdnUrl })
      }
      const err = new Error('connect ECONNREFUSED')
      err.code = 'ECONNREFUSED'
      err.errno = -61
      throw err
    },
  })
  try {
    const result = await installer.start()
    assert.equal(result.ok, false)
    assert.equal(
      result.error,
      'Could not reach the update server (release-assets.githubusercontent.com), possibly blocked by a firewall (ECONNREFUSED).',
    )
    assert.equal(logs.length, 1)
    assert.equal(logs[0].level, 'error')
    assert.match(logs[0].message, /step=download/)
    assert.match(logs[0].message, /code=ECONNREFUSED/)
    assert.match(logs[0].message, /host=release-assets\.githubusercontent\.com/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('createMainAppUpdateChecker reads latest-mac.json without calling api.github.com', async () => {
  const version = '0.4.5'
  const bytes = Buffer.from('checker-zip')
  const manifest = feedJsonText(version, [
    { name: macArm64ArchiveName(version, 'dmg'), sha512: sha512(bytes), size: bytes.length },
    { name: macArm64ArchiveName(version, 'zip'), sha512: sha512(bytes), size: bytes.length },
  ], { releaseNotes: 'Main process feed notes' })
  const seen = []
  const checker = createMainAppUpdateChecker({
    currentVersion: '0.4.3',
    probeRuntime: () => signedRuntime(),
    env: {},
    arch: 'arm64',
    fetch: async (url) => {
      seen.push(url)
      return httpResponse({ body: manifest })
    },
  })
  const status = await checker.check({ now: 100 })
  assert.deepEqual(seen, [APP_UPDATE_FEED_URL])
  assert.equal(status.updateAvailable, true)
  assert.equal(status.latestVersion, '0.4.5')
  assert.equal(status.releaseNotes, 'Main process feed notes')
})

test('createMainAppUpdateChecker and selectInstallEntryFromFeed support explicit x64 feeds', async () => {
  const version = '0.4.6'
  const x64Zip = Buffer.from('x64-zip')
  const x64Dmg = Buffer.from('x64-dmg')
  const arm64Dmg = Buffer.from('arm64-dmg')
  const manifest = JSON.stringify({
    version,
    releaseDate: '2026-12-04T00:00:00.000Z',
    releaseNotes: 'x64 test',
    files: {
      arm64: {
        dmg: {
          url: `https://github.com/displaay/font-butler/releases/download/v${version}/Font-Buttler-${version}-arm64.dmg`,
          sha512: sha512(arm64Dmg),
          size: arm64Dmg.length,
        },
      },
      x64: {
        zip: {
          url: `https://github.com/displaay/font-butler/releases/download/v${version}/Font-Buttler-${version}-x64.zip`,
          sha512: sha512(x64Zip),
          size: x64Zip.length,
        },
        dmg: {
          url: `https://github.com/displaay/font-butler/releases/download/v${version}/Font-Buttler-${version}-x64.dmg`,
          sha512: sha512(x64Dmg),
          size: x64Dmg.length,
        },
      },
    },
  })
  const checker = createMainAppUpdateChecker({
    currentVersion: '0.4.3',
    probeRuntime: () => signedRuntime(),
    env: {},
    arch: 'x64',
    fetch: async () => httpResponse({ body: manifest }),
  })
  const status = await checker.check({ now: 200 })
  assert.equal(status.updateAvailable, true)
  assert.equal(
    status.preferredAsset?.url,
    `https://github.com/displaay/font-butler/releases/download/v${version}/Font-Buttler-${version}-x64.dmg`,
  )
  const parsed = parseAppUpdateFeedJson(manifest, { arch: 'x64' })
  assert.equal(
    selectInstallEntryFromFeed(parsed, { mode: 'inplace', arch: 'x64' }).entry.name,
    `Font-Buttler-${version}-x64.zip`,
  )
  assert.throws(
    () => selectInstallEntryFromFeed(parseAppUpdateFeedJson(manifest, { arch: 'arm64' }), { mode: 'inplace', arch: 'ppc64' }),
    /no ppc64 build/,
  )
})

test('local loopback feed resolves relative asset URLs from test-build latest-mac.json and falls back to yml when unmarked json uses github URLs', async () => {
  const version = '0.9.4'
  const zipBytes = Buffer.from('local-relative-zip')
  const dmgBytes = Buffer.from('local-relative-dmg')
  const zipName = macArm64ArchiveName(version, 'zip')
  const dmgName = macArm64ArchiveName(version, 'dmg')
  const ymlDoc = yml(version, [
    { name: dmgName, sha512: sha512(dmgBytes), size: dmgBytes.length },
    { name: zipName, sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const relativeManifest = JSON.stringify({
    version,
    releaseNotes: 'Relative local test feed',
    files: {
      arm64: {
        zip: { name: zipName, url: zipName, sha512: sha512(zipBytes), size: zipBytes.length },
        dmg: { name: dmgName, url: dmgName, sha512: sha512(dmgBytes), size: dmgBytes.length },
      },
    },
  })
  const feedBase = 'http://127.0.0.1:8765/'
  const checker = createMainAppUpdateChecker({
    currentVersion: '0.4.3',
    env: { [APP_UPDATE_FEED_ENV]: feedBase },
    probeRuntime: () => signedRuntime({ testFeedBuild: true }),
    arch: 'arm64',
    fetch: async (url) => {
      if (url === `${feedBase}latest-mac.json`) return httpResponse({ body: relativeManifest })
      throw new Error(`unexpected ${url}`)
    },
  })
  const checkResult = await checker.check({ now: 300 })
  assert.equal(checkResult.updateAvailable, true)
  assert.equal(checkResult.preferredAsset?.url, `${feedBase}${dmgName}`)

  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-local-rel-'))
  const swaps = []
  const installer = createArm64Installer({
    currentVersion: '0.4.3',
    env: { [APP_UPDATE_FEED_ENV]: feedBase },
    probeRuntime: () => signedRuntime({ testFeedBuild: true }),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, version)
      await writeUpdatePackageJson(dest, { name: 'font-butler', version, fontButlerTestFeed: true })
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: (swap) => swaps.push(swap),
    quit: () => {},
    pid: 19,
    fetch: async (url) => {
      if (url === `${feedBase}latest-mac.json`) return httpResponse({ body: relativeManifest })
      if (url === `${feedBase}${zipName}`) {
        return httpResponse({ body: zipBytes, contentLength: zipBytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  try {
    const installResult = await installer.start()
    assert.equal(installResult.ok, true, installResult.error)
    assert.equal(installResult.mode, 'inplace')
    assert.equal(swaps.length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  // Unmarked release directory served on loopback has GitHub URLs in latest-mac.json -> falls back to latest-mac.yml
  const githubManifest = feedJsonText(version, [
    { name: dmgName, sha512: sha512(dmgBytes), size: dmgBytes.length },
    { name: zipName, sha512: sha512(zipBytes), size: zipBytes.length },
  ])
  const ymlFallbackChecker = createMainAppUpdateChecker({
    currentVersion: '0.4.3',
    env: { [APP_UPDATE_FEED_ENV]: feedBase },
    probeRuntime: () => signedRuntime({ testFeedBuild: true }),
    arch: 'arm64',
    fetch: async (url) => {
      if (url === `${feedBase}latest-mac.json`) return httpResponse({ body: githubManifest })
      if (url === `${feedBase}latest-mac.yml`) return httpResponse({ body: ymlDoc })
      throw new Error(`unexpected ${url}`)
    },
  })
  const fallbackStatus = await ymlFallbackChecker.check({ now: 400 })
  assert.equal(fallbackStatus.updateAvailable, true)
  assert.equal(fallbackStatus.preferredAsset?.url, `${feedBase}${dmgName}`)
})

test('manifest traversal names, separators, absolute paths, and dest escape are rejected', async () => {
  const bytes = Buffer.from('traversal-zip')
  const validSha = sha512(bytes)
  for (const badName of ['../../x', '/tmp/evil.zip', 'sub/dir/evil.zip', 'sub\\evil.zip', '.', '..']) {
    assert.equal(safeManifestAssetName(badName), null, `expected ${badName} to fail safeManifestAssetName`)
    const manifest = JSON.stringify({
      version: '0.5.0',
      files: {
        arm64: {
          zip: {
            name: badName,
            url: 'https://github.com/displaay/font-butler/releases/download/v0.5.0/Font-Buttler-0.5.0-arm64.zip',
            sha512: validSha,
            size: bytes.length,
          },
        },
      },
    })
    assert.throws(() => parseAppUpdateFeedJson(manifest, { arch: 'arm64' }), /no usable release assets/)
  }

  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-dest-guard-'))
  const escaped = path.join(tempDir, '..', 'outside.zip')
  try {
    await assert.rejects(
      () =>
        downloadVerifiedFile({
          url: 'https://github.com/displaay/font-butler/releases/download/v0.5.0/outside.zip',
          dest: escaped,
          tempDir,
          expectedSha512: validSha,
          expectedSize: bytes.length,
          fetch: async () => httpResponse({ body: bytes, contentLength: bytes.length }),
        }),
      /escaped the download directory/,
    )
    assert.equal(existsSync(escaped), false)
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
})

test('port bypasses, >5 redirects, and credentialed URLs are blocked', async () => {
  assert.equal(
    isAllowedUpdateRequest('https://github.com:8443/displaay/font-butler/releases/latest/download/latest-mac.json', { hop: 0 }),
    false,
  )
  assert.equal(
    isAllowedUpdateRequest('https://release-assets.githubusercontent.com:8443/a/b.zip', { hop: 1 }),
    false,
  )
  assert.equal(
    isAllowedUpdateRequest('https://objects.githubusercontent.com:8443/a/b.zip', { hop: 1 }),
    false,
  )
  assert.equal(
    isAllowedUpdateRequest('https://user:pass@github.com/displaay/font-butler/releases/latest/download/latest-mac.json', { hop: 0 }),
    false,
  )

  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-redirects-'))
  let hops = 0
  const installer = createArm64Installer({
    currentVersion: '0.4.3',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) {
        return httpResponse({
          body: feedJsonText('0.4.9', [
            { name: macArm64ArchiveName('0.4.9', 'zip'), sha512: sha512(Buffer.from('z')), size: 1 },
          ]),
        })
      }
      hops += 1
      return httpResponse({
        status: 302,
        location: `https://release-assets.githubusercontent.com/hop/${hops}`,
      })
    },
  })
  try {
    const result = await installer.start()
    assert.equal(result.ok, false)
    assert.match(result.error, /Too many update redirects/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('feed schema accepts hex sha512, rejects bad sha512/size/empty files, ignores bad releaseDate, and resolves relative URLs against configured feedUrl', () => {
  const bytes = Buffer.from('hex-sha-zip')
  const hexSha = createHash('sha512').update(bytes).digest('hex')
  const base64Sha = normalizeSha512Base64(hexSha)
  assert.equal(base64Sha, sha512(bytes))
  assert.equal(normalizeSha512Base64('not-a-sha512'), null)

  const parsedHex = parseAppUpdateFeedJson(
    JSON.stringify({
      version: '0.5.0',
      releaseDate: 'not-a-date',
      htmlUrl: 'https://evil.example/release',
      files: {
        arm64: {
          zip: {
            name: 'Font-Buttler-0.5.0-arm64.zip',
            url: 'Font-Buttler-0.5.0-arm64.zip',
            sha512: hexSha,
            size: bytes.length,
          },
        },
      },
    }),
    {
      feedUrl: 'https://displaay.net/cuttler/latest-mac.json',
      arch: 'arm64',
    },
  )
  assert.equal(parsedHex.byArch.arm64.zip.sha512, base64Sha)
  assert.equal(parsedHex.byArch.arm64.zip.url, 'https://displaay.net/cuttler/Font-Buttler-0.5.0-arm64.zip')
  assert.equal(parsedHex.htmlUrl, 'https://github.com/displaay/font-butler/releases')
  assert.equal(parsedHex.publishedAt, null)

  assert.throws(
    () => parseAppUpdateFeedJson(JSON.stringify({ version: '0.5.0', files: {} }), { arch: 'arm64' }),
    /no usable release assets/,
  )
  for (const badSize of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(
      () =>
        parseAppUpdateFeedJson(
          JSON.stringify({
            version: '0.5.0',
            files: {
              arm64: {
                zip: {
                  name: 'Font-Buttler-0.5.0-arm64.zip',
                  url: 'https://github.com/displaay/font-butler/releases/download/v0.5.0/Font-Buttler-0.5.0-arm64.zip',
                  sha512: base64Sha,
                  size: badSize,
                },
              },
            },
          }),
          { arch: 'arm64' },
        ),
      /no usable release assets/,
    )
  }
})

test('installer resolves relative asset URLs against configured feedUrl after a CDN redirect and enforces prerelease/size/feed limits', async () => {
  const bytes = Buffer.from('cdn-redirect-relative-zip')
  const customFeed = 'https://displaay.net/cuttler/latest-mac.json'
  const redirectedManifestUrl = 'https://release-assets.githubusercontent.com/cdn/latest-mac.json'
  const relativeManifest = JSON.stringify({
    version: '0.5.0',
    files: {
      arm64: {
        zip: {
          name: 'Font-Buttler-0.5.0-arm64.zip',
          url: 'Font-Buttler-0.5.0-arm64.zip',
          sha512: sha512(bytes),
          size: bytes.length,
        },
      },
    },
  })
  const seen = []
  const dir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-rel-base-'))
  const installer = createArm64Installer({
    currentVersion: '0.4.3',
    feedUrl: customFeed,
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => dir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    unzip: async (_zip, dest) => {
      writeUpdateApp(dest, '0.5.0')
      await writeUpdatePackageJson(dest, { name: 'font-butler', version: '0.5.0' })
    },
    verifyDownloadedApp: async () => ({ ok: true }),
    spawnSwap: () => {},
    quit: () => {},
    pid: 21,
    fetch: async (url) => {
      seen.push(url)
      if (url === customFeed) return httpResponse({ status: 302, location: redirectedManifestUrl })
      if (url === redirectedManifestUrl) return httpResponse({ body: relativeManifest })
      if (url === 'https://displaay.net/cuttler/Font-Buttler-0.5.0-arm64.zip') {
        return httpResponse({ body: bytes, contentLength: bytes.length })
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  try {
    const ok = await installer.start()
    assert.equal(ok.ok, true, ok.error)
    assert.equal(seen.includes('https://displaay.net/cuttler/Font-Buttler-0.5.0-arm64.zip'), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  // Prerelease feed 0.5.0-rc.1 must not install over stable 0.4.3.
  const preDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-prerelease-'))
  const preInstaller = createArm64Installer({
    currentVersion: '0.4.3',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => preDir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async () =>
      httpResponse({
        body: feedJsonText('0.5.0-rc.1', [
          { name: 'Font-Buttler-0.5.0-rc.1-arm64.zip', sha512: sha512(bytes), size: bytes.length },
        ]),
      }),
  })
  try {
    const preResult = await preInstaller.start()
    assert.equal(preResult.ok, false)
    assert.match(preResult.error, /will not install prerelease 0\.5\.0-rc\.1/)
  } finally {
    rmSync(preDir, { recursive: true, force: true })
  }

  // Content-Length mismatch and oversized (>512 KiB) feed fail cleanly.
  const sizeMismatchDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-size-'))
  const sizeInstaller = createArm64Installer({
    currentVersion: '0.4.3',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => sizeMismatchDir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) {
        return httpResponse({
          body: feedJsonText('0.5.0', [
            { name: 'Font-Buttler-0.5.0-arm64.zip', sha512: sha512(bytes), size: bytes.length },
          ]),
        })
      }
      return httpResponse({ body: bytes, contentLength: bytes.length + 10 })
    },
  })
  try {
    const sizeRes = await sizeInstaller.start()
    assert.equal(sizeRes.ok, false)
    assert.match(sizeRes.error, /size does not match/)
  } finally {
    rmSync(sizeMismatchDir, { recursive: true, force: true })
  }

  const bigFeedDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-bigfeed-'))
  const bigInstaller = createArm64Installer({
    currentVersion: '0.4.3',
    env: {},
    probeRuntime: () => signedRuntime(),
    makeTempDir: () => bigFeedDir,
    removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
    fetch: async () => httpResponse({ body: 'a'.repeat(MAX_FEED_BYTES + 64) }),
  })
  try {
    const bigRes = await bigInstaller.start()
    assert.equal(bigRes.ok, false)
    assert.match(bigRes.error, /exceeded maximum size/)
  } finally {
    rmSync(bigFeedDir, { recursive: true, force: true })
  }
})

test('verifyDownloadedDeveloperIdApp validates codesign, staple, and team A7WWML89LQ directly', () => {
  const okRun = (cmd, args) => {
    if (cmd === 'codesign' && args.includes('-dv')) {
      return {
        status: 0,
        stdout: '',
        stderr: `Authority=Developer ID Application: Example\nTeamIdentifier=${TEAM}\n`,
      }
    }
    return { status: 0, stdout: '', stderr: '' }
  }
  assert.deepEqual(verifyDownloadedDeveloperIdApp('/tmp/Cuttler.app', okRun), { ok: true })

  assert.deepEqual(
    verifyDownloadedDeveloperIdApp('/tmp/Cuttler.app', (cmd, args) =>
      cmd === 'codesign' && args.includes('--verify') ? { status: 1, stdout: '', stderr: 'invalid' } : okRun(cmd, args),
    ),
    { ok: false, reason: 'The downloaded app failed codesign verification.' },
  )

  assert.deepEqual(
    verifyDownloadedDeveloperIdApp('/tmp/Cuttler.app', (cmd) =>
      cmd === 'xcrun' ? { status: 65, stdout: '', stderr: 'no staple' } : okRun(cmd, ['-dv']),
    ),
    { ok: false, reason: 'The downloaded app has no notarization staple.' },
  )

  assert.deepEqual(
    verifyDownloadedDeveloperIdApp('/tmp/Cuttler.app', (cmd, args) =>
      cmd === 'codesign' && args.includes('-dv')
        ? { status: 0, stdout: '', stderr: 'Authority=Developer ID Application: Other\nTeamIdentifier=OTHERTEAM1\n' }
        : { status: 0, stdout: '', stderr: '' },
    ),
    { ok: false, reason: 'The downloaded app is signed by a different team.' },
  )
})

test('nodeManualFetch and loopback JSON update flow work against a real local HTTP socket server including deadlines', async () => {
  const version = '0.9.5'
  const zipBytes = Buffer.from('real-socket-zip-payload')
  const dmgBytes = Buffer.from('real-socket-dmg-payload')
  const releaseDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-http-loopback-'))
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-http-install-'))
  const zipName = macArm64ArchiveName(version, 'zip')
  const dmgName = macArm64ArchiveName(version, 'dmg')
  writeFileSync(path.join(releaseDir, zipName), zipBytes)
  writeFileSync(path.join(releaseDir, dmgName), dmgBytes)
  writeFileSync(
    path.join(releaseDir, 'latest-mac.yml'),
    `${yml(version, [
      { name: zipName, sha512: sha512(zipBytes), size: zipBytes.length },
      { name: dmgName, sha512: sha512(dmgBytes), size: dmgBytes.length },
    ])}path: ${zipName}\nsha512: ${sha512(zipBytes)}\n`,
  )
  await rewriteMacUpdateFeed(releaseDir, { relativeUrls: true })

  let trickleTimer = null
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0]
    if (reqPath === '/hang-headers') {
      return
    }
    if (reqPath === '/trickle') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': '100' })
      res.write('a')
      trickleTimer = setInterval(() => {
        if (!res.destroyed) res.write('b')
      }, 20)
      res.on('close', () => {
        if (trickleTimer) {
          clearInterval(trickleTimer)
          trickleTimer = null
        }
      })
      return
    }
    if (reqPath === '/redirect') {
      res.writeHead(302, { Location: `/${zipName}` })
      res.end()
      return
    }
    const target = path.join(releaseDir, reqPath.replace(/^\/+/, ''))
    if (existsSync(target) && statSync(target).isFile()) {
      const data = readFileSync(target)
      res.writeHead(200, { 'Content-Length': String(data.length) })
      res.end(data)
      return
    }
    res.writeHead(404)
    res.end('Not Found')
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}/`

  try {
    // 1. Real socket manual redirect + 200 response via nodeManualFetch
    const redirRes = await nodeManualFetch(`${baseUrl}redirect`, { timeoutMs: 2000 })
    assert.equal(redirRes.status, 302)
    assert.equal(redirRes.headers.get('location'), `/${zipName}`)

    // 2. Real socket response timeout when headers never arrive
    await assert.rejects(
      () => nodeManualFetch(`${baseUrl}hang-headers`, { responseTimeoutMs: 50, timeoutMs: 500 }),
      (err) => err?.code === 'ETIMEDOUT',
    )

    // 3. End-to-end check + install against real HTTP loopback server serving latest-mac.json
    const checker = createMainAppUpdateChecker({
      currentVersion: '0.4.3',
      env: { [APP_UPDATE_FEED_ENV]: baseUrl },
      probeRuntime: () => signedRuntime({ testFeedBuild: true }),
      arch: 'arm64',
      fetch: nodeManualFetch,
    })
    const status = await checker.check({ now: 500 })
    assert.equal(status.updateAvailable, true)
    assert.equal(status.latestVersion, version)
    assert.equal(status.preferredAsset?.url, `${baseUrl}${dmgName}`)

    const swaps = []
    const installer = createArm64Installer({
      currentVersion: '0.4.3',
      env: { [APP_UPDATE_FEED_ENV]: baseUrl },
      probeRuntime: () => signedRuntime({ testFeedBuild: true }),
      fetch: nodeManualFetch,
      makeTempDir: () => tempDir,
      removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
      unzip: async (_zip, dest) => {
        writeUpdateApp(dest, version)
        await writeUpdatePackageJson(dest, { name: 'font-butler', version, fontButlerTestFeed: true })
      },
      verifyDownloadedApp: async () => ({ ok: true }),
      spawnSwap: (swap) => swaps.push(swap),
      quit: () => {},
      pid: 31,
    })
    const installed = await installer.start()
    assert.equal(installed.ok, true, installed.error)
    assert.equal(installed.mode, 'inplace')
    assert.equal(swaps.length, 1)

    // 4. Overall download deadline aborts a slow-trickle response even while bytes keep arriving
    const trickleDir = mkdtempSync(path.join(os.tmpdir(), 'font-butler-trickle-'))
    const trickleManifest = JSON.stringify({
      version,
      files: {
        arm64: {
          zip: {
            name: zipName,
            url: `${baseUrl}trickle`,
            sha512: sha512(Buffer.alloc(100, 97)),
            size: 100,
          },
        },
      },
    })
    const trickleInstaller = createArm64Installer({
      currentVersion: '0.4.3',
      env: { [APP_UPDATE_FEED_ENV]: baseUrl },
      probeRuntime: () => signedRuntime({ testFeedBuild: true }),
      downloadTimeoutMs: 120,
      idleTimeoutMs: 5_000,
      makeTempDir: () => trickleDir,
      removeTemp: (target) => rmSync(target, { recursive: true, force: true }),
      fetch: (url, init) => {
        if (url === `${baseUrl}latest-mac.json`) return Promise.resolve(httpResponse({ body: trickleManifest }))
        return nodeManualFetch(url, init)
      },
    })
    try {
      const trickleRes = await trickleInstaller.start()
      assert.equal(trickleRes.ok, false)
      assert.match(trickleRes.error, /possibly blocked by a firewall \(ETIMEDOUT\)/)
      // Installer must reset running=false after deadline so a follow-up start is not ignored.
      const followUp = await trickleInstaller.start()
      assert.notEqual(followUp.ignored, true)
    } finally {
      rmSync(trickleDir, { recursive: true, force: true })
    }
  } finally {
    if (trickleTimer) clearInterval(trickleTimer)
    await new Promise((resolve) => server.close(resolve))
    rmSync(releaseDir, { recursive: true, force: true })
    rmSync(tempDir, { recursive: true, force: true })
  }
})

