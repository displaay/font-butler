import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Blend, ChevronDown, Loader2, RotateCcw } from 'lucide-react'
import { catalogFontFamily } from '@/components/FontFaceStyles'
import { Slider } from '@/components/ui/slider'
import { usePreviewFontStatus } from '@/hooks/usePreviewFontReady'
import { PreviewLoadError } from '@/components/AaPreview'
import { api } from '@/lib/api'
import { formatMissingCharacters, missingCodePoints } from '@/lib/coverage'
import { entryHasPreviewFile, hasManagedInstall } from '@/lib/group'
import { bakeableEnabledTags, groupOtFeatures, type OtFeatureGroup } from '@/lib/otFeatures'
import { DEFAULT_SPECIMEN, SPECIMEN_PRESETS } from '@/lib/specimen'
import type { CatalogEntry, FontAxisInfo, PreviewPreferences } from '@/lib/types'
import { cn } from '@/lib/utils'

type PreviewMeta = {
  axes?: FontAxisInfo[]
  namedInstances?: Array<{ name: string; coordinates: Record<string, number> }>
  features?: string[]
  characterSet?: number[]
  format?: string
}

const DEFAULT_ON_FEATURES = new Set(['calt', 'kern', 'liga'])
const POPOVER_MARGIN = 8
const POPOVER_GAP = 6

export function anchoredPopoverStyle(
  rect: { top: number; bottom: number; left: number; width: number },
  viewport: { width: number; height: number },
  natural: { width: number; height: number },
): { left: number; top: number; maxHeight: number } {
  const width = natural.width || 180
  const left = Math.min(
    Math.max(POPOVER_MARGIN, rect.left),
    Math.max(POPOVER_MARGIN, viewport.width - width - POPOVER_MARGIN),
  )
  const spaceBelow = Math.max(0, viewport.height - rect.bottom - POPOVER_GAP - POPOVER_MARGIN)
  const spaceAbove = Math.max(0, rect.top - POPOVER_GAP - POPOVER_MARGIN)
  const height = Math.max(0, natural.height)
  const fitsBelow = height > 0 && height <= spaceBelow
  const placeBelow = fitsBelow || spaceBelow >= spaceAbove
  const maxHeight = placeBelow ? spaceBelow : spaceAbove
  const used = height > 0 ? Math.min(height, maxHeight) : maxHeight
  const top = placeBelow
    ? rect.bottom + POPOVER_GAP
    : Math.max(POPOVER_MARGIN, rect.top - POPOVER_GAP - used)
  return { left, top, maxHeight }
}

function defaultFeatureMap(tags: string[]): Record<string, boolean> {
  return Object.fromEntries(tags.map((tag) => [tag, DEFAULT_ON_FEATURES.has(tag)]))
}

function featureTags(features: string[] | undefined): string[] {
  return groupOtFeatures(features ?? []).flatMap((group) => group.tags)
}

function defaultAxes(axes: FontAxisInfo[] | undefined): Record<string, number> {
  const next: Record<string, number> = {}
  for (const axis of axes ?? []) next[axis.tag] = axis.default
  return next
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]'

const pillClass = cn(
  'inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] bg-[var(--detail-control)] px-2.5 text-[13px] font-medium text-[var(--detail-control-ink)]',
  focusRing,
)

function formatLineHeight(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded)
}

function featureGroupTitle(group: OtFeatureGroup): string {
  if (group.id === 'stylistic') return 'Stylistic sets'
  if (group.id === 'figures') return 'Figures'
  return 'Other'
}

export function SpecimenWorkspace({
  entry,
  specimen,
  onSpecimenChange,
  compare,
  compareEntry,
  size = 'default',
  busy = false,
  onBake,
}: {
  entry: CatalogEntry
  specimen: PreviewPreferences
  onSpecimenChange: (next: PreviewPreferences) => void
  compare?: 'source' | 'families'
  compareEntry?: CatalogEntry | null
  size?: 'default' | 'large'
  busy?: boolean
  onBake?: (mode: 'reinstall' | 'new-copy', features: string[]) => void
}) {
  const [meta, setMeta] = useState<PreviewMeta | null>(null)
  const [axes, setAxes] = useState<Record<string, number>>({})
  const [features, setFeatures] = useState<Record<string, boolean>>({})
  const [instanceName, setInstanceName] = useState<string>('Default')
  const [liveSize, setLiveSize] = useState(specimen.size)
  const [liveLineHeight, setLiveLineHeight] = useState(specimen.lineHeight)
  const specimenRef = useRef(specimen)
  const liveSizeRef = useRef(specimen.size)
  const liveLineHeightRef = useRef(specimen.lineHeight)
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onSpecimenChangeRef = useRef(onSpecimenChange)

  specimenRef.current = specimen
  onSpecimenChangeRef.current = onSpecimenChange

  useEffect(() => {
    if (persistTimer.current) return
    liveSizeRef.current = specimen.size
    liveLineHeightRef.current = specimen.lineHeight
    setLiveSize(specimen.size)
    setLiveLineHeight(specimen.lineHeight)
  }, [specimen.size, specimen.lineHeight])

  useEffect(() => {
    return () => {
      if (!persistTimer.current) return
      clearTimeout(persistTimer.current)
      persistTimer.current = null
      onSpecimenChangeRef.current({
        ...specimenRef.current,
        size: liveSizeRef.current,
        lineHeight: liveLineHeightRef.current,
      })
    }
  }, [])

  function persistLiveSliders() {
    if (persistTimer.current) {
      clearTimeout(persistTimer.current)
      persistTimer.current = null
    }
    onSpecimenChangeRef.current({
      ...specimenRef.current,
      size: liveSizeRef.current,
      lineHeight: liveLineHeightRef.current,
    })
  }

  function scheduleSliderPersist() {
    if (persistTimer.current) clearTimeout(persistTimer.current)
    persistTimer.current = setTimeout(() => {
      persistTimer.current = null
      persistLiveSliders()
    }, 280)
  }

  function setLiveSlider(patch: { size?: number; lineHeight?: number }) {
    if (patch.size != null) {
      liveSizeRef.current = patch.size
      setLiveSize(patch.size)
    }
    if (patch.lineHeight != null) {
      liveLineHeightRef.current = patch.lineHeight
      setLiveLineHeight(patch.lineHeight)
    }
    scheduleSliderPersist()
  }

  const liveInstalledFamily = catalogFontFamily(entry.id, 'installed')
  const liveSourceFamily = catalogFontFamily(entry.id, 'source')
  const otherFamily = compareEntry ? catalogFontFamily(compareEntry.id, 'installed') : ''
  const compareFamilies = compare === 'families' && Boolean(compareEntry)
  const previewWhich = hasManagedInstall(entry) ? 'installed' : 'source'
  const hasPreviewFile = entryHasPreviewFile(entry)
  const compareHasPreviewFile = compareEntry ? entryHasPreviewFile(compareEntry) : false

  useLayoutEffect(() => {
    setMeta(null)
    setAxes({})
    setFeatures({})
    setInstanceName('Default')
    if (!hasPreviewFile) return
    let cancelled = false
    void api
      .previewMeta(entry.id, previewWhich)
      .then((result) => {
        if (cancelled) return
        setMeta(result)
        setAxes(defaultAxes(result.axes))
        setFeatures(defaultFeatureMap(featureTags(result.features)))
        setInstanceName('Default')
      })
      .catch(() => {
        if (cancelled) return
        setMeta(null)
        setAxes({})
        setFeatures({})
        setInstanceName('Default')
      })
    return () => {
      cancelled = true
    }
  }, [
    entry.id,
    entry.installedPath,
    entry.disabledPath,
    entry.installations,
    previewWhich,
    entry.sourceFingerprint,
    entry.sourceMtimeMs,
    entry.sourceSize,
    entry.installedFingerprint,
    hasPreviewFile,
  ])

  const missing = useMemo(
    () => missingCodePoints(specimen.text, meta?.characterSet),
    [specimen.text, meta?.characterSet],
  )
  const featureGroups = useMemo(() => groupOtFeatures(meta?.features ?? []), [meta?.features])

  const variation = Object.entries(axes)
    .map(([tag, value]) => `'${tag}' ${value}`)
    .join(', ')
  const featureSettings = Object.entries(features)
    .map(([tag, on]) => `'${tag}' ${on ? 1 : 0}`)
    .join(', ')
  const bakeTags = bakeableEnabledTags(features)
  const canBake = Boolean(onBake) && bakeTags.length > 0 && !entry.previewOnly

  function applyPreset(preset: PreviewPreferences['preset']) {
    if (preset === 'custom') {
      onSpecimenChange({ ...specimen, preset })
      return
    }
    onSpecimenChange({
      ...specimen,
      preset,
      text: SPECIMEN_PRESETS[preset].text,
    })
  }

  function setSpecimenText(text: string) {
    onSpecimenChange({ ...specimen, text, preset: 'custom' })
  }

  function setAxis(tag: string, value: number) {
    setAxes((current) => ({ ...current, [tag]: value }))
    setInstanceName('Custom')
  }

  function applyInstance(name: string, coordinates: Record<string, number>) {
    setAxes(coordinates)
    setInstanceName(name)
  }

  const axesAvailable = (meta?.axes?.length ?? 0) > 0
  const featureCount = Object.values(features).filter(Boolean).length
  const previewFamily = previewWhich === 'installed' ? liveInstalledFamily : liveSourceFamily
  const captionWhich = entry.previewOnly
    ? 'Preview only'
    : previewWhich === 'installed'
      ? 'Installed'
      : 'Source'

  return (
    <div className="flex h-full min-h-0 flex-col" data-compact-tester="">
      <div
        className="flex h-10 shrink-0 items-center gap-2 overflow-x-auto"
        data-tester-controls=""
      >
        <MenuPill label={SPECIMEN_PRESETS[specimen.preset].label} menuLabel="Preset">
          {(close) =>
            (Object.keys(SPECIMEN_PRESETS) as Array<PreviewPreferences['preset']>).map((preset) => (
              <MenuChoice
                key={preset}
                active={specimen.preset === preset}
                onSelect={() => {
                  applyPreset(preset)
                  close()
                }}
              >
                {SPECIMEN_PRESETS[preset].label}
              </MenuChoice>
            ))
          }
        </MenuPill>
        {axesAvailable ? (
          <MenuPill label={instanceName} menuLabel="Instance">
            {(close) => (
              <>
                <MenuChoice
                  active={instanceName === 'Default'}
                  onSelect={() => {
                    const next: Record<string, number> = {}
                    for (const axis of meta?.axes ?? []) next[axis.tag] = axis.default
                    applyInstance('Default', next)
                    close()
                  }}
                >
                  Default
                </MenuChoice>
                {(meta?.namedInstances ?? []).map((instance) => (
                  <MenuChoice
                    key={instance.name}
                    active={instanceName === instance.name}
                    onSelect={() => {
                      applyInstance(instance.name, instance.coordinates)
                      close()
                    }}
                  >
                    {instance.name}
                  </MenuChoice>
                ))}
              </>
            )}
          </MenuPill>
        ) : null}
        <label className="flex h-7 shrink-0 items-center gap-1.5">
          <span className="select-none text-[12px] leading-none text-[var(--row-ink)]" aria-hidden>
            A
          </span>
          <input
            type="range"
            min={8}
            max={160}
            step={1}
            value={liveSize}
            aria-label="Specimen size"
            className="preview-size-slider w-[88px]"
            onChange={(event) => setLiveSlider({ size: Number(event.target.value) })}
            onPointerUp={persistLiveSliders}
            onKeyUp={persistLiveSliders}
            onBlur={persistLiveSliders}
          />
          <span className="w-12 shrink-0 text-[12px] tabular-nums text-[var(--row-ink)]">
            {Math.round(liveSize)} px
          </span>
        </label>
        <label className="flex h-7 shrink-0 items-center gap-1.5">
          <input
            type="range"
            min={0.8}
            max={3}
            step={0.05}
            value={liveLineHeight}
            aria-label="Specimen line height"
            className="preview-size-slider w-[88px]"
            onChange={(event) => setLiveSlider({ lineHeight: Number(event.target.value) })}
            onPointerUp={persistLiveSliders}
            onKeyUp={persistLiveSliders}
            onBlur={persistLiveSliders}
          />
          <span className="w-8 shrink-0 text-[12px] tabular-nums text-[var(--row-ink)]">
            {formatLineHeight(liveLineHeight)}
          </span>
        </label>
        {axesAvailable ? (
          <PopoverPill label="Axes" menuLabel="Axes">
            <div className="w-[320px]">
              <div className="sticky top-0 z-10 bg-[var(--popover)] px-3 pt-3 pb-2">
                <div className="text-[13px] font-medium text-[var(--row-ink)]">Axes</div>
                <p className="mt-0.5 text-[12px] text-[var(--row-meta)]">
                  Moving an axis sets the instance to Custom.
                </p>
              </div>
              <div className="space-y-3 px-3 pb-3">
                {(meta?.axes ?? []).map((axis) => (
                  <div key={axis.tag} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.25rem] items-center gap-2">
                    <span className="truncate text-[13px] text-[var(--row-ink)]">{axis.name || axis.tag}</span>
                    <Slider
                      min={axis.min}
                      max={axis.max}
                      step={(axis.max - axis.min) / 100 || 1}
                      value={axes[axis.tag] ?? axis.default}
                      aria-label={`${axis.name || axis.tag} axis`}
                      onChange={(event) => setAxis(axis.tag, Number(event.target.value))}
                    />
                    <input
                      type="number"
                      className={cn(
                        'h-7 w-full rounded-[8px] border-0 bg-[var(--detail-control)] px-1 text-center text-[12px] text-[var(--detail-control-ink)] tabular-nums outline-none',
                        focusRing,
                      )}
                      value={axes[axis.tag] ?? axis.default}
                      aria-label={`${axis.name || axis.tag} value`}
                      onChange={(event) => setAxis(axis.tag, Number(event.target.value))}
                    />
                  </div>
                ))}
              </div>
            </div>
          </PopoverPill>
        ) : null}
        {featureGroups.length > 0 ? (
          <PopoverPill label={`Features · ${featureCount}`} menuLabel="Features">
            <div className="w-[340px]">
              <div className="sticky top-0 z-10 flex items-baseline justify-between gap-3 bg-[var(--popover)] px-3 pt-3 pb-2">
                <div className="text-[13px] font-medium text-[var(--row-ink)]">Features</div>
                <div className="text-[12px] text-[var(--row-meta)]">{featureCount} on</div>
              </div>
              <div className="space-y-3 px-3 pb-3">
                {featureGroups.map((group) => (
                  <div key={group.id}>
                    <div className="text-[10px] font-medium tracking-wide text-[var(--row-meta)] uppercase">
                      {featureGroupTitle(group)}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {group.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          aria-pressed={Boolean(features[tag])}
                          className={cn(
                            'h-6 rounded-full px-2 text-[12px] font-medium',
                            focusRing,
                            features[tag]
                              ? 'bg-[var(--detail-chip-on)] text-[var(--detail-chip-on-ink)]'
                              : 'bg-[var(--detail-chip)] text-[var(--detail-chip-ink)]',
                          )}
                          onClick={() => setFeatures((current) => ({ ...current, [tag]: !current[tag] }))}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {canBake ? (
                <div className="sticky bottom-0 z-10 border-t border-[var(--row-hairline)] bg-[var(--popover)] px-3 pt-3 pb-3">
                  <div className="text-[12px] text-[var(--row-meta)]">Bake into…</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className={pillClass}
                      disabled={busy}
                      onClick={() => onBake?.('reinstall', bakeTags)}
                    >
                      <Blend className="size-3.5" /> This font and reinstall
                    </button>
                    <button
                      type="button"
                      className={pillClass}
                      disabled={busy}
                      onClick={() => onBake?.('new-copy', bakeTags)}
                    >
                      New copy
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </PopoverPill>
        ) : null}
        <button
          type="button"
          aria-label="Reset"
          className={cn(pillClass, 'ml-auto w-7 justify-center px-0')}
          onClick={() => {
            if (persistTimer.current) {
              clearTimeout(persistTimer.current)
              persistTimer.current = null
            }
            liveSizeRef.current = DEFAULT_SPECIMEN.size
            liveLineHeightRef.current = DEFAULT_SPECIMEN.lineHeight
            setLiveSize(DEFAULT_SPECIMEN.size)
            setLiveLineHeight(DEFAULT_SPECIMEN.lineHeight)
            setAxes(defaultAxes(meta?.axes))
            setFeatures(defaultFeatureMap(featureTags(meta?.features)))
            setInstanceName('Default')
            onSpecimenChange({ ...DEFAULT_SPECIMEN })
          }}
        >
          <RotateCcw className="size-3.5" />
        </button>
      </div>
      <div className="h-px shrink-0 bg-[var(--row-hairline)]" />
      <div className={cn('flex min-h-0 flex-1 flex-col gap-6 overflow-auto pt-4', compareFamilies && 'md:flex-row')}>
        <SpecimenPane
          label={captionWhich}
          family={previewFamily}
          text={specimen.text}
          size={liveSize}
          lineHeight={liveLineHeight}
          variation={variation}
          features={featureSettings}
          format={entry.format}
          large={size === 'large'}
          wait={hasPreviewFile}
          onTextChange={setSpecimenText}
        />
        {compareFamilies && compareEntry ? (
          <SpecimenPane
            label={compareEntry.faces[0]?.familyName || 'B'}
            family={otherFamily}
            text={specimen.text}
            size={liveSize}
            lineHeight={liveLineHeight}
            variation={variation}
            features={featureSettings}
            format={compareEntry.format}
            large={size === 'large'}
            wait={compareHasPreviewFile}
            onTextChange={setSpecimenText}
          />
        ) : null}
      </div>
      {missing.length > 0 ? (
        <p className="shrink-0 pt-2 text-[12px] text-[var(--row-meta)]">
          {missing.length} missing {missing.length === 1 ? 'character' : 'characters'}:{' '}
          {formatMissingCharacters(missing)}
        </p>
      ) : null}
    </div>
  )
}

const MENU_ITEM_SELECTOR = '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'

function menuItems(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR))
}

function focusMenuItem(item: HTMLElement) {
  item.focus()
  item.scrollIntoView({ block: 'nearest' })
}

function useAnchoredPopover() {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const panel = panelRef.current
    function place() {
      if (!trigger || !panel) return
      const rect = trigger.getBoundingClientRect()
      const placed = anchoredPopoverStyle(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        { width: panel.offsetWidth, height: panel.scrollHeight },
      )
      panel.style.left = `${placed.left}px`
      panel.style.top = `${placed.top}px`
      panel.style.maxHeight = `${placed.maxHeight}px`
      panel.style.overflowY = 'auto'
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (panel) observer?.observe(panel)
    window.addEventListener('resize', place)
    if (panel?.getAttribute('role') === 'menu') {
      const items = menuItems(panel)
      const checked = items.find((item) => item.getAttribute('aria-checked') === 'true')
      const initial = checked ?? items[0]
      if (initial) focusMenuItem(initial)
      else panel.focus()
    } else {
      const focusable = panel?.querySelector<HTMLElement>('button, input, textarea, [href]')
      ;(focusable ?? panel)?.focus()
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
        trigger?.focus()
        return
      }
      if (
        panel?.getAttribute('role') === 'menu' &&
        (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End')
      ) {
        const items = menuItems(panel)
        if (items.length === 0) return
        event.preventDefault()
        event.stopPropagation()
        const index = items.indexOf(document.activeElement as HTMLElement)
        const last = items.length - 1
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : event.key === 'ArrowDown'
                ? index < 0
                  ? 0
                  : (index + 1) % items.length
                : index < 0
                  ? last
                  : (index - 1 + items.length) % items.length
        const item = items[next]
        if (item) focusMenuItem(item)
        return
      }
      if (event.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>('button, input, textarea, [href]'))
      if (items.length === 0) return
      const first = items[0]!
      const last = items[items.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node
      if (panel?.contains(target) || trigger?.contains(target)) return
      setOpen(false)
      trigger?.focus()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  return { open, setOpen, triggerRef, panelRef }
}

const popoverPanelClass =
  'fixed z-50 rounded-[10px] border border-[var(--row-hairline)] bg-[var(--popover)] text-[var(--popover-foreground)] shadow-[0_8px_24px_rgba(0,0,0,0.08)] outline-none'

function MenuPill({
  label,
  menuLabel,
  children,
}: {
  label: string
  menuLabel: string
  children: (close: () => void) => ReactNode
}) {
  const { open, setOpen, triggerRef, panelRef } = useAnchoredPopover()
  const panelId = useId()
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={pillClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open ? (
        <div ref={panelRef} id={panelId} role="menu" aria-label={menuLabel} tabIndex={-1} className={cn(popoverPanelClass, 'min-w-40 p-1')}>
          {children(() => {
            setOpen(false)
            triggerRef.current?.focus()
          })}
        </div>
      ) : null}
    </>
  )
}

function MenuChoice({
  active,
  onSelect,
  children,
}: {
  active?: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={Boolean(active)}
      className={cn(
        'flex w-full items-center rounded-md px-2 py-1.5 text-left text-[13px] text-[var(--row-ink)] hover:bg-[var(--row-hover)]',
        focusRing,
        active && 'bg-[var(--row-hover)] font-medium',
      )}
      onClick={onSelect}
    >
      {children}
    </button>
  )
}

function PopoverPill({
  label,
  menuLabel,
  children,
}: {
  label: string
  menuLabel: string
  children: ReactNode
}) {
  const { open, setOpen, triggerRef, panelRef } = useAnchoredPopover()
  const panelId = useId()
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={pillClass}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label={menuLabel}
          tabIndex={-1}
          className={popoverPanelClass}
        >
          {children}
        </div>
      ) : null}
    </>
  )
}

function SpecimenPane({
  label,
  family,
  text,
  size,
  lineHeight,
  variation,
  features,
  format,
  large,
  onTextChange,
  wait = true,
}: {
  label: string
  family: string
  text: string
  size: number
  lineHeight: number
  variation: string
  features: string
  format?: string
  large?: boolean
  wait?: boolean
  onTextChange: (text: string) => void
}) {
  const { ready, failed, retry } = usePreviewFontStatus(family, 400, false, wait)
  const textRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const node = textRef.current
    if (!node || !ready) return
    const frame = requestAnimationFrame(() => {
      node.style.height = 'auto'
      node.style.height = `${Math.max(node.scrollHeight, large ? 256 : 72)}px`
    })
    return () => cancelAnimationFrame(frame)
  }, [text, size, lineHeight, variation, features, large, ready])

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="mb-3 text-[11px] font-medium tracking-[0.04em] text-[var(--row-meta)] uppercase">
        {label}
        {format ? ` · ${format}` : ''}
      </div>
      <div className={cn('relative min-h-0 flex-1', large && 'min-h-[16rem]')}>
        {failed ? (
          <div className={cn('flex items-center justify-center', large ? 'min-h-[16rem]' : 'min-h-[4.5rem]')}>
            <PreviewLoadError onRetry={retry} />
          </div>
        ) : !ready ? (
          <div
            className={cn('flex items-center justify-center', large ? 'min-h-[16rem]' : 'min-h-[4.5rem]')}
            role="status"
            aria-label="Loading preview"
          >
            <Loader2 className="size-5 animate-spin text-[var(--row-meta)] motion-reduce:animate-none" />
          </div>
        ) : (
          <textarea
            ref={textRef}
            value={text}
            aria-label="Specimen text"
            spellCheck={false}
            className={cn(
              'font-preview w-full resize-none overflow-hidden bg-transparent p-0 break-words whitespace-pre-wrap text-[var(--row-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-inset',
              large ? 'min-h-[16rem]' : 'min-h-[4.5rem]',
            )}
            style={{
              fontFamily: `"${family}"`,
              fontSize: size,
              lineHeight,
              fontVariationSettings: variation || undefined,
              fontFeatureSettings: features || undefined,
            }}
            onChange={(event) => onTextChange(event.target.value)}
          />
        )}
      </div>
    </div>
  )
}

export { specimenFromSettings } from '@/lib/specimen'
