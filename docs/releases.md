# GitHub Releases

Cuttler checks [GitHub Releases](https://github.com/displaay/font-butler/releases) for a newer app version. It downloads and installs that build only after a click on the **Update** badge next to Settings. It does not download on its own.

## How the app reads releases

1. Cuttler checks the static update manifest URL defined by `APP_UPDATE_FEED_URL` in `electron/app-update.mjs`:

   `https://github.com/displaay/font-butler/releases/latest/download/latest-mac.json`

   Drafts and prereleases are never in `/releases/latest/download/` (that is GitHub Releases’ `/latest` contract). Pointing `APP_UPDATE_FEED_URL` at another HTTPS host (such as `displaay.net`) is more than that single constant: the URL must be `https://` on the default port 443, because the app rejects any feed URL with an explicit port, a non-HTTPS scheme, or embedded credentials.

2. **Process & firewall attribution**

   - The check and download run directly in the Electron **main process** (`Cuttler.app/Contents/MacOS/Cuttler`) via Node’s `node:https` (`nodeManualFetch`), not in the local API `utilityProcess` (`Cuttler Helper`), a renderer, or Chromium’s network service (`electron.net`). Outbound per-app firewalls (Little Snitch, LuLu, managed firewalls) therefore see `Cuttler` itself rather than `Cuttler Helper`, and Cuttler never calls `api.github.com`.
   - Public releases are unauthenticated: no GitHub token is read or sent.
   - If the connection is refused, reset, or times out, Cuttler logs the step, error code, host, and URL, shows an actionable firewall-hint error naming the unreachable host, and offers a **Download manually** link to the DMG or releases page.

3. The manifest `version` (`v0.2.0` or `0.2.0`) is compared to the running app’s version (`app.getVersion()`). Newer means the UI and menu bar can show notes and a link.

4. Results are cached for one hour. **Check for Updates…** (app menu) and **Check for updates** in Settings → General → App updates force a refresh. The menu bar also rechecks about every six hours. The feed fetch has a 4s timeout. Cold start does not wait on it: the UI paints, then the check runs in the background.

5. Surfaces:

   - **Settings button → Update** — downloads and installs. The badge keeps its place and colours. It is a button: pointer cursor, a visible focus ring, Enter/Space, and the label `Update to Cuttler {version}`. While the download runs it shows progress and ignores further clicks. A bad download turns the badge into an error and deletes the temp file.
   - **Settings → General → App updates** — current version, notes, **Download** (opens the asset in the browser), **Open release**
   - **Menu bar → Updates** — `Cuttler {version}` opens the release page; **Download {asset}** opens the file; **Reinstall all fonts** still only reinstalls fonts

   The **Updates** tab lists font updates only. An application release does not appear there.
   - **Cuttler → Check for Updates…** — refreshes, then focuses Settings. It does not download.

6. What the badge installs depends on the running app's signature, not its version:

   - **In place** when the app is packaged, signed with Developer ID for team `A7WWML89LQ`, and the bundle is writable. Not when it was launched from a mounted DMG, from App Translocation, or from a read-only folder. The zip named exactly `Font-Buttler-{version}-arm64.zip` is checked against `latest-mac.yml` (sha512 and size). The app inside must be Developer ID for the same team and stapled. Then the bundle is swapped and Cuttler relaunches. A failed check does not replace the app.
   - **DMG** otherwise, including dev Electron (`!app.isPackaged`), ad-hoc or unsigned builds, and a bundle that cannot be written. The file is the asset named exactly `Font-Buttler-{version}-arm64.dmg`. It is checked the same way, then opened. The temp DMG is deleted after it opens, or on the next launch if the image is still mounted.

   Neither path downloads or installs unless that release version is strictly newer than the running app.

   GitHub release downloads redirect to `release-assets.githubusercontent.com`. Older assets redirected to `objects.githubusercontent.com`. Those hosts are allowlisted and every hop is checked. The first URL still has to be `https://github.com/displaay/font-butler/...`. The sha512 check still runs after the redirect. No GitHub token is sent.

   `autoInstall` stays `"parked"`. `startParkedAutoInstall()` throws. `electron/main.mjs` does not reference `electron-updater`, `autoDownload`, or `autoInstallOnAppQuit`. The click handler is the only start.

7. **Local feed.** `FONT_BUTLER_UPDATE_FEED_URL` may be `http://127.0.0.1/...`, `http://localhost/...`, or a `file://` directory containing `latest-mac.yml` plus the arm64 zip and DMG. Non-release runs (dev Electron, ad-hoc packages) use it for the version check and the click, so a newer signed build can be proven without publishing. A packaged Developer ID build ignores the variable unless that app was packed with `FONT_BUTLER_TEST_FEED_BUILD=1` (see below). `scripts/assert-notarized-mac-release.mjs` fails the release if the unmarked guard is removed.

## Testing in-place update locally

A real in-place install needs two notarized Developer ID builds: the one you are running, and a newer one in the feed. Mark both with `FONT_BUTLER_TEST_FEED_BUILD=1`. That stamp is `extraMetadata.fontButlerTestFeed: true` in the packaged `package.json`. Only a build with that marker may honor `FONT_BUTLER_UPDATE_FEED_URL` while it is signed with Developer ID. The feed URL then has to be `http://127.0.0.1` or `http://localhost` (any port), or `https`. The asset name, sha512, size, Team ID, signature, staple, and bundle-version checks are unchanged.

Marked builds are never uploaded. `npm run publish:mac` and the release assert refuse to upload when `FONT_BUTLER_TEST_FEED_BUILD` is set, and when the DMG or zip contains the marker. `npm run release:mac` still signs and notarizes, then the assert exits because of the marker. The files in `release/` are the test build. Do not upload them.

A marked pack also gives the Finder Sync extension its own bundle ID, `app.fontbutler.desktop.FinderSync.Test`, and the menu titles **Install (Test)** and **Install as… (Test)**. Release builds use `app.fontbutler.desktop.FinderSync` and the titles **Install** and **Install as…**. Each appex talks only to the `.app` that contains it, over `<app-group>.agent` (release `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync.agent`, test `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync.Test.agent`). The group id itself is not a Mach name the sandbox allows. The main app accepts one code-signing requirement for that flavour: team `A7WWML89LQ` and that appex's identifier. A test menu cannot install into the release app, and a release menu cannot install into the test app. The handoff is not a URL scheme and not an Apple event. The two extensions can be enabled separately. The assert expects the bundle ID, menu titles, and application group that match the marker. A team-prefixed group does not need a provisioning profile under Developer ID (TN3125).

Build a marked 0.3.12 (the version already in `package.json`). Do not commit a version change.

```bash
FONT_BUTLER_TEST_FEED_BUILD=1 npm run release:mac
```

Copy that app aside before the next pack, because the next command replaces `release/`. A test build is `Font Buttler Test.app` with bundle id `app.fontbutler.desktop.test`, so its TCC permissions stay separate from the real app.

```bash
mkdir -p "/Applications/Font Buttler Test"
cp -R "release/mac-arm64/Font Buttler Test.app" "/Applications/Font Buttler Test/"
```

Build a marked higher version without editing `package.json`. The pack script writes electron-builder `extraMetadata.version` from `FONT_BUTLER_TEST_VERSION`.

```bash
FONT_BUTLER_TEST_FEED_BUILD=1 FONT_BUTLER_TEST_VERSION=0.9.0 npm run release:mac
```

Serve `latest-mac.json`, `latest-mac.yml`, and `Font-Buttler-0.9.0-arm64.zip` from `release/` on loopback. Marked test builds write relative filenames into `latest-mac.json` so the local server resolves them against `http://127.0.0.1:8765/`.

```bash
cd release
python3 -m http.server 8765 --bind 127.0.0.1
```

A marked build isolates itself before `app.requestSingleInstanceLock()` and before the app is ready, including after the swap relaunches it with no environment. `userData` becomes `~/Library/Application Support/Font Buttler Test`. When `FONT_BUTLER_DATA` is unset, the library, settings, and API token go in `~/Library/Application Support/Font Buttler Test/data`. Only the packaged `fontButlerTestFeed` marker moves `userData` to Font Buttler Test. No environment variable turns that isolation on. When `FONT_BUTLER_DATA` or `FONTCASE_DATA` is already set, both Cuttler and a marked test build point Electron `userData` at `<that directory>/electron-user-data` (the SingletonLock, `api-endpoint.json`, and Chromium caches). The library stays in the directory that variable names. An unmarked build with neither variable set leaves `userData` at `~/Library/Application Support/Cuttler` and does not invent `FONT_BUTLER_DATA`. On macOS, `NSHomeDirectory` uses `getpwuid`, so a throwaway `HOME` does not move `userData` by itself. Settings → General → App updates shows `TEST BUILD` and that data folder on the version line. Confirm the path before clicking **Update**.

The real Cuttler uses bundle id `app.fontbutler.desktop` and may be running. A marked build uses `app.fontbutler.desktop.test` and the product name `Font Buttler Test`. Its swap relaunches with `open -n`, on both the success path and the restore path, so macOS opens this bundle instead of bringing the other app forward. An unmarked build still uses plain `open`.

A marked build can exercise the logout prompt without logging out. The repo file `build/build-identity.json` has `"testBuild": false`. The pack writes `Contents/Resources/build-identity.json` with `"testBuild": true` only when `FONT_BUTLER_TEST_FEED_BUILD=1`. The running app reads that file. Inside a packaged `.app`, `Contents/Resources/build-identity.json` is the only stamp. A missing, unreadable, unparseable, or non-boolean file is a test build, and that choice is logged once. The copy in `app.asar` is not consulted. Dev and unpackaged runs still read `build/build-identity.json`. No environment variable turns the probe on, and a release build keeps `"testBuild": false`. The release check requires that value to be exactly `false`. After **Clear font caches**, the clear is simulated whether or not `FONT_BUTLER_DATA` is set. `atsutil databases -removeUser` does not run, the result is `cleared: false` and `simulated: true`, and the skip is logged. That includes a test build opened from Finder. `allowRealCacheMutation()` itself is false for that stamp, including when `FONT_BUTLER_NATIVE_CACHES=1`, so Office and Adobe clears leave the live caches in place too. `requestMacLogout()` itself runs the probe for every caller. Settings and the menu still choose that probe from the clear result. The same **Log out now** button then sends `tell application "System Events" to count processes` instead of a logout. `/api/session/logout` runs the probe and does not run the logout script. macOS shows the Automation prompt. **Don't Allow** returns -1743 and opens the failure dialog. If the prompt is still open after 30 seconds, the still-waiting notice appears and the Apple event keeps running. **Allow** shows **Test build: logout would start now**. The app does not show the normal logout success state, and it does not quit or log out.

Reset that prompt before trying **Don't Allow** again:

```bash
tccutil reset AppleEvents app.fontbutler.desktop.test
```

The feed variable has to reach the first process. LaunchServices does not keep the shell environment, so `FONT_BUTLER_UPDATE_FEED_URL=... open "Font Buttler Test.app"` does not pass it. Run the binary directly:

```bash
FONT_BUTLER_UPDATE_FEED_URL=http://127.0.0.1:8765/ "/Applications/Font Buttler Test/Font Buttler Test.app/Contents/MacOS/Font Buttler Test"
```

Or pass it with `open --env`:

```bash
open --env FONT_BUTLER_UPDATE_FEED_URL=http://127.0.0.1:8765/ "/Applications/Font Buttler Test/Font Buttler Test.app"
```

Click **Update**. The app installs the zip in place only when the bundle version inside the zip equals `0.9.0`. The relaunched app stays on the test data folder. `open -n` does not pass the feed URL. Launch the binary the same way to point it at the feed again.

Install and Switch of fonts are not part of this path. Offline, GitHub API failures, or a private-repo 404 without a token stay a quiet no-update: no crash, no toast, no Install/Switch/auth churn. A last-good check is kept if one exists.

## How to cut a signed release

Signed releases are built on the release Mac (the machine whose login keychain has `Developer ID Application: DANIEL QUISEK (A7WWML89LQ)`). GitHub Actions does not have that certificate or the notary profile, and its publish step refuses an ad-hoc package.

Run the release build from a clean worktree of `origin/main` (after the version bump is on `main`):

```bash
git fetch origin main
git worktree add ~/git/font-butler-release origin/main
cd ~/git/font-butler-release
npm ci
```

### One-time: store notary credentials

On that Mac, store an app-specific password in the login keychain. `notarytool` prompts for the password. Do not commit it, do not put it in a log, and do not put a `.p12` or an API key in the repo.

```bash
xcrun notarytool store-credentials font-butler-notary \
  --apple-id <your-apple-id> \
  --team-id A7WWML89LQ
```

The profile name is `font-butler-notary`. If it lives in a keychain other than the default login keychain, set `APPLE_KEYCHAIN` to that keychain’s path when you pack. Do not set `APPLE_ID` or `APPLE_APP_SPECIFIC_PASSWORD` in the environment. The pack scripts delete those variables and pass only the keychain profile.

### Each release

1. Bump `version` in `package.json` (semver, no leading `v`).
2. Commit that bump on `main` and push it.
3. From the clean worktree above, tag that commit and push the tag. The tag name is `v` plus the `version` field in `package.json`. `npm run publish:mac` does not create the tag. Before it uploads, it reads that tag from origin with `git ls-remote origin refs/tags/v<version>^{}` and, when that tag is lightweight, falls back to `refs/tags/v<version>`. It does not read a local tag. That commit must equal `git rev-parse HEAD`. If the tag is missing, its name is not `v` plus `package.json` `version`, it points at a different commit, or the checkout has modified tracked files or untracked files that are not ignored, the command prints both SHAs when it has them and stops. It does not create or change the draft.

   ```bash
   version="$(node -p "require('./package.json').version")"
   git tag "v${version}"
   git push origin "v${version}"
   ```

4. The release build has to run from a clean checkout of the tag. Build the signed app there:

   ```bash
   npm run release:mac
   ```

   `release:mac` sets `APPLE_KEYCHAIN_PROFILE=font-butler-notary` when that variable is unset, then runs the same prepare steps as `npm run dist` (`build`, bundled Python, Finder and session-font addons) and packs with electron-builder `--publish never`. Signing is forced. If the Developer ID certificate is missing, or signing or notarizing fails, the command stops. It does not fall back to ad-hoc. After a successful pack it runs `scripts/assert-notarized-mac-release.mjs`.

5. Verify the app, the DMG, and the update zip (Apple silicon build; the bundle is `release/mac-arm64/Cuttler.app`):

   ```bash
   APP="release/mac-arm64/Cuttler.app"
   DMG="release/Font-Buttler-$(node -p "require('./package.json').version")-arm64.dmg"
   codesign --verify --deep --strict --verbose=2 "$APP"
   codesign -d --entitlements :- "$APP"
   spctl -a -vv -t exec "$APP"
   spctl -a -vvv -t exec "$APP"
   xcrun stapler validate "$APP"
   xcrun stapler validate "$DMG"
   ```

   `codesign -d --entitlements :-` should show `allow-jit`, `com.apple.security.automation.apple-events`, and the release application group `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync`. It should not show `allow-unsigned-executable-memory`, `disable-library-validation`, or `get-task-allow`. A test-feed pack uses `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync.Test` instead, on both the app and the appex. `spctl -a -vv` should report `Notarized Developer ID`. `stapler validate` should pass on both the app and the DMG.

   Nested code is signed with the same identity. Spot-check one of each:

   ```bash
   codesign --verify --verbose=2 "$APP/Contents/Frameworks/Cuttler Helper (Renderer).app"
   codesign --verify --verbose=2 "$APP/Contents/Resources/app.asar.unpacked/electron/finder-services.node"
   codesign --verify --verbose=2 "$APP/Contents/Resources/python/bin/python3"
   codesign --verify --deep --strict --verbose=2 "$APP/Contents/PlugIns/Font Buttler Finder Sync.appex"
   codesign -dv --verbose=4 "$APP/Contents/PlugIns/Font Buttler Finder Sync.appex"
   codesign -d --entitlements :- "$APP/Contents/PlugIns/Font Buttler Finder Sync.appex"
   ```

   The appex entitlements are `com.apple.security.app-sandbox` and `com.apple.security.application-groups`, with that build's group as the only string. `codesign -dv` on it shows team `A7WWML89LQ`, the same Developer ID authority as the app, and the hardened runtime. The appex is package type `XPC!`. `spctl -t exec` on that path prints `rejected (the code is valid but does not seem to be an app)` and never prints `Notarized Developer ID`. `stapler validate` on the appex prints `does not have a ticket stapled to it`, because the ticket is on the enclosing app and the DMG. Notarization of the appex is `spctl` reporting `Notarized Developer ID` for the app. A test-feed pack (`FONT_BUTLER_TEST_FEED_BUILD=1`) uses bundle ID `app.fontbutler.desktop.FinderSync.Test` instead of `app.fontbutler.desktop.FinderSync`.

6. Upload a draft from the release Mac. This checks the staple for `Font-Buttler-<version>-arm64` only. A raw `gh release upload` is not the upload path. Another version’s `.dmg` or `.zip` left in `release/` stops the command. If `v<version>` is already a published GitHub Release, the command stops and does not replace its files.

   ```bash
   npm run publish:mac
   ```

   If GitHub has no Release for `v<version>`, the command creates a draft with `gh release create v<version> --verify-tag --draft`, uploads the files, checks that the draft lists them and no other assets, and stops. It does not publish. `/releases/latest` skips drafts, so it does not show a release without a DMG. Resuming a draft stops before upload when that draft already has an asset this command does not upload. The command does not delete those assets.

   The command enforces that the draft's assets are exactly these files, and no others:

   - `Font-Buttler-{version}-arm64.dmg` (signed, notarized, and stapled)
   - `Font-Buttler-{version}-arm64.zip` (the stapled app; this is the update-feed file)
   - `Font-Buttler-{version}-arm64.zip.blockmap`
   - `latest-mac.yml` (sha512 and size for the zip and the DMG; the app checks this before it opens or swaps anything)

   The DMG blockmap is deleted after electron-builder returns, because stapling changes the DMG bytes and the blockmap is not regenerated. `npm run publish:mac` deletes a leftover `*.dmg.blockmap` and does not upload one. Auto-install is off, so nothing reads that file.

7. Download the DMG from the draft Release and open it. After that file is the one you want to ship, publish the Release yourself. This step is not part of `npm run publish:mac`.

   ```bash
   version="$(node -p "require('./package.json').version")"
   gh release edit "v${version}" --draft=false
   ```

   Then confirm `/releases/latest` returns it and that its assets include the DMG.

### Release notes

`npm run publish:mac` writes this text when it creates the Release. People on an ad-hoc build download this version by hand once. Do not turn on auto-install.

```text
This build is signed with Developer ID and notarized by Apple.

If you are on Cuttler 0.3.8 or earlier, download this version manually once and replace the app. Those builds were ad-hoc signed, and their Update badge does not install. After this signed version is the one you run, later releases install from the Update badge next to Settings.

Uninstall and unlink removes an installed font from the library and leaves its source file on disk. It is on the font card menu, the selection bar, and the inspector, asks first, and is recorded in Activity. Watch folders do not import that file again until you add it back (#73).

The Activity count in the sidebar is hidden until you check Show total (#73).

Settings shows a Trials label for the Displaay retail trial and Valid token once a retail token is checked (#73).

The drop overlay appears only when you drag font files, and no longer gets stuck (#73).

Variable fonts that mix upright and italic instances, such as Bagoss Collection VF, morph smoothly on hover (#73).

Retail sync, updates, and uninstalls are recorded in Activity (#73).
```

Tag push still starts [`.github/workflows/release.yml`](../.github/workflows/release.yml). That job runs tests on Ubuntu and `npm run dist` on a macOS runner. The runner has no Developer ID certificate, so `npm run dist` ad-hoc signs and does not notarize. Before `softprops/action-gh-release`, `scripts/assert-notarized-mac-release.mjs` fails that job. GitHub Actions cannot publish an ad-hoc or un-notarized build. The signed files are uploaded as a draft by `npm run publish:mac` on the release Mac. A person publishes that draft only after checking the downloaded DMG.

`npm run release:mac` and `npm run dist` both pass `--publish never`. electron-builder still writes `latest-mac.yml` and the zip blockmap. Do not run `electron-builder --publish always`.

To package on GitHub Actions without publishing, open **Actions → Release → Run workflow** and leave **publish** off. That package is the ad-hoc fallback and is not a release.

## Signing

electron-builder is 26.15.3 (`@electron/notarize` 2.5.0). No upgrade. `mac.notarize: true` turns on the built-in notarize step. That step runs only when one of electron-builder’s credential sets is present. This repo uses the keychain profile:

- `APPLE_KEYCHAIN_PROFILE` (required for notarization)
- `APPLE_KEYCHAIN` (optional; default is the login keychain)

`@electron/notarize` submits the `.app`, waits, and staples the ticket onto the bundle before the dmg and zip are built. The zip is created from that stapled app and is not modified afterwards. The dmg is then Developer ID signed (`dmg.sign: true` only on this notarized path), notarized, and stapled in the `afterAllArtifactBuild` hook. That hook does not submit the zip to notarytool: that would wrap it in another zip and break the blockmap. It also does not rewrite `latest-mac.yml`. electron-builder 26.15.3 writes that file in `publishManager.awaitTasks()`, which runs after the hook, and the sha512 it records for the dmg is the pre-staple hash. After the builder process has returned, `scripts/mac-pack.mjs` rewrites sha512 and size for the stapled dmg and the zip from the bytes on disk, deletes the stale dmg blockmap, and then runs `scripts/assert-notarized-mac-release.mjs`. That check hashes the dmg and zip on disk and fails if either sha512 or size differs from `latest-mac.yml`. The top-level sha512 stays the zip.

### Identity

`mac.identity` is `DANIEL QUISEK (A7WWML89LQ)`. That is electron-builder’s format: the `Developer ID Application:` prefix must not be included. The name is pinned so auto-discovery cannot pick an Apple Development certificate on the same Mac.

`hardenedRuntime` is `true`. Entitlements are `build/entitlements.mac.plist` for the app and, via `entitlementsInherit`, for nested binaries electron-builder signs. `mac.signIgnore` skips only `FontButtlerFinderSyncAgent.app`, which `afterPack` signs itself.

### Entitlements

The Developer ID plist has `com.apple.security.cs.allow-jit`, `com.apple.security.automation.apple-events`, and `com.apple.security.application-groups`. `allow-jit` is what V8 on Apple silicon needs (MAP_JIT, Electron 20+). `apple-events` is what the logout probe needs to talk to System Events. The application group is not the Mach service name. The appex looks up `<group>.agent`. A lookup of the group id is denied by the app sandbox (`deny mach-lookup`). The app plist and the appex plist both use the team-prefixed id `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync`. macOS 15 asks to access data from other apps when that id is not team-prefixed. The group is Font Buttler's own container, and the extension does not open another app's container. A test-feed pack swaps both `entitlements` and `entitlementsInherit` to `build/entitlements.mac.test-feed.plist`, whose group is `A7WWML89LQ.group.app.fontbutler.desktop.FinderSync.Test` and which still has `apple-events`, and the appex is signed with that same group. `package.json` itself keeps the release plist. The same file is `entitlementsInherit`, so the Renderer, GPU, and Utility helpers get the group and `allow-jit`. The Finder Sync agent is signed separately with the group and without `allow-jit`. `mac.type` stays the default `distribution`. `get-task-allow` is not in the plist, and distribution signing does not inject it.

`allow-unsigned-executable-memory` is not set. `@electron/osx-sign` puts that key only on its plugin-helper default, for Pepper and Widevine. The main app, Renderer, and GPU defaults are `allow-jit` alone. Cuttler does not load plugins.

`disable-library-validation` is not in the release plist. A Developer ID build re-signs the whole bundle with one team, so library validation should accept Electron’s frameworks, the unpacked `.node` addons, and the bundled Python Mach-O files. The ad-hoc plist does set it, because an ad-hoc signature has no team and hardened runtime would otherwise refuse those libraries. That file is used only when `npm run dist` has no Developer ID certificate and no notary profile.

The publish check rejects `get-task-allow` and `disable-library-validation` on the app. Any new entitlement on the app, `disable-library-validation` included, has to change `scripts/assert-notarized-mac-release.mjs` and its tests in the same pull request. Do not add a key to the app plist and leave the check as it is.

The Finder Sync appex is a separate sandboxed bundle. `build/entitlements.finder-sync.plist` is the release template: `com.apple.security.app-sandbox` plus the release application group. The pack writes the flavour's plist at sign time, so a test build gets the `.Test` group and nothing else. It does not inherit `allow-jit`. The publish assert checks that appex inside the notarized, stapled app, DMG, and update zip: Developer ID, team `A7WWML89LQ`, the hardened runtime, `codesign --verify --deep --strict`, and that sandbox plus the matching group. Notarization of the appex is the enclosing app's `Notarized Developer ID`. The appex is not assessed with `spctl -t exec` and is not passed to `stapler validate`. The helper is checked the same way, including the hardened runtime and the absence of `allow-jit`.

### What gets signed

`@electron/osx-sign` walks `Contents` and signs Mach-O files, `.app` bundles, and frameworks, deepest first. `signIgnore` skips only the Finder Sync agent, which is already signed. No extra `binaries` list is required, because the extra code already lives inside the bundle:

- Electron frameworks and Helper apps. The packaged API is `utilityProcess.fork` in `electron/main.mjs`, so it runs in the signed Utility helper under the hardened runtime. The font parse worker from the analysis work is a `worker_threads` Worker inside that process (`electron/font-analysis-worker.mjs`). It is JavaScript, not its own Mach-O, and it starts only if that helper is signed and has `allow-jit`.
- `finder-services.node`, `finder-sync-receiver.node`, and `session-fonts.node`, compiled in the `afterPack` hook, which runs before signing, and unpacked via `asarUnpack: "**/*.node"`.
- `FontButtlerFinderSyncAgent.app` under `Contents/Helpers`, and one LaunchAgent plist under `Contents/Library/LaunchAgents`. `afterPack` compiles the helper with `clang++ -arch` from the pack arch (a universal pack compiles each slice in a temp directory outside the bundle, joins them with `lipo`, and deletes the slices) and signs it with the hardened runtime and this build's application group, without `allow-jit`. The pack then checks the helper bundle for a Mach-O file other than that executable. electron-builder does not re-sign it. Its Info.plist identifier is `app.fontbutler.desktop.FinderSyncAgent` (or `.FinderSyncAgent.Test`). A test pack writes only the `.Test` plist and removes the release plist from the app being packed. Runtime registration uses only that flavour's label. `afterSign` checks the plist, the identifier, and the group. The publish assert checks the same files inside the stapled app, the DMG, and the update zip.
- `Font Buttler Finder Sync.appex` under `Contents/PlugIns`. `afterPack` compiles it with Xcode `swiftc` (`xcrun --sdk macosx swiftc`, entry `_NSExtensionMain`) on the macOS build machine, strips xattrs, then signs the Mach-O and the `.appex` with the sandbox and that build's application group. electron-builder's signer skips `Contents/PlugIns` (that skip is in its own ignore list, not `mac.signIgnore`), so this signature is what the parent app seals. Notarization submits the app with the appex inside. `afterSign` checks the appex is still present and signed, with the bundle ID, Mach service, and menu titles for that build, before the zip and DMG are built. The publish assert checks it again in the stapled app, the DMG, and the update zip, including `codesign --verify --deep --strict` and the Developer ID identity, team, and hardened runtime. Notarization of that nested appex is the enclosing app's `Notarized Developer ID`. The appex must not declare a URL scheme.

The extension monitors the home directory, `/Users/Shared`, `/Volumes`, and each mounted volume from `FileManager.mountedVolumeURLs` (hidden disk images under `/Volumes` included). It adds a mount on `didMount` and drops it on `didUnmount`. Registering `/Volumes` alone does not show the menu on a mounted disk image. It does not monitor `/`, `/Library/Fonts`, or `/System/Volumes` (Data, Preboot, VM). Dropbox and iCloud Drive are File Provider domains, and a Finder Sync menu often does not appear inside them. Adding those folders to `directoryURLs` does not fix that, so they are not monitored. Services stay the fallback: inside a Dropbox or iCloud folder, use right-click > Services > Install. Confirm that menu absence on a Mac where Dropbox and iCloud Drive are signed in.

`NSXPCListener` only receives a Mach name that launchd vends. The Electron process does not listen on the app-group name. On launch, macOS 13 and later, the app calls `SMAppService.agent` for this flavour's `Contents/Library/LaunchAgents/<label>.plist` only when that agent is not already enabled or waiting for approval, or when this app's bundle path differs from the path stored in the app's data directory (`finder-sync-agent.json`: `appBundlePath`, `helperPath`, `version`, and `machService`) after the last successful register. A second launch from the same path does not unregister or register when `machService` is already `<group>.agent`. A record from 0.4.0, or from a 0.4.1 build that still vended the bare group id, has no `machService` or the old name. That launch calls `unregisterAgent` then `registerAgent`. Unregister tells Background Task Management to drop the copied plist, so launchd stops vending the bare group id. Register submits the plist in this app. The saved record then stores `machService`. A later version bump that keeps the same service name does not register again. The app does not read `launchctl print`. A settings checkbox can unregister it; the app keeps running either way. That plist sets `BundleProgram` to the helper and `MachServices` to `<group>.agent`. `RunAtLoad` is false, so launchd starts the helper when the appex looks the name up. While the status is `requires-approval`, Settings shows one step whose button calls `SMAppService.openSystemSettingsLoginItems()`, and the prompt says to use Services until the login item is on. Turning the item off later returns the same hint. macOS 11 and 12 have no `SMAppService`. The appex hides its menu there, and the app does not fall back to an in-process Mach listener.

The helper's XPC listener calls `NSXPCConnection.setCodeSigningRequirement` on macOS 13 and later, with `anchor apple generic and certificate leaf[subject.OU] = "A7WWML89LQ" and identifier "<this build's appex id>"`. The current SDK has no public `auditToken` on `NSXPCConnection`. A process id is not used in its place, because a pid can be reused. The XPC runtime enforces that requirement against the peer, and the listener refuses the connection when the method is unavailable. It accepts one appex identifier per flavour. `pingWithReply:` answers in the helper and does not install anything. `submitAction:paths:requestId:reply:` forwards `{action, paths, requestId}` to the running app over a unix socket in `fontbutler-fs` under the per-user temporary directory (`sockaddr_un` is 104 bytes, which the group-container path does not fit). That directory is created with `mkdir` mode `0700`. If it already exists, it is left unchanged and the bind is refused unless `lstat` shows a directory owned by this user, mode `0700`, and not a symlink. The socket inside it is mode `0600`. The process umask is not changed. On startup the app unlinks a leftover socket only when that path is a socket owned by the same user, then binds. The app checks the socket peer with `LOCAL_PEERTOKEN` and `SecCodeCopyGuestWithAttributes(kSecGuestAttributeAudit)`, `SecRequirementCreateWithString`, and `SecCodeCheckValidity` using `kSecCSStrictValidate`, against the helper's identifier. The helper checks the other end the same way against `app.fontbutler.desktop`. File mode is not the authorization check, and neither side uses a process id. Each click has one request id. The app keeps at most 256 ids for about two minutes, records an id only after the install is queued, and ignores a repeat. If the helper is not running, the appex logs the fixed message and the XPC domain and code with `%{public}`, and writes `login-items` to `finder-sync-pending-error.json` in the app-group container. The next launch of this build reads that file and shows it once. The helper never starts on a denied lookup, so it cannot write the Application Support copy or show a dialog itself. If the app bundle is missing, the helper tries `openApplication` once for that click. The helper does not post notifications, because that would ask for permission as a separate app. It sends an error code to the running app (`missing-app`, `not-running`, `login-items`, or `unknown-action`). The app shows only the fixed message for that code, using Font Buttler's existing notification permission, or an in-app dialog when notifications are off or denied. The same code is skipped for a short window, then a later click can show it again. When the app cannot be reached, the helper logs the error and writes those codes to `finder-sync-pending-error.json` in the app's data directory. The file is created mode `0600`. The app opens it with `O_NOFOLLOW`, requires a regular file from `fstat`, and ignores a symlink, a file over 8 KB, an unknown code, or a malformed record. At most five entries are kept. The next launch shows the known codes once and deletes the file. A record that only has the old `program` field is compared with the current helper path once, then rewritten with `appBundlePath`. The missing-app message is “Font Buttler couldn't be found. Open it once from its new location.” A folder deeper than 10 levels is refused. A URL open is ignored. The app queues an accepted handoff until the API is up. It refuses more than 500 files or 2 GB, re-checks each path (regular font file, or a real folder, no symlink component except the standard `/tmp` and `/var` links, and the same inode on the descriptor opened with `O_NOFOLLOW`), then calls the same `runFinderInstall` path Services use. A folder is imported as a folder. The extension does not install anything itself.

`scripts/finder-sync-roundtrip-check` is the signed-build check. `--finder-sync-agent-status` is read-only: it prints the agent status and does not register, unregister, or save. The script then launches the full app, which registers the Finder Sync LaunchAgent on a normal start, connects a Developer ID client signed as the appex identifier, sends a ping, submits one temporary font through the helper and the socket, then repeats with an ad-hoc client and a Developer ID client signed as a different identifier. Both negative runs must report `NSCocoaErrorDomain` 4097, or 4099 on older macOS. `rejected: connection invalidated` means launchd did not vend the Mach service, and is not counted as a requirement rejection. The positive client's `ping ok` is the proof that the service was vended. The script kills the app it launches. A throwaway `HOME` does not isolate this on macOS. `NSHomeDirectory` uses `getpwuid`, so Electron `userData` stays in the real Application Support directory unless `FONT_BUTLER_DATA` is set, and that variable only moves `userData` and the library. `SMAppService`, `pluginkit`, the app group containers, and the `DARWIN_USER_TEMP_DIR` socket are per user. Only a separate macOS user account isolates registration. Tester runs should use one. The script refuses to start, with a reason and a non-zero exit, when `Cuttler`, `Font Buttler`, or `Font Buttler Test` is already running, or when the LaunchAgent label is registered for a bundle other than the one under test. Confirm on a Mac that launchd vends the Mach service to the helper, that the roundtrip prints `ping ok` and `submit ok`, that a cold launch still installs, and that each flavour installs only into its own app.

If the extension is disabled in System Settings, Finder does not launch it, so there is no menu and nothing to crash. Launch leaves a disabled extension disabled. A translocated copy, a copy running from `/Volumes` (a disk image or an install on `/Volumes/<external drive>`; holding those is intentional), or a launch whose caller set `FONT_BUTLER_DATA` or `FONTCASE_DATA` does not call `registerAgent`, does not unregister the existing login item, and does not run `pluginkit -a`. The skip is one info line. Moving the app into `/Applications` still re-registers. Otherwise, if the app is moved, the next launch re-registers the appex with `pluginkit -a` only when pluginkit still has this bundle ID enabled at a different path. The menu items are built from the appex that is actually running, and the parent app is that appex's containing `.app`, not a hardcoded Applications path. Finder can keep a stale plugin loaded until it is relaunched; that reload has to be checked on a Mac.
- The bundled CPython under `Contents/Resources/python` (`extraResources`). Scripts are not Mach-O and are not signed; `python3` and its `.so` / `.dylib` files are.

Do **not** set `CSC_IDENTITY_AUTO_DISCOVERY=false`. That skips signing and leaves Electron’s linker-signed binaries inside an unsigned bundle. Gatekeeper then reports the download as damaged until `xattr -cr`. Both pack scripts set `COPYFILE_DISABLE=1`, and the after-pack hook strips copyable xattrs before signing so resource forks are not sealed into the bundle. The after-artifact hook strips xattrs on the zip, then notarizes the DMG. It does not strip the DMG, it does not strip anything after the staple, and it does not write `latest-mac.yml`.

### The DMG and the zip

Both release files carry the notarized, stapled app.

electron-builder notarizes during `sign()`, staples the `.app`, then builds the zip and the dmg. On macOS the zip target uses `zip -r -y`, which keeps the frameworks’ symlinks and the ticket embedded in the app bundle. The zip is not notarized as a zip and is not rewritten, so `xcrun stapler validate` on the app inside the zip passes and the zip blockmap still matches.

The dmg is a separate signed artifact. `dmg.sign` stays unset in `package.json` (ad-hoc and unsigned local packs must not sign a disk image; the identity `"-"` is a dangerous `find-identity` qualifier). The notarized pack writes a config file with `dmg.sign` set to boolean `true`. Passing `-c.dmg.sign=true` does not work: the CLI value stays the string `"true"`, and electron-builder checks `=== true`. After the dmg is signed, the artifact hook submits it to notarytool and staples it. `xcrun stapler validate` then passes on the dmg file itself. `signDmg` returns without throwing when it cannot find an identity, so the hook checks the Developer ID authority and throws before notarizing. A missing or rejected staple fails the build.

### Local and CI builds

On Linux, `npm run dist` without a notary profile skips macOS signing. `npm run release:mac`, and `npm run dist` with `APPLE_KEYCHAIN_PROFILE` set, exit before they pack.

| Command | Certificate missing | Certificate present, no profile | Profile set, or `release:mac` |
| --- | --- | --- | --- |
| `npm run build` | Does not sign or pack | Does not sign or pack | Does not sign or pack |
| `npm run dist` | Ad-hoc sign (`identity: "-"`), hardened runtime, `build/entitlements.mac.adhoc.plist`. Notarization off. Local only. | Developer ID sign, no notarization. Local only. | Developer ID, `forceCodeSigning`, notarize the app, sign and staple the DMG. Missing certificate or a failed sign/notarize stops the build. Not an ad-hoc fallback. Off macOS, the command errors. |
| `npm run release:mac` | Fails. No ad-hoc fallback. | — | Developer ID, profile `font-butler-notary` when unset, notarize, staple the app and the DMG, rewrite `latest-mac.yml` from the files on disk, then the notarization assert. macOS only. |
| `npm run publish:mac` | Refuses to upload | Refuses to upload | Uploads a draft after `stapler validate` passes on the app, the DMG, the app inside the DMG, and the app inside the zip, `spctl` reports Notarized Developer ID, and `latest-mac.yml` sha512 and size match the DMG and zip on disk. Does not upload a DMG blockmap. Leaves the Release as a draft. |

Notarization runs only when `APPLE_KEYCHAIN_PROFILE` is set. `npm run dist` does not set it. Setting the profile, including a leftover one in the environment, selects the notarized path. A half-set `APPLE_ID` / API-key trio is removed from the pack environment so it cannot abort a local build or leak into the pack. The only notary credentials this repo passes through are the keychain profile and optional `APPLE_KEYCHAIN`.

`npm run electron` and `npm run dev` are unsigned dev runs. They do not call electron-builder.

## Installing the next version

`latest-mac.yml` is the checksum feed for the click. The app does not poll it in the background and does not download until the Update badge is clicked. `autoInstall` stays `"parked"`. `startParkedAutoInstall()` throws. `electron/main.mjs` does not reference `electron-updater`, `autoDownload`, or `autoInstallOnAppQuit`.

The in-place swap is a small shell script that runs after this process exits. It moves the current app aside, moves the verified app into place, and puts the old app back if that second move fails. It does not edit the running bundle in place.

Anyone on 0.3.8 or earlier (every ad-hoc GitHub Release, and any `npm run dist` from a machine without the Developer ID certificate) has a non-clickable or non-installing badge. They download this notarized version manually once and replace the app. The release notes above are the place that says so. A Developer ID designated requirement is stable for team `A7WWML89LQ`; an ad-hoc designated requirement is not, which is why that first signed build cannot be applied by the updater inside an older ad-hoc app. After the signed app is what you run, the next click can replace it, as long as it is not launched from the DMG.
