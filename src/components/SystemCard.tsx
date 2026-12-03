import { memo, useMemo, useRef, useState, type MouseEvent } from 'react'
import { FolderOpen } from 'lucide-react'
import { AaPreview, CyclingAaPreview, PreviewRetryBoundary } from '@/components/AaPreview'
import { GridDetailAlert, GridFormatText, GridStatusMark, RowStatusDot, type RowStatus } from '@/components/Badges'
import { RowActionCluster, RowExpandButton, RowIndicators } from '@/components/LibraryBand'
import { libraryTextBandPadRem } from '@/lib/libraryWindow'
import { SystemMenuItems } from '@/components/BatchActions'
import { SystemCardActions } from '@/components/FontCardActions'
import { systemFontFamily } from '@/components/FontFaceStyles'
import { TextSampleField } from '@/components/TextSampleField'
import { InstanceList } from '@/components/InstanceList'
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

  const rowLayout = layout === 'list' || layout === 'text'
  const rowHot = selected || actionsVisible
  const rowStatus: RowStatus = group.protected ? 'none' : muted ? 'deactivated' : 'installed'
  const textPad = `${libraryTextBandPadRem(previewSize)}rem`
  const rowNameClass = cn(
    'min-w-0 truncate font-medium',
    layout === 'text' ? 'text-[12px] leading-[1.3]' : 'text-[14px] leading-[1.25]',
    muted
      ? 'text-[var(--row-ink-muted)]'
      : layout === 'text'
        ? 'text-[var(--row-meta)]'
        : 'text-[var(--row-ink)]',
  )
  const rowMeta = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1 text-[12px] leading-[1.3] text-[var(--row-meta)]">
      {countLabel ? <span className="truncate">{countLabel}</span> : null}
      <GridFormatText isVariable={group.isVariable} formats={formats} occupying={occupying} hideFormats={hideFormats} />
    </div>
  )
  const rowIndicators = <RowIndicators system={group.protected} />
  function toggleExpanded(event: MouseEvent) {
    event.stopPropagation()
    setExpanded((value) => !value)
  }
  const rowActions = !batch ? (
    <SystemCardActions
      writable={group.writable}
      busy={busy}
      visible
      appearance="row"
      onDeactivate={onDeactivate}
      onUninstall={onUninstall}
    />
  ) : null

  return (
    <div
      data-family-key={group.familyName}
      data-library-band={rowLayout ? '' : undefined}
      data-row-hot={rowLayout ? (rowHot ? 'true' : 'false') : undefined}
      className={cn('group relative', layout === 'grid' ? 'min-w-0' : 'library-band')}
      {...cardChrome}
    >
      {rowLayout ? <div data-row-divider="" className="library-row-divider" /> : null}
    <ContextMenu
      onOpenChange={(open) => {
        if (open) skipClickAfterContextMenu()
        onContextMenuOpenChange(open)
      }}
    >
      {layout === 'text' ? (
        <div
          className={cn(
            'flex flex-col gap-2 rounded-[10px] px-3',
            selected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)] focus-within:bg-[var(--row-hover)]',
          )}
          style={{ paddingTop: textPad, paddingBottom: textPad }}
        >
          <div className="flex items-center gap-2">
            <ContextMenuTrigger asChild>
              <button
                type="button"
                data-row-menu-trigger=""
                onClick={handleCardClick}
                onContextMenu={skipClickAfterContextMenu}
                onDoubleClick={onInspect}
                className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1"
              >
                {rowStatus === 'none' ? null : <RowStatusDot state={rowStatus} />}
                <span className={rowNameClass} title={group.familyName}>
                  {group.familyName}
                </span>
                {rowMeta}
              </button>
            </ContextMenuTrigger>
            <RowActionCluster hot={rowHot} indicators={rowIndicators} actions={rowActions} />
            {showInstances ? <RowExpandButton expanded={expanded} onClick={toggleExpanded} /> : null}
          </div>
          {showSourcePath ? (
            <div className="truncate pl-5 font-mono text-[11px] leading-[1.3] text-[var(--tile-path)]" title={face.path}>
              {face.path}
            </div>
          ) : null}
          <div className={cn('min-w-0', muted ? 'text-[var(--row-ink-muted)]' : 'text-[var(--row-ink)]')}>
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
              flush
            />
          </div>
          {expanded && showInstances && <InstanceList variant="family" inset="text" rows={instances} />}
        </div>
      ) : layout === 'grid' ? (
      <ContextMenuTrigger asChild>
        <div>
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
          {!batch && (
            <SystemCardActions
              writable={group.writable}
              busy={busy}
              visible={selected || actionsVisible}
              appearance="soft"
              onDeactivate={onDeactivate}
              onUninstall={onUninstall}
            />
          )}
        </div>
      </ContextMenuTrigger>
          ) : (
            <div
              className={cn(
                'rounded-[8px]',
                selected ? 'bg-[var(--row-selected)]' : 'hover:bg-[var(--row-hover)] focus-within:bg-[var(--row-hover)]',
              )}
            >
              <div className="flex min-h-14 items-center gap-3.5 px-3">
                <PreviewRetryBoundary>
                  <ContextMenuTrigger asChild>
                    <button
                      type="button"
                      data-row-menu-trigger=""
                      onClick={handleCardClick}
                      onContextMenu={skipClickAfterContextMenu}
                      onDoubleClick={onInspect}
                      className={cn(
                        'flex min-w-0 flex-1 items-center gap-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1',
                        muted ? 'text-[var(--row-ink-muted)]' : 'text-[var(--row-ink)]',
                      )}
                    >
                      {rowStatus === 'none' ? null : (
                        <span className="inline-flex w-[7px] shrink-0 justify-center">
                          <RowStatusDot state={rowStatus} />
                        </span>
                      )}
                      <AaPreview
                        chrome="bare"
                        family={previewFamily}
                        weight={lockedPreview?.weight ?? face.weight}
                        italic={lockedPreview?.italic ?? face.italic}
                        variation={lockedPreview?.variation}
                        featureSettings={lockedPreview?.featureSettings}
                        sample={previewSample}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={rowNameClass} title={group.familyName}>
                          {group.familyName}
                        </span>
                        {rowMeta}
                        {showSourcePath ? (
                          <div className="truncate font-mono text-[11px] leading-[1.3] text-[var(--tile-path)]" title={face.path}>
                            {face.path}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  </ContextMenuTrigger>
                </PreviewRetryBoundary>
                <RowActionCluster hot={rowHot} indicators={rowIndicators} actions={rowActions} />
                {showInstances ? <RowExpandButton expanded={expanded} onClick={toggleExpanded} /> : null}
              </div>
              {expanded && showInstances && <InstanceList variant="family" rows={instances} />}
            </div>
          )}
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
    </div>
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
