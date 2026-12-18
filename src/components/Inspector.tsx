import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowLeftRight, CircleMinus, Copy, FolderOpen, Link2, ListX, Loader2, Power, PowerOff, RefreshCw, Trash2, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import { CatalogBatchButtons, SystemBatchButtons } from '@/components/BatchActions'
import { AdobeLogo, DestinationIcons, DuplicateCopyBadges, RetailBadge, RowStatusDot, TrialBadge } from '@/components/Badges'
import { catalogFontFamily, systemFontFamily } from '@/components/FontFaceStyles'
import { FamilyDetailsEditor } from '@/components/FamilyDetails'
import { GlyphGrid } from '@/components/GlyphGrid'
import { InstanceList, type InstanceActions } from '@/components/InstanceList'
import { SpecimenWorkspace } from '@/components/SpecimenWorkspace'
import { DropdownActionButton, SplitInstallButton, SplitUninstallButton, type SplitUninstallExtra } from '@/components/SplitUninstallButton'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { usePreviewFontStatus } from '@/hooks/usePreviewFontReady'
import { PreviewLoadError } from '@/components/AaPreview'
import { api } from '@/lib/api'
import { activateActionLabel, catalogBatchPlan, deactivateActionLabel, deleteSourcesLabel, forgetSourcesLabel } from '@/lib/batch'
import type { InspectorDensity } from '@/lib/inspector'
import { catalogInstanceRows, systemInstanceRows } from '@/lib/instances'
import { mixedFormatWarning, occupyingFormats, formatSwap, formatSwapLabel, uniqueEntryFormats } from '@/lib/formats'
import { SPECIMEN_SHORTCUT_KEY } from '@/lib/selection'
import { collectionScopeLabel, displayStateLabel, familyCopyDestinations, needsLocateSource } from '@/lib/state'
import { formatBytes, formatRelativeTime } from '@/lib/utils'
import { entryHasPreviewFile, entryHasTrackedSource, familyBadgeEntry, familyNameOf, hasManagedInstall, hasRetailSyncedSource } from '@/lib/group'
import type { CatalogBatchPlan, SystemBatchPlan } from '@/lib/batch'
import { entryHasActiveRetailSync, type CatalogEntry, type FamilyGroup, type PreviewPreferences, type ProjectSet, type RetailSyncView, type SystemFamilyGroup } from '@/lib/types'
import { cn } from '@/lib/utils'
import type { FamilyDetail } from '../../shared/family-details.ts'

const SAMPLE = 'The quick brown fox jumps over the lazy type.'

const quietButtonClass =
  '!h-7 !rounded-[8px] !border-0 !bg-[var(--detail-control)] !px-2.5 !text-[13px] !font-medium !text-[var(--detail-control-ink)] !shadow-none hover:!bg-[var(--detail-control-hover)] focus-visible:!ring-2 focus-visible:!ring-[var(--tile-ring)] focus-visible:!ring-offset-2 focus-visible:!ring-offset-[var(--background)]'
const primaryButtonClass =
  '!h-7 !rounded-[8px] !border-0 !bg-[var(--detail-primary)] !px-2.5 !text-[13px] !font-medium !text-[var(--detail-primary-ink)] !shadow-none hover:!bg-[var(--detail-primary-hover)] focus-visible:!ring-2 focus-visible:!ring-[var(--tile-ring)] focus-visible:!ring-offset-2 focus-visible:!ring-offset-[var(--background)]'
const dangerButtonClass =
  '!h-7 !rounded-[8px] !border-0 !bg-[var(--detail-danger-fill)] !px-2.5 !text-[13px] !font-medium !text-[var(--detail-danger)] !shadow-none hover:!bg-[var(--detail-danger-fill-hover)] focus-visible:!ring-2 focus-visible:!ring-[var(--tile-ring)] focus-visible:!ring-offset-2 focus-visible:!ring-offset-[var(--background)]'

function detailStatus(entry: CatalogEntry): 'installed' | 'deactivated' | 'idle' {
  if (entry.previewOnly) return 'idle'
  if (entry.status === 'deactivated') return 'deactivated'
  if (entry.status === 'uninstalled' || entry.status === 'source-missing') {
    return entry.installedPath || entry.disabledPath ? 'deactivated' : 'idle'
  }
  return 'installed'
}

async function copySourcePath(path: string) {
  try {
    await navigator.clipboard.writeText(path)
    toast.message('Copied')
  } catch {
    toast.error('Could not copy')
  }
}

export type InspectorPaneTab = 'details' | 'tester' | 'glyphs'

export const INSPECTOR_PANE_TABS: { id: InspectorPaneTab; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'tester', label: 'Tester' },
  { id: 'glyphs', label: 'Glyphs' },
]

export function inspectorPaneTabs(hasGlyphs: boolean): InspectorPaneTab[] {
  return hasGlyphs ? ['details', 'tester', 'glyphs'] : ['details', 'tester']
}

export function Inspector({
  group,
  retail,
  entry,
  statusSummary,
  selectedEntryId,
  onSelectEntry,
  instanceActions,
  systemGroup,
  busy,
  specimen,
  onSpecimenChange,
  projects,
  compareEntry,
  onInstall,
  onInstallAs,
  onReinstall,
  onRepair,
  onUninstall,
  onUninstallFormat,
  onUninstallAndUnlink,
  onUninstallAndRemove,
  onUninstallFromAdobe,
  onDeactivate,
  onActivate,
  onSwitch,
  onFormatSwap,
  onReveal,
  onUninstallSystem,
  onDeactivateSystem,
  onRevealSystem,
  onForget,
  onDeleteFiles,
  onLocateSource,
  onLinkSource,
  onInstallToAdobe,
  adobeAvailable = true,
  onResumeUpdates,
  onRestore,
  onPin,
  onOpenWithPreview,
  onBake,
  multiSelect,
  familyDetail,
  onFamilyRating,
  onFamilyComment,
  pane = 'details',
  onPaneChange,
  tablistId,
  uninstallOnly = false,
}: {
  group: FamilyGroup | null
  retail?: RetailSyncView | null
  entry: CatalogEntry | null
  statusSummary: string | null
  selectedEntryId: string | null
  onSelectEntry: (entryId: string) => void
  instanceActions?: InstanceActions
  systemGroup: SystemFamilyGroup | null
  busy: boolean
  specimen?: PreviewPreferences
  onSpecimenChange?: (next: PreviewPreferences) => void
  projects?: ProjectSet[]
  familyDetail?: FamilyDetail
  onFamilyRating?: (familyKey: string, rating: number | null) => void
  onFamilyComment?: (familyKey: string, comment: string) => void
  compareEntry?: CatalogEntry | null
  onInstall: () => void
  onInstallAs: () => void
  onReinstall: () => void
  onRepair?: () => void
  onUninstall: () => void
  onUninstallFormat?: (format: string) => void
  onUninstallAndUnlink?: () => void
  onUninstallAndRemove?: () => void
  onUninstallFromAdobe?: () => void
  onDeactivate: () => void
  onActivate: () => void
  /** Passed only when a same-format occupying sibling exists (`canSwitchTo`). */
  onSwitch?: () => void
  onFormatSwap?: () => void
  onReveal: (which: 'source' | 'installed') => void
  onUninstallSystem: () => void
  onDeactivateSystem: () => void
  onRevealSystem: () => void
  onForget: () => void
  onDeleteFiles?: () => void
  onLocateSource?: () => void
  onLinkSource?: () => void
  onInstallToAdobe?: () => void
  adobeAvailable?: boolean
  onResumeUpdates?: () => void
  onRestore?: (fingerprint?: string) => void
  onPin?: (fingerprint: string) => void
  onOpenWithPreview?: () => void
  onBake?: (mode: 'reinstall' | 'new-copy', features: string[]) => void
  density?: InspectorDensity
  pane?: InspectorPaneTab
  onPaneChange?: (pane: InspectorPaneTab) => void
  tablistId?: string
  uninstallOnly?: boolean
  multiSelect?: {
    names: string[]
    summary: string
    catalogPlan?: CatalogBatchPlan
    systemPlan?: SystemBatchPlan
    onInstall: () => void
    onActivate: () => void
    onDeactivate: () => void
    onUninstall: () => void
    onUninstallAndUnlink?: () => void
    onUninstallAndRemove?: () => void
    onUninstallFromAdobe?: () => void
    onReinstall: () => void
    onRepair?: () => void
    onForget: () => void
    onDeleteFiles?: () => void
    onDeactivateSystem: () => void
    onUninstallSystem: () => void
  }
}) {
  if (multiSelect && multiSelect.names.length > 1) {
    return (
      <aside className={inspectorShellClass()}>
        <ScrollArea className="overlay-scroll-on-scroll min-h-0 flex-1" overlay>
          <div className="flex flex-col gap-4 p-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight">
            {multiSelect.names.length} selected
          </h2>
          {multiSelect.summary ? (
            <p className="mt-1 text-sm text-muted-foreground">{multiSelect.summary}</p>
          ) : null}
        </div>
        <ul className="max-h-48 space-y-1 overflow-auto text-sm">
          {multiSelect.names.map((name) => (
            <li key={name} className="truncate">
              {name}
            </li>
          ))}
        </ul>
        {multiSelect.systemPlan ? (
          <>
            <SystemBatchButtons
              plan={multiSelect.systemPlan}
              busy={busy}
              onDeactivate={multiSelect.onDeactivateSystem}
              onUninstall={multiSelect.onUninstallSystem}
            />
            {multiSelect.systemPlan.uninstall === 0 && (
              <p className="text-xs text-muted-foreground">
                Protected fonts stay on the Mac. Cuttler can only remove fonts you installed.
              </p>
            )}
          </>
        ) : multiSelect.catalogPlan ? (
          <CatalogBatchButtons
            plan={multiSelect.catalogPlan}
            busy={busy}
            onInstall={multiSelect.onInstall}
            onActivate={multiSelect.onActivate}
            onDeactivate={multiSelect.onDeactivate}
            onUninstall={multiSelect.onUninstall}
            onUninstallAndUnlink={multiSelect.onUninstallAndUnlink}
            onUninstallAndRemove={multiSelect.onUninstallAndRemove}
            onUninstallFromAdobe={multiSelect.onUninstallFromAdobe}
            onReinstall={multiSelect.onReinstall}
            onRepair={multiSelect.onRepair}
            onForget={multiSelect.onForget}
            onDeleteFiles={multiSelect.onDeleteFiles}
          />
        ) : null}
        {compareEntry && entry && specimen && onSpecimenChange ? (
          <SpecimenWorkspace
            entry={entry}
            compareEntry={compareEntry}
            compare="families"
            specimen={specimen}
            onSpecimenChange={onSpecimenChange}
            busy={busy}
            onBake={onBake}
          />
        ) : null}
          </div>
        </ScrollArea>
      </aside>
    )
  }

  if (systemGroup) {
    const face = systemGroup.faces[0]
    return (
      <aside className={inspectorShellClass()}>
        <SystemInspectorBody
          pane={pane}
          onPaneChange={onPaneChange}
          tablistId={tablistId}
          systemGroup={systemGroup}
          face={face}
          busy={busy}
          onRevealSystem={onRevealSystem}
          onDeactivateSystem={onDeactivateSystem}
          onUninstallSystem={onUninstallSystem}
        />
      </aside>
    )
  }

  if (!group || !entry) {
    return (
      <aside className={cn(inspectorShellClass(), 'items-center justify-center p-8 text-sm text-muted-foreground')}>
        Select a family to inspect it.
      </aside>
    )
  }

  const plan = catalogBatchPlan([group], adobeAvailable)
  const mixedFormats = occupyingFormats(group.entries)
  const mixedWarning = mixedFormatWarning(mixedFormats)
  const swap = formatSwap(group.entries)
  const scope = collectionScopeLabel(entry)
  const previewOnly = Boolean(entry.previewOnly)
  const unlinked = entry.sourceAvailability === 'none' || (!entry.sourceAvailability && !entryHasTrackedSource(entry))
  const pinnedFor = (projects ?? []).filter((project) =>
    project.members.some((member) => member.assetId === entry.id && member.pinFingerprint),
  )

  const instances = catalogInstanceRows(group, retail)
  const badgeEntry = familyBadgeEntry(group)
  const formats = uniqueEntryFormats(group.entries)
  const destinations = familyCopyDestinations(group.entries)
  const stateLabel = [displayStateLabel(badgeEntry), statusSummary].filter(Boolean).join(' · ')
  const header = (
    <div className="min-w-0" data-detail-header="">
      <div className="flex items-center gap-2">
        <h2 className="truncate text-2xl font-semibold tracking-tight text-[var(--row-ink)]">{familyNameOf(entry)}</h2>
        {entryHasTrackedSource(entry) ? (
          <button
            type="button"
            aria-label="Show source in Finder"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] text-[var(--row-meta)] hover:bg-[var(--detail-control)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]"
            onClick={() => onReveal('source')}
          >
            <Link2 className="size-4" />
          </button>
        ) : null}
        {hasRetailSyncedSource(group, retail) ? <RetailBadge /> : null}
        {hasRetailSyncedSource(group, retail) && retail?.mode === 'trial' ? <TrialBadge /> : null}
      </div>
      <p className="mt-1 text-[13px] text-[var(--row-meta)]">
        {group.instanceCount} {group.instanceCount === 1 ? 'instance' : 'instances'}
        {` · ${group.isVariable ? 'Variable' : 'Static'}`}
        {` · ${group.entries.length} ${group.entries.length === 1 ? 'file' : 'files'}`}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-[var(--row-ink)]">
        <span className="inline-flex items-center gap-1.5">
          <RowStatusDot state={detailStatus(badgeEntry)} />
          <span>{stateLabel}</span>
        </span>
        {formats.length > 0 ? (
          <span className="text-[var(--row-meta)]">{formats.map((format) => format.toUpperCase()).join(' · ')}</span>
        ) : null}
        <DestinationIcons macos={destinations.macos} adobe={destinations.adobe} className="text-[var(--row-meta)]" />
        <DuplicateCopyBadges entries={group.entries} />
        {mixedWarning ? (
          <span
            className="text-[var(--detail-danger)]"
            title="OpenType and TrueType copies of this family are installed. Uninstall one format."
          >
            {mixedWarning}
          </span>
        ) : null}
      </div>
    </div>
  )
  const notices = (
    <>
      <SourceStateCopy entry={entry} />
      {scope && <p className="text-[13px] text-[var(--row-meta)]">{scope}</p>}
      {pinnedFor.length > 0 && (
        <p className="text-[13px] text-[var(--row-meta)]">
          Pinned for {pinnedFor.map((project) => project.name).join(', ')}
        </p>
      )}
    </>
  )
  const meta = (
    <dl className="space-y-2 text-[13px]">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="shrink-0 text-[var(--row-meta)]">Source</dt>
        <dd className="flex min-w-0 items-center justify-end gap-1.5">
          <span className="truncate text-right font-medium text-[var(--row-ink)]" title={entry.sourcePath}>
            {entry.sourcePath}
          </span>
          {entry.sourcePath ? (
            <button
              type="button"
              aria-label="Copy source path"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-[var(--row-meta)] hover:bg-[var(--detail-control)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)]"
              onClick={() => void copySourcePath(entry.sourcePath)}
            >
              <Copy className="size-3.5" />
            </button>
          ) : null}
          {entryHasActiveRetailSync(entry, retail) ? (
            <RetailBadge className="bg-transparent shadow-none" />
          ) : null}
        </dd>
      </div>
      {(
        [
          ['Modified', formatRelativeTime(entry.sourceMtimeMs)],
          ['Size', formatBytes(entry.sourceSize)],
          ['Format', entry.format.toUpperCase()],
          ['State', displayStateLabel(entry)],
        ] as const
      ).map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="text-[var(--row-meta)]">{label}</dt>
          <dd className="min-w-0 truncate text-right font-medium text-[var(--row-ink)]">{value}</dd>
        </div>
      ))}
    </dl>
  )
  const files = (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 className="text-[13px] font-medium text-[var(--row-ink)]">Instances</h3>
        <span className="text-[12px] text-[var(--row-meta)]">
          {instances.length} {instances.length === 1 ? 'style' : 'styles'}
        </span>
      </div>
      <InstanceList
        rows={instances}
        selectedEntryId={selectedEntryId}
        onSelectEntry={onSelectEntry}
        instanceActions={instanceActions}
      />
    </div>
  )
  const specimenBlock =
    specimen && onSpecimenChange ? (
      <SpecimenWorkspace
        entry={entry}
        specimen={specimen}
        onSpecimenChange={onSpecimenChange}
        compareEntry={compareEntry}
        size="large"
        busy={busy}
        onBake={onBake}
      />
    ) : null
  const versions = (
    <VersionsSection
      entry={entry}
      onRestore={onRestore}
      onPin={onPin}
      onResumeUpdates={onResumeUpdates}
    />
  )
  const uninstallExtras = ([
    plan.adobeUninstall > 0 && onUninstallFromAdobe
      ? {
          key: 'uninstall-adobe',
          label: 'Uninstall from Adobe folder',
          icon: <AdobeLogo className="size-4 shrink-0" />,
          onSelect: onUninstallFromAdobe,
        }
      : null,
    ...(onUninstallFormat && mixedFormats.length >= 2
      ? mixedFormats.map((format, index) => ({
          key: `uninstall-format-${format}`,
          label: format.toUpperCase(),
          icon: <CircleMinus className="size-4 shrink-0" />,
          onSelect: () => onUninstallFormat(format),
          separatorBefore: index === 0 && plan.adobeUninstall > 0 && Boolean(onUninstallFromAdobe),
        }))
      : []),
    plan.uninstallAndRemove > 0 && onUninstallAndRemove
      ? {
          key: 'uninstall-and-delete',
          label: 'Uninstall and delete sources',
          onSelect: onUninstallAndRemove,
          separatorBefore:
            Boolean(onUninstallFormat && mixedFormats.length >= 2) ||
            (plan.adobeUninstall > 0 && Boolean(onUninstallFromAdobe)),
        }
      : null,
    onDeleteFiles && plan.deleteFiles > 0
      ? {
          key: 'delete-sources',
          label: deleteSourcesLabel(plan.deleteFiles, false),
          onSelect: onDeleteFiles,
          separatorBefore:
            (Boolean(onUninstallFormat && mixedFormats.length >= 2) ||
              (plan.adobeUninstall > 0 && Boolean(onUninstallFromAdobe))) &&
            !(plan.uninstallAndRemove > 0 && onUninstallAndRemove),
        }
      : null,
  ] as Array<SplitUninstallExtra | null>).filter(
    (item): item is SplitUninstallExtra => Boolean(item),
  )
  const actions = uninstallOnly ? (
      <div className="flex min-w-0 max-w-full flex-wrap justify-end gap-1.5">
        <Button size="sm" variant="destructive" className={dangerButtonClass} disabled={busy} onClick={onUninstall}>
          <CircleMinus /> Uninstall
        </Button>
      </div>
  ) : (
      <div className="flex min-w-0 max-w-full flex-wrap justify-end gap-1.5">
        {previewOnly ? (
          <>
            <Button size="sm" variant="outline" className={quietButtonClass} onClick={onOpenWithPreview}>
              Open specimen
            </Button>
            {needsLocateSource(entry) && onLocateSource && (
              <Button size="sm" variant="outline" className={quietButtonClass} onClick={onLocateSource}>
                Locate source…
              </Button>
            )}
            <Button size="sm" variant="outline" className={quietButtonClass} disabled={busy} onClick={onForget}>
              <ListX /> {forgetSourcesLabel(1, false)}
            </Button>
          </>
        ) : entry.status === 'source-missing' ? (
          <>
            {onLocateSource && (
              <Button size="sm" className={primaryButtonClass} onClick={onLocateSource}>
                Locate source…
              </Button>
            )}
            <Button size="sm" variant="destructive" className={dangerButtonClass} disabled={busy} onClick={onForget}>
              <ListX /> {forgetSourcesLabel(1, false)}
            </Button>
          </>
        ) : (
          <>
            {plan.reinstall > 0 && (
              <Button
                size="sm"
                variant="accent"
                className={primaryButtonClass}
                disabled={busy}
                onClick={onReinstall}
              >
                <RefreshCw /> Install update
              </Button>
            )}
            {plan.repair > 0 && onRepair && (
              <Button size="sm" variant="outline" className={quietButtonClass} disabled={busy} onClick={onRepair}>
                <RefreshCw /> Reinstall installed version
              </Button>
            )}
            {plan.install > 0 && (
              <SplitInstallButton
                busy={busy}
                appearance="quiet"
                label={plan.installMissing ? 'Install missing styles' : 'Install'}
                extras={[
                  {
                    key: 'install-as',
                    label: 'Install as…',
                    onSelect: onInstallAs,
                  },
                ]}
                onInstall={onInstall}
              />
            )}
            {plan.activate > 0 && (
              <Button size="sm" className={primaryButtonClass} disabled={busy} onClick={onActivate}>
                <Power /> {activateActionLabel(plan)}
              </Button>
            )}
            {swap && onFormatSwap ? (
              <Button size="sm" className={quietButtonClass} disabled={busy} onClick={onFormatSwap}>
                <ArrowLeftRight /> {formatSwapLabel(swap)}
              </Button>
            ) : null}
            {plan.adobeInstall > 0 && onInstallToAdobe ? (
              <Button size="sm" variant="outline" className={quietButtonClass} disabled={busy} onClick={onInstallToAdobe}>
                <AdobeLogo className="size-3.5" /> Install to Adobe folder
              </Button>
            ) : null}
            {onSwitch && (
              <Button size="sm" className={quietButtonClass} disabled={busy} onClick={onSwitch}>
                <ArrowLeftRight /> Switch
              </Button>
            )}
            {plan.deactivate > 0 && (
              <Button size="sm" variant="outline" className={quietButtonClass} disabled={busy} onClick={onDeactivate}>
                <PowerOff /> {deactivateActionLabel(plan)}
              </Button>
            )}
            {plan.uninstall > 0 && (
              <SplitUninstallButton
                busy={busy}
                appearance="quiet"
                uninstallLabel="Uninstall"
                extras={uninstallExtras}
                onUninstall={onUninstall}
              />
            )}
            {plan.uninstallAndUnlink > 0 && onUninstallAndUnlink ? (
              <Button size="sm" variant="destructive" className={dangerButtonClass} disabled={busy} onClick={onUninstallAndUnlink}>
                <Unlink /> Uninstall and unlink
              </Button>
            ) : null}
            {plan.uninstall === 0 && plan.uninstallAndRemove > 0 && onUninstallAndRemove ? (
              <Button size="sm" variant="destructive" className={dangerButtonClass} disabled={busy} onClick={onUninstallAndRemove}>
                <Trash2 /> Uninstall and delete sources
              </Button>
            ) : null}
            {plan.forget > 0 && (
              <Button size="sm" variant="outline" className={quietButtonClass} disabled={busy} onClick={onForget}>
                <ListX /> {forgetSourcesLabel(plan.forget, false)}
              </Button>
            )}
            {plan.uninstall === 0 && onDeleteFiles && plan.deleteFiles > 0 && (
              <Button size="sm" variant="destructive" className={dangerButtonClass} disabled={busy} onClick={onDeleteFiles}>
                <Trash2 /> {deleteSourcesLabel(plan.deleteFiles, false)}
              </Button>
            )}
            {unlinked && onLinkSource && (
              <Button size="sm" variant="outline" className={quietButtonClass} onClick={onLinkSource}>
                <Link2 /> Link source…
              </Button>
            )}
            {needsLocateSource(entry) && !unlinked && onLocateSource && (
              <Button size="sm" variant="outline" className={quietButtonClass} onClick={onLocateSource}>
                Locate source…
              </Button>
            )}
          </>
        )}
        <DropdownActionButton
          appearance="quiet"
          label="Show in Finder"
          items={[
            hasManagedInstall(entry)
              ? {
                  key: 'installed',
                  label: 'Installed fonts',
                  onSelect: () => onReveal('installed'),
                }
              : null,
            entryHasTrackedSource(entry)
              ? {
                  key: 'source',
                  label: 'Source fonts',
                  onSelect: () => onReveal('source'),
                }
              : null,
          ].filter((item): item is { key: string; label: string; onSelect: () => void } => Boolean(item))}
        />
      </div>
  )

  return (
    <aside className={inspectorShellClass()}>
      <InspectorLayout
        familyKey={group.key}
        header={header}
        actions={actions}
        pane={pane}
        onPaneChange={onPaneChange}
        tablistId={tablistId}
        details={
          <div className="flex flex-col gap-5">
            {notices}
            {specimen && onSpecimenChange ? (
              <DetailSpecimen
                entry={entry}
                text={specimen.text || SAMPLE}
                onOpenTester={onPaneChange ? () => onPaneChange('tester') : undefined}
              />
            ) : null}
            <div className="grid min-w-0 items-start gap-8 @min-[36rem]:grid-cols-[minmax(0,1fr)_minmax(0,240px)]">
              <div className="min-w-0">{files}</div>
              <section className="min-w-0">
                <h3 className="mb-3 text-[13px] font-medium text-[var(--row-ink)]">Information</h3>
                {meta}
                {onFamilyRating && onFamilyComment ? (
                  <div className="mt-5">
                    <FamilyDetailsEditor
                      familyKey={group.key}
                      detail={familyDetail}
                      onRating={onFamilyRating}
                      onComment={onFamilyComment}
                    />
                  </div>
                ) : null}
              </section>
            </div>
            {versions}
          </div>
        }
        tester={specimenBlock}
        glyphs={<GlyphGrid entry={entry} />}
      />
    </aside>
  )
}

function inspectorShellClass() {
  return 'flex h-full min-h-0 w-full flex-col overflow-hidden'
}

export function InspectorTabList({
  tabs,
  value,
  onChange,
  tablistId,
}: {
  tabs: InspectorPaneTab[]
  value: InspectorPaneTab
  onChange: (tab: InspectorPaneTab) => void
  tablistId: string
}) {
  const refs = useRef<Partial<Record<InspectorPaneTab, HTMLButtonElement | null>>>({})

  function move(event: KeyboardEvent<HTMLButtonElement>, delta: number) {
    event.preventDefault()
    const index = tabs.indexOf(value)
    const next = tabs[(index + delta + tabs.length) % tabs.length]
    onChange(next)
    queueMicrotask(() => refs.current[next]?.focus())
  }

  return (
    <div
      role="tablist"
      aria-label="Inspector sections"
      className="flex w-fit items-center rounded-[8px] bg-[var(--segment-track)] p-[2px]"
    >
      {tabs.map((id) => {
        const active = value === id
        const label = INSPECTOR_PANE_TABS.find((item) => item.id === id)?.label ?? id
        return (
          <button
            key={id}
            ref={(node) => {
              refs.current[id] = node
            }}
            type="button"
            role="tab"
            id={`${tablistId}-${id}`}
            aria-selected={active}
            aria-controls={`${tablistId}-panel`}
            tabIndex={active ? 0 : -1}
            className={cn(
              'h-7 rounded-[6px] px-2.5 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]',
              active
                ? 'bg-[var(--segment-pill)] font-medium text-[var(--segment-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[var(--segment-muted)]',
            )}
            onClick={() => onChange(id)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') move(event, 1)
              if (event.key === 'ArrowLeft') move(event, -1)
            }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

function InspectorLayout({
  familyKey,
  header,
  actions,
  details,
  tester,
  glyphs,
  pane = 'details',
  onPaneChange,
  tablistId: tablistIdProp,
}: {
  familyKey: string
  header: ReactNode
  actions?: ReactNode
  details: ReactNode
  tester: ReactNode
  glyphs?: ReactNode
  pane?: InspectorPaneTab
  onPaneChange?: (pane: InspectorPaneTab) => void
  tablistId?: string
}) {
  const generatedId = useId()
  const tablistId = tablistIdProp ?? generatedId
  const familyKeyRef = useRef(familyKey)

  useEffect(() => {
    if (familyKeyRef.current === familyKey) return
    familyKeyRef.current = familyKey
    onPaneChange?.('details')
  }, [familyKey, onPaneChange])

  useEffect(() => {
    if (pane === 'glyphs' && !glyphs) onPaneChange?.('details')
  }, [pane, glyphs, onPaneChange])

  const panel = pane === 'details' ? details : pane === 'tester' ? tester : glyphs
  const glyphsTab = pane === 'glyphs'

  return (
    <div className="detail-pane flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--background)]">
      <div className="flex min-w-0 shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-3 pb-4">
        {header}
        {actions}
      </div>
      <div
        id={`${tablistId}-panel`}
        role="tabpanel"
        tabIndex={-1}
        className="min-h-0 flex-1 overflow-hidden focus-visible:outline-none"
      >
        {glyphsTab ? (
          <div className="flex h-full min-h-0 flex-col">{panel}</div>
        ) : pane === 'tester' ? (
          <div className="flex h-full min-h-0 min-w-0 flex-col px-5 pb-5">{panel}</div>
        ) : (
          <ScrollArea className="overlay-scroll-on-scroll h-full" overlay>
            <div className="@container min-w-0 px-5 pb-5">{panel}</div>
          </ScrollArea>
        )}
      </div>
    </div>
  )
}

function SystemInspectorBody({
  pane,
  onPaneChange,
  tablistId,
  systemGroup,
  face,
  busy,
  onRevealSystem,
  onDeactivateSystem,
  onUninstallSystem,
}: {
  pane?: InspectorPaneTab
  onPaneChange?: (pane: InspectorPaneTab) => void
  tablistId?: string
  systemGroup: SystemFamilyGroup
  face: SystemFamilyGroup['faces'][number] | undefined
  busy: boolean
  onRevealSystem: () => void
  onDeactivateSystem: () => void
  onUninstallSystem: () => void
}) {
  const instances = useMemo(() => systemInstanceRows(systemGroup), [systemGroup])
  const previewFamily = face ? systemFontFamily(face.path) : ''
  const {
    ready: previewReady,
    failed: previewFailed,
    retry: retryPreview,
  } = usePreviewFontStatus(previewFamily, face?.weight ?? 400, Boolean(face?.italic))
  const deactivated = systemGroup.faces.length > 0 && systemGroup.faces.every((item) => item.deactivated)
  const header = (
    <div className="min-w-0" data-detail-header="">
      <h2 className="truncate text-2xl font-semibold tracking-tight text-[var(--row-ink)]">{systemGroup.familyName}</h2>
      <p className="mt-1 text-[13px] text-[var(--row-meta)]">
        {systemGroup.instanceCount} {systemGroup.instanceCount === 1 ? 'instance' : 'instances'}
        {` · ${systemGroup.isVariable ? 'Variable' : 'Static'}`}
        {systemGroup.protected ? ' · system font' : ''}
      </p>
      <div className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--row-ink)]">
        <RowStatusDot state={deactivated ? 'deactivated' : 'installed'} />
        <span>{deactivated ? 'Deactivated' : 'Installed'}</span>
        {face?.format ? <span className="text-[var(--row-meta)]">{face.format.toUpperCase()}</span> : null}
      </div>
    </div>
  )
  const preview = (
    <div className="font-preview relative min-h-[16rem] text-5xl leading-tight text-[var(--row-ink)]">
      {!previewFamily || (!previewReady && !previewFailed) ? (
        <div className="flex min-h-[13rem] items-center justify-center" role="status" aria-label="Loading preview">
          <Loader2 className="size-6 animate-spin text-muted-foreground/70 motion-reduce:animate-none" />
        </div>
      ) : previewFailed ? (
        <div className="flex min-h-[13rem] items-center justify-center">
          <PreviewLoadError onRetry={retryPreview} />
        </div>
      ) : (
        <div style={{ fontFamily: `"${previewFamily}"` }}>{SAMPLE}</div>
      )}
    </div>
  )
  const secondary = (
    <>
      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 className="text-[13px] font-medium text-[var(--row-ink)]">Instances</h3>
          <span className="text-[12px] text-[var(--row-meta)]">
            {instances.length} {instances.length === 1 ? 'style' : 'styles'}
          </span>
        </div>
        <InstanceList rows={instances} />
      </div>
      <p className="break-all text-[12px] text-[var(--row-meta)]">{face?.path}</p>
    </>
  )
  const actions = (
    <div className="flex min-w-0 max-w-full flex-wrap justify-end gap-1.5">
      <Button variant="outline" size="sm" className={quietButtonClass} onClick={onRevealSystem}>
        <FolderOpen /> Show in Finder
      </Button>
      <Button
        variant="outline"
        size="sm"
        className={quietButtonClass}
        disabled={!systemGroup.writable || busy}
        onClick={onDeactivateSystem}
      >
        <PowerOff /> Deactivate
      </Button>
      <Button
        variant="destructive"
        size="sm"
        className={dangerButtonClass}
        disabled={!systemGroup.writable || busy}
        onClick={onUninstallSystem}
      >
        <CircleMinus /> Uninstall
      </Button>
    </div>
  )
  return (
    <InspectorLayout
      familyKey={systemGroup.key}
      header={header}
      actions={actions}
      pane={pane}
      onPaneChange={onPaneChange}
      tablistId={tablistId}
      details={
        <div className="flex flex-col gap-5">
          {!systemGroup.writable && (
            <p className="text-[13px] text-[var(--row-meta)]">
              Protected fonts stay on the Mac. Cuttler can only remove fonts you installed.
            </p>
          )}
          {face ? (
            <DetailSpecimen
              family={previewFamily}
              weight={face.weight ?? 400}
              italic={Boolean(face.italic)}
              caption={`${face.styleName || 'Regular'} · ${face.format || 'font'} · system`.toUpperCase()}
              text={SAMPLE}
              onOpenTester={onPaneChange ? () => onPaneChange('tester') : undefined}
            />
          ) : null}
          {secondary}
        </div>
      }
      tester={preview}
    />
  )
}

function SourceStateCopy({ entry }: { entry: CatalogEntry }) {
  if (entry.previewOnly) {
    return (
      <p className="text-[13px] text-[var(--row-meta)]">
        Web font · Preview only. It can be compared here, but it cannot be installed on this Mac.
      </p>
    )
  }
  if (entry.updateHold === 'restore') {
    return (
      <p className="text-[13px] text-[var(--detail-warn)]">
        Updates paused after restore. The source can still show as an available update.
      </p>
    )
  }
  if (entry.updateHold === 'relink-review' || entry.status === 'outdated') {
    return (
      <p className="text-[13px] text-[var(--detail-warn)]">
        A different source revision is available. Install update when you have reviewed it.
      </p>
    )
  }
  if (entry.sourceAvailability === 'offline') {
    return (
      <p className="text-[13px] text-[var(--row-meta)]">
        The source drive is offline. Cuttler will not treat this as a deleted file.
      </p>
    )
  }
  if (entry.sourceAvailability === 'unreadable') {
    return (
      <p className="text-[13px] text-[var(--detail-danger)]">
        The source is unreadable. Check permissions, then refresh or locate it again.
      </p>
    )
  }
  if (entry.sourceAvailability === 'missing' || entry.status === 'source-missing') {
    return <p className="text-[13px] text-[var(--detail-danger)]">Source missing.</p>
  }
  return null
}

function DetailSpecimen({
  entry,
  family,
  weight = 400,
  italic = false,
  caption,
  text,
  onOpenTester,
}: {
  entry?: CatalogEntry
  family?: string
  weight?: number
  italic?: boolean
  caption?: string
  text: string
  onOpenTester?: () => void
}) {
  const resolvedFamily =
    family ??
    (entry ? catalogFontFamily(entry.id, hasManagedInstall(entry) ? 'installed' : 'source') : '')
  const styleName = entry?.faces[0]?.styleName || 'Regular'
  const which = entry?.previewOnly ? 'Preview' : entry && hasManagedInstall(entry) ? 'Installed' : 'Source'
  const line =
    caption ??
    (entry ? `${styleName} · ${entry.format} · ${which}`.toUpperCase() : '')
  const previewAvailable = entry ? entryHasPreviewFile(entry) : Boolean(resolvedFamily)
  const { ready, failed, retry } = usePreviewFontStatus(
    resolvedFamily,
    entry?.faces[0]?.weight ?? weight,
    entry ? Boolean(entry.faces[0]?.italic) : italic,
    previewAvailable,
  )
  return (
    <div data-detail-specimen="" className="-mx-5 min-w-0 border-y border-[var(--row-hairline)] px-5 py-4">
      <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 break-words text-[11px] font-medium tracking-[0.04em] text-[var(--row-meta)] uppercase">{line}</p>
        {onOpenTester ? (
          <button
            type="button"
            data-open-tester=""
            className="inline-flex shrink-0 items-center gap-1.5 text-[13px] text-[var(--row-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tile-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]"
            onClick={onOpenTester}
          >
            Open in Tester
            {SPECIMEN_SHORTCUT_KEY ? (
              <kbd className="inline-flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-[var(--detail-control)] px-1 text-[10px] font-medium text-[var(--detail-control-ink)]">
                {SPECIMEN_SHORTCUT_KEY.toUpperCase()}
              </kbd>
            ) : null}
          </button>
        ) : null}
      </div>
      <div className="relative min-h-12">
        {failed ? (
          <PreviewLoadError onRetry={retry} />
        ) : !ready ? (
          <div className="flex min-h-12 items-center" role="status" aria-label="Loading preview">
            <Loader2 className="size-5 animate-spin text-[var(--row-meta)] motion-reduce:animate-none" />
          </div>
        ) : (
          <div
            className="break-words text-[40px] leading-tight text-[var(--row-ink)]"
            style={{ fontFamily: `"${resolvedFamily}"` }}
          >
            {text.split('\n')[0]}
          </div>
        )}
      </div>
    </div>
  )
}

function VersionsSection({
  entry,
  onRestore,
  onPin,
  onResumeUpdates,
}: {
  entry: CatalogEntry
  onRestore?: (fingerprint?: string) => void
  onPin?: (fingerprint: string) => void
  onResumeUpdates?: () => void
}) {
  const [revisions, setRevisions] = useState<
    Array<{ fingerprint: string; current: boolean; previous: boolean }>
  >([])

  useEffect(() => {
    let cancelled = false
    void api
      .revisions(entry.id)
      .then((result) => {
        if (!cancelled) setRevisions(result.revisions)
      })
      .catch(() => {
        if (!cancelled) setRevisions([])
      })
    return () => {
      cancelled = true
    }
  }, [entry.id, entry.updatedAt, entry.previousRevisionId, entry.installedFingerprint])

  if (revisions.length === 0 && !entry.updateHold) return null

  return (
    <div className="space-y-2">
      <h3 className="text-[13px] font-medium text-[var(--row-ink)]">Versions</h3>
      <ul className="space-y-1 text-xs">
        {revisions.map((revision) => (
          <li key={revision.fingerprint} className="flex items-center justify-between gap-2">
            <span className="truncate font-mono" title={revision.fingerprint}>
              {revision.fingerprint.slice(0, 12)}
              {revision.current ? ' · current' : ''}
              {revision.previous ? ' · previous' : ''}
            </span>
            <span className="flex gap-1">
              {!revision.current && onRestore && (
                <Button size="sm" variant="outline" className={quietButtonClass} onClick={() => onRestore(revision.fingerprint)}>
                  Restore
                </Button>
              )}
              {onPin && (
                <Button size="sm" variant="ghost" className={quietButtonClass} onClick={() => onPin(revision.fingerprint)}>
                  Pin
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {entry.updateHold === 'restore' && onResumeUpdates && (
        <Button size="sm" variant="outline" className={quietButtonClass} onClick={onResumeUpdates}>
          Resume updates
        </Button>
      )}
    </div>
  )
}
