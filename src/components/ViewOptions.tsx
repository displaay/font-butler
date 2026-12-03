import { useEffect, useRef, useState } from 'react'
import { ArrowDownAZ, CalendarPlus, Ellipsis, LayoutGrid, List, Type } from 'lucide-react'
import { SampleLanguageMenu } from '@/components/SampleLanguageMenu'
import { Label } from '@/components/ui/label'
import type { SortMode, ViewLayout } from '@/lib/types'
import { gridCardMinWidthRem } from '@/lib/libraryWindow'
import { cn, CONTROL_H } from '@/lib/utils'

const segmentFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]'

export const GRID_PREVIEW_SIZE_KEY = 'font-butler-grid-preview-size'
export const GRID_PREVIEW_SIZE_MIN = 2
export const GRID_PREVIEW_SIZE_MAX = 6.5
export const GRID_PREVIEW_SIZE_DEFAULT = 4.25
export const GRID_PREVIEW_SIZE_STEP = 0.25

export { gridCardMinWidthRem }

export function readStoredViewLayout(): ViewLayout {
  const stored = localStorage.getItem('font-butler-view-layout')
  if (stored === 'grid' || stored === 'list' || stored === 'text') return stored
  return 'list'
}

function segmentClass(active: boolean, iconOnly = false) {
  return cn(
    'inline-flex h-7 items-center justify-center gap-1.5 rounded-[6px] text-[13px]',
    iconOnly ? 'w-7' : 'px-2',
    segmentFocus,
    active
      ? 'bg-[var(--segment-pill)] font-medium text-[var(--segment-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
      : 'text-[var(--segment-muted)]',
  )
}

export function readGridPreviewSize(): number {
  const raw = localStorage.getItem(GRID_PREVIEW_SIZE_KEY)
  if (raw == null || raw === '') return GRID_PREVIEW_SIZE_DEFAULT
  const stored = Number(raw)
  if (!Number.isFinite(stored)) return GRID_PREVIEW_SIZE_DEFAULT
  const clamped = Math.min(GRID_PREVIEW_SIZE_MAX, Math.max(GRID_PREVIEW_SIZE_MIN, stored))
  return Math.round(clamped / GRID_PREVIEW_SIZE_STEP) * GRID_PREVIEW_SIZE_STEP
}

export function ViewOptions({
  layout,
  onLayoutChange,
  sortMode,
  onSortModeChange,
  showSources,
  onShowSourcesChange,
  showSourcesToggle = true,
  showAdded,
  onShowAddedChange,
  showInstanceCounts,
  onShowInstanceCountsChange,
  hideDestinations,
  onHideDestinationsChange,
  hideFormats,
  onHideFormatsChange,
  previewSize,
  onPreviewSizeChange,
  sampleLanguage,
  onSampleLanguageChange,
  className,
}: {
  layout: ViewLayout
  onLayoutChange: (layout: ViewLayout) => void
  sortMode: SortMode
  onSortModeChange: (mode: SortMode) => void
  showSources: boolean
  onShowSourcesChange: (value: boolean) => void
  showSourcesToggle?: boolean
  showAdded: boolean
  onShowAddedChange: (value: boolean) => void
  showInstanceCounts: boolean
  onShowInstanceCountsChange: (value: boolean) => void
  hideDestinations: boolean
  onHideDestinationsChange: (value: boolean) => void
  hideFormats: boolean
  onHideFormatsChange: (value: boolean) => void
  previewSize: number
  onPreviewSizeChange: (size: number) => void
  sampleLanguage: string
  onSampleLanguageChange: (id: string) => void
  className?: string
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const showMenu = true

  useEffect(() => {
    if (!menuOpen) return
    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <div data-keep-selection="" className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-[8px] bg-[var(--segment-track)] p-[2px]">
          <button
            type="button"
            className={segmentClass(layout === 'grid', true)}
            onClick={() => onLayoutChange('grid')}
            aria-label="Grid view"
            aria-pressed={layout === 'grid'}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            className={segmentClass(layout === 'list', true)}
            onClick={() => onLayoutChange('list')}
            aria-label="List view"
            aria-pressed={layout === 'list'}
          >
            <List className="size-3.5" />
          </button>
          <button
            type="button"
            className={segmentClass(layout === 'text', true)}
            onClick={() => onLayoutChange('text')}
            aria-label="Text view"
            aria-pressed={layout === 'text'}
          >
            <Type className="size-3.5" />
          </button>
        </div>
        {(layout === 'grid' || layout === 'text') && (
          <label className={cn('flex items-center gap-2 px-1', CONTROL_H)}>
            <span className="select-none text-[10px] leading-none text-[var(--segment-muted)]" aria-hidden>
              A
            </span>
            <input
              type="range"
              min={GRID_PREVIEW_SIZE_MIN}
              max={GRID_PREVIEW_SIZE_MAX}
              step={GRID_PREVIEW_SIZE_STEP}
              value={previewSize}
              onChange={(event) => onPreviewSizeChange(Number(event.target.value))}
              aria-label="Preview size"
              className="preview-size-slider w-24"
            />
            <span className="select-none text-sm leading-none text-[var(--segment-muted)]" aria-hidden>
              A
            </span>
          </label>
        )}
        {layout === 'text' && (
          <SampleLanguageMenu languageId={sampleLanguage} onLanguageChange={onSampleLanguageChange} />
        )}
      </div>
      <div data-keep-selection="" className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-[8px] bg-[var(--segment-track)] p-[2px]">
          <button
            type="button"
            className={segmentClass(sortMode === 'name')}
            onClick={() => onSortModeChange('name')}
            aria-label="Sort alphabetically"
            aria-pressed={sortMode === 'name'}
          >
            <ArrowDownAZ className="size-3.5" />
            A–Z
          </button>
          <button
            type="button"
            className={segmentClass(sortMode === 'added')}
            onClick={() => onSortModeChange('added')}
            aria-label="Sort by date added"
            aria-pressed={sortMode === 'added'}
          >
            <CalendarPlus className="size-3.5" />
            Added
          </button>
        </div>
        {showMenu && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              className={cn(
                CONTROL_H,
                'inline-flex w-8 items-center justify-center rounded-[8px] text-[var(--segment-muted)] hover:bg-[var(--row-action)] hover:text-[var(--segment-ink)]',
                segmentFocus,
                menuOpen && 'bg-[var(--row-action)] text-[var(--segment-ink)]',
              )}
              aria-label="More view options"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              <Ellipsis className="size-3.5" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute top-full right-0 z-30 mt-1 min-w-56 rounded-md border bg-popover p-1 shadow-sm"
              >
                {showSourcesToggle && (
                  <Label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-normal text-foreground hover:bg-muted">
                    <input
                      type="checkbox"
                      checked={showSources}
                      onChange={(event) => onShowSourcesChange(event.target.checked)}
                      className="size-3.5 rounded border border-input accent-primary"
                    />
                    Show sources
                  </Label>
                )}
                <Label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-normal text-foreground hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={showAdded}
                    onChange={(event) => onShowAddedChange(event.target.checked)}
                    className="size-3.5 rounded border border-input accent-primary"
                  />
                  Show date added
                </Label>
                <Label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-normal text-foreground hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={showInstanceCounts}
                    onChange={(event) => onShowInstanceCountsChange(event.target.checked)}
                    className="size-3.5 rounded border border-input accent-primary"
                  />
                  Show instances and files
                </Label>
                <Label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-normal text-foreground hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={hideDestinations}
                    onChange={(event) => onHideDestinationsChange(event.target.checked)}
                    className="size-3.5 rounded border border-input accent-primary"
                  />
                  Hide destinations
                </Label>
                <Label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 font-normal text-foreground hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={hideFormats}
                    onChange={(event) => onHideFormatsChange(event.target.checked)}
                    className="size-3.5 rounded border border-input accent-primary"
                  />
                  Hide formats
                </Label>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
