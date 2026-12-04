import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

const EMPTY_TAG_IDS: readonly string[] = []
import { toast } from 'sonner'
import { enqueuePrompt } from '@/lib/promptQueue'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { ActivityView } from '@/components/ActivityView'
import {
  BatchActionBar,
  BatchActionBarContainer,
  CatalogBatchButtons,
  SystemBatchButtons,
} from '@/components/BatchActions'
import { DocumentFontsSheet } from '@/components/DocumentFontsSheet'
import { DropFolderDialog } from '@/components/DropFolderDialog'
import {
  NewProjectDialog,
  SmartProjectBar,
  SmartRuleEditor,
} from '@/components/SmartProjectDialogs'
import { DuplicatesDialog } from '@/components/DuplicatesDialog'
import { EmptyState } from '@/components/EmptyState'
import { RetailUpdateCard } from '@/components/RetailUpdateCard'
import { FolderRelinkDialog } from '@/components/FolderRelinkDialog'
import { FolderSetupDialog } from '@/components/FolderSetupDialog'
import { FontFaceStyles } from '@/components/FontFaceStyles'
import { FormatDialog } from '@/components/FormatDialog'
import { ImportPlanDialog } from '@/components/ImportPlanDialog'
import { LibraryImportDialog } from '@/components/LibraryImportDialog'
import { Inspector, InspectorTabList, inspectorPaneTabs, type InspectorPaneTab } from '@/components/Inspector'
import { FamilyTagBatchButton, FamilyTagNameDialog } from '@/components/FamilyTags'
import { LibraryCard } from '@/components/LibraryCard'
import { MarqueeOverlay } from '@/components/MarqueeOverlay'
import { AnnouncementDialog } from '@/components/AnnouncementDialog'
import { ConfettiBurst } from '@/components/ConfettiBurst'
import { OnboardingDialog } from '@/components/OnboardingDialog'
import type { Announcement } from '../shared/announcements.ts'
import { detailForFamily, type FamilyDetail } from '../shared/family-details.ts'
import { familyTagKey, familyTagRulePredicate, type FamilyTag, type FamilyTagAssignment } from '../shared/family-tags.ts'
import { catalogGroupMatchesSearch, systemGroupMatchesSearch } from '@/lib/librarySearch'
import { previewRequestFromTokens, type SearchToken } from '../shared/library-search.ts'
import { parseAppIconStyle, type AppIconStyle } from '@/lib/appIcon'
import { RelinkDialog } from '@/components/RelinkDialog'
import { RenameDialog } from '@/components/RenameDialog'
import { ReplaceFormatDialog } from '@/components/ReplaceFormatDialog'
import { RetailCollisionDialog } from '@/components/RetailCollisionDialog'
import { LatinPreviewProvider } from '@/components/AaPreview'
import { CompareWindow } from '@/components/CompareWindow'
import { FileDropSurface } from '@/components/FileDropSurface'
import { SettingsDialog } from '@/components/SettingsDialog'
import { logoutNoticeAction } from '@/lib/logout-notice'
import { publishLogoutProbeResult } from '@/lib/logout-probe-result'
import { Sidebar, type Tab } from '@/components/Sidebar'
import { SystemCard } from '@/components/SystemCard'
import {
  GRID_PREVIEW_SIZE_KEY,
  ViewOptions,
  readGridPreviewSize,
  readStoredViewLayout,
} from '@/components/ViewOptions'
import {
  TEXT_PREVIEW_LANGUAGE_KEY,
  TEXT_PREVIEW_SAMPLE_KEY,
  applyTextPreviewLanguage,
  estimateTextPreviewLines,
  readTextPreviewLanguage,
  readTextPreviewSample,
} from '@/lib/textPreview'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { NotifyProvider, useClearActionStatusIf, useSetActionStatus } from '@/components/NotifyProvider'
import { Toaster } from '@/components/ui/sonner'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useFontActions, type FormatPrompt, type ReplacePrompt } from '@/hooks/useFontActions'
import { useLibraryWindow } from '@/hooks/useLibraryWindow'
import {
  api,
  isActionProgressEvent,
  isDuplicatesEvent,
  isNotice,
  isOperationsEvent,
  isProjectsEvent,
  isRetailEvent,
  isSettingsEvent,
  isTestInstallsEvent,
  subscribeEvents,
  waitForCatalogReady,
  waitForServiceReady,
} from '@/lib/api'
import {
  mergeUnreadFlags,
  unreadOperationIdsToMark,
} from '@/lib/activityInbox'
import {
  APP_UPDATE_GITHUB_RELEASES_URL,
  appUpdateDownloadUrl,
  appUpdateInstallFromMain,
  appUpdateReleaseUrl,
  openAppUpdateUrl,
} from '@/lib/app-update'
import {
  addCompareFamilies,
  addDroppedFiles,
  compareDropPaths,
  comparePathForEntry,
  COMPARE_DEFAULT_SIZE,
  clampCompareSize,
  emptyCompare,
  libraryCompareFamilyId,
  removeCompareEntry,
  removeCompareFamily,
  replaceCompareFamilies,
  replaceCompareFiles,
  setCompareStyle,
  setCompareTint,
  compareAnotherStyle,
  moveCompareEntry,
  type CompareLayout,
  type CompareModel,
} from '@/lib/compare'
import { desktopPathForFile, hasInsetTrafficLights } from '@/lib/desktop'
import {
  collectDropPayload,
  commonDroppedFolder,
  droppedFolderProjectName,
  importPathsForProjectDrop,
  partitionDropPayload,
  planPathsForImport,
} from '@/lib/drop'
import { isLastQueuedFontAction, startQueuedFontAction } from '@/lib/actionQueue'
import { familyHasSwitch, switchableEntries } from '@/lib/eligibility'
import { adobeTestingFolderAvailable } from '@/lib/folders'
import { canSwitchTo } from '@/lib/identity'
import {
  createSavedFilter,
  deleteSavedFilter,
  emptyLibraryCriteria,
  renameSavedFilter,
  savedFilterMatches,
} from '@/lib/savedFilters'
import { familyNameOf, catalogEntriesMatch, catalogRevealEntry, countFamilyNames, countLibraryFilters, entryHasTrackedSource, entryIds, familyStatusSummary, groupCatalog, groupSystem, hasManagedInstall, matchesLibraryFilter, retailFamiliesToOptOut, sortFamilyGroups, uniquePaths } from '@/lib/group'
import {
  LIBRARY_FILTERS_KEY,
  readLibraryFilters,
  readSortMode,
  shouldShowOnboarding,
} from '@/lib/preferences'
import { closedSettingsFocus, startOnboardingFromSettings } from '@/lib/settingsSession'
import {
  applyExternalFontOpenDepth,
  externalFontOpenLoadingMessage,
  shouldClearExternalFontOpenStatus,
  shouldShowSingleActionProgress,
} from '@/lib/external-font-open'
import { actionCopy, emptyImportError, importDoneCopy, progressActionCopy, verbForBatchAction } from '@/lib/notify'
import { planNeedsReview } from '@/lib/planner'
import { clearFontDragImage } from '@/lib/dragPreview'
import {
  defaultProjectName,
  hasFontButlerEntries,
  memberIdsForProjectImport,
  removeMemberIds,
  uniqueMemberIds,
} from '@/lib/projects'
import {
  documentPathsFrom,
  documentProjectName,
  isDocumentFontPath,
  offAssetIds,
  withoutDocumentPaths,
  type DocumentFontReport,
} from '../shared/document-project.ts'
import {
  emptySmartRuleSet,
  isSmartProject,
  matchingSmartEntries,
  matchingSmartFamilyCount,
  smartRuleSummary,
  type SmartRuleSet,
} from '../shared/smart-projects.ts'
import { latinPreviewText } from '@/lib/latinPreview'
import { specimenFromSettings } from '@/lib/specimen'
import { bakeReportWarnings } from '@/lib/otFeatures'
import { needsLocateSource } from '@/lib/state'
import { formatSwap } from '@/lib/formats'
import {
  catalogBatchPlan,
  catalogBatchSummary,
  catalogBatchSummaryParts,
  catalogKeysForStatus,
  systemBatchPlan,
  systemBatchSummary,
  systemBatchSummaryParts,
  systemKeysForKind,
} from '@/lib/batch'
import {
  canStartMarquee,
  clickPreservesSelection,
  clientToContent,
  collectFamilyCardRects,
  intersectRects,
  keysInMarquee,
  marqueeClientRect,
  mergeMarqueeSelection,
  nextSelection,
  pointerUpClearsSelection,
  sameKeys,
  shortcutAction,
  scrollOriginOf,
  viewportClientRect,
  type Rect,
} from '@/lib/selection'
import {
  clickOpensInspector,
  DEFAULT_INSPECTOR_DENSITY,
  inspectorHidesBrowseGrid,
  type InspectorDensity,
} from '@/lib/inspector'
import { applyTheme } from '@/lib/theme'
import {
  catalogEntriesForPreviewCss,
  catalogGridExtraLines,
  catalogListExtraLines,
  contentOffsetTop,
  libraryCardRects,
  libraryItemScrollTop,
  resolveScrollToFamily,
  sliceLibraryWindow,
  systemFacesForPreviewCss,
  systemGridExtraLines,
  systemListExtraLines,
} from '@/lib/libraryWindow'
import { allUpdateGroups, visibleUpdateGroups } from '@/lib/updateInventory'
import { operationMatchesQuery, tabWithSearchHits } from '@/lib/search'
import type { AppSettings, AppUpdateStatus, CatalogEntry, DestinationCapability, DuplicateWarning, FamilyGroup, FontStatus, ImportPlan, ImportPlanItem, LibraryFilter, Notice, Operation, PreviewPreferences, ProjectSet, RetailCollisionAction, RetailFamilyCollision, RetailSyncStatus, SavedLibraryFilter, SortMode, SystemFace, SystemFamilyGroup, ViewLayout } from '@/lib/types'
import { testInstallToCatalog, type TestInstallFont } from '@/lib/testInstall'
import { isRetailSyncingStatusMessage, retailFamilyNameOf, retailHasLiveUpdates, retailLibraryEntryVisible, retailListingOnMac, retailSyncInProgress, retailSyncIsOn, retailSyncingStatusMessage, retailUpdateCount } from '@/lib/types'
import { cn } from '@/lib/utils'
import { isPathUnderFolder, isRetailLibraryFilter, isTestInstallFilter, isWatchFolderEntry, libraryFolderFilterLabel, matchesLibraryFolderFilter, RETAIL_LIBRARY_FILTER, RETAIL_LIBRARY_LABEL, TEST_INSTALL_FILTER, watchFolderName } from '@/lib/watchFolders'

const EMPTY_WATCH_FOLDERS: string[] = []
const EMPTY_SYSTEM_FACES: SystemFace[] = []
const EMPTY_CATALOG_ENTRIES: CatalogEntry[] = []

export default function App() {
  return (
    <TooltipProvider>
      <NotifyProvider>
        <AppShell />
      </NotifyProvider>
    </TooltipProvider>
  )
}

function AppShell() {
  const setActionStatus = useSetActionStatus()
  const clearActionStatusIf = useClearActionStatusIf()
  const [entries, setEntries] = useState<CatalogEntry[]>([])
  const [familyTagDefs, setFamilyTagDefs] = useState<FamilyTag[]>([])
  const [familyTagAssignments, setFamilyTagAssignments] = useState<FamilyTagAssignment[]>([])
  const [familyDetails, setFamilyDetails] = useState<FamilyDetail[]>([])
  const [tagNameRequest, setTagNameRequest] = useState<
    | null
    | { mode: 'create'; familyKeys: string[] }
    | { mode: 'edit'; tagId: string; name: string; color: string }
  >(null)
  const [systemFaces, setSystemFaces] = useState<SystemFace[]>([])
  const [tab, setTab] = useState<Tab>('library')
  const [activityFocusRequest, setActivityFocusRequest] = useState(0)
  const consumeActivityFocus = useCallback(() => setActivityFocusRequest(0), [])
  const [query, setQuery] = useState('')
  const [searchTokens, setSearchTokens] = useState<SearchToken[]>([])
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null)
  const [selectedSystem, setSelectedSystem] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareModel, setCompareModel] = useState<CompareModel>(emptyCompare)
  const [compareLayout, setCompareLayout] = useState<CompareLayout>('stacked')
  const [compareText, setCompareText] = useState('')
  const [compareSize, setCompareSize] = useState(COMPARE_DEFAULT_SIZE)
  const compareOpenRef = useRef(false)
  compareOpenRef.current = compareOpen
  const openCompareFromMenuRef = useRef<() => void>(() => {})
  const openComparePathsRef = useRef<(paths: string[]) => void>(() => {})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Font-file work is queued; busy disables duplicate action clicks while dialogs stay usable.
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const externalFontOpenRef = useRef({ depth: 0 })
  const externalFontOpenOwnsStatusRef = useRef(false)
  const [retailBusy, setRetailBusy] = useState(false)
  const catalogRevisionRef = useRef(0)
  const entriesRef = useRef<CatalogEntry[]>([])
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)
  const [renameEntry, setRenameEntry] = useState<CatalogEntry | null>(null)
  const [bakeRenameFeatures, setBakeRenameFeatures] = useState<string[] | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsFocusAppUpdate, setSettingsFocusAppUpdate] = useState(false)
  const [settingsFocusWatchFolders, setSettingsFocusWatchFolders] = useState(false)
  const [settingsFocusFinderSync, setSettingsFocusFinderSync] = useState(false)
  const [announcementSuspended, setAnnouncementSuspended] = useState(false)
  const [appUpdate, setAppUpdate] = useState<AppUpdateStatus | null>(null)
  const [appUpdateInstall, setAppUpdateInstall] = useState<{
    phase: 'idle' | 'downloading' | 'verifying' | 'installing' | 'opening' | 'error'
    percent?: number
    error?: string
  }>({ phase: 'idle' })
  const appUpdateInstallPhase = useRef(appUpdateInstall.phase)
  appUpdateInstallPhase.current = appUpdateInstall.phase
  const appUpdateInstallEpoch = useRef(0)
  const [retail, setRetail] = useState<RetailSyncStatus | null>(null)
  const retailRef = useRef<RetailSyncStatus | null>(null)
  retailRef.current = retail
  entriesRef.current = entries

  function closeSettings() {
    const closed = closedSettingsFocus()
    setSettingsOpen(closed.settingsOpen)
    setSettingsFocusAppUpdate(closed.focusAppUpdate)
    setSettingsFocusWatchFolders(closed.focusWatchFolders)
    setSettingsFocusFinderSync(closed.focusFinderSync)
    setAnnouncementSuspended(false)
  }

  function openFinderSyncSettings() {
    setSettingsFocusAppUpdate(false)
    setSettingsFocusWatchFolders(false)
    setSettingsFocusFinderSync(true)
    setAnnouncementSuspended(true)
    setSettingsOpen(true)
  }

  function applyFamilyTagPayload(payload: { tags?: FamilyTag[]; familyTags?: FamilyTagAssignment[] }) {
    if (Array.isArray(payload.tags)) setFamilyTagDefs(payload.tags)
    if (Array.isArray(payload.familyTags)) setFamilyTagAssignments(payload.familyTags)
  }

  function applyFamilyDetailPayload(payload: { familyDetails?: FamilyDetail[] }) {
    if (Array.isArray(payload.familyDetails)) setFamilyDetails(payload.familyDetails)
  }

  async function persistFamilyRating(familyKey: string, rating: number | null) {
    try {
      applyFamilyDetailPayload(await api.setFamilyRating(familyKey, rating))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the rating')
    }
  }

  async function persistFamilyComment(familyKey: string, comment: string) {
    try {
      applyFamilyDetailPayload(await api.setFamilyComment(familyKey, comment))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the comment')
    }
  }

  function applyCatalog(
    next: CatalogEntry[],
    revision?: number,
    tags?: {
      tags?: FamilyTag[]
      familyTags?: FamilyTagAssignment[]
      familyDetails?: FamilyDetail[]
    },
  ) {
    if (typeof revision === 'number') {
      if (revision < catalogRevisionRef.current) return
      catalogRevisionRef.current = revision
    }
    setEntries((current) => (catalogEntriesMatch(current, next) ? current : next))
    if (tags) {
      applyFamilyTagPayload(tags)
      applyFamilyDetailPayload(tags)
    }
  }

  async function refreshCatalog() {
    const result = await api.catalog()
    applyCatalog(result.entries, result.revision, result)
  }

  async function persistFamilyTag(familyKeys: string[], tagId: string, present: boolean) {
    try {
      applyFamilyTagPayload(await api.setFamilyTag(familyKeys, tagId, present))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update tags')
    }
  }

  function editFamilyTag(tagId: string) {
    const tag = familyTagDefs.find((item) => item.id === tagId)
    if (!tag) return
    setTagNameRequest({ mode: 'edit', tagId, name: tag.name, color: tag.color })
  }

  async function submitTagName(name: string, color: string) {
    const request = tagNameRequest
    if (!request) return
    try {
      if (request.mode === 'create') {
        applyFamilyTagPayload(await api.createFamilyTag(name, request.familyKeys, color))
      } else {
        applyFamilyTagPayload(await api.updateFamilyTag(request.tagId, name, color))
      }
      setTagNameRequest(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save that tag')
    }
  }

  async function deleteFamilyTag(tagId: string) {
    const tag = familyTagDefs.find((item) => item.id === tagId)
    if (!tag) return
    const used = familyTagAssignments.filter((row) => row.tagIds.includes(tagId)).length
    if (used > 0) {
      const families = used === 1 ? '1 family' : `${used} families`
      const confirmed = window.confirm(
        `${tag.name} is on ${families}. Delete this tag and remove it from those families?`,
      )
      if (!confirmed) return
    }
    try {
      applyFamilyTagPayload(await api.deleteFamilyTag(tagId))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete that tag')
    }
  }

  function tagFamilies(keys: string[], tagId: string) {
    if (keys.length === 0) {
      toast.message('No families to tag')
      return
    }
    void persistFamilyTag(keys, tagId, true)
  }
  const [syncCollisions, setSyncCollisions] = useState<RetailFamilyCollision[]>([])
  const [dropRetailPrompt, setDropRetailPrompt] = useState<{
    remaining: RetailFamilyCollision[]
    choices: Record<string, RetailCollisionAction>
    resolve: (choices: Record<string, RetailCollisionAction> | null) => void
  } | null>(null)
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)
  const [confettiPlayKey, setConfettiPlayKey] = useState<number | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const settingsRef = useRef<AppSettings | null>(null)
  const [watchFolderFilter, setWatchFolderFilter] = useState<string | null>(null)
  const [testInstallFonts, setTestInstallFonts] = useState<TestInstallFont[]>([])
  const [folderDrop, setFolderDrop] = useState<{
    folders: string[]
    paths: string[]
    files: File[]
  } | null>(null)
  const [formatPrompt, setFormatPrompt] = useState<FormatPrompt | null>(null)
  const [replacePrompt, setReplacePrompt] = useState<ReplacePrompt | null>(null)
  const [showSources, setShowSources] = useState(
    () => localStorage.getItem('font-butler-show-sources') === 'true',
  )
  const [showAdded, setShowAdded] = useState(
    () => localStorage.getItem('font-butler-show-added') === 'true',
  )
  const [showInstanceCounts, setShowInstanceCounts] = useState(
    () => localStorage.getItem('font-butler-show-instance-counts') === 'true',
  )
  const [hideDestinations, setHideDestinations] = useState(
    () => localStorage.getItem('font-butler-hide-destinations') === 'true',
  )
  const [hideFormats, setHideFormats] = useState(
    () => localStorage.getItem('font-butler-hide-formats') === 'true',
  )
  const [viewLayout, setViewLayout] = useState<ViewLayout>(readStoredViewLayout)
  const [sampleLanguage, setSampleLanguage] = useState(readTextPreviewLanguage)
  const [sampleText, setSampleText] = useState(readTextPreviewSample)
  const editSampleText = useCallback((text: string) => {
    setSampleText(text)
    try {
      localStorage.setItem(TEXT_PREVIEW_SAMPLE_KEY, text)
    } catch {
      // The shared sample still updates in this session when storage is blocked.
    }
  }, [])
  const chooseSampleLanguage = useCallback((id: string) => {
    const next = applyTextPreviewLanguage(id)
    setSampleLanguage(next.id)
    setSampleText(next.text)
    try {
      localStorage.setItem(TEXT_PREVIEW_LANGUAGE_KEY, next.id)
      localStorage.setItem(TEXT_PREVIEW_SAMPLE_KEY, next.text)
    } catch {
      // The shared sample still updates in this session when storage is blocked.
    }
  }, [])
  const [sortMode, setSortMode] = useState<SortMode>(readSortMode)
  const [selectedFamilyKeys, setSelectedFamilyKeys] = useState<string[]>([])
  const [selectedSystemKeys, setSelectedSystemKeys] = useState<string[]>([])
  const [selectionAnchor, setSelectionAnchor] = useState<string | null>(null)
  const [inspectSelection, setInspectSelection] = useState(false)
  const [inspectorDensity, setInspectorDensity] = useState<InspectorDensity>(DEFAULT_INSPECTOR_DENSITY)
  const [inspectorPane, setInspectorPane] = useState<InspectorPaneTab>('details')
  const inspectorTablistId = useId()
  useEffect(() => {
    if (tab === 'system' && inspectorPane === 'glyphs') setInspectorPane('details')
  }, [tab, inspectorPane])
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null)
  const marqueeRef = useRef<{
    startX: number
    startY: number
    startContentX: number
    startContentY: number
    lastX: number
    lastY: number
    additive: boolean
    baseKeys: string[]
    active: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)
  const fontDragRef = useRef(false)
  const applyMarqueeKeysRef = useRef<(keys: string[]) => void>(() => {})
  const reinstallFromMenuBarRef = useRef<(ids: string[]) => void>(() => {})
  const openDocumentAtRef = useRef<(filePath: string) => void>(() => {})
  const openLiveDocumentRef = useRef<
    (fonts: readonly { postscriptName?: string; familyName?: string; styleName?: string }[]) => void
  >(() => {})
  const syncRetailRef = useRef<(choices?: Record<string, RetailCollisionAction>) => void>(() => {})
  const libraryViewportRef = useRef<HTMLDivElement>(null)
  const libraryGridRef = useRef<HTMLDivElement>(null)
  const [scrollToFamily, setScrollToFamily] = useState<string | null>(null)
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilter[]>(readLibraryFilters)
  const [gridPreviewSize, setGridPreviewSize] = useState(readGridPreviewSize)
  const [projects, setProjects] = useState<ProjectSet[]>([])
  const [documentReport, setDocumentReport] = useState<DocumentFontReport | null>(null)
  const [libraryImportOpen, setLibraryImportOpen] = useState(false)
  const [libraryImportSession, setLibraryImportSession] = useState(0)
  const [documentBusy, setDocumentBusy] = useState(false)
  const [operations, setOperations] = useState<Operation[]>([])
  const operationsRef = useRef<Operation[]>([])
  const [projectFilter, setProjectFilter] = useState<string | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [newProjectSeed, setNewProjectSeed] = useState<{ ids: string[]; names: string[] }>({
    ids: [],
    names: [],
  })
  const [smartEditorId, setSmartEditorId] = useState<string | null>(null)
  const [smartCreate, setSmartCreate] = useState<{ name: string } | null>(null)
  const [importPlan, setImportPlan] = useState<ImportPlan | null>(null)
  type ImportPlanDecision = {
    choices: Record<string, ImportPlanItem['defaultChoice']>
    familyName?: string
  }
  const [importPlanResolve, setImportPlanResolve] = useState<
    ((decision: ImportPlanDecision | null) => void) | null
  >(null)
  const [relinkEntry, setRelinkEntry] = useState<CatalogEntry | null>(null)
  const [relinkMode, setRelinkMode] = useState<'locate' | 'link' | 'link-to'>('locate')
  const [finderLinkPaths, setFinderLinkPaths] = useState<string[]>([])
  const [folderSetupRoots, setFolderSetupRoots] = useState<string[] | null>(null)
  const [folderRelinkRoot, setFolderRelinkRoot] = useState<string | null>(null)
  const [highlightOperation, setHighlightOperation] = useState<string | null>(null)
  const [duplicates, setDuplicates] = useState<DuplicateWarning[]>([])
  const [duplicatesOpen, setDuplicatesOpen] = useState(false)
  const [healthReport, setHealthReport] = useState<import('@/lib/types').LibraryHealthReport | null>(null)
  const [healthBusy, setHealthBusy] = useState(false)
  const [adobeAvailable, setAdobeAvailable] = useState(true)

  function applyAdobeAvailability(destinations?: DestinationCapability[]) {
    setAdobeAvailable(adobeTestingFolderAvailable(destinations))
  }

  function applySettings(next: AppSettings) {
    const current = settingsRef.current
    settingsRef.current = next
    setSettings(next)
    if (!current || current.defaultView !== next.defaultView) {
      setViewLayout(next.defaultView)
      localStorage.setItem('font-butler-view-layout', next.defaultView)
    }
    if (!current || current.defaultSort !== next.defaultSort) {
      setSortMode(next.defaultSort)
      localStorage.setItem('font-butler-sort', next.defaultSort)
    }
    if (!current || current.theme !== next.theme) {
      applyTheme(next.theme)
    }
  }

  async function chooseAnnouncementIcon(style: AppIconStyle) {
    try {
      const result = await api.updateSettings({ appIcon: style })
      applySettings(result.settings)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the icon')
      throw error
    }
  }

  async function persistPreferences(patch: { defaultView?: ViewLayout; defaultSort?: SortMode }) {
    try {
      const result = await api.updateSettings(patch)
      applySettings(result.settings)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save settings')
    }
  }

  function showUpdateFailureToast(message: string) {
    const manualUrl =
      (appUpdate && (appUpdateDownloadUrl(appUpdate) || appUpdateReleaseUrl(appUpdate))) ||
      APP_UPDATE_GITHUB_RELEASES_URL
    toast.error(message, {
      action: {
        label: 'Download manually',
        onClick: () => void openAppUpdateUrl(manualUrl),
      },
    })
  }

  async function installAppUpdate() {
    const phase = appUpdateInstallPhase.current
    if (phase === 'downloading' || phase === 'verifying' || phase === 'installing' || phase === 'opening') {
      return
    }
    const start = window.fontButlerDesktop?.installAppUpdate
    if (!start) return
    appUpdateInstallEpoch.current += 1
    appUpdateInstallPhase.current = 'downloading'
    setAppUpdateInstall({ phase: 'downloading', percent: 0 })
    try {
      const result = await start()
      if (result?.ignored) {
        const next = appUpdateInstallFromMain(result)
        appUpdateInstallPhase.current = next.phase
        setAppUpdateInstall(next)
        return
      }
      if (result?.ok) {
        appUpdateInstallPhase.current = 'idle'
        setAppUpdateInstall({ phase: 'idle' })
        return
      }
      const error = result?.error || 'The update could not be installed.'
      appUpdateInstallPhase.current = 'error'
      setAppUpdateInstall({ phase: 'error', error })
      showUpdateFailureToast(error)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The update could not be installed.'
      appUpdateInstallPhase.current = 'error'
      setAppUpdateInstall({ phase: 'error', error: message })
      showUpdateFailureToast(message)
    }
  }

  async function loadAppUpdate(refresh = false) {
    const desktopCheck = window.fontButlerDesktop?.checkAppUpdate
    if (!desktopCheck) return
    setCheckingAppUpdate(true)
    try {
      const result = await desktopCheck(refresh)
      if (result?.update) setAppUpdate(result.update)
    } catch {
      // Keep the last successful check; Settings still offers a manual retry.
    } finally {
      setCheckingAppUpdate(false)
    }
  }

  /**
   * Local read only — settings plus the on-disk manifest, no network. Safe right after boot; the
   * worker is only contacted by an explicit check or the background one below.
   */
  async function loadRetailStatus() {
    try {
      const result = await api.retail.status()
      setRetail(result.status)
    } catch {
      // The pane offers a manual retry; a missing status must not surface as an app error.
    }
  }

  function syncExternalFontOpenStatus() {
    const state = externalFontOpenRef.current
    const message = externalFontOpenLoadingMessage(state)
    if (message) {
      externalFontOpenOwnsStatusRef.current = true
      setActionStatus(message)
      return
    }
    if (shouldClearExternalFontOpenStatus(externalFontOpenOwnsStatusRef.current, state.depth)) {
      externalFontOpenOwnsStatusRef.current = false
      setActionStatus(null)
    }
  }

  function queueFontWork(work: () => Promise<void>) {
    busyRef.current = true
    setBusy(true)
    startQueuedFontAction(async () => {
      try {
        await work()
      } finally {
        if (isLastQueuedFontAction()) {
          busyRef.current = false
          setBusy(false)
          setActionStatus(null)
        }
      }
    })
  }

  function syncRetail(choices?: Record<string, RetailCollisionAction>) {
    if (choices) setSyncCollisions([])
    setRetailBusy(true)
    queueFontWork(async () => {
      setActionStatus(retailSyncingStatusMessage(retailRef.current?.progress), retailStopAction)
      try {
        const result = await api.retail.sync(choices)
        setRetail(result.status)
        setSyncCollisions(result.status.collisions ?? [])
        if (!retailSyncInProgress(result.status)) clearActionStatusIf(isRetailSyncingStatusMessage)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not sync the retail collection')
      } finally {
        setRetailBusy(false)
      }
    })
  }
  syncRetailRef.current = syncRetail

  function stopRetailSync() {
    clearActionStatusIf(isRetailSyncingStatusMessage)
    void api.retail
      .stop()
      .then((result) => {
        setRetail(result.status)
        toast.success('Stopped syncing Displaay retail')
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Could not stop syncing')
      })
  }
  const stopRetailSyncRef = useRef(stopRetailSync)
  stopRetailSyncRef.current = stopRetailSync
  const retailStopAction = useMemo(
    () => ({ label: 'Stop', onClick: () => stopRetailSyncRef.current() }),
    [],
  )

  function retailOptOutNames(entries: CatalogEntry[]): string[] {
    return retailFamiliesToOptOut(entries, retail)
  }

  function turnRetailSyncOff(familyNames: string[]) {
    if (familyNames.length === 0) return
    queueFontWork(async () => {
      setActionStatus(
        familyNames.length === 1
          ? `Turning sync off for ${familyNames[0]}…`
          : `Turning sync off for ${familyNames.length} fonts…`,
      )
      try {
        const result = await api.retail.optOut(familyNames)
        setRetail(result.status)
        toast.success(
          familyNames.length === 1
            ? `Turned sync off for ${familyNames[0]}`
            : `Turned sync off for ${familyNames.length} fonts`,
        )
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not turn sync off')
      }
    })
  }

  function askDropRetailCollisions(
    collisions: RetailFamilyCollision[],
  ): Promise<Record<string, RetailCollisionAction> | null> {
    return enqueuePrompt((resolve) => {
      setDropRetailPrompt({ remaining: collisions, choices: {}, resolve })
    })
  }

  useEffect(() => {
    let cancelled = false
    async function boot() {
      let retailLoaded = false
      try {
        await waitForCatalogReady({
          onPhase: (phase) => {
            if (!cancelled && (phase === 'catalog' || phase === 'starting')) {
              setActionStatus('Starting Cuttler…')
            }
          },
        })
        void waitForServiceReady({
          onPhase: (phase) => {
            if (!cancelled && phase === 'background') {
              setActionStatus('Reading fonts…')
            }
          },
        })
          .then(() => {
            if (!cancelled) setActionStatus(null)
          })
          .catch((err) => {
            if (cancelled) return
            setActionStatus(null)
            const message =
              err instanceof Error ? err.message : 'Cuttler could not finish reading fonts.'
            setError(message)
            toast.error(message)
          })
        const boot = await api.bootstrap()
        if (!cancelled && boot.settings) {
          applySettings(boot.settings)
        }
        const openPath = new URLSearchParams(window.location.search).get('open')
        if (openPath) {
          await api.open(openPath)
        }
        const [catalog, settingsResult, projectResult, activityResult, duplicatesResult, retailResult] =
          await Promise.all([
            api.catalog(),
            api.settings(),
            api.projects().catch(() => ({ projects: [] })),
            api.activity().catch(() => ({ operations: [] })),
            api.duplicates().catch(() => ({ duplicates: [] })),
            api.retail.status().catch(() => null),
          ])
        if (!cancelled) {
          applySettings(settingsResult.settings)
          applyAdobeAvailability(settingsResult.destinations?.destinations)
          setProjects(projectResult.projects)
          setOperations(activityResult.operations)
          operationsRef.current = activityResult.operations
          setDuplicates(duplicatesResult.duplicates)
          if (shouldShowOnboarding(settingsResult.settings)) {
            setOnboardingOpen(true)
          }
          if (retailResult) {
            setRetail(retailResult.status)
            retailRef.current = retailResult.status
            retailLoaded = true
            if (retailResult.status.incomplete && !shouldShowOnboarding(settingsResult.settings)) {
              const collisions = retailResult.status.collisions ?? []
              if (collisions.length > 0 && retailResult.status.enabled) {
                // A collision needs the user's choice — surface it instead of syncing blind.
                setSyncCollisions(collisions)
              }
              // Incomplete retail sync resumes on the server during background init.
            }
          }
          applyCatalog(catalog.entries, catalog.revision, catalog)
          const focus = openPath
            ? catalog.entries.find((entry) => entry.sourcePath === openPath)
            : undefined
          if (focus) {
            const name = familyNameOf(focus)
            setSelectedFamily(name)
            setSelectedFamilyKeys([name])
            setSelectedEntryId(focus.id)
            setSelectionAnchor(name)
          }
        }
        const system = await api.system()
        if (!cancelled) {
          setSystemFaces(system.faces)
        }
        const testInstalls = await api.testInstalls().catch(() => ({ fonts: [] as TestInstallFont[] }))
        if (!cancelled) setTestInstallFonts(testInstalls.fonts)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load fonts')
      } finally {
        if (!cancelled) setLoading(false)
      }
      if (!cancelled) void loadAppUpdate()
      if (!cancelled && !retailLoaded) void loadRetailStatus()
    }
    void boot()
    const seenWatchFailures = new Set<string>()
    const presentNotice = (notice: Notice) => {
      if (notice.source === 'logout-probe') publishLogoutProbeResult(notice)
      if (logoutNoticeAction(notice.source) === 'ignore') return
      if (notice.kind === 'error' && notice.source === 'watch') {
        const key = notice.operationId ?? notice.message
        if (seenWatchFailures.has(key)) return
        seenWatchFailures.add(key)
      }
      if (notice.kind === 'error' || notice.kind === 'warning' || !busyRef.current) {
        const level = notice.kind === 'error' ? 'error' : notice.kind === 'warning' ? 'warning' : 'success'
        toast[level](notice.message, {
          action: notice.operationId
            ? {
                label: 'Activity',
                onClick: () => {
                  setHighlightOperation(notice.operationId ?? null)
                  setTab('activity')
                },
              }
            : undefined,
        })
        if (notice.source === 'unlinked-list' && notice.resetId) {
          void api.acknowledgeUnlinkedListReset(notice.resetId).catch(() => {})
        }
      }
      if (notice.entryId) {
        const match = entriesRef.current.find((entry) => entry.id === notice.entryId)
        if (match) {
          setSelectedFamily(familyNameOf(match))
          if (match.previewOnly) {
            setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
            setInspectorPane('details')
            setInspectSelection(true)
          }
        }
      }
    }
    const stopWatchNotices = window.fontButlerDesktop?.onWatchNotices?.((notices) => {
      for (const notice of notices) presentNotice(notice)
    })
    const stop = subscribeEvents((event) => {
      if (isNotice(event)) {
        presentNotice(event.notice)
        return
      }
      if (isSettingsEvent(event)) {
        applySettings(event.settings)
        return
      }
      if (isProjectsEvent(event)) {
        setProjects(event.projects)
        return
      }
      if (isDuplicatesEvent(event)) {
        setDuplicates(event.duplicates)
        return
      }
      if (
        isActionProgressEvent(event) &&
        shouldShowSingleActionProgress(event.total, externalFontOpenRef.current.depth)
      ) {
        const verb = verbForBatchAction(event.action)
        if (verb) {
          if (externalFontOpenRef.current.depth > 0) {
            externalFontOpenOwnsStatusRef.current = true
          }
          setActionStatus(progressActionCopy(verb, event.done, event.total))
        }
        return
      }
      if (isTestInstallsEvent(event)) {
        setTestInstallFonts(event.fonts)
        return
      }
      if (isRetailEvent(event)) {
        setRetail(event.status)
        if (event.status.collisions) setSyncCollisions(event.status.collisions)
        // Every way a pass ends (done, failed, aborted by None/off/token/collection switch, stopped)
        // emits a status without progress; that is what takes the syncing status down.
        if (retailSyncInProgress(event.status)) {
          setActionStatus(retailSyncingStatusMessage(event.status.progress), retailStopAction)
        } else {
          clearActionStatusIf(isRetailSyncingStatusMessage)
        }
        return
      }
      if (isOperationsEvent(event)) {
        const ids = unreadOperationIdsToMark({
          previous: operationsRef.current,
          next: event.operations,
          foregroundBusy: busyRef.current,
          windowHidden: document.visibilityState !== 'visible',
          markVisibleBackground: false,
        })
        const next = mergeUnreadFlags(event.operations, ids)
        operationsRef.current = next
        setOperations(next)
        if (ids.length > 0) {
          void api
            .markActivityUnread(ids)
            .then((result) => {
              operationsRef.current = result.operations
              setOperations(result.operations)
            })
            .catch(() => {
              // Keep the optimistic unread flags if the persist call fails.
            })
        }
        return
      }
      if (event && typeof event === 'object' && (event as { type?: string }).type === 'catalog') {
        const payload = event as {
          entries: CatalogEntry[]
          revision?: number
          tags?: FamilyTag[]
          familyTags?: FamilyTagAssignment[]
          familyDetails?: FamilyDetail[]
        }
        applyCatalog(payload.entries, payload.revision, payload)
      }
      if (event && typeof event === 'object' && (event as { type?: string }).type === 'system') {
        setSystemFaces((event as { faces: SystemFace[] }).faces)
      }
    })
    return () => {
      cancelled = true
      stop()
      stopWatchNotices?.()
    }
  }, [])

  useLayoutEffect(() => {
    if (!loading) return
    setActionStatus('Reading fonts…')
    return () => setActionStatus(null)
  }, [loading, setActionStatus])

  useEffect(() => {
    operationsRef.current = operations
  }, [operations])

  useEffect(() => {
    const mode = settings?.theme
    if (!mode) return
    applyTheme(mode)
    if (mode !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings?.theme])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        event.preventDefault()
        setSettingsFocusFinderSync(false)
        setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    const stopAppUpdate = window.fontButlerDesktop?.onAppUpdate?.((status) => {
      if (status && typeof status === 'object') setAppUpdate(status)
    })
    void window.fontButlerDesktop?.getAppUpdateState?.().then((state) => {
      if (state?.update && typeof state.update === 'object') {
        setAppUpdate((current) => current ?? state.update)
      }
    })
    const stopInstall = window.fontButlerDesktop?.onAppUpdateInstall?.((payload) => {
      const next = appUpdateInstallFromMain(payload)
      appUpdateInstallEpoch.current += 1
      appUpdateInstallPhase.current = next.phase
      setAppUpdateInstall(next)
    })
    const epoch = appUpdateInstallEpoch.current
    void window.fontButlerDesktop?.getAppUpdateInstallState?.().then((state) => {
      if (appUpdateInstallEpoch.current !== epoch) return
      if (appUpdateInstallPhase.current !== 'idle') return
      const next = appUpdateInstallFromMain(state)
      if (next.phase === 'idle') return
      appUpdateInstallPhase.current = next.phase
      setAppUpdateInstall(next)
    })
    const stopDesktop = window.fontButlerDesktop?.onOpenSettings((payload) => {
      setSettingsFocusAppUpdate(payload?.focus === 'app-update')
      setSettingsFocusWatchFolders(false)
      setSettingsFocusFinderSync(false)
      setSettingsOpen(true)
    })
    const stopReinstall = window.fontButlerDesktop?.onReinstallFonts?.((payload) => {
      const ids = Array.isArray(payload?.ids)
        ? payload.ids.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : []
      reinstallFromMenuBarRef.current(ids)
    })
    const stopOpenTab = window.fontButlerDesktop?.onOpenTab?.((payload) => {
      const next = payload?.tab
      if (next !== 'library' && next !== 'system' && next !== 'updates' && next !== 'activity') {
        return
      }
      setTab(next)
      if (next !== 'library') setWatchFolderFilter(null)
      if (next === 'activity' && payload.operationId) {
        setHighlightOperation(payload.operationId)
      }
    })
    const stopOpenCompare = window.fontButlerDesktop?.onOpenCompare?.(() => {
      openCompareFromMenuRef.current()
    })
    const stopFinderCompare = window.fontButlerDesktop?.onFinderCompare?.((payload) => {
      const paths = Array.isArray(payload?.paths)
        ? payload.paths.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : []
      if (paths.length === 0) {
        setCompareOpen(true)
        return
      }
      openComparePathsRef.current(paths)
    })
    const stopFinderLinkTo = window.fontButlerDesktop?.onFinderLinkTo?.((payload) => {
      const paths = Array.isArray(payload?.paths)
        ? payload.paths.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : []
      if (paths.length === 0) return
      setRelinkEntry(null)
      setRelinkMode('link-to')
      setFinderLinkPaths(paths)
      setTab('library')
    })
    const stopExternalFontOpen = window.fontButlerDesktop?.onExternalFontOpen?.((payload) => {
      const depth = applyExternalFontOpenDepth(payload, externalFontOpenRef.current.depth)
      externalFontOpenRef.current = { depth }
      syncExternalFontOpenStatus()
    })
    const stopDocument = window.fontButlerDesktop?.onOpenDocument?.((payload) => {
      if (Array.isArray(payload?.liveFonts)) {
        openLiveDocumentRef.current(payload.liveFonts)
        return
      }
      const filePath = payload?.path
      if (typeof filePath !== 'string' || filePath.trim() === '') return
      openDocumentAtRef.current(filePath)
    })
    const stopDocumentNote = window.fontButlerDesktop?.onDocumentWatchNote?.((payload) => {
      const message = payload?.message
      if (typeof message !== 'string') return
      const text = message.trim()
      if (!text || text.includes('\n')) return
      toast.message(text)
    })
    const applyAnnouncement = (payload: {
      id?: string
      title?: string
      body?: string
      celebrate?: boolean
      sinceVersion?: string
      showWhen?: string
    } | null | undefined) => {
      if (!payload || typeof payload !== 'object') return
      const id = typeof payload.id === 'string' ? payload.id : ''
      const title = typeof payload.title === 'string' ? payload.title : ''
      const body = typeof payload.body === 'string' ? payload.body : ''
      if (!id || !title) return
      setAnnouncement((current) => {
        if (current?.id === id) return current
        return {
          id,
          title,
          body,
          celebrate: payload.celebrate === true,
          sinceVersion: typeof payload.sinceVersion === 'string' ? payload.sinceVersion : '',
          showWhen:
            payload.showWhen === 'always' ||
            payload.showWhen === 'upgrade' ||
          payload.showWhen === 'migration-stalled' ||
          payload.showWhen === 'migration-leftover' ||
          payload.showWhen === 'fonts-rename-blocked' ||
          payload.showWhen === 'old-head-kept'
              ? payload.showWhen
              : undefined,
        }
      })
    }
    let cancelled = false
    void window.fontButlerDesktop?.pullAnnouncement?.().then((payload) => {
      if (!cancelled) applyAnnouncement(payload)
    })
    const stopAnnouncement = window.fontButlerDesktop?.onAnnouncement?.(applyAnnouncement)
    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKeyDown)
      stopAppUpdate?.()
      stopInstall?.()
      stopDesktop?.()
      stopReinstall?.()
      stopOpenTab?.()
      stopOpenCompare?.()
      stopFinderCompare?.()
      stopFinderLinkTo?.()
      stopExternalFontOpen?.()
      stopDocument?.()
      stopDocumentNote?.()
      stopAnnouncement?.()
    }
  }, [])

  const watchFolders = settings?.watchFolders ?? EMPTY_WATCH_FOLDERS
  const projectScopeEntries = useMemo(
    () => entries.filter((entry) => retailLibraryEntryVisible(entry, retail?.fonts ?? [], retailSyncIsOn(retail))),
    [entries, retail],
  )
  const familyTagCatalog = useMemo(
    () => ({ tags: familyTagDefs, familyTags: familyTagAssignments }),
    [familyTagDefs, familyTagAssignments],
  )
  const smartMatchOptions = useMemo(
    () => ({ predicates: { tag: familyTagRulePredicate(familyTagCatalog) } }),
    [familyTagCatalog],
  )
  const projectMemberIds = useMemo(() => {
    const project = projects.find((item) => item.id === projectFilter)
    if (!project) return new Set<string>()
    if (isSmartProject(project)) {
      return new Set(
        matchingSmartEntries(projectScopeEntries, project.rules, smartMatchOptions).map((entry) => entry.id),
      )
    }
    return new Set(project.members.map((member) => member.assetId))
  }, [projects, projectFilter, projectScopeEntries, smartMatchOptions])
  const projectMembershipCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const project of projects) {
      counts[project.id] = isSmartProject(project)
        ? matchingSmartFamilyCount(projectScopeEntries, project.rules, smartMatchOptions)
        : project.members.length
    }
    return counts
  }, [projects, projectScopeEntries, smartMatchOptions])
  const watchFolderFamilyKeys = useMemo(() => {
    const map: Record<string, string[]> = {}
    for (const folder of watchFolders) {
      const keys = new Set<string>()
      for (const entry of entries) {
        if (!isWatchFolderEntry(entry, folder)) continue
        keys.add(familyNameOf(entry))
      }
      map[folder] = [...keys]
    }
    return map
  }, [entries, watchFolders])
  const projectFamilyKeys = useMemo(() => {
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    const map: Record<string, string[]> = {}
    for (const project of projects) {
      const matched = isSmartProject(project)
        ? matchingSmartEntries(projectScopeEntries, project.rules, smartMatchOptions)
        : project.members.flatMap((member) => {
            const entry = byId.get(member.assetId)
            return entry ? [entry] : []
          })
      map[project.id] = [...new Set(matched.map((entry) => familyTagKey(entry)))]
    }
    return map
  }, [projects, entries, projectScopeEntries, smartMatchOptions])
  const smartRuleFolders = useMemo(() => {
    const folders = watchFolders.map((folder) => ({
      id: folder,
      label: libraryFolderFilterLabel(folder, watchFolders),
    }))
    if (retail?.enabled) folders.unshift({ id: RETAIL_LIBRARY_FILTER, label: RETAIL_LIBRARY_LABEL })
    return folders
  }, [watchFolders, retail?.enabled])
  const searching = Boolean(query.trim()) || searchTokens.length > 0
  const previewRequest = useMemo(() => previewRequestFromTokens(searchTokens), [searchTokens])
  const testInstallActive = isTestInstallFilter(watchFolderFilter)
  const testInstallEntries = useMemo(() => testInstallToCatalog(testInstallFonts), [testInstallFonts])
  const librarySourceEntries = useMemo(
    () => {
      if (testInstallActive) return testInstallEntries
      return entries.filter((entry) => {
        if (!retailLibraryEntryVisible(entry, retail?.fonts ?? [], retailSyncIsOn(retail))) return false
        if (searching) return true
        if (watchFolderFilter && !matchesLibraryFolderFilter(entry, watchFolderFilter)) return false
        if (projectFilter && !projectMemberIds.has(entry.id)) return false
        return true
      })
    },
    [entries, watchFolderFilter, projectFilter, projectMemberIds, searching, retail, testInstallActive, testInstallEntries],
  )
  const libraryGroups = useMemo(
    () =>
      sortFamilyGroups(
        groupCatalog(
          librarySourceEntries.filter((entry) => matchesLibraryFilter(entry, libraryFilters)),
        ).filter((group) =>
          catalogGroupMatchesSearch(group, query, searchTokens, familyTagDefs, familyTagAssignments),
        ),
        sortMode,
      ),
    [librarySourceEntries, query, searchTokens, sortMode, libraryFilters, familyTagDefs, familyTagAssignments],
  )
  const libraryGroupsUnfiltered = useMemo(
    () => groupCatalog(librarySourceEntries),
    [librarySourceEntries],
  )
  const libraryFilterCounts = useMemo(
    () => countLibraryFilters(librarySourceEntries),
    [librarySourceEntries],
  )
  const retailFamiliesOnMac = useMemo(
    () =>
      new Set(
        entries
          .filter((entry) => entry.retailRelativePath && retailListingOnMac(entry))
          .map((entry) => retailFamilyNameOf(entry)),
      ),
    [entries],
  )
  const watchFolderCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const folder of watchFolders) {
      counts[folder] = countFamilyNames(entries.filter((entry) => isWatchFolderEntry(entry, folder)))
    }
    counts[TEST_INSTALL_FILTER] = countFamilyNames(testInstallEntries)
    counts[RETAIL_LIBRARY_FILTER] = countFamilyNames(
      entries.filter(
        (entry) =>
          matchesLibraryFolderFilter(entry, RETAIL_LIBRARY_FILTER) &&
          retailLibraryEntryVisible(entry, retail?.fonts ?? [], retailSyncIsOn(retail)),
      ),
    )
    return counts
  }, [entries, watchFolders, retail, testInstallEntries])
  const allUpdates = useMemo(() => allUpdateGroups(entries, sortMode), [entries, sortMode])
  const updateGroups = useMemo(() => visibleUpdateGroups(allUpdates, query), [allUpdates, query])
  const systemGroups = useMemo(
    () =>
      groupSystem(systemFaces).filter((group) => systemGroupMatchesSearch(group, query, searchTokens)),
    [systemFaces, query, searchTokens],
  )
  const shownSystemGroups = useMemo(
    () => (query.trim() ? systemGroups : systemGroups.slice(0, 80)),
    [query, systemGroups],
  )
  const missingSourceCount = useMemo(
    () => librarySourceEntries.filter((entry) => entry.status === 'source-missing').length,
    [librarySourceEntries],
  )
  const visibleOperations = useMemo(
    () => operations.filter((operation) => operationMatchesQuery(operation, query)),
    [operations, query],
  )
  const tabCounts = useMemo(() => {
    if (searching) {
      return {
        library: libraryGroups.length,
        system: systemGroups.length,
        updates: updateGroups.length,
        activity: visibleOperations.length,
      }
    }
    return {
      library: countFamilyNames(librarySourceEntries),
      system: groupSystem(systemFaces).length,
      updates: countFamilyNames(entries.filter((entry) => entry.status === 'outdated')),
      activity: operations.length,
    }
  }, [
    searching,
    libraryGroups.length,
    systemGroups.length,
    updateGroups.length,
    visibleOperations.length,
    librarySourceEntries,
    entries,
    systemFaces,
    operations.length,
  ])
  const visibleGroups = useMemo(
    () =>
      tab === 'system' || tab === 'activity' ? [] : tab === 'updates' ? updateGroups : libraryGroups,
    [tab, updateGroups, libraryGroups],
  )
  const selectedGroup =
    selectedFamily && selectedFamilyKeys.includes(selectedFamily)
      ? (visibleGroups.find((group) => group.familyName === selectedFamily) ?? null)
      : null
  const selectedEntry =
    selectedGroup?.entries.find((entry) => entry.id === selectedEntryId) ??
    selectedGroup?.entries[0] ??
    null
  const selectedSystemGroup =
    tab === 'system' && selectedSystem && selectedSystemKeys.includes(selectedSystem)
      ? (shownSystemGroups.find((group) => group.familyName === selectedSystem) ?? null)
      : null

  useEffect(() => {
    if (tab === 'updates' && allUpdates.length === 0 && !retailHasLiveUpdates(retail)) {
      setTab('library')
    }
  }, [tab, allUpdates.length, retail])

  useEffect(() => {
    if (tab !== 'activity') setActivityFocusRequest(0)
  }, [tab])

  const searchTab = tabWithSearchHits({
    current: tab,
    query,
    libraryHits: libraryGroups.length,
    systemHits: systemGroups.length,
    updateHits: updateGroups.length,
    activityHits: visibleOperations.length,
  })
  if (searchTab !== tab) {
    setTab(searchTab)
    if (searchTab !== 'library') setWatchFolderFilter(null)
    if (searchTab === 'library') setProjectFilter(null)
  }

  useEffect(() => {
    if (!watchFolderFilter) return
    if (isRetailLibraryFilter(watchFolderFilter)) {
      if (!retail?.enabled) setWatchFolderFilter(null)
      return
    }
    if (isTestInstallFilter(watchFolderFilter)) {
      if (testInstallFonts.length === 0) setWatchFolderFilter(null)
      return
    }
    if (!watchFolders.includes(watchFolderFilter)) {
      setWatchFolderFilter(null)
    }
  }, [watchFolderFilter, watchFolders, retail?.enabled, testInstallFonts.length])

  useEffect(() => {
    if (loading) return
    if (tab === 'system') {
      const visible = new Set(shownSystemGroups.map((group) => group.familyName))
      setSelectedSystemKeys((current) => {
        const kept = current.filter((key) => visible.has(key))
        if (sameKeys(current, kept)) return current
        return kept
      })
      setSelectedSystem((current) => (current && visible.has(current) ? current : null))
      return
    }
    const visible = new Set(visibleGroups.map((group) => group.familyName))
    setSelectedFamilyKeys((current) => {
      const kept = current.filter((key) => visible.has(key))
      if (sameKeys(current, kept)) return current
      return kept
    })
    setSelectedFamily((current) => (current && visible.has(current) ? current : null))
  }, [loading, tab, visibleGroups, shownSystemGroups])

  useEffect(() => {
    if (!selectedGroup) {
      setSelectedEntryId(null)
      return
    }
    setSelectedEntryId((current) => {
      if (current && selectedGroup.entries.some((entry) => entry.id === current)) {
        return current
      }
      return selectedGroup.entries[0]?.id ?? null
    })
  }, [selectedGroup])

  function selectGroup(group: FamilyGroup) {
    setSelectedFamily(group.familyName)
    setSelectedFamilyKeys([group.familyName])
    setSelectionAnchor(group.familyName)
    setSelectedEntryId(group.entries[0]?.id ?? null)
    setInspectSelection(true)
    setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
    setInspectorPane('details')
  }

  function handleCatalogSelect(group: FamilyGroup, event: MouseEvent) {
    if (suppressClickRef.current) return
    if (event.detail > 1) return
    const current = selectedFamilyKeys
    const range = event.shiftKey
    const toggle = event.metaKey || event.ctrlKey
    if (clickOpensInspector(current, group.familyName, { toggle, range })) {
      if (!inspectSelection) {
        setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
        setInspectorPane('details')
        setInspectSelection(true)
      }
      return
    }
    const keys = nextSelection(
      visibleGroups.map((item) => item.familyName),
      current,
      group.familyName,
      { toggle, range },
      selectionAnchor ?? selectedFamily,
    )
    setSelectedFamilyKeys(keys)
    setSelectedFamily(keys[keys.length - 1] ?? null)
    setSelectedEntryId(keys.length ? group.entries[0]?.id ?? null : null)
    if (!range) setSelectionAnchor(keys.length ? group.familyName : null)
    if (range || toggle || keys.length !== 1) setInspectSelection(false)
  }

  function inspectSystemGroup(group: SystemFamilyGroup) {
    setSelectedSystem(group.familyName)
    setSelectedSystemKeys([group.familyName])
    setSelectionAnchor(group.familyName)
    setInspectSelection(true)
    setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
    setInspectorPane('details')
  }

  function handleSystemSelect(group: SystemFamilyGroup, event: MouseEvent) {
    if (suppressClickRef.current) return
    if (event.detail > 1) return
    const current = selectedSystemKeys
    const range = event.shiftKey
    const toggle = event.metaKey || event.ctrlKey
    if (clickOpensInspector(current, group.familyName, { toggle, range })) {
      if (!inspectSelection) {
        setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
        setInspectorPane('details')
        setInspectSelection(true)
      }
      return
    }
    const keys = nextSelection(
      shownSystemGroups.map((item) => item.familyName),
      current,
      group.familyName,
      { toggle, range },
      selectionAnchor ?? selectedSystem,
    )
    setSelectedSystemKeys(keys)
    setSelectedSystem(keys[keys.length - 1] ?? null)
    if (!range) setSelectionAnchor(keys.length ? group.familyName : null)
    if (range || toggle || keys.length !== 1) setInspectSelection(false)
  }

  function selectedCatalogGroups(): FamilyGroup[] {
    const keys = new Set(selectedFamilyKeys)
    return visibleGroups.filter((group) => keys.has(group.familyName))
  }

  function selectedSystemList(): SystemFamilyGroup[] {
    const keys = new Set(selectedSystemKeys)
    return shownSystemGroups.filter((group) => keys.has(group.familyName))
  }

  const appliedTagIdsByFamily = useMemo(() => {
    const map = new Map<string, readonly string[]>()
    for (const row of familyTagAssignments) map.set(row.familyKey, row.tagIds)
    return map
  }, [familyTagAssignments])
  const catalogSelection = selectedCatalogGroups()
  const compareLibraryFamilies = useMemo(
    () =>
      groupCatalog(entries)
        .map((group) => ({
          name: group.familyName,
          familyId: libraryCompareFamilyId(
            group.entries.map((entry) => entry.faces[0]?.familyName),
            group.familyName,
          ),
          paths: [
            ...new Set(
              group.entries
                .map((entry) => comparePathForEntry(entry))
                .filter((item): item is string => Boolean(item)),
            ),
          ],
        }))
        .filter((group) => group.paths.length > 0),
    [entries],
  )
  openCompareFromMenuRef.current = () => {
    if (tab !== 'system' && catalogSelection.length > 0) {
      const paths = [
        ...new Set(
          catalogSelection.flatMap((group) =>
            group.entries
              .map((entry) => comparePathForEntry(entry))
              .filter((item): item is string => Boolean(item)),
          ),
        ),
      ]
      void applyComparePaths(paths, catalogSelection.length > 1 ? 'replace' : 'family')
      return
    }
    setCompareOpen(true)
  }
  openComparePathsRef.current = (paths) => {
    void applyComparePaths(paths, paths.length > 1 ? 'files' : 'drop')
  }
  const systemSelection = selectedSystemList()
  const catalogPlan = catalogBatchPlan(catalogSelection, adobeAvailable)
  const systemPlan = systemBatchPlan(systemSelection)
  const catalogSummary = catalogBatchSummary(catalogSelection)
  const systemSummary = systemBatchSummary(systemSelection)
  const catalogSummaryParts = catalogBatchSummaryParts(catalogSelection)
  const systemSummaryParts = systemBatchSummaryParts(systemSelection)

  function keepCatalogSelectionByStatus(status: FontStatus) {
    const keys = catalogKeysForStatus(catalogSelection, status)
    if (!keys.length || sameKeys(selectedFamilyKeys, keys)) return
    const last = catalogSelection.find((group) => group.familyName === keys[keys.length - 1])
    setSelectedFamilyKeys(keys)
    setSelectedFamily(keys[keys.length - 1] ?? null)
    setSelectedEntryId(last?.entries[0]?.id ?? null)
    setSelectionAnchor(keys[keys.length - 1] ?? null)
    setInspectSelection(false)
  }

  function keepSystemSelectionByKind(kind: 'removable' | 'system') {
    const keys = systemKeysForKind(systemSelection, kind)
    if (!keys.length || sameKeys(selectedSystemKeys, keys)) return
    setSelectedSystemKeys(keys)
    setSelectedSystem(keys[keys.length - 1] ?? null)
    setSelectionAnchor(keys[keys.length - 1] ?? null)
    setInspectSelection(false)
  }
  const selectionCount = tab === 'system' ? systemSelection.length : catalogSelection.length
  const comparePair = tab !== 'system' && catalogSelection.length === 2
  const showInspector = inspectSelection && (selectionCount === 1 || comparePair)
  const showBatchBar = !showInspector && (selectionCount > 1 || (selectionCount === 1 && !inspectSelection))
  const hideBrowseGrid = inspectorHidesBrowseGrid(showInspector)
  const insetTrafficLights = hasInsetTrafficLights()
  const browseCount = tab === 'system' ? shownSystemGroups.length : visibleGroups.length
  const browseKeys = useMemo(
    () => (tab === 'system' ? shownSystemGroups : visibleGroups).map((group) => group.familyName),
    [tab, shownSystemGroups, visibleGroups],
  )
  // System cards have no "date added" row; counting it there over-measures the grid.
  const browseSubtitleShown = tab === 'system' ? showInstanceCounts : showAdded || showInstanceCounts
  const browseItemExtraLines = useMemo(() => {
    if (tab === 'system') {
      return shownSystemGroups.map((group) =>
        viewLayout === 'grid'
          ? systemGridExtraLines(group, { subtitle: showInstanceCounts, showSourcePath: showSources })
          : systemListExtraLines(group, { showSourcePath: showSources }),
      )
    }
    return visibleGroups.map((group) =>
      viewLayout === 'grid'
        ? catalogGridExtraLines(group, {
            retail,
            subtitle: showAdded || showInstanceCounts,
            showSourcePath: showSources,
          })
        : catalogListExtraLines(group, { retail, showSourcePath: showSources }),
    )
  }, [viewLayout, tab, shownSystemGroups, visibleGroups, showInstanceCounts, showSources, showAdded, retail])
  const libraryWindow = useLibraryWindow({
    count: browseCount,
    itemKeys: browseKeys,
    layout: viewLayout,
    previewSize: gridPreviewSize,
    extraLines: viewLayout === 'grid' ? (showSources ? 1 : 0) + (browseSubtitleShown ? 1 : 0) : 0,
    itemExtraLines: browseItemExtraLines,
    tab,
    sampleLines: viewLayout === 'text' ? estimateTextPreviewLines(sampleText, gridPreviewSize) : 1,
    viewportRef: libraryViewportRef,
    gridRef: libraryGridRef,
    enabled: tab !== 'activity',
    frozen: hideBrowseGrid,
  })
  const mountedCatalogGroups = useMemo(
    () =>
      tab === 'system' || tab === 'activity'
        ? []
        : sliceLibraryWindow(visibleGroups, libraryWindow.window.start, libraryWindow.window.end),
    [tab, visibleGroups, libraryWindow.window.start, libraryWindow.window.end],
  )
  const mountedSystemGroups = useMemo(
    () =>
      tab === 'system'
        ? sliceLibraryWindow(shownSystemGroups, libraryWindow.window.start, libraryWindow.window.end)
        : [],
    [tab, shownSystemGroups, libraryWindow.window.start, libraryWindow.window.end],
  )
  const previewCatalogEntries = useMemo(() => {
    if (tab === 'system') return EMPTY_CATALOG_ENTRIES
    const pinned = selectedFamily
      ? visibleGroups.filter((group) => group.familyName === selectedFamily)
      : []
    return catalogEntriesForPreviewCss(mountedCatalogGroups, pinned)
  }, [tab, mountedCatalogGroups, visibleGroups, selectedFamily])
  const previewSystemFaces = useMemo(() => {
    if (tab !== 'system') return EMPTY_SYSTEM_FACES
    const pinned = selectedSystem
      ? shownSystemGroups.filter((group) => group.familyName === selectedSystem)
      : []
    return systemFacesForPreviewCss(mountedSystemGroups, pinned)
  }, [tab, mountedSystemGroups, shownSystemGroups, selectedSystem])

  useEffect(() => {
    if (!scrollToFamily) return
    const groups = tab === 'system' ? shownSystemGroups : visibleGroups
    const viewport = libraryViewportRef.current
    const grid = libraryGridRef.current
    const layout = libraryWindow.layoutRef.current
    const node = document.querySelector(`[data-family-key="${CSS.escape(scrollToFamily)}"]`)
    const resolution = resolveScrollToFamily({
      target: scrollToFamily,
      groups,
      hasViewport: Boolean(viewport),
      rowHeight: layout.rowHeight,
      nodePresent: node instanceof HTMLElement,
    })
    if (resolution.action === 'defer') return
    if (resolution.action === 'computed' && viewport) {
      const top = libraryItemScrollTop(
        resolution.index,
        layout.columns,
        layout.rowHeight,
        layout.gap,
        layout.tops,
      )
      const offset = grid ? contentOffsetTop(grid, viewport) : 0
      viewport.scrollTo({ top: offset + top, behavior: 'smooth' })
    } else {
      node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    setScrollToFamily(null)
  }, [scrollToFamily, visibleGroups, shownSystemGroups, tab, libraryWindow.layoutRef])

  function closeInspector() {
    setInspectSelection(false)
    setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
    setInspectorPane('details')
  }

  function clearSelection() {
    setSelectedFamily(null)
    setSelectedFamilyKeys([])
    setSelectedEntryId(null)
    setSelectedSystem(null)
    setSelectedSystemKeys([])
    setSelectionAnchor(null)
    closeInspector()
  }

  applyMarqueeKeysRef.current = (keys: string[]) => {
    setInspectSelection(false)
    if (tab === 'system') {
      setSelectedSystemKeys((current) => (sameKeys(current, keys) ? current : keys))
      setSelectedSystem(keys[keys.length - 1] ?? null)
      setSelectionAnchor(keys[0] ?? null)
      return
    }
    setSelectedFamilyKeys((current) => (sameKeys(current, keys) ? current : keys))
    const last = keys[keys.length - 1] ?? null
    setSelectedFamily(last)
    const group = visibleGroups.find((item) => item.familyName === last)
    setSelectedEntryId(group?.entries[0]?.id ?? null)
    setSelectionAnchor(keys[0] ?? null)
  }

  function handleListPointerDown(event: PointerEvent<HTMLElement>) {
    if (dragging || event.button !== 0) return
    if (!canStartMarquee(event.target)) return

    const currentKeys = tab === 'system' ? selectedSystemKeys : selectedFamilyKeys
    const additive = event.metaKey || event.ctrlKey || event.shiftKey
    const downPreserves = clickPreservesSelection(event.target)
    let contextMenuOpened = false
    const startOrigin = libraryViewportRef.current
      ? scrollOriginOf(libraryViewportRef.current)
      : { left: 0, top: 0, width: 0, height: 0, scrollLeft: 0, scrollTop: 0 }
    const startContent = clientToContent(event.clientX, event.clientY, startOrigin)
    marqueeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startContentX: startContent.x,
      startContentY: startContent.y,
      lastX: event.clientX,
      lastY: event.clientY,
      additive,
      baseKeys: additive ? currentKeys : [],
      active: false,
    }

    const updateFromPoint = (x: number, y: number) => {
      const session = marqueeRef.current
      if (!session) return
      session.lastX = x
      session.lastY = y
      const distance = Math.hypot(x - session.startX, y - session.startY)
      if (!session.active) {
        if (distance < 5) return
        session.active = true
        suppressClickRef.current = true
        setInspectSelection(false)
      }
      const origin = libraryViewportRef.current ? scrollOriginOf(libraryViewportRef.current) : startOrigin
      const rect = marqueeClientRect(session.startContentX, session.startContentY, x, y, origin)
      const visible =
        origin.width > 0 && origin.height > 0 ? intersectRects(rect, viewportClientRect(origin)) : rect
      setMarqueeRect(visible ?? rect)
      const groups: Array<{ familyName: string }> = tab === 'system' ? shownSystemGroups : visibleGroups
      const grid = libraryGridRef.current
      const layout = { ...libraryWindow.layoutRef.current }
      if (grid) {
        const gridBox = grid.getBoundingClientRect()
        layout.originLeft = gridBox.left
        layout.originTop = gridBox.top
      }
      const hit = keysInMarquee(
        libraryCardRects(
          groups,
          layout,
          collectFamilyCardRects().map((item) => ({
            key: item.key,
            left: item.rect.left,
            top: item.rect.top,
            right: item.rect.right,
            bottom: item.rect.bottom,
          })),
        ),
        rect,
      )
      applyMarqueeKeysRef.current(mergeMarqueeSelection(session.baseKeys, hit, session.additive))
    }

    const onMove = (move: globalThis.PointerEvent) => {
      if (marqueeRef.current?.active) move.preventDefault()
      updateFromPoint(move.clientX, move.clientY)
    }
    let scrollRaf = 0
    const onScroll = () => {
      const session = marqueeRef.current
      if (!session?.active) return
      updateFromPoint(session.lastX, session.lastY)
      if (scrollRaf) return
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = 0
        const current = marqueeRef.current
        if (!current?.active) return
        updateFromPoint(current.lastX, current.lastY)
      })
    }
    const onContextMenu = () => {
      contextMenuOpened = true
    }
    const onUp = (up: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('contextmenu', onContextMenu, true)
      if (scrollRaf) {
        window.cancelAnimationFrame(scrollRaf)
        scrollRaf = 0
      }
      const session = marqueeRef.current
      marqueeRef.current = null
      setMarqueeRect(null)
      if (
        pointerUpClearsSelection({
          marqueeActive: Boolean(session?.active),
          downPreserves,
          contextMenuOpened,
          button: up.button,
          upPreserves: clickPreservesSelection(up.target),
        })
      ) {
        clearSelection()
        return
      }
      if (contextMenuOpened) {
        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 400)
        return
      }
      if (session?.active) {
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
      }
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('contextmenu', onContextMenu, true)
  }

  function selectAllVisible() {
    setInspectSelection(false)
    if (tab === 'system') {
      const keys = shownSystemGroups.map((group) => group.familyName)
      if (keys.length === 0) return
      setSelectedSystemKeys(keys)
      setSelectedSystem(keys[keys.length - 1] ?? null)
      setSelectionAnchor(keys[0] ?? null)
      return
    }
    const keys = visibleGroups.map((group) => group.familyName)
    if (keys.length === 0) return
    setSelectedFamilyKeys(keys)
    const last = visibleGroups[visibleGroups.length - 1]
    setSelectedFamily(last?.familyName ?? null)
    setSelectedEntryId(last?.entries[0]?.id ?? null)
    setSelectionAnchor(keys[0] ?? null)
  }


  const {
    uninstallGroup,
    deactivateGroup,
    reinstallGroup,
    forgetGroup,
    forgetEntry,
    removeSelected,
    installSelected,
    activateSelected,
    installOrActivateSelected,
    installGroupGuarded,
    installToAdobeFor,
    uninstallFromAdobeFor,
    uninstallInstanceFromAdobe,
    installInstanceGuarded,
    activateInstanceGuarded,
    deactivateInstance,
    uninstallInstance,
    installInstanceToAdobe,
    activateGroupGuarded,
    activateUntilQuitGroup,
    activateUntilQuitInstance,
    activateUntilQuitSelected,
    reinstallSelected,
    repairSelected,
    reinstallAllUpdates,
    reinstallFromMenuBar,
    forgetSelected,
    deleteFilesFor,
    deleteFilesSelected,
    uninstallAndRemoveFor,
    uninstallAndRemoveSelected,
    uninstallAndUnlinkFor,
    uninstallAndUnlinkSelected,
    uninstallSelected,
    uninstallFormatFrom,
    swapFormatFrom,
    swapInstanceFormat,
    deactivateSelected,
    showDoneToast,
    run,
  } = useFontActions({
    entries,
    setEntries: (update) => {
      if (typeof update === 'function') {
        setEntries(update)
        return
      }
      applyCatalog(update)
    },
    setSystemFaces,
    operations,
    setOperations,
    busyRef,
    setBusy,
    setActionStatus,
    setTab,
    setWatchFolderFilter,
    setHighlightOperation,
    selectedCatalogGroups,
    selectedSystemList,
    tab,
    allUpdates,
    setFormatPrompt,
    setReplacePrompt,
  })
  reinstallFromMenuBarRef.current = reinstallFromMenuBar

  async function markAllActivityRead() {
    try {
      const result = await api.markActivityRead()
      operationsRef.current = result.operations
      setOperations(result.operations)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not mark activity as read')
    }
  }

  async function clearAllActivity() {
    if (operations.length === 0) return
    const confirmed = window.confirm(
      'Clear all activity history? Undo will no longer be available for these actions.',
    )
    if (!confirmed) return
    try {
      const result = await api.clearActivity()
      operationsRef.current = result.operations
      setOperations(result.operations)
      setHighlightOperation(null)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not clear activity')
    }
  }

  async function createProjectWith(ids: string[], familyNames: string[], name = defaultProjectName(familyNames)) {
    try {
      const result = await api.createProject(name, ids)
      setProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)])
      setProjectFilter(result.project.id)
      setTab('library')
      setWatchFolderFilter(null)
      toast.success(`Created ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create project')
    }
  }

  function openNewProject(ids: string[], names: string[]) {
    setNewProjectSeed({ ids, names })
    setNewProjectOpen(true)
  }

  async function createProjectOfKind(name: string, kind: 'manual' | 'smart') {
    if (kind === 'smart') {
      setNewProjectOpen(false)
      setSmartEditorId(null)
      setSmartCreate({ name })
      return
    }
    try {
      const result = await api.createProject(name, newProjectSeed.ids)
      setProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)])
      setProjectFilter(result.project.id)
      setTab('library')
      setWatchFolderFilter(null)
      setNewProjectOpen(false)
      toast.success(`Created ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create project')
    }
  }

  async function submitSmartProject(input: { name: string; rules: SmartRuleSet }) {
    try {
      if (smartCreate) {
        const result = await api.createProject(input.name, [], { kind: 'smart', rules: input.rules })
        setProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)])
        setProjectFilter(result.project.id)
        setTab('library')
        setWatchFolderFilter(null)
        setSmartCreate(null)
        toast.success(`Created ${result.project.name}`)
        return
      }
      if (!editingSmartProject) return
      const result = await api.updateProject(editingSmartProject.id, {
        name: input.name,
        rules: input.rules,
      })
      setProjects((current) => current.map((item) => (item.id === result.project.id ? result.project : item)))
      setSmartEditorId(null)
      toast.success(`Updated ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the smart project')
    }
  }

  async function snapshotSmartProject(id: string) {
    try {
      const result = await api.snapshotProject(id)
      setProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)])
      setProjectFilter(result.project.id)
      setTab('library')
      setWatchFolderFilter(null)
      setSmartEditorId(null)
      toast.success(`Saved ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save snapshot')
    }
  }

  async function addFontsToProject(projectId: string, ids: string[]) {
    const project = projects.find((item) => item.id === projectId)
    if (!project || ids.length === 0) return
    if (isSmartProject(project)) {
      toast.message(`${project.name} fills itself from rules`)
      return
    }
    const next = uniqueMemberIds(
      project.members.map((member) => member.assetId),
      ids,
    )
    if (next.length === project.members.length) {
      toast.message(`Already in ${project.name}`)
      return
    }
    try {
      const result = await api.updateProject(projectId, { memberIds: next })
      setProjects((current) => current.map((item) => (item.id === result.project.id ? result.project : item)))
      toast.success(`Added to ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add to project')
    }
  }

  async function removeFontsFromProject(projectId: string, ids: string[]) {
    const project = projects.find((item) => item.id === projectId)
    if (!project || ids.length === 0 || isSmartProject(project)) return
    const next = removeMemberIds(
      project.members.map((member) => member.assetId),
      ids,
    )
    if (next.length === project.members.length) return
    try {
      const result = await api.updateProject(projectId, { memberIds: next })
      setProjects((current) => current.map((item) => (item.id === result.project.id ? result.project : item)))
      toast.success(`Removed from ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove from project')
    }
  }

  async function renameProject(id: string, name: string) {
    try {
      const result = await api.updateProject(id, { name })
      setProjects((current) => current.map((item) => (item.id === result.project.id ? result.project : item)))
      toast.success(`Renamed to ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not rename project')
    }
  }

  function beginFontDrag() {
    fontDragRef.current = true
    marqueeRef.current = null
    setMarqueeRect(null)
  }

  function endFontDrag() {
    fontDragRef.current = false
    clearFontDragImage()
  }

  async function removeProject(id: string) {
    const project = projects.find((item) => item.id === id)
    try {
      await api.deleteProject(id)
      setProjects((current) => current.filter((item) => item.id !== id))
      setProjectFilter((current) => (current === id ? null : current))
      toast.success(`Removed ${project?.name ?? 'project'}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove project')
    }
  }

  const savedFilters = settings?.savedFilters ?? []

  function persistLibraryFilters(next: LibraryFilter[]) {
    setLibraryFilters(next)
    localStorage.setItem(LIBRARY_FILTERS_KEY, JSON.stringify(next))
  }

  async function persistSavedFilters(next: SavedLibraryFilter[], done?: string) {
    try {
      const result = await api.updateSettings({ savedFilters: next })
      applySettings(result.settings)
      if (done) toast.success(done)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update saved filters')
    }
  }

  function createSavedFilterFromView() {
    void persistSavedFilters(
      createSavedFilter(savedFilters, {
        query,
        libraryFilters,
        watchFolder: watchFolderFilter,
      }),
      'Saved filter',
    )
  }

  function applySavedFilter(filter: SavedLibraryFilter) {
    const current = { query, libraryFilters, watchFolder: watchFolderFilter }
    setTab('library')
    setProjectFilter(null)
    if (savedFilterMatches(filter, current)) {
      const empty = emptyLibraryCriteria()
      setQuery(empty.query)
      persistLibraryFilters([...empty.libraryFilters])
      setWatchFolderFilter(empty.watchFolder)
      return
    }
    setQuery(filter.query)
    persistLibraryFilters(filter.libraryFilters)
    setWatchFolderFilter(filter.watchFolder)
  }

  async function persistSpecimen(next: PreviewPreferences) {
    const current = settingsRef.current
    if (!current) return
    applySettings({
      ...current,
      specimen: next,
    })
    try {
      const result = await api.updateSettings({ specimen: next })
      applySettings(result.settings)
    } catch {
      // Specimen text is remembered locally even if settings fail to persist.
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (renameEntry) return
      if (document.querySelector('[role="dialog"]')) return
      const action = shortcutAction(event, { suspended: compareOpenRef.current })
      if (!action) return
      if (action === 'collapse') {
        if (!inspectSelection) return
        if (document.querySelector('[data-radix-popper-content-wrapper], [role="menu"]')) return
        event.preventDefault()
        closeInspector()
        return
      }
      if (action === 'inspect') {
        if (selectionCount !== 1 && !comparePair) return
        event.preventDefault()
        if (!inspectSelection) {
          setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
          setInspectorPane('details')
          setInspectSelection(true)
        }
        return
      }
      if (action === 'specimen') {
        if (!inspectSelection) return
        event.preventDefault()
        setInspectorPane('tester')
        return
      }
      if (action === 'quickLook') {
        const hasFamily =
          (tab === 'library' && selectedFamilyKeys.length > 0) ||
          (tab === 'system' && selectedSystemKeys.length > 0)
        if (!hasFamily) return
        event.preventDefault()
        if (inspectSelection && inspectorPane === 'tester') {
          closeInspector()
          return
        }
        if (!inspectSelection) {
          setInspectorDensity(DEFAULT_INSPECTOR_DENSITY)
          setInspectSelection(true)
        }
        setInspectorPane('tester')
        return
      }
      event.preventDefault()
      if (action === 'remove') void removeSelected()
      if (action === 'install') void installOrActivateSelected()
      if (action === 'deactivate') void deactivateSelected()
      if (action === 'selectAll') selectAllVisible()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList)
    const documentPaths = documentPathsFrom(
      files.flatMap((file) => {
        const native = desktopPathForFile(file)
        return native && (isDocumentFontPath(native) || isDocumentFontPath(file.name)) ? [native] : []
      }),
    )
    if (documentPaths[0]) void openDocumentAt(documentPaths[0])
    const fontFiles = files.filter((file) => !isDocumentFontPath(file.name))
    if (fontFiles.length === 0) return
    const paths = withoutDocumentPaths(
      fontFiles
        .map((file) => desktopPathForFile(file))
        .filter((value): value is string => Boolean(value)),
    )
    queueFontWork(() => importDropped(paths, fontFiles, libraryProjectTarget()))
  }

  function libraryProjectTarget(): string | undefined {
    if (tab !== 'library' || !projectFilter) return undefined
    const project = projects.find((item) => item.id === projectFilter)
    if (!project || isSmartProject(project)) return undefined
    return project.id
  }

  async function openDocumentAt(filePath: string) {
    setDocumentBusy(true)
    try {
      setDocumentReport(await api.documentFonts(filePath))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read document fonts')
    } finally {
      setDocumentBusy(false)
    }
  }
  openDocumentAtRef.current = openDocumentAt

  async function openLiveDocument(
    fonts: readonly { postscriptName?: string; familyName?: string; styleName?: string }[],
  ) {
    setDocumentBusy(true)
    try {
      setDocumentReport(await api.documentLiveFonts(fonts))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read document fonts')
    } finally {
      setDocumentBusy(false)
    }
  }
  openLiveDocumentRef.current = openLiveDocument

  async function pickAndOpenDocument() {
    const pick = window.fontButlerDesktop?.pickDocument
    if (!pick) {
      toast.error(
        'Open a PDF, IDML, InDesign, Illustrator, Photoshop, Word, or PowerPoint document from the Cuttler app.',
      )
      return
    }
    const filePath = await pick()
    if (!filePath) return
    await openDocumentAt(filePath)
  }

  async function activateAvailableDocumentFonts(assetIds: string[]) {
    if (!documentReport) return
    const ids = assetIds.filter((id) => offAssetIds(documentReport.fonts).includes(id))
    if (ids.length === 0) return
    setDocumentBusy(true)
    try {
      await api.activateMany(ids)
      await refreshCatalog()
      setDocumentReport(
        documentReport.live
          ? await api.documentLiveFonts(documentReport.fonts)
          : await api.documentFonts(documentReport.path),
      )
      toast.success(ids.length === 1 ? 'Activated 1 font' : `Activated ${ids.length} fonts`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not activate fonts')
    } finally {
      setDocumentBusy(false)
    }
  }

  async function createDocumentProject(name: string) {
    if (!documentReport) return
    setDocumentBusy(true)
    try {
      const projectName = documentProjectName(documentReport.path, name)
      const result = documentReport.live
        ? await api.createLiveDocumentProject(projectName, documentReport.fonts)
        : await api.createDocumentProject(projectName, documentReport.path)
      setProjects((current) => [result.project, ...current.filter((item) => item.id !== result.project.id)])
      setProjectFilter(result.project.id)
      setTab('library')
      setWatchFolderFilter(null)
      setDocumentReport(null)
      toast.success(`Created ${result.project.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create project')
    } finally {
      setDocumentBusy(false)
    }
  }

  async function applyComparePaths(paths: string[], mode: 'drop' | 'family' | 'replace' | 'files') {
    const unique = [...new Set(paths.map((item) => item.trim()).filter(Boolean))]
    if (unique.length === 0) {
      setCompareOpen(true)
      return
    }
    try {
      const result = await api.inspectCompare(unique)
      if (result.errors.length > 0) toast.error(result.errors.slice(0, 3).join('\n'))
      setCompareModel((current) => {
        if (mode === 'replace') return replaceCompareFamilies(result.families)
        if (mode === 'family') return addCompareFamilies(current, result.families)
        if (mode === 'files') return replaceCompareFiles(result.families)
        return addDroppedFiles(current, result.families)
      })
      setCompareOpen(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not compare those fonts')
    }
  }

  async function openCompareFiles() {
    const pick = window.fontButlerDesktop?.pickCompareFonts
    if (!pick) {
      toast.message('Choose font files from the Cuttler app.')
      setCompareOpen(true)
      return
    }
    const picked = await pick()
    if (!picked || picked.length === 0) {
      setCompareOpen(true)
      return
    }
    await applyComparePaths(picked, picked.length > 1 ? 'files' : 'drop')
  }

  async function handleDrop(dataTransfer: DataTransfer, projectId?: string) {
    if (fontDragRef.current || hasFontButlerEntries(dataTransfer)) {
      setDragging(false)
      return
    }
    if (compareOpenRef.current) {
      try {
        const payload = await collectDropPayload(dataTransfer)
        setDragging(false)
        const paths = compareDropPaths({
          paths: payload.paths,
          folders: payload.folders,
          files: payload.files.map((file) => ({ name: file.name, path: desktopPathForFile(file) })),
        })
        if (paths.length === 0) {
          toast.message('Drop font files to compare them.')
          return
        }
        await applyComparePaths(paths, 'drop')
      } catch (error) {
        setDragging(false)
        toast.error(error instanceof Error ? error.message : 'Could not compare those fonts')
      }
      return
    }
    const targetProjectId = projectId ?? libraryProjectTarget()
    try {
      const payload = await collectDropPayload(dataTransfer)
      setDragging(false)
      const namedDocumentPaths = payload.files.flatMap((file) => {
        const native = desktopPathForFile(file)
        return native && isDocumentFontPath(file.name) ? [native] : []
      })
      const documentPaths = documentPathsFrom([...payload.paths, ...namedDocumentPaths])
      if (documentPaths.length > 0) {
        void openDocumentAt(documentPaths[0]!)
        if (documentPaths.length > 1) toast.message('Opened the first document.')
      }
      const fontFiles = payload.files.filter((file) => !isDocumentFontPath(file.name))
      let folders = withoutDocumentPaths(payload.folders)
      let paths = withoutDocumentPaths(payload.paths)
      if (paths.length === 0 && fontFiles.length === 0 && folders.length === 0) return
      const nativePaths = [...new Set([...folders, ...paths])]
      if (nativePaths.length > 0) {
        try {
          const inspected = await api.inspectDrop(nativePaths)
          folders = [...new Set([...folders, ...inspected.folders])]
          if (inspected.files.length > 0) {
            paths = inspected.files
          }
        } catch {
          // Keep the renderer payload when the API cannot stat native paths.
        }
      }
      if (folders.length === 0 && payload.hadDirectory && paths.length > 0) {
        const fallback = commonDroppedFolder(paths)
        if (fallback) folders = [fallback]
      }
      if (targetProjectId) {
        queueFontWork(() =>
          importDropped(
            importPathsForProjectDrop(paths, folders),
            fontFiles,
            targetProjectId,
          ),
        )
        return
      }
      if (folders.length > 0) {
        setFolderDrop({ folders, paths, files: fontFiles })
        return
      }
      queueFontWork(() => importDropped(paths, fontFiles))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add fonts')
      setDragging(false)
    }
  }

  function selectLibrary(folder: string | null) {
    setTab('library')
    setWatchFolderFilter(folder)
    setProjectFilter(null)
    if (folder === null) closeInspector()
  }

  function uninstallTestInstallPaths(paths: string[], label: string) {
    const unique = [...new Set(paths.filter(Boolean))]
    if (unique.length === 0) return
    void run(async () => {
      const result = await api.uninstallTestInstalls(unique)
      setTestInstallFonts(result.fonts)
    }, actionCopy('remove', label))
  }

  async function watchDroppedFolders(folders: string[], leftover: { paths: string[]; files: File[] }) {
    setFolderSetupRoots(folders)
    const loosePaths = leftover.paths.filter(
      (filePath) => !folders.some((folder) => isPathUnderFolder(filePath, folder)),
    )
    if (loosePaths.length || leftover.files.length) {
      queueFontWork(() => importDropped(loosePaths, leftover.files))
    }
  }

  function askImportPlan(plan: ImportPlan): Promise<ImportPlanDecision | null> {
    return enqueuePrompt((resolve) => {
      setImportPlan(plan)
      setImportPlanResolve(() => resolve)
    })
  }

  async function applyImportPlan(
    plan: ImportPlan,
    choices?: Record<string, ImportPlanItem['defaultChoice']>,
    familyName?: string,
  ) {
    const result = await api.applyPlan(plan.id, choices, {
      idempotencyKey: plan.id,
      familyName,
    })
    await refreshCatalog()
    const preview = result.entries.filter((entry) => entry.previewOnly).length
    const firstEntry = result.entries[0]
    const names = [...new Set(result.entries.map(familyNameOf))]
    if (result.entries.length) {
      setQuery('')
      setWatchFolderFilter(null)
      setTab('library')
      setSelectedFamily(names[0] ?? null)
      setSelectedFamilyKeys(names)
      setSelectionAnchor(names[0] ?? null)
      setInspectSelection(names.length === 1)
      setSelectedEntryId(result.entries[0]?.id ?? null)
      setScrollToFamily(names[0] ?? null)
    }
    showDoneToast(
      importDoneCopy({
        installed: result.succeeded > 0 && preview < result.succeeded,
        count: result.entries.length,
        name: firstEntry ? familyNameOf(firstEntry) : undefined,
        preview,
        skipped: result.skipped,
      }),
      result.failedIds,
      { operationId: result.operationId },
    )
    if (result.errors.length) toast.error(result.errors.join('\n'))
    return result
  }

  async function importDropped(
    paths: string[],
    files: File[],
    target?: string | { projectId?: string; newProjectName?: string },
  ) {
    const projectId = typeof target === 'string' ? target : target?.projectId
    const newProjectName = typeof target === 'object' ? target?.newProjectName : undefined
    const partitioned = partitionDropPayload(paths, files)
    const planPaths = planPathsForImport(paths, partitioned.paths)
    if (planPaths.length === 0 && partitioned.files.length === 0) {
      toast.error(emptyImportError([], 0))
      setDragging(false)
      return
    }
    busyRef.current = true
    setActionStatus('Planning import…')
    try {
      if (planPaths.length) {
        const plan = await api.planImport(planPaths)
        let imported: CatalogEntry[] = []
        let activePlan = plan
        const dropCollisions = plan.retailCollisions ?? []
        if (dropCollisions.length > 0) {
          setActionStatus(null)
          const decisions = await askDropRetailCollisions(dropCollisions)
          if (!decisions) return
          const replaceChoices: Record<string, RetailCollisionAction> = {}
          const skipped = new Set<string>()
          for (const [familyName, action] of Object.entries(decisions)) {
            if (action === 'keep') skipped.add(familyName)
            else replaceChoices[familyName] = 'replace'
          }
          if (Object.keys(replaceChoices).length) {
            const resolved = await api.retail.resolveDropCollisions(replaceChoices, {
              planId: plan.id,
              incoming: plan.items.map((item) => ({ familyName: item.familyName, path: item.path })),
            })
            setRetail(resolved.status)
            await refreshCatalog()
          }
          const remainingPaths = plan.items
            .filter((item) => !skipped.has(item.familyName ?? ''))
            .map((item) => item.path)
          if (remainingPaths.length === 0) return
          activePlan = await api.planImport(remainingPaths)
        }
        if (planNeedsReview(activePlan)) {
          setActionStatus(null)
          const decision = await askImportPlan(activePlan)
          if (!decision) return
          setActionStatus('Adding fonts…')
          imported = (await applyImportPlan(activePlan, decision.choices, decision.familyName)).entries
        } else if (!projectId || activePlan.items.some((item) => item.defaultChoice !== 'skip')) {
          setActionStatus('Adding fonts…')
          imported = (await applyImportPlan(activePlan)).entries
        }
        if (newProjectName) {
          const ids = memberIdsForProjectImport(activePlan, imported)
          if (ids.length === 0) {
            toast.error(emptyImportError([], partitioned.skippedWeb))
            return
          }
          await createProjectWith(
            ids,
            imported.map((entry) => familyNameOf(entry)),
            newProjectName,
          )
        } else if (projectId) {
          const ids = memberIdsForProjectImport(activePlan, imported)
          if (ids.length === 0) {
            toast.error(emptyImportError([], partitioned.skippedWeb))
            return
          }
          await addImportedFontsToProject(projectId, ids)
        }
        return
      }
      const result = await api.importFiles(partitioned.files)
      if (result.entries.length === 0) {
        toast.error(emptyImportError(result.errors, 0))
        return
      }
      const preview = result.entries.filter((entry) => entry.previewOnly).length
      const names = [...new Set(result.entries.map(familyNameOf))]
      setQuery('')
      setWatchFolderFilter(null)
      setTab('library')
      setSelectedFamily(names[0] ?? null)
      setSelectedFamilyKeys(names)
      setInspectSelection(names.length === 1)
      setSelectedEntryId(result.entries[0]?.id ?? null)
      setScrollToFamily(names[0] ?? null)
      toast.success(
        importDoneCopy({
          installed: settings?.installAfterUpload !== false,
          count: result.entries.length,
          name: familyNameOf(result.entries[0]),
          preview,
        }),
      )
      await refreshCatalog()
      if (newProjectName) {
        await createProjectWith(
          result.entries.map((entry) => entry.id),
          names,
          newProjectName,
        )
      } else if (projectId) {
        await addImportedFontsToProject(
          projectId,
          result.entries.map((entry) => entry.id),
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add fonts')
    } finally {
      if (isLastQueuedFontAction()) {
        busyRef.current = false
        setActionStatus(null)
      }
      setDragging(false)
    }
  }

  async function addImportedFontsToProject(projectId: string, ids: string[]) {
    await addFontsToProject(projectId, ids)
    setProjectFilter(projectId)
    setWatchFolderFilter(null)
    setTab('library')
  }

  async function revealCatalog(entry: CatalogEntry, which: 'source' | 'installed' = 'installed') {
    try {
      const result = await api.reveal({ id: entry.id, which })
      toast.message(`Showing ${result.path}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not show file')
    }
  }

  function revealCatalogInstance(
    entryId: string,
    which: 'source' | 'installed',
    entries: CatalogEntry[],
  ) {
    const entry = entries.find((item) => item.id === entryId)
    if (!entry) return
    if (which === 'installed' && !hasManagedInstall(entry)) return
    if (which === 'source' && !entryHasTrackedSource(entry)) return
    void revealCatalog(entry, which)
  }

  async function revealSystem(path: string) {
    try {
      const result = await api.reveal({ path })
      toast.message(`Showing ${result.path}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not show file')
    }
  }

  async function revealWatchFolder(folder: string) {
    try {
      const result = await api.reveal({ path: folder })
      toast.message(`Showing ${result.path}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not show folder')
    }
  }

  async function removeWatchFolder(folder: string) {
    try {
      const result = await api.updateSettings({
        watchFolders: watchFolders.filter((item) => item !== folder),
      })
      applySettings(result.settings)
      if (watchFolderFilter === folder) setWatchFolderFilter(null)
      toast.success(`Stopped watching ${watchFolderName(folder)}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove watch folder')
    }
  }

  const selectedProject = projects.find((item) => item.id === projectFilter) ?? null
  const selectedSmartProject = selectedProject && isSmartProject(selectedProject) ? selectedProject : null
  const editingSmartProject = projects.find((item) => item.id === smartEditorId) ?? null
  const newProjectName = defaultProjectName(newProjectSeed.names)

  return (
    <LatinPreviewProvider text={latinPreviewText(settings?.latinPreview)}>
      <FileDropSurface
        className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground md:flex-row"
        dragging={dragging}
        ignoreRef={fontDragRef}
        label={
          compareOpen
            ? 'Drop font files to compare them'
            : tab === 'library' && selectedProject && !selectedSmartProject
              ? `Drop fonts or folders to add them to ${selectedProject.name}`
              : 'Drop fonts or folders to add them'
        }
        onDraggingChange={setDragging}
        onDrop={(dataTransfer) => {
          void handleDrop(dataTransfer)
        }}
      >
        <FontFaceStyles
          entries={previewCatalogEntries}
          catalog={entries}
          systemFaces={previewSystemFaces}
          systemCatalog={systemFaces}
        />
        <Sidebar
          query={query}
          onQueryChange={setQuery}
          searchTokens={searchTokens}
          onSearchTokensChange={setSearchTokens}
          tab={tab}
          onTabChange={(next) => {
            setTab(next)
            if (next !== 'library') setWatchFolderFilter(null)
            if (next === 'library') setProjectFilter(null)
          }}
          watchFolders={watchFolders}
          watchFolderFilter={watchFolderFilter}
          watchFolderCounts={watchFolderCounts}
          onSelectWatchFolder={selectLibrary}
          onRevealWatchFolder={(folder) => void revealWatchFolder(folder)}
          onRemoveWatchFolder={(folder) => void removeWatchFolder(folder)}
          folders={settings?.folders}
          projects={projects}
          projectFilter={projectFilter}
          onSelectProject={(id) => {
            setProjectFilter((current) => (current === id ? null : id))
            setTab('library')
            setWatchFolderFilter(null)
          }}
          onActivateProject={(id) =>
            void run(() => api.activateProject(id), { pending: 'Activating project…', done: 'Activated project' })
          }
          onDeactivateProject={(id) =>
            void run(() => api.deactivateProject(id), { pending: 'Releasing project…', done: 'Released project' })
          }
          onRenameProject={(id, name) => void renameProject(id, name)}
          onAddFontsToProject={(id, ids) => void addFontsToProject(id, ids)}
          onDropFilesOnProject={(id, dataTransfer) => void handleDrop(dataTransfer, id)}
          onRemoveProject={(id) => void removeProject(id)}
          onCreateProject={() =>
            openNewProject(
              catalogSelection.flatMap(entryIds),
              catalogSelection.map((group) => group.familyName),
            )
          }
          onOpenDocument={() => void pickAndOpenDocument()}
          onImportLibrary={() => {
            setLibraryImportSession((value) => value + 1)
            setLibraryImportOpen(true)
          }}
          projectMembershipCounts={projectMembershipCounts}
          onEditSmartProject={(id) => setSmartEditorId(id)}
          onSnapshotProject={(id) => void snapshotSmartProject(id)}
          tagDefinitions={familyTagDefs}
          tagAssignments={familyTagAssignments}
          watchFolderFamilyKeys={watchFolderFamilyKeys}
          projectFamilyKeys={projectFamilyKeys}
          onSetFamilyTag={(keys, tagId, present) => {
            if (present) tagFamilies(keys, tagId)
            else void persistFamilyTag(keys, tagId, false)
          }}
          onCreateFamilyTag={(keys) => {
            if (keys.length === 0) {
              toast.message('No families to tag')
              return
            }
            setTagNameRequest({ mode: 'create', familyKeys: keys })
          }}
          onEditFamilyTag={editFamilyTag}
          onDeleteFamilyTag={(tagId) => void deleteFamilyTag(tagId)}
          savedFilters={savedFilters}
          onSelectSavedFilter={applySavedFilter}
          onCreateSavedFilter={createSavedFilterFromView}
          onRenameSavedFilter={(id, name) =>
            void persistSavedFilters(renameSavedFilter(savedFilters, id, name), `Renamed to ${name}`)
          }
          onRemoveSavedFilter={(id) => {
            const name = savedFilters.find((item) => item.id === id)?.name
            void persistSavedFilters(deleteSavedFilter(savedFilters, id), `Removed ${name ?? 'saved filter'}`)
          }}
          libraryFilters={libraryFilters}
          libraryFilterCounts={libraryFilterCounts}
          onLibraryFiltersChange={(next) => {
            persistLibraryFilters(next)
          }}
          duplicatesCount={duplicates.length}
          onOpenDuplicates={() => setDuplicatesOpen(true)}
          counts={tabCounts}
          activityOperations={operations}
          activityEntries={entries}
          onOpenActivity={() => {
            setTab('activity')
            setActivityFocusRequest((value) => value + 1)
          }}
          onUndoActivity={(id) =>
            void run(() => api.undo(id), { pending: 'Undoing…', done: 'Undid the last change' })
          }
          onMarkActivityRead={() => void markAllActivityRead()}
          onClearActivity={() => void clearAllActivity()}
          hasAppUpdate={Boolean(appUpdate?.updateAvailable)}
          hasFontUpdates={allUpdates.length > 0}
          searching={searching}
          retailPending={retailUpdateCount(retail)}
          retailSyncing={Boolean(retail?.progress && retail.progress.total > 0)}
          retailEnabled={Boolean(retail?.enabled)}
          retailBusy={retailBusy}
          retailCount={watchFolderCounts[RETAIL_LIBRARY_FILTER] ?? 0}
          retailTrial={retail?.mode === 'trial'}
          testInstallCount={watchFolderCounts[TEST_INSTALL_FILTER] ?? 0}
          onSyncRetail={() => void syncRetail()}
          onReinstallAllUpdates={() => void reinstallAllUpdates()}
          appUpdateVersion={appUpdate?.latestVersion}
          appUpdateInstall={appUpdateInstall}
          onInstallAppUpdate={() => {
            void installAppUpdate()
          }}
          onOpenSettings={() => {
            setSettingsFocusAppUpdate(Boolean(appUpdate?.updateAvailable))
            setSettingsFocusWatchFolders(false)
            setSettingsFocusFinderSync(false)
            setSettingsOpen(true)
          }}
          onOpenWatchFoldersSettings={() => {
            setSettingsFocusAppUpdate(false)
            setSettingsFocusWatchFolders(true)
            setSettingsFocusFinderSync(false)
            setSettingsOpen(true)
          }}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div
            className={cn(
              'relative flex min-h-0 min-w-0 flex-1 flex-col',
              hideBrowseGrid && 'hidden',
            )}
          >
          <section
            className={cn('flex min-h-0 min-w-0 flex-1 flex-col', marqueeRect && 'select-none')}
            onPointerDown={handleListPointerDown}
          >
            {tab !== 'activity' && (
              <div
                data-keep-selection=""
                data-no-marquee=""
                className={cn(
                  'relative shrink-0 space-y-3 bg-background px-3 pt-3 pb-3',
                  insetTrafficLights && 'app-region-drag',
                )}
              >
                {!searching && allUpdates.length > 0 && tab !== 'updates' ? (
                  <Button
                    type="button"
                    size="sm"
                    className="app-region-no-drag absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border-0 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-400 dark:hover:bg-amber-900"
                    onClick={() => {
                      setTab('updates')
                      setWatchFolderFilter(null)
                    }}
                  >
                    <RefreshCw />
                    {allUpdates.length === 1
                      ? 'Font update available'
                      : `${allUpdates.length} font updates available`}
                  </Button>
                ) : tab === 'updates' && updateGroups.length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    className="app-region-no-drag absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-full border-0 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-400 dark:hover:bg-amber-900"
                    onClick={() => void reinstallAllUpdates()}
                  >
                    <RefreshCw />
                    Reinstall all
                  </Button>
                ) : null}
                <ViewOptions
                    layout={viewLayout}
                    onLayoutChange={(next) => {
                      setViewLayout(next)
                      localStorage.setItem('font-butler-view-layout', next)
                      void persistPreferences({ defaultView: next })
                    }}
                    sortMode={sortMode}
                    onSortModeChange={(next) => {
                      setSortMode(next)
                      localStorage.setItem('font-butler-sort', next)
                      void persistPreferences({ defaultSort: next })
                    }}
                    showSources={showSources}
                    onShowSourcesChange={(next) => {
                      setShowSources(next)
                      localStorage.setItem('font-butler-show-sources', String(next))
                    }}
                    showSourcesToggle
                    showAdded={showAdded}
                    onShowAddedChange={(next) => {
                      setShowAdded(next)
                      localStorage.setItem('font-butler-show-added', String(next))
                    }}
                    showInstanceCounts={showInstanceCounts}
                    onShowInstanceCountsChange={(next) => {
                      setShowInstanceCounts(next)
                      localStorage.setItem('font-butler-show-instance-counts', String(next))
                    }}
                    hideDestinations={hideDestinations}
                    onHideDestinationsChange={(next) => {
                      setHideDestinations(next)
                      localStorage.setItem('font-butler-hide-destinations', String(next))
                    }}
                    hideFormats={hideFormats}
                    onHideFormatsChange={(next) => {
                      setHideFormats(next)
                      localStorage.setItem('font-butler-hide-formats', String(next))
                    }}
                    previewSize={gridPreviewSize}
                    onPreviewSizeChange={(next) => {
                      setGridPreviewSize(next)
                      localStorage.setItem(GRID_PREVIEW_SIZE_KEY, String(next))
                    }}
                    sampleLanguage={sampleLanguage}
                    onSampleLanguageChange={chooseSampleLanguage}
                  />
                {tab === 'system' && !query.trim() && systemGroups.length > shownSystemGroups.length && (
                  <p className="text-sm text-muted-foreground">
                    Showing {shownSystemGroups.length} of {systemGroups.length} families. Search to jump to
                    the rest.
                  </p>
                )}
                {tab === 'library' && selectedSmartProject ? (
                  <SmartProjectBar
                    summary={smartRuleSummary(selectedSmartProject.rules)}
                    count={projectMembershipCounts[selectedSmartProject.id] ?? 0}
                    active={selectedSmartProject.desiredActive}
                    onEdit={() => setSmartEditorId(selectedSmartProject.id)}
                    onSnapshot={() => void snapshotSmartProject(selectedSmartProject.id)}
                  />
                ) : null}
              </div>
            )}
            <ScrollArea className="min-h-0 flex-1" viewportRef={libraryViewportRef}>
              <div
                className={cn(
                  'flex min-h-full flex-col',
                  tab !== 'activity' && 'p-3',
                  showBatchBar && tab !== 'activity' && 'pb-24',
                )}
              >
                {!loading && tab === 'updates' && retailUpdateCount(retail) > 0 && retail ? (
                  <div className="pt-3">
                    <RetailUpdateCard
                      status={retail}
                      busy={retailBusy}
                      onSync={() => void syncRetail()}
                      onOpenSettings={() => {
                        setSettingsFocusAppUpdate(false)
                        setSettingsFocusWatchFolders(true)
                        setSettingsFocusFinderSync(false)
                        setSettingsOpen(true)
                      }}
                    />
                  </div>
                ) : null}
                {error && (
                  <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
                )}
                {!loading && tab === 'activity' && (
                  <ActivityView
                    operations={visibleOperations}
                    query={query}
                    entries={entries}
                    highlightId={highlightOperation}
                    focusRequest={activityFocusRequest}
                    onFocusHandled={consumeActivityFocus}
                    onUndo={(id) =>
                      void run(() => api.undo(id), { pending: 'Undoing…', done: 'Undid the last change' })
                    }
                    onMarkAllRead={() => void markAllActivityRead()}
                    onClearAll={() => void clearAllActivity()}
                  />
                )}
                {!loading && tab !== 'system' && tab !== 'activity' && visibleGroups.length === 0 && (
                  searching ? (
                    <p className="px-2 py-12 text-center text-sm text-muted-foreground">
                      {tab === 'updates' ? 'No updates match this search.' : 'No fonts match this search.'}
                    </p>
                  ) : tab === 'library' && libraryGroupsUnfiltered.length > 0 && libraryFilters.length > 0 ? (
                    <p className="px-2 py-12 text-center text-sm text-muted-foreground">
                      No fonts match these filters.
                    </p>
                  ) : tab === 'updates' && allUpdates.length > 0 ? (
                    <p className="px-2 py-12 text-center text-sm text-muted-foreground">
                      No updates match this search.
                    </p>
                  ) : (
                    <EmptyState
                      tab={tab}
                      watchFolderName={
                        tab === 'library' && watchFolderFilter
                          ? libraryFolderFilterLabel(watchFolderFilter, watchFolders)
                          : null
                      }
                      projectName={tab === 'library' ? selectedProject?.name : null}
                      smartProject={tab === 'library' && Boolean(selectedSmartProject)}
                      onPickFiles={(files) => void handleFiles(files)}
                    />
                  )
                )}
                {!loading && tab === 'system' && systemGroups.length === 0 && (
                  <p className="px-2 py-12 text-center text-sm text-muted-foreground">
                    {searching ? 'No fonts match this search.' : 'No fonts found in the system folders.'}
                  </p>
                )}
                {!loading && missingSourceCount > 0 && tab !== 'system' && tab !== 'updates' && tab !== 'activity' && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2">
                    <p className="text-sm text-muted-foreground">
                      {missingSourceCount}{' '}
                      {missingSourceCount === 1 ? 'font has' : 'fonts have'} a missing source file.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => api.forgetMissingSources(),
                          actionCopy(
                            'forget',
                            `${missingSourceCount} missing ${missingSourceCount === 1 ? 'font' : 'fonts'}`,
                          ),
                        )
                      }
                    >
                      Remove all missing sources
                    </Button>
                  </div>
                )}
                <div ref={libraryGridRef} style={libraryWindow.gridStyle}>
                  {tab === 'system'
                    ? mountedSystemGroups.map((group) => {
                        const inSelection = systemSelection.some((item) => item.key === group.key)
                        return (
                        <SystemCard
                          key={group.key}
                          previewRequest={previewRequest}
                          layout={viewLayout}
                          previewSize={gridPreviewSize}
                          sampleText={sampleText}
                          sampleLanguage={sampleLanguage}
                          onSampleTextChange={editSampleText}
                          group={group}
                          showSourcePath={showSources}
                          showInstanceCounts={showInstanceCounts}
                          hideFormats={hideFormats}
                          selected={inSelection || selectedSystemGroup?.key === group.key}
                          busy={busy}
                          batch={systemSelection.length > 1 && inSelection ? systemPlan : null}
                          onSelect={(event) => handleSystemSelect(group, event)}
                          onInspect={() => inspectSystemGroup(group)}
                          onReveal={() => {
                            setSelectedSystem(group.familyName)
                            void revealSystem(group.faces[0].path)
                          }}
                          onUninstall={() =>
                            systemSelection.length > 1 && inSelection
                              ? void uninstallSelected()
                              : void run(async () => {
                                  for (const face of uniquePaths(group.faces)) {
                                    await api.uninstallSystem(face)
                                  }
                                  setSystemFaces((await api.system()).faces)
                                }, actionCopy('remove', group.familyName))
                          }
                          onDeactivate={() =>
                            systemSelection.length > 1 && inSelection
                              ? void deactivateSelected()
                              : void run(async () => {
                                  for (const face of uniquePaths(group.faces)) {
                                    await api.deactivateSystem(face)
                                  }
                                  setSystemFaces((await api.system()).faces)
                                }, actionCopy('deactivate', group.familyName))
                          }
                        />
                        )
                      })
                    : mountedCatalogGroups.map((group) => {
                        const inSelection = catalogSelection.some((item) => item.key === group.key)
                        const useBatch = catalogSelection.length > 1 && inSelection
                        return (
                        <LibraryCard
                          key={group.key}
                          previewRequest={previewRequest}
                          layout={viewLayout}
                          previewSize={gridPreviewSize}
                          sampleText={sampleText}
                          sampleLanguage={sampleLanguage}
                          onSampleTextChange={editSampleText}
                          group={group}
                          retail={retail}
                          showSourcePath={showSources}
                          showAddedAt={showAdded}
                          showInstanceCounts={showInstanceCounts}
                          hideDestinations={hideDestinations}
                          hideFormats={hideFormats}
                          selected={inSelection || selectedGroup?.key === group.key}
                          selectedEntryId={selectedEntryId}
                          batch={useBatch ? catalogPlan : null}
                          onSelect={(event) => handleCatalogSelect(group, event)}
                          onInspect={() => selectGroup(group)}
                          onSelectEntry={setSelectedEntryId}
                          onEnsureSelected={() => {
                            if (!inSelection) {
                              setSelectedFamily(group.familyName)
                              setSelectedFamilyKeys([group.familyName])
                              setSelectionAnchor(group.familyName)
                              setSelectedEntryId(group.entries[0]?.id ?? null)
                            }
                            setInspectSelection(false)
                          }}
                          busy={busy}
                          uninstallOnly={testInstallActive}
                          onInstall={() =>
                            useBatch ? void installSelected() : void installGroupGuarded(group)
                          }
                          onInstallAs={() => {
                            setBakeRenameFeatures(null)
                            setRenameEntry(selectedEntry ?? group.entries[0])
                          }}
                          onInstallToAdobe={() =>
                            useBatch
                              ? void installToAdobeFor(catalogSelection)
                              : void installToAdobeFor([group])
                          }
                          onInstallInstance={(entryId) => void installInstanceGuarded(entryId)}
                          onActivateInstance={(entryId) => void activateInstanceGuarded(entryId)}
                          onActivateUntilQuitInstance={(entryId) => void activateUntilQuitInstance(entryId)}
                          onDeactivateInstance={(entryId) => void deactivateInstance(entryId)}
                          onUninstallInstance={(entryId) => {
                            if (testInstallActive) {
                              const entry = group.entries.find((item) => item.id === entryId)
                              if (entry) uninstallTestInstallPaths([entry.sourcePath], familyNameOf(entry))
                              return
                            }
                            void uninstallInstance(entryId)
                          }}
                          onInstallInstanceToAdobe={(entryId) => void installInstanceToAdobe(entryId)}
                          onUninstallInstanceFromAdobe={(entryId) => void uninstallInstanceFromAdobe(entryId)}
                          onSwapInstanceFormat={(entryId) => void swapInstanceFormat(entryId)}
                          adobeAvailable={adobeAvailable}
                          onReinstall={() =>
                            useBatch
                              ? void reinstallSelected()
                              : void run(() => reinstallGroup(group), actionCopy('reinstall', group.familyName))
                          }
                          onLocateSource={() => {
                            const target = group.entries.find(needsLocateSource) ?? group.entries[0]
                            if (!target) return
                            setRelinkMode(target.sourceAvailability === 'none' ? 'link' : 'locate')
                            setRelinkEntry(target)
                          }}
                          onUninstall={() => {
                            if (testInstallActive) {
                              const groups = useBatch ? catalogSelection : [group]
                              uninstallTestInstallPaths(
                                groups.flatMap((item) => item.entries.map((entry) => entry.sourcePath)),
                                useBatch ? `${groups.length} families` : group.familyName,
                              )
                              return
                            }
                            if (useBatch) {
                              void uninstallSelected()
                            } else {
                              void run(() => uninstallGroup(group), actionCopy('remove', group.familyName), {
                                undo: 'uninstall',
                              })
                            }
                          }}
                          onUninstallFormat={(format) =>
                            uninstallFormatFrom(useBatch ? catalogSelection : [group], format)
                          }
                          onUninstallAndRemove={() => {
                            if (useBatch) {
                              void uninstallAndRemoveSelected()
                              return
                            }
                            void uninstallAndRemoveFor([group])
                          }}
                          onUninstallAndUnlink={() => {
                            if (useBatch) {
                              void uninstallAndUnlinkSelected()
                              return
                            }
                            void uninstallAndUnlinkFor([group])
                          }}
                          onUninstallFromAdobe={() =>
                            useBatch
                              ? void uninstallFromAdobeFor(catalogSelection)
                              : void uninstallFromAdobeFor([group])
                          }
                          onDeactivate={() =>
                            useBatch
                              ? void deactivateSelected()
                              : void run(() => deactivateGroup(group), actionCopy('deactivate', group.familyName))
                          }
                          onActivate={() =>
                            useBatch ? void activateSelected() : void activateGroupGuarded(group)
                          }
                          onActivateUntilQuit={() =>
                            useBatch ? void activateUntilQuitSelected() : void activateUntilQuitGroup(group)
                          }
                          onSwitch={
                            familyHasSwitch(group, entries)
                              ? () => {
                                  const switchable = switchableEntries(group, entries)
                                  const target =
                                    switchable.find((entry) => entry.id === selectedEntryId) ?? switchable[0]
                                  if (!target) return
                                  void run(
                                    () => api.switchTo(target.id),
                                    { pending: 'Switching…', done: 'Switched active copy' },
                                  )
                                }
                              : undefined
                          }
                          onFormatSwap={() => swapFormatFrom(group)}
                          onReveal={() => {
                            const entry = catalogRevealEntry(
                              group,
                              selectedEntry,
                              'installed',
                            )
                            if (entry) void revealCatalog(entry, 'installed')
                          }}
                          onRevealSource={() => {
                            const entry = catalogRevealEntry(group, selectedEntry, 'source')
                            if (entry) void revealCatalog(entry, 'source')
                          }}
                          onForget={() => {
                            if (useBatch) {
                              void forgetSelected()
                              return
                            }
                            void run(() => forgetGroup(group), actionCopy('forget', group.familyName))
                          }}
                          onDeleteFiles={() => {
                            if (useBatch) {
                              void deleteFilesSelected()
                              return
                            }
                            void deleteFilesFor([group])
                          }}
                          onTurnRetailSyncOff={
                            retailOptOutNames(group.entries).length
                              ? () =>
                                  void turnRetailSyncOff(
                                    retailOptOutNames(
                                      useBatch
                                        ? catalogSelection.flatMap((item) => item.entries)
                                        : group.entries,
                                    ),
                                  )
                              : undefined
                          }
                          onTurnInstanceRetailSyncOff={
                            retailOptOutNames(group.entries).length
                              ? (entryId) => {
                                  const entry = group.entries.find((item) => item.id === entryId)
                                  if (!entry) return
                                  void turnRetailSyncOff(retailOptOutNames([entry]))
                                }
                              : undefined
                          }
                          onRevealInstance={(entryId, which) =>
                            revealCatalogInstance(entryId, which, group.entries)
                          }
                          projects={projects.filter((project) => !isSmartProject(project))}
                          projectFilter={projectFilter}
                          dragIds={useBatch ? catalogSelection.flatMap(entryIds) : entryIds(group)}
                          projectFamilyNames={
                            useBatch
                              ? catalogSelection.map((item) => item.familyName)
                              : [group.familyName]
                          }
                          onAddToProject={(id, ids) => void addFontsToProject(id, ids)}
                          onRemoveFromProject={(id, ids) => void removeFontsFromProject(id, ids)}
                          onCreateProjectFromCard={(ids, familyNames) => openNewProject(ids, familyNames)}
                          compareLabel={useBatch ? 'Compare' : 'Add to Compare'}
                          onCompare={() => {
                            const groups = useBatch ? catalogSelection : [group]
                            const paths = [
                              ...new Set(
                                groups.flatMap((item) =>
                                  item.entries
                                    .map((entry) => comparePathForEntry(entry))
                                    .filter((filePath): filePath is string => Boolean(filePath)),
                                ),
                              ),
                            ]
                            void applyComparePaths(paths, groups.length > 1 ? 'replace' : 'family')
                          }}
                          onFontDragStart={beginFontDrag}
                          onFontDragEnd={endFontDrag}
                          tagDefinitions={familyTagDefs}
                          tagAssignments={familyTagAssignments}
                          appliedTagIds={appliedTagIdsByFamily.get(group.key) ?? EMPTY_TAG_IDS}
                          familyRating={detailForFamily(familyDetails, group.key)?.rating ?? null}
                          tagFamilyKeys={useBatch ? catalogSelection.map((item) => item.key) : [group.key]}
                          onSetFamilyTag={(tagId, present) =>
                            void persistFamilyTag(
                              useBatch ? catalogSelection.map((item) => item.key) : [group.key],
                              tagId,
                              present,
                            )
                          }
                          onCreateFamilyTag={() =>
                            setTagNameRequest({
                              mode: 'create',
                              familyKeys: useBatch ? catalogSelection.map((item) => item.key) : [group.key],
                            })
                          }
                          onEditFamilyTag={editFamilyTag}
                          onDeleteFamilyTag={(tagId) => void deleteFamilyTag(tagId)}
                        />
                        )
                      })}
                </div>
                <div className="min-h-8 flex-1" aria-hidden />
              </div>
            </ScrollArea>
          </section>
          <BatchActionBarContainer open={showBatchBar}>
            {tab === 'system' ? (
              <BatchActionBar
                count={systemPlan.count}
                parts={systemSummaryParts.map((part) => ({
                  id: part.kind,
                  count: part.count,
                  label: part.label,
                }))}
                onFilter={(id) => {
                  if (id === 'removable' || id === 'system') keepSystemSelectionByKind(id)
                }}
              >
                <SystemBatchButtons
                  plan={systemPlan}
                  busy={busy}
                  onDeactivate={() => void deactivateSelected()}
                  onUninstall={() => void uninstallSelected()}
                />
              </BatchActionBar>
            ) : (
              <BatchActionBar
                count={catalogPlan.count}
                parts={catalogSummaryParts.map((part) => ({
                  id: part.status,
                  count: part.count,
                  label: part.label,
                }))}
                onFilter={(id) => keepCatalogSelectionByStatus(id as FontStatus)}
              >
                <div className="flex flex-wrap items-center gap-2">
                <FamilyTagBatchButton
                  definitions={familyTagDefs}
                  assignments={familyTagAssignments}
                  familyKeys={catalogSelection.map((item) => item.key)}
                  disabled={busy}
                  onSet={(tagId, present) =>
                    void persistFamilyTag(catalogSelection.map((item) => item.key), tagId, present)
                  }
                  onCreate={() =>
                    setTagNameRequest({
                      mode: 'create',
                      familyKeys: catalogSelection.map((item) => item.key),
                    })
                  }
                  onEdit={editFamilyTag}
                  onDelete={(tagId) => void deleteFamilyTag(tagId)}
                />
                <CatalogBatchButtons
                  plan={catalogPlan}
                  busy={busy}
                  onInstall={() => void installSelected()}
                  onInstallAs={() => {
                    const group = catalogSelection[0]
                    if (!group) return
                    setBakeRenameFeatures(null)
                    setRenameEntry(selectedEntry ?? group.entries[0])
                  }}
                  onActivate={() => void activateSelected()}
                  onDeactivate={() => void deactivateSelected()}
                  onUninstall={() => void uninstallSelected()}
                  onUninstallAndUnlink={() => void uninstallAndUnlinkSelected()}
                  onUninstallAndRemove={() => void uninstallAndRemoveSelected()}
                  onUninstallFromAdobe={() => void uninstallFromAdobeFor(catalogSelection)}
                  onReinstall={() => void reinstallSelected()}
                  onRepair={() => void repairSelected()}
                  onForget={() => void forgetSelected()}
                  onDeleteFiles={() => void deleteFilesSelected()}
                  formatSwap={
                    catalogSelection.length === 1
                      ? formatSwap(catalogSelection[0]!.entries)
                      : null
                  }
                  onFormatSwap={() => {
                    const group = catalogSelection[0]
                    if (group) swapFormatFrom(group)
                  }}
                  splitMenuPlacement="up"
                />
                </div>
              </BatchActionBar>
            )}
          </BatchActionBarContainer>
          </div>
          {showInspector && (
          <div
            data-keep-selection=""
            className="z-20 flex min-h-0 min-w-0 flex-1 flex-col bg-background"
            role="region"
            aria-label="Font details"
          >
            <div
              className={cn(
                'grid shrink-0 grid-cols-[2.25rem_1fr_2.25rem] items-center px-5 pt-2',
                insetTrafficLights && 'app-region-drag',
              )}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 px-0"
                    aria-label="Back to grid"
                    onClick={closeInspector}
                  >
                    <ArrowLeft />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Back to grid</TooltipContent>
              </Tooltip>
              <div className="flex justify-center">
                <InspectorTabList
                  tablistId={inspectorTablistId}
                  tabs={inspectorPaneTabs(tab !== 'system')}
                  value={inspectorPane}
                  onChange={setInspectorPane}
                />
              </div>
              <div />
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
            <Inspector
              density={inspectorDensity}
              pane={inspectorPane}
              onPaneChange={setInspectorPane}
              tablistId={inspectorTablistId}
              group={tab === 'system' ? null : selectedGroup}
              retail={retail}
              entry={tab === 'system' ? null : selectedEntry}
              statusSummary={selectedGroup ? familyStatusSummary(selectedGroup) : null}
              selectedEntryId={selectedEntryId}
              onSelectEntry={setSelectedEntryId}
              instanceActions={
                selectedGroup
                  ? {
                      entries: selectedGroup.entries,
                      busy,
                      onInstall: (entryId) => void installInstanceGuarded(entryId),
                      onActivate: (entryId) => void activateInstanceGuarded(entryId),
                      onActivateUntilQuit: (entryId) => void activateUntilQuitInstance(entryId),
                      onDeactivate: (entryId) => void deactivateInstance(entryId),
                      uninstallOnly: testInstallActive,
                      onUninstall: (entryId) => {
                        if (testInstallActive) {
                          const entry = selectedGroup.entries.find((item) => item.id === entryId)
                          if (entry) uninstallTestInstallPaths([entry.sourcePath], familyNameOf(entry))
                          return
                        }
                        void uninstallInstance(entryId)
                      },
                      onInstallToAdobe: (entryId) => void installInstanceToAdobe(entryId),
                      onUninstallFromAdobe: (entryId) => void uninstallInstanceFromAdobe(entryId),
                      adobeAvailable,
                      onFormatSwap: (entryId) => void swapInstanceFormat(entryId),
                      onOpen: setSelectedEntryId,
                      onTurnRetailSyncOff: retailOptOutNames(selectedGroup.entries).length
                        ? (entryId) => {
                            const entry = selectedGroup.entries.find((item) => item.id === entryId)
                            if (!entry) return
                            void turnRetailSyncOff(retailOptOutNames([entry]))
                          }
                        : undefined,
                      onRevealInstalled: (entryId) =>
                        revealCatalogInstance(entryId, 'installed', selectedGroup.entries),
                      onRevealSource: (entryId) =>
                        revealCatalogInstance(entryId, 'source', selectedGroup.entries),
                    }
                  : undefined
              }
              systemGroup={selectedSystemGroup}
              familyDetail={
                selectedGroup ? detailForFamily(familyDetails, selectedGroup.key) : undefined
              }
              onFamilyRating={(familyKey, rating) => void persistFamilyRating(familyKey, rating)}
              onFamilyComment={(familyKey, comment) => void persistFamilyComment(familyKey, comment)}
              busy={busy}
              specimen={specimenFromSettings(settings?.specimen)}
              onSpecimenChange={(next) => void persistSpecimen(next)}
              projects={projects}
              compareEntry={
                catalogSelection.length === 2
                  ? catalogSelection.find((group) => group.familyName !== selectedFamily)?.entries[0] ?? null
                  : null
              }
              uninstallOnly={testInstallActive}
              onBake={testInstallActive ? undefined : (mode, features) => {
                if (!selectedEntry) return
                if (mode === 'new-copy') {
                  setBakeRenameFeatures(features)
                  setRenameEntry(selectedEntry)
                  return
                }
                const family = familyNameOf(selectedEntry)
                const labels = features.join(', ')
                void run(
                  async () => {
                    const result = await api.bakeFeatures(selectedEntry.id, features, 'reinstall')
                    const warnings = bakeReportWarnings(result.report)
                    if (warnings.length) toast.warning(warnings.join('\n'))
                    return result
                  },
                  {
                    pending: `Baking ${labels} into ${family}…`,
                    done: `Baked ${labels} into ${family} and reinstalled`,
                  },
                )
              }}
              onInstall={() => selectedGroup && void installGroupGuarded(selectedGroup)}
              onInstallAs={() => {
                setBakeRenameFeatures(null)
                setRenameEntry(selectedEntry)
              }}
              onReinstall={() =>
                selectedGroup &&
                void run(() => reinstallGroup(selectedGroup), actionCopy('reinstall', selectedGroup.familyName))
              }
              onRepair={() => void repairSelected()}
              onUninstall={() => {
                if (!selectedGroup) return
                if (testInstallActive) {
                  uninstallTestInstallPaths(
                    selectedGroup.entries.map((entry) => entry.sourcePath),
                    selectedGroup.familyName,
                  )
                  return
                }
                void run(() => uninstallGroup(selectedGroup), actionCopy('remove', selectedGroup.familyName), {
                  undo: 'uninstall',
                })
              }}
              onUninstallFormat={(format) => selectedGroup && uninstallFormatFrom([selectedGroup], format)}
              onUninstallAndRemove={() => {
                if (!selectedGroup) return
                void uninstallAndRemoveFor([selectedGroup])
              }}
              onUninstallAndUnlink={() => {
                if (!selectedGroup) return
                void uninstallAndUnlinkFor([selectedGroup])
              }}
              onUninstallFromAdobe={() => selectedGroup && void uninstallFromAdobeFor([selectedGroup])}
              onDeactivate={() =>
                selectedGroup &&
                void run(() => deactivateGroup(selectedGroup), actionCopy('deactivate', selectedGroup.familyName))
              }
              onActivate={() => selectedGroup && void activateGroupGuarded(selectedGroup)}
              onSwitch={
                selectedEntry && canSwitchTo(selectedEntry, entries)
                  ? () =>
                      void run(
                        () => api.switchTo(selectedEntry.id),
                        { pending: 'Switching…', done: 'Switched active copy' },
                      )
                  : undefined
              }
              onFormatSwap={() => selectedGroup && swapFormatFrom(selectedGroup)}
              onReveal={(which) => selectedEntry && void revealCatalog(selectedEntry, which)}
              onUninstallSystem={() =>
                selectedSystemGroup &&
                void run(async () => {
                  for (const face of uniquePaths(selectedSystemGroup.faces)) {
                    await api.uninstallSystem(face)
                  }
                  setSystemFaces((await api.system()).faces)
                }, actionCopy('remove', selectedSystemGroup.familyName))
              }
              onDeactivateSystem={() =>
                selectedSystemGroup &&
                void run(async () => {
                  for (const face of uniquePaths(selectedSystemGroup.faces)) {
                    await api.deactivateSystem(face)
                  }
                  setSystemFaces((await api.system()).faces)
                }, actionCopy('deactivate', selectedSystemGroup.familyName))
              }
              onRevealSystem={() =>
                selectedSystemGroup?.faces[0] && void revealSystem(selectedSystemGroup.faces[0].path)
              }
              onForget={() => {
                if (!selectedEntry) return
                if (selectedEntry.status !== 'source-missing' && selectedEntry.status !== 'uninstalled') {
                  return
                }
                void run(
                  () => forgetEntry(selectedEntry),
                  actionCopy('forget', familyNameOf(selectedEntry)),
                )
              }}
              onDeleteFiles={() => {
                if (!selectedGroup) return
                void deleteFilesFor([selectedGroup])
              }}
              onLocateSource={() => {
                if (!selectedEntry) return
                setRelinkMode('locate')
                setRelinkEntry(selectedEntry)
              }}
              onLinkSource={() => {
                if (!selectedEntry) return
                setRelinkMode('link')
                setRelinkEntry(selectedEntry)
              }}
              onInstallToAdobe={() =>
                selectedGroup && void installToAdobeFor([selectedGroup])
              }
              adobeAvailable={adobeAvailable}
              onResumeUpdates={() =>
                selectedEntry &&
                void run(() => api.resumeUpdates(selectedEntry.id), {
                  pending: 'Resuming updates…',
                  done: 'Resumed updates',
                })
              }
              onRestore={(fingerprint) =>
                selectedEntry &&
                void run(() => api.restoreRevision(selectedEntry.id, fingerprint), {
                  pending: 'Restoring previous version…',
                  done: 'Restored previous version',
                })
              }
              onPin={(fingerprint) => {
                if (!selectedEntry) return
                void (async () => {
                  try {
                    if (selectedSmartProject) {
                      toast.error("Smart projects can't pin a revision. Save a snapshot to pin fonts.")
                      return
                    }
                    let project =
                      (selectedProject && !isSmartProject(selectedProject) ? selectedProject : null) ??
                      projects.find((item) => !isSmartProject(item))
                    if (!project) {
                      project = (await api.createProject(familyNameOf(selectedEntry), [selectedEntry.id])).project
                    }
                    const result = await api.updateProject(project.id, {
                      pin: { assetId: selectedEntry.id, fingerprint },
                    })
                    setProjects((current) =>
                      current.map((item) => (item.id === result.project.id ? result.project : item)),
                    )
                    toast.success(`Pinned for ${result.project.name}`)
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'Could not pin that revision')
                  }
                })()
              }}
              onOpenWithPreview={() => {
                setInspectSelection(true)
                setInspectorPane('tester')
              }}
              multiSelect={
                (tab === 'system' ? systemSelection.length : catalogSelection.length) > 1
                  ? tab === 'system'
                    ? {
                        names: systemSelection.map((group) => group.familyName),
                        summary: systemSummary,
                        systemPlan,
                        onInstall: () => void installSelected(),
                        onActivate: () => void activateSelected(),
                        onDeactivate: () => void deactivateSelected(),
                        onUninstall: () => void uninstallSelected(),
                        onUninstallAndUnlink: () => void uninstallAndUnlinkSelected(),
                        onUninstallAndRemove: () => void uninstallAndRemoveSelected(),
                        onReinstall: () => void reinstallSelected(),
                        onForget: () => void forgetSelected(),
                        onDeleteFiles: () => void deleteFilesSelected(),
                        onDeactivateSystem: () => void deactivateSelected(),
                        onUninstallSystem: () => void uninstallSelected(),
                      }
                    : {
                        names: catalogSelection.map((group) => group.familyName),
                        summary: catalogSummary,
                        catalogPlan,
                        onInstall: () => void installSelected(),
                        onActivate: () => void activateSelected(),
                        onDeactivate: () => void deactivateSelected(),
                        onUninstall: () => void uninstallSelected(),
                        onUninstallAndUnlink: () => void uninstallAndUnlinkSelected(),
                        onUninstallAndRemove: () => void uninstallAndRemoveSelected(),
                        onUninstallFromAdobe: () => void uninstallFromAdobeFor(catalogSelection),
                        onReinstall: () => void reinstallSelected(),
                        onRepair: () => void repairSelected(),
                        onForget: () => void forgetSelected(),
                        onDeleteFiles: () => void deleteFilesSelected(),
                        onDeactivateSystem: () => void deactivateSelected(),
                        onUninstallSystem: () => void uninstallSelected(),
                      }
                  : undefined
              }
            />
            </div>
          </div>
          )}
        </div>

        <DocumentFontsSheet
          report={documentReport}
          busy={documentBusy}
          onClose={() => {
            if (!documentBusy) setDocumentReport(null)
          }}
          onActivateAvailable={(ids) => void activateAvailableDocumentFonts(ids)}
          onCreateProject={(name) => void createDocumentProject(name)}
        />
        <NewProjectDialog
          open={newProjectOpen}
          initialName={newProjectName}
          seedCount={newProjectSeed.ids.length}
          onCancel={() => setNewProjectOpen(false)}
          onCreate={(input) => void createProjectOfKind(input.name, input.kind)}
        />
        <SmartRuleEditor
          open={Boolean(editingSmartProject) || smartCreate != null}
          mode={smartCreate ? 'create' : 'edit'}
          projectId={editingSmartProject?.id ?? null}
          projectName={smartCreate?.name ?? editingSmartProject?.name ?? 'Smart project'}
          rules={smartCreate ? emptySmartRuleSet() : editingSmartProject?.rules ?? emptySmartRuleSet()}
          entries={projectScopeEntries}
          folders={smartRuleFolders}
          tags={familyTagCatalog}
          onCancel={() => {
            setSmartEditorId(null)
            setSmartCreate(null)
          }}
          onSubmit={(input) => void submitSmartProject(input)}
          onSnapshot={
            editingSmartProject && !smartCreate
              ? () => void snapshotSmartProject(editingSmartProject.id)
              : undefined
          }
        />
        <DropFolderDialog
          open={Boolean(folderDrop)}
          folders={folderDrop?.folders ?? []}
          onCancel={() => setFolderDrop(null)}
          onAddFonts={() => {
            const pending = folderDrop
            setFolderDrop(null)
            if (pending) queueFontWork(() => importDropped(pending.paths, pending.files))
          }}
          onAddAsProject={() => {
            const pending = folderDrop
            setFolderDrop(null)
            if (!pending) return
            const paths = importPathsForProjectDrop(pending.paths, pending.folders)
            queueFontWork(() =>
              importDropped(paths, pending.files, {
                newProjectName: droppedFolderProjectName(pending.folders),
              }),
            )
          }}
          onWatch={() => {
            const pending = folderDrop
            setFolderDrop(null)
            if (pending) void watchDroppedFolders(pending.folders, pending)
          }}
        />
        <FolderSetupDialog
          open={Boolean(folderSetupRoots)}
          roots={folderSetupRoots ?? undefined}
          onOpenChange={(next) => {
            if (!next) setFolderSetupRoots(null)
          }}
          onDone={(started) => {
            if (started[0]) selectLibrary(started[0].root)
            void api.settings().then((result) => applySettings(result.settings))
            void refreshCatalog()
            toast.success(
              started.length === 1
                ? `Watching ${watchFolderName(started[0]!.root)}`
                : `Watching ${started.length} folders`,
            )
          }}
        />
        <LibraryImportDialog
          key={libraryImportSession}
          open={libraryImportOpen}
          onClose={() => setLibraryImportOpen(false)}
          onApplied={(result) => {
            void api.projects().then((next) => setProjects(next.projects)).catch(() => {})
            void refreshCatalog()
            toast.success(
              result.createdProjects.length > 0
                ? `Imported ${result.createdProjects.join(', ')}`
                : 'Library import applied',
            )
          }}
        />
        <ImportPlanDialog
          open={Boolean(importPlan)}
          plan={importPlan}
          onCancel={() => {
            importPlanResolve?.(null)
            setImportPlan(null)
            setImportPlanResolve(null)
          }}
          onConfirm={(choices, familyName) => {
            importPlanResolve?.({ choices, familyName })
            setImportPlan(null)
            setImportPlanResolve(null)
          }}
        />
        <DuplicatesDialog
          open={duplicatesOpen}
          warnings={duplicates}
          entries={entries}
          busy={busy}
          healthReport={healthReport}
          healthBusy={healthBusy}
          onScanHealth={() => {
            setHealthBusy(true)
            void api
              .libraryHealth()
              .then((result) => setHealthReport(result.report))
              .catch(() => setHealthReport(null))
              .finally(() => setHealthBusy(false))
          }}
          onHealthFix={(action) => {
            void run(
              async () => {
                const result = await api.applyLibraryHealthFix(action.kind, action.entryId, {
                  goodEntryId: action.goodEntryId,
                })
                setHealthReport(result.report)
                setDuplicates(await api.duplicates().then((r) => r.duplicates).catch(() => duplicates))
                await refreshCatalog()
              },
              { pending: 'Applying Library Health fix…', done: 'Library Health fix applied' },
            )
          }}
          onHealthRelink={(entryId) => {
            const target = entries.find((item) => item.id === entryId)
            if (target) {
              setRelinkEntry(target)
              setRelinkMode('locate')
              setDuplicatesOpen(false)
            }
          }}
          onClose={() => setDuplicatesOpen(false)}
          onResolve={(id, choice, familyName) => {
            void run(
              async () => {
                const result = await api.resolveDuplicate(id, choice, familyName)
                setDuplicates(result.duplicates)
                await refreshCatalog()
              },
              {
                pending: 'Resolving duplicate…',
                done:
                  choice === 'skip'
                    ? 'Skipped duplicate'
                    : choice === 'replace'
                      ? 'Replaced active copy'
                      : choice === 'switch'
                        ? 'Switched active copy'
                        : choice === 'install-as'
                          ? `Installed as ${familyName ?? 'a different name'}`
                          : 'Added inactive copy',
              },
            )
          }}
          onResolveBatch={(ids, choice, options) => {
            void run(
              async () => {
                const result = await api.resolveDuplicates(ids, choice, options)
                setDuplicates(result.duplicates)
                await refreshCatalog()
                if (result.errors.length) {
                  throw new Error(result.errors.slice(0, 3).join('\n'))
                }
              },
              {
                pending:
                  choice === 'replace'
                    ? 'Replacing same-byte duplicates…'
                    : options?.sameBytesOnly
                      ? 'Dismissing same-byte matches…'
                      : 'Skipping duplicates…',
                done:
                  choice === 'replace'
                    ? 'Replaced same-byte active copies'
                    : options?.sameBytesOnly
                      ? 'Dismissed same-byte matches'
                      : 'Skipped duplicates',
              },
            )
          }}
        />
        <RelinkDialog
          open={Boolean(relinkEntry) || finderLinkPaths.length > 0}
          entry={relinkEntry}
          mode={finderLinkPaths.length > 0 ? 'link-to' : relinkMode}
          sourcePath={finderLinkPaths[0]}
          paths={finderLinkPaths}
          remainingCount={Math.max(0, finderLinkPaths.length - 1)}
          catalog={entries}
          onOpenChange={(next) => {
            if (!next) {
              setRelinkEntry(null)
              setFinderLinkPaths([])
            }
          }}
          onDone={(entry) => {
            setEntries((current) => current.map((item) => (item.id === entry.id ? entry : item)))
            void refreshCatalog()
            toast.success(entry.updateHold === 'relink-review' ? 'Source linked · update available' : 'Source linked')
          }}
          onAdvance={(filePath) => {
            setFinderLinkPaths((current) => current.filter((item) => item !== filePath))
          }}
        />
        <FolderRelinkDialog
          open={Boolean(folderRelinkRoot)}
          oldRoot={folderRelinkRoot ?? ''}
          onOpenChange={(next) => {
            if (!next) setFolderRelinkRoot(null)
          }}
          onDone={() => {
            void refreshCatalog()
            toast.success('Folder relinked')
          }}
        />
        <FormatDialog
          open={Boolean(formatPrompt)}
          formats={formatPrompt?.formats ?? []}
          confirmVerb={formatPrompt?.confirmVerb ?? 'Install'}
          onCancel={() => {
            formatPrompt?.resolve(null)
            setFormatPrompt(null)
          }}
          onConfirm={(format) => {
            formatPrompt?.resolve(format)
            setFormatPrompt(null)
          }}
        />
        <ReplaceFormatDialog
          open={Boolean(replacePrompt)}
          incomingFormat={replacePrompt?.incomingFormat ?? ''}
          existingFormat={replacePrompt?.existingFormat ?? ''}
          names={replacePrompt?.names ?? []}
          onCancel={() => {
            replacePrompt?.resolve(null)
            setReplacePrompt(null)
          }}
          onKeep={() => {
            replacePrompt?.resolve('keep')
            setReplacePrompt(null)
          }}
          onReplace={() => {
            replacePrompt?.resolve('replace')
            setReplacePrompt(null)
          }}
        />
        <FamilyTagNameDialog
          open={tagNameRequest !== null}
          mode={tagNameRequest?.mode ?? 'create'}
          initialName={tagNameRequest?.mode === 'edit' ? tagNameRequest.name : ''}
          initialColor={tagNameRequest?.mode === 'edit' ? tagNameRequest.color : undefined}
          onOpenChange={(open) => {
            if (!open) setTagNameRequest(null)
          }}
          onSubmit={(name, color) => void submitTagName(name, color)}
        />
        <RenameDialog
          entry={renameEntry}
          bakeFeatures={bakeRenameFeatures}
          open={Boolean(renameEntry)}
          onOpenChange={(open) => {
            if (!open) {
              setRenameEntry(null)
              setBakeRenameFeatures(null)
            }
          }}
          onDone={(entry) => {
            setSelectedFamily(familyNameOf(entry))
            setBakeRenameFeatures(null)
            void refreshCatalog()
          }}
        />
        <SettingsDialog
          open={settingsOpen}
          onOpenChange={(open) => {
            if (!open) {
              closeSettings()
              return
            }
            setSettingsOpen(true)
          }}
          settings={settings}
          onSettingsChange={applySettings}
          onDestinationsChange={applyAdobeAvailability}
          appUpdate={appUpdate}
          appUpdateError={appUpdateInstall.phase === 'error' ? appUpdateInstall.error : null}
          checkingAppUpdate={checkingAppUpdate}
          onCheckAppUpdate={(refresh) => void loadAppUpdate(refresh)}
          highlightAppUpdate={settingsFocusAppUpdate}
          highlightWatchFolders={settingsFocusWatchFolders}
          highlightFinderSync={settingsFocusFinderSync}
          onStartOnboarding={() => {
            closeSettings()
            setOnboardingOpen(startOnboardingFromSettings().onboardingOpen)
          }}
          retail={retail}
          retailFamiliesOnMac={retailFamiliesOnMac}
          onRetailChange={setRetail}
          onRetailSync={() => void syncRetail()}
        />
        <OnboardingDialog
          open={onboardingOpen}
          settings={settings}
          onSettingsChange={applySettings}
          onRetailChange={setRetail}
          onComplete={() => setOnboardingOpen(false)}
        />
        <AnnouncementDialog
          announcement={announcement}
          open={Boolean(announcement) && !onboardingOpen && !announcementSuspended}
          currentIcon={settings ? parseAppIconStyle(settings.appIcon) : null}
          onSelectIcon={chooseAnnouncementIcon}
          onOpenFinderSettings={openFinderSyncSettings}
          onDismiss={(item) => {
            setAnnouncement(null)
            window.fontButlerDesktop?.dismissAnnouncement?.(item.id)
            if (item.celebrate) setConfettiPlayKey(Date.now())
          }}
        />
        <ConfettiBurst playKey={confettiPlayKey} />
        <RetailCollisionDialog
          open={syncCollisions.length > 0}
          mode="sync"
          collision={syncCollisions[0] ?? null}
          remaining={syncCollisions.length}
          busy={retailBusy}
          onDismiss={() => setSyncCollisions([])}
          onChoose={(action, applyToAll) => {
            const targets = applyToAll ? syncCollisions : syncCollisions.slice(0, 1)
            const choices: Record<string, RetailCollisionAction> = {}
            for (const item of targets) choices[item.familyName] = action
            void syncRetail(choices)
          }}
        />
        <RetailCollisionDialog
          open={Boolean(dropRetailPrompt?.remaining.length)}
          mode="drop"
          collision={dropRetailPrompt?.remaining[0] ?? null}
          remaining={dropRetailPrompt?.remaining.length ?? 0}
          onDismiss={() => {
            dropRetailPrompt?.resolve(null)
            setDropRetailPrompt(null)
          }}
          onChoose={(action, applyToAll) => {
            if (!dropRetailPrompt) return
            const assigned = applyToAll ? dropRetailPrompt.remaining : dropRetailPrompt.remaining.slice(0, 1)
            const choices = { ...dropRetailPrompt.choices }
            for (const item of assigned) choices[item.familyName] = action
            const leftover = applyToAll ? [] : dropRetailPrompt.remaining.slice(1)
            if (leftover.length === 0) {
              dropRetailPrompt.resolve(choices)
              setDropRetailPrompt(null)
              return
            }
            setDropRetailPrompt({ ...dropRetailPrompt, remaining: leftover, choices })
          }}
        />
        <MarqueeOverlay rect={marqueeRect} />
        <Toaster theme={settings?.theme ?? 'system'} />
        {compareOpen ? (
          <CompareWindow
            model={compareModel}
            layout={compareLayout}
            text={compareText}
            size={compareSize}
            libraryFamilies={compareLibraryFamilies}
            onLayout={setCompareLayout}
            onText={setCompareText}
            onSize={(next) => setCompareSize(clampCompareSize(next))}
            onClose={() => {
              setCompareOpen(false)
              setCompareModel(emptyCompare())
            }}
            onAddFamilies={(paths) => void applyComparePaths(paths, 'family')}
            onRemoveFamily={(familyId) => setCompareModel((current) => removeCompareFamily(current, familyId))}
            onRemoveEntry={(entryId) => setCompareModel((current) => removeCompareEntry(current, entryId))}
            onStyle={(entryId, styleId) => setCompareModel((current) => setCompareStyle(current, entryId, styleId))}
            onAnotherStyle={(entryId) => setCompareModel((current) => compareAnotherStyle(current, entryId))}
            onTint={(entryId, tint) => setCompareModel((current) => setCompareTint(current, entryId, tint))}
            onMove={(entryId, beforeId) => setCompareModel((current) => moveCompareEntry(current, entryId, beforeId))}
            onOpenFiles={() => void openCompareFiles()}
          />
        ) : null}
      </FileDropSurface>
    </LatinPreviewProvider>
  )
}
