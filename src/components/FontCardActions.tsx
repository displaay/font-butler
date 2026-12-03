import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftRight, ChevronDown, CircleMinus, CirclePlus, Clock, Power, PowerOff, RefreshCw, Trash2 } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { CatalogBatchPlan } from '@/lib/batch'
import { ACTIVATE_UNTIL_QUIT_LABEL, actionLabel, activateActionLabel, deactivateActionLabel, forgetSourcesLabel, installActionLabel } from '@/lib/batch'
import { formatSwapLabel } from '@/lib/formats'
import { cn } from '@/lib/utils'

type CatalogCardActionHandlers = {
  busy: boolean
  onInstall: () => void
  onReinstall: () => void
  onDeactivate: () => void
  onUninstall: () => void
  onActivate: () => void
  onActivateUntilQuit?: () => void
  /** Passed only when a same-format occupying sibling exists (`canSwitchTo`). */
  onSwitch?: () => void
  formatSwap?: { from: string; to: string; occupying?: boolean } | null
  onFormatSwap?: () => void
  onForget: () => void
  formatUninstalls?: string[]
  onUninstallFormat?: (format: string) => void
}

export function CatalogCardActions({
  plan,
  previewOnly,
  missingSource,
  busy,
  offset,
  visible,
  appearance = 'chrome',
  onInstall,
  onReinstall,
  onDeactivate,
  onUninstall,
  onActivate,
  onActivateUntilQuit,
  onSwitch,
  formatSwap,
  onFormatSwap,
  onForget,
  formatUninstalls = [],
  onUninstallFormat,
}: CatalogCardActionHandlers & {
  plan: CatalogBatchPlan
  previewOnly?: boolean
  missingSource: boolean
  offset?: boolean
  visible?: boolean
  appearance?: CardActionAppearance
}) {
  const [formatMenuOpen, setFormatMenuOpen] = useState(false)
  if (previewOnly) {
    return (
      <ActionDock offset={offset} visible={visible} appearance={appearance}>
        {missingSource && (
          <IconAction label={forgetSourcesLabel(1, false)} disabled={busy} destructive appearance={appearance} onClick={onForget}>
            <Trash2 />
          </IconAction>
        )}
      </ActionDock>
    )
  }
  const installLabel = installActionLabel(plan)
  const rowPrimary: RowPrimary | null =
    appearance === 'row'
      ? plan.deactivate > 0
        ? 'deactivate'
        : plan.activate > 0
          ? 'activate'
          : plan.install > 0
            ? 'install'
            : plan.reinstall > 0
              ? 'reinstall'
              : null
      : null
  return (
    <ActionDock offset={offset} visible={visible || formatMenuOpen} appearance={appearance}>
      {plan.reinstall > 0 &&
        (rowPrimary === 'reinstall' ? (
          <TextAction
            label={actionLabel('Install update', plan.reinstall, plan.reinstall > 1)}
            disabled={busy}
            onClick={onReinstall}
          />
        ) : (
          <IconAction
            label={actionLabel('Install update', plan.reinstall, plan.reinstall > 1)}
            disabled={busy}
            warn
            appearance={appearance}
            onClick={onReinstall}
          >
            <RefreshCw />
          </IconAction>
        ))}
      {plan.install > 0 &&
        (rowPrimary === 'install' ? (
          <TextAction label={installLabel} disabled={busy} onClick={onInstall} />
        ) : (
          <IconAction label={installLabel} disabled={busy} success appearance={appearance} onClick={onInstall}>
            <CirclePlus />
          </IconAction>
        ))}
      {plan.activate > 0 &&
        (rowPrimary === 'activate' ? (
          <TextAction label={activateActionLabel(plan)} disabled={busy} onClick={onActivate} />
        ) : (
          <IconAction label={activateActionLabel(plan)} disabled={busy} appearance={appearance} onClick={onActivate}>
            <Power />
          </IconAction>
        ))}
      {(plan.activate > 0 || plan.install > 0) && onActivateUntilQuit ? (
        <IconAction label={ACTIVATE_UNTIL_QUIT_LABEL} disabled={busy} appearance={appearance} onClick={onActivateUntilQuit}>
          <Clock />
        </IconAction>
      ) : null}
      {formatSwap && onFormatSwap && (
        <IconAction label={formatSwapLabel(formatSwap)} disabled={busy} appearance={appearance} onClick={onFormatSwap}>
          <ArrowLeftRight />
        </IconAction>
      )}
      {onSwitch && (
        <IconAction label="Switch" disabled={busy} appearance={appearance} onClick={onSwitch}>
          <ArrowLeftRight />
        </IconAction>
      )}
      {plan.deactivate > 0 &&
        (rowPrimary === 'deactivate' ? (
          <TextAction label={deactivateActionLabel(plan)} disabled={busy} onClick={onDeactivate} />
        ) : (
          <IconAction label={deactivateActionLabel(plan)} disabled={busy} appearance={appearance} onClick={onDeactivate}>
            <PowerOff />
          </IconAction>
        ))}
      {plan.uninstall > 0 &&
        (formatUninstalls.length >= 2 && onUninstallFormat ? (
          <SplitUninstallIcon
            busy={busy}
            formats={formatUninstalls}
            appearance={appearance}
            onUninstall={onUninstall}
            onUninstallFormat={onUninstallFormat}
            onOpenChange={setFormatMenuOpen}
          />
        ) : (
          <IconAction label="Uninstall" disabled={busy} destructive appearance={appearance} onClick={onUninstall}>
            <CircleMinus />
          </IconAction>
        ))}
      {plan.forget > 0 && (
        <IconAction label={forgetSourcesLabel(1, false)} disabled={busy} destructive appearance={appearance} onClick={onForget}>
          <Trash2 />
        </IconAction>
      )}
    </ActionDock>
  )
}

export function SystemCardActions({
  writable,
  busy,
  offset,
  visible,
  appearance = 'chrome',
  onDeactivate,
  onUninstall,
}: {
  writable: boolean
  busy: boolean
  offset?: boolean
  visible?: boolean
  appearance?: CardActionAppearance
  onDeactivate: () => void
  onUninstall: () => void
}) {
  if (!writable) return null
  return (
    <ActionDock offset={offset} visible={visible} appearance={appearance}>
      {appearance === 'row' ? (
        <TextAction label="Deactivate" disabled={busy} onClick={onDeactivate} />
      ) : (
        <IconAction label="Deactivate" disabled={busy} appearance={appearance} onClick={onDeactivate}>
          <PowerOff />
        </IconAction>
      )}
      <IconAction label="Uninstall" disabled={busy} destructive appearance={appearance} onClick={onUninstall}>
        <CircleMinus />
      </IconAction>
    </ActionDock>
  )
}

type CardActionAppearance = 'chrome' | 'soft' | 'row'

type RowPrimary = 'reinstall' | 'install' | 'activate' | 'deactivate'

const destructiveIconClass =
  'bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-500/20 dark:text-red-400 dark:hover:bg-red-500/30'

const softIconClass = {
  neutral:
    'rounded-[7px] bg-white text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-[#F4F4F5] dark:bg-[#2A2A2E] dark:text-[#E4E4E7] dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)] dark:hover:bg-[#3F3F46]',
  success:
    'rounded-[7px] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5] dark:bg-[#052E24] dark:text-[#6EE7B7] dark:hover:bg-[#064E3B]',
  warn:
    'rounded-[7px] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7] dark:bg-[#451A03] dark:text-[#FCD34D] dark:hover:bg-[#78350F]',
  danger:
    'rounded-[7px] bg-[#FEF2F2] text-[#B91C1C] hover:bg-[#FEE2E2] dark:bg-[#450A0A] dark:text-[#FCA5A5] dark:hover:bg-[#7F1D1D]',
} as const

const softFocusClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--tile)]'

const softFocusInsetClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tile-ring)]'

const rowFocusClass =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]'

const rowNeutralClass =
  'bg-[var(--row-action)] text-[var(--row-ink)] hover:bg-[var(--row-selected)]'

function SplitUninstallIcon({
  busy,
  formats,
  appearance = 'chrome',
  onUninstall,
  onUninstallFormat,
  onOpenChange,
}: {
  busy: boolean
  formats: string[]
  appearance?: CardActionAppearance
  onUninstall: () => void
  onUninstallFormat: (format: string) => void
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const chevronRef = useRef<HTMLButtonElement>(null)
  const [coords, setCoords] = useState({ top: 0, right: 0 })

  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])

  useEffect(() => {
    return () => onOpenChange?.(false)
  }, [onOpenChange])

  useEffect(() => {
    if (!open) return
    function place() {
      const rect = chevronRef.current?.getBoundingClientRect()
      if (!rect) return
      setCoords({ top: rect.bottom + 4, right: window.innerWidth - rect.right })
    }
    place()
    function onDoc(event: MouseEvent) {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  const soft = appearance === 'soft'
  const iconButton = cn(
    'inline-flex items-center justify-center outline-none disabled:pointer-events-none [&_svg]:size-3.5',
    soft ? '' : 'disabled:opacity-50',
  )

  return (
    <div
      ref={rootRef}
      data-keep-selection=""
      className={cn(
        'inline-flex',
        soft &&
          'overflow-hidden rounded-[7px] shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.45)]',
        soft && busy && 'opacity-50',
      )}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            disabled={busy}
            aria-label="Uninstall"
            className={cn(
              iconButton,
              'size-7',
              soft
                ? cn('rounded-none bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#450A0A] dark:text-[#FCA5A5]', softFocusInsetClass)
                : cn(
                    'rounded-l-md rounded-r-none',
                    destructiveIconClass,
                    appearance === 'row' && rowFocusClass,
                  ),
            )}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
              onUninstall()
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <CircleMinus />
          </button>
        </TooltipTrigger>
        <TooltipContent>Uninstall</TooltipContent>
      </Tooltip>
      <Tooltip open={open ? false : undefined}>
        <TooltipTrigger asChild>
          <button
            ref={chevronRef}
            type="button"
            disabled={busy}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Uninstall format"
            className={cn(
              iconButton,
              'h-7 w-4 [&_svg]:size-3',
              soft
                ? cn(
                    'rounded-none bg-[#FEE2E2] text-[#B91C1C] dark:bg-[#7F1D1D] dark:text-[#FCA5A5]',
                    softFocusInsetClass,
                  )
                : cn(
                    destructiveIconClass,
                    'rounded-l-none rounded-r-md border-l !border-red-200/70 dark:!border-red-500/20',
                    appearance === 'row' && rowFocusClass,
                  ),
            )}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setOpen((value) => !value)
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ChevronDown />
          </button>
        </TooltipTrigger>
        <TooltipContent>Uninstall format</TooltipContent>
      </Tooltip>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              data-keep-selection=""
              style={{ top: coords.top, right: coords.right }}
              className="fixed z-50 min-w-40 rounded-md border bg-popover p-1 shadow-sm"
              onPointerDown={(event) => event.stopPropagation()}
            >
              {formats.map((format) => (
                <button
                  key={format}
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm text-destructive outline-none hover:bg-red-100 dark:hover:bg-red-500/20"
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setOpen(false)
                    onUninstallFormat(format)
                  }}
                >
                  Uninstall {format.toUpperCase()}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function ActionDock({
  children,
  offset,
  visible,
  appearance = 'chrome',
}: {
  children: ReactNode
  offset?: boolean
  visible?: boolean
  appearance?: CardActionAppearance
}) {
  return (
    <div
      data-no-marquee=""
      data-action-dock={appearance}
      className={cn(
        appearance === 'row'
          ? 'relative flex items-center gap-1'
          : cn(
              'absolute z-10 flex gap-0.5 transition-opacity [transform:translateZ(0)]',
              appearance === 'soft' ? 'top-2 right-2' : cn('top-1.5', offset ? 'right-11' : 'right-1.5'),
              visible ? 'opacity-100' : 'pointer-events-none opacity-0',
            ),
      )}
    >
      {children}
    </div>
  )
}

function TextAction({
  label,
  disabled,
  onClick,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          className={cn(
            'inline-flex h-7 items-center rounded-[7px] px-3 text-[12.5px] font-medium disabled:pointer-events-none disabled:opacity-50',
            rowNeutralClass,
            rowFocusClass,
          )}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onClick()
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {label}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

function IconAction({
  label,
  disabled,
  destructive,
  success,
  warn,
  appearance = 'chrome',
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  destructive?: boolean
  success?: boolean
  warn?: boolean
  appearance?: CardActionAppearance
  onClick: () => void
  children: ReactNode
}) {
  const tone = destructive ? 'danger' : warn ? 'warn' : success ? 'success' : 'neutral'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          className={cn(
            'inline-flex size-7 items-center justify-center outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5',
            appearance === 'row'
              ? cn('rounded-[7px]', tone === 'neutral' ? rowNeutralClass : softIconClass[tone], rowFocusClass)
              : appearance === 'soft'
              ? cn(softIconClass[tone], softFocusClass)
              : cn(
                  'rounded-md',
                  tone === 'danger'
                    ? destructiveIconClass
                    : tone === 'warn'
                      ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-400 dark:hover:bg-amber-900'
                      : tone === 'success'
                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-400 dark:hover:bg-emerald-500/30'
                        : 'border bg-card hover:bg-muted',
                ),
          )}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onClick()
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
