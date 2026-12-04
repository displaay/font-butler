import {
  APP_UPDATE_GITHUB_RELEASES_URL,
  isAllowedAppUpdateUrl,
  type AppUpdateStatus,
} from '../../shared/app-update.ts'

export {
  APP_UPDATE_AUTO_INSTALL,
  APP_UPDATE_CHECK_FAILED_MESSAGE,
  APP_UPDATE_GITHUB_LATEST_RELEASE_URL,
  APP_UPDATE_GITHUB_RELEASES_URL,
  PARKED_AUTO_INSTALL_NOTICE,
  appUpdateManualDownloadUrl,
  appUpdateRowLabel,
  isAllowedAppUpdateUrl,
  shouldShowUpdatesTab,
} from '../../shared/app-update.ts'
export type { AppUpdateAsset, AppUpdateStatus } from '../../shared/app-update.ts'

export async function openAppUpdateUrl(url: string): Promise<boolean> {
  if (!isAllowedAppUpdateUrl(url)) return false
  const desktop = window.fontButlerDesktop?.openExternal
  if (desktop) {
    await desktop(url)
    return true
  }
  window.open(url, '_blank', 'noopener,noreferrer')
  return true
}

export function appUpdateReleaseUrl(
  status: Pick<AppUpdateStatus, 'htmlUrl'>,
): string {
  return status.htmlUrl || APP_UPDATE_GITHUB_RELEASES_URL
}

export function appUpdateDownloadUrl(
  status: Pick<AppUpdateStatus, 'preferredAsset'>,
): string | null {
  return status.preferredAsset?.url ?? null
}

export type AppUpdateInstallPhase = 'idle' | 'downloading' | 'verifying' | 'installing' | 'opening' | 'error'

export function appUpdateBadgeText(phase?: AppUpdateInstallPhase, percent?: number): string {
  if (phase === 'error') return 'Error'
  if (phase === 'downloading') return typeof percent === 'number' ? `${percent}%` : '…'
  if (phase === 'verifying' || phase === 'installing' || phase === 'opening') return '…'
  return 'Update'
}

export function appUpdateRunningLine(
  status?: { currentVersion?: string; testFeedBuild?: boolean; testFeedDataDir?: string } | null,
): string {
  if (!status?.currentVersion) return 'Check GitHub Releases for a newer build.'
  if (!status.testFeedBuild) return `This Mac is running ${status.currentVersion}.`
  const dataDir = status.testFeedDataDir?.trim()
  const base = `This Mac is running ${status.currentVersion}. TEST BUILD`
  return dataDir ? `${base}. Data folder: ${dataDir}` : base
}

export function appUpdateBadgeLabel(version: string, phase?: AppUpdateInstallPhase): string {
  if (phase === 'error') return `Update to Cuttler ${version} failed`
  if (phase && phase !== 'idle') return `Updating to Cuttler ${version}`
  return `Update to Cuttler ${version}`
}

export function appUpdateClickIgnored(phase?: AppUpdateInstallPhase): boolean {
  return phase === 'downloading' || phase === 'verifying' || phase === 'installing' || phase === 'opening'
}

const APP_UPDATE_INSTALL_PHASES = new Set<AppUpdateInstallPhase>([
  'idle',
  'downloading',
  'verifying',
  'installing',
  'opening',
  'error',
])

export function appUpdateInstallFromMain(payload?: {
  phase?: string
  percent?: number
  error?: string
} | null): { phase: AppUpdateInstallPhase; percent?: number; error?: string } {
  const phase = payload && APP_UPDATE_INSTALL_PHASES.has(payload.phase as AppUpdateInstallPhase)
    ? (payload.phase as AppUpdateInstallPhase)
    : 'idle'
  if (phase === 'idle') return { phase: 'idle' }
  return {
    phase,
    ...(typeof payload?.percent === 'number' ? { percent: payload.percent } : {}),
    ...(typeof payload?.error === 'string' ? { error: payload.error } : {}),
  }
}
