import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

function channel(hex: string, start: number): number {
  const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const color = hex.replace('#', '')
  return 0.2126 * channel(color, 0) + 0.7152 * channel(color, 2) + 0.0722 * channel(color, 4)
}

function contrast(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background))
  const darker = Math.min(luminance(foreground), luminance(background))
  return (lighter + 0.05) / (darker + 0.05)
}

function token(css: string, block: string, name: string): string {
  const section = block === 'dark' ? css.slice(css.indexOf('.dark {')) : css.slice(0, css.indexOf('.dark {'))
  const match = section.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
  assert.ok(match, `${name} in ${block}`)
  return match[1]!
}

test('row status dots, paths, and inactive sort labels clear their contrast floors', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const light = {
    white: '#ffffff',
    hover: token(css, 'light', '--row-hover'),
    selected: token(css, 'light', '--row-selected'),
    idle: token(css, 'light', '--row-dot-idle'),
    installed: token(css, 'light', '--row-dot-installed'),
    path: token(css, 'light', '--tile-path'),
    muted: token(css, 'light', '--segment-muted'),
    track: token(css, 'light', '--segment-track'),
  }
  const dark = {
    rest: token(css, 'dark', '--background'),
    hover: token(css, 'dark', '--row-hover'),
    selected: token(css, 'dark', '--row-selected'),
    idle: token(css, 'dark', '--row-dot-idle'),
    installed: token(css, 'dark', '--row-dot-installed'),
    path: token(css, 'dark', '--tile-path'),
  }

  for (const fill of [light.white, light.hover, light.selected]) {
    assert.ok(contrast(light.idle, fill) >= 3, `idle ${light.idle} on ${fill} = ${contrast(light.idle, fill)}`)
    assert.ok(
      contrast(light.installed, fill) >= 3,
      `installed ${light.installed} on ${fill} = ${contrast(light.installed, fill)}`,
    )
    assert.ok(contrast(light.path, fill) >= 4.5, `path ${light.path} on ${fill} = ${contrast(light.path, fill)}`)
  }
  for (const fill of [dark.rest, dark.hover, dark.selected]) {
    assert.ok(contrast(dark.idle, fill) >= 3, `dark idle ${dark.idle} on ${fill} = ${contrast(dark.idle, fill)}`)
    assert.ok(
      contrast(dark.installed, fill) >= 3,
      `dark installed ${dark.installed} on ${fill} = ${contrast(dark.installed, fill)}`,
    )
    assert.ok(contrast(dark.path, fill) >= 4.5, `dark path ${dark.path} on ${fill} = ${contrast(dark.path, fill)}`)
  }
  assert.ok(contrast(light.muted, light.track) >= 4.5)
  assert.equal(light.installed, '#15803d')
  assert.equal(dark.installed, '#22c55e')
})

test('sidebar text, counts, and the unread dot clear their contrast floors', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const light = {
    sidebar: token(css, 'light', '--sidebar'),
    active: token(css, 'light', '--sidebar-active'),
    hover: token(css, 'light', '--sidebar-hover'),
    muted: token(css, 'light', '--sidebar-muted'),
    count: token(css, 'light', '--sidebar-count'),
    ink: token(css, 'light', '--sidebar-ink'),
    unread: token(css, 'light', '--activity-unread'),
  }
  const dark = {
    sidebar: token(css, 'dark', '--sidebar'),
    active: token(css, 'dark', '--sidebar-active'),
    muted: token(css, 'dark', '--sidebar-muted'),
    count: token(css, 'dark', '--sidebar-count'),
    unread: token(css, 'dark', '--activity-unread'),
  }
  for (const fill of [light.sidebar, light.hover]) {
    assert.ok(contrast(light.muted, fill) >= 4.5, `muted ${light.muted} on ${fill} = ${contrast(light.muted, fill)}`)
  }
  assert.ok(contrast(light.count, light.active) >= 4.5)
  assert.ok(contrast(light.ink, light.active) >= 4.5)
  assert.ok(contrast(light.unread, light.sidebar) >= 3, `unread ${light.unread} on ${light.sidebar}`)
  assert.ok(contrast(dark.muted, dark.sidebar) >= 4.5)
  assert.ok(contrast(dark.count, dark.active) >= 4.5)
  assert.ok(contrast(dark.unread, dark.sidebar) >= 3)
  assert.equal(light.sidebar, '#fcfcfc')
  assert.equal(light.unread, '#15803d')
  assert.equal(dark.unread, '#22c55e')
})

test('sidebar search reads as an input and its focus chrome clears 3:1', () => {
  const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
  const light = {
    fill: token(css, 'light', '--sidebar-search-fill'),
    border: token(css, 'light', '--sidebar-search-border'),
    placeholder: token(css, 'light', '--sidebar-search-placeholder'),
    icon: token(css, 'light', '--sidebar-search-icon'),
    focusBorder: token(css, 'light', '--sidebar-search-focus-border'),
    focusRing: token(css, 'light', '--sidebar-search-focus-ring'),
    sidebar: token(css, 'light', '--sidebar'),
  }
  const dark = {
    fill: token(css, 'dark', '--sidebar-search-fill'),
    placeholder: token(css, 'dark', '--sidebar-search-placeholder'),
    icon: token(css, 'dark', '--sidebar-search-icon'),
    focusBorder: token(css, 'dark', '--sidebar-search-focus-border'),
    focusRing: token(css, 'dark', '--sidebar-search-focus-ring'),
    sidebar: token(css, 'dark', '--sidebar'),
  }
  assert.equal(light.fill, '#ffffff')
  assert.equal(light.border, '#e4e4e7')
  assert.equal(light.placeholder, '#72727b')
  assert.equal(light.icon, '#92929b')
  assert.equal(light.focusBorder, '#8d8d8d')
  assert.equal(light.focusRing, '#f4f4f5')
  assert.ok(contrast(light.placeholder, light.fill) >= 4.5)
  assert.ok(contrast(light.icon, light.fill) >= 3)
  assert.ok(contrast(light.focusBorder, light.fill) >= 3, 'focus border against the field')
  assert.ok(contrast(light.focusBorder, light.focusRing) >= 3, 'focus border against the ring')
  assert.equal(dark.placeholder, '#a1a1aa')
  assert.equal(dark.icon, '#a1a1aa')
  assert.equal(dark.focusBorder, '#a1a1aa')
  assert.equal(dark.focusRing, '#27272a')
  assert.ok(contrast(dark.placeholder, dark.fill) >= 4.5)
  assert.ok(contrast(dark.icon, dark.fill) >= 3)
  assert.ok(contrast(dark.focusBorder, dark.fill) >= 3, 'the dark focus border is the 1.4.11 indicator')
  const resting = css.match(/\.sidebar-search \{[^}]+\}/)?.[0] ?? ''
  const focus = css.match(/\.sidebar-search:focus-within \{[^}]+\}/)?.[0] ?? ''
  assert.match(resting, /min-height:\s*30px/)
  assert.match(resting, /border-radius:\s*8px/)
  assert.match(resting, /inset 0 0 0 1px var\(--sidebar-search-border\)/)
  assert.match(resting, /inset 0 1px 2px var\(--sidebar-search-inset\)/)
  assert.match(focus, /inset 0 0 0 1px var\(--sidebar-search-focus-border\)/)
  assert.match(focus, /0 0 0 3px var\(--sidebar-search-focus-ring\)/)
})
