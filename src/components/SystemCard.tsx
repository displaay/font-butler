import { memo, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ChevronDown, FolderOpen } from 'lucide-react'
import { AaPreview, CyclingAaPreview, PreviewRetryBoundary } from '@/components/AaPreview'
import { GridDetailAlert, GridFormatText, GridStatusMark, NameWithFormatTags } from '@/components/Badges'
import { SystemMenuItems } from '@/components/BatchActions'
import { SystemCardActions } from '@/components/FontCardActions'
import { systemFontFamily } from '@/components/FontFaceStyles'
import { TextSampleField } from '@/components/TextSampleField'
import { InstanceList } from '@/components/InstanceList'
import { Badge } from '@/components/ui/badge'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { systemBatchPlan, type SystemBatchPlan } from '@/lib/batch'
import { countFormats } from '@/lib/formats'
import { systemInstanceRows } from '@/lib/instances'
import type { SystemFamilyGroup, ViewLayout } from '@/lib/types'
import { useCardActionChrome } from '@/hooks/useCardActionChrome'
import { pendingPreviewSample } from '@/lib/previewSample'
import { DEFAULT_TEXT_PREVIEW } from '@/lib/textPreview'
import { cardPreviewFromRequest, previewRequestActive, type PreviewRequest } from '../../shared/library-search.ts'
import { cn } from '@/lib/utils'

export const SystemCard = memo(function SystemCard({
  group,
  layout,
  previewSize,
  sampleText = DEFAULT_TEXT_PREVIEW,
  sampleLanguage = 'en',
  onSampleTextChange,
  showSourcePath,
  showInstanceCounts = false,
  hideFormats = false,
  selected,
  busy,
  batch,
  onSelect,
  onInspect,
  onReveal,
  onUninstall,
  onDeactivate,
  previewRequest = null,
}: {
  group: SystemFamilyGroup
  layout: ViewLayout
  previewSize: number
  sampleText?: string
  sampleLanguage?: string
  onSampleTextChange?: (value: string) => void
  showSourcePath?: boolean
  showInstanceCounts?: boolean
  hideFormats?: boolean
  selected: boolean
  busy: boolean
  batch: SystemBatchPlan | null
  onSelect: (event: MouseEvent) => void
  onInspect: () => void
  onReveal: () => void
  onUninstall: () => void
  onDeactivate: () => void
  previewRequest?: PreviewRequest | null
}) {
  const [expanded, setExpanded] = useState(false)
  const { hovered, actionsVisible, onContextMenuOpenChange, cardChrome } = useCardActionChrome()
  const skipNextClick = useRef(false)
  const face = group.faces[0]
  const instances = useMemo(() => systemInstanceRows(group), [group])
  const showInstances = instances.length > 0 && layout !== 'grid'
  const previewFamily = systemFontFamily(face.path)
  const previewSample = pendingPreviewSample(face.previewSample)
  const previewFaces = useMemo(
    () =>
      instances.map((row) => ({
        family: row.systemPath ? systemFontFamily(row.systemPath) : previewFamily,
        weight: row.weight,
        italic: row.italic,
        label: row.label,
      })),
    [instances, previewFamily],
  )
  const lockedPreview = useMemo(
    () =>
      previewRequestActive(previewRequest)
        ? cardPreviewFromRequest(
            instances.map((row) => ({
              weight: row.weight,
              italic: row.italic,
              label: row.label,
              variation: row.variation,
            })),
            previewRequest,
          )
        : null,
    [instances, previewRequest],
  )
  const restPreview = lockedPreview
    ? {
        family: previewFamily,
        weight: lockedPreview.weight,
        italic: lockedPreview.italic,
        variation: lockedPreview.variation,
        label: lockedPreview.label,
      }
    : {
        family: previewFamily,
        weight: face.weight,
        italic: face.italic,
        label: face.styleName,
      }
  const plan = batch ?? systemBatchPlan([group])
  const muted = group.faces.length > 0 && group.faces.every((face) => face.deactivated)
  const formats = countFormats(group.faces.map((item) => item.format)).map((item) => item.format)
  const occupying = countFormats(
    group.faces.filter((item) => !item.deactivated).map((item) => item.format),
  ).map((item) => item.format)
  const gridDockOpen = !batch && group.writable && (selected || actionsVisible)
  const gridStatus = group.protected ? 'none' : muted ? 'deactivated' : 'installed'
  const countLabel = showInstanceCounts
    ? `${group.instanceCount} ${group.instanceCount === 1 ? 'instance' : 'instances'}`
    : ''

  function handleCardClick(event: MouseEvent) {
    if (skipNextClick.current) {
      skipNextClick.current = false
      return
    }
    if (event.button !== 0) return
    onSelect(event)
  }

  function skipClickAfterContextMenu() {
    skipNextClick.current = true
    window.setTimeout(() => {
      skipNextClick.current = false
    }, 400)
  }

  const metadata = (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <NameWithFormatTags
          name={group.familyName}
          isVariable={group.isVariable}
          formats={formats}
          selected={selected}
          hideFormats={hideFormats}
        />
        {group.protected && <Badge>System</Badge>}
      </div>
      {showInstanceCounts ? (
        <div className="mt-0.5 text-xs text-muted-foreground">
          {group.instanceCount} {group.instanceCount === 1 ? 'instance' : 'instances'}
        </div>
      ) : null}
      {showSourcePath && (
        <div
          className="mt-1 truncate font-mono text-[11px] text-muted-foreground/90"
          title={face.path}
        >
          {face.path}
        </div>
      )}
    </>
  )

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) skipClickAfterContextMenu()
        onContextMenuOpenChange(open)
      }}
    >
      <ContextMenuTrigger asChild>
        <div
          data-family-key={group.familyName}
          className={cn(
            'group relative',
            layout === 'grid'
              ? 'min-w-0'
              : cn(
                  'overflow-clip rounded-lg border transition-colors',
                  selected ? '!border-foreground/20 bg-muted/60' : 'border-border/80 hover:bg-muted/40',
                  muted && '[&>:not([data-no-marquee])]:opacity-50',
                ),
          )}
          {...cardChrome}
        >
          {layout === 'text' ? (
            <>
              <div className="flex items-stretch border-b border-border/80">
                <button
                  type="button"
                  onClick={handleCardClick}
                  onContextMenu={skipClickAfterContextMenu}
                  onDoubleClick={onInspect}
                  className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                >
                  <div className="min-w-0 flex-1">{metadata}</div>
                </button>
                {showInstances && (
                  <button
                    type="button"
                    data-no-marquee=""
                    aria-expanded={expanded}
                    aria-label={expanded ? 'Hide instances' : 'Show instances'}
                    onClick={(event) => {
                      event.stopPropagation()
                      setExpanded((value) => !value)
                    }}
                    className="flex w-10 shrink-0 items-center justify-center text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn('size-4 transition-transform', expanded && 'rotate-180')}
                    />
                  </button>
                )}
              </div>
              <div className="min-w-0">
                <TextSampleField
                  label={group.familyName}
                  lang={sampleLanguage}
                  family={previewFamily}
                  weight={lockedPreview?.weight ?? face.weight}
                  italic={lockedPreview?.italic ?? face.italic}
                  variation={lockedPreview?.variation}
                  featureSettings={lockedPreview?.featureSettings}
                  size={previewSize}
                  value={sampleText}
                  onChange={(value) => onSampleTextChange?.(value)}
                />
              </div>
              {expanded && showInstances && <InstanceList rows={instances} />}
            </>
          ) : layout === 'grid' ? (
            <PreviewRetryBoundary>
              <button
                type="button"
                onClick={handleCardClick}
                onContextMenu={skipClickAfterContextMenu}
                onDoubleClick={onInspect}
                className="flex w-full min-w-0 flex-col gap-2 text-left"
              >
                <div className="relative">
                  <CyclingAaPreview
                    faces={lockedPreview ? [restPreview] : previewFaces}
                    rest={restPreview}
                    active={hovered && !lockedPreview}
                    size={previewSize}
                    sample={previewSample}
                    featureSettings={lockedPreview?.featureSettings}
                    selected={selected}
                    hovered={hovered || actionsVisible}
                    muted={muted}
                  />
                  {gridDockOpen ? null : <GridStatusMark state={gridStatus} />}
                </div>
                <div className="flex min-w-0 flex-col gap-[3px] px-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate text-[13px] font-medium leading-[1.3]',
                        muted ? 'text-[var(--tile-name-muted)]' : 'text-[var(--tile-ink)]',
                      )}
                      title={group.familyName}
                    >
                      {group.familyName}
                    </span>
                    <GridFormatText
                      isVariable={group.isVariable}
                      formats={formats}
                      occupying={occupying}
                      hideFormats={hideFormats}
                    />
                  </div>
                  {group.protected ? (
                    <GridDetailAlert tone="muted" title="System">
                      System
                    </GridDetailAlert>
                  ) : null}
                  {countLabel ? (
                    <div className="truncate text-[11px] leading-[1.3] text-[var(--tile-meta)]">{countLabel}</div>
                  ) : null}
                  {showSourcePath ? (
                    <div
                      className="truncate font-mono text-[10.5px] leading-[1.3] text-[var(--tile-path)]"
                      title={face.path}
                    >
                      {face.path}
                    </div>
                  ) : null}
                </div>
              </button>
            </PreviewRetryBoundary>
          ) : (
            <>
              <div className="flex items-stretch">
                <PreviewRetryBoundary>
                  <button
                    type="button"
                    onClick={handleCardClick}
                    onContextMenu={skipClickAfterContextMenu}
                    onDoubleClick={onInspect}
                    className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                  >
                    <AaPreview
                      family={previewFamily}
                      weight={lockedPreview?.weight ?? face.weight}
                      italic={lockedPreview?.italic ?? face.italic}
                      variation={lockedPreview?.variation}
                      featureSettings={lockedPreview?.featureSettings}
                      sample={previewSample}
                    />
                    <div className="min-w-0 flex-1">{metadata}</div>
                  </button>
                </PreviewRetryBoundary>
                {showInstances && (
                  <button
                    type="button"
                    data-no-marquee=""
                    aria-expanded={expanded}
                    aria-label={expanded ? 'Hide instances' : 'Show instances'}
                    onClick={(event) => {
                      event.stopPropagation()
                      setExpanded((value) => !value)
                    }}
                    className="flex w-10 shrink-0 items-center justify-center text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn('size-4 transition-transform', expanded && 'rotate-180')}
                    />
                  </button>
                )}
              </div>
              {expanded && showInstances && <InstanceList rows={instances} />}
            </>
          )}
          {!batch && (
            <SystemCardActions
              writable={group.writable}
              busy={busy}
              visible={selected || actionsVisible}
              appearance={layout === 'grid' ? 'soft' : 'chrome'}
              offset={showInstances}
              onDeactivate={onDeactivate}
              onUninstall={onUninstall}
            />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="rounded-[10px] shadow-[0_4px_12px_rgba(0,0,0,0.1)]">
        <ContextMenuItem onSelect={onReveal}>
          <FolderOpen /> Show in Finder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <SystemMenuItems
          plan={plan}
          busy={busy}
          onDeactivate={onDeactivate}
          onUninstall={onUninstall}
        />
      </ContextMenuContent>
    </ContextMenu>
  )
}, (prev, next) => (
  prev.group === next.group &&
  prev.selected === next.selected &&
  prev.busy === next.busy &&
  prev.layout === next.layout &&
  prev.previewSize === next.previewSize &&
  prev.sampleText === next.sampleText &&
  prev.sampleLanguage === next.sampleLanguage &&
  prev.showSourcePath === next.showSourcePath &&
  prev.showInstanceCounts === next.showInstanceCounts &&
  prev.hideFormats === next.hideFormats &&
  prev.batch === next.batch
))
