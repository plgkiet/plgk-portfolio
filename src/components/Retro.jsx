import { useEffect, useMemo, useRef, useState } from 'react'
import { projects, links } from '../data/projects.js'
import { Chapter } from './Story.jsx'
import { state } from '../state.js'

/*
  The archive on an old CRT (after arcmarumo.com/work/remyshoots): curved glass, scanlines,
  RGB fringing, black & white until you focus a channel. The set powers on when it scrolls in;
  the tick bar fills with scroll.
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

export default function Retro() {
  const sec = useRef()
  const bar = useRef()
  const view = useRef()
  const track = useRef()
  const [on, setOn] = useState(false)
  const [bw, setBw] = useState(false)
  const [ch, setCh] = useState(0)
  const clock = useClock()

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.2 })
    io.observe(sec.current.querySelector('.crt'))
    let raf, last = -1
    const f = () => {
      const pin = sec.current.querySelector('.retro__pin')
      const r = pin.getBoundingClientRect()
      const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)))
      const max = Math.max(0, track.current.scrollWidth - view.current.clientWidth)
      const shift = p * max
      track.current.style.transform = `translate3d(${-shift}px, 0, 0)`
      bar.current?.style.setProperty('--n', Math.round(p * TICKS))
      // the planet lives in channel 00: it sits inside the glass and slides out with the strip
      const vb = view.current.getBoundingClientRect()
      state.retro = {
        x: (vb.left + vb.width * 0.3 - shift - innerWidth / 2) / (innerWidth / 2),
        y: (vb.top + vb.height / 2 - innerHeight / 2) / (innerHeight / 2),
        h: vb.height / innerHeight,
      }
      const c = Math.round(p * projects.length)
      if (c !== last) { last = c; setCh(c) }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => { io.disconnect(); cancelAnimationFrame(raf); state.retro = null }
  }, [])

  const open = (p) => dispatchEvent(new CustomEvent('plgk:open', { detail: p.id }))
  const cur = projects[ch - 1]

  return (
    <section className={`retro ${on ? 'is-on' : ''} ${bw ? 'is-bw' : ''}`} data-scene="retro" ref={sec}>
      <CrtFilter />
      <Chapter scene="retro" />
      <div className="retro__pin" style={{ height: `${100 + projects.length * 45}vh` }}>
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
                        <p>Live from Planet PLGK. Keep scrolling to flip through the channels. Click one to open it.</p>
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
              <div className="crt__fx" aria-hidden />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
