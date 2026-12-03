import type { MouseEvent, ReactNode } from 'react'
import { ChevronDown, ChevronUp, Ellipsis, Laptop, Link2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const rowFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]'

function openRowContextMenu(event: MouseEvent<HTMLElement>) {
  event.preventDefault()
  event.stopPropagation()
  const band = event.currentTarget.closest('[data-library-band]')
  const trigger = band?.querySelector('[data-row-menu-trigger]')
  if (!(trigger instanceof HTMLElement)) return
  const rect = event.currentTarget.getBoundingClientRect()
  trigger.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: rect.left,
      clientY: rect.bottom,
    }),
  )
}

export function RowExpandButton({
  expanded,
  onClick,
}: {
  expanded: boolean
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      data-no-marquee=""
      aria-expanded={expanded}
      aria-label={expanded ? 'Hide instances' : 'Show instances'}
      onClick={onClick}
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--row-ink-muted)] hover:bg-[var(--row-action)] hover:text-[var(--row-ink)]',
        rowFocus,
      )}
    >
      {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
    </button>
  )
}

export function RowMoreButton() {
  return (
    <button
      type="button"
      data-no-marquee=""
      aria-label="More actions"
      onClick={openRowContextMenu}
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--row-action)] text-[var(--row-ink)]',
        rowFocus,
      )}
    >
      <Ellipsis className="size-3.5" />
    </button>
  )
}

export function RowActionCluster({
  hot,
  indicators,
  actions,
}: {
  hot: boolean
  indicators: ReactNode
  actions: ReactNode
}) {
  return (
    <div className="grid shrink-0 items-center">
      <div
        className={cn(
          'col-start-1 row-start-1 flex items-center justify-end gap-1.5',
          hot && 'pointer-events-none invisible',
        )}
      >
        {indicators}
      </div>
      <div
        className={cn(
          'col-start-1 row-start-1 flex items-center justify-end gap-1',
          !hot && 'pointer-events-none opacity-0',
        )}
      >
        {actions}
        <RowMoreButton />
      </div>
    </div>
  )
}

export function RowIndicators({
  update = false,
  system = false,
  source = false,
  macos = false,
  adobe = false,
}: {
  update?: boolean
  system?: boolean
  source?: boolean
  macos?: boolean
  adobe?: boolean
}) {
  if (!update && !system && !source && !macos && !adobe) return null
  return (
    <span className="flex items-center gap-1.5 text-[var(--row-ink-muted)]">
      {update ? (
        <span className="text-[12px] font-medium text-[var(--row-update)]">Update available</span>
      ) : null}
      {system ? <span className="text-[12px] text-[var(--row-meta)]">System</span> : null}
      {source ? (
        <span title="Source file on disk" aria-label="Source file on disk">
          <Link2 className="size-3.5" aria-hidden />
        </span>
      ) : null}
      {macos ? (
        <span title="This computer">
          <Laptop className="size-3.5" aria-hidden />
        </span>
      ) : null}
      {adobe ? (
        <span
          title="Adobe folder"
          aria-label="Adobe folder"
          className="inline-flex size-4 items-center justify-center rounded-[4px] bg-[var(--row-adobe)] text-[9px] font-semibold leading-none text-[var(--row-ink)]"
        >
          Ai
        </span>
      ) : null}
    </span>
  )
}
