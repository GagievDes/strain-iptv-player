import type { MediaItem, SeriesShow } from './media'
import { cleanMeta, extractTitleMetadata, pickMeta } from './metadata'
import {
  buildPanelSubtitleEndpoints,
  expandLanguageToPanelSubtitleUrls,
  expandSubtitleApiUrls,
  pickSubtitleFields,
  probeExternalSubtitles,
  redactSubtitleSample,
  type ExternalSubtitleRef,
  type ParsedSubtitleEntry,
} from './subtitles'

export type XtreamCredentials = {
  server: string
  username: string
  password: string
}

export type XtreamCategory = {
  id: string
  name: string
}

type RawCategory = {
  category_id: string
  category_name: string
}

type XtreamLiveStream = {
  name: string
  stream_id: number | string
  stream_icon?: string
  epg_channel_id?: string
  category_id?: string
  category_name?: string
}

type XtreamVodStream = {
  name: string
  stream_id: number | string
  stream_icon?: string
  category_id?: string
  category_name?: string
  container_extension?: string
  plot?: string
  cast?: string
  director?: string
  genre?: string
  rating?: string
  releasedate?: string
  releaseDate?: string
  [key: string]: unknown
}

type XtreamSeries = {
  name: string
  series_id: number | string
  cover?: string
  category_id?: string
  category_name?: string
  plot?: string
  cast?: string
  director?: string
  genre?: string
  rating?: string
  releaseDate?: string
  releasedate?: string
  [key: string]: unknown
}

type XtreamEpisode = {
  id: string | number
  title?: string
  container_extension?: string
  episode_num?: number
  season?: number
  info?: { movie_image?: string; plot?: string }
}

type XtreamSeriesInfo = {
  info?: Record<string, unknown> & {
    name?: string
    cover?: string
    plot?: string
    genre?: string
    rating?: string
    releaseDate?: string
    cast?: string
  }
  episodes?: Record<string, XtreamEpisode[]>
}

type XtreamAuthResponse = {
  user_info?: {
    auth?: number | string
    status?: string
    message?: string
    username?: string
  }
  server_info?: {
    url?: string
  }
}

function trimSlash(value: string) {
  return value.replace(/\/+$/, '')
}

export function normalizeXtreamBase(server: string): string {
  let value = server.trim()
  if (!value) throw new Error('Enter your IPTV server address.')

  if (!/^https?:\/\//i.test(value)) {
    value = `http://${value}`
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('Server address looks invalid.')
  }

  const path = url.pathname.replace(/\/player_api\.php$/i, '').replace(/\/get\.php$/i, '')
  url.pathname = path === '/' ? '' : path
  url.search = ''
  url.hash = ''

  return trimSlash(url.toString())
}

async function fetchJson(url: string): Promise<unknown> {
  if (window.streamcast?.fetchJson) {
    return window.streamcast.fetchJson(url)
  }

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json, text/plain, */*',
      'User-Agent': 'StreamCast/1.0',
    },
  })
  if (!response.ok) {
    throw new Error(`Provider request failed (${response.status})`)
  }
  return response.json()
}

function apiUrl(
  base: string,
  username: string,
  password: string,
  action?: string,
  extra?: Record<string, string>,
) {
  const params = new URLSearchParams({
    username,
    password,
    ...(action ? { action } : {}),
    ...extra,
  })
  return `${base}/player_api.php?${params.toString()}`
}

function assertAuth(payload: XtreamAuthResponse) {
  const auth = payload.user_info?.auth
  const ok = auth === 1 || auth === '1'
  if (!ok) {
    throw new Error(payload.user_info?.message || 'Login failed. Check server, username, and password.')
  }
  const status = payload.user_info?.status
  if (status && status.toLowerCase() !== 'active') {
    throw new Error(`Account status is “${status}”.`)
  }
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function encodePair(username: string, password: string) {
  return {
    user: encodeURIComponent(username),
    pass: encodeURIComponent(password),
  }
}

export async function authenticateXtream(creds: XtreamCredentials): Promise<{
  displayName: string
  base: string
}> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  if (!username || !password) throw new Error('Enter both username and password.')

  const auth = (await fetchJson(apiUrl(base, username, password))) as XtreamAuthResponse
  assertAuth(auth)

  return {
    base,
    displayName: auth.user_info?.username || auth.server_info?.url || username,
  }
}

async function loadCategories(
  creds: XtreamCredentials,
  action: 'get_live_categories' | 'get_vod_categories' | 'get_series_categories',
): Promise<XtreamCategory[]> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const raw = await fetchJson(apiUrl(base, username, password, action))
  return asArray<RawCategory>(raw).map((category) => ({
    id: String(category.category_id),
    name: category.category_name?.trim() || 'General',
  }))
}

export function loadLiveCategories(creds: XtreamCredentials) {
  return loadCategories(creds, 'get_live_categories')
}

export function loadMovieCategories(creds: XtreamCredentials) {
  return loadCategories(creds, 'get_vod_categories')
}

export function loadSeriesCategories(creds: XtreamCredentials) {
  return loadCategories(creds, 'get_series_categories')
}

export async function loadLiveByCategory(
  creds: XtreamCredentials,
  category: XtreamCategory,
): Promise<MediaItem[]> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const { user, pass } = encodePair(username, password)
  const raw = await fetchJson(
    apiUrl(base, username, password, 'get_live_streams', { category_id: category.id }),
  )

  return asArray<XtreamLiveStream>(raw).map((stream) => {
    const streamId = String(stream.stream_id)
    return {
      id: `live:${streamId}`,
      name: stream.name?.trim() || `Channel ${streamId}`,
      url: `${base}/live/${user}/${pass}/${streamId}.m3u8`,
      alternateUrls: [
        `${base}/live/${user}/${pass}/${streamId}`,
        `${base}/live/${user}/${pass}/${streamId}.ts`,
      ],
      group: stream.category_name || category.name,
      logo: stream.stream_icon || undefined,
      tvgId: stream.epg_channel_id || undefined,
      kind: 'live' as const,
    }
  })
}

export async function loadMoviesByCategory(
  creds: XtreamCredentials,
  category: XtreamCategory,
): Promise<MediaItem[]> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const { user, pass } = encodePair(username, password)
  const raw = await fetchJson(
    apiUrl(base, username, password, 'get_vod_streams', { category_id: category.id }),
  )

  return asArray<XtreamVodStream>(raw).map((stream) => {
    const streamId = String(stream.stream_id)
    const ext = (stream.container_extension || 'mp4').replace(/^\./, '')
    const meta = extractTitleMetadata(stream as Record<string, unknown>)
    return {
      id: `movie:${streamId}`,
      name: stream.name?.trim() || `Movie ${streamId}`,
      url: `${base}/movie/${user}/${pass}/${streamId}.${ext}`,
      alternateUrls: [
        `${base}/movie/${user}/${pass}/${streamId}.mkv`,
        `${base}/movie/${user}/${pass}/${streamId}.mp4`,
        `${base}/movie/${user}/${pass}/${streamId}.m3u8`,
        `${base}/movie/${user}/${pass}/${streamId}`,
      ],
      group: stream.category_name || category.name,
      logo: stream.stream_icon || undefined,
      kind: 'movie' as const,
      containerExtension: ext,
      plot: meta.plot,
      cast: meta.cast,
      director: meta.director,
      genre: meta.genre,
      rating: meta.rating,
      releaseDate: meta.releaseDate,
      backdrop: meta.backdrop,
      studio: meta.studio,
    }
  })
}

export async function loadSeriesByCategory(
  creds: XtreamCredentials,
  category: XtreamCategory,
): Promise<SeriesShow[]> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const raw = await fetchJson(
    apiUrl(base, username, password, 'get_series', { category_id: category.id }),
  )

  return asArray<XtreamSeries>(raw).map((show) => {
    const seriesId = String(show.series_id)
    const meta = extractTitleMetadata(show as Record<string, unknown>)
    return {
      id: `series:${seriesId}`,
      name: show.name?.trim() || `Series ${seriesId}`,
      group: show.category_name || category.name,
      logo: show.cover || undefined,
      plot: meta.plot || cleanMeta(show.plot),
      cast: meta.cast,
      director: meta.director,
      genre: meta.genre || cleanMeta(show.genre),
      rating: meta.rating || cleanMeta(show.rating),
      releaseDate: meta.releaseDate || cleanMeta(show.releaseDate) || cleanMeta(show.releasedate),
      backdrop: meta.backdrop,
      studio: meta.studio,
    }
  })
}

type VodInfoPayload = {
  info?: Record<string, unknown>
  movie_data?: Record<string, unknown>
  subtitles?: unknown
  movie_subtitles?: unknown
}

/** Fetch get_vod_info and merge plot/cast/director/etc. onto a movie catalog item. */
export async function loadXtreamMovieInfo(
  creds: XtreamCredentials,
  movie: MediaItem,
): Promise<MediaItem> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const vodId = movie.id.replace(/^movie:/, '')

  const payload = (await fetchJson(
    apiUrl(base, username, password, 'get_vod_info', { vod_id: vodId }),
  )) as VodInfoPayload

  const infoMeta = extractTitleMetadata(payload.info)
  const dataMeta = extractTitleMetadata(payload.movie_data)
  const cover =
    pickMeta(payload.info, ['movie_image', 'cover_big', 'cover', 'stream_icon']) ||
    pickMeta(payload.movie_data, ['stream_icon', 'movie_image'])

  return {
    ...movie,
    name: pickMeta(payload.info, ['name', 'o_name']) || pickMeta(payload.movie_data, ['name']) || movie.name,
    logo: cover || movie.logo,
    plot: infoMeta.plot || dataMeta.plot || movie.plot,
    cast: infoMeta.cast || dataMeta.cast || movie.cast,
    director: infoMeta.director || dataMeta.director || movie.director,
    genre: infoMeta.genre || dataMeta.genre || movie.genre,
    rating: infoMeta.rating || dataMeta.rating || movie.rating,
    releaseDate: infoMeta.releaseDate || dataMeta.releaseDate || movie.releaseDate,
    backdrop: infoMeta.backdrop || dataMeta.backdrop || movie.backdrop,
    studio: infoMeta.studio || dataMeta.studio || movie.studio,
  }
}

export async function loadXtreamSeriesEpisodes(
  creds: XtreamCredentials,
  series: SeriesShow,
): Promise<{ show: SeriesShow; episodes: MediaItem[] }> {
  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const seriesId = series.id.replace(/^series:/, '')
  const { user, pass } = encodePair(username, password)

  const info = (await fetchJson(
    apiUrl(base, username, password, 'get_series_info', { series_id: seriesId }),
  )) as XtreamSeriesInfo

  const rawInfo = (info.info ?? {}) as Record<string, unknown>
  const meta = extractTitleMetadata(rawInfo)
  const enrichedShow: SeriesShow = {
    ...series,
    name: cleanMeta(rawInfo.name) || series.name,
    logo: pickMeta(rawInfo, ['cover', 'cover_big', 'movie_image']) || series.logo,
    plot: meta.plot || series.plot,
    cast: meta.cast || series.cast,
    director: meta.director || series.director,
    genre: meta.genre || series.genre,
    rating: meta.rating || series.rating,
    releaseDate: meta.releaseDate || series.releaseDate,
    backdrop: meta.backdrop || series.backdrop,
    studio: meta.studio || series.studio,
  }

  const seasons = info.episodes ?? {}
  const episodes: MediaItem[] = []

  for (const [seasonKey, list] of Object.entries(seasons)) {
    const seasonNum = Number(seasonKey) || 0
    for (const episode of list) {
      const episodeId = String(episode.id)
      const ext = (episode.container_extension || 'mp4').replace(/^\./, '')
      const episodeNum = episode.episode_num ?? 0
      const label = `S${String(seasonNum).padStart(2, '0')}E${String(episodeNum).padStart(2, '0')}`
      const episodeTitle = episode.title?.trim() || `Episode ${episodeNum}`

      episodes.push({
        id: `episode:${seriesId}:${episodeId}`,
        name: `${label} · ${episodeTitle}`,
        url: `${base}/series/${user}/${pass}/${episodeId}.${ext}`,
        alternateUrls: [
          `${base}/series/${user}/${pass}/${episodeId}.mp4`,
          `${base}/series/${user}/${pass}/${episodeId}.mkv`,
          `${base}/series/${user}/${pass}/${episodeId}`,
        ],
        group: series.group,
        logo: episode.info?.movie_image || enrichedShow.logo,
        kind: 'episode',
        seriesId: series.id,
        seriesTitle: enrichedShow.name,
        episodeLabel: label,
        seasonNumber: seasonNum,
        episodeNumber: episodeNum,
        episodeTitle,
        plot: episode.info?.plot || undefined,
        containerExtension: ext,
      })
    }
  }

  episodes.sort((a, b) => {
    const seasonDiff = (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0)
    if (seasonDiff !== 0) return seasonDiff
    return (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0)
  })

  return { show: enrichedShow, episodes }
}

export type XtreamSubtitleResolveResult = {
  tracks: ExternalSubtitleRef[]
  /** Candidate URLs from panel fields / synthesized endpoints (not yet probed). */
  candidates: ExternalSubtitleRef[]
  /** Real subtitle fields parsed from API (not full payload junk). */
  apiEntries: number
  /** Candidate URLs actually HTTP-probed. */
  probesTried: number
  /** Successful SRT/VTT/ASS hits. */
  probeHits: number
  /** How tracks were obtained. */
  source: 'panel-api' | 'none'
  /** Redacted raw subtitle-field sample for debugging. */
  sampleJson?: string
  /** First few candidate URLs (password redacted). */
  sampleUrls?: string[]
  /** Languages discovered in API fields (even without URLs). */
  apiLanguages?: string[]
}

function ingestParsedEntries(
  entries: ParsedSubtitleEntry[],
  base: string,
  username: string,
  password: string,
  absolute: ExternalSubtitleRef[],
  streamId?: string,
  kind: 'movie' | 'series' = 'series',
) {
  for (const entry of entries) {
    if (entry.url || entry.id) {
      absolute.push(...expandSubtitleApiUrls(base, username, password, entry))
    } else if (entry.language && entry.language !== 'und' && streamId) {
      // Panel listed "English" / "en" with no URL — synthesize TiviMate-style endpoints.
      absolute.push(
        ...expandLanguageToPanelSubtitleUrls(
          base,
          username,
          password,
          streamId,
          entry.language,
          kind,
        ),
      )
    }
  }
}

/**
 * Discover panel softsub candidates from get_vod_info / get_series_info (+ synthesized
 * /subtitle/ URLs only when the API listed languages). Does NOT download subtitle files.
 * Call only AFTER playback has started — never before video.src / play().
 */
export async function discoverXtreamSubtitleCandidates(
  creds: XtreamCredentials,
  item: MediaItem,
): Promise<XtreamSubtitleResolveResult> {
  const empty: XtreamSubtitleResolveResult = {
    tracks: [],
    candidates: [],
    apiEntries: 0,
    probesTried: 0,
    probeHits: 0,
    source: 'none',
  }
  if (item.kind !== 'movie' && item.kind !== 'episode') return empty

  const base = normalizeXtreamBase(creds.server)
  const username = creds.username.trim()
  const password = creds.password
  const absolute: ExternalSubtitleRef[] = []
  const apiLanguages: string[] = []
  let apiEntries = 0
  let sampleJson: string | undefined
  let streamId = ''
  let kind: 'movie' | 'series' = item.kind === 'movie' ? 'movie' : 'series'

  try {
    if (item.kind === 'movie') {
      const vodId = item.id.replace(/^movie:/, '')
      streamId = vodId
      const info = (await fetchJson(
        apiUrl(base, username, password, 'get_vod_info', { vod_id: vodId }),
      )) as VodInfoPayload

      const rawSample = {
        top_subtitles: info.subtitles ?? null,
        top_movie_subtitles: info.movie_subtitles ?? null,
        info_subtitles: info.info?.subtitles ?? null,
        info_movie_subtitles: info.info?.movie_subtitles ?? null,
        info_subtitle: info.info?.subtitle ?? null,
        info_available_subtitles: info.info?.available_subtitles ?? null,
        movie_data_subtitles: info.movie_data?.subtitles ?? null,
      }
      sampleJson = redactSubtitleSample(rawSample, password, username)

      const parsed = [
        ...pickSubtitleFields(info),
        ...pickSubtitleFields(info.info),
        ...pickSubtitleFields(info.movie_data),
      ]
      apiEntries += parsed.length
      for (const entry of parsed) {
        if (entry.language && entry.language !== 'und') apiLanguages.push(entry.language)
      }
      ingestParsedEntries(parsed, base, username, password, absolute, vodId, 'movie')
    } else {
      const seriesId = item.seriesId?.replace(/^series:/, '')
      const episodeId = item.id.split(':').pop() || ''
      streamId = episodeId
      kind = 'series'

      if (seriesId) {
        const info = (await fetchJson(
          apiUrl(base, username, password, 'get_series_info', { series_id: seriesId }),
        )) as XtreamSeriesInfo & Record<string, unknown>

        const seriesLevel = pickSubtitleFields(info.info)
        apiEntries += seriesLevel.length
        ingestParsedEntries(seriesLevel, base, username, password, absolute, episodeId, 'series')

        const seasons = info.episodes ?? {}
        for (const [seasonKey, list] of Object.entries(seasons)) {
          for (const episode of list) {
            const sameId = String(episode.id) === episodeId
            const sameNum =
              item.episodeNumber != null &&
              Number(episode.episode_num) === Number(item.episodeNumber) &&
              (item.seasonNumber == null ||
                Number(episode.season ?? seasonKey) === Number(item.seasonNumber))
            if (!sameId && !sameNum) continue

            const episodeRec = episode as XtreamEpisode & Record<string, unknown>
            const infoRec = (episode.info ?? {}) as Record<string, unknown>
            const rawSample = {
              episode_id: episode.id,
              episode_num: episode.episode_num,
              season: episode.season ?? seasonKey,
              episode_subtitles: episodeRec.subtitles ?? null,
              episode_movie_subtitles: episodeRec.movie_subtitles ?? null,
              episode_available_subtitles: episodeRec.available_subtitles ?? null,
              info_subtitles: infoRec.subtitles ?? null,
              info_movie_subtitles: infoRec.movie_subtitles ?? null,
              info_subtitle: infoRec.subtitle ?? null,
              info_soft_subtitles: infoRec.soft_subtitles ?? null,
              info_keys: Object.keys(infoRec).slice(0, 40),
            }
            sampleJson = redactSubtitleSample(rawSample, password, username)

            const episodeSubs = [
              ...pickSubtitleFields(episodeRec),
              ...pickSubtitleFields(infoRec),
            ]
            if (episodeRec.subtitles != null) {
              episodeSubs.push(...pickSubtitleFields({ subtitles: episodeRec.subtitles }))
            }
            apiEntries += episodeSubs.length
            for (const entry of episodeSubs) {
              if (entry.language && entry.language !== 'und') apiLanguages.push(entry.language)
            }
            ingestParsedEntries(
              episodeSubs,
              base,
              username,
              password,
              absolute,
              String(episode.id),
              'series',
            )
          }
        }
      }

      if (episodeId) {
        try {
          const vod = (await fetchJson(
            apiUrl(base, username, password, 'get_vod_info', { vod_id: episodeId }),
          )) as VodInfoPayload
          if (!sampleJson) {
            sampleJson = redactSubtitleSample(
              {
                vod_info_subtitles: vod.info?.subtitles ?? null,
                vod_movie_subtitles: vod.info?.movie_subtitles ?? vod.movie_subtitles ?? null,
                vod_available_subtitles: vod.info?.available_subtitles ?? null,
              },
              password,
              username,
            )
          }
          const parsed = [
            ...pickSubtitleFields(vod),
            ...pickSubtitleFields(vod.info),
            ...pickSubtitleFields(vod.movie_data),
          ]
          apiEntries += parsed.length
          for (const entry of parsed) {
            if (entry.language && entry.language !== 'und') apiLanguages.push(entry.language)
          }
          ingestParsedEntries(parsed, base, username, password, absolute, episodeId, 'series')
        } catch {
          // Not all panels support vod_info on episodes.
        }
      }
    }
  } catch {
    // Soft-fail: still synthesize minimal panel endpoints below.
  }

  // Only synthesize panel subtitle URLs when the API named languages / returned fields.
  // Never invent speculative /subtitle/ GETs against an empty panel — those burn the
  // Xtream connection slot and kill series playback (v4.8 regression).
  if (streamId && apiLanguages.length > 0) {
    const langs = Array.from(new Set(apiLanguages)).slice(0, 8)
    for (const ref of buildPanelSubtitleEndpoints(base, username, password, streamId, langs, kind)) {
      absolute.push(ref)
    }
  }

  const seenUrls = new Set<string>()
  const absoluteDeduped: ExternalSubtitleRef[] = []
  for (const ref of absolute) {
    if (seenUrls.has(ref.url)) continue
    seenUrls.add(ref.url)
    absoluteDeduped.push(ref)
  }

  const capped = absoluteDeduped.slice(0, 8)
  const sampleUrls = capped.slice(0, 12).map((ref) =>
    redactSubtitleSample(ref.url, password, username).replace(/^"|"$/g, ''),
  )

  return {
    tracks: [],
    candidates: capped,
    apiEntries,
    probesTried: 0,
    probeHits: 0,
    source: 'none',
    sampleJson,
    sampleUrls,
    apiLanguages: Array.from(new Set(apiLanguages)),
  }
}

/**
 * @deprecated Prefer discoverXtreamSubtitleCandidates after playback is up.
 * Kept for callers that still expect probed tracks in one shot.
 */
export async function resolveXtreamSubtitles(
  creds: XtreamCredentials,
  item: MediaItem,
): Promise<XtreamSubtitleResolveResult> {
  const discovered = await discoverXtreamSubtitleCandidates(creds, item)
  if (discovered.candidates.length === 0) return discovered

  const probe = await probeExternalSubtitles(
    discovered.candidates,
    Math.min(discovered.candidates.length, 12),
    1,
  )
  return {
    ...discovered,
    tracks: probe.found,
    probesTried: probe.tried,
    probeHits: probe.found.length,
    source: probe.found.length > 0 ? 'panel-api' : 'none',
  }
}
