import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anchoredMenuCoords, MENU_ANCHOR_GAP, MENU_VIEWPORT_PAD } from './menuPosition.ts'

const viewport = { width: 920, height: 620 }
const menu = { width: 176, height: 72 }

test('a menu that fits stays end-aligned under the trigger', () => {
  const coords = anchoredMenuCoords(
    { top: 80, right: 220, bottom: 104, left: 196 },
    menu,
    'down',
    'end',
    viewport,
  )
  assert.equal(coords.left, 220 - menu.width)
  assert.equal(coords.top, 104 + MENU_ANCHOR_GAP)
})

test('a menu that would cross the left edge shifts fully inside the window', () => {
  const coords = anchoredMenuCoords(
    { top: 80, right: 64, bottom: 104, left: 40 },
    menu,
    'down',
    'end',
    viewport,
  )
  assert.equal(coords.left, MENU_VIEWPORT_PAD)
  assert.ok(coords.left + menu.width <= viewport.width - MENU_VIEWPORT_PAD)
  assert.equal(coords.top, 104 + MENU_ANCHOR_GAP)
})

test('a menu that would cross the right edge shifts back inside the window', () => {
  const coords = anchoredMenuCoords(
    { top: 80, right: 900, bottom: 104, left: 860 },
    menu,
    'down',
    'start',
    viewport,
  )
  assert.equal(coords.left, viewport.width - menu.width - MENU_VIEWPORT_PAD)
  assert.ok(coords.left >= MENU_VIEWPORT_PAD)
})

test('a menu that does not fit below the trigger flips above it', () => {
  const trigger = { top: 560, right: 220, bottom: 584, left: 196 }
  const coords = anchoredMenuCoords(trigger, menu, 'down', 'end', viewport)
  assert.equal(coords.top, trigger.top - menu.height - MENU_ANCHOR_GAP)
  assert.ok(coords.top >= MENU_VIEWPORT_PAD)
  assert.ok(coords.top + menu.height <= viewport.height - MENU_VIEWPORT_PAD)
})
