import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Window } from 'happy-dom'
import type { CatalogEntry, FamilyGroup, FontFaceInfo, SystemFace, SystemFamilyGroup } from '../lib/types.ts'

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
globalThis.SVGElement = view.SVGElement
globalThis.getComputedStyle = view.getComputedStyle.bind(view)
globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
globalThis.MutationObserver = view.MutationObserver
globalThis.ResizeObserver = view.ResizeObserver
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

Object.defineProperty(document, 'fonts', {
  configurable: true,
  value: {
    check: () => false,
    load: () => new Promise(() => {}),
    ready: Promise.resolve(),
    addEventListener() {},
    removeEventListener() {},
    forEach() {},
  },
})

function face(familyName: string): FontFaceInfo {
  return {
    familyName,
    styleName: 'Regular',
    fullName: `${familyName} Regular`,
    postscriptName: familyName.replace(/\s+/g, ''),
    isVariable: false,
    instanceCount: 1,
    instanceNames: [],
    weight: 400,
    italic: false,
  }
}

function entry(partial: Partial<CatalogEntry> & { id: string; familyName?: string }): CatalogEntry {
  const familyName = partial.familyName ?? 'Acme'
  return {
    sourcePath: `/tmp/${partial.id}.ttf`,
    sourceMtimeMs: 1,
    sourceSize: 8,
    status: 'installed',
    faces: [face(familyName)],
    format: 'ttf',
    previewSample: 'Aa',
    addedAt: 1,
    updatedAt: 1,
    ...partial,
  }
}

function group(entries: CatalogEntry[], partial: Partial<FamilyGroup> = {}): FamilyGroup {
  const first = entries[0]!
  return {
    key: first.id,
    familyName: first.faces[0]?.familyName ?? 'Acme',
    entries,
    faces: entries.flatMap((item) => item.faces),
    isVariable: false,
    instanceCount: entries.length,
    status: first.status,
    previewEntryId: first.id,
    addedAt: 1,
    ...partial,
  }
}

function systemFace(partial: Partial<SystemFace> = {}): SystemFace {
  return {
    path: '/System/Library/Fonts/Geneva.ttf',
    familyName: 'Geneva',
    styleName: 'Regular',
    fullName: 'Geneva Regular',
    postscriptName: 'Geneva',
    isVariable: false,
    instanceCount: 1,
    format: 'ttf',
    protected: true,
    writable: false,
    ...partial,
  }
}

function systemGroup(faces: SystemFace[], partial: Partial<SystemFamilyGroup> = {}): SystemFamilyGroup {
  const first = faces[0]!
  return {
    key: first.familyName,
    familyName: first.familyName,
    faces,
    isVariable: false,
    instanceCount: faces.length,
    protected: first.protected,
    writable: first.writable,
    ...partial,
  }
}

const { createElement, act } = await import('react')
const { createRoot } = await import('react-dom/client')
const { LibraryCard } = await import('./LibraryCard.tsx')
const { SystemCard } = await import('./SystemCard.tsx')
const { TooltipProvider } = await import('./ui/tooltip.tsx')

function libraryProps(family: FamilyGroup, layout: 'grid' | 'list' | 'text', extra: Record<string, unknown> = {}) {
  const noop = () => {}
  return {
    group: family,
    layout,
    previewSize: 4.25,
    selected: false,
    selectedEntryId: null,
    busy: false,
    batch: null,
    onSelect: noop,
    onInspect: noop,
    onSelectEntry: noop,
    onEnsureSelected: noop,
    onInstall: noop,
    onInstallAs: noop,
    onInstallToAdobe: noop,
    onInstallInstance: noop,
    onActivateInstance: noop,
    onDeactivateInstance: noop,
    onUninstallInstance: noop,
    onInstallInstanceToAdobe: noop,
    onReinstall: noop,
    onUninstall: noop,
    onUninstallFormat: noop,
    onUninstallAndRemove: noop,
    onDeactivate: noop,
    onActivate: noop,
    onReveal: noop,
    onRevealSource: noop,
    onForget: noop,
    onDeleteFiles: noop,
    projects: [],
    projectFilter: null,
    dragIds: [family.entries[0]!.id],
    projectFamilyNames: [family.familyName],
    onAddToProject: noop,
    onRemoveFromProject: noop,
    onCreateProjectFromCard: noop,
    onFontDragStart: noop,
    onFontDragEnd: noop,
    ...extra,
  }
}

async function mount(node: ReturnType<typeof createElement>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(createElement(TooltipProvider, null, node))
  })
  return {
    host,
    async unmount() {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

function installedFamily() {
  return group([
    entry({
      id: 'acme',
      familyName: 'Acme Sans',
      installedPath: '/Library/Fonts/AcmeSans.ttf',
      installations: [
        { destinationId: 'macos', path: '/Library/Fonts/AcmeSans.ttf', verification: 'file-present' },
        { destinationId: 'adobe-shared', path: '/Library/Application Support/Adobe/Fonts/AcmeSans.ttf', verification: 'file-present' },
      ],
    }),
  ])
}

test('a resting installed grid card is a soft tile with a status dot and plain format text', async () => {
  const family = installedFamily()
  const { host, unmount } = await mount(createElement(LibraryCard, libraryProps(family, 'grid')))
  try {
    const card = host.querySelector('[data-family-key]') as HTMLElement
    const tile = host.querySelector('[data-grid-tile]') as HTMLElement
    assert.equal(card.className.includes('border-border'), false)
    assert.equal(tile.getAttribute('data-selected'), 'false')
    assert.match(tile.className, /h-\[156px\]/)
    assert.match(tile.className, /rounded-\[10px\]/)
    assert.match(tile.className, /bg-\[var\(--tile\)\]/)
    assert.match(tile.className, /text-\[var\(--tile-ink\)\]/)
    assert.equal(host.querySelector('[aria-label="Installed"]') != null, true)
    assert.equal(host.querySelector('[aria-label="Deactivated"]'), null)
    assert.equal(host.textContent?.includes('Not installed'), false)
    assert.equal(host.textContent?.includes('Installed'), false)
    assert.equal(host.querySelector('[title="This computer"]') != null, true)
    assert.equal(host.querySelector('[title="Adobe folder"]') != null, true)
    assert.equal(host.querySelector('[aria-label="Source file on disk"]') != null, true)
    assert.match(host.textContent ?? '', /TTF/)
    assert.equal(host.querySelector('.tracking-wide'), null)
    const name = [...host.querySelectorAll('span')].find((node) => node.textContent === 'Acme Sans')
    assert.match(name?.className ?? '', /text-\[13px\]/)
    assert.match(name?.className ?? '', /text-\[var\(--tile-ink\)\]/)
    assert.equal(host.querySelector('[data-action-dock="soft"]') != null, true)
    assert.match(host.querySelector('[data-action-dock="soft"]')?.className ?? '', /opacity-0/)
  } finally {
    await unmount()
  }
})

test('adjacent list hairlines hide on hover without giving up their 1px height', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  assert.match(css, /\.library-row-divider \{\s*height: 1px;/)
  assert.match(css, /\.library-band\[data-row-hot='true'\] > \.library-row-divider,\s*\.library-band\[data-row-hot='true'\] \+ \.library-band > \.library-row-divider \{\s*opacity: 0;/)
})

test('list view is a flat row with a status dot, specimen, and hairline', async () => {
  const family = group([entry({ id: 'off', status: 'uninstalled', familyName: 'Off Sans' })])
  const { host, unmount } = await mount(createElement(LibraryCard, libraryProps(family, 'list')))
  try {
    const card = host.querySelector('[data-family-key]') as HTMLElement
    assert.equal(card.classList.contains('library-band'), true)
    assert.equal(card.className.includes('border'), false)
    assert.equal(card.getAttribute('data-row-hot'), 'false')
    assert.equal(host.querySelector('[data-grid-tile]'), null)
    assert.equal(host.querySelector('[data-row-divider]') != null, true)
    assert.equal(host.querySelector('[aria-label="Not installed"]') != null, true)
    assert.equal(host.textContent?.includes('Not installed'), false)
    const name = [...host.querySelectorAll('span')].find((node) => node.textContent === 'Off Sans')
    assert.match(name?.className ?? '', /text-\[14px\]/)
    assert.match(name?.className ?? '', /text-\[var\(--row-ink-muted\)\]/)
    assert.equal(host.querySelector('[data-action-dock="row"]') != null, true)
    assert.match(host.querySelector('[aria-label="More actions"]')?.className ?? '', /size-7/)
  } finally {
    await unmount()
  }
})

test('grid cards carry deactivated, missing, and alert states without pills', async () => {
  const deactivated = group([
    entry({
      id: 'parked',
      familyName: 'Parked',
      status: 'deactivated',
      disabledPath: '/tmp/parked.ttf',
    }),
  ])
  const missing = group([entry({ id: 'cloud', familyName: 'Cloud', status: 'uninstalled' })])
  const offline = group([
    entry({
      id: 'drive',
      familyName: 'Drive',
      status: 'installed',
      installedPath: '/Library/Fonts/Drive.ttf',
      sourceAvailability: 'offline',
    }),
  ])
  const { host, unmount } = await mount(
    createElement(
      'div',
      null,
      createElement(LibraryCard, libraryProps(deactivated, 'grid')),
      createElement(LibraryCard, libraryProps(missing, 'grid')),
      createElement(LibraryCard, libraryProps(offline, 'grid')),
    ),
  )
  try {
    assert.equal(host.querySelector('[aria-label="Deactivated"]') != null, true)
    assert.equal(host.textContent?.includes('Deactivated'), false)
    const names = [...host.querySelectorAll('span')].filter((node) => node.textContent === 'Parked' || node.textContent === 'Cloud')
    assert.equal(names.length, 2)
    for (const name of names) assert.match(name.className, /text-\[var\(--tile-name-muted\)\]/)
    assert.equal(host.textContent?.includes('Not installed'), false)
    assert.equal(host.querySelector('[aria-label="Installed"]') != null, true)
    const alert = [...host.querySelectorAll('span')].find((node) => node.textContent?.trim() === 'Source drive offline')
    assert.match(alert?.className ?? '', /text-\[#B91C1C\]/)
    assert.match(alert?.querySelector('span')?.className ?? '', /bg-\[#EF4444\]/)
  } finally {
    await unmount()
  }
})

test('preview-only grid cards stay muted and do not show an installed dot', async () => {
  const preview = group([
    entry({ id: 'web', familyName: 'Web', status: 'uninstalled', previewOnly: true, format: 'woff2' }),
  ])
  const { host, unmount } = await mount(createElement(LibraryCard, libraryProps(preview, 'grid')))
  try {
    assert.equal(host.querySelector('[aria-label="Installed"]'), null)
    assert.equal(host.querySelector('[aria-label="Deactivated"]'), null)
    const name = [...host.querySelectorAll('span')].find((node) => node.textContent === 'Web')
    assert.match(name?.className ?? '', /text-\[var\(--tile-name-muted\)\]/)
    const tile = host.querySelector('[data-grid-tile]') as HTMLElement
    assert.match(tile.className, /text-\[var\(--tile-ink-muted\)\]/)
    const alert = [...host.querySelectorAll('span')].find((node) => node.textContent?.trim() === 'Web font · Preview only')
    assert.match(alert?.className ?? '', /text-\[#B91C1C\]/)
  } finally {
    await unmount()
  }
})

test('selection opens the soft action dock and hides the status dot', async () => {
  const family = installedFamily()
  const { host, unmount } = await mount(
    createElement(LibraryCard, libraryProps(family, 'grid', { selected: true, busy: true })),
  )
  try {
    const tile = host.querySelector('[data-grid-tile]') as HTMLElement
    assert.equal(tile.getAttribute('data-selected'), 'true')
    assert.match(tile.className, /bg-\[var\(--tile-selected\)\]/)
    assert.match(tile.className, /shadow-\[inset_0_0_0_1\.5px_var\(--tile-ring\)\]/)
    assert.equal(host.querySelector('[aria-label="Installed"]'), null)
    const uninstall = host.querySelector('[aria-label="Uninstall"]') as HTMLButtonElement
    const deactivate = host.querySelector('[aria-label="Deactivate"]') as HTMLButtonElement
    assert.equal(uninstall.disabled, true)
    assert.match(uninstall.className, /opacity-50/)
    assert.match(uninstall.className, /rounded-\[7px\]/)
    assert.match(uninstall.className, /bg-\[#FEF2F2\]/)
    assert.match(deactivate.className, /bg-white/)
    assert.match(deactivate.className, /shadow-/)
    assert.match(deactivate.className, /focus-visible:ring-2/)
    assert.match(deactivate.className, /focus-visible:ring-\[var\(--tile-ring\)\]/)
    assert.match(uninstall.className, /focus-visible:ring-2/)
    assert.match(host.querySelector('[data-action-dock="soft"]')?.className ?? '', /opacity-100/)
  } finally {
    await unmount()
  }
})

test('mixed formats use a split uninstall and dim the format that is not installed', async () => {
  const live = entry({
    id: 'otf',
    familyName: 'Mixed',
    format: 'otf',
    sourcePath: '/tmp/Mixed.otf',
    installedPath: '/Library/Fonts/Mixed.otf',
  })
  const idle = entry({
    id: 'ttf',
    familyName: 'Mixed',
    format: 'ttf',
    status: 'uninstalled',
    sourcePath: '/tmp/Mixed.ttf',
  })
  const both = entry({
    id: 'ttf-live',
    familyName: 'Both',
    format: 'ttf',
    sourcePath: '/tmp/Both.ttf',
    installedPath: '/Library/Fonts/Both.ttf',
  })
  const bothOtf = entry({
    id: 'otf-live',
    familyName: 'Both',
    format: 'otf',
    sourcePath: '/tmp/Both.otf',
    installedPath: '/Library/Fonts/Both.otf',
  })
  const { host, unmount } = await mount(
    createElement(
      'div',
      null,
      createElement(LibraryCard, libraryProps(group([live, idle], { isVariable: true, familyName: 'Mixed' }), 'grid')),
      createElement(
        LibraryCard,
        libraryProps(group([both, bothOtf], { familyName: 'Both', instanceCount: 2 }), 'grid', { selected: true }),
      ),
    ),
  )
  try {
    const dimmed = host.querySelector('[title="TrueType · not installed"]')
    assert.match(dimmed?.className ?? '', /text-\[var\(--tile-format-dim\)\]/)
    assert.match(host.textContent ?? '', /VF/)
    const chevron = host.querySelector('[aria-label="Uninstall format"]') as HTMLButtonElement
    assert.match(chevron.className, /w-4/)
    assert.match(chevron.className, /bg-\[#FEE2E2\]/)
    assert.match(chevron.className, /focus-visible:ring-inset/)
    assert.match(chevron.className, /focus-visible:ring-\[var\(--tile-ring\)\]/)
    assert.equal(host.textContent?.includes('OTF and TTF installed'), true)
    const alert = [...host.querySelectorAll('span')].find((node) => node.textContent?.trim() === 'OTF and TTF installed')
    assert.match(alert?.className ?? '', /text-\[#B91C1C\]/)
  } finally {
    await unmount()
  }
})

test('grid metadata keeps tags, rating, trial, subtitle, and source path', async () => {
  const family = group(
    [
      entry({
        id: 'retail',
        familyName: 'Retail Sans',
        retailRelativePath: 'Retail/RetailSans.otf',
        retailFamilyName: 'Retail Sans',
        installedPath: '/Library/Fonts/RetailSans.otf',
        sourcePath: '/Users/me/Fonts/RetailSans.otf',
      }),
    ],
    { instanceCount: 4 },
  )
  family.entries[0]!.faces[0]!.familyName = 'Retail Sans'
  const { host, unmount } = await mount(
    createElement(
      LibraryCard,
      libraryProps(family, 'grid', {
        retail: { enabled: true, mode: 'trial', fonts: [{ familyName: 'Retail Sans', enabled: true }] },
        showInstanceCounts: true,
        showAddedAt: true,
        showSourcePath: true,
        tagDefinitions: [{ id: 'tag-1', name: 'Display', color: '#3B82F6' }],
        appliedTagIds: ['tag-1'],
        familyRating: 4,
      }),
    ),
  )
  try {
    const retail = host.querySelector('[aria-label="Displaay retail"]')
    assert.ok(retail)
    assert.equal(retail.querySelector('svg') != null, true)
    assert.equal(retail.textContent?.trim(), '')
    assert.equal(host.querySelector('[aria-label="Display"]') != null, true)
    assert.equal(host.querySelector('[data-family-rating="4"]')?.textContent?.includes('4'), true)
    assert.equal(host.textContent?.includes('Trial'), true)
    assert.match(host.textContent ?? '', /4 instances/)
    assert.match(host.textContent ?? '', /Added/)
    const path = [...host.querySelectorAll('div')].find((node) => node.textContent === '/Users/me/Fonts/RetailSans.otf')
    assert.match(path?.className ?? '', /font-mono/)
    assert.match(path?.className ?? '', /text-\[10\.5px\]/)
  } finally {
    await unmount()
  }
})

test('system grid cards distinguish protected fonts from writable ones', async () => {
  const protectedGroup = systemGroup([systemFace()])
  const writable = systemGroup(
    [systemFace({ path: '/Users/me/Library/Fonts/Local.ttf', familyName: 'Local', protected: false, writable: true })],
    { familyName: 'Local', protected: false, writable: true },
  )
  const parked = systemGroup(
    [systemFace({ path: '/Users/me/Library/Fonts/Parked.ttf', familyName: 'Parked Sys', protected: false, writable: true, deactivated: true })],
    { familyName: 'Parked Sys', protected: false, writable: true },
  )
  const { host, unmount } = await mount(
    createElement(
      'div',
      null,
      createElement(SystemCard, {
        group: protectedGroup,
        layout: 'grid',
        previewSize: 4,
        showSourcePath: true,
        selected: false,
        busy: false,
        batch: null,
        onSelect: () => {},
        onInspect: () => {},
        onReveal: () => {},
        onUninstall: () => {},
        onDeactivate: () => {},
      }),
      createElement(SystemCard, {
        group: writable,
        layout: 'grid',
        previewSize: 4,
        selected: true,
        busy: false,
        batch: null,
        onSelect: () => {},
        onInspect: () => {},
        onReveal: () => {},
        onUninstall: () => {},
        onDeactivate: () => {},
      }),
      createElement(SystemCard, {
        group: parked,
        layout: 'list',
        previewSize: 4,
        selected: false,
        busy: false,
        batch: null,
        onSelect: () => {},
        onInspect: () => {},
        onReveal: () => {},
        onUninstall: () => {},
        onDeactivate: () => {},
      }),
    ),
  )
  try {
    assert.equal(host.textContent?.includes('System'), true)
    const geneva = host.querySelector('[data-family-key="Geneva"]') as HTMLElement
    assert.equal(geneva.querySelector('[aria-label="Installed"]'), null)
    assert.equal(geneva.querySelector('[aria-label="Uninstall"]'), null)
    const path = [...geneva.querySelectorAll('div')].find((node) => node.textContent === '/System/Library/Fonts/Geneva.ttf')
    assert.match(path?.className ?? '', /font-mono/)
    const local = host.querySelector('[data-family-key="Local"]') as HTMLElement
    assert.equal(local.querySelector('[aria-label="Installed"]'), null)
    assert.equal(local.querySelector('[aria-label="Deactivate"]') != null, true)
    assert.match(local.querySelector('[data-action-dock="soft"]')?.className ?? '', /opacity-100/)
    const list = host.querySelector('[data-family-key="Parked Sys"]') as HTMLElement
    assert.equal(list.classList.contains('library-band'), true)
    assert.equal(list.className.includes('border'), false)
    assert.equal(list.querySelector('[aria-label="Deactivated"]') != null, true)
    assert.equal(list.querySelector('[data-action-dock="row"]') != null, true)
    assert.equal(list.textContent?.includes('System'), false)
  } finally {
    await unmount()
  }
})

test('protected system fonts omit the status dot in list and text and keep the System label', async () => {
  const protectedGroup = systemGroup([systemFace({ familyName: 'SF Pro', path: '/System/Library/Fonts/SFPro.ttf' })], {
    familyName: 'SF Pro',
  })
  const { host, unmount } = await mount(
    createElement(
      'div',
      null,
      createElement(SystemCard, {
        group: protectedGroup,
        layout: 'list',
        previewSize: 4,
        selected: false,
        busy: false,
        batch: null,
        onSelect: () => {},
        onInspect: () => {},
        onReveal: () => {},
        onUninstall: () => {},
        onDeactivate: () => {},
      }),
      createElement(SystemCard, {
        group: { ...protectedGroup, key: 'SF Pro Text', familyName: 'SF Pro Text' },
        layout: 'text',
        previewSize: 4,
        selected: false,
        busy: false,
        batch: null,
        onSelect: () => {},
        onInspect: () => {},
        onReveal: () => {},
        onUninstall: () => {},
        onDeactivate: () => {},
      }),
    ),
  )
  try {
    const list = host.querySelector('[data-family-key="SF Pro"]') as HTMLElement
    const text = host.querySelector('[data-family-key="SF Pro Text"]') as HTMLElement
    assert.equal(list.querySelector('[aria-label="Installed"]'), null)
    assert.equal(list.querySelector('[aria-label="Not installed"]'), null)
    assert.match(list.textContent ?? '', /System/)
    assert.equal(text.querySelector('[aria-label="Installed"]'), null)
    assert.match(text.textContent ?? '', /System/)
  } finally {
    await unmount()
  }
})

test('row format uninstall keeps a visible focus ring', async () => {
  const otf = entry({
    id: 'row-otf',
    familyName: 'Row Mix',
    format: 'otf',
    sourcePath: '/tmp/RowMix.otf',
    installedPath: '/Library/Fonts/RowMix.otf',
  })
  const ttf = entry({
    id: 'row-ttf',
    familyName: 'Row Mix',
    format: 'ttf',
    sourcePath: '/tmp/RowMix.ttf',
    installedPath: '/Library/Fonts/RowMix.ttf',
  })
  const { host, unmount } = await mount(
    createElement(LibraryCard, libraryProps(group([otf, ttf], { familyName: 'Row Mix', instanceCount: 2 }), 'list')),
  )
  try {
    const uninstall = host.querySelector('[aria-label="Uninstall"]') as HTMLButtonElement
    const format = host.querySelector('[aria-label="Uninstall format"]') as HTMLButtonElement
    assert.match(uninstall.className, /focus-visible:ring-2/)
    assert.match(uninstall.className, /focus-visible:ring-\[var\(--tile-ring\)\]/)
    assert.match(uninstall.className, /focus-visible:ring-offset-\[var\(--background\)\]/)
    assert.match(format.className, /focus-visible:ring-2/)
    assert.match(format.className, /focus-visible:ring-offset-\[var\(--background\)\]/)
  } finally {
    await unmount()
  }
})

test('hover and selection mark a list row hot so adjacent hairlines can hide', async () => {
  const installed = installedFamily()
  installed.familyName = 'Hot Family'
  const next = group([entry({ id: 'next', familyName: 'Next Family', installedPath: '/Library/Fonts/Next.ttf' })])
  const { host, unmount } = await mount(
    createElement(
      'div',
      null,
      createElement(LibraryCard, libraryProps(installed, 'list')),
      createElement(LibraryCard, libraryProps(next, 'list', { selected: true })),
    ),
  )
  try {
    const first = host.querySelector('[data-family-key="Hot Family"]') as HTMLElement
    const second = host.querySelector('[data-family-key="Next Family"]') as HTMLElement
    assert.equal(first.getAttribute('data-row-hot'), 'false')
    assert.equal(second.getAttribute('data-row-hot'), 'true')
    assert.equal(first.nextElementSibling, second)
    const fill = [...second.querySelectorAll('div')].find((node) => node.className.includes('rounded-[8px]'))
    assert.match(fill?.className ?? '', /bg-\[var\(--row-selected\)\]/)
    assert.match(first.querySelector('[data-action-dock="row"]')?.parentElement?.className ?? '', /opacity-0/)
    await act(async () => {
      first.dispatchEvent(new view.PointerEvent('pointerover', { bubbles: true }))
    })
    assert.equal(first.getAttribute('data-row-hot'), 'true')
    assert.equal(first.querySelector('[data-action-dock="row"]')?.parentElement?.className.includes('opacity-0'), false)
    const deactivate = first.querySelector('[aria-label="Deactivate"]')
    assert.match(deactivate?.className ?? '', /h-7/)
    assert.match(deactivate?.className ?? '', /focus-visible:ring-2/)
  } finally {
    await unmount()
  }
})

test('list and system specimens keep the coverage-aware sample', () => {
  const library = readFileSync(new URL('./LibraryCard.tsx', import.meta.url), 'utf8')
  const system = readFileSync(new URL('./SystemCard.tsx', import.meta.url), 'utf8')
  assert.equal(library.includes('sample="Aa"'), false)
  assert.equal(system.includes('sample="Aa"'), false)
  assert.match(library, /chrome="bare"[\s\S]{0,500}sample=\{previewSample\}/)
  assert.match(system, /chrome="bare"[\s\S]{0,500}sample=\{previewSample\}/)
})

test('text view keeps a duplicate-copy warning when it is the only detail', async () => {
  const family = installedFamily()
  family.entries[0]!.activationWarning = 'Two copies of Regular are active'
  const { host, unmount } = await mount(
    createElement(LibraryCard, libraryProps(family, 'text', { showSourcePath: false })),
  )
  try {
    assert.match(host.textContent ?? '', /Two copies/)
  } finally {
    await unmount()
  }
})

test('expanded variable instances use the owning font status', async () => {
  const variable = face('Recoleta')
  variable.isVariable = true
  variable.instanceCount = 2
  variable.instanceNames = ['Light', 'Bold']
  const family = group(
    [entry({ id: 'reco', familyName: 'Recoleta', status: 'deactivated', disabledPath: '/Library/Fonts/Recoleta.ttf.disabled', faces: [variable] })],
    { isVariable: true, instanceCount: 2, status: 'deactivated' },
  )
  const { host, unmount } = await mount(createElement(LibraryCard, libraryProps(family, 'list')))
  try {
    const card = host.querySelector('[data-family-key="Recoleta"]') as HTMLElement
    assert.equal(card.querySelectorAll('[aria-label="Installed"]').length, 0)
    await act(async () => {
      card.querySelector<HTMLButtonElement>('[aria-label="Show instances"]')?.click()
    })
    const dots = [...card.querySelectorAll('[aria-label="Deactivated"]')]
    assert.equal(dots.length, 3)
    assert.equal(card.querySelector('[aria-label="Installed"]'), null)
  } finally {
    await unmount()
  }
})

test('text preview is a flat specimen band with editable sample text', async () => {
  const family = installedFamily()
  const { host, unmount } = await mount(
    createElement(LibraryCard, {
      ...libraryProps(family, 'text'),
      sampleText: 'Pack my box',
      showInstanceCounts: true,
    }),
  )
  try {
    const card = host.querySelector('[data-family-key]') as HTMLElement
    assert.equal(card.classList.contains('library-band'), true)
    const band = [...card.querySelectorAll('div')].find((node) => node.className.includes('rounded-[10px]'))
    assert.match(band?.className ?? '', /rounded-\[10px\]/)
    const name = [...host.querySelectorAll('span')].find((node) => node.textContent === 'Acme Sans')
    assert.match(name?.className ?? '', /text-\[12px\]/)
    assert.match(name?.className ?? '', /text-\[var\(--row-meta\)\]/)
    const field = host.querySelector('textarea') as HTMLTextAreaElement
    assert.equal(field.value, 'Pack my box')
    assert.match(field.className, /text-inherit/)
    assert.equal(host.querySelector('[aria-label="Installed"]') != null, true)
    assert.match(host.textContent ?? '', /TTF/)
  } finally {
    await unmount()
  }
})
