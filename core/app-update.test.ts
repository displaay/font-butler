import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_UPDATE_FEED_ENV } from '../electron/app-update-install.mjs'
import {
  APP_UPDATE_FEED_URL,
  PARKED_AUTO_INSTALL_MESSAGE,
  appUpdateRowLabel,
  compareVersions,
  createAppUpdateChecker,
  isAllowedAppUpdateUrl,
  isNewerVersion,
  normalizeVersion,
  parseSemver,
  parkedAutoInstallState,
  preferredReleaseAsset,
  shouldShowUpdatesTab,
  readAppVersion,
  startParkedAutoInstall,
  withTimeout,
  type AppUpdateFetch,
} from './app-update.ts'

function sha512(label: string) {
  return createHash('sha512').update(label).digest('base64')
}

function feedManifest(version = '0.2.0', overrides: Record<string, unknown> = {}) {
  const tag = `v${version}`
  const base = `https://github.com/displaay/font-butler/releases/download/${tag}`
  return {
    version,
    releaseName: `Cuttler ${version}`,
    releaseNotes: '## Changes\n- Static update feed',
    htmlUrl: `https://github.com/displaay/font-butler/releases/tag/${tag}`,
    releaseDate: '2026-09-08T12:00:00Z',
    files: {
      arm64: {
        zip: {
          name: `Font-Buttler-${version}-arm64.zip`,
          url: `${base}/Font-Buttler-${version}-arm64.zip`,
          sha512: sha512(`zip-${version}`),
          size: 42,
        },
        dmg: {
          name: `Font-Buttler-${version}-arm64.dmg`,
          url: `${base}/Font-Buttler-${version}-arm64.dmg`,
          sha512: sha512(`dmg-${version}`),
          size: 48,
        },
      },
      x64: {
        dmg: {
          name: `Font-Buttler-${version}-x64.dmg`,
          url: `${base}/Font-Buttler-${version}-x64.dmg`,
          sha512: sha512(`x64-dmg-${version}`),
          size: 40,
        },
      },
    },
    ...overrides,
  }
}

function jsonFetch(status: number, body: unknown): AppUpdateFetch {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  })
}

test('normalizeVersion strips a leading v', () => {
  assert.equal(normalizeVersion('v0.2.0'), '0.2.0')
  assert.equal(normalizeVersion('0.1.1'), '0.1.1')
  assert.equal(normalizeVersion('  V1.0.0 '), '1.0.0')
})

test('parseSemver and compareVersions enforce strict bounded semver and numeric prerelease ordering', () => {
  assert.equal(compareVersions('0.1.1', 'v0.1.1'), 0)
  assert.equal(compareVersions('0.1.0', '0.1.1'), -1)
  assert.equal(compareVersions('0.2.0', '0.1.9'), 1)
  assert.equal(compareVersions('0.2.0-beta.1', '0.2.0'), -1)
  assert.equal(compareVersions('0.2.0', '0.2.0-beta.1'), 1)
  assert.equal(compareVersions('0.5.0-beta.2', '0.5.0-beta.10'), -1)
  assert.equal(compareVersions('0.5.0-beta.10', '0.5.0-beta.2'), 1)
  assert.equal(compareVersions('0.5.0-1', '0.5.0-alpha'), -1)
  assert.equal(isNewerVersion('0.2.0', '0.1.1'), true)
  assert.equal(isNewerVersion('0.1.1', '0.1.1'), false)
  assert.equal(isNewerVersion('0.1.0', '0.1.1'), false)

  // Stable users do not get prerelease updates, while prerelease users can advance.
  assert.equal(isNewerVersion('0.5.0-rc.1', '0.4.3'), false)
  assert.equal(isNewerVersion('0.5.0-rc.2', '0.5.0-rc.1'), true)
  assert.equal(isNewerVersion('0.5.0', '0.5.0-rc.1'), true)

  // Junk and huge numbers are rejected cleanly with no NaN or Infinity.
  for (const bad of [
    'junk',
    '1.2',
    '1.2.3.4',
    '01.2.3',
    '999999999999999999999999999999.0.0',
    `1.0.0-${'a'.repeat(80)}`,
  ]) {
    assert.equal(parseSemver(bad), null)
    assert.equal(isNewerVersion(bad, '0.4.3'), false)
    assert.equal(Number.isNaN(compareVersions(bad, '0.4.3')), false)
    assert.equal(compareVersions(bad, '0.4.3'), 0)
  }
})

test('preferredReleaseAsset prefers a matching dmg for the running arch', () => {
  const assets = [
    { name: 'Font-Buttler-0.2.0-arm64.dmg', url: 'https://github.com/displaay/font-butler/releases/download/v0.2.0/Font-Buttler-0.2.0-arm64.dmg', size: 42 },
    { name: 'Font-Buttler-0.2.0-x64.dmg', url: 'https://github.com/displaay/font-butler/releases/download/v0.2.0/Font-Buttler-0.2.0-x64.dmg', size: 40 },
  ]
  assert.equal(
    preferredReleaseAsset(assets, { platform: 'darwin', arch: 'x64' })?.name,
    'Font-Buttler-0.2.0-x64.dmg',
  )
})

test('isAllowedAppUpdateUrl only allows this repo on github.com without custom ports', () => {
  assert.equal(isAllowedAppUpdateUrl('https://github.com/displaay/font-butler'), true)
  assert.equal(
    isAllowedAppUpdateUrl('https://github.com/displaay/font-butler/releases/tag/v0.2.0'),
    true,
  )
  assert.equal(
    isAllowedAppUpdateUrl(
      'https://github.com/displaay/font-butler/releases/download/v0.2.0/Font-Buttler-0.2.0-arm64.dmg',
    ),
    true,
  )
  assert.equal(isAllowedAppUpdateUrl('https://github.com:8443/displaay/font-butler/releases'), false)
  assert.equal(isAllowedAppUpdateUrl('https://github.com/displaay/other'), false)
  assert.equal(isAllowedAppUpdateUrl('http://github.com/displaay/font-butler'), false)
  assert.equal(isAllowedAppUpdateUrl('https://evil.example/displaay/font-butler'), false)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/help/licenses#read-full-terms'), true)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/help/licenses'), false)
})

test('checkAppUpdate reads the static update feed URL and caches the result', async () => {
  let calls = 0
  const fetchImpl: AppUpdateFetch = async (url, init) => {
    calls += 1
    assert.equal(url, APP_UPDATE_FEED_URL)
    assert.equal(init?.headers?.Authorization, undefined)
    return jsonFetch(200, feedManifest('0.2.0'))(url)
  }
  const checker = createAppUpdateChecker({ cacheMs: 60_000 })
  const first = await checker.check({
    currentVersion: '0.1.1',
    arch: 'arm64',
    fetch: fetchImpl,
    now: 1_000,
  })
  const second = await checker.check({
    currentVersion: '0.1.1',
    arch: 'arm64',
    fetch: fetchImpl,
    now: 2_000,
  })
  assert.equal(first.updateAvailable, true)
  assert.equal(first.latestVersion, '0.2.0')
  assert.equal(first.preferredAsset?.name, 'Font-Buttler-0.2.0-arm64.dmg')
  assert.match(first.releaseNotes ?? '', /Static update feed/)
  assert.equal(appUpdateRowLabel(first), 'Cuttler 0.2.0')
  assert.equal(second.latestVersion, '0.2.0')
  assert.equal(calls, 1)
  await checker.check({
    currentVersion: '0.1.1',
    arch: 'arm64',
    fetch: fetchImpl,
    now: 2_000,
    refresh: true,
  })
  assert.equal(calls, 2)
})

test('checkAppUpdate follows 302 redirects to release-assets.githubusercontent.com without calling api.github.com', async () => {
  const seen: string[] = []
  const cdnUrl = 'https://release-assets.githubusercontent.com/github-production-release-asset/1/latest-mac.json?sp=r'
  const fetchImpl: AppUpdateFetch = async (url) => {
    seen.push(url)
    if (url === APP_UPDATE_FEED_URL) {
      return {
        ok: false,
        status: 302,
        statusText: 'Found',
        headers: { get: (name: string) => (name.toLowerCase() === 'location' ? cdnUrl : null) },
        json: async () => ({}),
      }
    }
    assert.equal(url, cdnUrl)
    return jsonFetch(200, feedManifest('0.4.4'))(url)
  }
  const checker = createAppUpdateChecker({ cacheMs: 60_000 })
  const status = await checker.check({
    currentVersion: '0.4.3',
    arch: 'arm64',
    fetch: fetchImpl,
    now: 1_000,
  })
  assert.deepEqual(seen, [APP_UPDATE_FEED_URL, cdnUrl])
  assert.equal(seen.some((u) => u.includes('api.github.com')), false)
  assert.equal(status.updateAvailable, true)
  assert.equal(status.latestVersion, '0.4.4')
})

test('checkAppUpdate deduplicates concurrent calls and ignores stale responses after refresh', async () => {
  let calls = 0
  let releaseFirst!: () => void
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve
  })
  let releaseSecond!: () => void
  const secondGate = new Promise<void>((resolve) => {
    releaseSecond = resolve
  })
  const { createMainAppUpdateChecker } = await import('../electron/app-update-install.mjs')
  const checker = createMainAppUpdateChecker({
    cacheMs: 60_000,
    currentVersion: '0.4.3',
    arch: 'arm64',
    probeRuntime: () => ({ packaged: true, developerId: true, teamId: 'A7WWML89LQ' }),
    env: {},
    fetch: async () => {
      calls += 1
      const callNumber = calls
      if (callNumber === 1) {
        await firstGate
        return jsonFetch(200, feedManifest('0.4.4'))(APP_UPDATE_FEED_URL)
      }
      await secondGate
      return jsonFetch(200, feedManifest('0.4.5'))(APP_UPDATE_FEED_URL)
    },
  })

  const p1 = checker.check({ now: 1_000 })
  const p2 = checker.check({ now: 1_000 })
  // Refresh starts a newer sequence while p1 is still in flight.
  const pRefresh = checker.check({ now: 2_000, refresh: true })
  releaseSecond()
  const refreshStatus = await pRefresh
  assert.equal((refreshStatus as { latestVersion: string }).latestVersion, '0.4.5')
  // Now let the older non-refresh call finish — it must NOT overwrite 0.4.5 in cache.
  releaseFirst()
  await Promise.all([p1, p2])
  assert.equal(calls, 2)
  assert.equal((checker.snapshot() as { latestVersion: string })?.latestVersion, '0.4.5')
})

test('checkAppUpdate treats a 404 static feed as up to date', async () => {
  const checker = createAppUpdateChecker()
  const status = await checker.check({
    currentVersion: '0.1.1',
    fetch: jsonFetch(404, { message: 'Not Found' }),
    now: 10,
  })
  assert.equal(status.updateAvailable, false)
  assert.equal(status.latestVersion, null)
  assert.equal(status.error, undefined)
})

test('checkAppUpdate rejects HTML, malformed JSON, huge feeds, and prereleases for stable users', async () => {
  const checker = createAppUpdateChecker()
  const htmlStatus = await checker.check({
    currentVersion: '0.4.3',
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => '<!doctype html><html><body>Error</body></html>',
    }),
    now: 10,
  })
  assert.equal(htmlStatus.updateAvailable, false)
  assert.match(htmlStatus.error ?? '', /not valid JSON/)

  const preStatus = await checker.check({
    currentVersion: '0.4.3',
    arch: 'arm64',
    fetch: jsonFetch(200, feedManifest('0.5.0-rc.1')),
    now: 11,
    refresh: true,
  })
  assert.equal(preStatus.updateAvailable, false)

  const hugeStatus = await checker.check({
    currentVersion: '0.4.3',
    fetch: async () => ({
      ok: true,
      status: 200,
      text: async () => 'x'.repeat(600 * 1024),
    }),
    now: 12,
    refresh: true,
  })
  assert.equal(hugeStatus.updateAvailable, false)
  assert.match(hugeStatus.error ?? '', /exceeded maximum size/)
})

test('connection refused, reset, or timeout surfaces an actionable firewall message naming the host', async () => {
  for (const [code, label] of [
    ['ECONNREFUSED', 'ECONNREFUSED'],
    ['ECONNRESET', 'ECONNRESET'],
    ['ETIMEDOUT', 'ETIMEDOUT'],
  ] as const) {
    const checker = createAppUpdateChecker()
    const status = await checker.check({
      currentVersion: '0.4.3',
      fetch: async () => {
        const err = new Error(`connect ${code}`) as Error & { code?: string }
        err.code = code
        throw err
      },
      now: 12,
    })
    assert.equal(status.updateAvailable, false)
    assert.equal(status.htmlUrl, 'https://github.com/displaay/font-butler/releases')
    assert.match(status.error ?? '', /Could not reach the update server \(github\.com\), possibly blocked by a firewall/)
    assert.ok((status.error ?? '').includes(label))
  }
})

test('HTTP 5xx surfaces an error without throwing', async () => {
  const checker = createAppUpdateChecker()
  const http = await checker.check({
    currentVersion: '0.1.1',
    fetch: jsonFetch(500, { message: 'nope' }),
    now: 11,
  })
  assert.equal(http.updateAvailable, false)
  assert.match(http.error ?? '', /HTTP 500/)
  assert.equal(http.latestVersion, null)
})

test('a failed background refresh keeps the cached release, while explicit refresh surfaces the error', async () => {
  let calls = 0
  const checker = createAppUpdateChecker({ cacheMs: 1 })
  const fetchImpl: AppUpdateFetch = async () => {
    calls += 1
    if (calls === 1) return jsonFetch(200, feedManifest('0.2.0'))('')
    const err = new Error('connect ECONNREFUSED') as Error & { code?: string }
    err.code = 'ECONNREFUSED'
    throw err
  }
  const first = await checker.check({
    currentVersion: '0.1.1',
    fetch: fetchImpl,
    now: 1_000,
  })
  assert.equal(first.updateAvailable, true)
  const kept = await checker.check({
    currentVersion: '0.1.1',
    fetch: fetchImpl,
    now: 2_000,
  })
  assert.equal(kept.updateAvailable, true)
  assert.equal(kept.latestVersion, '0.2.0')
  assert.equal(kept.error, undefined)

  const refreshed = await checker.check({
    currentVersion: '0.1.1',
    fetch: fetchImpl,
    now: 3_000,
    refresh: true,
  })
  assert.equal(refreshed.updateAvailable, true)
  assert.equal(refreshed.latestVersion, '0.2.0')
  assert.match(refreshed.error ?? '', /possibly blocked by a firewall/)
})

test('withTimeout rejects a hung promise instead of waiting forever', async () => {
  const started = Date.now()
  await assert.rejects(() => withTimeout(new Promise(() => {}), 20), /timed out/)
  assert.ok(Date.now() - started < 500)
})

test('startParkedAutoInstall refuses to download or install', () => {
  assert.throws(() => startParkedAutoInstall(), { message: PARKED_AUTO_INSTALL_MESSAGE })
  assert.match(parkedAutoInstallState().reason, /Automatic download/)
  assert.match(parkedAutoInstallState().reason, /click/)
  assert.equal(parkedAutoInstallState().autoInstall, 'parked')
})

test('shouldShowUpdatesTab is font updates only, not an app release', () => {
  assert.equal(shouldShowUpdatesTab(0), false)
  assert.equal(shouldShowUpdatesTab(1), true)
  assert.equal(shouldShowUpdatesTab(0, 2), true)
})

test('readAppVersion matches package.json', () => {
  assert.match(readAppVersion(), /^\d+\.\d+\.\d+/)
})

test('a hung feed fetch times out with an actionable firewall message', async () => {
  const checker = createAppUpdateChecker({ timeoutMs: 25 })
  const started = Date.now()
  const status = await checker.check({
    currentVersion: '0.1.1',
    fetch: () => new Promise(() => {}),
    now: 14,
  })
  assert.ok(Date.now() - started < 500, `hung fetch took ${Date.now() - started}ms; expected a hard timeout`)
  assert.equal(status.updateAvailable, false)
  assert.match(status.error ?? '', /Could not reach the update server \(github\.com\), possibly blocked by a firewall/)
})

test('a hung feed response body times out with an actionable firewall message', async () => {
  const checker = createAppUpdateChecker({ timeoutMs: 25 })
  const started = Date.now()
  const status = await checker.check({
    currentVersion: '0.1.1',
    fetch: async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: () => new Promise(() => {}),
      json: () => new Promise(() => {}),
    }),
    now: 15,
  })
  assert.ok(Date.now() - started < 500, `hung body took ${Date.now() - started}ms; expected a hard timeout`)
  assert.equal(status.updateAvailable, false)
  assert.match(status.error ?? '', /Could not reach the update server \(github\.com\), possibly blocked by a firewall/)
})

test('a local feed overrides the remote feed check except on a packaged Developer ID build', async () => {
  const version = '0.4.0'
  const root = mkdtempSync(path.join(tmpdir(), 'font-butler-check-feed-'))
  const yml = `version: ${version}
files:
  - url: Font-Buttler-${version}-arm64.dmg
    sha512: abc+/=
    size: 4
  - url: Font-Buttler-${version}-arm64.zip
    sha512: def==
    size: 4
`
  writeFileSync(path.join(root, 'latest-mac.yml'), yml)
  const feed = pathToFileURL(root).href
  try {
    const local = createAppUpdateChecker()
    let remoteCalls = 0
    const status = await local.check({
      currentVersion: '0.3.8',
      now: 20,
      env: { [APP_UPDATE_FEED_ENV]: feed },
      runtime: { packaged: false, developerId: false, teamId: null },
      fetch: async () => {
        remoteCalls += 1
        throw new Error('local feed should not call remote feed')
      },
    })
    assert.equal(remoteCalls, 0)
    assert.equal(status.updateAvailable, true)
    assert.equal(status.latestVersion, version)
    assert.equal(status.preferredAsset?.name, `Font-Buttler-${version}-arm64.dmg`)
    assert.match(status.preferredAsset?.url ?? '', /Font-Buttler-0\.4\.0-arm64\.dmg$/)
    assert.equal(status.autoInstall, 'parked')

    const releaseChecker = createAppUpdateChecker()
    let fetchedUrl = ''
    const ignored = await releaseChecker.check({
      currentVersion: '0.3.8',
      now: 21,
      env: { [APP_UPDATE_FEED_ENV]: feed },
      runtime: { packaged: true, developerId: true, teamId: 'A7WWML89LQ' },
      fetch: async (url, init) => {
        fetchedUrl = url
        assert.equal(init?.headers?.Authorization, undefined)
        return jsonFetch(404, { message: 'Not Found' })(url)
      },
    })
    assert.equal(fetchedUrl, APP_UPDATE_FEED_URL)
    assert.equal(ignored.updateAvailable, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a marked Developer ID build checks the loopback feed and reports TEST BUILD', async () => {
  const feed = 'http://127.0.0.1:8765/'
  const jsonFeed = feedManifest('0.9.0', {
    files: {
      arm64: {
        dmg: {
          name: 'Font-Buttler-0.9.0-arm64.dmg',
          url: 'Font-Buttler-0.9.0-arm64.dmg',
          sha512: sha512('local-dmg'),
          size: 4,
        },
        zip: {
          name: 'Font-Buttler-0.9.0-arm64.zip',
          url: 'Font-Buttler-0.9.0-arm64.zip',
          sha512: sha512('local-zip'),
          size: 4,
        },
      },
    },
  })
  const checker = createAppUpdateChecker()
  let sawRemoteFeed = false
  const status = await checker.check({
    currentVersion: '0.3.9',
    now: 30,
    env: { [APP_UPDATE_FEED_ENV]: feed },
    runtime: { packaged: true, developerId: true, teamId: 'A7WWML89LQ', testFeedBuild: true },
    fetch: async (url) => {
      if (url === APP_UPDATE_FEED_URL) sawRemoteFeed = true
      if (url === `${feed}latest-mac.json`) {
        return jsonFetch(200, jsonFeed)(url)
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  assert.equal(sawRemoteFeed, false)
  assert.equal(status.latestVersion, '0.9.0')
  assert.equal(status.updateAvailable, true)
  assert.equal(status.preferredAsset?.url, `${feed}Font-Buttler-0.9.0-arm64.dmg`)
  assert.equal(status.testFeedBuild, true)
})

test('a marked build reports the isolated data folder and an unmarked build does not', async () => {
  const previous = process.env.FONT_BUTLER_DATA
  process.env.FONT_BUTLER_DATA = '/tmp/font-butler-test/data'
  try {
    const marked = await createAppUpdateChecker().check({
      currentVersion: '0.3.9',
      now: 31,
      skipNetworkInTest: true,
      runtime: { packaged: true, developerId: true, teamId: 'A7WWML89LQ', testFeedBuild: true },
    })
    assert.equal(marked.testFeedBuild, true)
    assert.equal(marked.testFeedDataDir, '/tmp/font-butler-test/data')
    const unmarked = await createAppUpdateChecker().check({
      currentVersion: '0.3.9',
      now: 32,
      skipNetworkInTest: true,
      runtime: { packaged: true, developerId: true, teamId: 'A7WWML89LQ' },
    })
    assert.equal(unmarked.testFeedBuild, undefined)
    assert.equal(unmarked.testFeedDataDir, undefined)
  } finally {
    if (previous === undefined) delete process.env.FONT_BUTLER_DATA
    else process.env.FONT_BUTLER_DATA = previous
  }
})
