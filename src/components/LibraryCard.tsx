import { memo, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { Check, FolderMinus, FolderOpen, Plus, SquareSplitHorizontal } from 'lucide-react'
import { AaPreview, CyclingAaPreview, PreviewRetryBoundary } from '@/components/AaPreview'
import { DuplicateCopyBadges, GridDetailAlert, GridFormatText, GridLocationIcons, GridStatusMark, RetailBadge, RowStatusDot, TrialBadge, type RowStatus } from '@/components/Badges'
import { CatalogMenuItems } from '@/components/BatchActions'
import { DisplaayMark } from '@/components/DisplaayMark'
import { CatalogCardActions } from '@/components/FontCardActions'
import { catalogFontFamily } from '@/components/FontFaceStyles'
import { TextSampleField } from '@/components/TextSampleField'
import { InstanceList } from '@/components/InstanceList'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { FamilyRatingBadge } from '@/components/FamilyDetails'
import { RowActionCluster, RowExpandButton, RowIndicators } from '@/components/LibraryBand'
import { libraryTextBandPadRem } from '@/lib/libraryWindow'
import { FamilyTagDots, FamilyTagMenuItems } from '@/components/FamilyTags'
import { familyCardPlan, type CatalogBatchPlan } from '@/lib/batch'
import type { FamilyTag, FamilyTagAssignment } from '../../shared/family-tags.ts'
import { testInstallMenuLabels } from '@/lib/testInstall'
import { applyFontDragImage } from '@/lib/dragPreview'
import { formatAddedAt } from '@/lib/dates'
import { mixedFormatWarning, occupyingFormats, uniqueEntryFormats, formatSwap } from '@/lib/formats'
import { familyBadgeEntry, familyStatusSummary, hasManagedInstall, hasRetailSyncedSource, hasSourceMissing, hasTrackedSource, entryHasPreviewFile } from '@/lib/group'
import { catalogHoverInstanceRows, catalogInstanceRows } from '@/lib/instances'
import { projectContainsAll, writeFontButlerEntries } from '@/lib/projects'
import { displayStateParts, familyCopyDestinations, gridDetailTone, isNotInstalledLabel, needsLocateSource } from '@/lib/state'
import type { FamilyGroup, ProjectSet, RetailSyncView, ViewLayout } from '@/lib/types'
import { useCardActionChrome } from '@/hooks/useCardActionChrome'
import { cardPreviewSample } from '@/lib/previewSample'
import { DEFAULT_TEXT_PREVIEW } from '@/lib/textPreview'
import { cardPreviewFromRequest, previewRequestActive, type PreviewRequest } from '../../shared/library-search.ts'
import { cn } from '@/lib/utils'

function libraryGridDockOpen({
  batch,
  uninstallOnly,
  selected,
  actionsVisible,
  previewOnly,
  missingSource,
  plan,
  formatSwap,
  onFormatSwap,
  onSwitch,
}: {
  batch: CatalogBatchPlan | null
  uninstallOnly: boolean
  selected: boolean
  actionsVisible: boolean
  previewOnly: boolean
  missingSource: boolean
  plan: CatalogBatchPlan
  formatSwap: { from: string; to: string } | null
  onFormatSwap?: () => void
  onSwitch?: () => void
}): boolean {
  if (batch || uninstallOnly || !(selected || actionsVisible)) return false
  if (previewOnly) return missingSource
  if (
    plan.reinstall > 0 ||
    plan.install > 0 ||
    plan.activate > 0 ||
    plan.deactivate > 0 ||
    plan.uninstall > 0 ||
    plan.forget > 0
  ) {
    return true
  }
  if (formatSwap && onFormatSwap) return true
  if (onSwitch) return true
  return false
}

export const LibraryCard = memo(function LibraryCard({
  group,
  retail,
  layout,
  previewSize,
  sampleText = DEFAULT_TEXT_PREVIEW,
  sampleLanguage = 'en',
  onSampleTextChange,
  showSourcePath,
  showAddedAt,
  showInstanceCounts = false,
  hideDestinations = false,
  hideFormats = false,
  selected,
  selectedEntryId,
  busy,
  batch,
  onSelect,
  onInspect,
  onSelectEntry,
  onEnsureSelected,
  onInstall,
  onInstallAs,
  onInstallToAdobe,
  onInstallInstance,
  onActivateInstance,
  onActivateUntilQuitInstance,
  onDeactivateInstance,
  onUninstallInstance,
  onInstallInstanceToAdobe,
  onUninstallInstanceFromAdobe,
  onSwapInstanceFormat,
  adobeAvailable = true,
  onReinstall,
  onLocateSource,
  onUninstall,
  onUninstallFormat,
  onUninstallAndUnlink,
  onUninstallAndRemove,
  onUninstallFromAdobe,
  onDeactivate,
  onActivate,
  onActivateUntilQuit,
  onSwitch,
  onFormatSwap,
  onReveal,
  onRevealSource,
  onForget,
  onDeleteFiles,
  onTurnRetailSyncOff,
  onTurnInstanceRetailSyncOff,
  onRevealInstance,
  projects,
  projectFilter,
  dragIds,
  projectFamilyNames,
  onAddToProject,
  onRemoveFromProject,
  onCreateProjectFromCard,
  onCompare,
  compareLabel = 'Compare',
  onFontDragStart,
  onFontDragEnd,
  tagDefinitions,
  tagAssignments,
  appliedTagIds,
  familyRating,
  tagFamilyKeys,
  onSetFamilyTag,
  onCreateFamilyTag,
  onEditFamilyTag,
  onDeleteFamilyTag,
  uninstallOnly = false,
  previewRequest = null,
}: {
  group: FamilyGroup
  retail?: RetailSyncView | null
  layout: ViewLayout
  previewSize: number
  sampleText?: string
  sampleLanguage?: string
  onSampleTextChange?: (value: string) => void
  showSourcePath?: boolean
  showAddedAt?: boolean
  showInstanceCounts?: boolean
  hideDestinations?: boolean
  hideFormats?: boolean
  selected: boolean
  selectedEntryId: string | null
  busy: boolean
  batch: CatalogBatchPlan | null
  onSelect: (event: MouseEvent) => void
  onInspect: () => void
  onSelectEntry: (entryId: string) => void
  onEnsureSelected: () => void
  onInstall: () => void
  onInstallAs: () => void
  onInstallToAdobe: () => void
  onInstallInstance: (entryId: string) => void
  onActivateInstance: (entryId: string) => void
  onActivateUntilQuitInstance: (entryId: string) => void
  onDeactivateInstance: (entryId: string) => void
  onUninstallInstance: (entryId: string) => void
  onInstallInstanceToAdobe: (entryId: string) => void
  onUninstallInstanceFromAdobe?: (entryId: string) => void
  onSwapInstanceFormat?: (entryId: string) => void
  adobeAvailable?: boolean
  onReinstall: () => void
  onLocateSource?: () => void
  onUninstall: () => void
  onUninstallFormat: (format: string) => void
  onUninstallAndUnlink?: () => void
  onUninstallAndRemove: () => void
  onUninstallFromAdobe?: () => void
  onDeactivate: () => void
  onActivate: () => void
  onActivateUntilQuit: () => void
  onSwitch?: () => void
  onFormatSwap?: () => void
  onReveal: () => void
  onRevealSource: () => void
  onForget: () => void
  onDeleteFiles: () => void
  onTurnRetailSyncOff?: () => void
  onTurnInstanceRetailSyncOff?: (entryId: string) => void
  onRevealInstance?: (entryId: string, which: 'source' | 'installed') => void
  projects: ProjectSet[]
  projectFilter: string | null
  dragIds: string[]
  projectFamilyNames: string[]
  onAddToProject: (projectId: string, ids: string[]) => void
  onRemoveFromProject: (projectId: string, ids: string[]) => void
  onCreateProjectFromCard: (ids: string[], familyNames: string[]) => void
  onCompare?: () => void
  compareLabel?: string
  onFontDragStart: () => void
  onFontDragEnd: () => void
  tagDefinitions?: readonly FamilyTag[]
  tagAssignments?: readonly FamilyTagAssignment[]
  appliedTagIds?: readonly string[]
  familyRating?: number | null
  tagFamilyKeys?: readonly string[]
  onSetFamilyTag?: (tagId: string, present: boolean) => void
  onCreateFamilyTag?: () => void
  onEditFamilyTag?: (tagId: string) => void
  onDeleteFamilyTag?: (tagId: string) => void
  uninstallOnly?: boolean
  previewRequest?: PreviewRequest | null
}) {
  const [expanded, setExpanded] = useState(false)
  const { hovered, actionsVisible, onContextMenuOpenChange, cardChrome } = useCardActionChrome()
  const skipNextClick = useRef(false)
  const preview = group.entries.find((entry) => entry.id === group.previewEntryId) ?? group.entries[0]
  const badgeEntry = familyBadgeEntry(group)
  const mixedSummary = familyStatusSummary(group)
  const notInstalled = isNotInstalledLabel(badgeEntry)
  const deactivated = displayStateParts(badgeEntry).includes('Deactivated')
  const missingSource = hasSourceMissing(group)
  const instances = useMemo(() => catalogInstanceRows(group, retail), [group, retail])
  const hoverInstances = useMemo(() => catalogHoverInstanceRows(group, retail), [group, retail])
  const showInstances = instances.length > 0 && layout !== 'grid'
  const previewFamily = catalogFontFamily(group.previewEntryId)
  const previewWeight = preview.faces[0]?.weight
  const previewItalic = preview.faces[0]?.italic
  const previewSample = cardPreviewSample(
    entryHasPreviewFile(preview),
    preview.previewSample,
    group.entries.find((entry) => entry.previewSample)?.previewSample,
  )
  const previewFaces = useMemo(
    () =>
      hoverInstances.map((row) => {
        const rowEntry = row.catalogEntryId
          ? group.entries.find((item) => item.id === row.catalogEntryId)
          : undefined
        return {
          family: row.catalogEntryId ? catalogFontFamily(row.catalogEntryId) : previewFamily,
          weight: row.weight,
          italic: row.italic,
          label: row.label,
          variation: row.variation,
          wait: entryHasPreviewFile(rowEntry ?? preview),
        }
      }),
    [hoverInstances, previewFamily, group.entries, preview],
  )
  const lockedPreview = useMemo(
    () =>
      previewRequestActive(previewRequest)
        ? cardPreviewFromRequest(
            hoverInstances.map((row) => ({
              weight: row.weight,
              italic: row.italic,
              label: row.label,
              variation: row.variation,
            })),
            previewRequest,
          )
        : null,
    [hoverInstances, previewRequest],
  )
  const restPreview = lockedPreview
    ? {
        family: previewFamily,
        weight: lockedPreview.weight,
        italic: lockedPreview.italic,
        variation: lockedPreview.variation,
        label: lockedPreview.label,
      }
    : previewFaces.find((face) => face.family === previewFamily && !face.italic) ??
      previewFaces.find((face) => face.family === previewFamily) ?? {
        family: previewFamily,
        weight: previewWeight,
        italic: previewItalic,
        label: preview.faces[0]?.styleName ?? 'Regular',
      }
  const plan = batch ?? familyCardPlan(group, adobeAvailable)
  const inCurrentProject = Boolean(
    projectFilter && group.entries.some((entry) =>
      projects.find((item) => item.id === projectFilter)?.members.some((member) => member.assetId === entry.id),
    ),
  )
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

  function startFontDrag(event: DragEvent) {
    if (event.target instanceof Element && event.target.closest('[data-no-marquee]')) {
      event.preventDefault()
      return
    }
    event.stopPropagation()
    writeFontButlerEntries(event.dataTransfer, dragIds)
    applyFontDragImage(event.nativeEvent, projectFamilyNames)
    onFontDragStart()
  }

  const muted = deactivated || notInstalled
  const mixedFormats = occupyingFormats(group.entries)
  const mixedWarning = mixedFormatWarning(mixedFormats)
  const swap = formatSwap(group.entries)

  const dest = familyCopyDestinations(group.entries)
  const showDestIcons = !hideDestinations && (dest.macos || dest.adobe)
  const showSourceIcon = hasTrackedSource(group)
  const showRetailIcon = hasRetailSyncedSource(group, retail)
  const previewOnly = group.entries.every((entry) => entry.previewOnly)
  const gridMuted = muted || previewOnly
  const gridDockOpen = libraryGridDockOpen({
    batch,
    uninstallOnly,
    selected,
    actionsVisible,
    previewOnly,
    missingSource,
    plan,
    formatSwap: swap,
    onFormatSwap,
    onSwitch,
  })
  const gridStatus = previewOnly || notInstalled ? 'none' : deactivated ? 'deactivated' : 'installed'
  const gridAlerts = displayStateParts(badgeEntry).flatMap((part) => {
    if (part === 'Installed' || part === 'Deactivated' || part === 'Not installed') return []
    return [{ text: part, tone: gridDetailTone(part), title: part }]
  })
  if (showRetailIcon && retail?.mode === 'trial') {
    gridAlerts.push({
      text: 'Trial',
      tone: 'warn',
      title: 'Displaay trial font. Save a token with retail access in Settings to sync the full files.',
    })
  }
  if (mixedWarning) {
    gridAlerts.push({
      text: mixedWarning,
      tone: 'danger',
      title: 'OpenType and TrueType copies of this family are installed. Uninstall one format.',
    })
  }
  if (mixedSummary) {
    gridAlerts.push({ text: mixedSummary, tone: 'muted', title: mixedSummary })
  }
  const addedLabel = showAddedAt ? formatAddedAt(group.addedAt) : ''
  const countLabel = showInstanceCounts
    ? `${group.instanceCount} ${group.instanceCount === 1 ? 'instance' : 'instances'}${
        group.entries.length > 1 ? ` · ${group.entries.length} files` : ''
      }`
    : ''
  const subtitle = [countLabel, addedLabel ? `Added ${addedLabel}` : ''].filter(Boolean).join(' · ')
  const rowLayout = layout === 'list' || layout === 'text'
  const rowHot = selected || actionsVisible
  const rowStatus: RowStatus = previewOnly || notInstalled ? 'idle' : deactivated ? 'deactivated' : 'installed'
  const rowMuted = gridMuted
  const rowNameClass = cn(
    'min-w-0 truncate font-medium',
    layout === 'text' ? 'text-[12px] leading-[1.3]' : 'text-[14px] leading-[1.25]',
    rowMuted
      ? 'text-[var(--row-ink-muted)]'
      : layout === 'text'
        ? 'text-[var(--row-meta)]'
        : 'text-[var(--row-ink)]',
  )
  const rowAlerts = gridAlerts.filter((alert) => alert.text !== 'Update available')
  const duplicateCopyWarning = group.entries.some(
    (entry) => (entry.status === 'installed' || entry.status === 'outdated') && entry.activationWarning,
  )
  const showUpdate = gridAlerts.some((alert) => alert.text === 'Update available')
  const formats = uniqueEntryFormats(group.entries)
  const textPad = `${libraryTextBandPadRem(previewSize)}rem`
  const instanceActions = {
    entries: group.entries,
    busy,
    uninstallOnly,
    onInstall: onInstallInstance,
    onActivate: onActivateInstance,
    onActivateUntilQuit: onActivateUntilQuitInstance,
    onDeactivate: onDeactivateInstance,
    onUninstall: onUninstallInstance,
    onInstallToAdobe: onInstallInstanceToAdobe,
    onUninstallFromAdobe: onUninstallInstanceFromAdobe,
    adobeAvailable,
    onFormatSwap: onSwapInstanceFormat,
    onOpen: (entryId: string) => {
      onEnsureSelected()
      onSelectEntry(entryId)
    },
    onTurnRetailSyncOff: onTurnInstanceRetailSyncOff,
    onRevealInstalled: onRevealInstance
      ? (entryId: string) => onRevealInstance(entryId, 'installed')
      : undefined,
    onRevealSource: onRevealInstance
      ? (entryId: string) => onRevealInstance(entryId, 'source')
      : undefined,
  }
  const rowMeta = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[12px] leading-[1.3] text-[var(--row-meta)]">
      {countLabel ? <span className="truncate">{countLabel}</span> : null}
      <GridFormatText
        isVariable={group.isVariable}
        formats={formats}
        occupying={mixedFormats}
        hideFormats={hideFormats}
      />
      {addedLabel ? <span className="truncate">Added {addedLabel}</span> : null}
    </div>
  )
  const rowDetails = (
    <>
      {rowAlerts.map((alert) => (
        <GridDetailAlert key={alert.text} tone={alert.tone} title={alert.title}>
          {alert.text}
        </GridDetailAlert>
      ))}
      <DuplicateCopyBadges entries={group.entries} appearance="alert" />
      {showSourcePath
        ? group.entries.map((item) => (
            <div
              key={item.id}
              className="truncate font-mono text-[11px] leading-[1.3] text-[var(--tile-path)]"
              title={item.sourcePath}
            >
              {item.sourcePath}
            </div>
          ))
        : null}
    </>
  )
  const rowIndicators = (
    <RowIndicators
      update={showUpdate}
      source={showSourceIcon}
      macos={showDestIcons && dest.macos}
      adobe={showDestIcons && dest.adobe}
    />
  )
  function toggleExpanded(event: MouseEvent) {
    event.stopPropagation()
    setExpanded((value) => !value)
  }
  const rowActions = !batch && !uninstallOnly ? (
    <CatalogCardActions
      plan={plan}
      previewOnly={previewOnly}
      missingSource={missingSource}
      busy={busy}
      visible
      appearance="row"
      onInstall={onInstall}
      onReinstall={onReinstall}
      onDeactivate={onDeactivate}
      onUninstall={onUninstall}
      onUninstallFormat={onUninstallFormat}
      formatUninstalls={mixedFormats}
      onActivate={onActivate}
      onActivateUntilQuit={onActivateUntilQuit}
      onSwitch={onSwitch}
      formatSwap={swap}
      onFormatSwap={onFormatSwap}
      onForget={onForget}
    />
  ) : null

  return (
    <div
      data-family-key={group.familyName}
      data-library-band={rowLayout ? '' : undefined}
      data-row-hot={rowLayout ? (rowHot ? 'true' : 'false') : undefined}
      draggable={!uninstallOnly}
      onDragStart={startFontDrag}
      onDragEnd={onFontDragEnd}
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
                  <RowStatusDot state={rowStatus} />
                  <span className={rowNameClass} title={group.familyName}>
                    {group.familyName}
                  </span>
                  {rowMeta}
                  <FamilyTagDots definitions={tagDefinitions ?? []} appliedIds={appliedTagIds ?? []} />
                  <FamilyRatingBadge rating={familyRating} compact />
                  {showRetailIcon ? <RetailBadge className="shrink-0" /> : null}
                  {showRetailIcon && retail?.mode === 'trial' ? <TrialBadge /> : null}
                </button>
              </ContextMenuTrigger>
              <RowActionCluster hot={rowHot} indicators={rowIndicators} actions={rowActions} />
              {showInstances ? <RowExpandButton expanded={expanded} onClick={toggleExpanded} /> : null}
            </div>
            {(rowAlerts.length > 0 || duplicateCopyWarning || showSourcePath) && (
              <div className="flex min-w-0 flex-col gap-0.5 pl-5">{rowDetails}</div>
            )}
            <div className={cn('min-w-0', rowMuted ? 'text-[var(--row-ink-muted)]' : 'text-[var(--row-ink)]')}>
              <TextSampleField
                label={group.familyName}
                lang={sampleLanguage}
                family={previewFamily}
                weight={lockedPreview?.weight ?? previewWeight}
                italic={lockedPreview?.italic ?? previewItalic}
                variation={lockedPreview?.variation}
                featureSettings={lockedPreview?.featureSettings}
                size={previewSize}
                value={sampleText}
                onChange={(value) => onSampleTextChange?.(value)}
                flush
              />
            </div>
            {expanded && showInstances && (
              <InstanceList
                variant="family"
                inset="text"
                rows={instances}
                selectedEntryId={selectedEntryId}
                onSelectEntry={onSelectEntry}
                instanceActions={instanceActions}
              />
            )}
          </div>
        ) : layout === 'grid' ? (
          <PreviewRetryBoundary>
            <ContextMenuTrigger asChild>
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
                    muted={gridMuted}
                  />
                  <GridLocationIcons
                    macos={!hideDestinations && dest.macos}
                    adobe={!hideDestinations && dest.adobe}
                    retail={showRetailIcon}
                    source={showSourceIcon}
                  />
                  {gridDockOpen ? null : <GridStatusMark state={gridStatus} />}
                </div>
                <div className="flex min-w-0 flex-col gap-[3px] px-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span
                        className={cn(
                          'min-w-0 truncate text-[13px] font-medium leading-[1.3]',
                          gridMuted ? 'text-[var(--tile-name-muted)]' : 'text-[var(--tile-ink)]',
                        )}
                        title={group.familyName}
                      >
                        {group.familyName}
                      </span>
                      <FamilyTagDots definitions={tagDefinitions ?? []} appliedIds={appliedTagIds ?? []} />
                      <FamilyRatingBadge rating={familyRating} compact />
                    </div>
                    <GridFormatText
                      isVariable={group.isVariable}
                      formats={uniqueEntryFormats(group.entries)}
                      occupying={mixedFormats}
                      hideFormats={hideFormats}
                    />
                  </div>
                  {gridAlerts.map((alert) => (
                    <GridDetailAlert key={alert.text} tone={alert.tone} title={alert.title}>
                      {alert.text}
                    </GridDetailAlert>
                  ))}
                  <DuplicateCopyBadges entries={group.entries} appearance="alert" />
                  {subtitle ? (
                    <div className="truncate text-[11px] leading-[1.3] text-[var(--tile-meta)]">{subtitle}</div>
                  ) : null}
                  {showSourcePath
                    ? group.entries.map((item) => (
                        <div
                          key={item.id}
                          className="truncate font-mono text-[10.5px] leading-[1.3] text-[var(--tile-path)]"
                          title={item.sourcePath}
                        >
                          {item.sourcePath}
                        </div>
                      ))
                    : null}
                </div>
              </button>
            </ContextMenuTrigger>
          </PreviewRetryBoundary>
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
                    rowMuted ? 'text-[var(--row-ink-muted)]' : 'text-[var(--row-ink)]',
                  )}
                >
                  <span className="inline-flex w-[7px] shrink-0 justify-center">
                    <RowStatusDot state={rowStatus} />
                  </span>
                  <AaPreview
                    chrome="bare"
                    family={previewFamily}
                    weight={lockedPreview?.weight ?? previewWeight}
                    italic={lockedPreview?.italic ?? previewItalic}
                    variation={lockedPreview?.variation}
                    featureSettings={lockedPreview?.featureSettings}
                    sample={previewSample}
                    wait={entryHasPreviewFile(preview)}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className={rowNameClass} title={group.familyName}>
                        {group.familyName}
                      </span>
                      <FamilyTagDots definitions={tagDefinitions ?? []} appliedIds={appliedTagIds ?? []} />
                      <FamilyRatingBadge rating={familyRating} />
                      {showRetailIcon ? <RetailBadge className="shrink-0" /> : null}
                      {showRetailIcon && retail?.mode === 'trial' ? <TrialBadge /> : null}
                    </div>
                    {rowMeta}
                    {rowDetails}
                  </div>
                </button>
                </ContextMenuTrigger>
              </PreviewRetryBoundary>
              <RowActionCluster hot={rowHot} indicators={rowIndicators} actions={rowActions} />
              {showInstances ? <RowExpandButton expanded={expanded} onClick={toggleExpanded} /> : null}
            </div>
            {expanded && showInstances && (
              <InstanceList
                variant="family"
                rows={instances}
                selectedEntryId={selectedEntryId}
                onSelectEntry={onSelectEntry}
                instanceActions={instanceActions}
              />
            )}
          </div>
        )}
        {layout === 'grid' && !batch && !uninstallOnly && (
          <CatalogCardActions
            plan={plan}
            previewOnly={previewOnly}
            missingSource={missingSource}
            busy={busy}
            visible={selected || actionsVisible}
            appearance="soft"
            offset={showInstances}
            onInstall={onInstall}
            onReinstall={onReinstall}
            onDeactivate={onDeactivate}
            onUninstall={onUninstall}
            onUninstallFormat={onUninstallFormat}
            formatUninstalls={mixedFormats}
            onActivate={onActivate}
            onActivateUntilQuit={onActivateUntilQuit}
            onSwitch={onSwitch}
            formatSwap={swap}
            onFormatSwap={onFormatSwap}
            onForget={onForget}
          />
        )}
      <ContextMenuContent className="rounded-[10px] shadow-[0_4px_12px_rgba(0,0,0,0.1)]">
        {uninstallOnly ? (
          <ContextMenuItem disabled={busy} onSelect={onUninstall}>
            {testInstallMenuLabels()[0]}
          </ContextMenuItem>
        ) : (
          <>
        <ContextMenuItem
          disabled={!group.entries.some(hasManagedInstall)}
          onSelect={onReveal}
        >
          <FolderOpen /> Show in Finder
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!hasTrackedSource(group)}
          onSelect={onRevealSource}
        >
          <FolderOpen /> Show source in Finder
        </ContextMenuItem>
        {onLocateSource && group.entries.some(needsLocateSource) ? (
          <ContextMenuItem onSelect={onLocateSource}>
            <FolderOpen /> {preview.sourceAvailability === 'none' ? 'Link source…' : 'Locate source…'}
          </ContextMenuItem>
        ) : null}
        {onTurnRetailSyncOff ? (
          <ContextMenuItem disabled={busy} onSelect={onTurnRetailSyncOff}>
            <DisplaayMark /> Turn sync off
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        {tagDefinitions && tagAssignments && tagFamilyKeys && onSetFamilyTag && onCreateFamilyTag ? (
          <>
            <FamilyTagMenuItems
              definitions={tagDefinitions}
              assignments={tagAssignments}
              familyKeys={tagFamilyKeys}
              onSet={onSetFamilyTag}
              onCreate={onCreateFamilyTag}
              onEdit={onEditFamilyTag}
              onDelete={onDeleteFamilyTag}
            />
            <ContextMenuSeparator />
          </>
        ) : null}
        <ContextMenuSub>
          <ContextMenuSubTrigger>Add to a project</ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {projects.map((project) => {
              const inProject = projectContainsAll(project, dragIds)
              return (
                <ContextMenuItem
                  key={project.id}
                  onSelect={() =>
                    inProject
                      ? onRemoveFromProject(project.id, dragIds)
                      : onAddToProject(project.id, dragIds)
                  }
                >
                  {project.name}
                  {inProject ? <Check className="ml-auto" /> : null}
                </ContextMenuItem>
              )
            })}
            {projects.length > 0 ? <ContextMenuSeparator /> : null}
            <ContextMenuItem onSelect={() => onCreateProjectFromCard(dragIds, projectFamilyNames)}>
              <Plus /> New project
            </ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
        {inCurrentProject ? (
          <ContextMenuItem
            onSelect={() => projectFilter && onRemoveFromProject(projectFilter, dragIds)}
          >
            <FolderMinus /> Remove from project
          </ContextMenuItem>
        ) : null}
        {onCompare ? (
          <ContextMenuItem onSelect={onCompare}>
            <SquareSplitHorizontal /> {compareLabel}
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        <CatalogMenuItems
          plan={plan}
          busy={busy}
          showInstallAs={!batch}
          onInstall={onInstall}
          onInstallAs={onInstallAs}
          onInstallToAdobe={onInstallToAdobe}
          onReinstall={onReinstall}
          onDeactivate={onDeactivate}
          onUninstall={onUninstall}
          onUninstallAndUnlink={onUninstallAndUnlink}
          onUninstallAndRemove={onUninstallAndRemove}
          onUninstallFromAdobe={onUninstallFromAdobe}
          onActivate={onActivate}
          onActivateUntilQuit={onActivateUntilQuit}
          onSwitch={onSwitch}
          onForget={onForget}
          onDeleteFiles={onDeleteFiles}
          formatUninstalls={mixedFormats}
          onUninstallFormat={onUninstallFormat}
          formatSwap={swap}
          onFormatSwap={onFormatSwap}
        />
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
    </div>
  )
}, (prev, next) => (
  prev.group === next.group &&
  prev.selected === next.selected &&
  prev.selectedEntryId === next.selectedEntryId &&
  prev.busy === next.busy &&
  prev.layout === next.layout &&
  prev.previewSize === next.previewSize &&
  prev.sampleText === next.sampleText &&
  prev.sampleLanguage === next.sampleLanguage &&
  prev.showSourcePath === next.showSourcePath &&
  prev.showAddedAt === next.showAddedAt &&
  prev.showInstanceCounts === next.showInstanceCounts &&
  prev.hideDestinations === next.hideDestinations &&
  prev.hideFormats === next.hideFormats &&
  prev.retail === next.retail &&
  prev.batch === next.batch &&
  prev.projectFilter === next.projectFilter &&
  prev.adobeAvailable === next.adobeAvailable &&
  prev.uninstallOnly === next.uninstallOnly &&
  prev.tagDefinitions === next.tagDefinitions &&
  prev.tagAssignments === next.tagAssignments &&
  prev.appliedTagIds === next.appliedTagIds &&
  prev.familyRating === next.familyRating
))
