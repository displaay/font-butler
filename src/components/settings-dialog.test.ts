import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import type { AppSettings } from '../lib/types.ts'

const CATEGORIES = [
  ['APP', ['General', 'Appearance', 'Library']],
  ['FONTS', ['Installation', 'Watch folders', 'Integrations', 'Displaay', 'Catalog', 'Access']],
  ['DATA', ['Export', 'Restore', 'Caches', 'History']],
] as const

test('settings navigation lists the thirteen subcategories in three groups', () => {
  const source = readFileSync(new URL('./SettingsDialog.tsx', import.meta.url), 'utf8')
  assert.match(source, /aria-label="Settings categories"/)
  assert.match(source, /data-settings-category=\{item\.id\}/)
  for (const [group, labels] of CATEGORIES) {
    assert.match(source, new RegExp(`group: '${group}'`))
    for (const label of labels) assert.match(source, new RegExp(`label: '${label.replace(' ', '\\s')}'`))
  }
  assert.match(source, /highlightFinderSync[\s\S]*setCategory\('integrations'\)/)
  assert.match(source, /highlightWatchFolders[\s\S]*setCategory\('folders'\)/)
  assert.match(source, /highlightAppUpdate[\s\S]*setCategory\('general'\)/)
  assert.match(source, /id="finder-sync-settings"/)
  assert.match(source, /aria-label="Finder menu in Login Items"/)
  assert.match(source, /WATCH_FOLDER_ACTIONS/)
  assert.match(source, /GLOBAL_AUTO_REINSTALL_DESCRIPTION/)
  assert.match(source, /section=\{category === 'catalog' \|\| category === 'access' \? category : 'displaay'\}/)
  assert.match(source, /bg-black\/20/)
  assert.match(source, /w-\[196px\]/)
})

function settings(): AppSettings {
  return {
    version: 1,
    watchFolders: [],
    folders: [],
    defaultView: 'list',
    defaultSort: 'name',
    installAfterUpload: true,
    installWatchFolderFonts: true,
    theme: 'system',
    menuBarIcon: true,
    openAtLogin: false,
    clearOfficeFontCache: true,
    clearAdobeFontCache: true,
    autoReinstallOnUpdate: false,
    nativeNotifications: false,
    watchDocumentOpens: false,
    onboardingCompleted: true,
    revisionBudgetBytes: 1024 * 1024 * 1024,
    activityRetentionDays: 90,
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('settings dialog renders each subcategory and keeps its controls', async () => {
  const dom = new Window({
    url: 'http://127.0.0.1:43181/',
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
    },
  })
  const view = dom as unknown as Window & typeof globalThis
  const keepNodeBuiltins = new Set(['AbortController', 'AbortSignal', 'Array', 'Date', 'Error', 'Function', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Promise', 'RegExp', 'Set', 'String', 'Symbol', 'URL', 'URLSearchParams', 'WeakMap', 'WeakSet'])
  for (const key of new Set([
    ...Object.getOwnPropertyNames(view),
    ...Object.getOwnPropertyNames(Object.getPrototypeOf(view)),
  ])) {
    if (!/^[A-Z]/.test(key) || keepNodeBuiltins.has(key)) continue
    try {
      ;(globalThis as Record<string, unknown>)[key] = (view as unknown as Record<string, unknown>)[key]
    } catch {
      // Some window accessors are not writable from Node.
    }
  }
  globalThis.window = view
  globalThis.document = view.document
  globalThis.getComputedStyle = view.getComputedStyle.bind(view)
  globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
  globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/bootstrap')) return jsonResponse({ token: 'test-token', settings: settings() })
    if (url.includes('/api/settings')) {
      return jsonResponse({
        settings: settings(),
        officeFontCache: { path: '/tmp/Office/FontCache', exists: true },
        adobeFontCache: { exists: false, paths: [], roots: ['/tmp/Adobe'] },
        destinations: { destinations: [], investigation: [] },
      })
    }
    if (url.includes('/api/backup/preview')) {
      return jsonResponse({
        preview: {
          includesFonts: true,
          catalogEntries: 2,
          fontFiles: 4,
          projects: 0,
          familyTags: 0,
          savedFilters: 0,
          uncompressedSize: 2048,
          missingFiles: [],
          skippedProtected: [],
        },
      })
    }
    if (url.includes('/api/retail/status')) {
      return jsonResponse({
        status: {
          enabled: false,
          autoCheckMinutes: 60,
          autoInstallUpdates: true,
          configured: false,
          hasToken: false,
          mode: null,
          workerBaseUrl: 'https://w.displaay.net',
          checkedAt: null,
          syncedAt: null,
          pending: 0,
          drift: [],
          skipped: [],
          error: null,
          fonts: [],
          disabledGlyphsFiles: [],
          familyFormats: {},
          collisions: [],
          incomplete: false,
          progress: null,
          eulaConsentVersion: null,
          eulaConsentAt: null,
        },
      })
    }
    return jsonResponse({ error: `unexpected ${url}` }, 404)
  }

  const { createElement, act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { SettingsDialog } = await import('./SettingsDialog.tsx')

  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(
        createElement(SettingsDialog, {
          open: true,
          onOpenChange: () => {},
          settings: settings(),
          onSettingsChange: () => {},
          onCheckAppUpdate: () => {},
        }),
      )
    })

    const labels = [...CATEGORIES.flatMap(([, items]) => items)]
    for (const label of labels) {
      const tab = [...document.querySelectorAll('[role="tab"]')].find((node) => node.textContent?.includes(label))
      assert.ok(tab, `missing settings tab ${label}`)
      await act(async () => {
        tab.dispatchEvent(new view.MouseEvent('click', { bubbles: true }))
      })
      const title = document.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')
      const selected = document.getElementById(title ?? '')
      assert.equal(selected?.textContent?.includes(label), true, `pane title for ${label}`)
      assert.equal(tab.getAttribute('aria-selected'), 'true')
    }

    const installation = [...document.querySelectorAll('[role="tab"]')].find((node) =>
      node.textContent?.includes('Installation'),
    )
    await act(async () => {
      installation?.dispatchEvent(new view.MouseEvent('click', { bubbles: true }))
    })
    assert.match(document.body.textContent ?? '', /Activate after adding/)
    assert.match(document.body.textContent ?? '', /Automatically reinstall when an update is detected/)
    assert.match(document.body.textContent ?? '', /Default install destination/)
    assert.match(document.body.textContent ?? '', /Adobe folder/)

    const general = [...document.querySelectorAll('[role="tab"]')].find((node) => node.textContent?.trim() === 'General')
    await act(async () => {
      general?.dispatchEvent(new view.MouseEvent('click', { bubbles: true }))
    })
    assert.match(document.body.textContent ?? '', /Icon in menu bar/)
    assert.match(document.body.textContent ?? '', /Allow notifications/)
    assert.match(document.body.textContent ?? '', /Start onboarding/)
    assert.match(document.body.textContent ?? '', /Check for updates/)

    const caches = [...document.querySelectorAll('[role="tab"]')].find((node) => node.textContent?.includes('Caches'))
    await act(async () => {
      caches?.dispatchEvent(new view.MouseEvent('click', { bubbles: true }))
    })
    assert.match(document.body.textContent ?? '', /Remove MS Office cache/)
    assert.match(document.body.textContent ?? '', /Clear font caches/)
    assert.match(document.body.textContent ?? '', /Clear all font caches/)
  } finally {
    await act(async () => {
      root.unmount()
    })
    host.remove()
    await dom.happyDOM.close()
  }
})

test('a retail failure stays visible on Access, Catalog, and Displaay', async () => {
  const dom = new Window({
    url: 'http://127.0.0.1:43181/',
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
    },
  })
  const view = dom as unknown as Window & typeof globalThis
  const keepNodeBuiltins = new Set(['AbortController', 'AbortSignal', 'Array', 'Date', 'Error', 'Function', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Promise', 'RegExp', 'Set', 'String', 'Symbol', 'URL', 'URLSearchParams', 'WeakMap', 'WeakSet'])
  for (const key of new Set([
    ...Object.getOwnPropertyNames(view),
    ...Object.getOwnPropertyNames(Object.getPrototypeOf(view)),
  ])) {
    if (!/^[A-Z]/.test(key) || keepNodeBuiltins.has(key)) continue
    try {
      ;(globalThis as Record<string, unknown>)[key] = (view as unknown as Record<string, unknown>)[key]
    } catch {
      // Some window accessors are not writable from Node.
    }
  }
  globalThis.window = view
  globalThis.document = view.document
  globalThis.getComputedStyle = view.getComputedStyle.bind(view)
  globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
  globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/api/bootstrap')) return jsonResponse({ token: 'test-token' })
    if (url.includes('/api/retail/configure')) return jsonResponse({ error: 'Token was rejected' }, 400)
    return jsonResponse({ error: `unexpected ${url}` }, 404)
  }

  const { createElement, act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { RetailPane } = await import('./RetailPane.tsx')

  const retailStatus = {
    enabled: true,
    autoCheckMinutes: 60,
    autoInstallUpdates: true,
    configured: true,
    hasToken: false,
    mode: 'trial' as const,
    workerBaseUrl: 'https://w.displaay.net',
    checkedAt: '2026-01-01T00:00:00.000Z',
    syncedAt: null,
    pending: 0,
    drift: [],
    skipped: [],
    error: null,
    fonts: [],
    disabledGlyphsFiles: [],
    familyFormats: {},
    collisions: [],
    incomplete: false,
    progress: null,
    eulaConsentVersion: null,
    eulaConsentAt: null,
  }
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  let section: 'access' | 'catalog' | 'displaay' = 'access'
  function render() {
    root.render(
      createElement(RetailPane, {
        section,
        status: retailStatus,
        busy: false,
        onStatus: () => {},
      }),
    )
  }
  try {
    await act(async () => {
      render()
    })
    const input = document.querySelector<HTMLInputElement>('input[placeholder="Retail token"]')
    assert.ok(input, 'worker token field')
    const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      setter?.call(input, 'secret-token')
      input.dispatchEvent(new view.InputEvent('input', { bubbles: true }))
    })
    const save = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Save')
    assert.ok(save instanceof view.HTMLButtonElement, 'save token button')
    assert.equal(save.disabled, false)
    await act(async () => {
      save.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    assert.match(document.body.textContent ?? '', /Token was rejected/)

    section = 'catalog'
    await act(async () => {
      render()
    })
    assert.match(document.body.textContent ?? '', /Token was rejected/)

    section = 'displaay'
    await act(async () => {
      render()
    })
    assert.equal(document.querySelectorAll('[role="alert"]').length, 1)
    assert.match(document.body.textContent ?? '', /Token was rejected/)
  } finally {
    await act(async () => {
      root.unmount()
    })
    host.remove()
    await dom.happyDOM.close()
  }
})
