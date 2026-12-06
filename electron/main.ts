import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import path from 'node:path'
import fs from 'node:fs/promises'
import {
  enableMediaDemux,
  getEmbeddedSubtitles,
  getMediaProxyPhase,
  getSoftsubAttempts,
  getSoftsubDebugLogPath,
  isEmbeddedDemuxFinal,
  startMediaProxy,
  stopMediaProxy,
  waitEmbeddedSubtitles,
} from './mediaProxy'
// Required in many CI/cloud Linux environments
app.commandLine.appendSwitch('no-sandbox')
app.commandLine.appendSwitch('disable-gpu')

process.env.DIST = path.join(__dirname, '../dist')
process.env.VITE_PUBLIC = app.isPackaged
  ? process.env.DIST
  : path.join(process.env.DIST, '../public')

let mainWindow: BrowserWindow | null = null

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL

function createWindow() {
  // Match working.exe session behavior: no custom UA / webRequest Referer/Origin.
  const iconPath = app.isPackaged
    ? path.join(process.env.DIST!, 'brand', 'strain-logo.png')
    : path.join(process.env.VITE_PUBLIC!, 'brand', 'strain-logo.png')

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Strain IPTV Player',
    backgroundColor: '#050505',
    show: false,
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL)
  } else {
    mainWindow.loadFile(path.join(process.env.DIST!, 'index.html'))
  }
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
  mainWindow = null
})

app.on('before-quit', () => {
  void stopMediaProxy()
})

ipcMain.handle('playlist:open-file', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Open M3U Playlist',
    properties: ['openFile'],
    filters: [
      { name: 'M3U Playlists', extensions: ['m3u', 'm3u8'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  })

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }

  const filePath = result.filePaths[0]
  const content = await fs.readFile(filePath, 'utf-8')
  return { path: filePath, content, name: path.basename(filePath) }
})

ipcMain.handle('playlist:fetch-url', async (_event, url: string) => {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'StreamCast/1.0',
      Accept: '*/*',
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch playlist (${response.status})`)
  }

  const content = await response.text()
  return { path: url, content, name: url.split('/').pop() || 'Remote playlist' }
})

ipcMain.handle('xtream:fetch-json', async (_event, url: string) => {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'StreamCast/1.0',
      Accept: 'application/json, text/plain, */*',
    },
  })

  if (!response.ok) {
    throw new Error(`Provider request failed (${response.status})`)
  }

  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('Provider returned invalid data. Check server URL.')
  }
})

ipcMain.handle('xtream:fetch-text', async (_event, url: string) => {
  // Soft-fail probes: return body when it looks like SRT/VTT/ASS even if status is odd.
  // Short timeout so panel softsub probes never stall primary playback startup.
  try {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return null
    }

    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), 6_000)
    const response = await fetch(url, {
      redirect: 'follow',
      signal: abort.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/vtt,text/plain,application/x-subrip,application/octet-stream,*/*',
        Referer: `${parsed.origin}/`,
        Origin: parsed.origin,
      },
    }).finally(() => clearTimeout(timer))

    const text = await response.text()
    if (!text || text.length < 6) return null

    const head = text.slice(0, 240)
    const headLower = head.toLowerCase()
    if (headLower.includes('<!doctype') || headLower.includes('<html') || headLower.includes('<head')) {
      return null
    }

    const looksLikeSub =
      /^WEBVTT/i.test(head) ||
      /^\[Script Info\]/im.test(text) ||
      /^Dialogue:/m.test(text) ||
      /\d{2}:\d{2}:\d{2}[,.]\d{2,3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{2,3}/.test(head) ||
      /^\d+\s*\r?\n\d{2}:\d{2}/m.test(text.slice(0, 400))

    if (looksLikeSub) return text
    if (!response.ok) return null
    return text
  } catch {
    return null
  }
})

/**
 * v4.3: single-connection media proxy. Player uses localhost; ffmpeg demuxes
 * local temp snapshots only — never a second open of the Xtream play URL.
 */
ipcMain.handle('media:start-proxy', async (_event, remoteUrl: string, options?: { alternateUrls?: string[]; sidecarUrls?: string[]; enableDemux?: boolean }) => {
  return startMediaProxy(String(remoteUrl || ''), {
    alternateUrls: Array.isArray(options?.alternateUrls) ? options!.alternateUrls : [],
    sidecarUrls: Array.isArray(options?.sidecarUrls) ? options!.sidecarUrls : [],
    enableDemux: options?.enableDemux !== false,
  })
})

ipcMain.handle('media:enable-demux', async (_event, sessionId: string, options?: { alternateUrls?: string[]; sidecarUrls?: string[] }) => {
  return enableMediaDemux(String(sessionId || ''), {
    alternateUrls: Array.isArray(options?.alternateUrls) ? options!.alternateUrls : [],
    sidecarUrls: Array.isArray(options?.sidecarUrls) ? options!.sidecarUrls : [],
  })
})

ipcMain.handle('media:stop-proxy', async (_event, sessionId?: string) => {
  await stopMediaProxy(typeof sessionId === 'string' ? sessionId : undefined)
  return true
})

ipcMain.handle('media:wait-embedded-subtitles', async (_event, sessionId: string, timeoutMs?: number) => {
  return waitEmbeddedSubtitles(String(sessionId || ''), Number(timeoutMs) || 300_000)
})

ipcMain.handle('media:get-embedded-subtitles', async (_event, sessionId: string) => {
  return getEmbeddedSubtitles(String(sessionId || ''))
})

ipcMain.handle('media:embedded-demux-final', async (_event, sessionId: string) => {
  return isEmbeddedDemuxFinal(String(sessionId || ''))
})

ipcMain.handle('media:proxy-phase', async (_event, sessionId: string) => {
  return getMediaProxyPhase(String(sessionId || ''))
})

ipcMain.handle('media:softsub-debug', async (_event, sessionId: string) => {
  return {
    logPath: getSoftsubDebugLogPath(String(sessionId || '')),
    attempts: getSoftsubAttempts(String(sessionId || '')),
  }
})

/** Legacy no-op — remote URL demux stays disabled. */
ipcMain.handle('media:extract-embedded-subtitles', async () => {
  return {
    sourceUrl: null,
    tracks: [],
    skippedImageTracks: 0,
    textStreamCount: 0,
    complete: true,
    probedUrls: 0,
    error: 'Use media proxy (local demux) — remote URL demux disabled',
  }
})
