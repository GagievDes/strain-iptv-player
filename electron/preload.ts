import { contextBridge, ipcRenderer } from 'electron'

export type PlaylistFileResult = {
  path: string
  content: string
  name: string
}

export type EmbeddedSubtitleTrackResult = {
  language: string
  label: string
  vtt: string
}

export type EmbeddedSubtitleExtractResult = {
  sourceUrl: string | null
  tracks: EmbeddedSubtitleTrackResult[]
  skippedImageTracks: number
  textStreamCount?: number
  complete?: boolean
  probedUrls: number
  error?: string
  debugSummary?: string
}

export type MediaProxyStartResult = {
  sessionId: string
  localUrl: string
  remoteUrl: string
}

const api = {
  openPlaylistFile: (): Promise<PlaylistFileResult | null> =>
    ipcRenderer.invoke('playlist:open-file'),
  fetchPlaylistUrl: (url: string): Promise<PlaylistFileResult> =>
    ipcRenderer.invoke('playlist:fetch-url', url),
  fetchJson: (url: string): Promise<unknown> => ipcRenderer.invoke('xtream:fetch-json', url),
  fetchText: (url: string): Promise<string | null> =>
    ipcRenderer.invoke('xtream:fetch-text', url),
  /** @deprecated Remote URL demux — always empty. Prefer startMediaProxy + waitEmbeddedSubtitles. */
  extractEmbeddedSubtitles: (urls: string[]): Promise<EmbeddedSubtitleExtractResult> =>
    ipcRenderer.invoke('media:extract-embedded-subtitles', urls),
  startMediaProxy: (
    remoteUrl: string,
    options?: { alternateUrls?: string[]; sidecarUrls?: string[]; enableDemux?: boolean },
  ): Promise<MediaProxyStartResult> => ipcRenderer.invoke('media:start-proxy', remoteUrl, options),
  enableMediaDemux: (
    sessionId: string,
    options?: { alternateUrls?: string[]; sidecarUrls?: string[] },
  ): Promise<boolean> => ipcRenderer.invoke('media:enable-demux', sessionId, options),
  stopMediaProxy: (sessionId?: string): Promise<boolean> =>
    ipcRenderer.invoke('media:stop-proxy', sessionId),
  waitEmbeddedSubtitles: (
    sessionId: string,
    timeoutMs?: number,
  ): Promise<EmbeddedSubtitleExtractResult> =>
    ipcRenderer.invoke('media:wait-embedded-subtitles', sessionId, timeoutMs),
  getEmbeddedSubtitles: (sessionId: string): Promise<EmbeddedSubtitleExtractResult | null> =>
    ipcRenderer.invoke('media:get-embedded-subtitles', sessionId),
  isEmbeddedDemuxFinal: (sessionId: string): Promise<boolean> =>
    ipcRenderer.invoke('media:embedded-demux-final', sessionId),
  getMediaProxyPhase: (
    sessionId: string,
  ): Promise<'primary' | 'slot-scan' | 'alternates' | 'done' | 'unknown'> =>
    ipcRenderer.invoke('media:proxy-phase', sessionId),
  getSoftsubDebug: (
    sessionId: string,
  ): Promise<{ logPath: string | null; attempts: unknown[] }> =>
    ipcRenderer.invoke('media:softsub-debug', sessionId),
  isElectron: true as const,
}

contextBridge.exposeInMainWorld('streamcast', api)

export type StreamCastApi = typeof api
