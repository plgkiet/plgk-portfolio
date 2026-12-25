import { useEffect, useRef, useState } from 'react'
import { logoPath, logoRings, LOGO_VB_W, LOGO_VB_H } from '../logo.js'
import { state } from '../state.js'

// Corners of mono type, the logo traced then filled from the bottom, a hairline progress bar,
// and a curtain that lifts with a curved edge. Only the logo runs while it draws; the site is built after.
export default function Loader({ onDone, onDrawn }) {
  const [phase, setPhase] = useState('draw') // draw → wait → out → gone
  const num = useRef()
  useEffect(() => {
    let raf, t1, t2, ready = false
    const t0 = performance.now()
    const tick = () => {
      const e = (performance.now() - t0) / 1700
      // counts to 90 while drawing, the last 10 wait for the planet
      const n = ready ? 100 : Math.min(90, Math.round(90 * (1 - Math.pow(1 - Math.min(1, e), 3))))
      if (num.current) num.current.textContent = String(n).padStart(3, '0')
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const d = setTimeout(() => {
      setPhase('wait')
      onDrawn?.()
      const tw = performance.now()
      const check = () => {
        if (state.sceneReady || performance.now() - tw > 8000) {
          ready = true
          t1 = setTimeout(() => { setPhase('out'); state.intro = 1; onDone?.() }, 350)
          t2 = setTimeout(() => setPhase('gone'), 1500)
        } else requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    }, 1900)
    return () => { clearTimeout(d); clearTimeout(t1); clearTimeout(t2); cancelAnimationFrame(raf) }
  }, [onDone, onDrawn])
  if (phase === 'gone') return null
  return (
    <div className={`loader is-${phase}`}>
      <div className="loader__curtain" />
      <div className="loader__ui">
        <span className="loader__c loader__c--tl mono">PLGK — Portfolio ’26</span>
        <span className="loader__c loader__c--tr mono">Loading Planet PLGK</span>
        <span className="loader__c loader__c--bl mono">Binh Duong, VN<br />10.98° N / 106.65° E</span>
        <span className="loader__c loader__c--br"><small className="mono">Loading</small><b ref={num}>000</b></span>
        <div className="loader__mid">
          <svg className="loader__logo" viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`} fillRule="evenodd">
            <defs>
              <clipPath id="ld-clip"><rect className="ld-rise" x="-10" y="0" width={LOGO_VB_W + 20} height={LOGO_VB_H + 10} /></clipPath>
            </defs>
            <path className="ld-fill" d={logoPath} clipPath="url(#ld-clip)" />
            {logoRings.map((d, i) => <path key={i} className="ld-line" d={d} pathLength="1" style={{ animationDelay: `${i * 0.06}s, 1.75s` }} />)}
          </svg>
          <i className="loader__bar"><i /></i>
          <span className="loader__tag mono">Crafting worlds in the browser</span>
        </div>
      </div>
    </div>
  )
}
