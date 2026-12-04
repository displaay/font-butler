import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  APP_UPDATE_FEED_FILE,
  APP_UPDATE_FEED_URL,
  appUpdateRowLabel,
  classifyAppUpdateConnectionError,
  formatAppUpdateErrorMessage,
  formatAppUpdateLogEntry,
  isAllowedAppUpdateUrl,
  trayTooltip,
} from './app-update.mjs'

test('APP_UPDATE_FEED_URL defaults to the static release manifest on github.com', () => {
  assert.equal(APP_UPDATE_FEED_FILE, 'latest-mac.json')
  assert.equal(
    APP_UPDATE_FEED_URL,
    'https://github.com/displaay/font-butler/releases/latest/download/latest-mac.json',
  )
})

test('isAllowedAppUpdateUrl only allows this GitHub repo or a custom configured HTTPS feed base', () => {
  assert.equal(isAllowedAppUpdateUrl('https://github.com/displaay/font-butler'), true)
  assert.equal(
    isAllowedAppUpdateUrl('https://github.com/displaay/font-butler/releases/tag/v0.2.0'),
    true,
  )
  assert.equal(isAllowedAppUpdateUrl('https://github.com:8443/displaay/font-butler/releases'), false)
  assert.equal(isAllowedAppUpdateUrl('https://user:pass@github.com/displaay/font-butler/releases'), false)
  assert.equal(isAllowedAppUpdateUrl('https://github.com/displaay/other'), false)
  assert.equal(isAllowedAppUpdateUrl('http://github.com/displaay/font-butler'), false)
  assert.equal(isAllowedAppUpdateUrl('not-a-url'), false)

  const customFeed = 'https://displaay.net/cuttler/latest-mac.json'
  assert.equal(isAllowedAppUpdateUrl(customFeed, customFeed), true)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/cuttler/Cuttler-0.4.4-arm64.dmg', customFeed), true)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net:8443/cuttler/latest-mac.json', 'https://displaay.net:8443/cuttler/latest-mac.json'), false)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/help/other', customFeed), false)
})

test('isAllowedAppUpdateUrl pins the Displaay EULA link', () => {
  assert.equal(
    isAllowedAppUpdateUrl('https://displaay.net/help/licenses#read-full-terms'),
    true,
  )
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/help/licenses'), false)
  assert.equal(isAllowedAppUpdateUrl('https://displaay.net/help/other'), false)
  assert.equal(isAllowedAppUpdateUrl('http://displaay.net/help/licenses#read-full-terms'), false)
})

test('connection errors format actionable firewall messages and structured log entries', () => {
  const err = new Error('connect ECONNREFUSED 140.82.121.4:443')
  err.code = 'ECONNREFUSED'
  err.errno = -61
  err.updateUrl = 'https://release-assets.githubusercontent.com/asset/Font-Buttler.zip'
  err.updateHost = 'release-assets.githubusercontent.com'

  assert.equal(
    classifyAppUpdateConnectionError(err, APP_UPDATE_FEED_URL),
    'Could not reach the update server (release-assets.githubusercontent.com), possibly blocked by a firewall (ECONNREFUSED).',
  )
  assert.equal(
    formatAppUpdateErrorMessage(err, { fallbackUrl: APP_UPDATE_FEED_URL }),
    'Could not reach the update server (release-assets.githubusercontent.com), possibly blocked by a firewall (ECONNREFUSED).',
  )
  const log = formatAppUpdateLogEntry({
    step: 'download',
    error: err,
    url: APP_UPDATE_FEED_URL,
    filePath: '/tmp/Font-Buttler.zip',
  })
  assert.match(log, /step=download/)
  assert.match(log, /code=ECONNREFUSED/)
  assert.match(log, /errno=-61/)
  assert.match(log, /host=release-assets\.githubusercontent\.com/)
  assert.match(log, /path=\/tmp\/Font-Buttler\.zip/)

  assert.equal(
    formatAppUpdateErrorMessage(new Error('Update is a test build'), { fallbackUrl: APP_UPDATE_FEED_URL }),
    'Update is a test build',
  )

  const fsNoSpace = Object.assign(new Error("ENOSPC: no space left on device, write '/private/var/folders/xx/Font-Buttler.zip'"), {
    code: 'ENOSPC',
    path: '/private/var/folders/xx/Font-Buttler.zip',
  })
  const fsMsg = formatAppUpdateErrorMessage(fsNoSpace, { fallbackUrl: APP_UPDATE_FEED_URL })
  assert.equal(fsMsg, 'There is not enough free disk space to install the update.')
  assert.doesNotMatch(fsMsg, /\/private\/var/)
  assert.match(formatAppUpdateLogEntry({ step: 'download', error: fsNoSpace }), /path=\/private\/var/)

  const fsPerm = Object.assign(new Error("EACCES: permission denied, open '/Applications/Cuttler.app'"), {
    code: 'EACCES',
    path: '/Applications/Cuttler.app',
  })
  assert.equal(
    formatAppUpdateErrorMessage(fsPerm, { fallbackUrl: APP_UPDATE_FEED_URL }),
    'Cuttler does not have permission to write the update files.',
  )
})

test('trayTooltip keeps existing copy and names an app release', () => {
  assert.equal(trayTooltip({}), 'Cuttler')
  assert.equal(trayTooltip({ hasUnread: true }), 'Cuttler — unread activity')
  assert.equal(
    trayTooltip({ hasUnread: true, hasUpdates: true, fontUpdateCount: 2 }),
    'Cuttler — unread activity and updates',
  )
  assert.equal(trayTooltip({ hasUpdates: true, fontUpdateCount: 3 }), 'Cuttler — 3 updates')
  assert.equal(
    trayTooltip({ hasAppUpdate: true }),
    'Cuttler — app update available',
  )
  assert.equal(appUpdateRowLabel({ updateAvailable: true, latestVersion: '0.2.0' }), 'Cuttler 0.2.0')
})

test('main process runs update checks directly via nodeManualFetch and never auto-downloads', () => {
  const main = readFileSync(new URL('./main.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(main, /electron-updater/)
  assert.doesNotMatch(main, /autoDownload/)
  assert.doesNotMatch(main, /autoInstallOnAppQuit/)
  assert.doesNotMatch(main, /api\.github\.com/)
  assert.doesNotMatch(main, /\/api\/app-update/)
  assert.match(main, /createMainAppUpdateChecker/)
  assert.match(main, /fetch:\s*nodeManualFetch/)
  assert.match(main, /check-app-update/)
  assert.match(main, /app-update-state/)
  assert.match(main, /install-app-update/)
  assert.match(main, /app-update-install-state/)
  assert.match(main, /currentVersion: \(\) => app\.getVersion\(\)/)
  const preload = readFileSync(new URL('./preload.cjs', import.meta.url), 'utf8')
  assert.match(preload, /getAppUpdateInstallState/)
  assert.match(preload, /checkAppUpdate/)
  assert.match(preload, /getAppUpdateState/)
  assert.match(preload, /onAppUpdate/)
  assert.match(main, /openedUpdateDmgRecordFile\(app\.getPath\('userData'\)\)/)
  assert.match(main, /cleanupOpenedUpdateDmgs\(\{/)
  const poll = main.slice(main.indexOf('async function loadAppUpdate'), main.indexOf('async function retailTick'))
  assert.doesNotMatch(poll, /install-app-update|appUpdateInstaller\(/)
  assert.equal((poll.match(/broadcastAppUpdate\(/g) ?? []).length, 1)
  const checkerSetup = main.slice(main.indexOf('function appUpdateChecker'), main.indexOf('async function loadAppUpdate'))
  assert.doesNotMatch(checkerSetup, /broadcastAppUpdate\(/)
  const serverIndex = readFileSync(new URL('../server/index.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(serverIndex, /\/api\/app-update/)
  assert.match(main, /Check for Updates/)
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.ok(pkg.build.files.includes('electron/**/*'))
  assert.equal(pkg.build.publish.provider, 'github')
  assert.equal(pkg.build.publish.owner, 'displaay')
  assert.equal(pkg.build.publish.repo, 'font-butler')
  assert.match(pkg.build.artifactName, /Font-Buttler/)
})
