/**
 * Single-connection media proxy (v4.6).
 *
 * Play: ONE upstream → temp tee → HTML5 localhost.
 * Softsubs: demux local snapshots only; while the Xtream slot is free, also
 * probe sidecar URLs + alternate .mkv/.mp4 prefixes (never parallel with the
 * live play connection).
 *
 * v4.5 bugs fixed:
 * - Do not finalize after early empty probe (MP4 moov-at-end still incoming).
 * - Cap alternate downloads (timeout + smaller prefix) so CC is not stuck for minutes.
 * - Always emit a finished status (none / image-only / tracks).
 * - Persist a debug log of every attempt (URL, status, bytes, codecs).
 */
import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { app } from 'electron'
import {
  extractEmbeddedSubtitlesFromLocalPath,
  mergeEmbeddedResults,
  textPayloadToVtt,
  type EmbeddedSubtitleResult,
  type EmbeddedSubtitleTrack,
  type SoftsubAttemptLog,
} from './mediaSubtitles'

export type MediaProxyStartResult = {
  sessionId: string
  localUrl: string
  remoteUrl: string
}

export type MediaProxyStartOptions = {
  alternateUrls?: string[]
  /** High-value sidecar / player_api subtitle URLs — probed only while play upstream is paused. */
  sidecarUrls?: string[]
  /**
   * When false, skip embedded demux / slot-scan (panel API already supplied softsubs,
   * or caller will enable demux later via enableMediaDemux).
   */
  enableDemux?: boolean
}

type Range = { start: number; end: number } | null

type Session = {
  id: string
  remoteUrl: string
  alternateUrls: string[]
  sidecarUrls: string[]
  tempPath: string
  debugPath: string
  server: http.Server
  port: number
  upstreamAbort: AbortController | null
  pauseRequested: boolean
  upstreamActive: boolean
  contentType: string
  contentLength: number | null
  bytesWritten: number
  downloadDone: boolean
  downloadError: string | null
  headersReady: Promise<void>
  resolveHeaders: () => void
  headersResolved: boolean
  waiters: Array<() => void>
  demuxResult: EmbeddedSubtitleResult | null
  demuxFinal: boolean
  demuxWaiters: Array<(result: EmbeddedSubtitleResult) => void>
  demuxUpdateWaiters: Array<(result: EmbeddedSubtitleResult) => void>
  demuxAttemptedAt: number[]
  demuxInFlight: boolean
  demuxEnabled: boolean
  slotScanStarted: boolean
  slotScanDone: boolean
  attempts: SoftsubAttemptLog[]
  phase: 'primary' | 'slot-scan' | 'done'
  closed: boolean
}

const sessions = new Map<string, Session>()
let activeSessionId: string | null = null

const DEMUX_THRESHOLDS = [
  512 * 1024,
  2 * 1024 * 1024,
  8 * 1024 * 1024,
  16 * 1024 * 1024,
  32 * 1024 * 1024,
  64 * 1024 * 1024,
  128 * 1024 * 1024,
  Number.POSITIVE_INFINITY,
]

/** Wait for a solid header before borrowing the slot (avoid starving the player). */
const SLOT_SCAN_AFTER_BYTES = 12 * 1024 * 1024
/** Alternate container prefix — enough for MKV EBML + early cues / MP4 moov-at-start. */
const ALT_PREFIX_BYTES = 12 * 1024 * 1024
const ALT_DOWNLOAD_TIMEOUT_MS = 35_000
const SIDECAR_TIMEOUT_MS = 10_000
const MAX_SIDECARS = 10
const MAX_ALTS = 3

function emptyDemux(error?: string): EmbeddedSubtitleResult {
  return {
    sourceUrl: null,
    tracks: [],
    skippedImageTracks: 0,
    textStreamCount: 0,
    complete: true,
    probedUrls: 0,
    error,
  }
}

function guessContentType(url: string): string {
  const lower = url.toLowerCase()
  if (lower.includes('.mkv')) return 'video/x-matroska'
  if (lower.includes('.mp4') || lower.includes('.m4v')) return 'video/mp4'
  if (lower.includes('.ts')) return 'video/mp2t'
  if (lower.includes('.webm')) return 'video/webm'
  return 'application/octet-stream'
}

function isHlsLike(url: string): boolean {
  return /\.m3u8($|\?)/i.test(url) || url.toLowerCase().includes('m3u8')
}

function isProgressiveMediaUrl(url: string): boolean {
  if (!url || isHlsLike(url)) return false
  return /\.(mkv|mp4|m4v|mov|webm|avi|ts)($|\?)/i.test(url) || /\/series\/|\/movie\//i.test(url)
}

function normalizeUrlKey(url: string): string {
  try {
    const u = new URL(url)
    u.hash = ''
    return u.toString().replace(/\/$/, '').toLowerCase()
  } catch {
    return url.trim().toLowerCase()
  }
}

function redactUrl(url: string): string {
  try {
    const u = new URL(url)
    const parts = u.pathname.split('/').filter(Boolean)
    // /series/user/pass/id.ext → /series/***/***/id.ext
    if (parts.length >= 4 && (parts[0] === 'series' || parts[0] === 'movie' || parts[0] === 'live')) {
      parts[1] = '***'
      parts[2] = '***'
      u.pathname = `/${parts.join('/')}`
    }
    u.searchParams.forEach((_, key) => {
      if (/user|pass|token/i.test(key)) u.searchParams.set(key, '***')
    })
    return u.toString()
  } catch {
    return url.replace(/\/\/[^/]+/, '//***')
  }
}

function pickAlternateScanUrls(session: Session): string[] {
  const primary = normalizeUrlKey(session.remoteUrl)
  const seen = new Set<string>([primary])
  const mkv: string[] = []
  const other: string[] = []
  for (const raw of session.alternateUrls) {
    if (!raw || !isProgressiveMediaUrl(raw)) continue
    const key = normalizeUrlKey(raw)
    if (seen.has(key)) continue
    seen.add(key)
    if (/\.mkv($|\?)/i.test(raw)) mkv.push(raw)
    else other.push(raw)
  }
  return [...mkv, ...other].slice(0, MAX_ALTS)
}

function xtreamHeaders(url: string, extra?: Record<string, string>): Record<string, string> {
  let origin = ''
  try {
    origin = new URL(url).origin
  } catch {
    origin = ''
  }
  return {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 StreamCast/1.1',
    Accept: '*/*',
    ...(origin ? { Referer: `${origin}/`, Origin: origin } : {}),
    ...extra,
  }
}

function parseRange(header: string | undefined, size: number | null): Range {
  if (!header || !header.startsWith('bytes=')) return null
  const part = header.slice(6).split(',')[0]?.trim()
  if (!part) return null
  const [startRaw, endRaw] = part.split('-')
  const start = startRaw === '' ? NaN : Number(startRaw)
  const end = endRaw === '' ? NaN : Number(endRaw)
  if (Number.isFinite(start) && Number.isFinite(end)) return { start, end }
  if (Number.isFinite(start) && !Number.isFinite(end)) {
    if (size != null && size > 0) return { start, end: size - 1 }
    return { start, end: -1 }
  }
  if (!Number.isFinite(start) && Number.isFinite(end) && size != null) {
    return { start: Math.max(size - end, 0), end: size - 1 }
  }
  return null
}

function notifyWaiters(session: Session) {
  for (const wake of session.waiters.splice(0)) wake()
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function waitForBytes(session: Session, needExclusive: number, timeoutMs: number): Promise<void> {
  if (session.bytesWritten >= needExclusive || session.downloadDone) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      if (session.closed) {
        reject(new Error('Proxy session closed'))
        return
      }
      if (session.bytesWritten >= needExclusive || session.downloadDone) {
        resolve()
        return
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error('Timed out waiting for media bytes'))
        return
      }
      session.waiters.push(tick)
    }
    session.waiters.push(tick)
  })
}

function appendDebug(session: Session, line: string) {
  const stamp = new Date().toISOString()
  void fsp.appendFile(session.debugPath, `[${stamp}] ${line}\n`).catch(() => undefined)
}

function recordAttempt(session: Session, attempt: SoftsubAttemptLog) {
  session.attempts.push(attempt)
  appendDebug(
    session,
    `${attempt.kind} ${redactUrl(attempt.url)} ok=${attempt.ok} status=${attempt.httpStatus ?? '-'} bytes=${attempt.bytes ?? '-'} text=${attempt.textStreams ?? '-'} img=${attempt.imageStreams ?? '-'} tracks=${attempt.tracksExtracted ?? '-'} codecs=${(attempt.codecs || []).join(',') || '-'} err=${attempt.error || '-'}`,
  )
}

function summarizeAttempts(session: Session): string {
  if (session.attempts.length === 0) return 'No softsub scan attempts recorded'
  return session.attempts
    .map((a) => {
      const short = redactUrl(a.url).split('/').slice(-2).join('/')
      if (!a.ok) return `${a.kind}:${short} FAIL(${a.httpStatus || a.error || 'err'})`
      return `${a.kind}:${short} text=${a.textStreams ?? 0} img=${a.imageStreams ?? 0} out=${a.tracksExtracted ?? 0}`
    })
    .join(' · ')
}

function finalEmptyMessage(session: Session): string {
  const skipped = session.demuxResult?.skippedImageTracks ?? 0
  if (skipped > 0) {
    return `File scan finished: ${skipped} image-based subtitle(s) (PGS/VobSub) — HTML5 cannot toggle those. No text softsubs found. ${summarizeAttempts(session)}`
  }
  return `File scan finished: no toggleable text softsubs in the play file, sidecars, or .mkv/.mp4 alternates. ${summarizeAttempts(session)}`
}

function withSummary(session: Session, result: EmbeddedSubtitleResult): EmbeddedSubtitleResult {
  return { ...result, debugSummary: summarizeAttempts(session) }
}

async function pumpUpstream(session: Session, fromByte = 0) {
  if (session.closed || session.upstreamActive) return
  session.upstreamActive = true
  session.pauseRequested = false
  const abort = new AbortController()
  session.upstreamAbort = abort

  try {
    const headers = xtreamHeaders(
      session.remoteUrl,
      fromByte > 0 ? { Range: `bytes=${fromByte}-` } : undefined,
    )
    const response = await fetch(session.remoteUrl, {
      redirect: 'follow',
      signal: abort.signal,
      headers,
    })

    if (!response.ok || !response.body) {
      throw new Error(`Upstream media failed (${response.status})`)
    }

    const type = response.headers.get('content-type')
    if (type && !type.includes('text/html')) {
      session.contentType = type.split(';')[0]!.trim()
    }
    if (fromByte === 0) {
      const len = response.headers.get('content-length')
      if (len && Number.isFinite(Number(len))) session.contentLength = Number(len)
    } else {
      const contentRange = response.headers.get('content-range')
      const match = contentRange?.match(/\/(\d+)\s*$/)
      if (match) session.contentLength = Number(match[1])
    }

    if (!session.headersResolved) {
      session.headersResolved = true
      session.resolveHeaders()
    }

    const file = fs.createWriteStream(session.tempPath, { flags: fromByte > 0 ? 'a' : 'w' })
    const reader = response.body.getReader()
    let paused = false

    try {
      for (;;) {
        if (session.pauseRequested || session.closed) {
          paused = true
          try {
            await reader.cancel()
          } catch {
            // ignore
          }
          break
        }
        const { done, value } = await reader.read()
        if (done) break
        if (!value || value.byteLength === 0) continue
        const ok = file.write(Buffer.from(value))
        session.bytesWritten += value.byteLength
        notifyWaiters(session)
        void maybeDemux(session)
        if (!ok) await new Promise<void>((resolve) => file.once('drain', resolve))
      }
    } finally {
      await new Promise<void>((resolve) => file.end(resolve))
    }

    if (paused || session.pauseRequested) {
      session.pauseRequested = false
      notifyWaiters(session)
      return
    }

    session.downloadDone = true
    notifyWaiters(session)
    void maybeDemux(session)
  } catch (err) {
    if (abort.signal.aborted || session.pauseRequested) {
      session.pauseRequested = false
      if (!session.headersResolved) {
        session.headersResolved = true
        session.resolveHeaders()
      }
      notifyWaiters(session)
      return
    }
    if (fromByte > 0) {
      session.downloadDone = true
      if (!session.headersResolved) {
        session.headersResolved = true
        session.resolveHeaders()
      }
      notifyWaiters(session)
      void maybeDemux(session)
      return
    }
    session.downloadError = err instanceof Error ? err.message : String(err)
    session.downloadDone = true
    if (!session.headersResolved) {
      session.headersResolved = true
      session.resolveHeaders()
    }
    notifyWaiters(session)
    void maybeDemux(session)
  } finally {
    session.upstreamActive = false
    session.upstreamAbort = null
  }
}

async function pauseUpstream(session: Session) {
  if (!session.upstreamActive || session.downloadDone) return
  session.pauseRequested = true
  session.upstreamAbort?.abort()
  const deadline = Date.now() + 12_000
  while (session.upstreamActive && Date.now() < deadline) await sleep(40)
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: abort.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function downloadPrefixToFile(
  url: string,
  destPath: string,
  maxBytes: number,
  timeoutMs: number,
  parentClosed: () => boolean,
): Promise<{ bytes: number; status: number }> {
  const response = await fetchWithTimeout(
    url,
    {
      redirect: 'follow',
      headers: xtreamHeaders(url, { Range: `bytes=0-${maxBytes - 1}` }),
    },
    timeoutMs,
  )

  if (!response.ok && response.status !== 206) {
    throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  }
  if (!response.body) throw Object.assign(new Error('Empty body'), { status: response.status })

  const file = fs.createWriteStream(destPath, { flags: 'w' })
  const reader = response.body.getReader()
  let written = 0
  const started = Date.now()
  try {
    for (;;) {
      if (parentClosed() || Date.now() - started > timeoutMs) {
        try {
          await reader.cancel()
        } catch {
          // ignore
        }
        break
      }
      const { done, value } = await reader.read()
      if (done) break
      if (!value || value.byteLength === 0) continue
      const slice =
        written + value.byteLength > maxBytes ? value.subarray(0, maxBytes - written) : value
      const ok = file.write(Buffer.from(slice))
      written += slice.byteLength
      if (!ok) await new Promise<void>((resolve) => file.once('drain', resolve))
      if (written >= maxBytes) {
        try {
          await reader.cancel()
        } catch {
          // ignore
        }
        break
      }
    }
  } finally {
    await new Promise<void>((resolve) => file.end(resolve))
  }
  return { bytes: written, status: response.status }
}

async function probeSidecar(
  session: Session,
  url: string,
  index: number,
): Promise<EmbeddedSubtitleTrack | null> {
  try {
    const response = await fetchWithTimeout(
      url,
      { redirect: 'follow', headers: xtreamHeaders(url, { Accept: 'text/vtt,text/plain,*/*' }) },
      SIDECAR_TIMEOUT_MS,
    )
    const text = await response.text()
    const vtt = textPayloadToVtt(text)
    if (!response.ok && !vtt) {
      recordAttempt(session, {
        kind: 'sidecar',
        url,
        ok: false,
        httpStatus: response.status,
        error: `HTTP ${response.status}`,
      })
      return null
    }
    if (!vtt) {
      recordAttempt(session, {
        kind: 'sidecar',
        url,
        ok: false,
        httpStatus: response.status,
        bytes: text.length,
        error: 'Not subtitle payload',
      })
      return null
    }
    recordAttempt(session, {
      kind: 'sidecar',
      url,
      ok: true,
      httpStatus: response.status,
      bytes: text.length,
      textStreams: 1,
      tracksExtracted: 1,
      codecs: ['sidecar'],
    })
    const langMatch = url.match(/(?:[._/-])([a-z]{2,3})(?:\.(?:srt|vtt|ass|ssa))?(?:\?|$)/i)
    const language = (langMatch?.[1] || 'und').toLowerCase()
    return {
      language,
      label: `${language === 'und' ? 'Subs' : language.toUpperCase()} · sidecar · softsub`,
      vtt,
      streamKey: `sidecar:${index}:${language}`,
    }
  } catch (err) {
    recordAttempt(session, {
      kind: 'sidecar',
      url,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

/**
 * Borrow the single Xtream slot: sidecars first (cheap), then .mkv/.mp4 prefixes.
 * Does NOT finalize demux unless the primary download is already done — late MP4
 * moov softsubs must still be discoverable after resume.
 */
async function runSlotScan(session: Session) {
  if (session.closed || session.slotScanStarted) return
  if (demuxIsSatisfied(session.demuxResult ?? emptyDemux())) {
    session.slotScanDone = true
    return
  }

  const alts = pickAlternateScanUrls(session)
  const sidecars = session.sidecarUrls.slice(0, MAX_SIDECARS)
  if (alts.length === 0 && sidecars.length === 0) {
    session.slotScanDone = true
    return
  }

  session.slotScanStarted = true
  session.phase = 'slot-scan'
  const needResume = !session.downloadDone && session.bytesWritten > 0
  appendDebug(session, `slot-scan begin alts=${alts.length} sidecars=${sidecars.length} buffered=${session.bytesWritten}`)

  try {
    await pauseUpstream(session)
    if (session.closed) return

    // 1) Sidecars (player_api / .srt paths) — same connection budget, sequential.
    const sidecarTracks: EmbeddedSubtitleTrack[] = []
    for (const [index, url] of sidecars.entries()) {
      if (session.closed) break
      const track = await probeSidecar(session, url, index)
      if (track) sidecarTracks.push(track)
      if (sidecarTracks.length >= 6) break
    }
    if (sidecarTracks.length > 0) {
      const merged = mergeEmbeddedResults(session.demuxResult, {
        sourceUrl: session.remoteUrl,
        tracks: sidecarTracks,
        skippedImageTracks: session.demuxResult?.skippedImageTracks ?? 0,
        textStreamCount: Math.max(session.demuxResult?.textStreamCount ?? 0, sidecarTracks.length),
        complete: false,
        probedUrls: sidecars.length,
      })
      finishDemux(session, withSummary(session, merged), false)
    }

    // 2) Alternate containers (.mkv preferred).
    for (const [index, url] of alts.entries()) {
      if (session.closed) break
      if (demuxIsSatisfied(session.demuxResult ?? emptyDemux())) break

      const altPath = `${session.tempPath}.alt-${index}`
      try {
        const { bytes, status } = await downloadPrefixToFile(
          url,
          altPath,
          ALT_PREFIX_BYTES,
          ALT_DOWNLOAD_TIMEOUT_MS,
          () => session.closed,
        )
        if (bytes < 64 * 1024) {
          recordAttempt(session, {
            kind: 'alternate',
            url,
            ok: false,
            httpStatus: status,
            bytes,
            error: 'Prefix too small',
          })
          continue
        }

        const pass = await extractEmbeddedSubtitlesFromLocalPath(altPath)
        recordAttempt(session, {
          kind: 'alternate',
          url,
          ok: true,
          httpStatus: status,
          bytes,
          textStreams: pass.textStreamCount,
          imageStreams: pass.skippedImageTracks,
          tracksExtracted: pass.tracks.length,
          codecs: pass.tracks.map((t) => t.label),
          error: pass.error,
        })

        const merged = mergeEmbeddedResults(session.demuxResult, {
          ...pass,
          sourceUrl: url,
        })
        if (merged.tracks.length > (session.demuxResult?.tracks.length ?? 0) || pass.skippedImageTracks) {
          finishDemux(session, withSummary(session, merged), false)
        } else {
          session.demuxResult = withSummary(session, merged)
        }
      } catch (err) {
        recordAttempt(session, {
          kind: 'alternate',
          url,
          ok: false,
          httpStatus: (err as { status?: number })?.status,
          error: err instanceof Error ? err.message : String(err),
        })
      } finally {
        void fsp.unlink(altPath).catch(() => undefined)
      }
    }
  } finally {
    session.slotScanDone = true
    if (needResume && !session.closed && !session.downloadDone) {
      session.phase = 'primary'
      void pumpUpstream(session, session.bytesWritten)
    } else {
      session.phase = session.downloadDone ? 'done' : 'primary'
    }

    // Only finalize when primary download is finished (or we already have all text tracks).
    if (!session.closed && !session.demuxFinal) {
      if (demuxIsSatisfied(session.demuxResult ?? emptyDemux())) {
        finishDemux(session, withSummary(session, session.demuxResult!), true)
      } else if (session.downloadDone) {
        finishDemux(
          session,
          withSummary(
            session,
            session.demuxResult ?? emptyDemux(finalEmptyMessage(session)),
          ),
          true,
        )
      } else {
        // Publish current best without ending — primary may still gain late moov softsubs.
        if (session.demuxResult) {
          finishDemux(session, withSummary(session, session.demuxResult), false)
        }
        appendDebug(session, 'slot-scan done; primary demux continues until download completes')
      }
    }
  }
}

function notifyDemuxUpdate(session: Session, result: EmbeddedSubtitleResult) {
  for (const wake of session.demuxUpdateWaiters.slice()) wake(result)
}

function finishDemux(session: Session, result: EmbeddedSubtitleResult, final: boolean) {
  session.demuxResult = result
  if (final) {
    session.demuxFinal = true
    session.phase = 'done'
    for (const wake of session.demuxWaiters.splice(0)) wake(result)
  } else if (result.tracks.length > 0 && session.demuxWaiters.length > 0) {
    for (const wake of session.demuxWaiters.splice(0)) wake(result)
  }
  notifyDemuxUpdate(session, result)
}

function demuxIsSatisfied(result: EmbeddedSubtitleResult): boolean {
  if (result.textStreamCount <= 0) return false
  return result.tracks.length >= result.textStreamCount
}

function shouldRunSlotScan(session: Session, merged: EmbeddedSubtitleResult): boolean {
  if (session.slotScanStarted || session.slotScanDone) return false
  if (demuxIsSatisfied(merged)) return false
  if (merged.tracks.length > 0) return false
  // While primary still downloading and already lists text streams, keep extracting those first.
  if (merged.textStreamCount > 0 && !session.downloadDone) return false
  const hasWork =
    pickAlternateScanUrls(session).length > 0 || session.sidecarUrls.length > 0
  if (!hasWork) return false
  return session.downloadDone || session.bytesWritten >= SLOT_SCAN_AFTER_BYTES
}

async function maybeDemux(session: Session) {
  if (!session.demuxEnabled) return
  if (session.closed || session.demuxFinal || session.demuxInFlight) return
  if (session.slotScanStarted && !session.slotScanDone) return

  const nextThreshold = DEMUX_THRESHOLDS.find((t) => !session.demuxAttemptedAt.includes(t))
  if (nextThreshold == null) {
    if (shouldRunSlotScan(session, session.demuxResult ?? emptyDemux())) {
      void runSlotScan(session)
    } else if (session.downloadDone && session.slotScanDone) {
      finishDemux(
        session,
        withSummary(
          session,
          session.demuxResult ?? emptyDemux(finalEmptyMessage(session)),
        ),
        true,
      )
    } else if (
      session.downloadDone &&
      !session.slotScanStarted &&
      pickAlternateScanUrls(session).length === 0 &&
      session.sidecarUrls.length === 0
    ) {
      finishDemux(
        session,
        withSummary(
          session,
          session.demuxResult ?? emptyDemux(finalEmptyMessage(session)),
        ),
        true,
      )
    }
    return
  }

  const ready =
    session.downloadDone ||
    (Number.isFinite(nextThreshold) && session.bytesWritten >= nextThreshold)
  if (!ready) return
  if (session.bytesWritten < 32 * 1024 && !session.downloadDone) return

  session.demuxAttemptedAt.push(nextThreshold)
  session.demuxInFlight = true
  const snapPath = `${session.tempPath}.demux-${session.demuxAttemptedAt.length}`
  let demuxInput = session.tempPath

  try {
    if (!session.downloadDone) {
      const size = Math.min(session.bytesWritten, 128 * 1024 * 1024)
      const handle = await fsp.open(session.tempPath, 'r')
      try {
        const buf = Buffer.alloc(size)
        const { bytesRead } = await handle.read(buf, 0, size, 0)
        await fsp.writeFile(snapPath, buf.subarray(0, bytesRead))
      } finally {
        await handle.close()
      }
      demuxInput = snapPath
    }

    const pass = await extractEmbeddedSubtitlesFromLocalPath(demuxInput)
    recordAttempt(session, {
      kind: 'primary',
      url: session.remoteUrl,
      ok: true,
      bytes: session.bytesWritten,
      textStreams: pass.textStreamCount,
      imageStreams: pass.skippedImageTracks,
      tracksExtracted: pass.tracks.length,
      codecs: pass.tracks.map((t) => t.label),
      error: pass.error,
    })

    const merged = mergeEmbeddedResults(session.demuxResult, {
      ...pass,
      sourceUrl: session.remoteUrl,
    })
    const trackCountGrew = merged.tracks.length > (session.demuxResult?.tracks.length ?? 0)
    const satisfied = demuxIsSatisfied(merged)

    if (satisfied) {
      finishDemux(session, withSummary(session, merged), true)
      return
    }

    if (shouldRunSlotScan(session, merged)) {
      session.demuxResult = withSummary(session, merged)
      if (trackCountGrew) finishDemux(session, session.demuxResult, false)
      void runSlotScan(session)
      return
    }

    if (
      session.downloadDone &&
      (session.slotScanDone ||
        (pickAlternateScanUrls(session).length === 0 && session.sidecarUrls.length === 0))
    ) {
      finishDemux(session, withSummary(session, merged), true)
      return
    }

    if (trackCountGrew || !session.demuxResult) {
      finishDemux(session, withSummary(session, merged), false)
    } else {
      session.demuxResult = withSummary(session, merged)
    }
  } catch (err) {
    recordAttempt(session, {
      kind: 'primary',
      url: session.remoteUrl,
      ok: false,
      bytes: session.bytesWritten,
      error: err instanceof Error ? err.message : String(err),
    })
    if (shouldRunSlotScan(session, session.demuxResult ?? emptyDemux())) {
      void runSlotScan(session)
    } else if (session.downloadDone && session.slotScanDone) {
      finishDemux(
        session,
        withSummary(
          session,
          session.demuxResult ?? {
            sourceUrl: session.remoteUrl,
            tracks: [],
            skippedImageTracks: 0,
            textStreamCount: 0,
            complete: true,
            probedUrls: 1,
            error: err instanceof Error ? err.message : String(err),
          },
        ),
        true,
      )
    }
  } finally {
    session.demuxInFlight = false
    void fsp.unlink(snapPath).catch(() => undefined)
    if (!session.demuxFinal && !session.closed && !(session.slotScanStarted && !session.slotScanDone)) {
      void maybeDemux(session)
    }
  }
}

async function handleRequest(session: Session, req: http.IncomingMessage, res: http.ServerResponse) {
  if (session.closed) {
    res.writeHead(410)
    res.end('Session closed')
    return
  }

  try {
    await Promise.race([
      session.headersReady,
      new Promise<void>((_, reject) => {
        setTimeout(() => reject(new Error('Upstream headers timeout')), 25_000)
      }),
    ])
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'text/plain' })
    res.end(err instanceof Error ? err.message : 'Upstream failed')
    return
  }

  if (session.downloadError && session.bytesWritten === 0) {
    res.writeHead(502, { 'Content-Type': 'text/plain' })
    res.end(session.downloadError)
    return
  }

  const total = session.contentLength
  const range = parseRange(req.headers.range, total)

  if (req.method === 'HEAD') {
    const headers: Record<string, string | number> = {
      'Content-Type': session.contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    }
    if (total != null) headers['Content-Length'] = total
    res.writeHead(200, headers)
    res.end()
    return
  }

  if (range) {
    let end = range.end
    if (end < 0) {
      const need = Math.min(range.start + 1024 * 1024, total ?? range.start + 1024 * 1024) + 1
      try {
        await waitForBytes(session, Math.max(need, range.start + 1), 60_000)
      } catch (err) {
        res.writeHead(504, { 'Content-Type': 'text/plain' })
        res.end(err instanceof Error ? err.message : 'Buffer timeout')
        return
      }
      end = Math.min(
        Math.max(session.bytesWritten - 1, range.start),
        total != null ? total - 1 : session.bytesWritten - 1,
      )
    } else {
      try {
        await waitForBytes(session, end + 1, 90_000)
      } catch (err) {
        res.writeHead(504, { 'Content-Type': 'text/plain' })
        res.end(err instanceof Error ? err.message : 'Buffer timeout')
        return
      }
    }

    if (session.bytesWritten <= range.start && session.downloadDone) {
      res.writeHead(416, { 'Content-Range': `bytes */${total ?? session.bytesWritten}` })
      res.end()
      return
    }

    end = Math.min(end, session.bytesWritten - 1)
    if (end < range.start) {
      res.writeHead(504, { 'Content-Type': 'text/plain' })
      res.end('Not enough buffered media yet')
      return
    }

    const chunkSize = end - range.start + 1
    res.writeHead(206, {
      'Content-Type': session.contentType,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${range.start}-${end}/${total ?? '*'}`,
      'Content-Length': chunkSize,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    })
    const stream = fs.createReadStream(session.tempPath, { start: range.start, end })
    stream.on('error', () => {
      if (!res.writableEnded) res.destroy()
    })
    stream.pipe(res)
    return
  }

  const headers: Record<string, string | number> = {
    'Content-Type': session.contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  }
  if (total != null) headers['Content-Length'] = total
  res.writeHead(200, headers)

  let offset = 0
  const pump = async () => {
    try {
      while (!session.closed) {
        if (offset < session.bytesWritten) {
          const end = session.bytesWritten - 1
          await new Promise<void>((resolve, reject) => {
            const stream = fs.createReadStream(session.tempPath, { start: offset, end })
            stream.on('error', reject)
            stream.on('end', resolve)
            stream.pipe(res, { end: false })
          })
          offset = end + 1
          continue
        }
        if (session.downloadDone) break
        await new Promise<void>((resolve) => {
          session.waiters.push(() => resolve())
        })
      }
      res.end()
    } catch {
      if (!res.writableEnded) res.destroy()
    }
  }
  void pump()
}

export async function startMediaProxy(
  remoteUrl: string,
  options: MediaProxyStartOptions = {},
): Promise<MediaProxyStartResult> {
  if (!remoteUrl || typeof remoteUrl !== 'string') throw new Error('Missing media URL')

  await stopMediaProxy()

  const id = randomUUID()
  const tempPath = path.join(app.getPath('temp'), `streamcast-media-${id}.bin`)
  const debugPath = path.join(app.getPath('temp'), 'streamcast-softsub-debug.log')
  const alternateUrls = Array.isArray(options.alternateUrls)
    ? options.alternateUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : []
  const sidecarUrls = Array.isArray(options.sidecarUrls)
    ? options.sidecarUrls.filter((u): u is string => typeof u === 'string' && u.length > 0).slice(0, MAX_SIDECARS)
    : []
  const demuxEnabled = options.enableDemux !== false

  let resolveHeaders!: () => void
  const headersReady = new Promise<void>((resolve) => {
    resolveHeaders = resolve
  })

  const session: Session = {
    id,
    remoteUrl,
    alternateUrls,
    sidecarUrls,
    tempPath,
    debugPath,
    server: null as unknown as http.Server,
    port: 0,
    upstreamAbort: null,
    pauseRequested: false,
    upstreamActive: false,
    contentType: guessContentType(remoteUrl),
    contentLength: null,
    bytesWritten: 0,
    downloadDone: false,
    downloadError: null,
    headersReady,
    resolveHeaders,
    headersResolved: false,
    waiters: [],
    demuxResult: null,
    demuxFinal: false,
    demuxWaiters: [],
    demuxUpdateWaiters: [],
    demuxAttemptedAt: [],
    demuxInFlight: false,
    demuxEnabled,
    slotScanStarted: false,
    slotScanDone: !demuxEnabled || (alternateUrls.length === 0 && sidecarUrls.length === 0),
    attempts: [],
    phase: demuxEnabled ? 'primary' : 'done',
    closed: false,
  }

  appendDebug(
    session,
    `session start play=${redactUrl(remoteUrl)} alts=${alternateUrls.length} sidecars=${sidecarUrls.length} demux=${demuxEnabled}`,
  )
  for (const alt of pickAlternateScanUrls(session)) {
    appendDebug(session, `alt candidate ${redactUrl(alt)}`)
  }
  for (const side of sidecarUrls) {
    appendDebug(session, `sidecar candidate ${redactUrl(side)}`)
  }

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,HEAD,OPTIONS',
        'Access-Control-Allow-Headers': 'Range,Content-Type',
        'Access-Control-Expose-Headers': 'Content-Range,Accept-Ranges,Content-Length,Content-Type',
      })
      res.end()
      return
    }
    void handleRequest(session, req, res)
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Failed to bind media proxy')
  }

  session.server = server
  session.port = address.port
  sessions.set(id, session)
  activeSessionId = id
  void pumpUpstream(session, 0)

  return {
    sessionId: id,
    localUrl: `http://127.0.0.1:${address.port}/media`,
    remoteUrl,
  }
}

/** Turn on embedded/slot-scan softsub discovery after panel API returned none. */
export function enableMediaDemux(
  sessionId: string,
  options: { alternateUrls?: string[]; sidecarUrls?: string[] } = {},
): boolean {
  const session = sessions.get(sessionId)
  if (!session || session.closed) return false
  if (options.alternateUrls?.length) {
    session.alternateUrls = [
      ...session.alternateUrls,
      ...options.alternateUrls.filter((u): u is string => typeof u === 'string' && u.length > 0),
    ]
  }
  if (options.sidecarUrls?.length) {
    session.sidecarUrls = [
      ...session.sidecarUrls,
      ...options.sidecarUrls.filter((u): u is string => typeof u === 'string' && u.length > 0),
    ].slice(0, MAX_SIDECARS)
  }
  session.demuxEnabled = true
  session.demuxFinal = false
  session.slotScanStarted = false
  session.slotScanDone = pickAlternateScanUrls(session).length === 0 && session.sidecarUrls.length === 0
  session.phase = 'primary'
  session.demuxAttemptedAt = []
  appendDebug(session, 'embedded demux enabled (panel API returned no text softsubs)')
  void maybeDemux(session)
  return true
}

export async function stopMediaProxy(sessionId?: string): Promise<void> {
  const ids = sessionId ? [sessionId] : [...sessions.keys()]
  await Promise.all(ids.map((id) => closeSession(id)))
  if (!sessionId || sessionId === activeSessionId) activeSessionId = null
}

async function closeSession(id: string) {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  session.closed = true
  session.pauseRequested = true
  session.upstreamAbort?.abort()
  notifyWaiters(session)
  finishDemux(
    session,
    withSummary(session, session.demuxResult ?? emptyDemux('Proxy session closed')),
    true,
  )
  await new Promise<void>((resolve) => {
    session.server.close(() => resolve())
  })
  await fsp.unlink(session.tempPath).catch(() => undefined)
  try {
    const dir = path.dirname(session.tempPath)
    const base = path.basename(session.tempPath)
    const files = await fsp.readdir(dir)
    await Promise.all(
      files
        .filter((name) => name.startsWith(`${base}.demux-`) || name.startsWith(`${base}.alt-`))
        .map((name) => fsp.unlink(path.join(dir, name)).catch(() => undefined)),
    )
  } catch {
    // ignore
  }
}

export function waitEmbeddedSubtitles(
  sessionId: string,
  timeoutMs = 300_000,
): Promise<EmbeddedSubtitleResult> {
  const session = sessions.get(sessionId)
  if (!session) return Promise.resolve(emptyDemux('Unknown proxy session'))
  if (session.demuxFinal || (session.demuxResult && session.demuxResult.tracks.length > 0)) {
    return Promise.resolve(withSummary(session, session.demuxResult ?? emptyDemux()))
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(
        withSummary(
          session,
          session.demuxResult ?? {
            ...emptyDemux(
              session.demuxFinal
                ? finalEmptyMessage(session)
                : 'Softsub scan still running — open CC again shortly',
            ),
            sourceUrl: session.remoteUrl,
          },
        ),
      )
    }, timeoutMs)

    session.demuxWaiters.push((result) => {
      clearTimeout(timer)
      resolve(withSummary(session, result))
    })
  })
}

export function getEmbeddedSubtitles(sessionId: string): EmbeddedSubtitleResult | null {
  const session = sessions.get(sessionId)
  if (!session?.demuxResult) return session ? withSummary(session, emptyDemux()) : null
  return withSummary(session, session.demuxResult)
}

export function isEmbeddedDemuxFinal(sessionId: string): boolean {
  return Boolean(sessions.get(sessionId)?.demuxFinal)
}

export function getMediaProxyPhase(
  sessionId: string,
): 'primary' | 'slot-scan' | 'alternates' | 'done' | 'unknown' {
  const phase = sessions.get(sessionId)?.phase
  if (!phase) return 'unknown'
  // Keep legacy 'alternates' alias for older UI copy.
  if (phase === 'slot-scan') return 'alternates'
  return phase
}

export function getSoftsubDebugLogPath(sessionId: string): string | null {
  return sessions.get(sessionId)?.debugPath ?? null
}

export function getSoftsubAttempts(sessionId: string): SoftsubAttemptLog[] {
  return sessions.get(sessionId)?.attempts.slice() ?? []
}
