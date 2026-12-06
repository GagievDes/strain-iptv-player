import { useRef } from 'react'
import { Clapperboard, Film, History, Tv } from 'lucide-react'
import type { LibrarySection } from './HomeScreen'
import { useTvKeys } from '../lib/tvKeys'

type CategorySidebarProps = {
  section: LibrarySection
  categories: Array<{ id: string; name: string }>
  activeCategoryId: string | null
  onSelectCategory: (id: string | null) => void
  lastWatchedCount: number
  showLastWatched: boolean
  onSelectLastWatched: () => void
  onGoHome: () => void
}

const sectionLabel: Record<LibrarySection, string> = {
  live: 'Live Channels',
  movies: 'Movies',
  series: 'Series',
}

export function CategorySidebar({
  section,
  categories,
  activeCategoryId,
  onSelectCategory,
  lastWatchedCount,
  showLastWatched,
  onSelectLastWatched,
  onGoHome,
}: CategorySidebarProps) {
  const Icon = section === 'live' ? Tv : section === 'movies' ? Clapperboard : Film
  const asideRef = useRef<HTMLElement>(null)
  useTvKeys(asideRef)

  return (
    <aside className="browse-sidebar" ref={asideRef}>
      <button type="button" className="ghost-btn wide" onClick={onGoHome}>
        ← Home
      </button>

      <div className="browse-section-label">
        <Icon size={16} />
        <div>
          <p className="eyebrow">{sectionLabel[section]}</p>
          <h2>Categories</h2>
        </div>
      </div>

      <div className="category-list" role="listbox" aria-label="Categories">
        {lastWatchedCount > 0 && (
          <button
            type="button"
            className={`category-item ${showLastWatched ? 'is-on' : ''}`}
            onClick={onSelectLastWatched}
          >
            <History size={14} />
            <span className="category-name">Last watched</span>
            <span className="category-count">{lastWatchedCount}</span>
          </button>
        )}

        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            className={`category-item ${!showLastWatched && activeCategoryId === category.id ? 'is-on' : ''}`}
            onClick={() => onSelectCategory(category.id)}
            title={category.name}
          >
            <span className="category-name">{category.name}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
