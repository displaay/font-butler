import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Check, CheckCheck, ChevronDown, ChevronRight, CircleX, ListX, Undo2 } from 'lucide-react'
import { api } from '@/lib/api'
import {
  activityCountLabel,
  activityItemLabel,
  activityMarkerKind,
  activityMetaLine,
  activityRowLabel,
  groupActivityByDate,
  unreadActivityCount,
  type ActivityMarkerKind,
} from '@/lib/activityInbox'
import { cn } from '@/lib/utils'
import type { CatalogEntry, Operation } from '@/lib/types'

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]'

export function ActivityMarker({
  kind,
  ring = 'var(--background)',
}: {
  kind: ActivityMarkerKind
  ring?: string
}) {
  if (kind === 'unread') {
    return (
      <span
        className="mt-[5px] size-[7px] shrink-0 rounded-full bg-[var(--activity-unread)]"
        style={{ boxShadow: `0 0 0 1.5px ${ring}` }}
        data-activity-unread-dot=""
        aria-hidden
      />
    )
  }
  const iconClass = 'mt-0.5 size-3.5 shrink-0'
  if (kind === 'failed') {
    return <CircleX className={cn(iconClass, 'text-[#DC2626] dark:text-[#F87171]')} aria-hidden />
  }
  if (kind === 'undone') {
    return <Undo2 className={cn(iconClass, 'text-[var(--row-ink-muted)]')} aria-hidden />
  }
  return <Check className={cn(iconClass, 'text-[var(--row-ink-muted)]')} strokeWidth={1.75} aria-hidden />
}

export function ActivityEventRow({
  operation,
  entriesById,
  expanded,
  onToggle,
  onUndo,
  markerRing = 'var(--background)',
}: {
  operation: Operation
  entriesById: Map<string, CatalogEntry>
  expanded: boolean
  onToggle: () => void
  onUndo?: () => void
  markerRing?: string
}) {
  const marker = activityMarkerKind(operation)
  const multi = operation.items.length > 1
  const muted = Boolean(operation.undone)
  const canUndo = operation.undoable && !operation.undone
  return (
    <li
      className="activity-band"
      data-open={expanded ? 'true' : 'false'}
      data-operation-id={operation.id}
      data-unread={operation.unread ? 'true' : 'false'}
      data-marker={marker}
    >
      <div className="activity-row-divider" />
      <div className="activity-row rounded-[8px] px-2 py-1.5">
        <div className="flex items-start gap-2">
          <button
            type="button"
            className={cn('flex min-w-0 flex-1 items-start gap-2 rounded-[6px] text-left', focusRing)}
            aria-expanded={operation.items.length > 0 ? expanded : undefined}
            onClick={onToggle}
          >
            <ActivityMarker kind={marker} ring={markerRing} />
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-1">
                {multi ? (
                  expanded ? (
                    <ChevronDown className="size-3.5 shrink-0 text-[var(--row-ink-muted)]" aria-hidden />
                  ) : (
                    <ChevronRight className="size-3.5 shrink-0 text-[var(--row-ink-muted)]" aria-hidden />
                  )
                ) : null}
                <span
                  className={cn(
                    'truncate text-[13px] font-medium',
                    muted ? 'text-[var(--row-ink-muted)]' : 'text-[var(--row-ink)]',
                  )}
                >
                  {activityRowLabel(operation)}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-[var(--row-meta)]">
                {activityMetaLine(operation)}
              </span>
            </span>
          </button>
          {canUndo && onUndo ? (
            <button
              type="button"
              className={cn(
                'inline-flex h-6 shrink-0 items-center gap-1 rounded-full border-0 bg-[var(--sidebar-control)] px-2 text-[12px] font-medium text-[var(--sidebar-ink)] hover:bg-[#EAEAEB] dark:hover:bg-[#3f3f46]',
                focusRing,
              )}
              onClick={onUndo}
            >
              <Undo2 className="size-3" aria-hidden /> Undo
            </button>
          ) : null}
        </div>
        {expanded && operation.items.length > 0 ? (
          <ul className="mt-1.5 space-y-1 pl-5 text-[12px]">
            {operation.items.map((item) => {
              const label = activityItemLabel(
                item,
                item.entryId ? entriesById.get(item.entryId) : undefined,
              )
              return (
                <li key={item.id} className="flex justify-between gap-3 text-[var(--row-meta)]">
                  <span className="min-w-0 truncate" title={label}>
                    {label}
                  </span>
                  <span className="shrink-0">
                    {item.outcome}
                    {item.reason ? ` · ${item.reason}` : ''}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>
    </li>
  )
}

function PageAction({
  children,
  onClick,
}: {
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-[8px] border-0 bg-[var(--sidebar-control)] px-2.5 text-[12.5px] font-medium text-[var(--sidebar-ink)] hover:bg-[#EAEAEB] dark:hover:bg-[#3f3f46]',
        focusRing,
      )}
    >
      {children}
    </button>
  )
}

export function ActivityView({
  operations,
  query = '',
  entries = [],
  highlightId,
  focusRequest = 0,
  onFocusHandled,
  onUndo,
  onMarkAllRead,
  onClearAll,
}: {
  operations: Operation[]
  query?: string
  entries?: CatalogEntry[]
  highlightId?: string | null
  focusRequest?: number
  onFocusHandled?: () => void
  onUndo: (id: string) => void
  onMarkAllRead?: () => void
  onClearAll?: () => void
}) {
  const [expanded, setExpanded] = useState<string | null>(highlightId ?? null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const unreadCount = unreadActivityCount(operations)
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]))
  const groups = groupActivityByDate(operations)

  useEffect(() => {
    if (highlightId) setExpanded(highlightId)
  }, [highlightId])

  useEffect(() => {
    if (!focusRequest) return
    headingRef.current?.focus()
    onFocusHandled?.()
  }, [focusRequest, onFocusHandled])

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-3 pt-4 pb-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold text-[var(--row-ink)] outline-none">Activity</h1>
          <span className="text-[13px] text-[var(--row-ink-muted)]">{activityCountLabel(unreadCount, 'unread')}</span>
        </div>
        {operations.length > 0 ? (
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && onMarkAllRead ? (
              <PageAction onClick={onMarkAllRead}>
                <CheckCheck className="size-3.5" aria-hidden /> Mark all as read
              </PageAction>
            ) : null}
            {onClearAll ? (
              <PageAction onClick={onClearAll}>
                <ListX className="size-3.5" aria-hidden /> Clear all
              </PageAction>
            ) : null}
          </div>
        ) : null}
      </header>
      {operations.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
          {query.trim()
            ? 'No activity matches this search.'
            : 'Activity appears here after imports, updates, restores, repairs, and activation changes.'}
        </div>
      ) : (
        <div className="min-h-0 flex-1 px-1 pb-4">
          {groups.map((group) => (
            <section key={group.id} data-activity-group={group.id} aria-label={group.label}>
              <h2 className="px-3 pt-3 pb-1 text-[10px] font-medium tracking-wide text-[var(--row-ink-muted)] uppercase">
                {group.label}
              </h2>
              <ul>
                {group.items.map((operation) => (
                  <ActivityEventRow
                    key={operation.id}
                    operation={operation}
                    entriesById={entriesById}
                    expanded={expanded === operation.id}
                    onToggle={() => setExpanded(expanded === operation.id ? null : operation.id)}
                    onUndo={() => onUndo(operation.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

export async function loadActivity(): Promise<Operation[]> {
  try {
    return (await api.activity()).operations
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Could not load activity')
    return []
  }
}
