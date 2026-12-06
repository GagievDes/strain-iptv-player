import { useEffect, useState } from 'react'
import { STRAIN_LOGO_URL } from '../lib/brand'

type SplashScreenProps = {
  ready: boolean
  minMs?: number
}

/** Full-window Strain splash — logo + gentle glow / orbital motion. */
export function SplashScreen({ ready, minMs = 1200 }: SplashScreenProps) {
  const [minElapsed, setMinElapsed] = useState(false)
  const [hiding, setHiding] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => {
    const t = window.setTimeout(() => setMinElapsed(true), minMs)
    return () => window.clearTimeout(t)
  }, [minMs])

  useEffect(() => {
    if (!ready || !minElapsed || hiding || gone) return
    setHiding(true)
    const t = window.setTimeout(() => setGone(true), 420)
    return () => window.clearTimeout(t)
  }, [ready, minElapsed, hiding, gone])

  if (gone) return null

  return (
    <div className={`strain-splash ${hiding ? 'is-hiding' : ''}`} aria-hidden={hiding}>
      <div className="strain-splash-glow" />
      <div className="strain-splash-stage">
        <div className="strain-orbit strain-orbit-a" aria-hidden />
        <div className="strain-orbit strain-orbit-b" aria-hidden />
        <div className="strain-orbit strain-orbit-c" aria-hidden />
        <img
          className="strain-splash-logo"
          src={STRAIN_LOGO_URL}
          alt="Strain IPTV Player"
          width={280}
          height={280}
          draggable={false}
        />
      </div>
      <p className="strain-splash-title">Strain IPTV Player</p>
    </div>
  )
}
