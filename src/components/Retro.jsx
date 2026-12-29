import { useEffect, useMemo, useRef, useState } from 'react'
import { projects, links } from '../data/projects.js'
import { Chapter } from './Story.jsx'
import { state } from '../state.js'
import { createGlitch } from '../glitch.js'

/*
  The archive, on an iPad on a desk (src/desk.js). Scroll first flies the camera from the desk into
  the iPad, then flips through the channels. The screen itself keeps its CRT look (after
  arcmarumo.com/work/remyshoots): curved glass, scanlines, RGB fringing; the tick bar fills with scroll.
  After the last channel the screen breaks (src/glitch.js).
*/

function useClock() {
  const [t, setT] = useState('')
  useEffect(() => {
    const f = () => setT(new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }))
    f()
    const id = setInterval(f, 1000)
    return () => clearInterval(id)
  }, [])
  return t
}

const TICKS = 96
const ZOOM = 1.7 // screens of scroll spent flying from the desk into the iPad
const BREAK = 1.3 // screens of scroll the screen takes to give out, after the last channel

// Barrel-distortion displacement map for feDisplacementMap (R = x shift, G = y shift).
// Output pixel p samples the source at c + (p - c)(1 + K r²): the centre bulges, edges bow and squeeze.
const K = 0.3, S = 0.08
function barrelMap() {
  const N = 1024
  const c = document.createElement('canvas')
  c.width = c.height = N
  const x = c.getContext('2d')
  const img = x.createImageData(N, N)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / (N - 1) - 0.5, v = j / (N - 1) - 0.5
    const r2 = u * u + v * v
    const o = (j * N + i) * 4
    img.data[o] = Math.round((0.5 + (u * K * r2) / S) * 255)
    img.data[o + 1] = Math.round((0.5 + (v * K * r2) / S) * 255)
    img.data[o + 2] = 128
    img.data[o + 3] = 255
  }
  x.putImageData(img, 0, 0)
  return c.toDataURL()
}

function CrtFilter() {
  const map = useMemo(barrelMap, [])
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <filter id="crt-barrel" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale={S} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}

const HUD = ['REC ●', 'SIG 98%', 'TRK 04', 'PAL', 'SP', 'CH+', 'VHS', 'AUTO']

export default function Retro({ theme }) {
  const sec = useRef()
  const bar = useRef()
  const view = useRef()
  const track = useRef()
  const redo = useRef()
  const broken = useRef()
  const [on, setOn] = useState(false)
  const [bw, setBw] = useState(false)
  const [ch, setCh] = useState(0)
  const clock = useClock()

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.2 })
    io.observe(sec.current.querySelector('.crt'))
    let raf, last = -1, desk = null, live = false, dead = false, asked = 0, building = false, due = 0
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const glitch = createGlitch(broken.current, projects[projects.length - 1], String(projects.length).padStart(2, '0'))
    const kept = {} // one desk per theme, so going back and forth only swaps canvases
    const rest = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 30)))
    const pin = sec.current.querySelector('.retro__pin')
    const stage = sec.current.querySelector('.retro__stage')
    const crt = sec.current.querySelector('.crt')
    const glass = sec.current.querySelector('.crt__screen')
    const content = sec.current.querySelector('.crt__content')
    // layout box of the screen inside the stage; offsets ignore the transform we put on it
    const box = () => ({ w: crt.offsetWidth, h: crt.offsetHeight, cx: crt.offsetLeft + crt.offsetWidth / 2, cy: crt.offsetTop + crt.offsetHeight / 2, sw: stage.clientWidth, sh: stage.clientHeight })
    const show = (next, theme) => {
      const old = desk
      if (old === next) return
      desk = next
      next.redraw()
      stage.prepend(next.cv)
      if (old) {
        old.cv.remove()
        if (innerWidth < 760) { delete kept[theme === 'dead' ? 'live' : 'dead']; old.dispose() } // phones: spare the memory
      }
    }
    // the desk is built for one theme; when that changes a new one is made on its own canvas and swapped in
    const build = async () => {
      if (building) return
      building = true
      const theme = state.theme, cv = document.createElement('canvas')
      cv.className = 'desk'; cv.setAttribute('aria-hidden', 'true')
      try {
        if (theme === 'dead') await document.fonts.load("50px 'Jacquard 24'").catch(() => {})
        const { createDesk, quadMatrix, warmDesk } = await import('../desk.js')
        await warmDesk(theme === 'dead', rest)
        if (dead) return
        const next = createDesk(cv, theme === 'dead')
        next.quad = quadMatrix
        next.cv = cv
        await next.ready(box())
        if (dead) return next.dispose()
        kept[theme] = next
        show(next, theme)
        live = true
        stage.classList.add('has-desk')
      } catch (e) {
        console.warn('desk unavailable, showing the plain screen', e) // the section still works without it
      }
      building = false
      if (!dead && live && state.theme !== theme) redo.current() // flipped again meanwhile
    }
    // a new desk waits until the planet has finished turning, unless you are already on your way to it
    redo.current = () => {
      due = 0
      if (!live) return
      if (kept[state.theme]) show(kept[state.theme], state.theme)
      else due = performance.now() + 2600
    }
    const f = (ms = 0) => {
      const r = pin.getBoundingClientRect()
      // the opening has the GPU to itself; the desk is built once the planet has landed
      if (!asked && state.intro === 1 && state.introStart >= 0) { asked = 1; setTimeout(() => (window.requestIdleCallback || setTimeout)(build), 3500) }
      if (due && (performance.now() > due || (r.top < innerHeight * 1.5 && r.bottom > 0))) { due = 0; build() }
      const zoomLen = ZOOM * innerHeight
      const breakLen = BREAK * innerHeight, len = r.height - innerHeight - zoomLen - breakLen
      const p = Math.min(1, Math.max(0, (-r.top - zoomLen) / len))
      const near = r.top < innerHeight && r.bottom > 0
      let at = null
      if (live && near) {
        const z = Math.min(1, Math.max(0, -r.top / zoomLen))
        const b = box()
        at = desk.update(z, state.pointer.x, state.pointer.y, b)
        const ox = b.cx - b.w / 2, oy = b.cy - b.h / 2
        const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const [x, y] = at(u, v); return [x - ox, y - oy] })
        glass.style.transform = z === 1 ? 'none' : desk.quad(b.w, b.h, q)
        stage.style.setProperty('--dock', z)
        stage.classList.toggle('is-docked', z > 0.98)
      }
      if (r.bottom > 0) { // all broken a little before the screen is let go
        const thrown = glitch.draw(ms, Math.min(1, Math.max(0, (-r.top - zoomLen - len) / breakLen - 0.08) / 0.7), state.theme === 'dead', still)
        if (thrown !== null) content.style.translate = thrown ? `${thrown * 100}%` : ''
      }
      const max = Math.max(0, track.current.scrollWidth - view.current.clientWidth)
      const shift = p * max
      track.current.style.transform = `translate3d(${-shift}px, 0, 0)`
      bar.current?.style.setProperty('--n', Math.round(p * TICKS))
      // the planet lives in channel 00: it sits inside the glass and slides out with the strip
      const vb = view.current.getBoundingClientRect()
      const sr = stage.getBoundingClientRect()
      const [px, py] = at ? at(0.3, 0.5) : [vb.left + vb.width * 0.3 - sr.left, vb.top + vb.height / 2 - sr.top]
      state.retro = {
        x: (px + sr.left - shift - innerWidth / 2) / (innerWidth / 2),
        y: (py + sr.top - innerHeight / 2) / (innerHeight / 2),
        h: vb.height / innerHeight,
      }
      const c = Math.round(p * projects.length)
      if (c !== last) { last = c; setCh(c) }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => { io.disconnect(); cancelAnimationFrame(raf); state.retro = null; dead = true; desk?.cv.remove(); Object.values(kept).forEach((d) => d.dispose()) }
  }, [])
  const was = useRef(theme)
  useEffect(() => { if (was.current !== theme) { was.current = theme; redo.current?.() } }, [theme])

  const open = (p) => dispatchEvent(new CustomEvent('plgk:open', { detail: p.id }))
  const cur = projects[ch - 1]

  return (
    <section className={`retro ${on ? 'is-on' : ''} ${bw ? 'is-bw' : ''}`} data-scene="retro" ref={sec}>
      <CrtFilter />
      <Chapter scene="retro" />
      <div className="retro__pin" style={{ height: `${100 + (ZOOM + BREAK) * 100 + projects.length * 45}vh` }}>
        <div className="retro__stage">
          <div className="crt">
            <div className="crt__screen">
              <div className="crt__content">
                <header className="crt__top">
                  <a href="#top">Home</a>
                  <span>{clock}</span>
                  <span className="crt__brand"><i /><small>CH {String(ch).padStart(2, '0')}</small><small>2026</small></span>
                  <span>Archive</span>
                  <span>Channels {projects.length}</span>
                  <a href="#contact">Contact</a>
                </header>

                <div className="crt__view" ref={view}>
                  <div className="crt__track" ref={track}>
                    <div className="crt__live">
                      <span className="crt__rec">● LIVE · CH 00 · PLANET CAM</span>
                      <div className="crt__copy">
                        <span>[06 · THE ARCHIVE]</span>
                        <h2>Every world, one screen.</h2>
                        <p>Live from PLGK Portfolio. Keep scrolling to flip through the channels. Click one to open it.</p>
                      </div>
                    </div>
                    {projects.map((p, i) => (
                      <button key={p.id} className={`crt__chan ${ch === i + 1 ? 'is-focus' : ''}`} style={{ '--c': p.accent }} onClick={() => open(p)} data-cursor="Tune in">
                        <span className="crt__img">
                          {p.image ? <img src={p.image} alt="" /> : <span className="crt__gen"><b>{String(i + 1).padStart(2, '0')}</b></span>}
                          <span className="crt__hud"><i>{HUD[i % HUD.length]}</i><i>{p.year}</i><i>CH {String(i + 1).padStart(2, '0')}</i></span>
                        </span>
                        <span className="crt__meta">
                          <small>CH {String(i + 1).padStart(2, '0')} · {p.kind}</small>
                          <b>{p.title}</b>
                          <em>[FOCUS]</em>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="crt__ticks" ref={bar} style={{ '--total': TICKS }}>
                  {Array.from({ length: TICKS }, (_, i) => <i key={i} style={{ '--i': i }} />)}
                </div>
                <footer className="crt__bot">
                  <span>{clock.slice(0, 5)} ICT</span>
                  <button onClick={() => setBw((v) => !v)}>B&amp;W [{bw ? 'ON' : 'OFF'}]</button>
                  <span>{cur ? `▶ ${cur.title}` : 'Source: WebGL'}</span>
                  <a href={`mailto:${links.email}`}>Email</a>
                </footer>
              </div>
              <canvas className="crt__broken" ref={broken} hidden aria-hidden />
              <div className="crt__fx" aria-hidden />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
