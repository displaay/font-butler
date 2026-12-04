import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AdobeLogo, TrialBadge } from '@/components/Badges'
import {
  ALargeSmall,
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleOff,
  Ellipsis,
  Copy,
  FileText,
  FileType,
  Folder,
  FolderMinus,
  FolderOpen,
  Laptop,
  Link2,
  List,
  Filter,
  Heart,
  Import,
  Monitor,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Building2,
  Settings,
  SlidersHorizontal,
  Type,
  Unlink,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  activityCountVisible,
  readShowTotals,
  setShowTotal,
  watchShowTotalId,
  writeShowTotals,
} from '@/lib/showTotals'
import type { LibraryFilter, ProjectSet, SavedLibraryFilter, WatchFolder } from '@/lib/types'
import { folderAvailabilityLabel } from '@/lib/folders'
import {
  canDropOnProject,
  readFontButlerEntries,
  readProjectSort,
  sortProjects,
  writeProjectSort,
  type ProjectSortMode,
} from '@/lib/projects'
import { savedFilterMatches } from '@/lib/savedFilters'
import { hasInsetTrafficLights } from '@/lib/desktop'
import {
  appUpdateBadgeLabel,
  appUpdateBadgeText,
  appUpdateClickIgnored,
  openAppUpdateUrl,
  type AppUpdateInstallPhase,
  shouldShowUpdatesTab,
} from '@/lib/app-update'
import { anchoredMenuCoords, type MenuCoords } from '@/lib/menuPosition'
import { cn } from '@/lib/utils'
import { SidebarResizeHandle } from '@/components/SidebarResizeHandle'
import { useSidebarResize } from '@/components/useSidebarResize'
import { watchFolderLabel, RETAIL_LIBRARY_FILTER, RETAIL_LIBRARY_LABEL, TEST_INSTALL_FILTER, TEST_INSTALL_LABEL } from '@/lib/watchFolders'
import { isSmartProject } from '../../shared/smart-projects.ts'
import type { FamilyTag, FamilyTagAssignment } from '../../shared/family-tags.ts'
import { EditFiltersDialog } from '@/components/EditFiltersDialog'
import { FamilyTagMenuItems } from '@/components/FamilyTags'
import { LibrarySearch } from '@/components/LibrarySearch'
import {
  FONT_CLASSIFICATION_LABELS,
  FONT_CLASSIFICATIONS,
} from '../../shared/font-classification.ts'
import {
  LIBRARY_FILTER_GROUPS_KEY,
  LIBRARY_FILTER_GROUP_LABELS,
  defaultLibraryFilterGroups,
  moveVisibleLibraryFilterGroup,
  readLibraryFilterGroups,
  withoutGroupFilters,
  type LibraryFilterGroupId,
  type LibraryFilterGroupPref,
} from '../../shared/library-filter-groups.ts'
import type { SearchToken } from '../../shared/library-search.ts'

export type Tab = 'library' | 'system' | 'updates' | 'activity'

const LIBRARY_FILTER_GROUPS: {
  id: LibraryFilterGroupId
  heading: string
  filters: {
    id: LibraryFilter
    label: string
    icon: ComponentType<{ className?: string }>
  }[]
}[] = [
  {
    id: 'status',
    heading: 'Status',
    filters: [
      { id: 'installed', label: 'Installed', icon: CircleCheck },
      { id: 'deactivated', label: 'Deactivated', icon: PowerOff },
      { id: 'uninstalled', label: 'Not installed', icon: CircleOff },
    ],
  },
  {
    id: 'type',
    heading: 'Type',
    filters: [
      { id: 'vf', label: 'VF', icon: SlidersHorizontal },
      { id: 'static', label: 'Static', icon: ALargeSmall },
    ],
  },
  {
    id: 'source',
    heading: 'Source',
    filters: [
      { id: 'source', label: 'Source', icon: Link2 },
      { id: 'no-source', label: 'No source', icon: Unlink },
    ],
  },
  {
    id: 'destination',
    heading: 'Destination',
    filters: [
      { id: 'computer', label: 'Computer', icon: Monitor },
      { id: 'adobe', label: 'Adobe', icon: AdobeLogo },
      { id: 'no-destination', label: 'None', icon: Ban },
    ],
  },
  {
    id: 'format',
    heading: 'Format',
    filters: [
      { id: 'otf', label: 'OTF', icon: FileType },
      { id: 'ttf', label: 'TTF', icon: FileType },
    ],
  },
]

const TABS: { id: Tab; label: string; icon: typeof Type }[] = [
  { id: 'library', label: 'Fonts', icon: Type },
  { id: 'system', label: 'On this Mac', icon: Laptop },
  { id: 'activity', label: 'Activity', icon: List },
  { id: 'updates', label: 'Updates', icon: RefreshCw },
]

function foundryFilterRows(
  counts: Record<string, number>,
  selected: readonly string[],
): { id: string; label: string }[] {
  const names = new Set<string>()
  for (const [key, count] of Object.entries(counts)) {
    if (key.startsWith('foundry:') && count > 0) names.add(key.slice('foundry:'.length))
  }
  for (const id of selected) {
    if (id.startsWith('foundry:')) names.add(id.slice('foundry:'.length))
  }
  return [...names]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ id: `foundry:${name}`, label: name }))
}

function navButtonClass(active: boolean, extra?: string) {
  return cn(
    'h-8 min-w-0 max-w-full justify-start text-left font-normal text-muted-foreground hover:bg-black/[0.05] dark:hover:bg-white/[0.08] [&_svg]:shrink-0',
    active && 'bg-black/[0.05] font-medium text-foreground dark:bg-white/[0.08]',
    extra,
  )
}

export function LibraryFiltersPanel({
  libraryFilters,
  libraryFilterCounts,
  onLibraryFiltersChange,
  filterGroupsOpen,
  onFilterGroupsOpenChange,
  filtersPanelOpen,
  onFiltersPanelOpenChange,
  onCreateSavedFilter,
  hasActiveLibraryCriteria = false,
}: {
  libraryFilters: LibraryFilter[]
  libraryFilterCounts: Record<string, number>
  onLibraryFiltersChange: (value: LibraryFilter[]) => void
  filterGroupsOpen: Record<string, boolean>
  onFilterGroupsOpenChange: (value: Record<string, boolean>) => void
  filtersPanelOpen: boolean
  onFiltersPanelOpenChange: (value: boolean) => void
  onCreateSavedFilter?: () => void
  hasActiveLibraryCriteria?: boolean
}) {
  const [filterGroups, setFilterGroups] = useState<LibraryFilterGroupPref[]>(() =>
    readLibraryFilterGroups(localStorage),
  )
  const [editFiltersOpen, setEditFiltersOpen] = useState(false)
  const showClear = libraryFilters.length > 0
  const showSave = Boolean(onCreateSavedFilter && hasActiveLibraryCriteria)

  function persistFilterGroups(next: LibraryFilterGroupPref[]) {
    const newlyHidden = next.filter((group) => {
      if (group.visible) return false
      return filterGroups.some((item) => item.id === group.id && item.visible)
    })
    setFilterGroups(next)
    localStorage.setItem(LIBRARY_FILTER_GROUPS_KEY, JSON.stringify(next))
    if (newlyHidden.length === 0) return
    const cleared = newlyHidden.reduce(
      (filters, group) => withoutGroupFilters(filters, group.id),
      libraryFilters,
    )
    if (cleared.length !== libraryFilters.length) onLibraryFiltersChange(cleared)
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-0.5 md:mt-2 md:border-t md:pt-2">
      <div className="group/library-filters flex w-full min-h-6 items-center gap-0.5 px-1 pt-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1 px-1 text-left"
          aria-expanded={filtersPanelOpen}
          aria-label={filtersPanelOpen ? 'Hide filters' : 'Show filters'}
          onClick={() => onFiltersPanelOpenChange(!filtersPanelOpen)}
        >
          <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            Filters
          </span>
          {filtersPanelOpen ? (
            <ChevronDown className="size-3 opacity-0 transition-opacity group-hover/library-filters:opacity-70" />
          ) : (
            <ChevronRight className="size-3 opacity-0 transition-opacity group-hover/library-filters:opacity-70" />
          )}
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            size="default"
            variant="ghost"
            className={navButtonClass(
              false,
              cn('h-6 w-auto shrink-0 gap-1 px-1.5', !showClear && 'pointer-events-none invisible'),
            )}
            tabIndex={showClear ? 0 : -1}
            aria-hidden={!showClear}
            onClick={() => {
              if (showClear) onLibraryFiltersChange([])
            }}
          >
            <X className="size-3 opacity-70" />
            <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
              Clear
            </span>
          </Button>
          {onCreateSavedFilter ? (
            <Button
              type="button"
              size="default"
              variant="ghost"
              className={navButtonClass(
                false,
                cn('h-6 w-auto shrink-0 gap-1 px-1.5', !showSave && 'pointer-events-none invisible'),
              )}
              aria-label="Save current filter"
              tabIndex={showSave ? 0 : -1}
              aria-hidden={!showSave}
              onClick={(event) => {
                if (!showSave) return
                onCreateSavedFilter()
                event.currentTarget.blur()
              }}
            >
              <Heart className="size-3 opacity-70" />
              <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                Save
              </span>
            </Button>
          ) : null}
        </div>
      </div>
      {filtersPanelOpen ? (
        <>
          <LibraryFilterGroups
            groups={filterGroups}
            libraryFilters={libraryFilters}
            libraryFilterCounts={libraryFilterCounts}
            onLibraryFiltersChange={onLibraryFiltersChange}
            filterGroupsOpen={filterGroupsOpen}
            onFilterGroupsOpenChange={onFilterGroupsOpenChange}
            onReorder={persistFilterGroups}
          />
          <Button
            type="button"
            size="default"
            variant="ghost"
            className={navButtonClass(false, 'w-full')}
            onClick={() => setEditFiltersOpen(true)}
          >
            <SlidersHorizontal className="size-3.5 opacity-70" />
            <span className="min-w-0 truncate">Edit filters</span>
          </Button>
          <EditFiltersDialog
            open={editFiltersOpen}
            groups={filterGroups}
            onClose={() => setEditFiltersOpen(false)}
            onChange={persistFilterGroups}
          />
        </>
      ) : null}
    </div>
  )
}

export function LibraryFilterGroups({
  groups = defaultLibraryFilterGroups(),
  libraryFilters,
  libraryFilterCounts,
  onLibraryFiltersChange,
  filterGroupsOpen,
  onFilterGroupsOpenChange,
  onReorder,
}: {
  groups?: LibraryFilterGroupPref[]
  libraryFilters: LibraryFilter[]
  libraryFilterCounts: Record<string, number>
  onLibraryFiltersChange: (value: LibraryFilter[]) => void
  filterGroupsOpen: Record<string, boolean>
  onFilterGroupsOpenChange: (value: Record<string, boolean>) => void
  onReorder?: (groups: LibraryFilterGroupPref[]) => void
}) {
  const [draggingId, setDraggingId] = useState<LibraryFilterGroupId | null>(null)
  const [dropHint, setDropHint] = useState<{
    id: LibraryFilterGroupId
    placement: 'before' | 'after'
  } | null>(null)
  const draggingRef = useRef<LibraryFilterGroupId | null>(null)
  const suppressClickRef = useRef(false)

  function clearDrag() {
    draggingRef.current = null
    setDraggingId(null)
    setDropHint(null)
  }

  useEffect(() => {
    if (!draggingId) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      clearDrag()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [draggingId])

  function toggleFilter(id: LibraryFilter) {
    onLibraryFiltersChange(
      libraryFilters.includes(id)
        ? libraryFilters.filter((item) => item !== id)
        : [...libraryFilters, id],
    )
  }

  function commitMove(fromId: string, toId: string, placement: 'before' | 'after') {
    if (!onReorder) return
    const next = moveVisibleLibraryFilterGroup(groups, fromId, toId, placement)
    if (next === groups) return
    onReorder(next)
  }

  function reorderWithKeyboard(id: LibraryFilterGroupId, key: 'ArrowUp' | 'ArrowDown') {
    const visible = groups.filter((group) => group.visible)
    const index = visible.findIndex((group) => group.id === id)
    const neighbor = key === 'ArrowUp' ? visible[index - 1] : visible[index + 1]
    if (!neighbor) return
    commitMove(id, neighbor.id, key === 'ArrowUp' ? 'before' : 'after')
  }

  function placementFor(event: { clientY: number; currentTarget: HTMLElement }): 'before' | 'after' {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
  }

  const visibleGroups = groups.filter((group) => group.visible)
  const foundryRows = foundryFilterRows(libraryFilterCounts, libraryFilters)
  const canReorder = Boolean(onReorder)

  return (
    <div className="flex w-full min-w-0 flex-wrap gap-3 md:flex-col md:gap-2">
      {visibleGroups.map((pref) => {
        const defined = LIBRARY_FILTER_GROUPS.find((group) => group.id === pref.id)
        const headingText = defined?.heading ?? LIBRARY_FILTER_GROUP_LABELS[pref.id]
        const groupOpen = filterGroupsOpen[headingText] ?? true
        const heading = headingText.toLowerCase()
        const rows = defined
          ? defined.filters.map((filter) => ({
              id: filter.id,
              label: filter.label,
              icon: filter.icon,
            }))
          : pref.id === 'classification'
            ? FONT_CLASSIFICATIONS.map((id) => ({
                id: `classification:${id}` as LibraryFilter,
                label: FONT_CLASSIFICATION_LABELS[id],
                icon: Type,
              }))
            : foundryRows.map((row) => ({
                id: row.id as LibraryFilter,
                label: row.label,
                icon: Building2,
              }))
        const hint = dropHint?.id === pref.id ? dropHint.placement : null
        return (
          <div
            key={pref.id}
            data-filter-group={pref.id}
            data-dragging={draggingId === pref.id ? 'true' : undefined}
            data-drop-line={hint ?? undefined}
            className={cn(
              'relative flex w-full min-w-0 flex-col gap-0.5',
              draggingId === pref.id && 'opacity-60',
            )}
            onDragOver={(event) => {
              const from = draggingRef.current
              if (!from || !canReorder) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              if (from === pref.id) {
                setDropHint((current) => (current?.id === pref.id ? null : current))
                return
              }
              const placement = placementFor(event)
              setDropHint((current) =>
                current?.id === pref.id && current.placement === placement
                  ? current
                  : { id: pref.id, placement },
              )
            }}
            onDragLeave={(event) => {
              const next = event.relatedTarget
              if (next instanceof Node && event.currentTarget.contains(next)) return
              setDropHint((current) => (current?.id === pref.id ? null : current))
            }}
            onDrop={(event) => {
              const from = draggingRef.current
              if (!from || !canReorder) return
              event.preventDefault()
              event.stopPropagation()
              commitMove(from, pref.id, placementFor(event))
              clearDrag()
            }}
          >
            {hint ? (
              <span
                aria-hidden
                className={cn(
                  'pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full bg-foreground',
                  hint === 'before' ? 'top-0' : 'bottom-0',
                )}
              />
            ) : null}
            <div className="group/filter-section flex w-full items-center gap-0.5 px-1 pt-1">
              <button
                type="button"
                draggable={canReorder}
                title={canReorder ? `Drag to reorder ${headingText}` : undefined}
                aria-keyshortcuts={canReorder ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-1 px-1 text-left',
                  canReorder && 'cursor-grab active:cursor-grabbing',
                )}
                aria-expanded={groupOpen}
                aria-label={groupOpen ? `Hide ${heading}` : `Show ${heading}`}
                onPointerDown={() => {
                  suppressClickRef.current = false
                }}
                onDragStart={(event) => {
                  if (!canReorder) {
                    event.preventDefault()
                    return
                  }
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', pref.id)
                  draggingRef.current = pref.id
                  suppressClickRef.current = true
                  setDraggingId(pref.id)
                  setDropHint(null)
                }}
                onDragEnd={() => {
                  clearDrag()
                }}
                onKeyDown={(event) => {
                  if (!canReorder || !event.altKey) return
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                  event.preventDefault()
                  reorderWithKeyboard(pref.id, event.key)
                }}
                onClick={() => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false
                    return
                  }
                  onFilterGroupsOpenChange({
                    ...filterGroupsOpen,
                    [headingText]: !groupOpen,
                  })
                }}
              >
                <span className="text-[10px] font-medium capitalize tracking-wide text-muted-foreground">
                  {headingText}
                </span>
                {groupOpen ? (
                  <ChevronDown className="size-3 opacity-0 transition-opacity group-hover/filter-section:opacity-70" />
                ) : (
                  <ChevronRight className="size-3 opacity-0 transition-opacity group-hover/filter-section:opacity-70" />
                )}
              </button>
            </div>
            {groupOpen && pref.id === 'foundry' && rows.length === 0 ? (
              <p className="px-2.5 py-1 text-xs text-muted-foreground">No foundry in the name tables</p>
            ) : null}
            {groupOpen
              ? rows.map((filter) => {
                  const active = libraryFilters.includes(filter.id)
                  const Icon = filter.icon
                  return (
                    <Button
                      key={filter.id}
                      type="button"
                      size="default"
                      variant="ghost"
                      aria-pressed={active}
                      aria-label={`Filter ${filter.label.toLowerCase()}`}
                      className={navButtonClass(active, 'w-full')}
                      onClick={() => toggleFilter(filter.id)}
                    >
                      <Icon className="size-3.5 opacity-70" />
                      <span className="min-w-0 flex-1 truncate text-left">{filter.label}</span>
                      <Badge className="ml-auto shrink-0">{libraryFilterCounts[filter.id] ?? 0}</Badge>
                    </Button>
                  )
                })
              : null}
          </div>
        )
      })}
    </div>
  )
}

export function SidebarItem({
  active,
  icon: Icon,
  label,
  labelBadge,
  count,
  showTotal,
  onShowTotalChange,
  onClick,
  className,
  title,
  badgeTone = 'muted',
  unreadCount = 0,
  lockTotal = false,
  hoverAction,
  onReveal,
  onRemove,
  onOpenWatchFoldersSettings,
  expanded,
  onToggleExpand,
  menuExtra,
}: {
  active: boolean
  icon: ComponentType<{ className?: string }>
  label: string
  /** Rendered right after the label, e.g. the Trial chip on the Displaay item. */
  labelBadge?: ReactNode
  count: number
  showTotal: boolean
  onShowTotalChange: (value: boolean) => void
  onClick: () => void
  className?: string
  title?: string
  badgeTone?: 'muted' | 'warn'
  unreadCount?: number
  lockTotal?: boolean
  hoverAction?: { label: string; onClick: () => void; disabled?: boolean }
  onReveal?: () => void
  onRemove?: () => void
  onOpenWatchFoldersSettings?: () => void
  expanded?: boolean
  onToggleExpand?: () => void
  menuExtra?: ReactNode
}) {
  const showCount = unreadCount > 0 || lockTotal || showTotal
  const button = (
    <Button
      size="default"
      variant="ghost"
      title={title}
      aria-current={active ? 'page' : undefined}
      aria-expanded={onToggleExpand ? expanded : undefined}
      className={navButtonClass(active, cn((onToggleExpand || hoverAction) && 'group', className))}
      onClick={onClick}
    >
      <span
        className="relative -m-1 inline-flex size-6 shrink-0 items-center justify-center"
        aria-hidden={!onToggleExpand}
        aria-label={
          onToggleExpand ? (expanded ? 'Hide watch folders' : 'Show watch folders') : undefined
        }
        onClick={
          onToggleExpand
            ? (event) => {
                event.preventDefault()
                event.stopPropagation()
                onToggleExpand()
              }
            : undefined
        }
        onPointerDown={onToggleExpand ? (event) => event.stopPropagation() : undefined}
      >
        <Icon
          className={cn(
            'size-3.5 opacity-70 transition-opacity',
            onToggleExpand && 'group-hover:opacity-0',
          )}
        />
        {onToggleExpand ? (
          expanded ? (
            <ChevronDown className="pointer-events-none absolute size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
          ) : (
            <ChevronRight className="pointer-events-none absolute size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
          )
        ) : null}
      </span>
      <span className="min-w-0 truncate">{label}</span>
      {labelBadge}
      {showCount || hoverAction ? (
        <span className="ml-auto inline-flex shrink-0 items-center gap-0.5">
          {hoverAction ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label={hoverAction.label}
              title={hoverAction.label}
              className={cn(
                'inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]',
                hoverAction.disabled && 'pointer-events-none',
              )}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (!hoverAction.disabled) hoverAction.onClick()
              }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <RefreshCw className="size-3.5" />
            </span>
          ) : null}
          {unreadCount > 0 ? (
            <Badge tone="accent" aria-label={`${unreadCount} unread`}>
              {unreadCount}
            </Badge>
          ) : lockTotal || showTotal ? (
            <Badge tone={badgeTone}>{count}</Badge>
          ) : null}
        </span>
      ) : null}
    </Button>
  )
  if (lockTotal && !onReveal && !onRemove && !onOpenWatchFoldersSettings && !menuExtra) {
    return button
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{button}</ContextMenuTrigger>
      <ContextMenuContent>
        {onReveal || onRemove || onOpenWatchFoldersSettings ? (
          <>
            {onReveal ? (
              <ContextMenuItem onSelect={onReveal}>
                <FolderOpen /> Show in Finder
              </ContextMenuItem>
            ) : null}
            {onRemove ? (
              <ContextMenuItem onSelect={onRemove}>
                <FolderMinus /> Remove Watch folder
              </ContextMenuItem>
            ) : null}
            {onOpenWatchFoldersSettings ? (
              <ContextMenuItem onSelect={onOpenWatchFoldersSettings}>
                <Settings /> Watch folders settings
              </ContextMenuItem>
            ) : null}
            <ContextMenuSeparator />
          </>
        ) : null}
        {menuExtra}
        <ContextMenuCheckboxItem
          checked={showTotal}
          aria-label="Show total"
          onCheckedChange={onShowTotalChange}
        >
          Show total
        </ContextMenuCheckboxItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

export function Sidebar({
  query,
  onQueryChange,
  searchTokens,
  onSearchTokensChange,
  tab,
  onTabChange,
  watchFolders,
  watchFolderFilter,
  watchFolderCounts,
  onSelectWatchFolder,
  onRevealWatchFolder,
  onRemoveWatchFolder,
  folders,
  projects,
  projectFilter,
  onSelectProject,
  onActivateProject,
  onDeactivateProject,
  onRenameProject,
  onAddFontsToProject,
  onDropFilesOnProject,
  onRemoveProject,
  onCreateProject,
  onOpenDocument,
  onImportLibrary,
  projectMembershipCounts,
  onEditSmartProject,
  onSnapshotProject,
  tagDefinitions,
  tagAssignments,
  watchFolderFamilyKeys,
  projectFamilyKeys,
  onSetFamilyTag,
  onCreateFamilyTag,
  onEditFamilyTag,
  onDeleteFamilyTag,
  savedFilters,
  onSelectSavedFilter,
  onCreateSavedFilter,
  onRenameSavedFilter,
  onRemoveSavedFilter,
  libraryFilters,
  libraryFilterCounts,
  onLibraryFiltersChange,
  duplicatesCount,
  onOpenDuplicates,
  counts,
  activityUnread = 0,
  hasAppUpdate = false,
  hasFontUpdates = false,
  searching = false,
  retailPending = 0,
  retailSyncing = false,
  retailEnabled = false,
  retailBusy = false,
  retailCount = 0,
  retailTrial = false,
  testInstallCount = 0,
  onSyncRetail,
  onReinstallAllUpdates,
  onOpenSettings,
  onOpenWatchFoldersSettings,
  appUpdateVersion = null,
  appUpdateInstall = null,
  appUpdateCheckFailed = false,
  appUpdateManualUrl = null,
  appUpdateManualAssetKnown = false,
  onInstallAppUpdate,
}: {
  query: string
  onQueryChange: (value: string) => void
  searchTokens?: SearchToken[]
  onSearchTokensChange?: (tokens: SearchToken[]) => void
  tab: Tab
  onTabChange: (tab: Tab) => void
  watchFolders: string[]
  watchFolderFilter: string | null
  watchFolderCounts: Record<string, number>
  onSelectWatchFolder: (folder: string | null) => void
  onRevealWatchFolder: (folder: string) => void
  onRemoveWatchFolder: (folder: string) => void
  folders?: WatchFolder[]
  projects?: ProjectSet[]
  projectFilter?: string | null
  onSelectProject?: (id: string | null) => void
  onActivateProject?: (id: string) => void
  onDeactivateProject?: (id: string) => void
  onRenameProject?: (id: string, name: string) => void
  onAddFontsToProject?: (id: string, entryIds: string[]) => void
  onDropFilesOnProject?: (id: string, dataTransfer: DataTransfer) => void
  onRemoveProject?: (id: string) => void
  onCreateProject?: () => void
  onOpenDocument?: () => void
  onImportLibrary?: () => void
  /** Live counts. Smart projects ignore the stored member list. */
  projectMembershipCounts?: Record<string, number>
  onEditSmartProject?: (id: string) => void
  onSnapshotProject?: (id: string) => void
  tagDefinitions?: readonly FamilyTag[]
  tagAssignments?: readonly FamilyTagAssignment[]
  watchFolderFamilyKeys?: Record<string, string[]>
  projectFamilyKeys?: Record<string, string[]>
  onSetFamilyTag?: (familyKeys: string[], tagId: string, present: boolean) => void
  onCreateFamilyTag?: (familyKeys: string[]) => void
  onEditFamilyTag?: (tagId: string) => void
  onDeleteFamilyTag?: (tagId: string) => void
  savedFilters?: SavedLibraryFilter[]
  onSelectSavedFilter?: (filter: SavedLibraryFilter) => void
  onCreateSavedFilter?: () => void
  onRenameSavedFilter?: (id: string, name: string) => void
  onRemoveSavedFilter?: (id: string) => void
  libraryFilters: LibraryFilter[]
  libraryFilterCounts: Record<string, number>
  onLibraryFiltersChange: (value: LibraryFilter[]) => void
  duplicatesCount?: number
  onOpenDuplicates?: () => void
  counts: { library: number; system: number; updates: number; activity?: number }
  activityUnread?: number
  hasAppUpdate?: boolean
  hasFontUpdates?: boolean
  searching?: boolean
  /** Remaining retail families (live during a sync). */
  retailPending?: number
  /** True while a retail download is in flight, even if remaining is already 0. */
  retailSyncing?: boolean
  retailEnabled?: boolean
  retailBusy?: boolean
  retailCount?: number
  /** The collection came from the built-in trial token. */
  retailTrial?: boolean
  testInstallCount?: number
  onSyncRetail?: () => void
  onReinstallAllUpdates?: () => void
  onOpenSettings: () => void
  onOpenWatchFoldersSettings?: () => void
  appUpdateVersion?: string | null
  appUpdateInstall?: { phase?: AppUpdateInstallPhase; percent?: number; error?: string } | null
  /** A check failed and there is no release to install. */
  appUpdateCheckFailed?: boolean
  /** Disk image when known, otherwise the latest release page. */
  appUpdateManualUrl?: string | null
  appUpdateManualAssetKnown?: boolean
  onInstallAppUpdate?: () => void
}) {
  const sidebarResize = useSidebarResize()
  const searchTags = useMemo(
    () => (tagDefinitions ?? []).map((tag) => ({ id: tag.id, name: tag.name })),
    [tagDefinitions],
  )
  const searchFoundries = useMemo(
    () => foundryFilterRows(libraryFilterCounts, libraryFilters).map((row) => row.label),
    [libraryFilterCounts, libraryFilters],
  )
  const insetTrafficLights = hasInsetTrafficLights()
  const [fontsOpen, setFontsOpen] = useState(true)
  const [projectsOpen, setProjectsOpen] = useState(true)
  const [projectSort, setProjectSort] = useState<ProjectSortMode>(readProjectSort)
  const [projectSortOpen, setProjectSortOpen] = useState(false)
  const [showTotals, setShowTotals] = useState(readShowTotals)
  const sortedProjects = useMemo(
    () => sortProjects(projects ?? [], projectSort),
    [projects, projectSort],
  )
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const renameInputRef = useRef<HTMLInputElement>(null)
  const skipRenameCommitRef = useRef(false)
  const renameSessionRef = useRef<{ id: string; original: string } | null>(null)
  const [savedFiltersOpen, setSavedFiltersOpen] = useState(true)
  const [filtersPanelOpen, setFiltersPanelOpen] = useState(true)
  const [filterGroupsOpen, setFilterGroupsOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(LIBRARY_FILTER_GROUPS.map((group) => [group.heading, true])),
  )
  const [editingFilterId, setEditingFilterId] = useState<string | null>(null)
  const [filterRenameValue, setFilterRenameValue] = useState('')
  const filterRenameInputRef = useRef<HTMLInputElement>(null)
  const skipFilterRenameCommitRef = useRef(false)
  const filterRenameSessionRef = useRef<{ id: string; original: string } | null>(null)
  const deselectTimerRef = useRef<number | null>(null)
  const currentCriteria = {
    query,
    libraryFilters,
    watchFolder: watchFolderFilter,
  }
  const hasSavedFilters = (savedFilters?.length ?? 0) > 0
  const hasActiveLibraryCriteria =
    currentCriteria.query.trim().length > 0 ||
    currentCriteria.libraryFilters.length > 0 ||
    Boolean(currentCriteria.watchFolder)
  const showSavedFilters = tab === 'library' && hasSavedFilters
  const hasWatchChildren = watchFolders.length > 0 || retailEnabled || testInstallCount > 0
  const fontsActive = tab === 'library' && !watchFolderFilter

  useEffect(() => {
    if (!editingProjectId) return
    const timer = window.setTimeout(() => {
      renameInputRef.current?.focus()
      renameInputRef.current?.select()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [editingProjectId])

  useEffect(() => {
    if (editingProjectId && !(projects ?? []).some((item) => item.id === editingProjectId)) {
      setEditingProjectId(null)
    }
  }, [editingProjectId, projects])

  useEffect(() => {
    if (!editingFilterId) return
    const timer = window.setTimeout(() => {
      filterRenameInputRef.current?.focus()
      filterRenameInputRef.current?.select()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [editingFilterId])

  useEffect(() => {
    if (editingFilterId && !(savedFilters ?? []).some((item) => item.id === editingFilterId)) {
      setEditingFilterId(null)
    }
  }, [editingFilterId, savedFilters])

  function clearDeselectTimer() {
    if (deselectTimerRef.current == null) return
    window.clearTimeout(deselectTimerRef.current)
    deselectTimerRef.current = null
  }

  function startRename(project: ProjectSet) {
    skipRenameCommitRef.current = false
    clearDeselectTimer()
    renameSessionRef.current = { id: project.id, original: project.name }
    setRenameValue(project.name)
    setEditingProjectId(project.id)
  }

  function cancelRename() {
    skipRenameCommitRef.current = true
    renameSessionRef.current = null
    setEditingProjectId(null)
  }

  function commitRename() {
    if (skipRenameCommitRef.current) {
      skipRenameCommitRef.current = false
      renameSessionRef.current = null
      return
    }
    const session = renameSessionRef.current
    if (!session) return
    renameSessionRef.current = null
    const next = renameValue.trim() || 'Untitled project'
    setEditingProjectId(null)
    if (session.original === next) return
    onRenameProject?.(session.id, next)
  }

  function startFilterRename(filter: SavedLibraryFilter) {
    skipFilterRenameCommitRef.current = false
    filterRenameSessionRef.current = { id: filter.id, original: filter.name }
    setFilterRenameValue(filter.name)
    setEditingFilterId(filter.id)
  }

  function cancelFilterRename() {
    skipFilterRenameCommitRef.current = true
    filterRenameSessionRef.current = null
    setEditingFilterId(null)
  }

  function commitFilterRename() {
    if (skipFilterRenameCommitRef.current) {
      skipFilterRenameCommitRef.current = false
      filterRenameSessionRef.current = null
      return
    }
    const session = filterRenameSessionRef.current
    if (!session) return
    filterRenameSessionRef.current = null
    const next = filterRenameValue.trim() || 'Untitled filter'
    setEditingFilterId(null)
    if (session.original === next) return
    onRenameSavedFilter?.(session.id, next)
  }

  function changeShowTotal(id: string, value: boolean) {
    const next = setShowTotal(showTotals, id, value)
    setShowTotals(next)
    writeShowTotals(next)
  }

  function addTagMenu(familyKeys: string[]) {
    if (!tagDefinitions || !tagAssignments || !onSetFamilyTag || !onCreateFamilyTag) return null
    return (
      <>
        <FamilyTagMenuItems
          definitions={tagDefinitions}
          assignments={tagAssignments}
          familyKeys={familyKeys}
          addOnly
          onSet={(tagId, present) => onSetFamilyTag(familyKeys, tagId, present)}
          onCreate={() => onCreateFamilyTag(familyKeys)}
          onEdit={onEditFamilyTag}
          onDelete={onDeleteFamilyTag}
        />
        <ContextMenuSeparator />
      </>
    )
  }

  return (
    <aside
      className="sidebar-column relative flex h-auto w-full min-w-0 shrink-0 flex-col overflow-visible border-b bg-sidebar text-sidebar-foreground md:h-full md:max-h-full md:border-r md:border-b-0"
      style={{ '--sidebar-width': `${sidebarResize.width}px` } as CSSProperties}
    >
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-x-hidden">
      {insetTrafficLights ? (
        <div className="app-region-drag hidden h-10 shrink-0 md:block" aria-hidden />
      ) : null}
      <div className="flex flex-col gap-3 px-3 pt-3 pb-2">
        <LibrarySearch
          text={query}
          tokens={searchTokens ?? []}
          onTextChange={onQueryChange}
          onTokensChange={onSearchTokensChange ?? (() => {})}
          tags={searchTags}
          foundries={searchFoundries}
          libraryFilters={libraryFilters}
          onLibraryFiltersChange={onLibraryFiltersChange}
        />
      </div>
      <ScrollArea className="overlay-scroll-hover min-h-0 w-full min-w-0 max-w-full flex-1" overlay>
        <nav className="flex min-w-0 max-w-full flex-row flex-wrap gap-0.5 px-3 pb-2 md:flex-col md:flex-nowrap">
        {TABS.filter(
          (item) =>
            item.id !== 'updates' ||
            shouldShowUpdatesTab(counts.updates, retailPending) ||
            retailSyncing ||
            (searching && hasFontUpdates),
        ).map((item) => {
          if (item.id === 'library') {
            return (
              <div key={item.id} className="flex w-full flex-col gap-0.5">
                <SidebarItem
                  active={fontsActive}
                  icon={item.icon}
                  label={item.label}
                  count={counts.library}
                  showTotal={searching || Boolean(showTotals.library)}
                  onShowTotalChange={(value) => changeShowTotal('library', value)}
                  onClick={() => onSelectWatchFolder(null)}
                  className="w-full"
                  expanded={fontsOpen}
                  onToggleExpand={
                    hasWatchChildren ? () => setFontsOpen((value) => !value) : undefined
                  }
                />
                {fontsOpen &&
                  watchFolders.map((folder) => {
                    const id = watchShowTotalId(folder)
                    return (
                      <SidebarItem
                        key={folder}
                        active={tab === 'library' && watchFolderFilter === folder}
                        icon={Folder}
                        label={watchFolderLabel(folder, watchFolders)}
                        count={watchFolderCounts[folder] ?? 0}
                        showTotal={Boolean(showTotals[id])}
                        onShowTotalChange={(value) => changeShowTotal(id, value)}
                        onClick={() => onSelectWatchFolder(folder)}
                        className="w-full pl-7"
                        title={
                          folders?.find((item) => item.root === folder)
                            ? `${folder} · ${folderAvailabilityLabel(folders.find((item) => item.root === folder)!)}`
                            : folder
                        }
                        onReveal={() => onRevealWatchFolder(folder)}
                        onRemove={() => onRemoveWatchFolder(folder)}
                        menuExtra={addTagMenu(watchFolderFamilyKeys?.[folder] ?? [])}
                      />
                    )
                  })}
                {fontsOpen && retailEnabled ? (
                  <SidebarItem
                    key={RETAIL_LIBRARY_FILTER}
                    active={tab === 'library' && watchFolderFilter === RETAIL_LIBRARY_FILTER}
                    icon={Folder}
                    label={RETAIL_LIBRARY_LABEL}
                    labelBadge={retailTrial ? <TrialBadge /> : undefined}
                    count={retailCount}
                    showTotal={Boolean(showTotals[watchShowTotalId(RETAIL_LIBRARY_FILTER)])}
                    onShowTotalChange={(value) =>
                      changeShowTotal(watchShowTotalId(RETAIL_LIBRARY_FILTER), value)
                    }
                    onClick={() => onSelectWatchFolder(RETAIL_LIBRARY_FILTER)}
                    className="w-full pl-7"
                    title={RETAIL_LIBRARY_LABEL}
                    hoverAction={
                      onSyncRetail
                        ? {
                            label: 'Sync All',
                            onClick: onSyncRetail,
                            disabled: retailBusy,
                          }
                        : undefined
                    }
                    onOpenWatchFoldersSettings={onOpenWatchFoldersSettings}
                  />
                ) : null}
                {fontsOpen && testInstallCount > 0 ? (
                  <SidebarItem
                    key={TEST_INSTALL_FILTER}
                    active={tab === 'library' && watchFolderFilter === TEST_INSTALL_FILTER}
                    icon={Folder}
                    label={TEST_INSTALL_LABEL}
                    count={testInstallCount}
                    showTotal={Boolean(showTotals[watchShowTotalId(TEST_INSTALL_FILTER)])}
                    onShowTotalChange={(value) =>
                      changeShowTotal(watchShowTotalId(TEST_INSTALL_FILTER), value)
                    }
                    onClick={() => onSelectWatchFolder(TEST_INSTALL_FILTER)}
                    className="w-full pl-7"
                    title="Fonts temporarily installed by Displaay Font Builder or Glyphs"
                  />
                ) : null}
              </div>
            )
          }
          return (
            <SidebarItem
              key={item.id}
              active={tab === item.id}
              icon={item.icon}
              label={item.label}
              count={
                item.id === 'system'
                  ? counts.system
                  : item.id === 'activity'
                    ? counts.activity ?? 0
                    : item.id === 'updates'
                      ? counts.updates + (searching ? 0 : retailPending)
                      : counts.updates
              }
              showTotal={
                item.id === 'activity'
                  ? activityCountVisible(Boolean(showTotals.activity), searching)
                  : item.id === 'updates' || searching || Boolean(showTotals[item.id])
              }
              lockTotal={item.id === 'updates'}
              onShowTotalChange={(value) => changeShowTotal(item.id, value)}
              onClick={() => onTabChange(item.id)}
              className="flex-1 md:flex-none"
              badgeTone={item.id === 'updates' ? 'warn' : 'muted'}
              hoverAction={
                item.id === 'updates' && counts.updates > 0 && onReinstallAllUpdates
                  ? {
                      label: counts.updates === 1 ? 'Reinstall update' : 'Reinstall all updates',
                      onClick: onReinstallAllUpdates,
                    }
                  : undefined
              }
              title={
                item.id === 'activity' && activityUnread > 0
                  ? `${activityUnread} unread`
                  : item.id === 'updates' && retailPending > 0
                    ? `${retailPending} retail ${retailPending === 1 ? 'font has' : 'fonts have'} a newer version`
                    : undefined
              }
            />
          )
        })}
        {(onCreateProject || (projects && projects.length > 0)) && (
          <div className="flex w-full min-w-0 flex-col gap-0.5 md:mt-2 md:border-t md:pt-2">
            <div className="group/projects flex w-full items-center gap-0.5 px-1 pt-1">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1 px-1 text-left"
                aria-expanded={projectsOpen}
                aria-label={projectsOpen ? 'Hide projects' : 'Show projects'}
                onClick={() => setProjectsOpen((value) => !value)}
              >
                <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  Projects
                </span>
                {projectsOpen ? (
                  <ChevronDown className="size-3 opacity-0 transition-opacity group-hover/projects:opacity-70" />
                ) : (
                  <ChevronRight className="size-3 opacity-0 transition-opacity group-hover/projects:opacity-70" />
                )}
              </button>
              <div
                className={cn(
                  'flex items-center text-muted-foreground md:transition-opacity',
                  projectSortOpen
                    ? 'md:opacity-100'
                    : 'md:opacity-0 md:group-hover/projects:opacity-100',
                )}
              >
                <ProjectSortMenu
                  value={projectSort}
                  open={projectSortOpen}
                  onOpenChange={setProjectSortOpen}
                  onChange={(next) => {
                    setProjectSort(next)
                    writeProjectSort(next)
                  }}
                />
                {onOpenDocument ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-6 text-muted-foreground"
                    aria-label="Open document"
                    title="Open a PDF, IDML, InDesign, Illustrator, Photoshop, Word, or PowerPoint document"
                    onClick={(event) => {
                      onOpenDocument()
                      event.currentTarget.blur()
                    }}
                  >
                    <FileText />
                  </Button>
                ) : null}
                {onImportLibrary ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-6 text-muted-foreground"
                    aria-label="Import library organisation"
                    title="Import Font Book collections or report a FontExplorer X file"
                    onClick={(event) => {
                      onImportLibrary()
                      event.currentTarget.blur()
                    }}
                  >
                    <Import />
                  </Button>
                ) : null}
                {onCreateProject ? (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-6 text-muted-foreground"
                    aria-label="Create new project"
                    onClick={(event) => {
                      onCreateProject()
                      event.currentTarget.blur()
                    }}
                  >
                    <Plus />
                  </Button>
                ) : null}
              </div>
            </div>
            {projectsOpen ? (
              <>
            {sortedProjects.map((project) => {
              const editing = editingProjectId === project.id
              const smart = isSmartProject(project)
              const memberCount = projectMembershipCounts?.[project.id] ?? project.members.length
              const rowClassName = navButtonClass(
                projectFilter === project.id,
                cn('w-full', dropTargetId === project.id && 'bg-muted text-foreground'),
              )
              const nameField = editing ? (
                <input
                  ref={renameInputRef}
                  value={renameValue}
                  aria-label="Project name"
                  className="min-w-0 flex-1 bg-transparent px-0 text-[13px] font-normal outline-none"
                  onChange={(event) => setRenameValue(event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onDoubleClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.stopPropagation()
                      commitRename()
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      event.stopPropagation()
                      cancelRename()
                    }
                  }}
                  onBlur={commitRename}
                />
              ) : (
                <span
                  className="min-w-0 truncate"
                  onDoubleClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    startRename(project)
                  }}
                >
                  {project.desiredActive ? `${project.name} · active` : project.name}
                </span>
              )
              const rowBody = (
                <>
                  {smart ? (
                    <Filter className="size-3.5 opacity-70" />
                  ) : (
                    <Folder className="size-3.5 opacity-70" />
                  )}
                  {nameField}
                  <Badge className="ml-auto shrink-0">{memberCount}</Badge>
                </>
              )
              return (
              <ContextMenu key={project.id}>
                <ContextMenuTrigger asChild>
                  {editing ? (
                    <div
                      className={cn(
                        'inline-flex items-center justify-start gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px]',
                        rowClassName,
                      )}
                      role="group"
                      aria-label="Rename project"
                    >
                      {rowBody}
                    </div>
                  ) : (
                  <Button
                    type="button"
                    size="default"
                    variant="ghost"
                    aria-current={projectFilter === project.id ? 'page' : undefined}
                    className={rowClassName}
                    title={smart ? 'Smart project' : undefined}
                    onClick={(event) => {
                      if (event.detail > 1) return
                      if (projectFilter === project.id) {
                        clearDeselectTimer()
                        deselectTimerRef.current = window.setTimeout(() => {
                          deselectTimerRef.current = null
                          onSelectProject?.(project.id)
                        }, 280)
                        return
                      }
                      onSelectProject?.(project.id)
                    }}
                    onDoubleClick={(event) => {
                      event.preventDefault()
                      startRename(project)
                    }}
                    onDragEnter={(event) => {
                      if (smart || !canDropOnProject(event.dataTransfer)) return
                      event.preventDefault()
                      event.stopPropagation()
                      setDropTargetId(project.id)
                    }}
                    onDragOver={(event) => {
                      if (smart || !canDropOnProject(event.dataTransfer)) return
                      event.preventDefault()
                      event.stopPropagation()
                      event.dataTransfer.dropEffect = 'copy'
                      setDropTargetId(project.id)
                    }}
                    onDragLeave={(event) => {
                      if (smart) return
                      if (event.currentTarget.contains(event.relatedTarget as Node)) return
                      setDropTargetId((current) => (current === project.id ? null : current))
                    }}
                    onDrop={(event) => {
                      if (smart || !canDropOnProject(event.dataTransfer)) return
                      event.preventDefault()
                      event.stopPropagation()
                      setDropTargetId(null)
                      const ids = readFontButlerEntries(event.dataTransfer)
                      if (ids.length > 0) {
                        onAddFontsToProject?.(project.id, ids)
                        return
                      }
                      onDropFilesOnProject?.(project.id, event.dataTransfer)
                    }}
                  >
                    {rowBody}
                  </Button>
                  )}
                </ContextMenuTrigger>
                <ContextMenuContent>
                  {addTagMenu(projectFamilyKeys?.[project.id] ?? [])}
                  {smart ? (
                    <>
                      <ContextMenuItem onSelect={() => onEditSmartProject?.(project.id)}>
                        <Filter /> Edit rules
                      </ContextMenuItem>
                      <ContextMenuItem onSelect={() => onSnapshotProject?.(project.id)}>
                        <Copy /> Save snapshot as manual project
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                    </>
                  ) : null}
                  <ContextMenuItem
                    onSelect={() => {
                      window.setTimeout(() => startRename(project), 0)
                    }}
                  >
                    <Pencil /> Rename project
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onSelect={() => onActivateProject?.(project.id)}>
                    <Power /> Activate project
                  </ContextMenuItem>
                  <ContextMenuItem onSelect={() => onDeactivateProject?.(project.id)}>
                    <PowerOff /> Release project
                  </ContextMenuItem>
                  {onRemoveProject ? (
                    <>
                      <ContextMenuSeparator />
                      <ContextMenuItem onSelect={() => onRemoveProject(project.id)}>
                        <FolderMinus /> Remove project
                      </ContextMenuItem>
                    </>
                  ) : null}
                </ContextMenuContent>
              </ContextMenu>
              )
            })}
              </>
            ) : null}
          </div>
        )}
        {showSavedFilters && (
          <div className="flex w-full min-w-0 flex-col gap-0.5 md:mt-2 md:border-t md:pt-2">
            <div className="group/filters flex w-full items-center gap-0.5 px-1 pt-1">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-1 px-1 text-left"
                aria-expanded={savedFiltersOpen}
                aria-label={savedFiltersOpen ? 'Hide saved filters' : 'Show saved filters'}
                onClick={() => setSavedFiltersOpen((value) => !value)}
              >
                <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  Saved filters
                </span>
                {savedFiltersOpen ? (
                  <ChevronDown className="size-3 opacity-0 transition-opacity group-hover/filters:opacity-70" />
                ) : (
                  <ChevronRight className="size-3 opacity-0 transition-opacity group-hover/filters:opacity-70" />
                )}
              </button>
            </div>
            {savedFiltersOpen
              ? (savedFilters ?? []).map((filter) => {
                  const editing = editingFilterId === filter.id
                  const active =
                    tab === 'library' && savedFilterMatches(filter, currentCriteria)
                  const nameField = editing ? (
                    <input
                      ref={filterRenameInputRef}
                      value={filterRenameValue}
                      aria-label="Saved filter name"
                      className="min-w-0 flex-1 bg-transparent px-0 text-[13px] font-normal outline-none"
                      onChange={(event) => setFilterRenameValue(event.target.value)}
                      onClick={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                      onDoubleClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          event.stopPropagation()
                          commitFilterRename()
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          event.stopPropagation()
                          cancelFilterRename()
                        }
                      }}
                      onBlur={commitFilterRename}
                    />
                  ) : (
                    <span
                      className="min-w-0 truncate"
                      onDoubleClick={(event) => {
                        event.preventDefault()
                        event.stopPropagation()
                        startFilterRename(filter)
                      }}
                    >
                      {filter.name}
                    </span>
                  )
                  const rowBody = (
                    <>
                      <Filter className="size-3.5 opacity-70" />
                      {nameField}
                    </>
                  )
                  return (
                    <ContextMenu key={filter.id}>
                      <ContextMenuTrigger asChild>
                        {editing ? (
                          <div
                            className={cn(
                              'inline-flex items-center justify-start gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px]',
                              navButtonClass(active, 'w-full'),
                            )}
                            role="group"
                            aria-label="Rename saved filter"
                          >
                            {rowBody}
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="default"
                            variant="ghost"
                            aria-current={active ? 'page' : undefined}
                            className={navButtonClass(active, 'w-full')}
                            onClick={(event) => {
                              if (event.detail > 1) return
                              onSelectSavedFilter?.(filter)
                            }}
                            onDoubleClick={(event) => {
                              event.preventDefault()
                              startFilterRename(filter)
                            }}
                          >
                            {rowBody}
                          </Button>
                        )}
                      </ContextMenuTrigger>
                      <ContextMenuContent>
                        <ContextMenuItem
                          onSelect={() => {
                            window.setTimeout(() => startFilterRename(filter), 0)
                          }}
                        >
                          <Pencil /> Rename filter
                        </ContextMenuItem>
                        {onRemoveSavedFilter ? (
                          <>
                            <ContextMenuSeparator />
                            <ContextMenuItem onSelect={() => onRemoveSavedFilter(filter.id)}>
                              <FolderMinus /> Remove saved filter
                            </ContextMenuItem>
                          </>
                        ) : null}
                      </ContextMenuContent>
                    </ContextMenu>
                  )
                })
              : null}
          </div>
        )}
        {tab === 'library' && (duplicatesCount ?? 0) > 0 && onOpenDuplicates ? (
          <div className="flex w-full min-w-0 flex-col gap-0.5 md:mt-2 md:border-t md:pt-2">
            <Button
              type="button"
              size="default"
              variant="ghost"
              className={navButtonClass(false, 'w-full text-amber-800 dark:text-amber-200')}
              onClick={onOpenDuplicates}
            >
              <Copy className="size-3.5 opacity-70" />
              <span className="min-w-0 truncate">Duplicates</span>
              <Badge className="ml-auto shrink-0 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                {duplicatesCount}
              </Badge>
            </Button>
          </div>
        ) : null}
        {tab === 'library' ? (
          <LibraryFiltersPanel
            libraryFilters={libraryFilters}
            libraryFilterCounts={libraryFilterCounts}
            onLibraryFiltersChange={onLibraryFiltersChange}
            filterGroupsOpen={filterGroupsOpen}
            onFilterGroupsOpenChange={setFilterGroupsOpen}
            filtersPanelOpen={filtersPanelOpen}
            onFiltersPanelOpenChange={setFiltersPanelOpen}
            onCreateSavedFilter={onCreateSavedFilter}
            hasActiveLibraryCriteria={hasActiveLibraryCriteria}
          />
        ) : null}
      </nav>
      </ScrollArea>
      <div className="min-w-0 border-t px-3 py-2">
        <div className="group/settings relative">
          <Button
            variant="ghost"
            className={navButtonClass(
              false,
              'w-full group-hover/settings:bg-black/[0.05] dark:group-hover/settings:bg-white/[0.08]',
            )}
            title={
              hasAppUpdate ? 'App update available' : appUpdateCheckFailed ? 'Update check failed.' : undefined
            }
            onClick={onOpenSettings}
          >
            <Settings className="size-3.5 opacity-70" />
            <span className="min-w-0 truncate">Settings</span>
            {hasAppUpdate ? (
              <span
                aria-hidden="true"
                className="ml-auto inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase invisible"
              >
                {appUpdateBadgeText(appUpdateInstall?.phase, appUpdateInstall?.percent)}
              </span>
            ) : appUpdateCheckFailed ? (
              <span
                aria-hidden="true"
                className="ml-auto inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase invisible"
              >
                Failed
              </span>
            ) : null}
          </Button>
          {hasAppUpdate ? (
            <button
              type="button"
              className={cn(
                'absolute top-1/2 right-2.5 z-10 -translate-y-1/2',
                'inline-flex cursor-pointer items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                appUpdateInstall?.phase === 'error'
                  ? 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400'
                  : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
              )}
              aria-label={appUpdateBadgeLabel(appUpdateVersion || 'the new version', appUpdateInstall?.phase)}
              aria-busy={appUpdateClickIgnored(appUpdateInstall?.phase) || undefined}
              title={appUpdateInstall?.phase === 'error' ? appUpdateInstall.error : undefined}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (appUpdateClickIgnored(appUpdateInstall?.phase)) return
                onInstallAppUpdate?.()
              }}
            >
              {appUpdateBadgeText(appUpdateInstall?.phase, appUpdateInstall?.percent)}
            </button>
          ) : null}
          {!hasAppUpdate && appUpdateCheckFailed && appUpdateManualUrl ? (
            <a
              href={appUpdateManualUrl}
              data-app-update-download={appUpdateManualUrl}
              className={cn(
                'absolute top-1/2 right-2.5 z-10 -translate-y-1/2',
                'inline-flex cursor-pointer items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
              )}
              aria-label={
                appUpdateManualAssetKnown
                  ? 'Update check failed. Download the disk image.'
                  : 'Update check failed. Open the latest release.'
              }
              title="Update check failed."
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                void openAppUpdateUrl(appUpdateManualUrl)
              }}
            >
              Failed
            </a>
          ) : null}
        </div>
      </div>
      </div>
      <SidebarResizeHandle
        width={sidebarResize.width}
        dragging={sidebarResize.dragging}
        min={sidebarResize.bounds.min}
        max={sidebarResize.bounds.max}
        onPointerDown={sidebarResize.onPointerDown}
        onDoubleClick={sidebarResize.reset}
        onKeyDown={sidebarResize.onKeyDown}
      />
    </aside>
  )
}

export function ProjectSortMenu({
  value,
  open,
  onOpenChange,
  onChange,
}: {
  value: ProjectSortMode
  open: boolean
  onOpenChange: (open: boolean) => void
  onChange: (value: ProjectSortMode) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [coords, setCoords] = useState<MenuCoords | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    function place() {
      const trigger = rootRef.current?.getBoundingClientRect()
      if (!trigger) return
      const menu = menuRef.current?.getBoundingClientRect()
      const next = anchoredMenuCoords(
        trigger,
        { width: menu?.width || 176, height: menu?.height || 72 },
        'down',
        'end',
      )
      setCoords((current) =>
        current && current.top === next.top && current.left === next.left ? current : next,
      )
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      onOpenChange(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onOpenChange])

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-6 text-muted-foreground"
        aria-label="Sort projects"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(event) => {
          const next = !open
          onOpenChange(next)
          if (!next) event.currentTarget.blur()
        }}
      >
        <Ellipsis />
      </Button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Sort projects"
              style={
                coords
                  ? { top: coords.top, left: coords.left }
                  : { top: 0, left: 0, visibility: 'hidden' }
              }
              className="fixed z-50 min-w-44 rounded-md border bg-popover p-1 shadow-sm"
            >
              {(
                [
                  { id: 'name', label: 'Sort by name' },
                  { id: 'added', label: 'Sort by date added' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={value === option.id}
                  className="relative flex w-full cursor-default items-center rounded-md py-1.5 pr-2 pl-8 text-left text-sm outline-none hover:bg-muted"
                  onClick={() => {
                    onChange(option.id)
                    onOpenChange(false)
                  }}
                >
                  {value === option.id ? (
                    <Check className="pointer-events-none absolute left-2 size-4" />
                  ) : null}
                  {option.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
