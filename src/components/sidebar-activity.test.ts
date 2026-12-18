import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Window } from 'happy-dom'
import type { CatalogEntry, Operation } from '../lib/types.ts'
import { libraryFilterRowVisible } from '../lib/libraryFilterRows.ts'

const dom = new Window({
  url: 'http://127.0.0.1:43181/',
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
})

const view = dom as unknown as Window & typeof globalThis
view.innerWidth = 1280
view.innerHeight = 800
globalThis.window = view
globalThis.document = view.document
globalThis.localStorage = view.localStorage
globalThis.HTMLElement = view.HTMLElement
globalThis.Element = view.Element
globalThis.Node = view.Node
globalThis.DocumentFragment = view.DocumentFragment
globalThis.SVGElement = view.SVGElement
globalThis.DOMRect = view.DOMRect
globalThis.Event = view.Event
globalThis.CustomEvent = view.CustomEvent
globalThis.KeyboardEvent = view.KeyboardEvent
globalThis.PointerEvent = view.PointerEvent
globalThis.MouseEvent = view.MouseEvent
globalThis.FocusEvent = view.FocusEvent
globalThis.getComputedStyle = view.getComputedStyle.bind(view)
globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
globalThis.MutationObserver = view.MutationObserver
globalThis.ResizeObserver = view.ResizeObserver
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { act } = await import('react')
const { Sidebar } = await import('./Sidebar.tsx')
const { ActivityBell } = await import('./ActivityBell.tsx')
const { ActivityView } = await import('./ActivityView.tsx')
const { TooltipProvider } = await import('./ui/tooltip.tsx')

afterEach(() => {
  document.body.replaceChildren()
})

test('zero-count filter rows stay listed whether or not the filter is active', () => {
  assert.equal(libraryFilterRowVisible(0, false), true)
  assert.equal(libraryFilterRowVisible(0, true), true)
  assert.equal(libraryFilterRowVisible(4, false), true)
})

function operation(partial: Partial<Operation> & Pick<Operation, 'id' | 'startedAt'>): Operation {
  return {
    trigger: 'manual',
    action: 'install',
    familyName: 'Inter',
    items: [],
    outcome: 'succeeded',
    undoable: false,
    undone: false,
    ...partial,
  }
}

function noon(daysAgo: number): number {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() - daysAgo)
  return date.getTime()
}

function face(styleName: string): CatalogEntry['faces'][number] {
  return {
    familyName: 'Inter',
    styleName,
    fullName: `Inter ${styleName}`,
    postscriptName: `Inter-${styleName}`,
    isVariable: false,
    instanceCount: 1,
    instanceNames: [],
    weight: 400,
    italic: false,
  }
}

function entry(id: string, styleName: string): CatalogEntry {
  return {
    id,
    format: 'ttf',
    faces: [face(styleName)],
    sourcePath: `/Fonts/Inter-${styleName}.ttf`,
  } as CatalogEntry
}

async function mount(node: ReturnType<typeof React.createElement>) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(node)
  })
  return {
    async unmount() {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    },
  }
}

test('the nav keeps Fonts and On this Mac, and Settings is an icon button', async () => {
  let opened = 0
  const mounted = await mount(
    React.createElement(
      TooltipProvider,
      null,
      React.createElement(Sidebar, {
        query: '',
        onQueryChange: () => {},
        tab: 'library',
        onTabChange: () => {},
        watchFolders: [],
        watchFolderFilter: null,
        watchFolderCounts: {},
        onSelectWatchFolder: () => {},
        onRevealWatchFolder: () => {},
        onRemoveWatchFolder: () => {},
        onCreateProject: () => {},
        libraryFilters: ['uninstalled'],
        libraryFilterCounts: {
          installed: 2,
          deactivated: 0,
          uninstalled: 0,
          vf: 1,
          static: 0,
          source: 3,
          'no-source': 0,
          computer: 1,
          adobe: 0,
          'no-destination': 0,
          otf: 0,
          ttf: 4,
        },
        onLibraryFiltersChange: () => {},
        counts: { library: 6, system: 3, updates: 0, activity: 4 },
        activityOperations: [],
        onOpenSettings: () => {
          opened += 1
        },
      }),
    ),
  )

  const nav = document.querySelector('nav')
  assert.ok(nav)
  assert.match(nav.textContent ?? '', /Fonts/)
  assert.match(nav.textContent ?? '', /On this Mac/)
  assert.doesNotMatch(nav.textContent ?? '', /Activity/)
  assert.equal(nav.querySelector('[aria-label="Activity"]'), null)
  assert.match(nav.textContent ?? '', /Edit filters/)
  assert.ok(document.querySelector('[aria-label="Create new project"]'))

  const search = document.querySelector('input[aria-label="Search"]')
  const field = search?.parentElement?.parentElement
  assert.equal(field?.className, 'sidebar-search')
  assert.equal(search?.getAttribute('placeholder'), 'Search')
  assert.match(search?.className ?? '', /text-\[13px\]/)
  assert.match(search?.className ?? '', /placeholder:text-\[var\(--sidebar-search-placeholder\)\]/)
  assert.match(field?.querySelector('svg')?.getAttribute('class') ?? '', /size-3\.5/)
  assert.match(field?.querySelector('svg')?.getAttribute('class') ?? '', /text-\[var\(--sidebar-search-icon\)\]/)
  assert.doesNotMatch(field?.textContent ?? '', /⌘|Cmd/)

  const installed = document.querySelector('[aria-label="Filter installed"]')
  const deactivated = document.querySelector('[aria-label="Filter deactivated"]')
  const notInstalled = document.querySelector('[aria-label="Filter not installed"]')
  const otf = document.querySelector('[aria-label="Filter otf"]')
  const ttf = document.querySelector('[aria-label="Filter ttf"]')
  assert.ok(installed instanceof view.HTMLElement)
  assert.ok(deactivated instanceof view.HTMLElement)
  assert.ok(otf instanceof view.HTMLElement)
  assert.equal(deactivated.textContent?.replace(/\s+/g, ' ').includes('0'), false)
  assert.equal(otf.textContent?.replace(/\s+/g, ' ').includes('0'), false)
  assert.equal(installed.textContent?.replace(/\s+/g, ' ').includes('2'), false)
  assert.match(notInstalled?.textContent ?? '', /0/)
  assert.equal(ttf?.textContent?.includes('4'), false)

  const footer = document.querySelector('[data-sidebar-footer]')
  assert.ok(footer instanceof view.HTMLElement)
  assert.doesNotMatch(footer.className, /border-t/)
  const gear = footer.querySelector('[aria-label="Settings"]')
  assert.ok(gear instanceof view.HTMLButtonElement)
  assert.equal(gear.textContent?.trim(), '')
  assert.match(gear.className, /size-6/)
  assert.match(gear.className, /rounded-\[6px\]/)
  assert.match(gear.className, /focus-visible:ring-2/)
  await act(async () => {
    gear.click()
  })
  assert.equal(opened, 1)

  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  assert.equal(bell.getAttribute('aria-label'), 'Activity')
  assert.match(bell.className, /app-region-no-drag/)
  assert.equal(bell.querySelector('[data-activity-unread-dot]'), null)

  await mounted.unmount()
})

test('the activity bell shows an unread dot and its popover actions', async () => {
  const calls: string[] = []
  const operations = [
    operation({
      id: 'unread',
      startedAt: noon(0),
      familyName: 'Liberation Sans',
      action: 'apply-plan',
      trigger: 'import',
      unread: true,
      undoable: true,
      items: [
        { id: 'a', label: 'Regular', outcome: 'succeeded' },
        { id: 'b', label: 'Bold', outcome: 'succeeded' },
      ],
    }),
    operation({
      id: 'failed',
      startedAt: noon(1),
      familyName: 'Garbage.otf',
      action: 'import',
      outcome: 'failed',
      items: [{ id: 'c', label: 'Garbage.otf', outcome: 'failed' }],
    }),
  ]
  const mounted = await mount(
    React.createElement(
      TooltipProvider,
      null,
      React.createElement(Sidebar, {
        query: '',
        onQueryChange: () => {},
        tab: 'library',
        onTabChange: () => {},
        watchFolders: [],
        watchFolderFilter: null,
        watchFolderCounts: {},
        onSelectWatchFolder: () => {},
        onRevealWatchFolder: () => {},
        onRemoveWatchFolder: () => {},
        libraryFilters: [],
        libraryFilterCounts: {},
        onLibraryFiltersChange: () => {},
        counts: { library: 1, system: 0, updates: 0 },
        activityOperations: operations,
        onOpenActivity: () => calls.push('view-all'),
        onUndoActivity: () => calls.push('undo'),
        onMarkActivityRead: () => calls.push('read'),
        onClearActivity: () => calls.push('clear'),
        onOpenSettings: () => {},
      }),
    ),
  )

  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  assert.equal(bell.getAttribute('aria-label'), 'Activity, 1 unread')
  assert.ok(bell.querySelector('[data-activity-unread-dot]'))

  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  assert.match(dialog.textContent ?? '', /1 unread/)
  assert.match(dialog.textContent ?? '', /Liberation Sans imported/)
  assert.match(dialog.textContent ?? '', /2 events →/)

  function clickNamed(text: string) {
    const button = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes(text))
    assert.ok(button, text)
    button.click()
  }
  await act(async () => {
    clickNamed('Mark all as read')
    clickNamed('Clear all')
    clickNamed('Undo')
  })
  assert.deepEqual(calls, ['read', 'clear', 'undo'])

  await act(async () => {
    dialog.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  })
  const buttons = [...dialog.querySelectorAll('button')]
  assert.equal(document.activeElement, buttons[0])
  const last = buttons[buttons.length - 1]
  assert.ok(last)
  last.focus()
  await act(async () => {
    last.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  })
  assert.equal(document.activeElement, buttons[0])

  await act(async () => {
    clickNamed('View all activity')
  })
  assert.deepEqual(calls, ['read', 'clear', 'undo', 'view-all'])
  assert.equal(document.querySelector('[role="dialog"][aria-label="Activity"]'), null)

  await act(async () => {
    bell.click()
  })
  assert.ok(document.querySelector('[role="dialog"][aria-label="Activity"]'))
  await act(async () => {
    document.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  })
  assert.equal(document.querySelector('[role="dialog"][aria-label="Activity"]'), null)
  assert.equal(document.activeElement, bell)

  await mounted.unmount()
})

test('the activity page groups events by date and keeps undo and file rows', async () => {
  const calls: string[] = []
  const operations = [
    operation({
      id: 'today',
      startedAt: noon(0),
      familyName: 'Inter',
      action: 'install',
      unread: true,
      undoable: true,
      items: [
        { id: 'regular', entryId: 'regular', label: 'Inter', outcome: 'succeeded' },
        { id: 'bold', entryId: 'bold', label: 'Inter', outcome: 'succeeded' },
      ],
    }),
    operation({
      id: 'yesterday',
      startedAt: noon(1),
      familyName: 'IBM Plex Mono',
      action: 'deactivate',
      trigger: 'manual',
      outcome: 'succeeded',
    }),
    operation({
      id: 'earlier',
      startedAt: noon(3),
      familyName: 'Liberation Mono',
      action: 'uninstall',
      undone: true,
      outcome: 'succeeded',
    }),
  ]
  const mounted = await mount(
    React.createElement(ActivityView, {
      operations,
      entries: [entry('regular', 'Regular'), entry('bold', 'Bold')],
      onUndo: (id: string) => calls.push(id),
      onMarkAllRead: () => calls.push('read'),
      onClearAll: () => calls.push('clear'),
    }),
  )

  assert.equal(document.querySelector('h1')?.textContent, 'Activity')
  assert.match(document.body.textContent ?? '', /1 unread/)
  assert.equal(document.querySelector('[data-activity-group="today"] h2')?.textContent, 'Today')
  assert.equal(document.querySelector('[data-activity-group="yesterday"] h2')?.textContent, 'Yesterday')
  assert.equal(document.querySelector('[data-activity-group="earlier"] h2')?.textContent, 'Earlier')
  assert.equal(document.querySelector('[data-operation-id="today"]')?.getAttribute('data-marker'), 'unread')
  assert.equal(document.querySelector('[data-operation-id="earlier"]')?.getAttribute('data-marker'), 'undone')
  assert.match(
    document.querySelector('[data-operation-id="earlier"]')?.className ?? '',
    /activity-band/,
  )

  const todayRow = document.querySelector('[data-operation-id="today"] button')
  assert.ok(todayRow instanceof view.HTMLButtonElement)
  await act(async () => {
    todayRow.click()
  })
  assert.match(document.querySelector('[data-operation-id="today"]')?.textContent ?? '', /Regular · TTF/)
  assert.match(document.querySelector('[data-operation-id="today"]')?.textContent ?? '', /succeeded/)

  const undo = [...document.querySelectorAll('button')].find((node) => node.textContent?.includes('Undo'))
  assert.ok(undo)
  await act(async () => {
    undo.click()
    ;[...document.querySelectorAll('button')].find((node) => node.textContent?.includes('Mark all as read'))?.click()
    ;[...document.querySelectorAll('button')].find((node) => node.textContent?.includes('Clear all'))?.click()
  })
  assert.deepEqual(calls, ['today', 'read', 'clear'])
  assert.equal(document.querySelector('h1')?.getAttribute('tabindex'), '-1')

  await mounted.unmount()
})

function pressTab(shiftKey = false) {
  document.dispatchEvent(
    new view.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, shiftKey }),
  )
}

test('mark all as read returns focus to the open popover and Tab stays inside', async () => {
  const op = operation({ id: 'one', startedAt: noon(0), unread: true, familyName: 'Inter' })
  function Harness() {
    const [operations, setOperations] = React.useState([op])
    return React.createElement(
      TooltipProvider,
      null,
      React.createElement(ActivityBell, {
        operations,
        onMarkAllRead: () => setOperations(operations.map((item) => ({ ...item, unread: false }))),
        onClearAll: () => setOperations([]),
        onViewAll: () => {},
      }),
    )
  }
  const mounted = await mount(React.createElement(Harness))
  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  const markAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('Mark all as read'))
  assert.ok(markAll instanceof view.HTMLButtonElement)
  markAll.focus()
  await act(async () => {
    markAll.click()
  })
  assert.equal(
    [...dialog.querySelectorAll('button')].some((node) => node.textContent?.includes('Mark all as read')),
    false,
  )
  assert.equal(document.activeElement, dialog)
  ;(document.activeElement as HTMLElement).blur()
  assert.equal(document.activeElement, document.body)
  await act(async () => {
    pressTab()
  })
  assert.ok(dialog.contains(document.activeElement))
  assert.notEqual(document.activeElement, document.body)
  await mounted.unmount()
})

test('clear all returns focus to the open popover when the list empties', async () => {
  const op = operation({ id: 'one', startedAt: noon(0), unread: true, familyName: 'Inter' })
  function Harness() {
    const [operations, setOperations] = React.useState([op])
    return React.createElement(
      TooltipProvider,
      null,
      React.createElement(ActivityBell, {
        operations,
        onMarkAllRead: () => setOperations(operations.map((item) => ({ ...item, unread: false }))),
        onClearAll: () => setOperations([]),
        onViewAll: () => {},
      }),
    )
  }
  const mounted = await mount(React.createElement(Harness))
  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  const clearAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('Clear all'))
  assert.ok(clearAll instanceof view.HTMLButtonElement)
  clearAll.focus()
  await act(async () => {
    clearAll.click()
  })
  assert.equal([...dialog.querySelectorAll('button')].some((node) => node.textContent?.includes('Clear all')), false)
  assert.match(dialog.textContent ?? '', /No activity yet/)
  assert.equal(document.activeElement, dialog)
  ;(document.activeElement as HTMLElement).blur()
  await act(async () => {
    pressTab()
  })
  const viewAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('View all activity'))
  assert.equal(document.activeElement, viewAll)
  await mounted.unmount()
})

function activityRouteHarness(initialTab: 'library' | 'activity') {
  const op = operation({ id: 'one', startedAt: noon(0), unread: true, familyName: 'Inter' })
  return function Harness() {
    const [tab, setTab] = React.useState(initialTab)
    const [focusRequest, setFocusRequest] = React.useState(0)
    return React.createElement(
      TooltipProvider,
      null,
      React.createElement('input', {
        'aria-label': 'Search',
        onChange: () => setTab('activity'),
        ref: (node: HTMLInputElement | null) => {
          if (!node) return
          const field = node as HTMLInputElement & { openActivity: () => void; leaveActivity: () => void }
          field.openActivity = () => setTab('activity')
          field.leaveActivity = () => setTab('library')
        },
      }),
      React.createElement(ActivityBell, {
        operations: [op],
        onViewAll: () => {
          setTab('activity')
          setFocusRequest((value) => value + 1)
        },
      }),
      tab === 'activity'
        ? React.createElement(ActivityView, {
            operations: [op],
            focusRequest,
            onFocusHandled: () => setFocusRequest(0),
            onUndo: () => {},
          })
        : null,
    )
  }
}

test('view all activity moves focus to the activity page heading', async () => {
  const mounted = await mount(React.createElement(activityRouteHarness('library')))
  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  const viewAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('View all activity'))
  assert.ok(viewAll instanceof view.HTMLButtonElement)
  await act(async () => {
    viewAll.click()
  })
  assert.equal(document.querySelector('[role="dialog"][aria-label="Activity"]'), null)
  const heading = document.querySelector('h1')
  assert.equal(heading?.textContent, 'Activity')
  assert.equal(heading?.getAttribute('tabindex'), '-1')
  assert.equal(document.activeElement, heading)
  await mounted.unmount()
})

test('view all activity focuses the heading when the page is already open', async () => {
  const mounted = await mount(React.createElement(activityRouteHarness('activity')))
  const search = document.querySelector('input[aria-label="Search"]')
  assert.ok(search instanceof view.HTMLInputElement)
  search.focus()
  assert.equal(document.activeElement, search)
  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  const viewAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('View all activity'))
  assert.ok(viewAll instanceof view.HTMLButtonElement)
  await act(async () => {
    viewAll.click()
  })
  assert.equal(document.querySelector('[role="dialog"][aria-label="Activity"]'), null)
  assert.equal(document.activeElement, document.querySelector('h1'))
  await mounted.unmount()
})

test('returning to activity does not reuse a consumed view-all focus request', async () => {
  const mounted = await mount(React.createElement(activityRouteHarness('library')))
  const search = document.querySelector('input[aria-label="Search"]')
  assert.ok(search instanceof view.HTMLInputElement)
  const field = search as view.HTMLInputElement & { openActivity: () => void; leaveActivity: () => void }
  const bell = document.querySelector('button[aria-haspopup="dialog"]')
  assert.ok(bell instanceof view.HTMLButtonElement)
  await act(async () => {
    bell.click()
  })
  const dialog = document.querySelector('[role="dialog"][aria-label="Activity"]')
  assert.ok(dialog instanceof view.HTMLElement)
  const viewAll = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('View all activity'))
  assert.ok(viewAll instanceof view.HTMLButtonElement)
  await act(async () => {
    viewAll.click()
  })
  assert.equal(document.activeElement, document.querySelector('h1'))
  await act(async () => {
    field.leaveActivity()
  })
  assert.equal(document.querySelector('h1'), null)
  field.focus()
  await act(async () => {
    field.openActivity()
  })
  assert.ok(document.querySelector('h1'))
  assert.equal(document.activeElement, field)
  await mounted.unmount()
})

test('search into activity keeps focus in the search field', async () => {
  const mounted = await mount(React.createElement(activityRouteHarness('library')))
  const search = document.querySelector('input[aria-label="Search"]')
  assert.ok(search instanceof view.HTMLInputElement)
  search.focus()
  const setValue = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.set
  await act(async () => {
    setValue?.call(search, 'inter')
    search.dispatchEvent(new view.Event('input', { bubbles: true }))
    search.dispatchEvent(new view.Event('change', { bubbles: true }))
  })
  assert.ok(document.querySelector('h1'))
  assert.equal(document.activeElement, search)
  await mounted.unmount()
})

test('a toast route into activity does not move focus', async () => {
  const mounted = await mount(React.createElement(activityRouteHarness('library')))
  const search = document.querySelector('input[aria-label="Search"]')
  assert.ok(search instanceof view.HTMLInputElement)
  search.focus()
  await act(async () => {
    ;(search as view.HTMLInputElement & { openActivity: () => void }).openActivity()
  })
  assert.ok(document.querySelector('h1'))
  assert.equal(document.activeElement, search)
  await mounted.unmount()
})
