import { useEffect, useRef, useState } from 'react'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from '../logo.js'
import { state, BOOT_HOLD, ZOOM, WORLDS, lastWorld } from '../state.js'
import { GLYPHS } from '../notes.js'

// Two records wait: Arabesque (side A, the living world) and Lacrimosa (side B, the dead one). The one you choose
// slides to the middle and plays while the scene is built. On side B
// every note that leaves the needle snaps in two and drops. Then the record breaks, the view falls through the hole in its label, and the burnt planet comes up out of the dark on the other side. On the way in it comes back to life (World, Reveal).
const HOLE = 4.5 / 200 // radius of the spindle hole, in label widths
const SPIN_UP = 4200 // ms the record gets, 1.25s of them for the needle to come down, even when everything is ready sooner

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
    <span className={`vinyl__note ${dead ? 'is-dead' : ''}`} style={{ '--x': `${x}vmin`, '--y': `${y * (dead ? 0.72 : 1)}vmin`, '--r': `${r}deg`, '--s': `${size * 1.3}vmin`, '--t': `${at * (dead ? 0.8 : 1) + 0.6}s` }}>
      {dead ? <><i>{glyph}</i><i>{glyph}</i></> : <i>{glyph}</i>}
    </span>
  )
}

// side B has been in the ground: scratches along the groove, cracks from the rim, a bite out of the edge,
// and a label whose paper has torn and stained
const AGE = (() => {
  let s = 29
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const f = (n) => n.toFixed(1), at = (a, r) => `${f(200 + Math.cos(a) * r)} ${f(200 + Math.sin(a) * r)}`
  const arcs = Array.from({ length: 26 }, () => { const r = 76 + rnd() * 116, a = rnd() * 6.28, b = a + 0.1 + rnd() * 0.7; return `M${at(a, r)}A${f(r)} ${f(r)} 0 0 1 ${at(b, r)}` }).join('')
  const cuts = Array.from({ length: 11 }, () => { const a = rnd() * 6.28, r = 80 + rnd() * 90, k = a + (rnd() - 0.5) * 0.7; return `M${at(a, r)}Q${at((a + k) / 2 + 0.04, r + 14)} ${at(k, r + 10 + rnd() * 18)}` }).join('')
  const crack = (a, to) => { // from the rim inwards, forking once
    let d = `M${at(a, 199)}`, fork = '', b = a
    for (let r = 184; r > to; r -= 11 + rnd() * 9) { b += (rnd() - 0.5) * 0.13; d += `L${at(b, r)}`; if (!fork && r < 158) fork = `M${at(b, r)}L${at(b + 0.09, r - 15)}L${at(b + 0.12, r - 31)}L${at(b + 0.2, r - 40)}` }
    return d + fork
  }
  const chip = (a, w, deep) => `M${at(a - w, 206)}L${at(a - w, 199)}L${at(a - w * 0.55, 199 - deep * 0.7)}L${at(a - w * 0.2, 199 - deep * 0.55)}L${at(a + w * 0.15, 199 - deep)}L${at(a + w * 0.6, 199 - deep * 0.45)}L${at(a + w, 199)}L${at(a + w, 206)}z`
  const torn = 'M' + Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * 6.283, bite = Math.exp(-(((a - 0.75) / 0.17) ** 2)) * 15 + Math.exp(-(((a - 3.6) / 0.1) ** 2)) * 9; return `${f(100 + Math.cos(a) * (98 - rnd() * 2.6 - bite))} ${f(100 + Math.sin(a) * (98 - rnd() * 2.6 - bite))}` }).join('L') + 'z'
  return { arcs, cuts, cracks: crack(0.5, 78) + crack(2.7, 112) + crack(4.35, 74), chips: chip(0.5, 0.085, 21) + chip(4.38, 0.04, 9), torn }
})()

function DeadLabel() {
  return (<>
    {/* the stained paper is one big picture, the ink on it stays a drawing: sharp however close you get */}
    <svg className="vinyl__label is-dead is-paper" viewBox="0 0 200 200">
      <defs>
        <radialGradient id="vinyl-paper"><stop offset="0" stopColor="#c3ad98" /><stop offset=".62" stopColor="#a88f86" /><stop offset="1" stopColor="#5d4358" /></radialGradient>
        <filter id="vinyl-stain" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="5" seed="8" /><feColorMatrix values="0 0 0 0 .17  0 0 0 0 .07  0 0 0 0 .15  0 0 0 3.4 -1.800" /></filter>
        <clipPath id="vinyl-torn"><path d={AGE.torn} /></clipPath>
      </defs>
      <g clipPath="url(#vinyl-torn)">
        <rect width="200" height="200" fill="url(#vinyl-paper)" />
        <rect width="200" height="200" filter="url(#vinyl-stain)" />
      </g>
    </svg>
    <svg className="vinyl__label is-dead" viewBox="0 0 200 200">
      <g clipPath="url(#vinyl-torn)">
        <circle className="is-line" cx="100" cy="100" r="86" />
        <circle className="is-line" cx="100" cy="100" r="60" />
        <path id="vinyl-ring" d="M100 32.500a67.500 67.500 0 1 1 -.01 0" fill="none" />
        <text textLength="415"><textPath href="#vinyl-ring" textLength="415">Side B ✝ Lacrimosa ✝ 33⅓ rpm ✝</textPath></text>
        {/* the skull keeps watch over the spindle */}
        <path className="is-ink" fillRule="evenodd" d="M100 45c-14.500 0-23 9-23 21 0 7 3 11 6.500 13.500.8 2 .5 5 1.500 7 2 1.800 5 1.200 6.500 1.700l.6 4.800h3.400l.4-3.500h1.600l.4 3.500h4.200l.4-3.500h1.600l.4 3.500h3.400l.6-4.800c1.500-.5 4.500.1 6.500-1.700 1-2 .7-5 1.500-7C120 77 123 73 123 66c0-12-8.500-21-23-21zM90 65c4.500 0 7 2.500 7 6.500S94 78 90 78s-7-2.500-7-6.500 2.500-6.500 7-6.500zm20 0c4.500 0 7 2.500 7 6.500s-3 6.500-7 6.500-7-2.500-7-6.500 2.500-6.500 7-6.500zm-10 11 3.500 7.500-3.500-1.500-3.500 1.500zM101 45.500l-2 6 3.500 3-2.500 6-.8-.3 1.500-5.300-3.700-3 2.500-6.400z" />
        <svg x="74" y="113" width="52" height={52 * LOGO_VB_H / LOGO_VB_W} viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`}><path className="is-ink" d={logoPath} fillRule="evenodd" /></svg>
      </g>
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
        {dead && (
          <svg className="vinyl__age" viewBox="0 0 400 400">
            <defs>
              <filter id="vinyl-dust" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="4" /><feColorMatrix values="0 0 0 0 .78  0 0 0 0 .68  0 0 0 0 .74  0 0 0 9 -6.500" /></filter>
              <filter id="vinyl-mould" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="6" seed="21" /><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .4  0 0 0 0 .42  0 0 0 5 -2.900" /></filter>
              <clipPath id="vinyl-round"><circle cx="200" cy="200" r="197" /></clipPath>
              {/* all but the bites: they go right through, whatever is behind the record shows */}
              <clipPath id="vinyl-bites"><path clipRule="evenodd" d={`M-20-20H420V420H-20z${AGE.chips}`} /></clipPath>
              <clipPath id="vinyl-bitten" clipPathUnits="objectBoundingBox"><path clipRule="evenodd" transform="scale(.0025)" d={`M-20-20H420V420H-20z${AGE.chips}`} /></clipPath>
            </defs>
            <g clipPath="url(#vinyl-bites)">
            <g clipPath="url(#vinyl-round)">
              <rect width="400" height="400" filter="url(#vinyl-mould)" opacity=".26" />
              <rect width="400" height="400" filter="url(#vinyl-dust)" opacity=".4" />
              <path className="is-lip" d={AGE.chips} />
            </g>
            <path className="is-scratch" d={AGE.arcs} />
            <path className="is-scratch is-deep" d={AGE.cuts} />
            <path className="is-lip" d={AGE.cracks} />
            <path className="is-crack" d={AGE.cracks} />
            </g>
          </svg>
        )}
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
      <svg className="vinyl__arm" viewBox="-10 -10 20 110">
        {dead ? <>
          {/* a long bone, and a thorn for a needle */}
          <path className="is-bone" d="M-1.600 6C-1.200 20-1 50-1.500 68c-.2 3-2.800 3.600-3.400 6.200-.7 3 2.300 4.600 4.300 2.700.4-.4.900-.4 1.300 0 2 1.900 5 .4 4.300-2.600-.6-2.600-3.200-3.300-3.300-6.300C1.200 50 1.300 20 1.700 6z" />
          <path className="is-bone" d="M-1.800-3C-2.200-6-5-6.200-5.200-9c-.2-3 3.200-4 4.700-1.900.3.400.8.400 1.100 0C2.200-13 5.500-11.800 5.200-8.900 5-6.200 2.200-6 1.800-3z" />
          <path className="is-thorn" d="M-2.400 76.500C-2.600 82-4 88-7.600 93.500-1.800 90.500 1.800 84 1.900 76.500z" />
          <path className="is-hair" d="M.4 14c.5 6-.3 11 .1 17M-.4 44c.4 5-.2 8 .2 13" />
        </> : <>
          <path d="M0 0V74l-3 12" />
          <path className="is-head" d="M-5.6 84.5l5 1.3-2.4 9.4-5-1.3z" />
          <path className="is-head" d="M-2.6-9h5.2v7h-5.2z" />
        </>}
        <circle r="4.6" />
      </svg>
      <div className="vinyl__notes">{NOTES.map((n, i) => <Note key={i} n={n} dead={dead} />)}</div>
    </div>
  )
}

const NEEDLE = 1250 // ms until the needle is down: .35s wait and .9s swing (styles.css, ld-needle)
// the colour drifting behind the record, let out by the needle. Without a canvas a worker can draw on, the dark stays
function Haze({ theme, falling }) {
  const host = useRef(), worker = useRef()
  useEffect(() => {
    const c = document.createElement('canvas'), el = host.current
    if (!c.transferControlToOffscreen) return
    const w = worker.current = new Worker(new URL('../haze.js', import.meta.url), { type: 'module' })
    const box = () => ({ w: el.clientWidth, h: el.clientHeight, dpr: Math.min(1.5, devicePixelRatio) })
    const fit = () => w.postMessage(box())
    el.append(c)
    const off = c.transferControlToOffscreen()
    w.postMessage({ canvas: off, theme, from: performance.timeOrigin + performance.now() + NEEDLE, still: matchMedia('(prefers-reduced-motion: reduce)').matches, ...box() }, [off])
    addEventListener('resize', fit)
    return () => { removeEventListener('resize', fit); w.terminate(); c.remove() }
  }, [theme])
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
    let last = t0, waited = 0 // only time on screen counts: a background tab gets no frames
    const tick = () => {
      const now = performance.now()
      waited += Math.min(500, now - last)
      last = now
      if (!readyAt && ((state.sceneReady && waited > SPIN_UP) || waited > 10000)) {
        readyAt = now
        state.boot = 1
        setPhase('show')
        later(() => { setPhase('out'); state.intro = 1; onDone?.() }, BOOT_HOLD * 1000)
        later(() => setPhase('gone'), BOOT_HOLD * 1000 + 900)
      }
      const a = Math.min(1, (now - t0) / SPIN_UP), b = readyAt ? Math.min(1, (now - readyAt) / (ZOOM[0] * 1000)) : 0
      if (readyAt) fall((now - readyAt) / 1000)
      const base = 40 * (1 - (1 - a) * (1 - a))
      if (num.current) num.current.textContent = String(Math.round(base + (100 - base) * b)).padStart(3, '0')
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    later(() => onDrawn?.(), 250) // let the record paint before the heavy work starts
    return () => { timers.forEach(clearTimeout); cancelAnimationFrame(raf) }
  }, [playing, onDone, onDrawn])
  if (phase === 'gone') return null
  if (!playing) return <div className="loader is-pick"><div className="loader__dark" /><Sides onChoose={choose} /></div>
  return (
    <div className={`loader is-${phase}`}>
      <div className="loader__veil" ref={veil}>
        <div className="loader__dark" />
        <Haze theme={state.theme} falling={phase !== 'build'} />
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
