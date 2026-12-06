import { Clapperboard, Film, Tv } from 'lucide-react'
import { STRAIN_LOGO_URL } from '../lib/brand'

export type LibrarySection = 'live' | 'movies' | 'series'

type HomeScreenProps = {
  displayName: string
  onOpenSection: (section: LibrarySection) => void
  onSignOut: () => void
  onChangeSource: () => void
}

export function HomeScreen({ displayName, onOpenSection, onSignOut, onChangeSource }: HomeScreenProps) {
  return (
    <div className="home-screen">
      <header className="home-top">
        <div className="home-brand">
          <img className="brand-logo" src={STRAIN_LOGO_URL} alt="" width={44} height={44} />
          <div>
            <p className="brand-name">Strain IPTV Player</p>
            <p className="brand-tag">Signed in as {displayName}</p>
          </div>
        </div>
        <div className="home-actions">
          <button type="button" className="ghost-btn" onClick={onChangeSource}>
            Change source
          </button>
          <button type="button" className="ghost-btn" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="home-hero">
        <p className="eyebrow">Choose a library</p>
        <h1>What do you want to watch?</h1>
      </div>

      <div className="home-tiles" role="navigation" aria-label="Main libraries">
        <button type="button" className="home-tile live" onClick={() => onOpenSection('live')}>
          <div className="home-tile-icon">
            <Tv size={40} />
          </div>
          <span>Live Channels</span>
        </button>
        <button type="button" className="home-tile movies" onClick={() => onOpenSection('movies')}>
          <div className="home-tile-icon">
            <Clapperboard size={40} />
          </div>
          <span>Movies</span>
        </button>
        <button type="button" className="home-tile series" onClick={() => onOpenSection('series')}>
          <div className="home-tile-icon">
            <Film size={40} />
          </div>
          <span>Series</span>
        </button>
      </div>
    </div>
  )
}
