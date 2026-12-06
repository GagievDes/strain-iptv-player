import { useEffect, useMemo, useRef, useState } from 'react'
import Hls from 'hls.js'
import mpegts from 'mpegts.js'
import {
  Captions,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { MediaItem } from '../lib/media'
import {
  fetchSubtitleText,
  groupSubtitleTracks,
  looksLikeSubtitlePayload,
  srtToVtt,
  trackFromExternal,
  trackFromHls,
  trackFromTextTrack,
  type ExternalSubtitleRef,
  type SubtitlePack,
  type SubtitleTrack,
} from '../lib/subtitles'
import {
  discoverXtreamSubtitleCandidates,
  type XtreamCredentials,
} from '../lib/xtream'
import { getProxyUrl, isDesktopApp, PROXY_BLOCKED_MESSAGE, throughProxy } from '../lib/platform'

type VideoPlayerProps = {
  item: MediaItem | null
  resumeAtSeconds?: number
  xtream?: XtreamCredentials
  onProgress?: (payload: {
    positionSeconds: number
    durationSeconds: number
  }) => void
}

function isHlsUrl(url: string) {
  // Match working.exe: only treat real playlist URLs as HLS (not password substrings).
  return /\.m3u8($|\?)/i.test(url)
}

function mpegtsKind(url: string): 'mse' | 'flv' | null {
  if (/\.flv($|\?)/i.test(url)) return 'flv'
  if (/\.ts($|\?)/i.test(url)) return 'mse'
  return null
}

function webBlockedHttp(url: string) {
  if (isDesktopApp() || getProxyUrl()) return false
  if (typeof location === 'undefined' || location.protocol !== 'https:') return false
  try {
    return new URL(url).protocol === 'http:'
  } catch {
    return false
  }
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function isListableTextTrack(track: TextTrack) {
  if (track.kind === 'metadata' || track.kind === 'chapters') return false
  // Chromium often leaves kind empty for in-band / injected tracks.
  if (track.kind === 'subtitles' || track.kind === 'captions' || !track.kind) return true
  return false
}

export function VideoPlayer({ item, resumeAtSeconds = 0, xtream, onProgress }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsRef = useRef<Hls | null>(null)
  const mpegtsRef = useRef<ReturnType<typeof mpegts.createPlayer> | null>(null)
  const onProgressRef = useRef(onProgress)
  const externalBlobUrls = useRef<string[]>([])
  const externalTrackEls = useRef<HTMLTrackElement[]>([])
  const externalTracksRef = useRef<SubtitleTrack[]>([])
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([])
  const [activeSubtitleId, setActiveSubtitleId] = useState<string | null>(null)
  const [subsOpen, setSubsOpen] = useState(false)
  const [subsStatus, setSubsStatus] = useState<string | null>(null)
  const [subsScanFinal, setSubsScanFinal] = useState(false)
  const [expandedPack, setExpandedPack] = useState<string | null>(null)
  const resumeApplied = useRef(false)
  const canSeek = item?.kind === 'movie' || item?.kind === 'episode'

  const packs = useMemo(() => groupSubtitleTracks(subtitleTracks), [subtitleTracks])

  useEffect(() => {
    onProgressRef.current = onProgress
  }, [onProgress])

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const clearExternalTracks = () => {
    for (const el of externalTrackEls.current) {
      el.remove()
    }
    externalTrackEls.current = []
    for (const url of externalBlobUrls.current) {
      URL.revokeObjectURL(url)
    }
    externalBlobUrls.current = []
    externalTracksRef.current = []
  }

  useEffect(() => {
    resumeApplied.current = false
    setSubsOpen(false)
    setExpandedPack(null)
    setActiveSubtitleId(null)
    setSubtitleTracks([])
    setSubsStatus(null)
    setSubsScanFinal(false)
    setCurrentTime(0)
    setDuration(0)
    clearExternalTracks()
  }, [item?.id, resumeAtSeconds])

  const collectTracks = (): SubtitleTrack[] => {
    const video = videoRef.current
    const hls = hlsRef.current
    const merged: SubtitleTrack[] = [...externalTracksRef.current]
    const seen = new Set(merged.map((track) => track.id))

    if (hls) {
      const list = hls.subtitleTracks?.length
        ? hls.subtitleTracks
        : ((hls as unknown as { allSubtitleTracks?: typeof hls.subtitleTracks }).allSubtitleTracks ?? [])
      list.forEach((track, index) => {
        const next = trackFromHls(index, track)
        if (!seen.has(next.id)) {
          seen.add(next.id)
          merged.push(next)
        }
      })
    }

    if (video) {
      // Force Chromium to materialize in-band tracks (disabled tracks stay invisible forever).
      for (let i = 0; i < video.textTracks.length; i += 1) {
        const track = video.textTracks[i]
        if (track.mode === 'disabled' && isListableTextTrack(track)) {
          track.mode = 'hidden'
        }
      }

      for (let i = 0; i < video.textTracks.length; i += 1) {
        const track = video.textTracks[i]
        if (!isListableTextTrack(track)) continue
        // Skip tracks we already represent via external inject (same label+lang).
        const next = trackFromTextTrack(i, track)
        const duplicate = merged.some(
          (existing) =>
            existing.source !== 'hls' &&
            existing.language === next.language &&
            (existing.label === next.label || existing.source === 'external'),
        )
        if (duplicate || seen.has(next.id)) continue
        seen.add(next.id)
        merged.push(next)
      }
    }

    return merged
  }

  const refreshTextTracks = () => {
    setSubtitleTracks(collectTracks())
  }

  const applySubtitleSelection = (track: SubtitleTrack | null) => {
    const video = videoRef.current
    const hls = hlsRef.current
    if (!video) return

    for (let i = 0; i < video.textTracks.length; i += 1) {
      video.textTracks[i].mode = 'disabled'
    }

    if (hls) {
      hls.subtitleDisplay = Boolean(track && track.source === 'hls')
      hls.subtitleTrack = track && track.source === 'hls' ? track.index : -1
    }

    if (track?.source === 'text' || track?.source === 'external') {
      const textTrack = video.textTracks[track.index]
      if (textTrack) {
        textTrack.mode = 'showing'
      } else {
        // External tracks may re-index after inject — match by label/lang.
        for (let i = 0; i < video.textTracks.length; i += 1) {
          const candidate = video.textTracks[i]
          if (
            isListableTextTrack(candidate) &&
            (candidate.label === track.label || candidate.language === track.language)
          ) {
            candidate.mode = 'showing'
            break
          }
        }
      }
    }

    setActiveSubtitleId(track?.id ?? null)
  }

  /** Inject one softsub body as a blob WebVTT track (no video CORS needed). */
  const injectVttText = (ref: ExternalSubtitleRef, raw: string) => {
    const video = videoRef.current
    if (!video) return false
    const key = `${ref.language}|${ref.label}`
    if (externalTracksRef.current.some((t) => `${t.language}|${t.label}` === key)) return false
    let vtt: string
    try {
      vtt = srtToVtt(raw)
    } catch {
      return false
    }
    const blobUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))
    externalBlobUrls.current.push(blobUrl)
    const trackEl = document.createElement('track')
    trackEl.kind = 'subtitles'
    trackEl.label = ref.label
    trackEl.srclang = ref.language === 'und' ? 'en' : ref.language
    trackEl.src = blobUrl
    trackEl.default = false
    video.appendChild(trackEl)
    externalTrackEls.current.push(trackEl)
    const textIndex = Array.from(video.textTracks).findIndex(
      (track) => track.label === ref.label || track.language === ref.language,
    )
    const next = trackFromExternal(
      textIndex >= 0 ? textIndex : externalTracksRef.current.length,
      { ...ref, url: blobUrl },
    )
    externalTracksRef.current = [...externalTracksRef.current, next]
    return true
  }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    let cancelled = false
    let urlIndex = 0
    let softsubsStarted = false
    let softsubTimer: number | null = null
    const candidates = item ? [item.url, ...(item.alternateUrls ?? [])].filter(Boolean) : []

    // Match working.exe / v5.2 cleanup — destroy HLS, clear src. No media-proxy touch.
    const cleanup = () => {
      if (softsubTimer != null) window.clearTimeout(softsubTimer)
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      if (mpegtsRef.current) {
        mpegtsRef.current.destroy()
        mpegtsRef.current = null
      }
      video.removeAttribute('src')
      video.load()
      clearExternalTracks()
    }

    const applyResume = () => {
      if (resumeApplied.current || !resumeAtSeconds || resumeAtSeconds < 3) return
      if (Number.isFinite(video.duration) && resumeAtSeconds < video.duration - 2) {
        video.currentTime = resumeAtSeconds
        resumeApplied.current = true
      }
    }

    /**
     * Softsubs ONLY after playback has started. Panel JSON + few sequential subtitle
     * GETs (never speculative empty-panel spray; never media proxy / play URL demux).
     * One GET per candidate (probe+inject combined) to limit Xtream slot use.
     */
    const loadPanelSoftsubsAfterPlay = async () => {
      if (softsubsStarted || cancelled) return
      softsubsStarted = true

      if (!item || (item.kind !== 'movie' && item.kind !== 'episode')) {
        setSubsScanFinal(true)
        return
      }
      if (!xtream) {
        setSubsScanFinal(true)
        return
      }

      try {
        const discovered = await discoverXtreamSubtitleCandidates(xtream, item)
        if (cancelled) return

        if (discovered.candidates.length === 0) {
          setSubsScanFinal(true)
          return
        }

        let loaded = 0
        const seenLang = new Set<string>()
        for (const ref of discovered.candidates.slice(0, 4)) {
          if (cancelled) return
          if (ref.language !== 'und' && seenLang.has(ref.language)) continue
          const raw = await fetchSubtitleText(ref.url)
          if (!raw || !looksLikeSubtitlePayload(raw)) continue
          if (injectVttText(ref, raw)) {
            loaded += 1
            if (ref.language !== 'und') seenLang.add(ref.language)
          }
          if (loaded >= 4) break
        }
        if (cancelled) return

        setSubsScanFinal(true)
        refreshTextTracks()
        if (loaded > 0) {
          setSubsStatus(`Subtitles: ${loaded} track(s)`)
          window.setTimeout(() => {
            if (!cancelled) setSubsStatus(null)
          }, 2800)
        }
      } catch {
        if (!cancelled) setSubsScanFinal(true)
      }
    }

    const scheduleSoftsubsAfterPlay = () => {
      if (softsubsStarted || cancelled) return
      // Let the media connection settle before any panel/subtitle GETs.
      if (softsubTimer != null) window.clearTimeout(softsubTimer)
      softsubTimer = window.setTimeout(() => {
        void loadPanelSoftsubsAfterPlay()
      }, 2500)
    }

    const onPlaying = () => {
      setLoading(false)
      setPlaying(true)
      setError(null)
      applyResume()
      refreshTextTracks()
      scheduleSoftsubsAfterPlay()
    }
    const onPause = () => setPlaying(false)
    const onWaiting = () => setLoading(true)
    const onLoaded = () => {
      applyResume()
      if (Number.isFinite(video.duration)) setDuration(video.duration)
      refreshTextTracks()
    }

    /**
     * v5.2 play path (do not change): direct remote URL only.
     * Softsubs attach after `playing` via scheduleSoftsubsAfterPlay — never here.
     */
    const playUrl = (url: string) => {
      cleanup()
      softsubsStarted = false
      setLoading(true)
      setError(null)
      setPlaying(false)
      setSubtitleTracks([])
      setActiveSubtitleId(null)
      setSubsStatus(null)
      setSubsScanFinal(false)

      const showBlocked = () => {
        setLoading(false)
        setSubsScanFinal(true)
        setError(PROXY_BLOCKED_MESSAGE)
      }

      const fail = () => {
        if (cancelled) return
        urlIndex += 1
        if (urlIndex < candidates.length) {
          playUrl(candidates[urlIndex])
          return
        }
        setLoading(false)
        setSubsScanFinal(true)
        setError('Stream failed to load. Try another title.')
      }

      // Desktop stays on the direct URL. The web build may prefix a user-supplied proxy.
      const desktop = isDesktopApp()
      if (!desktop && webBlockedHttp(url)) {
        showBlocked()
        return
      }
      const sourceUrl = desktop ? url : throughProxy(url)

      if (isHlsUrl(url) && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: item?.kind === 'live',
          maxBufferLength: 30,
        })
        hlsRef.current = hls
        hls.subtitleDisplay = false
        hls.loadSource(sourceUrl)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          applyResume()
          refreshTextTracks()
          void video.play().catch(() => {
            setError('Playback was blocked. Press play to start.')
            setLoading(false)
            setSubsScanFinal(true)
          })
        })
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => refreshTextTracks())
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          if (!desktop && data.type === Hls.ErrorTypes.NETWORK_ERROR && !getProxyUrl()) {
            showBlocked()
            return
          }
          fail()
        })
        return
      }

      const tsKind = mpegtsKind(url)
      if (!desktop && tsKind && mpegts.isSupported()) {
        const player = mpegts.createPlayer(
          {
            type: tsKind,
            isLive: item?.kind === 'live',
            url: sourceUrl,
            cors: true,
            withCredentials: false,
          },
          { enableWorker: false, lazyLoad: false },
        )
        mpegtsRef.current = player
        player.attachMediaElement(video)
        player.on(mpegts.Events.ERROR, (errorType: string) => {
          if (cancelled) return
          if (!getProxyUrl() && errorType === mpegts.ErrorTypes.NETWORK_ERROR) {
            showBlocked()
            return
          }
          fail()
        })
        player.load()
        const started = player.play()
        if (started && typeof (started as Promise<void>).catch === 'function') {
          void (started as Promise<void>).catch(() => {
            setError('Playback was blocked. Press play to start.')
            setLoading(false)
          })
        }
        return
      }

      video.src = sourceUrl
      void video.play().catch(fail)
    }

    cleanup()
    setError(null)
    setPlaying(false)
    setSubtitleTracks([])
    setActiveSubtitleId(null)
    setSubsStatus(null)
    setSubsScanFinal(false)

    if (!item || candidates.length === 0) {
      setLoading(false)
      return
    }

    const onMediaError = () => {
      if (cancelled) return
      const mediaError = video.error
      if (
        !isDesktopApp() &&
        !getProxyUrl() &&
        mediaError?.code === MediaError.MEDIA_ERR_NETWORK
      ) {
        setLoading(false)
        setSubsScanFinal(true)
        setError(PROXY_BLOCKED_MESSAGE)
        return
      }
      urlIndex += 1
      if (urlIndex < candidates.length) {
        playUrl(candidates[urlIndex])
        return
      }
      setLoading(false)
      setSubsScanFinal(true)
      setError('Unable to play this stream. It may be offline or blocked.')
    }

    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime || 0)
      if (Number.isFinite(video.duration)) setDuration(video.duration)
      const progress = onProgressRef.current
      if (!progress || item.kind === 'live') return
      if (!video.duration || !Number.isFinite(video.duration)) return
      if (video.currentTime < 2) return
      progress({
        positionSeconds: video.currentTime,
        durationSeconds: video.duration,
      })
    }

    const onTrackChange = () => refreshTextTracks()

    video.addEventListener('playing', onPlaying)
    video.addEventListener('pause', onPause)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('error', onMediaError)
    video.addEventListener('loadedmetadata', onLoaded)
    video.addEventListener('timeupdate', onTimeUpdate)
    video.addEventListener('durationchange', onLoaded)
    video.textTracks.addEventListener('addtrack', onTrackChange)
    video.textTracks.addEventListener('change', onTrackChange)

    playUrl(candidates[0])

    return () => {
      cancelled = true
      if (softsubTimer != null) window.clearTimeout(softsubTimer)
      const progress = onProgressRef.current
      if (progress && item.kind !== 'live' && video.currentTime > 2) {
        progress({
          positionSeconds: video.currentTime,
          durationSeconds: Number.isFinite(video.duration) ? video.duration : 0,
        })
      }
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('error', onMediaError)
      video.removeEventListener('loadedmetadata', onLoaded)
      video.removeEventListener('timeupdate', onTimeUpdate)
      video.removeEventListener('durationchange', onLoaded)
      video.textTracks.removeEventListener('addtrack', onTrackChange)
      video.textTracks.removeEventListener('change', onTrackChange)
      cleanup()
    }
  }, [item, resumeAtSeconds, xtream])

  useEffect(() => {
    if (!item) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return
      }
      const shell = document.getElementById('player-shell')
      const active = document.activeElement
      const focusInPlayer =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        (shell != null && shell.contains(active))
      if (!focusInPlayer) return
      const video = videoRef.current
      if (!video) return
      if (event.key === ' ' || event.key === 'MediaPlayPause' || event.key === 'Enter') {
        if (target instanceof HTMLElement && target.tagName === 'BUTTON') return
        event.preventDefault()
        if (video.paused) void video.play().catch(() => setError('Unable to start playback.'))
        else video.pause()
      } else if ((event.key === 'ArrowRight' || event.key === 'MediaFastForward') && canSeek) {
        event.preventDefault()
        video.currentTime = Math.min((video.currentTime || 0) + 10, Number.isFinite(video.duration) ? video.duration : Infinity)
      } else if ((event.key === 'ArrowLeft' || event.key === 'MediaRewind') && canSeek) {
        event.preventDefault()
        video.currentTime = Math.max((video.currentTime || 0) - 10, 0)
      } else if (event.key === 'm' || event.key === 'M') {
        video.muted = !video.muted
        setMuted(video.muted)
      } else if (event.key === 'f' || event.key === 'F') {
        const shell = document.getElementById('player-shell')
        if (!shell) return
        if (!document.fullscreenElement) void shell.requestFullscreen()
        else void document.exitFullscreen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, canSeek])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play().catch(() => setError('Unable to start playback.'))
    } else {
      video.pause()
    }
  }

  const toggleMute = () => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setMuted(video.muted)
  }

  const toggleFullscreen = async () => {
    const shell = document.getElementById('player-shell')
    if (!shell) return
    if (!document.fullscreenElement) {
      await shell.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  }

  const seekTo = (value: number) => {
    const video = videoRef.current
    if (!video || !canSeek || !Number.isFinite(value)) return
    video.currentTime = Math.min(Math.max(value, 0), duration || value)
    setCurrentTime(video.currentTime)
  }

  const selectPack = (pack: SubtitlePack) => {
    if (pack.tracks.length === 1) {
      applySubtitleSelection(pack.tracks[0])
      setExpandedPack(null)
      setSubsOpen(false)
      return
    }
    setExpandedPack((prev) => (prev === pack.language ? null : pack.language))
  }

  const selectTrack = (track: SubtitleTrack) => {
    applySubtitleSelection(track)
    setExpandedPack(null)
    setSubsOpen(false)
  }

  const activeTrack = subtitleTracks.find((track) => track.id === activeSubtitleId) ?? null

  return (
    <section id="player-shell" className="player-shell" aria-label="Video player">
      <div className="player-stage">
        {!item && (
          <div className="player-empty">
            <p className="player-brand">Strain IPTV Player</p>
            <h2>Live TV, movies, and series</h2>
            <p>Sign in with Xtream, then browse Live, Movies, or Series. Progress is saved so you can resume later.</p>
          </div>
        )}

        <video
          ref={videoRef}
          className={`player-video ${item ? 'is-active' : ''}`}
          playsInline
          controls={false}
        />

        {loading && item && <div className="player-status">Buffering…</div>}
        {error && item && <div className="player-error">{error}</div>}

        {item && (
          <div className="player-chrome">
            {canSeek && (
              <div className="seek-row">
                <span className="seek-time">{formatTime(currentTime)}</span>
                <input
                  className="seek-bar"
                  type="range"
                  min={0}
                  max={Math.max(duration || 0, 0.1)}
                  step={0.1}
                  value={Math.min(currentTime, duration || currentTime)}
                  onChange={(event) => seekTo(Number(event.target.value))}
                  aria-label="Seek"
                />
                <span className="seek-time">{formatTime(duration)}</span>
              </div>
            )}

            <div className="player-chrome-row">
              <div className="player-meta">
                {item.logo ? (
                  <img src={item.logo} alt="" className="player-logo" />
                ) : (
                  <div className="player-logo fallback" aria-hidden>
                    {item.name.slice(0, 1)}
                  </div>
                )}
                <div>
                  <p className="player-channel">{item.name}</p>
                  <p className="player-group">
                    {item.seriesTitle ? `${item.seriesTitle} · ${item.group}` : item.group}
                    {activeTrack ? ` · ${activeTrack.flag} ${activeTrack.label}` : ''}
                  </p>
                </div>
              </div>

              <div className="player-controls">
                <button type="button" className="icon-btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
                  {playing ? <Pause size={18} /> : <Play size={18} />}
                </button>
                <button type="button" className="icon-btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <div className="subs-wrap">
                  <button
                    type="button"
                    className={`icon-btn ${subsOpen || activeSubtitleId ? 'is-on' : ''}`}
                    onClick={() => {
                      refreshTextTracks()
                      setSubsOpen((value) => !value)
                    }}
                    aria-label="Subtitles"
                    aria-expanded={subsOpen}
                  >
                    <Captions size={18} />
                  </button>
                  {subsOpen && (
                    <div className="subs-menu" role="menu" aria-label="Subtitle languages">
                      <button
                        type="button"
                        className={`subs-option ${!activeSubtitleId ? 'is-on' : ''}`}
                        onClick={() => {
                          applySubtitleSelection(null)
                          setExpandedPack(null)
                          setSubsOpen(false)
                        }}
                      >
                        <span className="subs-flag">🚫</span>
                        <span>Off</span>
                      </button>

                      {packs.length === 0 && (
                        <p className="subs-empty">
                          {subsStatus ||
                            (subsScanFinal
                              ? isDesktopApp()
                                ? 'No text softsubs from the panel for this title.'
                                : 'No sidecar subtitles for this title. Embedded soft-subs need the Windows app.'
                              : 'Looking for subtitles…')}
                        </p>
                      )}

                      {packs.map((pack) => (
                        <div key={pack.language} className="subs-pack">
                          <button
                            type="button"
                            className={`subs-option ${
                              activeTrack?.language === pack.language ? 'is-on' : ''
                            }`}
                            onClick={() => selectPack(pack)}
                          >
                            <span className="subs-flag" aria-hidden>
                              {pack.flag}
                            </span>
                            <span className="subs-copy">
                              <strong>{pack.languageName}</strong>
                              <small>
                                {pack.tracks.length > 1
                                  ? `${pack.tracks.length} tracks — tap to choose`
                                  : pack.tracks[0]?.label}
                              </small>
                            </span>
                            {pack.tracks.length > 1 && (
                              <span className="subs-chevron">{expandedPack === pack.language ? '▾' : '▸'}</span>
                            )}
                          </button>

                          {expandedPack === pack.language && pack.tracks.length > 1 && (
                            <div className="subs-variants">
                              {pack.tracks.map((track) => (
                                <button
                                  key={track.id}
                                  type="button"
                                  className={`subs-variant ${activeSubtitleId === track.id ? 'is-on' : ''}`}
                                  onClick={() => selectTrack(track)}
                                >
                                  {track.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                >
                  {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
