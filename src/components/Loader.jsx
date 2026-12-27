import { useEffect, useRef, useState } from 'react'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from '../logo.js'
import { state, BOOT_HOLD } from '../state.js'

// The site's own planet is the loader. A light circles an empty orbit while the scene is built, then the
// dark lifts and the planet is there, burnt out and turning. On the way in it comes back to life (World, Reveal).
export default function Loader({ onDone, onDrawn }) {
  const [phase, setPhase] = useState('build') // build → show → out → gone
  const num = useRef()
  useEffect(() => {
    let raf, readyAt = 0
    const timers = []
    const later = (f, ms) => timers.push(setTimeout(f, ms))
    const t0 = performance.now()
    let last = t0, waited = 0 // only time on screen counts: a background tab gets no frames
    const tick = () => {
      const now = performance.now()
      waited += Math.min(500, now - last)
      last = now
      if (!readyAt && (state.sceneReady || waited > 10000)) {
        readyAt = now
        state.boot = 1
        setPhase('show')
        later(() => { setPhase('out'); state.intro = 1; onDone?.() }, BOOT_HOLD * 1000)
        later(() => setPhase('gone'), BOOT_HOLD * 1000 + 900)
      }
      const a = Math.min(1, (now - t0) / 1600), b = readyAt ? Math.min(1, (now - readyAt) / (BOOT_HOLD * 920)) : 0
      const base = 40 * (1 - (1 - a) * (1 - a))
      if (num.current) num.current.textContent = String(Math.round(base + (100 - base) * b)).padStart(3, '0')
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    later(() => onDrawn?.(), 250) // let the orbit paint before the heavy work starts
    return () => { timers.forEach(clearTimeout); cancelAnimationFrame(raf) }
  }, [onDone, onDrawn])
  if (phase === 'gone') return null
  return (
    <div className={`loader is-${phase}`}>
      <div className="loader__dark"><i className="loader__orbit" /></div>
      <b className="loader__num mono" ref={num}>000</b>
      <span className="loader__by mono">
        Made by
        <svg viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`} fillRule="evenodd" role="img" aria-label="plgk"><path d={logoPath} /></svg>
      </span>
    </div>
  )
}
