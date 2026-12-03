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
