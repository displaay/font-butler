import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Window } from 'happy-dom'
import { MENU_ANCHOR_GAP, MENU_VIEWPORT_PAD } from '../lib/menuPosition.ts'

const dom = new Window({
  url: 'http://127.0.0.1:43181/',
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
})

const view = dom as unknown as Window & typeof globalThis
view.innerWidth = 920
view.innerHeight = 620
globalThis.window = view
globalThis.document = view.document
globalThis.HTMLElement = view.HTMLElement
globalThis.Element = view.Element
globalThis.Node = view.Node
globalThis.DocumentFragment = view.DocumentFragment
globalThis.SVGElement = view.SVGElement
globalThis.DOMRect = view.DOMRect
globalThis.Event = view.Event
globalThis.KeyboardEvent = view.KeyboardEvent
globalThis.PointerEvent = view.PointerEvent
globalThis.MouseEvent = view.MouseEvent
globalThis.getComputedStyle = view.getComputedStyle.bind(view)
globalThis.requestAnimationFrame = view.requestAnimationFrame.bind(view)
globalThis.cancelAnimationFrame = view.cancelAnimationFrame.bind(view)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const React = await import('react')
const { createRoot } = await import('react-dom/client')
const { act } = await import('react')
const { ProjectSortMenu } = await import('./Sidebar.tsx')

const originalRect = view.HTMLElement.prototype.getBoundingClientRect
let triggerRect = new view.DOMRect(40, 80, 24, 24)

view.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.getAttribute('role') === 'menu') return new view.DOMRect(0, 0, 176, 72)
  if (this.querySelector?.('[aria-label="Sort projects"]')) return triggerRect
  return originalRect.call(this)
}

function menu(): HTMLElement {
  const node = document.querySelector('[role="menu"][aria-label="Sort projects"]')
  assert.ok(node instanceof view.HTMLElement)
  return node
}

async function mount(value: 'name' | 'added' = 'added') {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const changes: Array<'name' | 'added'> = []
  let open = false
  async function render() {
    await act(async () => {
      root.render(
        React.createElement(ProjectSortMenu, {
          value,
          open,
          onOpenChange: (next: boolean) => {
            open = next
          },
          onChange: (next: 'name' | 'added') => {
            changes.push(next)
          },
        }),
      )
    })
  }
  await render()
  return {
    changes,
    async openMenu() {
      const button = host.querySelector('button[aria-label="Sort projects"]')
      assert.ok(button instanceof view.HTMLButtonElement)
      button.click()
      await render()
    },
    async settle() {
      await render()
    },
    async unmount() {
      await act(async () => {
        root.unmount()
      })
      host.remove()
    },
  }
}

test('the projects sort menu shifts inside the window instead of opening past the left edge', async () => {
  triggerRect = new view.DOMRect(40, 80, 24, 24)
  const harness = await mount('added')
  await harness.openMenu()
  const popup = menu()
  assert.equal(popup.parentElement, document.body)
  assert.equal(popup.style.visibility, '')
  const left = Number.parseFloat(popup.style.left)
  const top = Number.parseFloat(popup.style.top)
  assert.equal(left, MENU_VIEWPORT_PAD)
  assert.equal(top, triggerRect.bottom + MENU_ANCHOR_GAP)
  assert.ok(left + 176 <= view.innerWidth - MENU_VIEWPORT_PAD)
  const checked = popup.querySelector('[aria-checked="true"]')
  assert.equal(checked?.textContent, 'Sort by date added')
  await harness.unmount()
})

test('the projects sort menu stays end-aligned when that already fits', async () => {
  triggerRect = new view.DOMRect(196, 80, 24, 24)
  const harness = await mount('name')
  await harness.openMenu()
  const popup = menu()
  assert.equal(Number.parseFloat(popup.style.left), triggerRect.right - 176)
  assert.equal(popup.querySelector('[aria-checked="true"]')?.textContent, 'Sort by name')
  await harness.unmount()
})

test('choosing a sort still reports that mode and closes the menu', async () => {
  triggerRect = new view.DOMRect(40, 80, 24, 24)
  const harness = await mount('added')
  await harness.openMenu()
  const byName = [...menu().querySelectorAll('button')].find(
    (button) => button.textContent === 'Sort by name',
  )
  assert.ok(byName)
  byName.click()
  await harness.settle()
  assert.deepEqual(harness.changes, ['name'])
  assert.equal(document.querySelector('[role="menu"][aria-label="Sort projects"]'), null)
  await harness.unmount()
})

after(() => {
  view.HTMLElement.prototype.getBoundingClientRect = originalRect
  view.close()
})
