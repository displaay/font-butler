import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, CheckCheck, ListX } from 'lucide-react'
import { ActivityEventRow } from '@/components/ActivityView'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  activityCountLabel,
  recentActivity,
  unreadActivityCount,
} from '@/lib/activityInbox'
import { cn } from '@/lib/utils'
import type { CatalogEntry, Operation } from '@/lib/types'

const bellFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--sidebar)]'

const popoverFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--popover)]'

function focusableControls(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')).filter(
    (node) => !node.hasAttribute('disabled') && node.tabIndex !== -1,
  )
}

export function ActivityBell({
  operations,
  entries = [],
  onUndo,
  onMarkAllRead,
  onClearAll,
  onViewAll,
}: {
  operations: Operation[]
  entries?: CatalogEntry[]
  onUndo?: (id: string) => void
  onMarkAllRead?: () => void
  onClearAll?: () => void
  onViewAll?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const unreadCount = unreadActivityCount(operations)
  const preview = recentActivity(operations)
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]))
  const label = unreadCount > 0 ? `Activity, ${activityCountLabel(unreadCount, 'unread')}` : 'Activity'

  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const trigger = buttonRef.current?.getBoundingClientRect()
      const panel = panelRef.current?.getBoundingClientRect()
      if (!trigger) return
      const width = panel?.width || 300
      const height = panel?.height || 280
      const left = Math.max(8, Math.min(trigger.right - width, window.innerWidth - width - 8))
      const below = trigger.bottom + 6
      const top = below + height > window.innerHeight - 8 ? Math.max(8, trigger.top - height - 6) : below
      setCoords((current) =>
        current && current.top === top && current.left === left ? current : { top, left },
      )
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, preview.length, expanded])

  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return
    const active = document.activeElement
    if (active instanceof Node && (active === panel || panel.contains(active))) return
    panel.focus()
  }, [open, unreadCount, operations.length])

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    panel?.focus()
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (buttonRef.current?.contains(target) || panel?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        buttonRef.current?.focus()
        return
      }
      if (!panel || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Tab')) return
      const target = event.target as Node | null
      const inside = target === panel || (target != null && panel.contains(target))
      const items = focusableControls(panel)
      if (!inside) {
        event.preventDefault()
        const edge = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? items.length - 1 : 0
        ;(items[edge] ?? panel).focus()
        return
      }
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const index = items.indexOf(document.activeElement as HTMLElement)
      if (event.key === 'Tab') {
        const leavingForward = !event.shiftKey && (index < 0 || index >= items.length - 1)
        const leavingBackward = event.shiftKey && index <= 0
        if (!leavingForward && !leavingBackward) return
        event.preventDefault()
        items[event.shiftKey ? items.length - 1 : 0]?.focus()
        return
      }
      event.preventDefault()
      const nextIndex =
        event.key === 'ArrowDown'
          ? (index + 1 + items.length) % items.length
          : (index - 1 + items.length) % items.length
      items[nextIndex]?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            ref={buttonRef}
            type="button"
            className={cn(
              'app-region-no-drag relative inline-flex size-6 items-center justify-center rounded-[6px] text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)]',
              open && 'bg-[var(--sidebar-hover)]',
              bellFocus,
            )}
            aria-label={label}
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((value) => !value)}
          >
            <Bell className="size-[15px]" strokeWidth={1.75} aria-hidden />
            {unreadCount > 0 ? (
              <span
                className="absolute top-0 right-0 size-[7px] rounded-full bg-[var(--activity-unread)]"
                style={{ boxShadow: '0 0 0 1.5px var(--sidebar)' }}
                data-activity-unread-dot=""
                aria-hidden
              />
            ) : null}
          </button>
        </TooltipTrigger>
        <TooltipContent>Activity</TooltipContent>
      </Tooltip>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-modal="true"
              aria-label="Activity"
              tabIndex={-1}
              style={
                coords
                  ? { top: coords.top, left: coords.left }
                  : { top: 0, left: 0, visibility: 'hidden' }
              }
              className="fixed z-50 flex w-[300px] max-w-[calc(100vw-16px)] flex-col rounded-[12px] border border-[var(--row-hairline)] bg-popover text-popover-foreground shadow-[0_12px_40px_rgba(0,0,0,0.12)] outline-none dark:shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2.5 pb-1.5">
                <div className="flex min-w-0 items-baseline gap-1.5">
                  <span className="text-[13px] font-medium text-[var(--row-ink)]">Activity</span>
                  <span className="text-[12px] text-[var(--row-ink-muted)]">
                    {activityCountLabel(unreadCount, 'unread')}
                  </span>
                </div>
                <div className="ml-auto flex items-center">
                  {unreadCount > 0 && onMarkAllRead ? (
                    <button
                      type="button"
                      className={cn(
                        'inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[12px] text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink)]',
                        popoverFocus,
                      )}
                      onClick={onMarkAllRead}
                    >
                      <CheckCheck className="size-3" aria-hidden /> Mark all as read
                    </button>
                  ) : null}
                  {operations.length > 0 && onClearAll ? (
                    <button
                      type="button"
                      className={cn(
                        'inline-flex items-center gap-1 rounded-[6px] px-1.5 py-1 text-[12px] text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-[var(--sidebar-ink)]',
                        popoverFocus,
                      )}
                      onClick={onClearAll}
                    >
                      <ListX className="size-3" aria-hidden /> Clear all
                    </button>
                  ) : null}
                </div>
              </div>
              {preview.length === 0 ? (
                <p className="px-3 py-4 text-[12px] text-[var(--row-ink-muted)]">No activity yet.</p>
              ) : (
                <ul className="max-h-[min(420px,60vh)] overflow-y-auto px-1 pb-1">
                  {preview.map((operation) => (
                    <ActivityEventRow
                      key={operation.id}
                      operation={operation}
                      entriesById={entriesById}
                      expanded={expanded === operation.id}
                      onToggle={() => setExpanded(expanded === operation.id ? null : operation.id)}
                      onUndo={onUndo ? () => onUndo(operation.id) : undefined}
                      markerRing="var(--popover)"
                    />
                  ))}
                </ul>
              )}
              <button
                type="button"
                className={cn(
                  'flex items-center justify-between gap-3 border-t border-[var(--row-hairline)] px-3 py-2 text-left text-[13px] text-[var(--row-ink)] hover:bg-[var(--row-hover)]',
                  popoverFocus,
                )}
                onClick={() => {
                  setOpen(false)
                  onViewAll?.()
                }}
              >
                <span>View all activity</span>
                <span className="text-[12px] text-[var(--row-ink-muted)]">
                  {activityCountLabel(operations.length, 'event')} →
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
