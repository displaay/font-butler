import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import type { CatalogEntry, FamilyGroup, FontFaceInfo, PreviewPreferences } from '../lib/types.ts'
import { DEFAULT_SPECIMEN } from '../lib/specimen.ts'

const dom = new Window({
  url: 'http://127.0.0.1:43181/',
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
})

const view = dom as unknown as Window & typeof globalThis
globalThis.window = view
globalThis.document = view.document
globalThis.HTMLElement = view.HTMLElement
globalThis.Element = view.Element
globalThis.Node = view.Node
globalThis.DocumentFragment = view.DocumentFragment
globalThis.getComputedStyle = view.getComputedStyle.bind(view)
globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
globalThis.MutationObserver = view.MutationObserver
globalThis.ResizeObserver = view.ResizeObserver
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

Object.defineProperty(document, 'fonts', {
  configurable: true,
  value: {
    check: () => true,
    load: () => Promise.resolve([]),
    ready: Promise.resolve(),
    addEventListener() {},
    removeEventListener() {},
    forEach(callback: (face: { family: string; weight: number; style: string; status: string }) => void) {
      callback({ family: 'preview', weight: 400, style: 'normal', status: 'loaded' })
    },
    status: 'loaded',
  },
})

type PreviewPayload = {
  axes?: Array<{ tag: string; name: string; min: number; default: number; max: number }>
  namedInstances?: Array<{ name: string; coordinates: Record<string, number> }>
  features?: string[]
  characterSet?: number[]
  format?: string
  faces?: CatalogEntry['faces']
}

let previewPayload: PreviewPayload = {
  faces: [],
  format: 'ttf',
  axes: [
    { tag: 'opsz', name: 'Optical size', min: 14, default: 14, max: 32 },
    { tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 },
  ],
  namedInstances: [{ name: 'Regular', coordinates: { opsz: 14, wght: 400 } }],
  features: ['ss01', 'pnum', 'calt', 'kern'],
  characterSet: [65],
}

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input)
  let body: unknown = {}
  if (url.includes('/api/bootstrap')) body = { token: 'test-token' }
  else if (url.includes('/api/revisions')) body = { revisions: [] }
  else if (url.includes('/api/preview-meta')) body = previewPayload
  return new view.Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}) as typeof fetch

const { createElement, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { Inspector, InspectorTabList } = await import('./Inspector.tsx')
const { SpecimenWorkspace } = await import('./SpecimenWorkspace.tsx')

function face(styleName: string, postscriptName: string): FontFaceInfo {
  return {
    familyName: 'Liberation Sans',
    styleName,
    fullName: `Liberation Sans ${styleName}`,
    postscriptName,
    isVariable: false,
    instanceCount: 1,
    instanceNames: [],
    weight: 400,
    italic: false,
  }
}

function entry(status: CatalogEntry['status'] = 'uninstalled'): CatalogEntry {
  return {
    id: 'lib-sans',
    sourcePath: '/tmp/fb-fonts/LiberationSans-Regular.ttf',
    sourceMtimeMs: Date.now() - 60_000,
    sourceSize: 410_800,
    sourceAvailability: 'present',
    sourcePresent: true,
    status,
    faces: [face('Regular', 'LiberationSans')],
    format: 'ttf',
    addedAt: 1,
    updatedAt: 1,
  }
}

function group(item: CatalogEntry): FamilyGroup {
  return {
    key: 'Liberation Sans',
    familyName: 'Liberation Sans',
    entries: [item],
    faces: item.faces,
    isVariable: false,
    instanceCount: 1,
    status: item.status,
    previewEntryId: item.id,
    addedAt: 1,
  }
}

function buttonNamed(root: ParentNode, name: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll('button')].find((button) => button.textContent?.replace(/\s+/g, ' ').trim() === name)
}

async function mount(node: ReturnType<typeof createElement>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(node)
  })
  return {
    host,
    async unmount() {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

function channel(hex: string, start: number): number {
  const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function contrast(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

function luminance(hex: string): number {
  const color = hex.replace('#', '')
  return 0.2126 * channel(color, 0) + 0.7152 * channel(color, 2) + 0.0722 * channel(color, 4)
}

function token(css: string, block: string, name: string): string {
  const section = block === 'dark' ? css.slice(css.indexOf('.dark {')) : css.slice(0, css.indexOf('.dark {'))
  const match = section.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
  assert.ok(match, `${name} in ${block}`)
  return match[1]!
}

test('detail tokens clear contrast floors on their fills', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const pairs: Array<[string, string, number]> = [
    ['--detail-danger', '--detail-danger-fill', 4.5],
    ['--detail-danger', '--detail-danger-fill-hover', 4.5],
    ['--detail-control-ink', '--detail-control', 4.5],
    ['--detail-chip-ink', '--detail-chip', 4.5],
    ['--detail-chip-on-ink', '--detail-chip-on', 4.5],
    ['--detail-primary-ink', '--detail-primary', 4.5],
    ['--row-meta', '--background', 4.5],
    ['--row-meta', '--row-hover', 4.5],
    ['--detail-warn', '--background', 4.5],
    ['--row-dot-idle', '--background', 3],
    ['--row-dot-installed', '--row-hover', 3],
  ]
  for (const block of ['light', 'dark'] as const) {
    for (const [ink, fill, floor] of pairs) {
      const foreground = token(css, block, ink)
      const background = token(css, block, fill)
      const ratio = contrast(foreground, background)
      assert.ok(ratio >= floor, `${block} ${ink} ${foreground} on ${fill} ${background} = ${ratio.toFixed(2)}`)
    }
  }
})

test('inspector tabs use the segmented track and keep all three panes', async () => {
  const panes: string[] = []
  const viewHost = await mount(
    createElement(InspectorTabList, {
      tablistId: 'detail-tabs',
      tabs: ['details', 'tester', 'glyphs'],
      value: 'details',
      onChange: (pane: string) => panes.push(pane),
    }),
  )
  try {
    const tabs = [...viewHost.host.querySelectorAll('[role="tab"]')]
    assert.deepEqual(
      tabs.map((tab) => tab.textContent),
      ['Details', 'Tester', 'Glyphs'],
    )
    assert.equal(viewHost.host.querySelector('[role="tablist"]')?.className.includes('rounded-[8px]'), true)
    assert.equal(tabs[0]?.getAttribute('aria-selected'), 'true')
    tabs[0]?.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    await flush()
    assert.deepEqual(panes, ['tester'])
  } finally {
    await viewHost.unmount()
  }
})

test('font detail keeps actions, information, and opens the tester', async () => {
  const item = entry('uninstalled')
  const panes: string[] = []
  const installed: string[] = []
  const host = await mount(
    createElement(Inspector, {
      group: group(item),
      entry: item,
      statusSummary: null,
      selectedEntryId: item.id,
      onSelectEntry: () => {},
      instanceActions: {
        entries: [item],
        busy: false,
        onInstall: (id: string) => installed.push(id),
        onActivate: () => {},
        onDeactivate: () => {},
        onUninstall: () => {},
        onInstallToAdobe: () => {},
      },
      systemGroup: null,
      busy: false,
      specimen: { ...DEFAULT_SPECIMEN },
      onSpecimenChange: () => {},
      familyDetail: { familyKey: 'Liberation Sans', rating: null, comment: '' },
      onFamilyRating: () => {},
      onFamilyComment: () => {},
      pane: 'details',
      onPaneChange: (pane: string) => panes.push(pane),
      onInstall: () => {},
      onInstallAs: () => {},
      onReinstall: () => {},
      onUninstall: () => {},
      onDeactivate: () => {},
      onActivate: () => {},
      onReveal: () => {},
      onUninstallSystem: () => {},
      onDeactivateSystem: () => {},
      onRevealSystem: () => {},
      onForget: () => {},
      onDeleteFiles: () => {},
    }),
  )
  try {
    assert.equal(host.host.querySelector('[data-detail-header] h2')?.textContent, 'Liberation Sans')
    assert.match(host.host.textContent ?? '', /1 instance · Static · 1 file/)
    assert.match(host.host.textContent ?? '', /Not installed/)
    assert.ok(buttonNamed(host.host, 'Install'))
    assert.ok(buttonNamed(host.host, 'Remove from list'))
    assert.ok(buttonNamed(host.host, 'Delete source files'))
    assert.ok(buttonNamed(host.host, 'Show in Finder'))
    assert.match(host.host.textContent ?? '', /Information/)
    assert.match(host.host.textContent ?? '', /Source/)
    assert.match(host.host.textContent ?? '', /Modified/)
    assert.match(host.host.textContent ?? '', /Size/)
    assert.match(host.host.textContent ?? '', /Format/)
    assert.match(host.host.textContent ?? '', /State/)
    assert.match(host.host.textContent ?? '', /Rating/)
    assert.match(host.host.textContent ?? '', /Comment/)
    assert.match(host.host.textContent ?? '', /1 style/)
    assert.match(host.host.textContent ?? '', /LiberationSans/)
    const open = host.host.querySelector('[data-open-tester]')
    assert.equal(open?.textContent?.includes('Open in Tester'), true)
    assert.equal(open?.querySelector('kbd')?.textContent, 'F')
    await act(async () => {
      ;(open as HTMLButtonElement).click()
    })
    assert.deepEqual(panes, ['tester'])
    const installInstance = buttonNamed(host.host, 'Install instance')
    assert.ok(installInstance)
    await act(async () => installInstance.click())
    assert.deepEqual(installed, ['lib-sans'])
  } finally {
    await host.unmount()
  }
})

test('install instance stays disabled while font work is pending', async () => {
  const item = entry('uninstalled')
  const installed: string[] = []
  const host = await mount(
    createElement(Inspector, {
      group: group(item),
      entry: item,
      statusSummary: null,
      selectedEntryId: item.id,
      onSelectEntry: () => {},
      instanceActions: {
        entries: [item],
        busy: true,
        onInstall: (id: string) => installed.push(id),
        onActivate: () => {},
        onDeactivate: () => {},
        onUninstall: () => {},
        onInstallToAdobe: () => {},
      },
      systemGroup: null,
      busy: true,
      specimen: { ...DEFAULT_SPECIMEN },
      onSpecimenChange: () => {},
      familyDetail: { familyKey: 'Liberation Sans', rating: null, comment: '' },
      onFamilyRating: () => {},
      onFamilyComment: () => {},
      pane: 'details',
      onPaneChange: () => {},
      onInstall: () => {},
      onInstallAs: () => {},
      onReinstall: () => {},
      onUninstall: () => {},
      onDeactivate: () => {},
      onActivate: () => {},
      onReveal: () => {},
      onUninstallSystem: () => {},
      onDeactivateSystem: () => {},
      onRevealSystem: () => {},
      onForget: () => {},
      onDeleteFiles: () => {},
    }),
  )
  try {
    const installInstance = buttonNamed(host.host, 'Install instance')
    assert.ok(installInstance)
    assert.equal(installInstance.disabled, true)
    await act(async () => installInstance.click())
    assert.deepEqual(installed, [])
  } finally {
    await host.unmount()
  }
})

test('a missing source shows the specimen sample instead of waiting forever', async () => {
  const item = entry('source-missing')
  item.sourceAvailability = 'missing'
  item.sourcePresent = false
  const host = await mount(
    createElement(Inspector, {
      group: group(item),
      entry: item,
      statusSummary: null,
      selectedEntryId: item.id,
      onSelectEntry: () => {},
      systemGroup: null,
      busy: false,
      specimen: { ...DEFAULT_SPECIMEN },
      onSpecimenChange: () => {},
      familyDetail: { familyKey: 'Liberation Sans', rating: null, comment: '' },
      onFamilyRating: () => {},
      onFamilyComment: () => {},
      pane: 'details',
      onPaneChange: () => {},
      onInstall: () => {},
      onInstallAs: () => {},
      onReinstall: () => {},
      onUninstall: () => {},
      onDeactivate: () => {},
      onActivate: () => {},
      onReveal: () => {},
      onUninstallSystem: () => {},
      onDeactivateSystem: () => {},
      onRevealSystem: () => {},
      onForget: () => {},
      onDeleteFiles: () => {},
    }),
  )
  try {
    const specimen = host.host.querySelector('[data-detail-specimen]')
    assert.ok(specimen)
    assert.equal(specimen.querySelector('[aria-label="Loading preview"]'), null)
    assert.match(specimen.textContent ?? '', /The quick brown fox jumps over the lazy type/)
  } finally {
    await host.unmount()
  }
})

test('compact tester keeps presets, sliders, instances, axes, features, and bake', async () => {
  previewPayload = {
    faces: [],
    format: 'ttf',
    axes: [
      { tag: 'opsz', name: 'Optical size', min: 14, default: 14, max: 32 },
      { tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 },
    ],
    namedInstances: [{ name: 'Regular', coordinates: { opsz: 14, wght: 400 } }],
    features: ['ss01', 'pnum', 'calt', 'kern'],
    characterSet: [65],
  }
  const baked: Array<[string, string[]]> = []
  let specimen: PreviewPreferences = { ...DEFAULT_SPECIMEN, size: 72, lineHeight: 1.2 }
  const item = entry('installed')
  item.installedPath = '/Library/Fonts/LiberationSans-Regular.ttf'
  const host = await mount(
    createElement(SpecimenWorkspace, {
      entry: item,
      specimen,
      onSpecimenChange: (next: PreviewPreferences) => {
        specimen = next
      },
      size: 'large',
      onBake: (mode: 'reinstall' | 'new-copy', features: string[]) => baked.push([mode, features]),
    }),
  )
  try {
    const controls = host.host.querySelector('[data-tester-controls]')
    assert.ok(controls)
    assert.equal(controls.className.includes('h-10'), true)
    assert.ok(buttonNamed(controls, 'Headline'))
    const size = controls.querySelector('[aria-label="Specimen size"]') as HTMLInputElement
    const leading = controls.querySelector('[aria-label="Specimen line height"]') as HTMLInputElement
    assert.equal(size.min, '8')
    assert.equal(size.max, '160')
    assert.equal(size.className.includes('w-[88px]'), true)
    assert.equal(leading.min, '0.8')
    assert.equal(leading.max, '3')
    assert.match(controls.textContent ?? '', /72 px/)
    assert.match(controls.textContent ?? '', /1\.2/)
    assert.ok(controls.querySelector('[aria-label="Reset"]'))
    await flush()
    assert.ok(buttonNamed(controls, 'Default'))
    assert.equal(buttonNamed(controls, 'Axes')?.getAttribute('aria-haspopup'), 'dialog')
    assert.match(buttonNamed(controls, 'Features · 2')?.textContent ?? '', /Features · 2/)

    await act(async () => buttonNamed(controls, 'Headline')!.click())
    const preset = document.querySelector('[aria-label="Preset"]')
    assert.ok(preset)
    for (const label of ['Headline', 'Paragraph', 'Numerals', 'Custom']) {
      assert.ok(buttonNamed(preset, label), label)
    }
    await act(async () => {
      preset.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    assert.equal(document.querySelector('[aria-label="Preset"]'), null)

    await act(async () => buttonNamed(controls, 'Default')!.click())
    const instances = document.querySelector('[aria-label="Instance"]')
    assert.ok(buttonNamed(instances!, 'Default'))
    assert.ok(buttonNamed(instances!, 'Regular'))
    await act(async () => {
      instances?.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    assert.equal(document.activeElement, buttonNamed(controls, 'Default'))

    const axesTrigger = buttonNamed(controls, 'Axes')!
    await act(async () => axesTrigger.click())
    const axes = document.querySelector('[aria-label="Axes"]')
    assert.match(axes?.textContent ?? '', /Moving an axis sets the instance to Custom/)
    assert.ok(axes?.querySelector('[aria-label="Optical size axis"]'))
    assert.ok(axes?.querySelector('[aria-label="Weight value"]'))
    const weight = axes?.querySelector('[aria-label="Weight value"]') as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
    await act(async () => {
      setter?.call(weight, '500')
      weight.dispatchEvent(new view.Event('input', { bubbles: true }))
    })
    assert.equal(buttonNamed(host.host, 'Custom')?.textContent?.includes('Custom'), true)
    await act(async () => {
      axes?.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    assert.equal(document.querySelector('[role="dialog"]'), null)
    assert.equal(document.activeElement, buttonNamed(controls, 'Axes'))

    await act(async () => buttonNamed(controls, 'Features · 2')!.click())
    const features = document.querySelector('[aria-label="Features"]')
    assert.match(features?.textContent ?? '', /Stylistic sets/)
    assert.match(features?.textContent ?? '', /Figures/)
    assert.match(features?.textContent ?? '', /Other/)
    assert.equal(features?.textContent?.includes('Bake into'), false)
    await act(async () => buttonNamed(features!, 'ss01')!.click())
    assert.match(document.querySelector('[aria-label="Features"]')?.textContent ?? '', /This font and reinstall/)
    assert.match(document.querySelector('[aria-label="Features"]')?.textContent ?? '', /New copy/)
    await act(async () => buttonNamed(document.querySelector('[aria-label="Features"]')!, 'New copy')!.click())
    assert.deepEqual(baked, [['new-copy', ['ss01']]])
  } finally {
    await host.unmount()
  }
})

test('static fonts hide the axes trigger and keep size, line height, and reset', async () => {
  previewPayload = { faces: [], format: 'ttf', axes: [], namedInstances: [], features: [], characterSet: [65] }
  const item = entry('installed')
  item.id = 'static-sans'
  item.installedPath = '/Library/Fonts/Static.ttf'
  const host = await mount(
    createElement(SpecimenWorkspace, {
      entry: item,
      specimen: { ...DEFAULT_SPECIMEN },
      onSpecimenChange: () => {},
      size: 'large',
    }),
  )
  try {
    await flush()
    const controls = host.host.querySelector('[data-tester-controls]')
    assert.ok(controls)
    assert.equal(buttonNamed(controls, 'Axes'), undefined)
    assert.equal(buttonNamed(controls, 'Default'), undefined)
    assert.ok(controls.querySelector('[aria-label="Specimen size"]'))
    assert.ok(controls.querySelector('[aria-label="Specimen line height"]'))
    assert.ok(controls.querySelector('[aria-label="Reset"]'))
  } finally {
    await host.unmount()
  }
})
