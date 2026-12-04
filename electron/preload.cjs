const { contextBridge, ipcRenderer, webUtils } = require('electron')

const queuedWatchNotices = []
const watchNoticeListeners = new Set()

const queuedFinderCompare = []
const finderCompareListeners = new Set()

let queuedOpenCompare = false
const openCompareListeners = new Set()

let externalFontOpenDepth = 0
const externalFontOpenListeners = new Set()

function emitExternalFontOpenDepth() {
  const depth = externalFontOpenDepth
  for (const listener of externalFontOpenListeners) listener({ depth })
}

function applyExternalFontOpenDepth(payload) {
  const depth = payload?.depth
  externalFontOpenDepth = typeof depth === 'number' && depth >= 0 ? depth : externalFontOpenDepth
  emitExternalFontOpenDepth()
}

ipcRenderer.on('external-font-open', (_event, payload) => {
  applyExternalFontOpenDepth(payload)
})
ipcRenderer.on('watch-notices', (_event, notices) => {
  const list = Array.isArray(notices) ? notices : []
  if (list.length === 0) return
  if (watchNoticeListeners.size === 0) {
    queuedWatchNotices.push(...list)
    return
  }
  for (const listener of watchNoticeListeners) listener(list)
})
ipcRenderer.on('finder-compare', (_event, payload) => {
  if (finderCompareListeners.size === 0) {
    queuedFinderCompare.push(payload)
    return
  }
  for (const listener of finderCompareListeners) listener(payload)
})
ipcRenderer.on('open-compare', () => {
  if (openCompareListeners.size === 0) {
    queuedOpenCompare = true
    return
  }
  for (const listener of openCompareListeners) listener()
})

contextBridge.exposeInMainWorld('fontButlerDesktop', {
  platform: process.platform,
  getPathForFile: (file) => {
    try {
      const value = webUtils.getPathForFile(file)
      return value && String(value).trim() ? String(value) : undefined
    } catch {
      return undefined
    }
  },
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  pickFile: () => ipcRenderer.invoke('pick-file'),
  pickDocument: () => ipcRenderer.invoke('pick-document'),
  getApiToken: () => ipcRenderer.invoke('get-api-token'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  showDebugLogs: () => ipcRenderer.invoke('debug-console:show'),
  signalAppMounted: () => ipcRenderer.send('renderer-app-mounted'),
  onWatchNotices: (callback) => {
    const listener = (notices) => callback(notices)
    watchNoticeListeners.add(listener)
    if (queuedWatchNotices.length > 0) {
      const pending = queuedWatchNotices.splice(0, queuedWatchNotices.length)
      callback(pending)
    }
    return () => watchNoticeListeners.delete(listener)
  },
  pullAnnouncement: () => ipcRenderer.invoke('announcement:pending'),
  onAnnouncement: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('announcement:show', listener)
    return () => ipcRenderer.removeListener('announcement:show', listener)
  },
  dismissAnnouncement: (id) => {
    ipcRenderer.send('announcement:dismiss', id)
  },
  requestNotifications: () => ipcRenderer.invoke('request-notifications'),
  onOpenSettings: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('open-settings', listener)
    return () => ipcRenderer.removeListener('open-settings', listener)
  },
  onOpenDocument: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('open-document', listener)
    return () => ipcRenderer.removeListener('open-document', listener)
  },
  onDocumentWatchNote: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('document-watch-note', listener)
    return () => ipcRenderer.removeListener('document-watch-note', listener)
  },
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  openFinderExtensions: () => ipcRenderer.invoke('open-finder-extensions'),
  openFinderSyncLoginItems: () => ipcRenderer.invoke('open-finder-sync-login-items'),
  getFinderSyncAgentStatus: () => ipcRenderer.invoke('get-finder-sync-agent-status'),
  setFinderSyncAgentEnabled: (enabled) => ipcRenderer.invoke('set-finder-sync-agent-enabled', enabled),
  checkAppUpdate: (refresh) => ipcRenderer.invoke('check-app-update', refresh === true),
  getAppUpdateState: () => ipcRenderer.invoke('app-update-state'),
  onAppUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('app-update', listener)
    return () => ipcRenderer.removeListener('app-update', listener)
  },
  installAppUpdate: () => ipcRenderer.invoke('install-app-update'),
  getAppUpdateInstallState: () => ipcRenderer.invoke('app-update-install-state'),
  onAppUpdateInstall: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('app-update-install', listener)
    return () => ipcRenderer.removeListener('app-update-install', listener)
  },
  onReinstallFonts: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('reinstall-fonts', listener)
    return () => ipcRenderer.removeListener('reinstall-fonts', listener)
  },
  onOpenTab: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('open-tab', listener)
    return () => ipcRenderer.removeListener('open-tab', listener)
  },
  onFinderLinkTo: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('finder-link-to', listener)
    return () => ipcRenderer.removeListener('finder-link-to', listener)
  },
  onOpenCompare: (callback) => {
    const listener = () => callback()
    openCompareListeners.add(listener)
    if (queuedOpenCompare) {
      queuedOpenCompare = false
      callback()
    }
    return () => openCompareListeners.delete(listener)
  },
  onFinderCompare: (callback) => {
    const listener = (payload) => callback(payload)
    finderCompareListeners.add(listener)
    if (queuedFinderCompare.length > 0) {
      const pending = queuedFinderCompare.splice(0, queuedFinderCompare.length)
      for (const payload of pending) callback(payload)
    }
    return () => finderCompareListeners.delete(listener)
  },
  pickCompareFonts: () => ipcRenderer.invoke('pick-compare-fonts'),
  onExternalFontOpen: (callback) => {
    const listener = (payload) => callback(payload)
    externalFontOpenListeners.add(listener)
    if (externalFontOpenDepth > 0) {
      callback({ depth: externalFontOpenDepth })
    }
    return () => externalFontOpenListeners.delete(listener)
  },
})
