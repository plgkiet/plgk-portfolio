import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Lenis from 'lenis'
import { createPortal } from 'react-dom'
import Scene from './components/Scene.jsx'
import Loader from './components/Loader.jsx'
import WorkOrbit from './components/WorkOrbit.jsx'
import Route from './components/Route.jsx'
import Retro from './components/Retro.jsx'
import Recital from './components/Recital.jsx'
import { Grove } from './components/Grove.jsx'
import { Chapter, Speech, ChapterRail } from './components/Story.jsx'
import { Zoom, Timeline, Parade, Artboard, defaultStampArt } from './components/Extras.jsx'
import { projects, platforms, graphic, links } from './data/projects.js'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from './logo.js'
import { state, WORLDS, DIVE } from './state.js'

const Mark = ({ className }) => (
  <svg className={className} viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`} fillRule="evenodd" aria-label="plgk">
    <path d={logoPath} fill="currentColor" />
  </svg>
)

// Adds .is-in when an element scrolls into view.
function useReveal(on) {
  useEffect(() => {
    if (!on) return
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('is-in')),
      { threshold: 0.15 },
    )
    document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [on])
}

function Clock() {
  const [t, setT] = useState('')
  useEffect(() => {
    const f = () =>
      setT(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    f()
    const id = setInterval(f, 1000)
    return () => clearInterval(id)
  }, [])
  return <span>{t} GMT+7</span>
}

function Cursor() {
  const dot = useRef()
  const ring = useRef()
  const label = useRef()
  useEffect(() => {
    if (matchMedia('(pointer: coarse)').matches) return
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, raf
    const move = (e) => { x = e.clientX; y = e.clientY }
    const over = (e) => {
      const t = e.target.closest('a, button, [data-cursor]')
      ring.current.classList.toggle('is-hover', !!t)
      label.current.textContent = t?.dataset.cursor || ''
    }
    const loop = () => {
      rx += (x - rx) * 0.16
      ry += (y - ry) * 0.16
      dot.current.style.transform = `translate(${x}px, ${y}px)`
      ring.current.style.transform = `translate(${rx}px, ${ry}px)`
      raf = requestAnimationFrame(loop)
    }
    addEventListener('pointermove', move)
    addEventListener('pointerover', over)
    loop()
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerover', over) }
  }, [])
  return (
    <>
      <div ref={dot} className="cursor-dot" />
      <div ref={ring} className="cursor-ring"><span ref={label} className="mono" /></div>
    </>
  )
}

// Two worlds, one switch. Some sections differ in height, so hold on to what you were looking at.
function useTheme() {
  const [theme, setTheme] = useState(state.theme)
  const hold = useRef(null)
  const wear = useCallback((next) => {
    state.theme = next
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('plgk-theme', next) } catch { /* fine, it just won't be remembered */ }
    setTheme(next)
  }, [])
  const flip = useCallback(() => {
    const mid = innerHeight / 2
    const el = [...document.querySelectorAll('[data-scene]')].filter((e) => e.getBoundingClientRect().top <= mid).pop()
    hold.current = el && { el, y: el.getBoundingClientRect().top }
    wear(state.theme === 'dead' ? 'live' : 'dead')
  }, [wear])
  useLayoutEffect(() => {
    const h = hold.current
    hold.current = null
    if (!h) return
    const y = scrollY + h.el.getBoundingClientRect().top - h.y
    if (Math.abs(y - scrollY) < 1) return
    window.__lenis?.resize()
    window.__lenis?.scrollTo(y, { immediate: true, force: true })
  }, [theme])
  return [theme, flip, wear]
}

function ThemeSwitch({ theme, flip }) {
  const dead = theme === 'dead'
  return (
    <button className="tswitch mono" role="switch" aria-checked={dead} aria-label={WORLDS.dead} onClick={flip}>
      <span className={dead ? '' : 'is-on'}>{WORLDS.live}</span>
      <i aria-hidden><b /></i>
      <span className={dead ? 'is-on' : ''}>{WORLDS.dead}</span>
    </button>
  )
}

function SplitWords({ text }) {
  // Each word lights up as the paragraph crosses the viewport (scroll-scrubbed).
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    const words = [...el.querySelectorAll('span')]
    let raf
    const f = () => {
      const r = el.getBoundingClientRect()
      const p = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35)))
      const lit = p * words.length
      words.forEach((w, i) => (w.style.opacity = 0.14 + 0.86 * Math.min(1, Math.max(0, lit - i))))
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <p ref={ref} className="about__lead">
      {text.split(' ').map((w, i) => <span key={i}>{w} </span>)}
    </p>
  )
}

function Detail({ p, onClose }) {
  useEffect(() => {
    if (!p) return
    const k = (e) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    window.__lenis?.stop()
    return () => { removeEventListener('keydown', k); window.__lenis?.start() }
  }, [p, onClose])
  return createPortal(
    <div className={`detail ${p ? 'is-on' : ''}`} onClick={onClose} style={{ '--accent': p?.accent }}>
      {p && (
        <article className="detail__card" onClick={(e) => e.stopPropagation()}>
          {p.image && <img src={p.image} alt="" />}
          <div className="detail__body">
            <span className="mono">[ {p.kind} · {p.year} ]</span>
            <h3>{p.title}</h3>
            <p>{p.desc}</p>
            <ul className="mono">{p.stack.map((s) => <li key={s}>{s}</li>)}</ul>
            {p.url && <a className="mono work__live" href={p.url} target="_blank" rel="noreferrer">See it live ↗</a>}
          </div>
          <button className="detail__close mono" onClick={onClose} data-cursor="Close">Close ✕</button>
        </article>
      )}
    </div>,
    document.body,
  )
}

function Work() {
  const [open, setOpen] = useState(null)
  const [view, setView] = useState('list')
  const [detail, setDetail] = useState(null)
  const closeDetail = useCallback(() => setDetail(null), [])
  useEffect(() => { state.workView = view; if (view === 'orbit') state.hovering = false }, [view])
  const preview = useRef()
  const [hover, setHover] = useState(null)

  useEffect(() => {
    let x = 0, y = 0, cx = 0, cy = 0, raf
    const move = (e) => { x = e.clientX; y = e.clientY }
    const loop = () => {
      const dx = x - cx
      cx += dx * 0.12
      cy += (y - cy) * 0.12
      if (preview.current) preview.current.style.transform = `translate(${cx}px, ${cy}px) rotate(${Math.max(-8, Math.min(8, dx * 0.06))}deg)`
      raf = requestAnimationFrame(loop)
    }
    addEventListener('pointermove', move)
    loop()
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', move) }
  }, [])

  const enter = (p) => { setHover(p); state.hovering = true; state.accent = p.accent }
  const leave = () => { setHover(null); state.hovering = false }
  // the CRT section opens projects through this event
  useEffect(() => {
    const f = (e) => { const p = projects.find((x) => x.id === e.detail); if (p) setDetail(p) }
    addEventListener('plgk:open', f)
    return () => removeEventListener('plgk:open', f)
  }, [])

  return (
    <section className="work" id="work" data-scene="work">
      <Chapter scene="work" />
      <header className="sec-head" data-reveal>
        <span className="mono">[ 02 — SELECTED WORK ]</span>
        <h2>Worlds I've <em>built</em></h2>
        <div className="sec-head__row">
          <span className="mono">{String(projects.length).padStart(2, '0')} PROJECTS · 2025—2026</span>
          <div className="toggle mono" role="tablist">
            <button className={view === 'list' ? 'is-on' : ''} onClick={() => setView('list')}>List</button>
            <span>/</span>
            <button className={view === 'orbit' ? 'is-on' : ''} onClick={() => setView('orbit')}>Orbit</button>
          </div>
        </div>
      </header>

      {view === 'orbit' && <WorkOrbit onOpen={setDetail} />}
      <Detail p={detail} onClose={closeDetail} />

      <ol className="work__list" onPointerLeave={leave} hidden={view !== 'list'}>
        {projects.map((p, i) => (
          <li
            key={p.id}
            className={`work__row ${open === p.id ? 'is-open' : ''}`}
            style={{ '--accent': p.accent }}
            onPointerEnter={() => enter(p)}
            data-reveal
          >
            <button className="work__head" onClick={() => setOpen(open === p.id ? null : p.id)} data-cursor={open === p.id ? 'Close' : 'Open'}>
              <span className="mono work__idx">{String(i + 1).padStart(2, '0')}</span>
              <span className="work__title">{p.title}</span>
              <span className="mono work__kind">{p.kind}</span>
              <span className="mono work__year">{p.year}</span>
              <span className="work__plus" aria-hidden>+</span>
            </button>
            <div className="work__body">
              <div className="work__body-inner">
                <p>{p.desc}</p>
                <ul className="mono">{p.stack.map((s) => <li key={s}>{s}</li>)}</ul>
                {p.url && <a className="mono work__live" href={p.url} target="_blank" rel="noreferrer" data-cursor="Live">See it live ↗</a>}
              </div>
            </div>
          </li>
        ))}
      </ol>

      <div className={`work__preview ${hover && view === 'list' ? 'is-on' : ''}`} ref={preview} aria-hidden>
        {projects.map((p, i) => (
          <div key={p.id} className={`work__card ${hover?.id === p.id ? 'is-active' : ''}`} style={{ '--accent': p.accent }}>
            {p.image ? <img src={p.image} alt="" loading="lazy" /> : <div className="work__gen"><Mark /><b>{String(i + 1).padStart(2, '0')}</b></div>}
            <span className="mono">{p.title} / {p.kind}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

// The logo outline "signs" itself as the contact section scrolls in (after landonorris.com).
function Signature({ manual = false }) {
  const ref = useRef()
  useEffect(() => {
    if (manual) return
    let raf
    const f = () => {
      const el = ref.current
      if (el) {
        const r = el.getBoundingClientRect()
        const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight * 0.9)))
        el.style.setProperty('--draw', String(1 - p))
      }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [manual])
  return (
    <svg ref={ref} className="signature" viewBox={`0 0 ${LOGO_VB_W} ${LOGO_VB_H}`} aria-hidden>
      <path d={logoPath} pathLength="1" />
    </svg>
  )
}

// Final chapter: the envelope opens as you scroll and the letter slides out (pinned stage).
// The stamp sticks itself to the letter once it is out, then gets postmarked.
// The doodle from the artboard is its picture; without one it shows the board's own drawing.
const STAMP_W = 176, STAMP_H = 132
const stampEdge = (() => {
  const r = 3.4, nx = 16, ny = 12, sx = STAMP_W / nx, sy = STAMP_H / ny
  let d = 'M0 0'
  // one perforation centred in every step, biting inwards
  const side = (n, dx, dy) => {
    const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, g = L / 2 - r
    for (let i = 0; i < n; i++) d += `l${ux * g} ${uy * g}a${r} ${r} 0 0 0 ${ux * 2 * r} ${uy * 2 * r}l${ux * g} ${uy * g}`
  }
  side(nx, sx, 0); side(ny, 0, sy); side(nx, -sx, 0); side(ny, 0, -sy)
  return d + 'z'
})()

function Stamp({ date, dead }) {
  const own = useMemo(() => defaultStampArt(dead), [dead])
  const [drawn, setDrawn] = useState(null)
  useEffect(() => {
    const f = (e) => setDrawn(e.detail)
    addEventListener('plgk:doodle', f)
    return () => removeEventListener('plgk:doodle', f)
  }, [])
  return (
    <div className="stamp" role="img" aria-label={drawn ? 'Postage stamp with your doodle' : 'PLGK Portfolio postage stamp'}>
      <svg className="stamp__body" viewBox={`0 0 ${STAMP_W} ${STAMP_H}`} aria-hidden>
        <defs><clipPath id="stamp-pic"><rect x="11" y="11" width="154" height="94" /></clipPath></defs>
        <path d={stampEdge} fill="#fffaf0" />
        <rect x="11" y="11" width="154" height="94" fill="#1b1a16" />
        <g clipPath="url(#stamp-pic)">
          <image href={drawn || own} x="15" y="14" width="146" height="88" preserveAspectRatio="xMidYMid meet" />
        </g>
        <text x="11" y="119">PLGK PORTFOLIO</text>
        <text x="165" y="119" textAnchor="end">{date.slice(-4)}</text>
      </svg>
      <svg className="stamp__mark" viewBox="0 0 190 90" aria-hidden>
        <defs><path id="stamp-ring" d="M45 45m-31 0a31 31 0 1 1 62 0a31 31 0 1 1-62 0" /></defs>
        <circle cx="45" cy="45" r="42" /><circle cx="45" cy="45" r="26" />
        <text><textPath href="#stamp-ring" textLength="188">BINH DUONG · PLGK PORTFOLIO · </textPath></text>
        <text x="45" y="43" textAnchor="middle">{date.slice(0, -5)}</text>
        <text x="45" y="54" textAnchor="middle">{date.slice(-4)}</text>
        {[24, 35, 46, 57, 68].map((y) => <path key={y} d={`M92 ${y}q12-7 24 0t24 0t24 0t24 0`} />)}
      </svg>
    </div>
  )
}

// The dead world's envelope: black, stitched shut, watching you, with a skull pressed in the wax.
const Web = () => (
  <svg className="env__web" viewBox="0 0 200 200" aria-hidden>
    <path d="M200 200L0 186M200 200L22 112M200 200L78 34M200 200L142 6M200 200L192 0" />
    <path d="M150 196Q152 184 156 178Q160 168 170 158Q176 154 186 152Q192 150 197 150M104 193Q110 172 112 157Q124 136 140 118Q156 108 173 104Q184 100 195 100M56 190Q66 158 67 134Q86 104 110 78Q134 62 159 58Q178 52 194 52" />
    <g className="env__spider"><path d="M112 78V128" /><circle cx="112" cy="135" r="7" /><path d="M106 131l-9-6-5 5M106 136l-11 0-4 7M118 131l9-6 5 5M118 136l11 0 4 7M108 141l-5 8M116 141l5 8" /></g>
  </svg>
)
const Roots = () => (
  <svg className="env__roots" viewBox="0 0 300 200" aria-hidden>
    <path d="M0 74C24 92 30 122 58 134C92 148 110 138 142 160C168 178 196 170 244 196C190 190 164 194 138 178C112 164 92 168 62 158C78 172 92 178 104 200L0 200Z" />
    <path className="is-thin" d="M30 116C44 98 40 82 58 66M50 130C72 118 78 104 100 100M100 146C122 134 134 138 150 122M150 166C172 154 184 158 202 146M58 66l-2-14M58 66l12-6M100 100l14 2M150 122l4-12M202 146l14-2" />
  </svg>
)
const DeadSeal = () => (
  <svg viewBox="0 0 120 140" aria-hidden>
    <path className="wax" d="M60 6C76 2 88 10 98 20C112 30 116 46 113 62C116 78 106 92 96 100C95 112 97 122 91 124C84 126 85 112 81 108C76 112 74 114 71 114C70 126 72 138 65 138C57 138 60 124 57 115C44 117 32 110 24 101C10 92 5 76 8 60C4 44 14 28 26 19C36 9 48 9 60 6Z" />
    <circle className="rim" cx="60" cy="60" r="41" />
    <path className="bone" fillRule="evenodd" d="M60 30C41 30 31 42 31 57C31 66 35 71 41 74C43 76 43 79 43 82C43 87 46 89 50 89H70C74 89 77 87 77 82C77 79 77 76 79 74C85 71 89 66 89 57C89 42 79 30 60 30ZM39 56C43 51 52 53 55 60C54 68 44 70 40 65C38 62 38 59 39 56ZM81 56C82 59 82 62 80 65C76 70 66 68 65 60C68 53 77 51 81 56ZM60 66L65 75H61L60 73L59 75H55ZM50 80H52.500V89H50ZM58.700 80H61.300V89H58.700ZM67.500 80H70V89H67.500Z" />
  </svg>
)

function Letter({ dead }) {
  const wrap = useRef()
  useEffect(() => {
    let raf
    const seg = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)))
    const f = () => {
      const el = wrap.current
      if (el) {
        const r = el.getBoundingClientRect()
        const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)))
        const flap = seg(p, 0.05, 0.3), rise = seg(p, 0.3, 0.62), out = seg(p, 0.62, 0.9)
        el.style.setProperty('--flap', flap)
        el.style.setProperty('--rise', rise)
        el.style.setProperty('--out', out)
        el.classList.toggle('is-open', flap > 0.5)
        el.classList.toggle('is-out', out > 0.02)
        // a gap between the two thresholds, so it never flickers on and off
        if (out > 0.85) el.classList.add('is-stamped')
        else if (out < 0.6) el.classList.remove('is-stamped')
        el.querySelector('.signature')?.style.setProperty('--draw', 1 - seg(p, 0.45, 0.85))
        // the menu steps aside wherever the letter slides under it
        const pr = el.querySelector('.env__paper').getBoundingClientRect()
        document.querySelectorAll('.nav > *').forEach((n) => {
          const b = n.getBoundingClientRect()
          n.classList.toggle('is-under', rise > 0 && pr.top < b.bottom + 8 && pr.bottom > b.top - 8 && pr.left < b.right && pr.right > b.left)
        })
      }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  const date = new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })
  return (
    <div className="letter" ref={wrap}>
      <div className="letter__stage">
        <div className="env">
          <div className="env__back" />
          <div className="env__paper">
            <span className="mono">{dead ? 'To whoever is left' : 'To you'} — Binh Duong, {date}</span>
            <a href={`mailto:${links.email}`} className="env__cta" data-cursor="Say hi">
              Let's build <em>something</em> playable.
            </a>
            <p>{dead
              ? 'If you have a world you want raised (a game, a 3D experience, or a system that refuses to die), write back. The messenger only rides at night, but always comes back.'
              : 'If you have a world you want built (a game, a 3D experience, or a system that has to run smoothly), write back. The messenger will carry your reply home.'}</p>
            <div className="env__links mono">
              <a href={links.behance} target="_blank" rel="noreferrer">Behance ↗</a>
              <a href={links.linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a>
              <a href={`mailto:${links.email}`}>{links.email}</a>
            </div>
            <div className="env__sign"><Signature manual /></div>
            <Stamp date={date} dead={dead} />
          </div>
          <div className="env__front">
            {dead && <><Web /><Roots /><svg className="env__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path className="is-burn" d="M0 0L50 46L100 0" /><path d="M0 100L44 46M100 100L56 46" /></svg></>}
            <span className="mono">{dead ? 'To: whoever is left · From: PLGK · Lacrimosa post' : 'To: you · From: PLGK · PLGK Portfolio'}</span>
          </div>
          <div className="env__flap">
            {dead && <>
              <svg className="env__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden><path className="is-burn" d="M0 0L50 52L100 0" /><path className="is-stitch" d="M5 1.800L50 48L95 1.800" /></svg>
              <svg className="env__eyes spook" viewBox="0 0 200 60" aria-hidden><path d="M8 6C30 10 58 20 76 42C52 50 20 42 8 6ZM192 6C170 10 142 20 124 42C148 50 180 42 192 6Z" /><path className="is-slit" d="M46 18L42 44M154 18L158 44" /></svg>
            </>}
          </div>
          <div className="env__seal">{dead ? <DeadSeal /> : <Mark />}</div>
        </div>
      </div>
    </div>
  )
}

// Thin scroll progress + live section readout (after mindofakira.com's magnification HUD).
function Progress() {
  const bar = useRef()
  const [sec, setSec] = useState('01')
  useEffect(() => {
    let raf, last = ''
    const names = ['hero', 'about', 'work', 'caps', 'platforms', 'retro', 'graphic', 'contact']
    const f = () => {
      const max = document.documentElement.scrollHeight - innerHeight
      const p = max > 0 ? scrollY / max : 0
      if (bar.current) bar.current.style.transform = `scaleX(${p})`
      let idx = 0
      names.forEach((n, i) => { const el = document.querySelector(`[data-scene="${n}"]`); if (el && el.getBoundingClientRect().top < innerHeight * 0.5) idx = i })
      const s = String(idx + 1).padStart(2, '0')
      if (s !== last) { last = s; setSec(s) }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <>
      <div className="progress" ref={bar} />
      <ChapterRail />
      <Zoom />
    </>
  )
}

const caps = [
  ['REAL-TIME 3D', 'R3F · drei · GLSL', '3D scenes, shaders, lighting, draw-call budgets for the browser.'],
  ['GAMEPLAY', 'FPS · Racing · Simulation', 'First-person controls, enemy AI, game loops, inventories.'],
  ['PHYSICS', 'BVH · Custom · Rapier', 'Triangle-mesh collision, hand-written car physics, headless simulation.'],
  ['MULTIPLAYER', 'PartyKit · WebSocket', 'Realtime rooms, LAN hosting, state sync.'],
  ['DATA & IOT', 'React Query · antd', 'Monitoring dashboards, permissions and i18n for enterprise systems.'],
  ['MOTION', 'GSAP · Lenis · CSS', 'Landing pages that tell stories with motion, scroll and sound.'],
]

export default function App() {
  const [ready, setReady] = useState(false)
  const done = useCallback(() => setReady(true), [])
  const [scene, setScene] = useState(false)
  const drawn = useCallback(() => setScene(true), [])
  useReveal(scene)
  const [theme, flip, wear] = useTheme()

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.09, smoothWheel: true })
    lenis.on('scroll', (l) => (state.velocity = l.velocity))
    let raf
    const loop = (t) => { lenis.raf(t); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    const anchor = (e) => {
      const a = e.target.closest('a[href^="#"]')
      if (a) { e.preventDefault(); lenis.scrollTo(a.getAttribute('href'), { offset: 0, duration: 1.6 }) }
    }
    document.addEventListener('click', anchor)
    window.__lenis = lenis
    return () => { cancelAnimationFrame(raf); lenis.destroy(); document.removeEventListener('click', anchor) }
  }, [])

  // the page stays put, at the top, until the loading is over and the camera has come down to the first page
  useLayoutEffect(() => {
    const el = document.documentElement
    history.scrollRestoration = 'manual'
    el.classList.add('is-locked')
    scrollTo(0, 0)
    return () => el.classList.remove('is-locked')
  }, [])
  useEffect(() => {
    if (!ready) { window.__lenis?.stop(); return }
    const id = setTimeout(() => { document.documentElement.classList.remove('is-locked'); window.__lenis?.resize(); window.__lenis?.start() }, DIVE * 1000)
    return () => clearTimeout(id)
  }, [ready])

  const ticker = ['REACT', 'THREE.JS', 'WEBGL', 'GAMES', 'SHADERS', 'MULTIPLAYER', 'MOTION', 'DIGITAL TWINS']

  return (
    <div className={`app ${ready ? 'is-ready' : ''}`}>
      <Loader onPick={wear} onDone={done} onDrawn={drawn} />
      {/* nothing else is built while the logo draws, so the drawing stays smooth */}
      {scene && <>
      <Scene />
      <Speech />
      <div className="grain" aria-hidden />
      <div className="scan" aria-hidden />

      <Progress />
      <nav className="nav">
        <a href="#top" className="nav__mark" data-cursor="Top"><Mark /></a>
        <div className="nav__links mono">
          <a href="#about">About</a>
          <a href="#work">Work</a>
          <a href="#contact">Contact</a>
        </div>
        <div className="nav__end">
          <ThemeSwitch theme={theme} flip={flip} />
          <a href="#contact" className="nav__cta mono">Let's talk ↗</a>
        </div>
      </nav>

      <main>
        <section className="hero" id="top" data-scene="hero" data-cursor="Walk">
          <div className="hero__hud mono">
            <span className="tl">[ CHAPTER 01 — PLGK PORTFOLIO ]<br />PHAM LE GIA KIET</span>
            <span className="tr">[ 10.98° N / 106.65° E ]</span>
            <span className="bl">[ CREATIVE DEVELOPER ]<br />BINH DUONG, VN · <Clock /></span>
            <span className="br">[ SCROLL TO EXPLORE ]<i className="hero__line" /></span>
            <span className="bc">[ CLICK TO WALK · WASD · DRAG TO LOOK ]</span>
          </div>
          <h1 className="hero__title">
            <span className="line"><span>Crafting worlds</span></span>
            <span className="line"><span>in the <em>browser</em></span></span>
          </h1>
          <div className="hero__corners" aria-hidden><i /><i /><i /><i /></div>
        </section>

        <div className="marquee" aria-hidden>
          <div className="marquee__row marquee__row--big">
            <div className="marquee__track">
              {[0, 1].map((k) => (
                <span key={k}>{ticker.map((t, i) => <span key={t} className={i % 2 ? 'is-serif' : ''}>{i % 2 ? t.toLowerCase() : t}<i>✦</i></span>)}</span>
              ))}
            </div>
          </div>
          <div className="marquee__row marquee__row--small mono">
            <div className="marquee__track marquee__track--rev">
              {[0, 1].map((k) => (
                <span key={k}>{['PLGK Portfolio', 'Binh Duong, VN', 'Creative developer', 'Available 2026', 'React · Three.js', 'Built in the browser'].map((t) => <span key={t}>{t}<i>·</i></span>)}</span>
              ))}
            </div>
          </div>
        </div>

        <Grove theme={theme} />

        <section className="about" id="about" data-scene="about">
          <Chapter scene="about" />
          <div className="panel">
          <span className="mono" data-reveal>[ 01 — ABOUT ]</span>
          <SplitWords text="I'm plgk, a coder who turns the browser into a playground. Shooters, drift racers, concerts and 3D towers: I build it all with React and Three.js, then bring the same care to enterprise platforms for IoT, smart buildings and smart cities." />
          <div className="stats">
            {[[String(projects.length).padStart(2, '0'), '3D web projects'], ['07', 'Enterprise platforms'], ['03', 'Browser games'], ['∞', 'Frames per second, ideally']].map(([n, l]) => (
              <div className="stat" key={l} data-reveal>
                <b>{n}</b>
                <span className="mono">{l}</span>
              </div>
            ))}
          </div>
          </div>
          <Timeline />
        </section>

        <Work />

        <Route items={caps} />

        <section className="platforms" data-scene="platforms">
          <Chapter scene="platforms" />
          <header className="sec-head sec-head--right" data-reveal>
            <span className="mono">[ 04 — ENTERPRISE ]</span>
            <h2>Shipping <em>at scale</em></h2>
          </header>
          <div className="platforms__table">
            {platforms.map((p, i) => (
              <div className="prow" key={p.name} data-reveal>
                <span className="mono">{String(i + 1).padStart(2, '0')}</span>
                <b>{p.name}</b>
                <span>{p.note}</span>
                <span className="mono">{p.stack}</span>
              </div>
            ))}
          </div>
        </section>

        <Retro theme={theme} />
        <Recital dead={theme === 'dead'} />

        <section className="graphic" data-scene="graphic">
          <Chapter scene="graphic" />
          <header className="sec-head" data-reveal>
            <span className="mono">[ 06 — ON BEHANCE ]</span>
            <h2>Side <em>graphics</em></h2>
          </header>
          <Parade dead={theme === 'dead'} />
          <div className="graphic__list">
            {graphic.map((g) => (
              <a key={g.title} href={g.href} target="_blank" rel="noreferrer" className="glink" data-reveal data-cursor="Behance">
                <span>{g.title}</span><i>↗</i>
              </a>
            ))}
          </div>
          <Artboard dead={theme === 'dead'} />
        </section>

        <section className="contact" id="contact" data-scene="contact">
          <Chapter scene="contact" />
          <Letter dead={theme === 'dead'} />
          <footer className="footer mono">
            <span>© 2026 PLGK</span>
            <span>Built with React + Three.js</span>
            <a href="#top">Back to top ↑</a>
          </footer>
        </section>
      </main>
      </>}
    </div>
  )
}
