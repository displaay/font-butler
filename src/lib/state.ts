import type { CatalogEntry } from './types'

/** Per-instance install state shown in list expand and inspector Instances. */
export type InstanceInstallState = 'installed' | 'deactivated' | 'uninstalled'

export function instanceInstallState(entry: CatalogEntry): InstanceInstallState {
  if (entry.previewOnly) return 'uninstalled'
  if (entry.status === 'deactivated') return 'deactivated'
  if (entry.status === 'uninstalled' || entry.status === 'source-missing') {
    return entry.installedPath || entry.disabledPath ? 'deactivated' : 'uninstalled'
  }
  return 'installed'
}

export function instanceInstallLabel(state: InstanceInstallState): string {
  if (state === 'installed') return 'Installed'
  if (state === 'deactivated') return 'Deactivated'
  return 'Not installed'
}

export type CopyDestinations = {
  macos: boolean
  adobe: boolean
}

export function entryCopyDestinations(
  entry: Pick<
    CatalogEntry,
    'previewOnly' | 'status' | 'installedPath' | 'disabledPath' | 'installations'
  >,
): CopyDestinations {
  if (entry.previewOnly) return { macos: false, adobe: false }
  const copies = entry.installations ?? []
  const adobe = copies.some(
    (copy) =>
      copy.destinationId === 'adobe-shared' &&
      copy.verification === 'file-present' &&
      !copy.parkedPath,
  )
  // A row disabled in Font Book keeps a live Adobe-folder copy; rows the app parked never count.
  if (entry.status === 'deactivated') return { macos: false, adobe: adobe && !entry.disabledPath }
  const macosCopy = copies.some(
    (copy) => copy.destinationId === 'macos' && copy.verification === 'file-present',
  )
  const macos =
    copies.length > 0
      ? macosCopy
      : Boolean(entry.installedPath)
  return { macos, adobe }
}

export function familyCopyDestinations(
  entries: Array<
    Pick<CatalogEntry, 'previewOnly' | 'status' | 'installedPath' | 'disabledPath' | 'installations'>
  >,
): CopyDestinations {
  let macos = false
  let adobe = false
  for (const entry of entries) {
    const dest = entryCopyDestinations(entry)
    if (dest.macos) macos = true
    if (dest.adobe) adobe = true
  }
  return { macos, adobe }
}

export function displayStateParts(entry: CatalogEntry): string[] {
  const parts: string[] = []
  if (entry.previewOnly) {
    parts.push('Web font · Preview only')
  } else if (entry.status === 'deactivated') {
    parts.push('Deactivated')
  } else if (entry.status === 'uninstalled' || entry.status === 'source-missing') {
    parts.push(entry.installedPath || entry.disabledPath ? 'Deactivated' : 'Not installed')
  } else {
    parts.push('Installed')
  }
  const availability = entry.sourceAvailability
  if (availability === 'offline') {
    parts.push('Source drive offline')
  } else if (availability === 'unreadable') {
    parts.push('Source unreadable')
  } else if (entry.status === 'outdated' || entry.updateHold === 'relink-review') {
    parts.push('Update available')
  }
  if (entry.updateHold === 'restore') {
    parts.push('Updates paused after restore')
  } else if (entry.updateHold === 'relink-review') {
    parts.push('Review incoming source')
  }
  return [...new Set(parts)]
}

export function displayStateLabel(entry: CatalogEntry): string {
  return displayStateParts(entry).join(' · ')
}

export function isNotInstalledLabel(entry: CatalogEntry): boolean {
  return displayStateParts(entry).includes('Not installed')
}

/** Soft-tile detail line: warn, danger, or muted. Install state is not an alert. */
export function gridDetailTone(text: string): 'warn' | 'danger' | 'muted' {
  if (
    text === 'Trial' ||
    text === 'Two copies' ||
    text.includes('Update') ||
    text.includes('Review') ||
    text.includes('paused')
  ) {
    return 'warn'
  }
  if (
    text.includes('offline') ||
    text.includes('unreadable') ||
    text.includes('missing') ||
    text.includes('Preview') ||
    isMixedFormatConflict(text)
  ) {
    return 'danger'
  }
  return 'muted'
}

/** Duplicate-format alerts only. "Not installed" and "2 of 5 installed" are not conflicts. */
function isMixedFormatConflict(text: string): boolean {
  if (text === 'Multiple formats installed') return true
  return /^[A-Z0-9]+ and [A-Z0-9]+ installed$/.test(text)
}

export function needsLocateSource(entry: CatalogEntry): boolean {
  if (entry.previewOnly) return entry.sourceAvailability === 'missing' || entry.status === 'source-missing'
  return (
    entry.sourceAvailability === 'missing' ||
    entry.status === 'source-missing' ||
    (entry.sourceAvailability === 'none' && Boolean(entry.installedPath))
  )
}

export function collectionScopeLabel(entry: CatalogEntry): string | null {
  if (entry.faces.length <= 1) return null
  return `This changes all ${entry.faces.length} faces in this collection.`
}
