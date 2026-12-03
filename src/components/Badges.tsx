import type { SVGProps } from 'react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link2, Monitor } from 'lucide-react'
import { DisplaayMark } from '@/components/DisplaayMark'
import { Badge } from '@/components/ui/badge'
import { formatLabel, normalizeFormat } from '@/lib/formats'
import {
  displayStateParts,
  instanceInstallLabel,
  type CopyDestinations,
  type InstanceInstallState,
} from '@/lib/state'
import type { CatalogEntry } from '@/lib/types'
import { cn } from '@/lib/utils'

const overlayChipClassName =
  'inline-flex size-5 items-center justify-center rounded-md bg-background text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]'

export function AdobeLogo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} {...props}>
      <path
        fill="currentColor"
        d="M13.966 22.624 12.276 18.343H8.122l3.892-9.144 5.662 13.425zM8.884 1.376H0v21.248zm15.116 0h-8.884L24 22.624z"
      />
    </svg>
  )
}

export function DestinationIcons({
  macos = false,
  adobe = false,
  overlay = false,
  className,
}: CopyDestinations & { overlay?: boolean; className?: string }) {
  if (!macos && !adobe) return null
  const chip = overlay ? overlayChipClassName : 'inline-flex text-current'
  return (
    <span className={cn('inline-flex items-center', overlay ? 'gap-1' : 'gap-0.5', className)}>
      {macos ? (
        <span title="This computer" className={chip}>
          <Monitor className="size-3" />
        </span>
      ) : null}
      {adobe ? (
        <span title="Adobe folder" className={chip}>
          <AdobeLogo className="size-3" />
        </span>
      ) : null}
    </span>
  )
}

export function FormatBadge({ format, inactive = false }: { format: string; inactive?: boolean }) {
  const value = normalizeFormat(format)
  if (!value) return null
  return (
    <Badge
      tone="muted"
      title={inactive ? `${formatLabel(value)} · not installed` : formatLabel(value)}
      className={inactive ? 'bg-muted/35 font-normal text-muted-foreground/40' : undefined}
    >
      {value.toUpperCase()}
    </Badge>
  )
}

export function FormatBadges({
  formats,
  occupying,
}: {
  formats: string[]
  occupying?: string[]
}) {
  const live = occupying && occupying.length > 0 ? new Set(occupying) : null
  return (
    <>
      {formats.map((format) => (
        <FormatBadge
          key={format}
          format={format}
          inactive={Boolean(live && !live.has(format))}
        />
      ))}
    </>
  )
}

/** Quiet top-left marks on a soft grid tile: computer, Adobe, Displaay, source. */
export function GridLocationIcons({
  macos = false,
  adobe = false,
  retail = false,
  source = false,
}: {
  macos?: boolean
  adobe?: boolean
  retail?: boolean
  source?: boolean
}) {
  if (!macos && !adobe && !retail && !source) return null
  const icon = 'size-3 shrink-0'
  return (
    <span className="pointer-events-none absolute top-3 left-3 z-10 flex h-3.5 items-center gap-1.5 text-[var(--tile-icon)]">
      {macos ? (
        <span title="This computer">
          <Monitor className={icon} aria-hidden />
        </span>
      ) : null}
      {adobe ? (
        <span title="Adobe folder">
          <AdobeLogo className={icon} />
        </span>
      ) : null}
      {retail ? (
        <span
          title="Displaay retail"
          aria-label="Displaay retail"
          className="inline-flex size-[13px] items-center justify-center rounded-full text-[8px] font-bold leading-none ring-1 ring-inset ring-current"
        >
          D
        </span>
      ) : null}
      {source ? (
        <span title="Source file on disk" aria-label="Source file on disk">
          <Link2 className={icon} aria-hidden />
        </span>
      ) : null}
    </span>
  )
}

export type RowStatus = 'installed' | 'deactivated' | 'idle' | 'none'

/** List, text, and expanded-style status mark. Installed is a 6px dot; the deactivated ring is 7px (5px in style rows). */
export function RowStatusDot({ state, size = 'md' }: { state: RowStatus; size?: 'sm' | 'md' }) {
  if (state === 'none') return null
  const box = size === 'sm' ? 'size-[5px]' : state === 'deactivated' ? 'size-[7px]' : 'size-[6px]'
  if (state === 'deactivated') {
    return (
      <span
        role="img"
        aria-label="Deactivated"
        title="Deactivated"
        className={cn(box, 'inline-block shrink-0 rounded-full shadow-[inset_0_0_0_1.5px_var(--tile-status-ring)]')}
      />
    )
  }
  if (state === 'installed') {
    return (
      <span
        role="img"
        aria-label="Installed"
        title="Installed"
        className={cn(box, 'inline-block shrink-0 rounded-full bg-[var(--row-dot-installed)]')}
      />
    )
  }
  return (
    <span
      role="img"
      aria-label="Not installed"
      title="Not installed"
      className={cn(box, 'inline-block shrink-0 rounded-full bg-[var(--row-dot-idle)]')}
    />
  )
}

/** Installed dot or deactivated ring. Hidden while the action dock is open. */
export function GridStatusMark({ state }: { state: 'installed' | 'deactivated' | 'none' }) {
  if (state === 'none') return null
  if (state === 'deactivated') {
    return (
      <span
        role="img"
        aria-label="Deactivated"
        title="Deactivated"
        className="pointer-events-none absolute top-[11.5px] right-3 z-10 size-[7px] rounded-full shadow-[inset_0_0_0_1.5px_var(--tile-status-ring)]"
      />
    )
  }
  return (
    <span
      role="img"
      aria-label="Installed"
      title="Installed"
      className="pointer-events-none absolute top-3 right-3 z-10 size-1.5 rounded-full bg-[#22C55E]"
    />
  )
}

const gridAlertToneClass = {
  warn: { dot: 'bg-[#F59E0B]', text: 'text-[#B45309] dark:text-[#FBBF24]' },
  danger: { dot: 'bg-[#EF4444]', text: 'text-[#B91C1C] dark:text-[#FCA5A5]' },
  muted: { dot: 'bg-[#A1A1AA]', text: 'text-[var(--tile-name-muted)]' },
} as const

/** Tone-colored 5px dot plus alert text under a soft tile. */
export function GridDetailAlert({
  tone,
  title,
  children,
}: {
  tone: 'warn' | 'danger' | 'muted'
  title?: string
  children: string
}) {
  const colors = gridAlertToneClass[tone]
  return (
    <span
      className={cn('flex min-w-0 items-center gap-[5px] text-[11px] font-medium leading-[1.3]', colors.text)}
      title={title ?? children}
    >
      <span aria-hidden className={cn('size-[5px] shrink-0 rounded-full', colors.dot)} />{children}
    </span>
  )
}

/** Right-aligned `VF · OTF · TTF`. Formats that are not installed are dimmed. */
export function GridFormatText({
  isVariable,
  formats,
  occupying,
  hideFormats = false,
}: {
  isVariable: boolean
  formats: string[]
  occupying?: string[]
  hideFormats?: boolean
}) {
  const live = occupying && occupying.length > 0 ? new Set(occupying.map((format) => normalizeFormat(format))) : null
  const items: Array<{ key: string; text: string; dim: boolean; title: string }> = []
  if (isVariable) items.push({ key: 'vf', text: 'VF', dim: false, title: 'Variable font' })
  if (!hideFormats) {
    for (const format of formats) {
      const value = normalizeFormat(format)
      if (!value || items.some((item) => item.key === value)) continue
      const inactive = Boolean(live && !live.has(value))
      items.push({
        key: value,
        text: value.toUpperCase(),
        dim: inactive,
        title: inactive ? `${formatLabel(value)} · not installed` : formatLabel(value),
      })
    }
  }
  if (items.length === 0) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] leading-[1.3]">
      {items.map((item, index) => (
        <span key={item.key} className="inline-flex items-center gap-1">
          {index > 0 ? (
            <span aria-hidden className="text-[var(--tile-format-sep)]">
              ·
            </span>
          ) : null}
          <span title={item.title} className={item.dim ? 'text-[var(--tile-format-dim)]' : 'text-[var(--tile-format)]'}>
            {item.text}
          </span>
        </span>
      ))}
    </span>
  )
}

export function VfBadge({ show }: { show: boolean }) {
  if (!show) return null
  return <Badge>VF</Badge>
}

/** Name + VF/TTF/OTF on one row. Long names run under the tags instead of wrapping them. */
export function NameWithFormatTags({
  name,
  isVariable,
  formats,
  occupying,
  selected = false,
  hideFormats = false,
}: {
  name: string
  isVariable: boolean
  formats: string[]
  occupying?: string[]
  selected?: boolean
  hideFormats?: boolean
}) {
  const tags = (
    <>
      <VfBadge show={isVariable} />
      {hideFormats ? null : <FormatBadges formats={formats} occupying={occupying} />}
    </>
  )
  const boxRef = useRef<HTMLDivElement>(null)
  const [covering, setCovering] = useState(false)
  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box) return
    let cancelled = false
    const check = () => {
      if (!cancelled) setCovering(box.scrollWidth > box.clientWidth + 1)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(box)
    // UI font loads after first paint can widen the name; re-check once it settles.
    document.fonts?.ready.then(check).catch(() => {})
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [name, isVariable, hideFormats, formats.join(','), occupying?.join(',')])
  if (!isVariable && (hideFormats || formats.length === 0)) {
    return (
      <span className="truncate font-medium" title={name}>
        {name}
      </span>
    )
  }
  const wash = selected ? 'bg-muted/60' : 'group-hover:bg-muted/40'
  const fadeWash = selected
    ? 'bg-gradient-to-r from-muted/0 to-muted/60'
    : 'bg-gradient-to-r from-muted/0 to-muted/40 opacity-0 group-hover:opacity-100'
  const fadeClass = covering ? 'w-12' : 'w-1.5'
  return (
    <div ref={boxRef} className="relative inline-flex min-w-0 max-w-full overflow-hidden" title={name}>
      <span className="whitespace-nowrap font-medium">{name}</span>
      <span className="invisible flex shrink-0 items-center gap-1 pl-1.5" aria-hidden>
        {tags}
      </span>
      <span className="absolute inset-y-0 right-0 z-10 flex items-center">
        <span className={cn('relative h-full shrink-0', fadeClass)} aria-hidden>
          <span className="absolute inset-0 bg-gradient-to-r from-background/0 to-background" />
          <span className={cn('absolute inset-0', fadeWash)} />
        </span>
        <span className="relative flex items-center gap-1">
          <span className="pointer-events-none absolute inset-0 bg-background" aria-hidden />
          <span className={cn('pointer-events-none absolute inset-0', wash)} aria-hidden />
          <span className="relative flex items-center gap-1">{tags}</span>
        </span>
      </span>
    </div>
  )
}

export function InstanceInstallBadge({ state }: { state: InstanceInstallState }) {
  const tone = state === 'uninstalled' ? 'accent' : 'muted'
  const label = instanceInstallLabel(state)
  return (
    <Badge tone={tone} title={label} className="shrink-0">
      {label}
    </Badge>
  )
}

export function DuplicateCopyBadges({
  entries,
  appearance = 'badge',
}: {
  entries: Array<{ activationWarning?: string; status?: string }>
  appearance?: 'badge' | 'alert'
}) {
  const messages = [
    ...new Set(
      entries
        .filter((entry) => entry.status === 'installed' || entry.status === 'outdated')
        .map((entry) => entry.activationWarning)
        .filter((message): message is string => Boolean(message)),
    ),
  ]
  if (messages.length === 0) return null
  if (appearance === 'alert') {
    return (
      <>
        {messages.map((message) => (
          <GridDetailAlert key={message} tone="warn" title={message}>
            Two copies
          </GridDetailAlert>
        ))}
      </>
    )
  }
  return (
    <>
      {messages.map((message) => (
        <Badge key={message} tone="warn" title={message}>
          Two copies
        </Badge>
      ))}
    </>
  )
}

export function StateBadges({
  entry,
  destinations,
  hideInstalled = false,
  hideNotInstalled = false,
  hideDeactivated = false,
}: {
  entry: CatalogEntry
  destinations?: CopyDestinations
  hideInstalled?: boolean
  hideNotInstalled?: boolean
  hideDeactivated?: boolean
}) {
  const parts = displayStateParts(entry).filter((part) => {
    if (hideInstalled && part === 'Installed') return false
    if (hideNotInstalled && part === 'Not installed') return false
    if (hideDeactivated && part === 'Deactivated') return false
    return true
  })
  if (parts.length === 0) return null
  return (
    <>
      {parts.map((part) => {
        const warn = part.includes('Update') || part.includes('Review') || part.includes('paused')
        const accent =
          part.includes('missing') ||
          part.includes('offline') ||
          part.includes('unreadable') ||
          part.includes('Preview')
        const showDest = Boolean(destinations) && part === 'Installed'
        return (
          <Badge
            key={part}
            tone={warn ? 'warn' : accent ? 'accent' : 'muted'}
            title={part}
            className={showDest ? 'gap-1' : undefined}
          >
            {part}
            {showDest && destinations ? <DestinationIcons {...destinations} /> : null}
          </Badge>
        )
      })}
    </>
  )
}

export function SourceBadge({ className }: { className?: string }) {
  return (
    <span
      title="Source file on disk"
      aria-label="Source file on disk"
      className={cn(overlayChipClassName, className)}
    >
      <Link2 className="size-3" />
    </span>
  )
}

export function RetailBadge({ className }: { className?: string }) {
  return (
    <span
      title="Displaay retail"
      aria-label="Displaay retail"
      className={cn(overlayChipClassName, className)}
    >
      <DisplaayMark className="size-3" />
    </span>
  )
}

/** Heading chip for the Displaay retail section while the collection is still the trial set. */
export function TrialsBadge({ className }: { className?: string }) {
  return (
    <Badge
      tone="warn"
      title="Displaay trial fonts. Save a token with retail access in Settings to sync the full files."
      className={cn('shrink-0', className)}
    >
      Trials
    </Badge>
  )
}

/** Shown next to Advanced once a saved token has been checked as the retail collection. */
export function ValidTokenBadge({ className }: { className?: string }) {
  return (
    <Badge
      tone="info"
      title="This saved token serves the Displaay retail collection."
      className={cn('shrink-0', className)}
    >
      Valid token
    </Badge>
  )
}

/** Shown next to `RetailBadge` when the collection came from the built-in trial token. */
export function TrialBadge({ className }: { className?: string }) {
  return (
    <Badge
      tone="warn"
      title="Displaay trial font. Save a token with retail access in Settings to sync the full files."
      className={cn('shrink-0', className)}
    >
      Trial
    </Badge>
  )
}
