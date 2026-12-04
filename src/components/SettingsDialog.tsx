import { useEffect, useId, useRef, useState, type ComponentType, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import {
  Archive,
  Download,
  Eraser,
  Folder,
  History,
  LayoutGrid,
  List,
  Lock,
  Plug,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react'
import {
  ClearAllFontCachesControl,
  ClearFontCachesControl,
} from '@/components/ClearFontCachesControl'
import { FinderSyncEnableButton } from '@/components/FinderSyncEnable'
import { FolderRelinkDialog } from '@/components/FolderRelinkDialog'
import { FolderSetupDialog } from '@/components/FolderSetupDialog'
import { AppUpdateCard } from '@/components/AppUpdateCard'
import type { AppUpdateInstallPhase } from '@/lib/app-update'
import { RetailDisableDialog } from '@/components/RetailDisableDialog'
import { RetailPane } from '@/components/RetailPane'
import {
  SettingsRow,
  SettingsSection,
  SettingsSegmented,
  SettingsSwitch,
  settingsDangerButtonClass,
  settingsFieldClass,
  settingsPrimaryButtonClass,
  settingsSelectClass,
  settingsSoftButtonClass,
} from '@/components/SettingsRow'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useSetActionStatus } from '@/components/NotifyProvider'
import { api, type BackupPreview, type RestoreReport } from '@/lib/api'
import { BACKUP_LICENSE_WARNING, BACKUP_RESTORE_WARNING, formatBackupBytes } from '@/lib/backup'
import { startQueuedFontAction } from '@/lib/actionQueue'
import {
  LATIN_PREVIEW_MAX_LENGTH,
  LATIN_PREVIEW_PRESETS,
  normalizeLatinPreviewCustom,
} from '@/lib/latinPreview'
import { persistNativeNotificationsEnabled, requestNotificationPermission } from '@/lib/notifications'
import type {
  AdobeFontCacheInfo,
  AppSettings,
  AppUpdateStatus,
  DestinationCapability,
  DestinationInvestigationRow,
  LatinPreviewPreset,
  OfficeFontCacheInfo,
  SortMode,
  ThemeMode,
  ViewLayout,
} from '@/lib/types'
import { APP_ICON_OPTIONS, appIconPreviewSrc, parseAppIconStyle } from '@/lib/appIcon'
import { FINDER_SYNC_ENABLE_DESCRIPTION, FINDER_SYNC_ENABLE_LABEL } from '@/lib/finderSync'
import { cn } from '@/lib/utils'
import { DESTINATIONS, GLOBAL_AUTO_REINSTALL_DESCRIPTION, WATCH_FOLDER_ACTIONS, adobeTestingFolderAvailable, destinationLabel, destinationNeedsAdobe, folderAvailabilityLabel } from '@/lib/folders'
import { watchFolderName } from '@/lib/watchFolders'
import type { RetailDisableAction, RetailSyncStatus, WatchFolder } from '@/lib/types'

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
]

type SettingsCategoryId =
  | 'general'
  | 'appearance'
  | 'library'
  | 'installation'
  | 'folders'
  | 'integrations'
  | 'displaay'
  | 'catalog'
  | 'access'
  | 'export'
  | 'restore'
  | 'caches'
  | 'history'

const SETTINGS_NAV: {
  group: string
  items: {
    id: SettingsCategoryId
    label: string
    icon: ComponentType<{ className?: string }>
    description: string
  }[]
}[] = [
  {
    group: 'APP',
    items: [
      {
        id: 'general',
        label: 'General',
        icon: SlidersHorizontal,
        description: 'How Cuttler runs on this Mac, including updates and onboarding.',
      },
      {
        id: 'appearance',
        label: 'Appearance',
        icon: Sun,
        description: 'Theme and the Dock icon.',
      },
      {
        id: 'library',
        label: 'Library',
        icon: LayoutGrid,
        description: 'Default view, sort, and the Latin preview on cards.',
      },
    ],
  },
  {
    group: 'FONTS',
    items: [
      {
        id: 'installation',
        label: 'Installation',
        icon: Download,
        description: 'Whether fonts you add are activated, and where installed copies go.',
      },
      {
        id: 'folders',
        label: 'Watch folders',
        icon: Folder,
        description: 'Watch folders for new fonts. Each folder chooses whether to install new fonts and reinstall updates.',
      },
      {
        id: 'integrations',
        label: 'Integrations',
        icon: Plug,
        description: 'Adobe and Office documents, and the Finder menu.',
      },
      {
        id: 'displaay',
        label: 'Displaay',
        icon: Sparkles,
        description: 'The optional Displaay retail collection.',
      },
      {
        id: 'catalog',
        label: 'Catalog',
        icon: List,
        description: 'Choose which Displaay families to sync, and which format when both are available.',
      },
      {
        id: 'access',
        label: 'Access',
        icon: Lock,
        description: 'The Displaay worker that serves the collection, and the token that unlocks it.',
      },
    ],
  },
  {
    group: 'DATA',
    items: [
      {
        id: 'export',
        label: 'Export',
        icon: Archive,
        description: 'Export the whole library — fonts included — to one file.',
      },
      {
        id: 'restore',
        label: 'Restore',
        icon: Upload,
        description: 'Restore from a backup. Restoring organisation replaces projects, tags, and settings after saving a snapshot.',
      },
      {
        id: 'caches',
        label: 'Caches',
        icon: Eraser,
        description: 'Clear Office and Adobe caches from the Font cache menu. The macOS font cache is cleared only when you choose Clear font caches or Clear all font caches.',
      },
      {
        id: 'history',
        label: 'History',
        icon: History,
        description: 'How long retained versions and activity stay on this Mac.',
      },
    ],
  },
]

const CATEGORIES = SETTINGS_NAV.flatMap((group) => group.items)

const RETAIL_CATEGORIES = new Set<SettingsCategoryId>(['displaay', 'catalog', 'access'])

type SettingsPatch = {
  watchFolders?: string[]
  defaultView?: ViewLayout
  defaultSort?: SortMode
  installAfterUpload?: boolean
  theme?: ThemeMode
  appIcon?: AppSettings['appIcon']
  menuBarIcon?: boolean
  openAtLogin?: boolean
  clearOfficeFontCache?: boolean
  clearAdobeFontCache?: boolean
  autoReinstallOnUpdate?: boolean
  nativeNotifications?: boolean
  watchDocumentOpens?: boolean
  onboardingCompleted?: boolean
  revisionBudgetBytes?: number
  activityRetentionDays?: number
  activityMaxOperations?: number
  defaultDestination?: AppSettings['defaultDestination']
  latinPreview?: AppSettings['latinPreview']
}

function navButtonClass(active: boolean) {
  return cn(
    'flex h-[30px] w-full items-center gap-[9px] rounded-[7px] px-2.5 text-left text-[13px]',
    active
      ? 'bg-[#EFEFF1] font-medium text-[#18181B] dark:bg-white/10 dark:text-[#fafafa]'
      : 'font-normal text-[#52525B] hover:bg-black/[0.04] dark:text-[#a1a1aa] dark:hover:bg-white/[0.06]',
  )
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onSettingsChange,
  onDestinationsChange,
  appUpdate = null,
  checkingAppUpdate = false,
  appUpdateInstallPhase,
  onCheckAppUpdate,
  highlightAppUpdate = false,
  highlightWatchFolders = false,
  highlightFinderSync = false,
  onStartOnboarding,
  retail = null,
  retailFamiliesOnMac,
  onRetailChange,
  onRetailSync,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: AppSettings | null
  onSettingsChange: (settings: AppSettings) => void
  onDestinationsChange?: (destinations: DestinationCapability[]) => void
  appUpdate?: AppUpdateStatus | null
  checkingAppUpdate?: boolean
  appUpdateInstallPhase?: AppUpdateInstallPhase
  onCheckAppUpdate?: (refresh?: boolean) => void
  highlightAppUpdate?: boolean
  highlightWatchFolders?: boolean
  /** Open Integrations and scroll to the Finder Sync control. */
  highlightFinderSync?: boolean
  onStartOnboarding?: () => void
  retail?: RetailSyncStatus | null
  retailFamiliesOnMac?: ReadonlySet<string>
  onRetailChange?: (status: RetailSyncStatus) => void
  onRetailSync?: () => void
}) {
  const setActionStatus = useSetActionStatus()
  const tablistId = useId()
  const [category, setCategory] = useState<SettingsCategoryId>('general')
  const [busy, setBusy] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [relinkRoot, setRelinkRoot] = useState<string | null>(null)
  const [retailDisableOpen, setRetailDisableOpen] = useState(false)
  const [officeFontCache, setOfficeFontCache] = useState<OfficeFontCacheInfo | null>(null)
  const [adobeFontCache, setAdobeFontCache] = useState<AdobeFontCacheInfo | null>(null)
  const [destinations, setDestinations] = useState<DestinationCapability[]>([])
  const [investigation, setInvestigation] = useState<DestinationInvestigationRow[]>([])
  const tabRefs = useRef<Partial<Record<SettingsCategoryId, HTMLButtonElement | null>>>({})
  const isDesktop = Boolean(window.fontButlerDesktop)
  const watchFolders = settings?.watchFolders ?? []
  const folders = settings?.folders ?? []
  const officeCacheEnabled = settings?.clearOfficeFontCache !== false
  const adobeCacheEnabled = settings?.clearAdobeFontCache !== false
  const selected = CATEGORIES.find((item) => item.id === category) ?? CATEGORIES[0]

  useEffect(() => {
    if (open) return
    setCategory('general')
    setRetailDisableOpen(false)
  }, [open])

  useEffect(() => {
    if (!open || !highlightAppUpdate) return
    setCategory('general')
  }, [open, highlightAppUpdate])

  useEffect(() => {
    if (!open || !highlightWatchFolders) return
    setCategory('folders')
  }, [open, highlightWatchFolders])

  useEffect(() => {
    if (!open || !highlightFinderSync) return
    setCategory('integrations')
  }, [open, highlightFinderSync])

  useEffect(() => {
    if (!open || !highlightFinderSync || category !== 'integrations') return
    const frame = requestAnimationFrame(() => {
      const control = document.querySelector<HTMLElement>('[aria-label="Finder menu in Login Items"]')
      const row = control?.closest('.grid')
      const target = row instanceof HTMLElement ? row : document.getElementById('finder-sync-settings')
      target?.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [open, highlightFinderSync, category])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void api
      .settings()
      .then((result) => {
        if (cancelled) return
        setOfficeFontCache(result.officeFontCache)
        setAdobeFontCache(result.adobeFontCache)
        if (result.destinations) {
          setDestinations(result.destinations.destinations)
          setInvestigation(result.destinations.investigation)
          onDestinationsChange?.(result.destinations.destinations)
        }
      })
      .catch(() => {
        if (cancelled) return
        setOfficeFontCache(null)
        setAdobeFontCache(null)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  function applyDestinations(result: {
    destinations: DestinationCapability[]
    investigation: DestinationInvestigationRow[]
  }) {
    setDestinations(result.destinations)
    setInvestigation(result.investigation)
    onDestinationsChange?.(result.destinations)
    return result.destinations
  }

  async function createAdobeFolder() {
    setBusy(true)
    try {
      applyDestinations(await api.createAdobeTestingFolder())
      toast.success('Created the Adobe folder')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create that folder')
    } finally {
      setBusy(false)
    }
  }

  async function refreshDestinations() {
    setBusy(true)
    try {
      const destinations = applyDestinations(await api.destinations())
      if (adobeTestingFolderAvailable(destinations)) {
        toast.success('Adobe folder is available')
      } else {
        toast.message('Adobe folder is still not available')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not check that folder')
    } finally {
      setBusy(false)
    }
  }

  function disableRetail(action: RetailDisableAction) {
    setRetailDisableOpen(false)
    const removing = action === 'remove'
    startQueuedFontAction(async () => {
      setBusy(true)
      if (removing) setActionStatus('Uninstalling Displaay fonts…')
      try {
        const result = await api.retail.configure({ enabled: false, disableAction: action })
        onRetailChange?.(result.status)
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not turn sync off')
      } finally {
        setBusy(false)
        if (removing) setActionStatus(null)
      }
    })
  }

  async function save(patch: SettingsPatch) {
    setBusy(true)
    const watchingFolder = 'watchFolders' in patch
    if (watchingFolder) setActionStatus('Updating watch folders…')
    try {
      const result = await api.updateSettings(patch)
      onSettingsChange(result.settings)
      if (result.officeFontCache) setOfficeFontCache(result.officeFontCache)
      if (result.adobeFontCache) setAdobeFontCache(result.adobeFontCache)
      if (watchingFolder) {
        const before = watchFolders.length
        const after = result.settings.watchFolders.length
        toast.success(
          after > before
            ? after === 1
              ? 'Watch folder added'
              : 'Watch folders updated'
            : after < before
              ? 'Watch folder removed'
              : 'Watch folders updated',
        )
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save settings')
    } finally {
      setBusy(false)
      if (watchingFolder) setActionStatus(null)
    }
  }

  function selectCategory(id: SettingsCategoryId, focus = false) {
    setCategory(id)
    if (focus) tabRefs.current[id]?.focus()
  }

  function onCategoryKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = CATEGORIES.findIndex((item) => item.id === category)
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault()
      selectCategory(CATEGORIES[(index + 1) % CATEGORIES.length].id, true)
      return
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault()
      selectCategory(CATEGORIES[(index - 1 + CATEGORIES.length) % CATEGORIES.length].id, true)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      selectCategory(CATEGORIES[0].id, true)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      selectCategory(CATEGORIES[CATEGORIES.length - 1].id, true)
    }
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="bg-black/20"
        className="flex h-[min(86vh,580px)] w-[min(92vw,840px)] flex-col overflow-hidden rounded-[14px] border-[#0000000f] bg-white p-0 shadow-[0_20px_50px_rgba(0,0,0,0.09)] dark:border-white/10 dark:bg-[#0c0c0e] [&_[data-slot=dialog-close]]:top-[18px] [&_[data-slot=dialog-close]]:right-6 [&_[data-slot=dialog-close]]:text-[#A1A1AA] [&_[data-slot=dialog-close]]:hover:bg-transparent"
      >
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-[196px] shrink-0 flex-col overflow-y-auto border-r border-[#F2F2F4] bg-[#FAFAFA] px-2.5 pt-5 pb-4 dark:border-white/10 dark:bg-[#141416]">
            <div
              role="tablist"
              aria-label="Settings categories"
              aria-orientation="vertical"
              className="flex flex-col gap-0.5"
            >
              {SETTINGS_NAV.map((group, groupIndex) => (
                <div key={group.group} className={cn('flex flex-col gap-0.5', groupIndex > 0 && 'mt-2')}>
                  <div className="px-2.5 pt-1 pb-1.5 text-[10px] font-medium tracking-[0.05em] text-[#A1A1AA] uppercase dark:text-[#71717A]">
                    {group.group}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon
                    const active = item.id === category
                    return (
                      <button
                        key={item.id}
                        ref={(node) => {
                          tabRefs.current[item.id] = node
                        }}
                        type="button"
                        role="tab"
                        id={`${tablistId}-${item.id}`}
                        aria-selected={active}
                        aria-controls={`${tablistId}-panel`}
                        tabIndex={active ? 0 : -1}
                        data-settings-category={item.id}
                        className={navButtonClass(active)}
                        onClick={() => selectCategory(item.id)}
                        onKeyDown={onCategoryKeyDown}
                      >
                        <Icon
                          className={cn(
                            'size-3.5 shrink-0',
                            active ? 'text-[#18181B] dark:text-[#fafafa]' : 'text-[#8E8E93]',
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </nav>
          <div className="flex min-w-0 flex-1 flex-col bg-white dark:bg-[#0c0c0e]">
            <header className="shrink-0 px-8 pt-[22px] pr-12">
              <DialogTitle className="text-[16px] font-semibold tracking-tight text-[#18181B] dark:text-[#fafafa]">
                {selected.label}
              </DialogTitle>
              <DialogDescription className="sr-only">{selected.description}</DialogDescription>
            </header>
            <div
              role="tabpanel"
              id={`${tablistId}-panel`}
              aria-labelledby={`${tablistId}-${selected.id}`}
              className="min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea className="overlay-scroll-on-scroll h-full" overlay>
                <div className="overscroll-contain px-8 pt-1 pr-[26px] pb-6">
              {category === 'general' && (
                <GeneralPane
                  settings={settings}
                  busy={busy}
                  isDesktop={isDesktop}
                  onSave={save}
                  appUpdate={appUpdate}
                  checkingAppUpdate={checkingAppUpdate}
                  appUpdateInstallPhase={appUpdateInstallPhase}
                  onCheckAppUpdate={onCheckAppUpdate}
                  highlightAppUpdate={highlightAppUpdate}
                  onStartOnboarding={onStartOnboarding}
                />
              )}
              {category === 'appearance' && (
                <AppearancePane settings={settings} busy={busy} onSave={save} />
              )}
              {category === 'library' && (
                <LibraryPane settings={settings} busy={busy} onSave={save} />
              )}
              {category === 'installation' && (
                <InstallationPane
                  settings={settings}
                  busy={busy}
                  destinations={destinations}
                  investigation={investigation}
                  onSave={save}
                  onCreateAdobeFolder={() => void createAdobeFolder()}
                  onRefreshDestinations={() => void refreshDestinations()}
                />
              )}
              {category === 'folders' && (
                <FoldersPane
                  folders={folders}
                  watchFolders={watchFolders}
                  busy={busy}
                  onSave={save}
                  onAddFolder={() => setSetupOpen(true)}
                  onRelink={(root) => setRelinkRoot(root)}
                  onSettingsChange={onSettingsChange}
                />
              )}
              {category === 'integrations' && (
                <IntegrationsPane
                  settings={settings}
                  busy={busy}
                  isDesktop={isDesktop}
                  highlightFinderSync={highlightFinderSync}
                  onSave={save}
                />
              )}
              {RETAIL_CATEGORIES.has(category) && (
                <RetailPane
                  section={category === 'catalog' || category === 'access' ? category : 'displaay'}
                  status={retail ?? null}
                  familiesOnMac={retailFamiliesOnMac}
                  busy={busy}
                  onStatus={(next) => onRetailChange?.(next)}
                  onSync={onRetailSync}
                  onRequestDisable={() => setRetailDisableOpen(true)}
                />
              )}
              {category === 'export' && <ExportPane />}
              {category === 'restore' && <RestorePane />}
              {category === 'caches' && (
                <CachesPane
                  settings={settings}
                  busy={busy}
                  officeCacheEnabled={officeCacheEnabled}
                  adobeCacheEnabled={adobeCacheEnabled}
                  officeFontCache={officeFontCache}
                  adobeFontCache={adobeFontCache}
                  onSave={save}
                />
              )}
              {category === 'history' && (
                <HistoryPane settings={settings} busy={busy} onSave={save} />
              )}
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <FolderSetupDialog
      open={setupOpen}
      onOpenChange={setSetupOpen}
      onDone={async () => {
        const latest = await api.settings()
        onSettingsChange(latest.settings)
      }}
    />
    <FolderRelinkDialog
      open={Boolean(relinkRoot)}
      oldRoot={relinkRoot ?? ''}
      onOpenChange={(next) => {
        if (!next) setRelinkRoot(null)
      }}
      onDone={() => {
        void api.settings().then((result) => onSettingsChange(result.settings))
      }}
    />
    <RetailDisableDialog
      open={retailDisableOpen}
      busy={busy}
      onDismiss={() => setRetailDisableOpen(false)}
      onChoose={(action) => void disableRetail(action)}
    />
    </>
  )
}

function GeneralPane({
  settings,
  busy,
  isDesktop,
  onSave,
  appUpdate,
  checkingAppUpdate,
  appUpdateInstallPhase,
  onCheckAppUpdate,
  highlightAppUpdate,
  onStartOnboarding,
}: {
  settings: AppSettings | null
  busy: boolean
  isDesktop: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
  appUpdate: AppUpdateStatus | null
  checkingAppUpdate: boolean
  appUpdateInstallPhase?: AppUpdateInstallPhase
  onCheckAppUpdate?: (refresh?: boolean) => void
  highlightAppUpdate: boolean
  onStartOnboarding?: () => void
}) {
  return (
    <SettingsSection>
      <SettingsRow
        label="Icon in menu bar"
        description="Keep Cuttler running in the menu bar after you close the window. The Dock icon hides until you show the window again. Click the icon to show the window, reinstall updated fonts, clear caches, or quit."
        htmlFor="menu-bar-icon"
      >
        <SettingsSwitch
          id="menu-bar-icon"
          label="Icon in menu bar"
          checked={settings?.menuBarIcon !== false}
          disabled={busy || !settings}
          onChange={(checked) => void onSave({ menuBarIcon: checked })}
        />
      </SettingsRow>
      {isDesktop ? (
        <SettingsRow
          label="Open at login"
          description="Start Cuttler when you turn on this computer."
          htmlFor="open-at-login"
        >
          <SettingsSwitch
            id="open-at-login"
            label="Open at login"
            checked={settings?.openAtLogin === true}
            disabled={busy || !settings}
            onChange={(checked) => void onSave({ openAtLogin: checked })}
          />
        </SettingsRow>
      ) : null}
      <SettingsRow
        label="Allow notifications"
        description="Cuttler can notify you when fonts are installed or updated."
        htmlFor="native-notifications"
      >
        <SettingsSwitch
          id="native-notifications"
          label="Allow notifications"
          checked={settings?.nativeNotifications === true}
          disabled={busy || !settings}
          onChange={(checked) => {
            if (!checked) {
              void onSave({ nativeNotifications: false })
              return
            }
            void (async () => {
              const permission = await requestNotificationPermission()
              const next = persistNativeNotificationsEnabled(true, permission)
              await onSave({ nativeNotifications: next })
              if (!next) {
                toast.message('Notifications were not allowed. You can enable them in System Settings.')
              }
            })()
          }}
        />
      </SettingsRow>
      <div
        className={cn(
          highlightAppUpdate && 'rounded-md ring-2 ring-ring/40 ring-offset-2 ring-offset-background',
        )}
      >
        <AppUpdateCard
          status={appUpdate}
          checking={checkingAppUpdate}
          installPhase={appUpdateInstallPhase}
          onCheck={onCheckAppUpdate ? () => onCheckAppUpdate(true) : undefined}
        />
      </div>
      <SettingsRow
        label="Onboarding"
        description="Show the setup screens from the first time you opened Cuttler."
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={settingsSoftButtonClass}
          disabled={busy || !onStartOnboarding}
          onClick={onStartOnboarding}
        >
          Start onboarding
        </Button>
      </SettingsRow>
    </SettingsSection>
  )
}

function AppearancePane({
  settings,
  busy,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  return (
    <SettingsSection>
      <SettingsRow
        label="Theme"
        description="Light and dark apply immediately. System follows your macOS appearance."
      >
        <SettingsSegmented
          label="Theme"
          value={settings?.theme ?? 'system'}
          disabled={busy || !settings}
          options={THEME_OPTIONS}
          onChange={(theme) => {
            if ((settings?.theme ?? 'system') !== theme) void onSave({ theme })
          }}
        />
      </SettingsRow>
      <SettingsRow
        label="App icon"
        description="Dock and menu bar. A packaged app’s Finder icon updates when you install a new build."
      >
        <div role="radiogroup" aria-label="App icon" className="flex max-w-full flex-wrap items-end justify-end gap-2.5">
          {APP_ICON_OPTIONS.map((option) => {
            const selected = parseAppIconStyle(settings?.appIcon) === option.id
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                title={option.label}
                disabled={busy || !settings}
                className="flex flex-col items-center gap-1.5 disabled:opacity-50"
                onClick={() => {
                  if (!selected) void onSave({ appIcon: option.id })
                }}
              >
                <span
                  className={cn(
                    'rounded-[14px] p-1',
                    selected ? 'ring-[1.5px] ring-[#18181B] ring-inset dark:ring-[#fafafa]' : '',
                  )}
                >
                  <img src={appIconPreviewSrc(option.id)} alt="" className="size-11 rounded-[10px]" />
                </span>
                <span
                  className={cn(
                    'text-[11px] leading-4 whitespace-nowrap',
                    selected ? 'font-medium text-[#18181B] dark:text-[#fafafa]' : 'text-[#71717A]',
                  )}
                >
                  {option.label}
                </span>
              </button>
            )
          })}
        </div>
      </SettingsRow>
    </SettingsSection>
  )
}

function LibraryPane({
  settings,
  busy,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  return (
    <SettingsSection>
      <SettingsRow label="Default view" description="List, grid, or text when you open the library.">
        <SettingsSegmented
          label="Default view"
          value={settings?.defaultView ?? 'list'}
          disabled={busy || !settings}
          options={[
            { id: 'grid' as const, label: 'Grid' },
            { id: 'list' as const, label: 'List' },
            { id: 'text' as const, label: 'Text' },
          ]}
          onChange={(defaultView) => {
            if ((settings?.defaultView ?? 'list') !== defaultView) void onSave({ defaultView })
          }}
        />
      </SettingsRow>
      <SettingsRow
        label="Default sort"
        description="How fonts are ordered when you open the library."
        htmlFor="default-sort"
      >
        <select
          id="default-sort"
          className={settingsSelectClass}
          value={settings?.defaultSort ?? 'name'}
          disabled={busy || !settings}
          onChange={(event) => void onSave({ defaultSort: event.target.value as SortMode })}
        >
          <option value="name">A–Z</option>
          <option value="added">Added</option>
        </select>
      </SettingsRow>
      <LatinPreviewRow settings={settings} busy={busy} onSave={onSave} />
    </SettingsSection>
  )
}

function LatinPreviewRow({
  settings,
  busy,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  const preset = settings?.latinPreview?.preset ?? 'Aa'
  const storedCustom = settings?.latinPreview?.custom ?? ''
  const [custom, setCustom] = useState(storedCustom)

  useEffect(() => {
    setCustom(storedCustom)
  }, [storedCustom])

  function persist(nextPreset: LatinPreviewPreset, nextCustom = custom) {
    void onSave({
      latinPreview: {
        preset: nextPreset,
        custom: normalizeLatinPreviewCustom(nextCustom),
      },
    })
  }

  function commitCustom() {
    const next = normalizeLatinPreviewCustom(custom)
    setCustom(next)
    if (next === storedCustom && preset === 'custom') return
    persist('custom', next)
  }

  return (
    <SettingsRow
      label="Latin preview"
      description="Letters shown on library and system cards for Latin-primary faces. Other scripts keep their own glyph."
      extra={
        preset === 'custom' ? (
          <div className="flex justify-end">
            <Input
              id="latin-preview-custom"
              value={custom}
              maxLength={LATIN_PREVIEW_MAX_LENGTH}
              disabled={busy || !settings}
              placeholder="Aa"
              aria-label="Custom Latin preview"
              className={cn(settingsFieldClass, 'max-w-[9.5rem]')}
              onChange={(event) => setCustom(event.target.value.slice(0, LATIN_PREVIEW_MAX_LENGTH))}
              onBlur={commitCustom}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.currentTarget.blur()
                }
              }}
            />
          </div>
        ) : null
      }
    >
      <SettingsSegmented
        label="Latin preview"
        value={preset}
        disabled={busy || !settings}
        options={[...LATIN_PREVIEW_PRESETS, 'custom' as const].map((option) => ({
          id: option,
          label: option === 'custom' ? 'Custom' : option,
        }))}
        onChange={(option) => {
          if (option !== preset) persist(option)
        }}
      />
    </SettingsRow>
  )
}

function FoldersPane({
  folders,
  watchFolders,
  busy,
  onSave,
  onAddFolder,
  onRelink,
  onSettingsChange,
}: {
  folders: WatchFolder[]
  watchFolders: string[]
  busy: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
  onAddFolder: () => void
  onRelink: (root: string) => void
  onSettingsChange: (settings: AppSettings) => void
}) {
  return (
    <SettingsSection>
      {folders.map((folder) => (
        <SettingsFolderRow
          key={folder.id}
          folder={folder}
          busy={busy}
          onPause={() =>
            void (folder.paused ? api.resumeFolder(folder.id) : api.pauseFolder(folder.id))
              .then(async () => onSettingsChange((await api.settings()).settings))
              .catch((error) =>
                toast.error(error instanceof Error ? error.message : 'Could not update folder'),
              )
          }
          onActions={(flags) =>
            void api
              .configureFolder({ id: folder.id, root: folder.root, ...flags })
              .then(async () => onSettingsChange((await api.settings()).settings))
              .catch((error) =>
                toast.error(error instanceof Error ? error.message : 'Could not update folder'),
              )
          }
          onRelink={() => onRelink(folder.root)}
          onRemove={() =>
            void onSave({
              watchFolders: watchFolders.filter((item) => item !== folder.root),
            })
          }
        />
      ))}
      <SettingsRow
        label="Add a watch folder"
        description="Each folder chooses whether to install new fonts and whether to reinstall updates. Pause stops both. Adding a folder previews a scan before watching starts."
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={settingsSoftButtonClass}
          disabled={busy}
          onClick={onAddFolder}
        >
          Add folder
        </Button>
      </SettingsRow>
    </SettingsSection>
  )
}

function InstallationPane({
  settings,
  busy,
  destinations,
  investigation,
  onSave,
  onCreateAdobeFolder,
  onRefreshDestinations,
}: {
  settings: AppSettings | null
  busy: boolean
  destinations: DestinationCapability[]
  investigation: DestinationInvestigationRow[]
  onSave: (patch: SettingsPatch) => Promise<void>
  onCreateAdobeFolder: () => void
  onRefreshDestinations: () => void
}) {
  const adobeAvailable = adobeTestingFolderAvailable(destinations)
  const adobe = destinations.find((item) => item.id === 'adobe-shared')
  const adobeRemedy = adobe?.remedy
    ?.replace(/\s*Cuttler will not create or chmod a system Adobe folder\./g, '')
    .trim()
  return (
    <SettingsSection>
      <SettingsRow
        label="Activate after adding"
        description="Turn this off to add fonts to the library without activating."
        htmlFor="install-after-upload"
      >
        <SettingsSwitch
          id="install-after-upload"
          label="Activate after adding"
          checked={settings?.installAfterUpload !== false}
          disabled={busy || !settings}
          onChange={(checked) => void onSave({ installAfterUpload: checked })}
        />
      </SettingsRow>
      <SettingsRow
        label="Automatically reinstall when an update is detected"
        description={GLOBAL_AUTO_REINSTALL_DESCRIPTION}
        htmlFor="auto-reinstall-on-update"
      >
        <SettingsSwitch
          id="auto-reinstall-on-update"
          label="Automatically reinstall when an update is detected"
          checked={settings?.autoReinstallOnUpdate === true}
          disabled={busy || !settings}
          onChange={(checked) => void onSave({ autoReinstallOnUpdate: checked })}
        />
      </SettingsRow>
      <SettingsRow
        label="Default install destination"
        description="Choose where new installs go. Adobe is a folder for apps to pick up — not the same as installing for macOS."
        htmlFor="default-destination"
      >
        <select
          id="default-destination"
          className={settingsSelectClass}
          aria-label="Default install destination"
          disabled={busy || !settings}
          value={settings?.defaultDestination ?? 'macos'}
          onChange={(event) =>
            void onSave({ defaultDestination: event.target.value as AppSettings['defaultDestination'] })
          }
        >
          {DESTINATIONS.map((option) => (
            <option
              key={option.id}
              value={option.id}
              disabled={destinationNeedsAdobe(option.id) && !adobeAvailable}
            >
              {option.label}
            </option>
          ))}
        </select>
      </SettingsRow>
      <SettingsRow
        label={
          <span className="inline-flex items-center gap-2">
            Adobe folder
            <span
              aria-hidden
              className={cn('size-1.5 rounded-full', adobe?.supported ? 'bg-[#22C55E]' : 'bg-[#F59E0B]')}
            />
          </span>
        }
        description={
          adobe?.supported
            ? 'Available for file placement on this Mac.'
            : 'Unavailable on this Mac.'
        }
        extra={
          <div className="space-y-1 text-[12px] text-[#71717A] dark:text-[#a1a1aa]">
            <div className="truncate font-mono text-[11px]" title={adobe?.path}>
              {adobe?.path}
            </div>
            {adobe?.reason && !adobe.supported ? <div>{adobe.reason}</div> : null}
            {adobeRemedy && !adobe.canCreate ? <div>{adobeRemedy}</div> : null}
            {investigation[0] ? (
              <details className="pt-1">
                <summary className="cursor-pointer text-[12.5px] font-medium text-[#71717A] dark:text-[#a1a1aa]">
                  Compatibility notes
                </summary>
                <div className="mt-2 space-y-2">
                  {investigation.map((row) => (
                    <div key={row.path}>
                      <div className="font-medium text-[#18181B] dark:text-[#fafafa]">{row.destination}</div>
                      <div>{row.applications}</div>
                      <div>{row.conclusion}</div>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        }
      >
        {adobe && !adobe.supported ? (
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={settingsSoftButtonClass}
              disabled={busy}
              onClick={onRefreshDestinations}
            >
              Check again
            </Button>
            {adobe.canCreate ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={settingsSoftButtonClass}
                disabled={busy}
                onClick={onCreateAdobeFolder}
              >
                Create folder
              </Button>
            ) : null}
          </div>
        ) : adobe?.supported ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={settingsSoftButtonClass}
            disabled={busy}
            onClick={onRefreshDestinations}
          >
            Check again
          </Button>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  )
}

function IntegrationsPane({
  settings,
  busy,
  isDesktop,
  highlightFinderSync,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  isDesktop: boolean
  highlightFinderSync: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  return (
    <SettingsSection
      id="finder-sync-settings"
      className={cn(
        highlightFinderSync && 'rounded-md ring-2 ring-ring/40 ring-offset-2 ring-offset-background',
      )}
    >
      {isDesktop ? (
        <SettingsRow
          label="Watch documents in Adobe and Office"
          description="When InDesign is in front, ask it for the fonts in its open documents, including while Missing Fonts is open. Illustrator, Photoshop, Acrobat, Word, and PowerPoint are read from the open file. A Figma file is not parsed. Off until you turn this on. This only opens the font sheet."
          htmlFor="watch-document-opens"
        >
          <SettingsSwitch
            id="watch-document-opens"
            label="Watch documents in Adobe and Office"
            checked={settings?.watchDocumentOpens === true}
            disabled={busy || !settings}
            onChange={(checked) => void onSave({ watchDocumentOpens: checked })}
          />
        </SettingsRow>
      ) : null}
      {isDesktop ? (
        <SettingsRow label={FINDER_SYNC_ENABLE_LABEL} description={FINDER_SYNC_ENABLE_DESCRIPTION}>
          <FinderSyncEnableButton disabled={busy || !settings} />
        </SettingsRow>
      ) : null}
    </SettingsSection>
  )
}

function ExportPane() {
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [includeFonts, setIncludeFonts] = useState(true)
  const [destination, setDestination] = useState('')
  const [created, setCreated] = useState<{ destinationPath: string; size: number } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    void api
      .backupPreview(includeFonts)
      .then((result) => {
        if (!cancelled) setPreview(result.preview)
      })
      .catch(() => {
        if (!cancelled) setPreview(null)
      })
    return () => {
      cancelled = true
    }
  }, [includeFonts])

  async function createBackup() {
    setBusy(true)
    try {
      const result = await api.createBackup(destination.trim() || undefined, includeFonts)
      setCreated(result)
      setPreview(result.preview)
      toast.success(`Backup saved (${formatBackupBytes(result.size)})`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the backup')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsSection>
      <SettingsRow label="Library backup" description={BACKUP_LICENSE_WARNING} />
      <SettingsRow
        label="Library size"
        description={
          preview
            ? `${preview.fontFiles} font files · ${preview.catalogEntries} library entries · ${formatBackupBytes(preview.uncompressedSize)} uncompressed. The backup file (.cuttlerbackup) will be about this size.`
            : 'Reading library size…'
        }
        extra={
          preview && (preview.missingFiles.length > 0 || preview.skippedProtected.length > 0) ? (
            <div className="space-y-1 text-[12px] leading-[1.45] text-[#71717A] dark:text-[#a1a1aa]">
              {preview.missingFiles.length > 0 ? (
                <p>
                  {preview.missingFiles.length} file(s) are missing on disk and cannot be included; they will be
                  named in the backup report.
                </p>
              ) : null}
              {preview.skippedProtected.length > 0 ? (
                <p>
                  {preview.skippedProtected.length} protected system, app, or Adobe Fonts file(s) are not included
                  in backups.
                </p>
              ) : null}
            </div>
          ) : null
        }
      />
      <SettingsRow
        label="Include font files"
        description="Turn off for a smaller, organisation-only backup."
        htmlFor="include-font-files"
      >
        <SettingsSwitch
          id="include-font-files"
          label="Include font files"
          checked={includeFonts}
          disabled={busy}
          onChange={setIncludeFonts}
        />
      </SettingsRow>
      <SettingsRow label="Destination" htmlFor="backup-destination">
        <Input
          id="backup-destination"
          aria-label="Backup destination path"
          placeholder="Destination .cuttlerbackup path (optional)"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          className={cn(settingsFieldClass, 'w-[min(100%,300px)] font-mono text-[11.5px]')}
        />
      </SettingsRow>
      <SettingsRow
        label="Create a backup of your library"
        description={
          created
            ? `Saved to ${created.destinationPath} (${formatBackupBytes(created.size)})`
            : undefined
        }
      >
        <Button
          type="button"
          className={settingsPrimaryButtonClass}
          disabled={busy}
          onClick={() => void createBackup()}
        >
          Create backup
        </Button>
      </SettingsRow>
    </SettingsSection>
  )
}

function RestoreReportDetails({ report, planned }: { report: RestoreReport; planned: boolean }) {
  return (
    <div className="space-y-1 text-[12px] leading-[1.45] text-[#71717A] dark:text-[#a1a1aa]">
      <p>
        {planned ? 'Would restore' : 'Restored'} {report.restored.length} · back on {report.reactivated.length} ·
        already on disk, left as-is {report.leftAsIs.length} · skipped (already present){' '}
        {report.skippedIdentical.length} · parked as extra {report.parkedAsExtra.length} · could not restore{' '}
        {report.failed.length}
      </p>
      {report.snapshotPath ? (
        <p>Snapshot of your previous library saved to {report.snapshotPath}.</p>
      ) : null}
      {report.failed.map((item) => (
        <p key={`${item.fileName}-${item.message}`}>Not restored: {item.message}</p>
      ))}
      {report.watchFoldersNotRestored.map((item) => (
        <p key={item.root}>
          Watch folder {item.root}: {item.reason}.
        </p>
      ))}
      {report.watchFoldersRestoredPaused.map((item) => (
        <p key={item.root}>Watch folder {item.root} restored paused — resume it when you are ready.</p>
      ))}
      {report.settingsKeysSkipped.length > 0 ? (
        <p>Settings secrets were not restored: {report.settingsKeysSkipped.join(', ')}.</p>
      ) : null}
    </div>
  )
}

function RestorePane() {
  const [restoreFonts, setRestoreFonts] = useState(true)
  const [restoreOrganization, setRestoreOrganization] = useState(true)
  const [restorePath, setRestorePath] = useState('')
  const [report, setReport] = useState<RestoreReport | null>(null)
  const [planned, setPlanned] = useState(false)
  const [busy, setBusy] = useState(false)

  async function planRestore() {
    setBusy(true)
    try {
      const result = await api.planRestore(restorePath.trim(), { restoreFonts, restoreOrganization })
      setReport(result.report)
      setPlanned(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not read that backup')
    } finally {
      setBusy(false)
    }
  }

  async function applyRestore() {
    setBusy(true)
    try {
      const result = await api.restoreBackup(restorePath.trim(), { restoreFonts, restoreOrganization })
      setReport(result.report)
      setPlanned(false)
      toast.success('Backup restored — fonts that were on are on again.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not restore that backup')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsSection>
      <SettingsRow
        label="Restore from backup"
        description={
          <>
            {BACKUP_RESTORE_WARNING} Restoring organisation replaces your current projects, smart projects, tags,
            and settings — a snapshot of your current library is saved first. Fonts already on disk are left as
            they are, fonts that were on come back on, and nothing deletes or parks your only copy of a font.
          </>
        }
      />
      <SettingsRow label="Backup file" htmlFor="backup-file">
        <Input
          id="backup-file"
          aria-label="Backup file path"
          placeholder="Path to a .cuttlerbackup file"
          value={restorePath}
          onChange={(event) => {
            setRestorePath(event.target.value)
            setPlanned(false)
          }}
          className={cn(settingsFieldClass, 'w-[min(100%,300px)] font-mono text-[11.5px]')}
        />
      </SettingsRow>
      <SettingsRow
        label="Restore fonts"
        description="Only restore on machines your licences cover."
        htmlFor="restore-fonts"
      >
        <SettingsSwitch
          id="restore-fonts"
          label="Restore fonts"
          checked={restoreFonts}
          disabled={busy}
          onChange={setRestoreFonts}
        />
      </SettingsRow>
      <SettingsRow
        label="Restore organisation"
        description="Replaces projects, smart projects, tags, and settings. A snapshot is saved first."
        htmlFor="restore-organisation"
      >
        <SettingsSwitch
          id="restore-organisation"
          label="Restore organisation"
          checked={restoreOrganization}
          disabled={busy}
          onChange={setRestoreOrganization}
        />
      </SettingsRow>
      <SettingsRow
        label="Review before applying"
        extra={report ? <RestoreReportDetails report={report} planned={planned} /> : null}
      >
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            className={settingsSoftButtonClass}
            disabled={busy || !restorePath.trim()}
            onClick={() => void planRestore()}
          >
            Preview restore
          </Button>
          <Button
            type="button"
            className={settingsPrimaryButtonClass}
            disabled={busy || !restorePath.trim()}
            onClick={() => void applyRestore()}
          >
            Restore
          </Button>
        </div>
      </SettingsRow>
    </SettingsSection>
  )
}

function CachesPane({
  settings,
  busy,
  officeCacheEnabled,
  adobeCacheEnabled,
  officeFontCache,
  adobeFontCache,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  officeCacheEnabled: boolean
  adobeCacheEnabled: boolean
  officeFontCache: OfficeFontCacheInfo | null
  adobeFontCache: AdobeFontCacheInfo | null
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  return (
    <div>
      <SettingsSection title="Microsoft Office">
        <SettingsRow
          label="Remove MS Office cache"
          description="Clear Office’s FontCache from the Font cache menu. Reinstall leaves it alone. Turn this off to leave Office alone."
          htmlFor="clear-office-font-cache"
          extra={
            officeCacheEnabled ? (
              <div className="text-[12px] text-[#71717A] dark:text-[#a1a1aa]">
                {officeFontCache?.exists ? (
                  <>
                    <div className="text-sm">Found on this Mac</div>
                    <div
                      className="truncate font-mono text-[11px] text-muted-foreground"
                      title={officeFontCache.path}
                    >
                      {officeFontCache.path}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm text-muted-foreground">
                      No Microsoft Office font cache was found on this Mac.
                    </div>
                    {officeFontCache?.path ? (
                      <div
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={officeFontCache.path}
                      >
                        Looked in {officeFontCache.path}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null
          }
        >
          <SettingsSwitch
            id="clear-office-font-cache"
            label="Remove MS Office cache"
            checked={officeCacheEnabled}
            disabled={busy || !settings}
            onChange={(checked) => void onSave({ clearOfficeFontCache: checked })}
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Adobe">
        <SettingsRow
          label="Remove Adobe font cache"
          description="Clear Adobe font list caches from the Font cache menu. Reinstall leaves them alone. Open Adobe apps still need a relaunch. Turn this off to leave Adobe alone."
          htmlFor="clear-adobe-font-cache"
          extra={
            adobeCacheEnabled ? (
              <div className="text-[12px] text-[#71717A] dark:text-[#a1a1aa]">
                {adobeFontCache?.exists ? (
                  <>
                    <div className="text-sm">
                      Found {adobeFontCache.paths.length}{' '}
                      {adobeFontCache.paths.length === 1 ? 'location' : 'locations'} on this Mac
                    </div>
                    {adobeFontCache.paths.slice(0, 3).map((item) => (
                      <div
                        key={item}
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={item}
                      >
                        {item}
                      </div>
                    ))}
                    {adobeFontCache.paths.length > 3 ? (
                      <div className="text-[11px] text-muted-foreground">
                        and {adobeFontCache.paths.length - 3} more
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div className="text-sm text-muted-foreground">
                      No Adobe font cache was found on this Mac.
                    </div>
                    {adobeFontCache?.roots[0] ? (
                      <div
                        className="truncate font-mono text-[11px] text-muted-foreground"
                        title={adobeFontCache.roots.join('\n')}
                      >
                        Looked in {adobeFontCache.roots[0]}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null
          }
        >
          <SettingsSwitch
            id="clear-adobe-font-cache"
            label="Remove Adobe font cache"
            checked={adobeCacheEnabled}
            disabled={busy || !settings}
            onChange={(checked) => void onSave({ clearAdobeFontCache: checked })}
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="macOS">
        <SettingsRow
          label="Clear font caches"
          description="Removes the macOS user font cache. Some apps may not see new or updated fonts until you log out. Reinstall never does this."
        >
          <ClearFontCachesControl
            disabled={busy}
            buttonClassName={settingsSoftButtonClass}
            onClear={() => api.clearFontCaches()}
            onLogOut={() => api.requestLogout()}
            onProbe={() => api.requestLogoutProbe()}
          />
        </SettingsRow>
        <SettingsRow
          label="Clear all font caches"
          description="Clears the macOS user font cache and, where turned on above, the Microsoft Office and Adobe font caches. It removes cache files only — no fonts or library entries are removed, and no administrator password is needed. Open apps may need to be relaunched to see updated fonts, and some apps may not see new or updated fonts until you log out."
        >
          <ClearAllFontCachesControl
            disabled={busy}
            buttonClassName={settingsDangerButtonClass}
            onClearAll={() => api.clearAllFontCaches()}
            onLogOut={() => api.requestLogout()}
            onProbe={() => api.requestLogoutProbe()}
          />
        </SettingsRow>
      </SettingsSection>
    </div>
  )
}

function HistoryNumberInput({
  id,
  value,
  min,
  disabled,
  onCommit,
}: {
  id: string
  value: number
  min: number
  disabled: boolean
  onCommit: (next: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => {
    setDraft(String(value))
  }, [value])
  return (
    <Input
      id={id}
      type="number"
      min={min}
      className={cn(settingsFieldClass, 'w-20 font-mono text-[11.5px]')}
      value={draft}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = Math.max(min, Number(draft) || value)
        setDraft(String(next))
        if (next !== value) onCommit(next)
      }}
    />
  )
}

function HistoryPane({
  settings,
  busy,
  onSave,
}: {
  settings: AppSettings | null
  busy: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
}) {
  return (
    <SettingsSection>
      <SettingsRow
        label="Revision budget"
        description="How much disk retained versions may use. Required rollback and pinned copies are kept even if older extras are removed."
        htmlFor="revision-budget"
      >
        <div className="flex items-center gap-2">
          <HistoryNumberInput
            id="revision-budget"
            value={Math.round((settings?.revisionBudgetBytes ?? 1073741824) / 1024 / 1024)}
            min={64}
            disabled={busy || !settings}
            onCommit={(next) => void onSave({ revisionBudgetBytes: next * 1024 * 1024 })}
          />
          <span className="text-[12.5px] text-[#71717A] dark:text-[#a1a1aa]">MB</span>
        </div>
      </SettingsRow>
      <SettingsRow
        label="Activity retention"
        description="How long activity stays on this Mac."
        htmlFor="activity-retention"
      >
        <div className="flex items-center gap-2">
          <HistoryNumberInput
            id="activity-retention"
            value={settings?.activityRetentionDays ?? 90}
            min={7}
            disabled={busy || !settings}
            onCommit={(next) => void onSave({ activityRetentionDays: next })}
          />
          <span className="text-[12.5px] text-[#71717A] dark:text-[#a1a1aa]">days</span>
        </div>
      </SettingsRow>
    </SettingsSection>
  )
}

function SettingsFolderRow({
  folder,
  busy,
  onPause,
  onActions,
  onRelink,
  onRemove,
}: {
  folder: WatchFolder
  busy: boolean
  onPause: () => void
  onActions: (flags: { installNew: boolean; autoUpdate: boolean }) => void
  onRelink: () => void
  onRemove: () => void
}) {
  const name = watchFolderName(folder.root)
  return (
    <SettingsRow
      label={
        <span className="inline-flex min-w-0 items-center gap-2">
          <span className="truncate font-medium" title={name}>{name}</span>
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              folder.availability === 'present' && !folder.paused && folder.watching
                ? 'bg-[#22C55E]'
                : 'bg-[#F59E0B]',
            )}
          />
          <span className="shrink-0 text-[12px] font-normal text-[#71717A] dark:text-[#a1a1aa]">
            {folderAvailabilityLabel(folder)}
          </span>
        </span>
      }
      description={
        <span className="block">
          {destinationLabel(folder.destinationId)}
          <span className="mt-0.5 block truncate font-mono text-[11px]" title={folder.root}>
            {folder.root}
          </span>
        </span>
      }
      extra={
        <div className="flex flex-wrap items-center gap-x-7 gap-y-2">
          {WATCH_FOLDER_ACTIONS.map((action) => (
            <div key={action.key} className="flex items-center gap-2.5">
              <SettingsSwitch
                label={`${action.label} for ${name}`}
                checked={folder[action.key]}
                disabled={busy}
                onChange={(checked) =>
                  onActions({
                    installNew: action.key === 'installNew' ? checked : folder.installNew,
                    autoUpdate: action.key === 'autoUpdate' ? checked : folder.autoUpdate,
                  })
                }
              />
              <span className="text-[12.5px] text-[#52525B] dark:text-[#a1a1aa]">{action.label}</span>
            </div>
          ))}
        </div>
      }
    >
        <div className="flex max-w-[min(100%,22rem)] flex-wrap items-center justify-end gap-2.5">
          <Button type="button" size="sm" variant="outline" className={settingsSoftButtonClass} disabled={busy} onClick={onPause}>
            {folder.paused ? 'Resume' : 'Pause'}
          </Button>
          <Button type="button" size="sm" variant="outline" className={settingsSoftButtonClass} disabled={busy} onClick={onRelink}>
            Relink
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={settingsDangerButtonClass}
            disabled={busy}
            aria-label={`Stop watching ${name}`}
            onClick={onRemove}
          >
            Stop watching
          </Button>
        </div>
    </SettingsRow>
  )
}
