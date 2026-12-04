import { Download, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { settingsPrimaryButtonClass, settingsSoftButtonClass } from '@/components/SettingsRow'
import {
  APP_UPDATE_GITHUB_RELEASES_URL,
  PARKED_AUTO_INSTALL_NOTICE,
  appUpdateDownloadUrl,
  appUpdateReleaseUrl,
  appUpdateRunningLine,
  openAppUpdateUrl,
  type AppUpdateStatus,
} from '@/lib/app-update'
import { formatBytes } from '@/lib/utils'

export function AppUpdateCard({
  status,
  installError = null,
  checking = false,
  onCheck,
  compact = false,
}: {
  status: AppUpdateStatus | null
  installError?: string | null
  checking?: boolean
  onCheck?: () => void
  compact?: boolean
}) {
  const updateAvailable = Boolean(status?.updateAvailable)
  const releaseUrl = status ? appUpdateReleaseUrl(status) : APP_UPDATE_GITHUB_RELEASES_URL
  const downloadUrl = status ? appUpdateDownloadUrl(status) : null
  const manualDownloadUrl = downloadUrl || releaseUrl
  const errorMessage = (installError || status?.error || '').trim() || null
  const asset = status?.preferredAsset
  const running = appUpdateRunningLine(status)
  const versionLabel = updateAvailable
    ? `Cuttler ${status?.latestVersion} is available`
    : status?.currentVersion
      ? `Cuttler ${status.currentVersion}`
      : 'Cuttler is up to date'
  const detail = updateAvailable
    ? `${running} ${PARKED_AUTO_INSTALL_NOTICE}`
    : status?.currentVersion
      ? `Cuttler is up to date. ${running}`
      : running

  return (
    <div data-app-update={updateAvailable ? 'available' : 'current'} className={compact ? 'py-2' : 'py-[15px]'}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="text-[13.5px] leading-5 text-[#18181B] dark:text-[#fafafa]">{versionLabel}</div>
          <p className="mt-[3px] text-[12px] leading-[1.45] text-[#A1A1AA] dark:text-[#71717A]">{detail}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5">
          {onCheck ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={checking}
              className={settingsSoftButtonClass}
              onClick={onCheck}
            >
              {checking ? 'Checking…' : 'Check for updates'}
            </Button>
          ) : null}
          {updateAvailable && downloadUrl ? (
            <Button
              type="button"
              size="sm"
              className={settingsPrimaryButtonClass}
              onClick={() => void openAppUpdateUrl(downloadUrl)}
            >
              <Download />
              Download
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={settingsSoftButtonClass}
            onClick={() => void openAppUpdateUrl(releaseUrl)}
          >
            <ExternalLink />
            {updateAvailable ? 'Open release' : 'Open releases'}
          </Button>
        </div>
      </div>
      {errorMessage ? (
        <div
          role="alert"
          data-app-update-error="true"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[7px] border border-red-500/25 bg-red-500/8 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          <span className="min-w-0 flex-1 leading-relaxed">{errorMessage}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={settingsSoftButtonClass}
            onClick={() => void openAppUpdateUrl(manualDownloadUrl)}
          >
            <Download />
            Download manually
          </Button>
        </div>
      ) : null}
      {updateAvailable && status?.releaseNotes ? (
        <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-[7px] bg-[#F4F4F5] px-3 py-2 text-xs leading-5 text-[#18181B] dark:bg-[#27272a] dark:text-[#fafafa]">
          {status.releaseNotes}
        </pre>
      ) : null}
      {updateAvailable && asset ? (
        <p className="mt-2 text-xs text-[#A1A1AA] dark:text-[#71717A]">
          {asset.name}
          {typeof asset.size === 'number' ? ` · ${formatBytes(asset.size)}` : ''}
        </p>
      ) : null}
    </div>
  )
}
