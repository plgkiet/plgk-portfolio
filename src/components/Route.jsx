import { useEffect, useRef } from 'react'
import { projects } from '../data/projects.js'
import { Chapter } from './Story.jsx'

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
      const badges = [...sec.current.querySelectorAll('.rbadge')].map((b) => {
        const r = b.getBoundingClientRect()
        return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]
      })
      // one calm S-curve between stops: vertical tangents, no loops
      const end = sec.current.querySelector('.rend').getBoundingClientRect()
      const stops = [...badges, [end.left - box.left + end.width / 2, end.top - box.top + end.height / 2]]
      // the line comes out of a hole in the right edge, then sweeps from stop to stop with one loop in between (two26)
      const S = [W - 14, Math.max(80, stops[0][1] - innerHeight * 0.55)]
      hole.current.setAttribute('transform', `translate(${S[0]} ${S[1]})`)
      let d = `M${S[0]} ${S[1]}`
      // two26-style but calm: one long lazy sweep out to the side and back into each stop.
      // No loops; every knot carries its own tangent so the whole line stays round.
      const nz = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
      const knots = [[S, [-1, 0.3]]]
      let prev = S
      stops.forEach((B, i) => {
        const A = prev
        if (i === stops.length - 1) { knots.push([B, [0, 1]]); return }
        const s = i % 2 === 0 ? -1 : 1
        const E = [s < 0 ? W * 0.2 : W * 0.8, A[1] + (B[1] - A[1]) * 0.5]
        knots.push([E, [-s * 0.5, 1]])
        knots.push([B, [-s, 0.6]])
        prev = B
      })
      for (let i = 0; i < knots.length - 1; i++) {
        const [p, tp0] = knots[i], [q, tq0] = knots[i + 1]
        const tp = nz(tp0), tq = nz(tq0), k = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.42
        d += ` C${p[0] + tp[0] * k} ${p[1] + tp[1] * k} ${q[0] - tq[0] * k} ${q[1] - tq[1] * k} ${q[0]} ${q[1]}`
      }
      ghost.current.setAttribute('d', d)
      line.current.setAttribute('d', d)
      L = line.current.getTotalLength()
      line.current.style.strokeDasharray = `${L} ${L}`
      samples = []
      for (let s = 0; s <= L; s += 6) samples.push([s, line.current.getPointAtLength(s).y])
    }
    const tick = () => {
      if (samples.length) {
        const top = sec.current.getBoundingClientRect().top
        const target = innerHeight * 0.62 - top
        let len = L
        for (const [s, y] of samples) if (y > target) { len = s; break }
        cur += (len - cur) * 0.1
        line.current.style.strokeDashoffset = `${L - cur}`
        const p = line.current.getPointAtLength(Math.max(0.1, cur))
        tip.current.setAttribute('transform', `translate(${p.x} ${p.y})`)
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
      </div>
    </section>
  )
}
