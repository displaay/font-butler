import { Download, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { settingsPrimaryButtonClass, settingsSoftButtonClass } from '@/components/SettingsRow'
import {
  APP_UPDATE_CHECK_FAILED_MESSAGE,
  APP_UPDATE_GITHUB_RELEASES_URL,
  PARKED_AUTO_INSTALL_NOTICE,
  appUpdateDownloadUrl,
  appUpdateManualDownloadUrl,
  appUpdateReleaseUrl,
  appUpdateRunningLine,
  openAppUpdateUrl,
  type AppUpdateInstallPhase,
  type AppUpdateStatus,
} from '@/lib/app-update'
import { formatBytes } from '@/lib/utils'

export function AppUpdateCard({
  status,
  checking = false,
  onCheck,
  compact = false,
  installPhase,
}: {
  status: AppUpdateStatus | null
  checking?: boolean
  onCheck?: () => void
  compact?: boolean
  installPhase?: AppUpdateInstallPhase
}) {
  const updateAvailable = Boolean(status?.updateAvailable)
  const checkFailed = Boolean(status?.error) && !updateAvailable
  const installFailed = installPhase === 'error' && updateAvailable
  const releaseUrl = status ? appUpdateReleaseUrl(status) : APP_UPDATE_GITHUB_RELEASES_URL
  const downloadUrl = status ? appUpdateDownloadUrl(status) : null
  const manual = appUpdateManualDownloadUrl(status)
  const asset = status?.preferredAsset
  const running = appUpdateRunningLine(status)
  const versionLabel = checkFailed
    ? status?.error || APP_UPDATE_CHECK_FAILED_MESSAGE
    : updateAvailable
      ? `Cuttler ${status?.latestVersion} is available`
      : status?.currentVersion
        ? `Cuttler ${status.currentVersion}`
        : 'Cuttler is up to date'
  const detail = checkFailed
    ? manual.assetKnown
      ? 'Download the disk image.'
      : 'Open the latest release.'
    : updateAvailable
      ? installFailed
        ? 'Update failed.'
        : `${running} ${PARKED_AUTO_INSTALL_NOTICE}`
      : status?.currentVersion
        ? `Cuttler is up to date. ${running}`
        : running
  const showFallbackDownload = checkFailed || (installFailed && !downloadUrl)

  return (
    <div
      data-app-update={checkFailed ? 'failed' : updateAvailable ? 'available' : 'current'}
      data-app-update-install={installFailed ? 'failed' : undefined}
      className={compact ? 'py-2' : 'py-[15px]'}
    >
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
          {updateAvailable && downloadUrl && !installFailed ? (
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
          {updateAvailable && downloadUrl && installFailed ? (
            <Button asChild size="sm" className={settingsPrimaryButtonClass}>
              <a
                href={downloadUrl}
                data-app-update-download={downloadUrl}
                onClick={(event) => {
                  event.preventDefault()
                  void openAppUpdateUrl(downloadUrl)
                }}
              >
                <Download />
                Download
              </a>
            </Button>
          ) : null}
          {showFallbackDownload ? (
            <Button asChild size="sm" className={settingsPrimaryButtonClass}>
              <a
                href={manual.url}
                data-app-update-download={manual.url}
                onClick={(event) => {
                  event.preventDefault()
                  void openAppUpdateUrl(manual.url)
                }}
              >
                <Download />
                {manual.assetKnown ? 'Download' : 'Latest release'}
              </a>
            </Button>
          ) : null}
          {checkFailed ? null : (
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
          )}
        </div>
      </div>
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
