import { useEffect, useRef, useState } from 'react'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from '../logo.js'
import { state, BOOT_HOLD, ZOOM, WORLDS, lastWorld } from '../state.js'
import { GLYPHS } from '../notes.js'
import paper from '../assets/lacrimosa-label.webp'
import arm from '../assets/lacrimosa-arm.webp'

// Two records wait: Arabesque (side A, the living world) and Lacrimosa (side B, the dead one). The one you choose
// slides to the middle and plays while the scene is built. On side B
// every note that leaves the needle snaps in two and drops. Then the record breaks, the view falls through the hole in its label, and the burnt planet comes up out of the dark on the other side. On the way in it comes back to life (World, Reveal).
const HOLE = 4.5 / 200 // radius of the spindle hole, in label widths
const SPIN_UP = 3500 // ms the record gets once the needle is let go, .95s of them for it to come down
const HOLD = 2000 // ms the needle waits, at most, for the scene to be built

// the record's pieces: wedges with a kinked edge, each shared with its neighbour, some snapped in two
const SHARDS = (() => {
  let s = 11
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const N = 9, at = (a, r) => [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]
  const cuts = Array.from({ length: N }, (_, i) => { const a = ((i + rnd() * 0.5) / N) * Math.PI * 2; return { a, kink: at(a + (rnd() - 0.5) * 0.35, 26 + rnd() * 12), end: at(a, 75) } })
  const out = []
  cuts.forEach((c, i) => {
    const n = cuts[(i + 1) % N], b = n.a + (i === N - 1 ? Math.PI * 2 : 0), mid = (c.a + b) / 2, far = at(mid, 85)
    const add = (pts, r) => out.push({ clip: `polygon(${pts.map((p) => p.map((v) => v.toFixed(1) + '%').join(' ')).join(',')})`, at: at(mid, r), a: mid, d: 0.7 + rnd() * 0.8, r: rnd() - 0.5, t: rnd() })
    if (i % 2) add([[50, 50], c.kink, c.end, far, n.end, n.kink], 32)
    else { add([[50, 50], c.kink, n.kink], 22); add([c.kink, c.end, far, n.end, n.kink], 40) }
  })
  return out
})()

// notes off the needle: [glyph, drift right, drift up (vmin), tilt, size (vmin), when it leaves (s)]
const NOTES = [[0, 7, -21, -14, 5, 0.85], [1, 15, -13, 12, 6, 1.3], [0, 1, -27, 10, 4, 1.75], [1, 11, -25, -8, 5, 2.2], [0, 17, -20, 16, 4.4, 2.65]]
function Note({ n: [g, x, y, r, size, at], dead }) {
  const glyph = <svg viewBox="0 0 24 24"><path d={GLYPHS[g]} /></svg>
  return (
    <span className={`vinyl__note ${dead ? 'is-dead' : ''}`} style={{ '--x': `${x}vmin`, '--y': `${y * (dead ? 0.72 : 1)}vmin`, '--r': `${r}deg`, '--s': `${size * 1.3}vmin`, '--t': `${at * (dead ? 0.8 : 1) + 0.3}s` }}>
      {dead ? <><i>{glyph}</i><i>{glyph}</i></> : <i>{glyph}</i>}
    </span>
  )
}

// side B has been in the ground: the disc and the stained paper are photographs (src/assets), the ink on it stays
// a drawing: sharp however close you get
function DeadLabel() {
  return (<>
    <img className="vinyl__label is-dead is-paper" src={paper} alt="" />
    <svg className="vinyl__label is-dead" viewBox="0 0 200 200">
      <circle className="is-line" cx="100" cy="100" r="93" />
      <circle className="is-line" cx="100" cy="100" r="64" />
      <path id="vinyl-ring" d="M100 26a74 74 0 1 1 -.01 0" fill="none" />
      <text textLength="455" transform="rotate(12 100 100)"><textPath href="#vinyl-ring" textLength="455">Side B ✝ Lacrimosa ✝ 33⅓ rpm ✝</textPath></text>
      {/* the skull keeps watch over the spindle */}
      <path className="is-ink" transform="translate(21 2) rotate(13 100 66)" fillRule="evenodd" d="M100 45c-14.500 0-23 9-23 21 0 7 3 11 6.500 13.500.8 2 .5 5 1.500 7 2 1.800 5 1.200 6.500 1.700l.6 4.800h3.400l.4-3.500h1.600l.4 3.500h4.200l.4-3.500h1.600l.4 3.500h3.400l.6-4.800c1.500-.5 4.500.1 6.500-1.700 1-2 .7-5 1.500-7C120 77 123 73 123 66c0-12-8.500-21-23-21zM90 65c4.500 0 7 2.500 7 6.500S94 78 90 78s-7-2.500-7-6.500 2.500-6.500 7-6.500zm20 0c4.500 0 7 2.500 7 6.500s-3 6.500-7 6.500-7-2.500-7-6.500 2.500-6.500 7-6.500zm-10 11 3.500 7.500-3.500-1.500-3.500 1.500zM101 45.500l-2 6 3.500 3-2.500 6-.8-.3 1.500-5.300-3.700-3 2.500-6.400z" />
      <g transform="rotate(9 92 126)"><svg x="66" y="116" width="52" height={52 * LOGO_VB_H / LOGO_VB_W} viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`}><path className="is-ink" d={logoPath} fillRule="evenodd" /></svg></g>
      <circle className="is-hole" cx="100" cy="100" r="4.500" />
    </svg>
  </>)
}

function Record({ dead }) {
  return (
    <div className={`vinyl ${dead ? 'is-dead' : ''}`} aria-hidden>
      <div className="vinyl__spin">
        <i className="vinyl__disc" />
        {SHARDS.map((p, i) => (
          <i key={i} className="vinyl__shard" style={{ clipPath: p.clip, transformOrigin: p.at.map((v) => v + '%').join(' '), '--x': `${Math.cos(p.a) * p.d * 46}vmin`, '--y': `${Math.sin(p.a) * p.d * 46}vmin`, '--r': `${p.r * 150}deg`, '--f': `${(p.t - 0.5) * 220}deg`, '--t': `${p.t * 0.12}s` }} />
        ))}
        {dead ? <DeadLabel /> : (
          <svg className="vinyl__label" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="99" />
            <circle className="is-line" cx="100" cy="100" r="60" />
            <path id="vinyl-ring-a" d="M100 23a77 77 0 1 1 -.01 0" fill="none" />
            <text textLength="470"><textPath href="#vinyl-ring-a" textLength="470">SIDE A · ARABESQUE · 33⅓ RPM ·</textPath></text>
            <svg x="70" y={115} width="60" height={60 * LOGO_VB_H / LOGO_VB_W} viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`}><path className="is-ink" d={logoPath} fillRule="evenodd" /></svg>
            <circle className="is-hole" cx="100" cy="100" r="4.5" />
          </svg>
        )}
      </div>
      <i className="vinyl__sheen" />
      {/* side B: an old bone wired to a rusted head, on a rusted pivot */}
      {dead ? <div className="vinyl__arm"><img src={arm} alt="" /></div> : (
        <svg className="vinyl__arm" viewBox="-10 -10 20 110">
          <path d="M0 0V74l-3 12" />
          <path className="is-head" d="M-5.6 84.5l5 1.3-2.4 9.4-5-1.3z" />
          <path className="is-head" d="M-2.6-9h5.2v7h-5.2z" />
          <circle r="4.6" />
        </svg>
      )}
      <div className="vinyl__notes">{NOTES.map((n, i) => <Note key={i} n={n} dead={dead} />)}</div>
    </div>
  )
}

const NEEDLE = 950 // ms from the cue until the needle is down (styles.css, ld-needle)
// the colour drifting behind the record, let out by the needle. Without a canvas a worker can draw on, the dark stays
function Haze({ theme, cued, falling }) {
  const host = useRef(), worker = useRef()
  useEffect(() => {
    const c = document.createElement('canvas'), el = host.current
    if (!c.transferControlToOffscreen) return
    const w = worker.current = new Worker(new URL('../haze.js', import.meta.url), { type: 'module' })
    const box = () => ({ w: el.clientWidth, h: el.clientHeight, dpr: Math.min(1.5, devicePixelRatio) })
    const fit = () => w.postMessage(box())
    el.append(c)
    const off = c.transferControlToOffscreen()
    w.postMessage({ canvas: off, theme, still: matchMedia('(prefers-reduced-motion: reduce)').matches, ...box() }, [off])
    addEventListener('resize', fit)
    return () => { removeEventListener('resize', fit); w.terminate(); c.remove() }
  }, [theme])
  useEffect(() => { if (cued) worker.current?.postMessage({ from: performance.timeOrigin + performance.now() + NEEDLE }) }, [cued])
  useEffect(() => { // the label covers it by then
    if (!falling) return
    const id = setTimeout(() => worker.current?.terminate(), (ZOOM[0] + (ZOOM[1] - ZOOM[0]) * 0.65) * 1000)
    return () => clearTimeout(id)
  }, [falling])
  return <div className="loader__haze" ref={host} />
}

const SIDES = [
  { theme: 'live', side: 'Side A', by: 'after Claude Debussy' },
  { theme: 'dead', side: 'Side B', by: 'after W. A. Mozart' },
]
const SLIDE = 950 // ms the chosen record takes to reach the middle

function Sides({ onChoose }) {
  const [chosen, setChosen] = useState(null)
  const choose = (e, theme) => {
    if (chosen) return
    const d = e.currentTarget.querySelector('.side__disc'), r = d.getBoundingClientRect()
    d.style.setProperty('--mx', `${innerWidth / 2 - r.left - r.width / 2}px`)
    d.style.setProperty('--my', `${innerHeight / 2 - r.top - r.height / 2}px`)
    setChosen(theme)
    onChoose(theme)
  }
  return (
    <div className={`sides ${chosen ? 'is-chosen' : ''}`} role="group" aria-label="Choose a side">
      <p className="sides__ask mono">Choose a side to play</p>
      {SIDES.map((s) => (
        <button key={s.theme} className={`side is-${s.theme} ${chosen === s.theme ? 'is-it' : ''}`} onClick={(e) => choose(e, s.theme)}>
          <span className="side__disc"><Record dead={s.theme === 'dead'} /></span>
          <span className="side__text">
            <small className="mono">{s.side}{lastWorld === s.theme && ' · last played'}</small>
            <b>{WORLDS[s.theme]}</b>
            <small className="mono">{s.by}</small>
          </span>
        </button>
      ))}
    </div>
  )
}

export default function Loader({ onPick, onDone, onDrawn }) {
  const [phase, setPhase] = useState('pick') // pick → build → show → out → gone
  const [cued, setCued] = useState(false) // the needle is let go
  const num = useRef(), slide = useRef(), veil = useRef()
  const choose = (theme) => {
    // the page changes worlds only once the record is in place, so the side you left does not flash
    slide.current = setTimeout(() => { onPick?.(theme); setPhase('build') }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SLIDE)
  }
  useEffect(() => () => clearTimeout(slide.current), [])
  const playing = phase !== 'pick'
  useEffect(() => {
    if (!playing) return
    let raf, readyAt = 0
    const timers = []
    const later = (f, ms) => timers.push(setTimeout(f, ms))
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    // the label grows at an even pace to the eye, its hole with it, until the hole is wider than the screen
    const fall = (s) => {
      const el = veil.current
      if (!el || still) return
      const t = Math.min(1, Math.max(0, (s - ZOOM[0]) / (ZOOM[1] - ZOOM[0]))), hole = el.querySelector('.vinyl').clientWidth * 0.34 * HOLE
      const k = Math.pow((Math.hypot(innerWidth, innerHeight) / 2 + 4) / hole, t * t * (1.6 - 0.6 * t))
      el.style.setProperty('--zoom', k)
      el.style.opacity = Math.min(1, Math.max(0, 1 - (s - ZOOM[1]) / 0.5)) // all dark by now: let the planet through
    }
    const t0 = performance.now()
    let last = t0, waited = 0, cue = 0 // only time on screen counts: a background tab gets no frames
    const tick = () => {
      const now = performance.now()
      waited += Math.min(500, now - last)
      last = now
      // building the scene holds up the whole screen for a tenth of a second here and there: it is done while the record
      // lies still, and nothing moves until it is over
      if (!cue && (state.sceneReady || waited > HOLD)) { cue = waited; setCued(true) }
      if (!readyAt && ((state.sceneReady && cue && waited > cue + SPIN_UP) || waited > 10000)) {
        readyAt = now
        state.boot = 1
        setPhase('show')
        later(() => { setPhase('out'); state.intro = 1; onDone?.() }, BOOT_HOLD * 1000)
        later(() => setPhase('gone'), BOOT_HOLD * 1000 + 900)
      }
      const a = Math.min(1, (now - t0) / (SPIN_UP + 900)), b = readyAt ? Math.min(1, (now - readyAt) / (ZOOM[0] * 1000)) : 0
      if (readyAt) fall((now - readyAt) / 1000)
      const base = 40 * (1 - (1 - a) * (1 - a))
      if (num.current) num.current.textContent = String(Math.round(base + (100 - base) * b)).padStart(3, '0')
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    later(() => onDrawn?.(), 80) // let the record paint before the heavy work starts
    return () => { timers.forEach(clearTimeout); cancelAnimationFrame(raf) }
  }, [playing, onDone, onDrawn])
  if (phase === 'gone') return null
  if (!playing) return <div className="loader is-pick"><div className="loader__dark" /><Sides onChoose={choose} /></div>
  return (
    <div className={`loader is-${phase} ${cued ? 'is-cued' : ''}`}>
      <div className="loader__veil" ref={veil}>
        <div className="loader__dark" />
        <Haze theme={state.theme} cued={cued} falling={phase !== 'build'} />
        <Record dead={state.theme === 'dead'} />
      </div>
      <b className="loader__num mono" ref={num}>000</b>
      <span className="loader__by mono">
        Made by
        <svg viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`} fillRule="evenodd" role="img" aria-label="plgk"><path d={logoPath} /></svg>
      </span>
    </div>
  )
}
