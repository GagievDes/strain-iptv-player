import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, Play, LoaderCircle } from 'lucide-react'
import type { MediaItem, SeriesShow } from '../lib/media'
import { parseEpisodeLabel } from '../lib/media'
import { splitCastNames, yearFromRelease } from '../lib/metadata'
import type { WatchProgress } from '../lib/storage'

type TitleDetailProps = {
  mode: 'movie' | 'series'
  movie?: MediaItem | null
  series?: SeriesShow | null
  episodes: MediaItem[]
  loading?: boolean
  watchHistory: WatchProgress[]
  onBack: () => void
  onPlay: (item: MediaItem, resumeSeconds: number) => void
  onSelectActor?: (actor: string) => void
}

const PLOT_PREVIEW = 320

function CoverArt({ logo, label }: { logo?: string; label: string }) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(logo) && !failed

  return (
    <div className="detail-cover">
      {showImage ? (
        <img src={logo} alt="" onError={() => setFailed(true)} />
      ) : (
        <div className="detail-cover-fallback">{label.slice(0, 1).toUpperCase()}</div>
      )}
    </div>
  )
}

function Backdrop({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null
  return (
    <div className="title-detail-backdrop" aria-hidden>
      <img src={src} alt="" onError={() => setFailed(true)} />
      <div className="title-detail-backdrop-fade" />
    </div>
  )
}

function PlotBlock({ plot }: { plot: string }) {
  const [expanded, setExpanded] = useState(false)
  const long = plot.length > PLOT_PREVIEW
  const text = !long || expanded ? plot : `${plot.slice(0, PLOT_PREVIEW).trimEnd()}…`

  return (
    <div className="title-detail-plot-wrap">
      <p className="title-detail-plot">{text}</p>
      {long && (
        <button type="button" className="link-btn plot-toggle" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  )
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="detail-meta-row">
      <span className="detail-meta-label">{label}</span>
      <div className="detail-meta-value">{children}</div>
    </div>
  )
}

function EpisodeThumb({
  episode,
  selected,
  onSelect,
  onPlay,
}: {
  episode: MediaItem
  selected: boolean
  onSelect: () => void
  onPlay: () => void
}) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(episode.logo) && !failed

  return (
    <button
      type="button"
      className={`episode-thumb ${selected ? 'is-selected' : ''}`}
      onClick={onSelect}
      onDoubleClick={onPlay}
    >
      <div className="episode-thumb-media">
        {showImage ? (
          <img src={episode.logo} alt="" loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <div className="episode-thumb-fallback">{episode.episodeLabel || 'E'}</div>
        )}
      </div>
      <div className="episode-thumb-copy">
        <strong>{episode.episodeLabel || `E${episode.episodeNumber ?? ''}`}</strong>
        <span>{episode.episodeTitle || episode.name}</span>
      </div>
    </button>
  )
}

export function TitleDetail({
  mode,
  movie,
  series,
  episodes,
  loading,
  watchHistory,
  onBack,
  onPlay,
  onSelectActor,
}: TitleDetailProps) {
  const title = mode === 'movie' ? movie?.name : series?.name
  const logo = mode === 'movie' ? movie?.logo : series?.logo
  const group = mode === 'movie' ? movie?.group : series?.group
  const plot = mode === 'movie' ? movie?.plot : series?.plot
  const cast = mode === 'movie' ? movie?.cast : series?.cast
  const director = mode === 'movie' ? movie?.director : series?.director
  const genre = mode === 'movie' ? movie?.genre : series?.genre
  const rating = mode === 'movie' ? movie?.rating : series?.rating
  const releaseDate = mode === 'movie' ? movie?.releaseDate : series?.releaseDate
  const backdrop = mode === 'movie' ? movie?.backdrop : series?.backdrop
  const studio = mode === 'movie' ? movie?.studio : series?.studio
  const year = yearFromRelease(releaseDate)
  const actors = useMemo(() => splitCastNames(cast), [cast])

  const seasons = useMemo(() => {
    const set = new Set<number>()
    for (const episode of episodes) {
      if (typeof episode.seasonNumber === 'number') set.add(episode.seasonNumber)
    }
    return Array.from(set).sort((a, b) => a - b)
  }, [episodes])

  const resumeEntry = useMemo(() => {
    if (mode === 'movie' && movie) {
      return watchHistory.find((entry) => entry.id === movie.id) ?? null
    }
    if (mode === 'series' && series) {
      return watchHistory.find((entry) => entry.seriesId === series.id) ?? null
    }
    return null
  }, [mode, movie, series, watchHistory])

  const initialSeason = useMemo(() => {
    if (resumeEntry?.episodeLabel) {
      const parsed = parseEpisodeLabel(resumeEntry.episodeLabel)
      if (parsed && seasons.includes(parsed.season)) return parsed.season
    }
    return seasons[0] ?? 1
  }, [resumeEntry, seasons])

  const [season, setSeason] = useState(initialSeason)
  const [episodeId, setEpisodeId] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)

  const seasonEpisodes = useMemo(
    () => episodes.filter((episode) => episode.seasonNumber === season),
    [episodes, season],
  )

  useEffect(() => {
    if (initialized || loading) return
    if (mode === 'series' && episodes.length === 0) return

    if (mode === 'series') {
      const nextSeason = initialSeason
      setSeason(nextSeason)
      const inSeason = episodes.filter((episode) => episode.seasonNumber === nextSeason)
      let nextId = inSeason[0]?.id ?? null
      if (resumeEntry) {
        const match =
          inSeason.find((episode) => episode.id === resumeEntry.id) ??
          episodes.find((episode) => episode.id === resumeEntry.id)
        if (match) {
          setSeason(match.seasonNumber ?? nextSeason)
          nextId = match.id
        }
      }
      setEpisodeId(nextId)
    }
    setInitialized(true)
  }, [initialized, loading, mode, episodes, initialSeason, resumeEntry])

  useEffect(() => {
    if (!initialized || mode !== 'series') return
    if (seasonEpisodes.length === 0) {
      setEpisodeId(null)
      return
    }
    if (!seasonEpisodes.some((episode) => episode.id === episodeId)) {
      setEpisodeId(seasonEpisodes[0]?.id ?? null)
    }
  }, [season, seasonEpisodes, episodeId, initialized, mode])

  const selectedEpisode =
    seasonEpisodes.find((episode) => episode.id === episodeId) ??
    episodes.find((episode) => episode.id === episodeId) ??
    null

  const resumeSeconds =
    resumeEntry && selectedEpisode && resumeEntry.id === selectedEpisode.id
      ? resumeEntry.positionSeconds
      : mode === 'movie' && resumeEntry && movie && resumeEntry.id === movie.id
        ? resumeEntry.positionSeconds
        : 0

  const handlePlay = () => {
    if (mode === 'movie' && movie) {
      onPlay(movie, resumeSeconds)
      return
    }
    if (selectedEpisode) onPlay(selectedEpisode, resumeSeconds)
  }

  return (
    <section className="title-detail">
      <Backdrop src={backdrop} />
      <div className="title-detail-toolbar">
        <button type="button" className="ghost-btn compact" onClick={onBack}>
          <ChevronLeft size={14} />
          Back
        </button>
      </div>

      {loading ? (
        <div className="thumb-empty">
          <LoaderCircle className="spin" size={22} />
          <h3>Loading…</h3>
          <p>Fetching details from your provider.</p>
        </div>
      ) : (
        <>
          <div className="title-detail-hero">
            <CoverArt logo={logo} label={title || 'Title'} />
            <div className="title-detail-copy">
              <p className="eyebrow">{group || (mode === 'movie' ? 'Movie' : 'Series')}</p>
              <h1>{title}</h1>
              <div className="title-detail-meta">
                {year && <span>{year}</span>}
                {releaseDate && !year && <span>{releaseDate}</span>}
                {rating && <span>★ {rating}</span>}
                {genre && <span>{genre}</span>}
                {mode === 'series' && seasons.length > 0 && (
                  <span>
                    {seasons.length} season{seasons.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              {plot && <PlotBlock plot={plot} />}

              {(actors.length > 0 || director || studio) && (
                <div className="detail-meta-block">
                  {actors.length > 0 && (
                    <MetaRow label="Cast">
                      <div className="actor-chips">
                        {actors.map((actor) =>
                          onSelectActor ? (
                            <button
                              key={actor}
                              type="button"
                              className="actor-chip"
                              onClick={() => onSelectActor(actor)}
                            >
                              {actor}
                            </button>
                          ) : (
                            <span key={actor} className="actor-chip is-static">
                              {actor}
                            </span>
                          ),
                        )}
                      </div>
                    </MetaRow>
                  )}
                  {director && (
                    <MetaRow label="Director">
                      <span>{director}</span>
                    </MetaRow>
                  )}
                  {studio && (
                    <MetaRow label="Studio">
                      <span>{studio}</span>
                    </MetaRow>
                  )}
                </div>
              )}

              {mode === 'series' && (
                <div className="title-detail-selectors">
                  <label className="detail-select">
                    <span>Season</span>
                    <select
                      value={season}
                      onChange={(event) => setSeason(Number(event.target.value))}
                      disabled={seasons.length === 0}
                    >
                      {seasons.map((value) => (
                        <option key={value} value={value}>
                          Season {value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="detail-select">
                    <span>Episode</span>
                    <select
                      value={episodeId ?? ''}
                      onChange={(event) => setEpisodeId(event.target.value)}
                      disabled={seasonEpisodes.length === 0}
                    >
                      {seasonEpisodes.map((episode) => (
                        <option key={episode.id} value={episode.id}>
                          {episode.episodeLabel} — {episode.episodeTitle || episode.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="title-detail-actions">
                <button
                  type="button"
                  className="primary-btn detail-play"
                  onClick={handlePlay}
                  disabled={mode === 'series' ? !selectedEpisode : !movie}
                >
                  <Play size={16} fill="currentColor" />
                  {resumeSeconds >= 3 ? 'Resume' : 'Play'}
                  {mode === 'series' && selectedEpisode?.episodeLabel
                    ? ` ${selectedEpisode.episodeLabel}`
                    : ''}
                </button>
                {resumeEntry && (
                  <p className="detail-resume-hint">
                    Continue from {Math.floor(resumeSeconds / 60)}m {Math.floor(resumeSeconds % 60)}s
                    {resumeEntry.episodeLabel ? ` · ${resumeEntry.episodeLabel}` : ''}
                  </p>
                )}
              </div>
            </div>
          </div>

          {mode === 'series' && (
            <div className="episode-rail-wrap">
              <div className="episode-rail-head">
                <h2>Episodes</h2>
                <p>Season {season}</p>
              </div>
              {seasonEpisodes.length === 0 ? (
                <p className="muted">No episodes in this season.</p>
              ) : (
                <div className="episode-rail">
                  {seasonEpisodes.map((episode) => (
                    <EpisodeThumb
                      key={episode.id}
                      episode={episode}
                      selected={episode.id === episodeId}
                      onSelect={() => setEpisodeId(episode.id)}
                      onPlay={() => {
                        setEpisodeId(episode.id)
                        const resume =
                          resumeEntry && resumeEntry.id === episode.id
                            ? resumeEntry.positionSeconds
                            : 0
                        onPlay(episode, resume)
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
