export const MENU_VIEWPORT_PAD = 8
export const MENU_ANCHOR_GAP = 4

export type MenuPlacement = 'up' | 'down'
export type MenuAlign = 'start' | 'end'
export type MenuCoords = { top: number; left: number }

export type MenuAnchorRect = {
  top: number
  right: number
  bottom: number
  left: number
}

/** Keep a trigger-anchored menu inside the viewport: flip vertically, then shift. */
export function anchoredMenuCoords(
  trigger: MenuAnchorRect,
  menuSize: { width: number; height: number },
  placement: MenuPlacement,
  align: MenuAlign,
  viewport: { width: number; height: number } = {
    width: window.innerWidth,
    height: window.innerHeight,
  },
): MenuCoords {
  const vw = viewport.width
  const vh = viewport.height
  const width = Math.min(menuSize.width, vw - MENU_VIEWPORT_PAD * 2)
  const height = Math.min(menuSize.height, vh - MENU_VIEWPORT_PAD * 2)
  let left = align === 'start' ? trigger.left : trigger.right - menuSize.width
  left = Math.min(Math.max(MENU_VIEWPORT_PAD, left), vw - width - MENU_VIEWPORT_PAD)

  const below = trigger.bottom + MENU_ANCHOR_GAP
  const above = trigger.top - height - MENU_ANCHOR_GAP
  const preferUp = placement === 'up'
  const fitsBelow = below + height <= vh - MENU_VIEWPORT_PAD
  const fitsAbove = above >= MENU_VIEWPORT_PAD
  let top = preferUp
    ? fitsAbove || !fitsBelow
      ? above
      : below
    : fitsBelow || !fitsAbove
      ? below
      : above
  top = Math.min(Math.max(MENU_VIEWPORT_PAD, top), vh - height - MENU_VIEWPORT_PAD)
  return { top, left }
}
