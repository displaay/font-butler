import type { MouseEvent, PointerEvent, ReactNode } from 'react'
import { Ellipsis, Link2 } from 'lucide-react'
import { AaPreview, PreviewRetryBoundary } from '@/components/AaPreview'
import { DestinationIcons, RetailBadge, RowStatusDot, SourceBadge, TrialBadge } from '@/components/Badges'
import { InstanceMenuItems } from '@/components/BatchActions'
import { DisplaayMark } from '@/components/DisplaayMark'
import { catalogFontFamily, systemFontFamily } from '@/components/FontFaceStyles'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { hasInstanceMenuActions, instanceContextMenuOpen, instanceMenuPlan, type InstanceMenuPlan } from '@/lib/eligibility'
import { entryHasPreviewFile } from '@/lib/group'
import type { InstanceRow } from '@/lib/instances'
import { formatLabel, normalizeFormat } from '@/lib/formats'
import { cardPreviewSample } from '@/lib/previewSample'
import { instanceInstallLabel } from '@/lib/state'
import type { CatalogEntry } from '@/lib/types'
import { cn } from '@/lib/utils'

export type InstanceActions = {
  entries: CatalogEntry[]
  busy: boolean
  onInstall: (entryId: string) => void
  onActivate: (entryId: string) => void
  onActivateUntilQuit?: (entryId: string) => void
  onDeactivate: (entryId: string) => void
  onUninstall: (entryId: string) => void
  onInstallToAdobe: (entryId: string) => void
  onUninstallFromAdobe?: (entryId: string) => void
  adobeAvailable?: boolean
  onFormatSwap?: (entryId: string) => void
  onOpen?: (entryId: string) => void
  onTurnRetailSyncOff?: (entryId: string) => void
  onRevealInstalled?: (entryId: string) => void
  onRevealSource?: (entryId: string) => void
  uninstallOnly?: boolean
}

function stopFamilyMenu(event: MouseEvent | PointerEvent) {
  event.stopPropagation()
}

function InstanceRowMenu({
  entry,
  family,
  busy,
  children,
  onInstall,
  onActivate,
  onActivateUntilQuit,
  onDeactivate,
  onUninstall,
  onInstallToAdobe,
  adobeAvailable = true,
  onUninstallFromAdobe,
  onFormatSwap,
  onOpen,
  onTurnRetailSyncOff,
  onRevealInstalled,
  onRevealSource,
  retailSynced,
  uninstallOnly = false,
}: {
  entry: CatalogEntry
  family: CatalogEntry[]
  busy: boolean
  children: ReactNode
  onInstall: (entryId: string) => void
  onActivate: (entryId: string) => void
  onActivateUntilQuit?: (entryId: string) => void
  onDeactivate: (entryId: string) => void
  onUninstall: (entryId: string) => void
  onInstallToAdobe: (entryId: string) => void
  adobeAvailable?: boolean
  onUninstallFromAdobe?: (entryId: string) => void
  onFormatSwap?: (entryId: string) => void
  onOpen?: (entryId: string) => void
  onTurnRetailSyncOff?: (entryId: string) => void
  onRevealInstalled?: (entryId: string) => void
  onRevealSource?: (entryId: string) => void
  retailSynced?: boolean
  uninstallOnly?: boolean
}) {
  const plan = instanceMenuPlan(entry, family, adobeAvailable)
  const showTurnSyncOff = Boolean(onTurnRetailSyncOff && retailSynced)
  if (
    !instanceContextMenuOpen(entry, plan, {
      turnRetailSyncOff: showTurnSyncOff,
      uninstallOnly,
    })
  ) {
    return children
  }
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) onOpen?.(entry.id)
      }}
    >
      <ContextMenuTrigger asChild onContextMenu={stopFamilyMenu} onPointerDown={stopFamilyMenu}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent>
        {uninstallOnly ? (
          <ContextMenuItem disabled={busy} onSelect={() => onUninstall(entry.id)}>
            Uninstall
          </ContextMenuItem>
        ) : showTurnSyncOff ? (
          <>
            <ContextMenuItem disabled={busy} onSelect={() => onTurnRetailSyncOff?.(entry.id)}>
              <DisplaayMark /> Turn sync off
            </ContextMenuItem>
            {hasInstanceMenuActions(plan) ? <ContextMenuSeparator /> : null}
          </>
        ) : null}
        {uninstallOnly ? null : (
        <InstanceMenuItems
          entry={entry}
          plan={plan}
          entryId={entry.id}
          busy={busy}
          onRevealInstalled={() => onRevealInstalled?.(entry.id)}
          onRevealSource={() => onRevealSource?.(entry.id)}
          onInstall={() => onInstall(entry.id)}
          onActivate={() => onActivate(entry.id)}
          onActivateUntilQuit={onActivateUntilQuit ? () => onActivateUntilQuit(entry.id) : undefined}
          onDeactivate={() => onDeactivate(entry.id)}
          onUninstall={() => onUninstall(entry.id)}
          onInstallToAdobe={() => onInstallToAdobe(entry.id)}
          onUninstallFromAdobe={onUninstallFromAdobe ? () => onUninstallFromAdobe(entry.id) : undefined}
          onFormatSwap={onFormatSwap ? () => onFormatSwap(entry.id) : undefined}
        />
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}

const styleRowFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]'

function primaryInstanceAction(
  plan: InstanceMenuPlan,
  actions: InstanceActions,
  entryId: string,
): { label: string; run: () => void } | null {
  if (actions.uninstallOnly) return null
  if (plan.install) return { label: 'Install instance', run: () => actions.onInstall(entryId) }
  if (plan.activate) return { label: 'Activate instance', run: () => actions.onActivate(entryId) }
  return null
}

function styleStatus(state: InstanceRow['installState']): 'installed' | 'deactivated' | 'idle' {
  if (state === 'installed') return 'installed'
  if (state === 'deactivated') return 'deactivated'
  return 'idle'
}

export function InstanceList({
  rows,
  selectedEntryId,
  onSelectEntry,
  instanceActions,
  className,
  variant = 'default',
  inset = 'list',
}: {
  rows: InstanceRow[]
  selectedEntryId?: string | null
  onSelectEntry?: (entryId: string) => void
  instanceActions?: InstanceActions
  className?: string
  variant?: 'default' | 'family'
  /** `list` lines the style name up with the family name. `text` sits inside the band's px-3. */
  inset?: 'list' | 'text'
}) {
  return (
    <ul className={cn(variant === 'family' ? 'flex flex-col' : 'detail-instance-list', className)}>
      {rows.map((row) => {
        const family = row.catalogEntryId
          ? catalogFontFamily(row.catalogEntryId)
          : row.systemPath
            ? systemFontFamily(row.systemPath)
            : 'ui-sans-serif'
        const selected = row.catalogEntryId && row.catalogEntryId === selectedEntryId
        const clickable = Boolean(row.catalogEntryId && onSelectEntry)
        const entry =
          row.catalogEntryId && instanceActions
            ? instanceActions.entries.find((item) => item.id === row.catalogEntryId)
            : undefined
        const familyRow = variant === 'family'
        const format = row.format ? normalizeFormat(row.format) : ''
        const button = familyRow ? (
          <div
            className={cn(
              'flex h-10 items-center gap-2 border-t border-[var(--row-style-line)]',
              inset === 'text' ? 'pr-0 pl-[14px]' : 'pr-3 pl-[87px]',
            )}
          >
            <button
              type="button"
              data-instance-select=""
              disabled={!clickable}
              onClick={() => row.catalogEntryId && onSelectEntry?.(row.catalogEntryId)}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2 text-left',
                styleRowFocus,
                !clickable && 'cursor-default',
              )}
            >
              <RowStatusDot state={styleStatus(row.installState)} size="sm" />
              <span className="truncate text-[13px] text-[var(--row-style)]">{row.label}</span>
              {row.weight ? (
                <span className="shrink-0 text-[12px] text-[var(--row-meta)]">
                  {row.weight}
                  {row.italic ? ' italic' : ''}
                </span>
              ) : null}
            </button>
            {row.retailSynced ? <RetailBadge className="shrink-0" /> : null}
            {row.retailSynced && row.retailTrial ? <TrialBadge /> : null}
            {row.hasSource ? <SourceBadge className="shrink-0" /> : null}
            <DestinationIcons
              macos={Boolean(row.macosCopy)}
              adobe={Boolean(row.adobeCopy)}
              className="shrink-0 text-[var(--row-meta)]"
            />
            {format ? (
              <span className="shrink-0 text-[12px] text-[var(--tile-format)]" title={formatLabel(format)}>
                {format.toUpperCase()}
              </span>
            ) : null}
            {row.installState ? (
              <span className="shrink-0 text-[12px] text-[var(--row-meta)]">{instanceInstallLabel(row.installState)}</span>
            ) : null}
            {entry && instanceActions ? (
              <button
                type="button"
                data-no-marquee=""
                aria-label={`Actions for ${row.label}`}
                className={cn(
                  'inline-flex size-7 shrink-0 items-center justify-center rounded-[7px] text-[var(--row-ink-muted)] hover:bg-[var(--row-action)]',
                  styleRowFocus,
                )}
                onClick={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const rect = event.currentTarget.getBoundingClientRect()
                  event.currentTarget.parentElement?.dispatchEvent(
                    new MouseEvent('contextmenu', {
                      bubbles: true,
                      cancelable: true,
                      clientX: rect.left,
                      clientY: rect.bottom,
                    }),
                  )
                }}
              >
                <Ellipsis className="size-3.5" />
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-[8px] px-2 py-1.5">
            <button
              type="button"
              data-instance-select=""
              disabled={!clickable}
              onClick={() => row.catalogEntryId && onSelectEntry?.(row.catalogEntryId)}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2.5 text-left',
                styleRowFocus,
                !clickable && 'cursor-default',
              )}
            >
              <AaPreview
                size="sm"
                family={family}
                weight={row.weight}
                italic={row.italic}
                variation={row.variation}
                sample={cardPreviewSample(entry ? entryHasPreviewFile(entry) : true, row.previewSample)}
                wait={entry ? entryHasPreviewFile(entry) : true}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-[var(--row-ink)]">{row.label}</div>
                {row.sublabel ? (
                  <div className="truncate text-[12px] text-[var(--row-meta)]">{row.sublabel}</div>
                ) : null}
              </div>
              {row.retailSynced ? <RetailBadge className="shrink-0" /> : null}
              {row.retailSynced && row.retailTrial ? <TrialBadge /> : null}
              {format ? (
                <span className="shrink-0 text-[12px] text-[var(--row-meta)]" title={formatLabel(format)}>
                  {format.toUpperCase()}
                </span>
              ) : null}
              {row.hasSource ? (
                <Link2 className="size-3.5 shrink-0 text-[var(--row-meta)]" aria-label="Source file on disk" />
              ) : null}
              <DestinationIcons
                macos={Boolean(row.macosCopy)}
                adobe={Boolean(row.adobeCopy)}
                className="shrink-0 text-[var(--row-meta)]"
              />
              {row.installState ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--row-meta)]">
                  <RowStatusDot state={styleStatus(row.installState)} size="sm" />
                  {instanceInstallLabel(row.installState)}
                </span>
              ) : null}
            </button>
            {entry && instanceActions ? (
              <div className="detail-instance-actions flex shrink-0 items-center gap-1 overflow-hidden">
                {(() => {
                  const primary = primaryInstanceAction(
                    instanceMenuPlan(entry, instanceActions.entries, instanceActions.adobeAvailable),
                    instanceActions,
                    entry.id,
                  )
                  if (!primary) return null
                  return (
                    <button
                      type="button"
                      disabled={instanceActions.busy}
                      className={cn(
                        'inline-flex h-6 items-center rounded-full bg-[var(--segment-pill)] px-2 text-[12px] font-medium whitespace-nowrap text-[var(--segment-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] disabled:cursor-default disabled:opacity-40',
                        styleRowFocus,
                      )}
                      onClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        if (instanceActions.busy) return
                        primary.run()
                      }}
                    >
                      {primary.label}
                    </button>
                  )
                })()}
                <button
                  type="button"
                  data-no-marquee=""
                  aria-label={`Actions for ${row.label}`}
                  className={cn(
                    'inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] text-[var(--row-ink-muted)] hover:bg-[var(--row-action)]',
                    styleRowFocus,
                  )}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    const rect = event.currentTarget.getBoundingClientRect()
                    event.currentTarget.parentElement?.dispatchEvent(
                      new MouseEvent('contextmenu', {
                        bubbles: true,
                        cancelable: true,
                        clientX: rect.left,
                        clientY: rect.bottom,
                      }),
                    )
                  }}
                >
                  <Ellipsis className="size-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        )
        return (
          <li
            key={row.key}
            className={cn('relative', !familyRow && 'detail-instance-row group')}
            data-selected={!familyRow && selected ? 'true' : undefined}
          >
            <PreviewRetryBoundary>
              {entry && instanceActions ? (
                <InstanceRowMenu
                  entry={entry}
                  family={instanceActions.entries}
                  busy={instanceActions.busy}
                  onInstall={instanceActions.onInstall}
                  onActivate={instanceActions.onActivate}
                  onActivateUntilQuit={instanceActions.onActivateUntilQuit}
                  onDeactivate={instanceActions.onDeactivate}
                  onUninstall={instanceActions.onUninstall}
                  onInstallToAdobe={instanceActions.onInstallToAdobe}
                  onUninstallFromAdobe={instanceActions.onUninstallFromAdobe}
                  adobeAvailable={instanceActions.adobeAvailable}
                  onFormatSwap={instanceActions.onFormatSwap}
                  onOpen={instanceActions.onOpen}
                  onTurnRetailSyncOff={instanceActions.onTurnRetailSyncOff}
                  onRevealInstalled={instanceActions.onRevealInstalled}
                  onRevealSource={instanceActions.onRevealSource}
                  retailSynced={row.retailSynced}
                  uninstallOnly={instanceActions.uninstallOnly}
                >
                  {button}
                </InstanceRowMenu>
              ) : (
                button
              )}
            </PreviewRetryBoundary>
          </li>
        )
      })}
    </ul>
  )
}
