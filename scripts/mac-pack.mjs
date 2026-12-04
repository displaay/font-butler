import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyNotaryEnv,
  developerIdInKeychainOutput,
  electronBuilderArgs,
  applyBuildIdentityResource,
  applyTestFeedMetadata,
  packConfig,
  planMacPack,
  testFeedBuildRequested,
} from './mac-signing.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const release = process.argv.includes('--release')

function developerIdPresent() {
  if (process.platform !== 'darwin') return false
  try {
    const output = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], {
      encoding: 'utf8',
    })
    return developerIdInKeychainOutput(output)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`Could not list code signing identities (${message}).`)
    return false
  }
}

const plan = planMacPack({
  platform: process.platform,
  release,
  env: process.env,
  developerIdPresent: developerIdPresent(),
})

if (plan.error) {
  console.error(plan.error)
  process.exit(1)
}

console.log(plan.summary)

const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
const stamped = applyTestFeedMetadata(pkg.build, process.env)
if (stamped.error) {
  console.error(stamped.error)
  process.exit(1)
}
if (stamped.build?.extraMetadata?.fontButlerTestFeed === true) {
  const versionNote = stamped.build.extraMetadata.version
    ? ` extraMetadata.version is ${stamped.build.extraMetadata.version}.`
    : ''
  console.log(
    `TEST BUILD. Bundle id ${stamped.build.appId}, product ${stamped.build.productName}. The packaged package.json will have fontButlerTestFeed: true.${versionNote} Marked builds are never uploaded.`,
  )
}
const configDir = mkdtempSync(path.join(tmpdir(), 'font-butler-mac-'))
const configPath = path.join(configDir, 'electron-builder.json')
const identityFile = path.join(configDir, 'build-identity.json')
function currentCommit(cwd) {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim()
    return /^[0-9a-f]{7,40}$/.test(sha) ? sha : null
  } catch {
    return null
  }
}
const identified = applyBuildIdentityResource(stamped.build, process.env, identityFile, currentCommit(repoRoot))
writeFileSync(identityFile, `${JSON.stringify(identified.document, null, 2)}\n`)
if (identified.document.testBuild === true) {
  console.log(
    'TEST BUILD logout probe. Contents/Resources/build-identity.json will have testBuild true. This does not log out.',
  )
}
writeFileSync(configPath, JSON.stringify(packConfig(identified.build, plan)))

const cli = path.join(repoRoot, 'node_modules/electron-builder/cli.js')
let status = 1
try {
  const result = spawnSync(process.execPath, [cli, ...electronBuilderArgs(configPath)], {
    cwd: repoRoot,
    env: applyNotaryEnv(process.env, plan),
    stdio: 'inherit',
  })
  if (result.error) {
    console.error(result.error.message)
    status = 1
  } else {
    status = result.status === null ? 1 : result.status
  }
} finally {
  rmSync(configDir, { recursive: true, force: true })
}

if (status !== 0) process.exit(status)

if (plan.keychainProfile) {
  // The DMG was stapled inside afterAllArtifactBuild. electron-builder writes
  // latest-mac.yml only after that hook, in publishManager.awaitTasks(), with
  // the pre-staple DMG hash. Rewrite sha512/size from the files now on disk
  // and drop the stale DMG blockmap before the notarization assert.
  // Before hashing, rename Cuttler.app → Font Buttler.app inside the update
  // zip so 0.3.x clients still find the bundle they accept.
  const { rewriteMacUpdateFeed } = await import('./mac-dmg-staple.mjs')
  const { macReleaseAssetNames, readPackVersion, releaseAssetVersion } = await import(
    './assert-notarized-mac-release.mjs'
  )
  const { repackLegacyUpdateZip } = await import('./repack-legacy-update-zip.mjs')
  const { MAC_RELEASE_NOTES } = await import('./upload-mac-release.mjs')
  try {
    const version = releaseAssetVersion(readPackVersion(repoRoot), process.env)
    const zipPath = path.join(repoRoot, 'release', macReleaseAssetNames(version).zip)
    const isTestFeedBuild = testFeedBuildRequested(process.env)
    if (!isTestFeedBuild) {
      const rewritten = repackLegacyUpdateZip(zipPath)
      console.log(
        `Update zip now contains ${rewritten.appName} so 0.3.x clients can install this release.`,
      )
    }
    await rewriteMacUpdateFeed(path.join(repoRoot, 'release'), {
      releaseNotes: isTestFeedBuild ? null : MAC_RELEASE_NOTES,
      relativeUrls: isTestFeedBuild,
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
  const check = spawnSync(process.execPath, [path.join(repoRoot, 'scripts/assert-notarized-mac-release.mjs')], {
    cwd: repoRoot,
    stdio: 'inherit',
  })
  if (check.error) {
    console.error(check.error.message)
    process.exit(1)
  }
  process.exit(check.status === null ? 1 : check.status)
}

process.exit(0)
