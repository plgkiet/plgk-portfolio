import { useEffect, useRef } from 'react'
import { projects } from '../data/projects.js'
import { Chapter } from './Story.jsx'
import Mask from './Mask.jsx'

/*
  Capabilities as a route (after two26.studio): one thick line winds through every skill,
  loops between some of them, and draws itself as you scroll. A faint copy shows the road ahead.
*/

const TITLES = [
  ['Real-time', '3D'],
  ['Game', 'play'],
  ['Physics', 'sim'],
  ['Multi', 'player'],
  ['Data', 'IoT'],
  ['Motion', 'design'],
]

const ink = { fill: 'none', stroke: '#15130e', strokeWidth: 3.2, strokeLinejoin: 'round', strokeLinecap: 'round' }
const ICONS = [
  // cube
  <svg viewBox="0 0 64 64" key="0"><path d="M32 8 54 20v24L32 56 10 44V20Z" fill="#ff5b2e" {...ink} /><path d="M10 20l22 12 22-12M32 32v24" {...ink} /><path d="M32 8 54 20 32 32 10 20Z" fill="#ffd9c7" {...ink} /></svg>,
  // gamepad
  <svg viewBox="0 0 64 64" key="1"><path d="M14 22h36c6 0 9 6 10 14s-2 14-7 14c-4 0-6-6-10-6H21c-4 0-6 6-10 6-5 0-8-6-7-14s4-14 10-14Z" fill="#ff5b2e" {...ink} /><path d="M20 30v10M15 35h10" {...ink} stroke="#fff3ea" /><circle cx="43" cy="31" r="3" fill="#fff3ea" /><circle cx="49" cy="38" r="3" fill="#fff3ea" /></svg>,
  // bouncing ball
  <svg viewBox="0 0 64 64" key="2"><path d="M8 54h48" {...ink} /><path d="M12 14c4 0 8 30 12 30s8-22 14-22 8 18 12 18" {...ink} strokeDasharray="2 6" /><circle cx="44" cy="18" r="10" fill="#ff5b2e" {...ink} /><path d="M36 14c5 3 11 3 16 0" {...ink} stroke="#fff3ea" /></svg>,
  // nodes
  <svg viewBox="0 0 64 64" key="3"><path d="M16 18 32 34l16-16M32 34v16" {...ink} /><circle cx="16" cy="18" r="8" fill="#ffd9c7" {...ink} /><circle cx="48" cy="18" r="8" fill="#ff5b2e" {...ink} /><circle cx="32" cy="34" r="6" fill="#15130e" /><circle cx="32" cy="52" r="7" fill="#ff5b2e" {...ink} /></svg>,
  // bars
  <svg viewBox="0 0 64 64" key="4"><rect x="10" y="34" width="10" height="20" fill="#ffd9c7" {...ink} /><rect x="27" y="22" width="10" height="32" fill="#ff5b2e" {...ink} /><rect x="44" y="12" width="10" height="42" fill="#ff5b2e" {...ink} /><path d="M8 56h48" {...ink} /></svg>,
  // wave
  <svg viewBox="0 0 64 64" key="5"><path d="M6 32c6-14 12-14 18 0s12 14 18 0 12-14 18 0" {...ink} strokeWidth="6" stroke="#ff5b2e" /><path d="M6 32c6-14 12-14 18 0s12 14 18 0 12-14 18 0" {...ink} /><circle cx="24" cy="32" r="4" fill="#15130e" /></svg>,
]

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// How the line wanders in the free space between two stops:
// [x (of width), y (of that space), loop direction?]
const WANDER = [
  [[0.72, 0.3]],
  [[0.86, 0.5]],
  [[0.3, 0.3], [0.12, 0.58]],
  [[0.84, 0.2, 1]],
  [[0.34, 0.22], [0.1, 0.52]],
  [[0.7, 0.34], [0.9, 0.6]],
  [[0.17, 0.2, -1]],
]

// Hobby's spline (METAFONT): the roundest smooth curve through a list of points,
// leaving in direction a0 and arriving in direction a1 (radians).
function roundPath(p, a0, a1) {
  const n = p.length - 1
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const D = [], C = []
  for (let k = 0; k < n; k++) {
    const x = p[k + 1][0] - p[k][0], y = p[k + 1][1] - p[k][1]
    D.push(Math.hypot(x, y) || 1)
    C.push(Math.atan2(y, x))
  }
  const psi = (k) => (k > 0 && k < n ? wrap(C[k] - C[k - 1]) : 0)
  // tridiagonal system for the departure angles
  const c = [0], r = [wrap(a0 - C[0])]
  for (let k = 1; k < n; k++) {
    const lo = 1 / D[k - 1], up = 1 / D[k]
    const m = 2 * (lo + up) - lo * c[k - 1]
    c.push(up / m)
    r.push((-2 * psi(k) * lo - psi(k + 1) * up - lo * r[k - 1]) / m)
  }
  const th = []
  th[n] = wrap(a1 - C[n - 1])
  for (let k = n - 1; k >= 0; k--) th[k] = r[k] - c[k] * th[k + 1]
  const rho = (a, b) =>
    (2 + Math.SQRT2 * (Math.sin(a) - Math.sin(b) / 16) * (Math.sin(b) - Math.sin(a) / 16) * (Math.cos(a) - Math.cos(b))) /
    (3 * (1 + 0.618034 * Math.cos(a) + 0.381966 * Math.cos(b)))
  let d = '' // continues from p[0]
  for (let k = 0; k < n; k++) {
    const t = th[k], f = -psi(k + 1) - th[k + 1]
    const u = D[k] * rho(t, f), v = D[k] * rho(f, t), o = C[k] + t, e = C[k] - f
    d += ` C${p[k][0] + Math.cos(o) * u} ${p[k][1] + Math.sin(o) * u} ${p[k + 1][0] - Math.cos(e) * v} ${p[k + 1][1] - Math.sin(e) * v} ${p[k + 1][0]} ${p[k + 1][1]}`
  }
  return d
}

// Points along the path as [distance, x, y], worked out here: asking the SVG for hundreds of points
// (getPointAtLength) froze the page for half a second on every rebuild.
function flatten(d) {
  const out = []
  let x = 0, y = 0, s = 0
  const to = (nx, ny) => { s += Math.hypot(nx - x, ny - y); x = nx; y = ny; out.push([s, x, y]) }
  for (const [, c, args] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = args.trim().split(/\s+/).map(Number)
    if (c === 'M') { [x, y] = n; out.push([0, x, y]); continue }
    const x0 = x, y0 = y
    const [x1, y1, x2, y2, x3, y3] = c === 'C' ? n : [x0 + (n[0] - x0) / 3, y0 + (n[1] - y0) / 3, x0 + ((n[0] - x0) * 2) / 3, y0 + ((n[1] - y0) * 2) / 3, n[0], n[1]]
    const N = Math.max(2, Math.ceil((Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)) / 6))
    for (let i = 1; i <= N; i++) {
      const t = i / N, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t
      to(a * x0 + b * x1 + e * x2 + f * x3, a * y0 + b * y1 + e * y2 + f * y3)
    }
  }
  return out
}

const STACK = ['React', 'Three.js', 'React Three Fiber', 'GLSL', 'Rapier', 'Node.js', 'WebSocket', 'Vite', 'TypeScript', 'GSAP', 'Blender', 'PostgreSQL']

export default function Route({ items }) {
  const sec = useRef()
  const svg = useRef()
  const ghost = useRef()
  const line = useRef()
  const tip = useRef()
  const hole = useRef()

  useEffect(() => {
    let samples = [], L = 0, cur = 0, raf
    const build = () => {
      const box = sec.current.getBoundingClientRect()
      const W = box.width, H = sec.current.scrollHeight
      svg.current.setAttribute('viewBox', `0 0 ${W} ${H}`)
      const at = (el) => {
        const r = el.getBoundingClientRect()
        return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, top: r.top - box.top, bottom: r.bottom - box.top }
      }
      // the line drops straight through each badge, between the two words and behind the pill,
      // so it never runs across the lettering; it only wanders in the space between stops
      const stops = [...sec.current.querySelectorAll('.rnode')].map((n) => {
        const b = at(n.querySelector('.rbadge')), h = at(n.querySelector('h3')), pill = at(n.querySelector('.rnode__pill'))
        return { x: b.x, top: Math.min(h.top, b.top) - 16, bottom: pill.bottom + 16 }
      })
      const end = at(sec.current.querySelector('.rend'))
      stops.push({ x: end.x, top: end.top - 16, bottom: end.y })
      // it comes out of a hole in the right edge, below the chapter's words
      const words = at(sec.current.querySelector('.chapter__line'))
      const S = [W - 14, Math.max(80, Math.min(words.bottom + 30, stops[0].top - 150))]
      hole.current.setAttribute('transform', `translate(${S[0]} ${S[1]})`)
      const down = Math.PI / 2
      let d = `M${S[0]} ${S[1]}`
      let A = S
      stops.forEach((B, i) => {
        const h = B.top - A[1], pts = [A]
        for (const [mx, my, dir] of WANDER[i % WANDER.length]) {
          const x = mx * W, y = A[1] + my * h
          // no room for a loop on a phone: a plain bend instead
          if (!dir || W < 760) { pts.push([x, y]); continue }
          // a tall loop: along the bottom, up the outer side, over the top, down the inner side
          // and out across its own tail
          const ry = Math.min(h * 0.4, W * 0.11), rx = ry * 0.55
          for (const [u, v] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0.45, 1.42]]) pts.push([clamp(x + u * rx * dir, 24, W - 24), y + v * ry])
        }
        pts.push([B.x, B.top])
        d += roundPath(pts, i ? down : Math.PI * 0.95, down) + ` L${B.x} ${B.bottom}`
        A = [B.x, B.bottom]
      })
      ghost.current.setAttribute('d', d)
      line.current.setAttribute('d', d)
      L = line.current.getTotalLength()
      line.current.style.strokeDasharray = `${L} ${L}`
      samples = flatten(d)
      const k = L / samples[samples.length - 1][0] // chords run a hair short of the curve
      for (const p of samples) p[0] *= k
    }
    const tick = () => {
      if (samples.length) {
        const top = sec.current.getBoundingClientRect().top
        const target = innerHeight * 0.62 - top
        let len = L
        for (const [s, , y] of samples) if (y > target) { len = s; break }
        cur += (len - cur) * 0.1
        line.current.style.strokeDashoffset = `${L - cur}`
        let i = 1
        while (i < samples.length - 1 && samples[i][0] < cur) i++
        const a = samples[i - 1], b = samples[i], t = clamp((cur - a[0]) / (b[0] - a[0] || 1), 0, 1)
        tip.current.setAttribute('transform', `translate(${a[1] + (b[1] - a[1]) * t} ${a[2] + (b[2] - a[2]) * t})`)
        tip.current.style.opacity = cur > 4 && cur < L - 4 ? 1 : 0
      }
      raf = requestAnimationFrame(tick)
    }
    build()
    const ro = new ResizeObserver(build)
    ro.observe(sec.current)
    document.fonts?.ready.then(build)
    tick()
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])

  return (
    <section className="route" data-scene="caps" ref={sec}>
      <svg className="route__svg" ref={svg} aria-hidden>
        <path ref={ghost} className="route__ghost" />
        <path ref={line} className="route__line" />
        <g ref={hole} className="route__hole">
          <ellipse rx="16" ry="30" className="route__holeo" />
          <ellipse rx="10" ry="22" className="route__holei" />
        </g>
        <g ref={tip}>
          <circle r="17" className="route__tipo" strokeWidth="3" />
          <circle r="6" className="route__tipi" />
        </g>
      </svg>
      <Chapter scene="caps" />
      {items.map(([t, v, d], i) => (
        <article className={`rnode ${i % 2 ? 'is-r' : 'is-l'}`} key={t} style={{ '--a': projects[i % projects.length].accent }}>
          <h3>
            <span>{TITLES[i]?.[0] ?? t}</span>
            <i className="rbadge" style={{ '--tilt': `${i % 2 ? 9 : -11}deg` }}>{ICONS[i % ICONS.length]}</i>
            <span>{TITLES[i]?.[1] ?? ''}</span>
          </h3>
          <div className="rnode__pill" data-reveal>
            <p>{d}</p>
            <span className="mono">{v}</span>
          </div>
        </article>
      ))}
      <div className="route__end">
        <i className="rend" aria-hidden><b>END</b><small>OF THE ROAD</small></i>
        <h3 data-reveal>Next stop: <em>the cities.</em></h3>
        <p className="mono" data-reveal>Packed for the trip</p>
        <ul className="route__stack" data-reveal>
          {STACK.map((s) => <li key={s}>{s}</li>)}
        </ul>
        <Mask />
      </div>
    </section>
  )
}
