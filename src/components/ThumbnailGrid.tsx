import { useRef, useState } from 'react'
import { ChevronLeft, LoaderCircle, Star } from 'lucide-react'
import { useTvKeys } from '../lib/tvKeys'
import type { MediaItem, SeriesShow } from '../lib/media'
import type { WatchProgress } from '../lib/storage'

type GridItem = MediaItem | SeriesShow | WatchProgress

type ThumbnailGridProps = {
  title: string
  subtitle?: string
  items: GridItem[]
  activeId: string | null
  favorites: string[]
  loading?: boolean
  mode: 'live' | 'movies' | 'series' | 'episodes' | 'history'
  onSelectMedia: (item: MediaItem) => void
  onSelectSeries: (show: SeriesShow) => void
  onSelectHistory: (entry: WatchProgress) => void
  onToggleFavorite: (id: string) => void
  onBack?: () => void
  search: string
  onSearch: (value: string) => void
  emptyTitle?: string
  emptyHint?: string
}

function isWatchProgress(item: GridItem): item is WatchProgress {
  return 'positionSeconds' in item && 'updatedAt' in item
}

function isMediaItem(item: GridItem): item is MediaItem {
  return 'kind' in item && 'url' in item
}

function formatResume(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function PosterArt({ logo, label }: { logo?: string; label: string }) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(logo) && !failed

  return (
    <div className="thumb-media">
      {showImage ? (
        <img src={logo} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <div className="thumb-fallback">{label.slice(0, 1).toUpperCase()}</div>
      )}
    </div>
  )
}

export function ThumbnailGrid({
  title,
  subtitle,
  items,
  activeId,
  favorites,
  loading,
  mode,
  onSelectMedia,
  onSelectSeries,
  onSelectHistory,
  onToggleFavorite,
  onBack,
  search,
  onSearch,
  emptyTitle,
  emptyHint,
}: ThumbnailGridProps) {
  const stageRef = useRef<HTMLElement>(null)
  useTvKeys(stageRef, '.thumb-hit, .thumb-toolbar button, .fav-btn')

  const filtered = items.filter((item) => {
    const label = isWatchProgress(item) ? item.title : item.name
    return label.toLowerCase().includes(search.trim().toLowerCase())
  })

  return (
    <section className="thumb-stage" ref={stageRef}>
      <div className="thumb-toolbar">
        <div className="thumb-heading">
          {onBack && (
            <button type="button" className="ghost-btn compact" onClick={onBack}>
              <ChevronLeft size={14} />
              Back
            </button>
          )}
          <div>
            <p className="eyebrow">{subtitle || 'Library'}</p>
            <h2>{title}</h2>
          </div>
        </div>
        <label className="search-field thumb-search">
          <input
            type="search"
            placeholder="Search in this category"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
          />
        </label>
      </div>

      {loading ? (
        <div className="thumb-empty">
          <LoaderCircle className="spin" size={22} />
          <h3>Loading…</h3>
          <p>Fetching this category from your provider.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="thumb-empty">
          <h3>{emptyTitle || 'Nothing here'}</h3>
          <p>{emptyHint || 'Pick another category or clear search.'}</p>
        </div>
      ) : (
        <div className={`thumb-grid ${mode === 'live' ? 'is-live' : 'is-poster'}`}>
          {filtered.map((item) => {
            const label = isWatchProgress(item) ? item.title : item.name
            const meta = isWatchProgress(item)
              ? `${item.episodeLabel ? `${item.episodeLabel} · ` : ''}Resume ${formatResume(item.positionSeconds)}`
              : isMediaItem(item)
                ? item.episodeLabel || item.group
                : item.group
            const isActive = item.id === activeId
            const isFavorite = !isWatchProgress(item) && favorites.includes(item.id)

            return (
              <article key={item.id} className={`thumb-card ${isActive ? 'is-active' : ''}`}>
                <button
                  type="button"
                  className="thumb-hit"
                  onClick={() => {
                    if (isWatchProgress(item)) onSelectHistory(item)
                    else if (isMediaItem(item)) onSelectMedia(item)
                    else onSelectSeries(item)
                  }}
                >
                  <PosterArt logo={item.logo} label={label} />
                  <div className="thumb-copy">
                    <strong>{label}</strong>
                    <span>{meta}</span>
                  </div>
                </button>
                {!isWatchProgress(item) && (
                  <button
                    type="button"
                    className={`fav-btn overlay ${isFavorite ? 'is-on' : ''}`}
                    aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}
                    onClick={() => onToggleFavorite(item.id)}
                  >
                    <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
