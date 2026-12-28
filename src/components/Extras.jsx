import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { projects } from '../data/projects.js'
import { state } from '../state.js'

/* ---------- Magnification readout (after mindofakira.com's ×1.0 → ×337 dive) ---------- */
export function Zoom() {
  const val = useRef()
  useEffect(() => {
    let raf, shown = 1
    const f = () => {
      shown += ((state.zoom || 1) - shown) * 0.12
      if (val.current) val.current.parentElement.style.opacity = !state.covered && ['caps'].includes(state.section) ? 1 : 0
      if (val.current) val.current.textContent = `×${shown < 10 ? shown.toFixed(2) : shown.toFixed(1)}`
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="zoom mono" aria-hidden>
      <span>Magnification</span>
      <b ref={val}>×1.00</b>
      <span>PLGK Portfolio · R = 3.0</span>
    </div>
  )
}

/* ---------- Odometer digits (unused now, kept for later) */
/* ---------- Odometer digits that roll to a value ---------- */
function Odo({ value }) {
  const chars = String(value).split('')
  return (
    <span className="odo" aria-label={String(value)}>
      {chars.map((c, i) =>
        /\d/.test(c) ? (
          <span className="odo__col" key={i}>
            <span className="odo__reel" style={{ transform: `translateY(${-Number(c) * 10}%)` }}>
              {'0123456789'.split('').map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        ) : (
          <span className="odo__sym" key={i}>{c}</span>
        ),
      )}
    </span>
  )
}

const STOPS = [
  { n: '07', label: 'Platforms', title: 'In the enterprise.', text: 'Smart buildings, smart cities, IoT monitoring, procurement and node operations. Systems people use all day.' },
  { n: '04', label: 'Games', title: 'In the arcade.', text: 'A browser shooter, a multiplayer drift racer, a horror game and a 938 battlefield.' },
  { n: String(projects.length).padStart(2, '0'), label: 'Worlds', title: 'In the browser.', text: 'Concerts, towers, travel maps and an office full of agents, all running on WebGL.' },
  { n: '∞', label: 'Next', title: 'Your project goes here.', text: 'Games, 3D experiences, interactive stories, dashboards that feel alive.' },
]

/* ---------- Featured reel: big bent cards round the viewer over a grid floor (after jesperlandberg.com) ---------- */
const CW = 6.4, CH = 4.6, GAP = 0.3, STEP = CW + GAP, DEPTH = 15

function cardTexture(p, k) {
  const c = document.createElement('canvas')
  c.width = 1400
  c.height = Math.round(1400 * CH / CW)
  const x = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const draw = (img) => {
    const W = c.width, H = c.height
    x.clearRect(0, 0, W, H)
    x.save()
    x.beginPath()
    x.roundRect(0, 0, W, H, 48)
    x.clip()
    if (img) {
      const s = Math.max(W / img.width, H / img.height)
      x.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s)
    } else {
      const g = x.createRadialGradient(W * 0.75, H * 0.1, 0, W * 0.75, H * 0.1, W * 0.9)
      g.addColorStop(0, p.accent)
      g.addColorStop(1, '#16140f')
      x.fillStyle = g
      x.fillRect(0, 0, W, H)
      // no shot yet: a quiet grid and the channel number, the title lives at the bottom
      x.strokeStyle = 'rgba(243,236,224,.05)'
      x.lineWidth = 2
      for (let gx = 0; gx < W; gx += 80) { x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx, H); x.stroke() }
      x.fillStyle = 'rgba(243,236,224,.12)'
      x.font = '800 420px "Archivo", Inter, sans-serif'
      x.textAlign = 'right'
      x.fillText(String(k + 1).padStart(2, '0'), W - 50, H * 0.62)
      x.textAlign = 'left'
    }
    const sh = x.createLinearGradient(0, H * 0.55, 0, H)
    sh.addColorStop(0, 'rgba(0,0,0,0)')
    sh.addColorStop(1, 'rgba(0,0,0,.6)')
    x.fillStyle = sh
    x.fillRect(0, 0, W, H)
    // tag + year, top: small mono caps
    x.font = '500 26px "JetBrains Mono", monospace'
    const tag = (p.kind || 'Project').toUpperCase()
    const tw = x.measureText(tag).width
    x.strokeStyle = 'rgba(243,236,224,.55)'; x.lineWidth = 2
    x.beginPath(); x.roundRect(56, 52, tw + 44, 52, 26); x.stroke()
    x.fillStyle = '#f3ece0'
    x.fillText(tag, 78, 87)
    x.textAlign = 'right'
    x.fillText(String(k + 1).padStart(2, '0') + ' — ' + String(p.year || ''), W - 64, 87)
    x.textAlign = 'left'
    // title, bottom left: serif, with a mono line above
    x.fillStyle = 'rgba(243,236,224,.65)'
    x.font = '500 24px "JetBrains Mono", monospace'
    x.fillText(String(p.stack || '').toUpperCase().slice(0, 60), 66, H - 196)
    x.fillStyle = '#f6f0e4'
    let fs = 128
    x.font = `400 ${fs}px "Instrument Serif", serif`
    while (x.measureText(p.title).width > W - 300 && fs > 60) { fs -= 6; x.font = `400 ${fs}px "Instrument Serif", serif` }
    x.fillText(p.title, 62, H - 80)
    // round arrow button, bottom right
    x.fillStyle = '#f3ece0'
    x.beginPath(); x.arc(W - 112, H - 104, 46, 0, Math.PI * 2); x.fill()
    x.strokeStyle = '#0e0d0b'; x.lineWidth = 5; x.lineCap = 'round'
    x.beginPath(); x.moveTo(W - 128, H - 104); x.lineTo(W - 94, H - 104); x.moveTo(W - 106, H - 116); x.lineTo(W - 94, H - 104); x.lineTo(W - 106, H - 92); x.stroke()
    x.restore()
    tex.needsUpdate = true
  }
  draw(null)
  const done = (img) => document.fonts?.ready.then(() => draw(img)) ?? draw(img)
  if (p.image) {
    const img = new Image()
    img.onload = () => done(img)
    img.src = p.image
  } else done(null)
  return tex
}

// cards ride a ribbon that waves in depth: the seams bulge toward you, the middles fall away (jesperlandberg)
const ribbonVS = /* glsl */ `
  uniform float uA, uK, uBend;
  varying vec2 vUv;
  varying float vZ;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    w.z += -uA * sin(w.x * uK) + uBend * w.x * w.x * 0.004;
    vec4 mv = viewMatrix * w;
    vZ = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`
const ribbonFS = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying float vZ;
  void main() {
    vec4 c = texture2D(map, vUv);
    if (c.a < 0.5) discard;
    float fog = smoothstep(17.0, 30.0, vZ);
    gl_FragColor = vec4(mix(c.rgb, vec3(0.043, 0.039, 0.031), fog), 1.0);
    #include <colorspace_fragment>
  }`

function Ring({ prog, drag }) {
  const group = useRef()
  const floor = useRef()
  const geo = useMemo(() => new THREE.PlaneGeometry(CW, CH, 48, 1), [])
  const texs = useMemo(() => projects.map((p, k) => cardTexture(p, k)), [])
  const mats = useMemo(() => texs.map((t) => new THREE.ShaderMaterial({
    uniforms: { map: { value: t }, uA: { value: 1.5 }, uK: { value: Math.PI / STEP }, uPh: { value: 0 }, uBend: { value: 0 } },
    vertexShader: ribbonVS, fragmentShader: ribbonFS, side: THREE.DoubleSide,
  })), [texs])
  useEffect(() => () => { geo.dispose(); texs.forEach((t) => t.dispose()); mats.forEach((m) => m.dispose()) }, [geo, texs, mats])
  const cur = useRef(0), vel = useRef(0)
  useFrame((st, dt) => {
    const target = (prog.current * (projects.length - 1) + drag.current) * STEP
    const prev = cur.current
    cur.current += (target - prev) * (1 - Math.pow(0.004, dt))
    vel.current += ((cur.current - prev) / Math.max(dt, 1e-3) - vel.current) * 0.08
    // the wave deepens while the ribbon is moving, like it has weight
    const amp = 2.6 + Math.min(1.4, Math.abs(vel.current) * 0.08)
    group.current.children.forEach((c, k) => { c.position.x = k * STEP - cur.current })
    mats.forEach((m) => { m.uniforms.uA.value = amp })
    st.camera.position.x = state.pointer.x * 0.3
    st.camera.position.y = 1.1 - state.pointer.y * 0.2
    st.camera.lookAt(0, -0.2, -DEPTH)
  })
  const open = (e, k) => {
    e.stopPropagation()
    if (drag.moved) return
    dispatchEvent(new CustomEvent('plgk:open', { detail: projects[k].id }))
  }
  return (
    <>
      <group ref={group} position={[0, 0, -DEPTH]}>
        {mats.map((m, k) => (
          <mesh key={k} geometry={geo} material={m} frustumCulled={false} onClick={(e) => open(e, k)}
            onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')} />
        ))}
      </group>
    </>
  )
}

export function Timeline() {
  const sec = useRef()
  const prog = useRef(0)
  const drag = useRef(0)
  const [i, setI] = useState(0)
  const [live, setLive] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    // build the reel once, while the browser is idle after load, and keep it: only pause it off screen
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200))
    const id = idle(() => setReady(true), { timeout: 2500 })
    return () => (window.cancelIdleCallback || clearTimeout)(id)
  }, [])
  useEffect(() => {
    let raf, last = -1
    const io = new IntersectionObserver(([e]) => setLive(e.isIntersecting), { rootMargin: '60% 0px' })
    io.observe(sec.current)
    const f = () => {
      const r = sec.current.getBoundingClientRect()
      const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)))
      prog.current = p
      // ring flies in from the right as the section arrives, leaves as it ends
      const enter = Math.min(1, Math.max(0, (innerHeight - r.top) / innerHeight))
      const leave = Math.min(1, Math.max(0, r.bottom / innerHeight))
      const a = Math.min(enter, leave)
      state.reel = a > 0.001 ? { a: a * a * (3 - 2 * a), cur: -3 * (1 - enter) + p * (projects.length - 1) + drag.current } : null
      const n = Math.max(0, Math.min(projects.length - 1, Math.round(p * (projects.length - 1) + drag.current)))
      if (n !== last) { last = n; setI(n) }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => { cancelAnimationFrame(raf); io.disconnect(); state.reel = null }
  }, [])
  const down = (e) => {
    const x0 = e.clientX, d0 = drag.current
    drag.moved = false
    const mv = (ev) => {
      if (Math.abs(ev.clientX - x0) > 4) drag.moved = true
      drag.current = d0 - (ev.clientX - x0) / (innerWidth * 0.35)
    }
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); drag.current = Math.round(drag.current * 1) }
    addEventListener('pointermove', mv)
    addEventListener('pointerup', up)
  }
  const p = projects[i]
  return (
    <div className="reel" ref={sec} style={{ height: `${100 + projects.length * 38}vh` }}>
      <div className="reel__stage" onPointerDown={down}>
        <div className="reel__head">
          <span>PLGK · Featured worlds</span>
          <span>{String(i + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}</span>
        </div>
        <div className="reel__foot">
          <span>Featured <em>/ {p?.title}</em></span>
          <span>Drag or scroll</span>
        </div>
      </div>
    </div>
  )
}

/* ---------- Hand-drawn parade (after two26.studio's ink + paint illustrations) ---------- */
function PaintDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="w" />
        <feDisplacementMap in="SourceGraphic" in2="w" scale="5" />
      </filter>
      <filter id="paint" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="3" result="w" />
        <feDisplacementMap in="SourceGraphic" in2="w" scale="9" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" result="g" />
        <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.25" result="ga" />
        <feComposite in="d" in2="ga" operator="in" />
      </filter>
    </svg>
  )
}

const INK = 'var(--ink)'
const stroke = { fill: 'none', stroke: INK, strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' }

function Walker({ sign = 'PLGK', paint = '#d0583c', delay = 0 }) {
  return (
    <svg className="walker" viewBox="0 0 240 380" style={{ '--d': `${delay}s` }} aria-hidden>
      {/* coat (paint) behind the sign */}
      <path d="M86 96 C70 120 74 190 80 262 L148 262 C152 196 158 128 138 96 Z" fill={paint} filter="url(#paint)" />
      {/* legs */}
      <g className="leg leg--a">
        <path d="M100 258 C98 296 92 330 86 352" {...stroke} filter="url(#ink)" />
        <path d="M70 352 C80 344 96 344 106 352 C102 362 76 364 70 352 Z" fill={INK} filter="url(#ink)" />
      </g>
      <g className="leg leg--b">
        <path d="M128 258 C132 296 138 330 142 352" {...stroke} filter="url(#ink)" />
        <path d="M128 352 C138 344 156 344 164 354 C156 364 132 362 128 352 Z" fill={INK} filter="url(#ink)" />
      </g>
      {/* head + cap */}
      <g filter="url(#ink)">
        <path d="M96 48 C92 70 104 90 122 88 C138 86 142 64 136 46" {...stroke} />
        <path d="M90 46 C96 26 132 22 142 42 Z" fill="#2f4858" />
        <path d="M138 42 L162 46" {...stroke} />
        <circle cx="128" cy="60" r="2.6" fill={INK} />
        <path d="M134 74 C130 78 124 78 122 76" {...stroke} strokeWidth="1.8" />
      </g>
      {/* sign board, slightly tilted, letters painted */}
      <g transform="rotate(-6 120 180)">
        <rect x="22" y="130" width="196" height="104" {...stroke} filter="url(#ink)" />
        <text x="120" y={sign.length > 5 ? 194 : 204} textAnchor="middle" className="walker__sign" style={sign.length > 5 ? { fontSize: 41 } : undefined} fill={paint} filter="url(#paint)">{sign}</text>
      </g>
      {/* hand over the board */}
      <path d="M140 110 C156 130 160 150 150 170 C146 176 140 176 138 170" {...stroke} filter="url(#ink)" />
    </svg>
  )
}

function Dog({ delay = 0 }) {
  return (
    <svg className="dog" viewBox="0 0 220 150" style={{ '--d': `${delay}s` }} aria-hidden>
      <path d="M40 60 C60 44 130 44 156 58 C166 70 160 92 146 96 L56 96 C40 92 32 72 40 60 Z" fill="#d98a3d" filter="url(#paint)" />
      <path d="M40 60 C60 44 130 44 156 58 C166 70 160 92 146 96 L56 96 C40 92 32 72 40 60" {...stroke} filter="url(#ink)" />
      <g filter="url(#ink)">
        <path d="M150 58 C156 34 186 30 196 46 C204 58 196 70 180 72 C168 74 158 70 152 66" {...stroke} />
        <path d="M168 38 C162 22 172 18 178 34" {...stroke} />
        <circle cx="186" cy="50" r="2.4" fill={INK} />
        <path d="M200 56 L206 58" {...stroke} />
      </g>
      <g className="tail"><path d="M40 62 C26 50 20 38 26 26" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--a"><path d="M62 94 L56 136 M136 94 L144 136" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--b"><path d="M80 94 L88 136 M120 94 L114 136" {...stroke} filter="url(#ink)" /></g>
    </svg>
  )
}

function Cat({ delay = 0 }) {
  return (
    <svg className="dog cat" viewBox="0 0 220 150" style={{ '--d': `${delay}s` }} aria-hidden>
      <path d="M44 70 C64 54 132 56 152 66 C160 76 156 94 142 98 L60 98 C44 94 38 80 44 70" fill="#e9e0cc" filter="url(#paint)" />
      <path d="M70 62 C84 56 104 58 108 70 C100 80 80 80 70 62 Z" fill="#2b2b2e" filter="url(#paint)" />
      <path d="M44 70 C64 54 132 56 152 66 C160 76 156 94 142 98 L60 98 C44 94 38 80 44 70" {...stroke} filter="url(#ink)" />
      <g filter="url(#ink)">
        <path d="M148 64 C150 44 180 40 188 56 C194 70 182 80 166 80" {...stroke} />
        <path d="M158 48 L160 30 L170 44 M178 44 L188 30 L188 50" {...stroke} />
        <circle cx="178" cy="60" r="2.2" fill={INK} />
        <path d="M192 64 L210 60 M192 68 L210 70" {...stroke} strokeWidth="1.4" />
      </g>
      <g className="tail"><path d="M44 72 C30 60 28 30 40 14" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--a"><path d="M66 96 L60 138 M134 96 L142 138" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--b"><path d="M84 96 L92 138 M118 96 L112 138" {...stroke} filter="url(#ink)" /></g>
    </svg>
  )
}

/* the same parade after dark: hooded, boneless or nothing but bones */
const PINK = '#ff8df2'
function Reaper({ sign, paint, delay = 0 }) {
  return (
    <svg className="walker" viewBox="0 0 240 380" style={{ '--d': `${delay}s` }} aria-hidden>
      {/* scythe over the shoulder */}
      <g filter="url(#ink)">
        <path d="M176 372 L160 34" {...stroke} strokeWidth="3.4" />
        <path d="M160 40 C130 4 84 8 60 34 C94 22 130 28 162 58 Z" fill="#7f9aa6" {...stroke} />
      </g>
      <g className="leg leg--a"><path d="M100 290 L92 350 M92 350 L70 356 M92 350 L78 362" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--b"><path d="M130 290 L138 350 M138 350 L160 356 M138 350 L152 362" {...stroke} filter="url(#ink)" /></g>
      {/* robe with a torn hem, hood on top */}
      <path d="M116 26 C84 32 78 70 84 100 C66 150 66 230 62 312 L80 296 L90 322 L104 298 L118 326 L132 298 L146 322 L156 296 L174 310 C168 230 166 150 150 100 C158 66 146 30 116 26 Z" fill={paint} filter="url(#paint)" />
      <path d="M116 26 C84 32 78 70 84 100 C66 150 66 230 62 312 L80 296 L90 322 L104 298 L118 326 L132 298 L146 322 L156 296 L174 310 C168 230 166 150 150 100 C158 66 146 30 116 26" {...stroke} filter="url(#ink)" />
      {/* skull in the dark of the hood */}
      <ellipse cx="124" cy="70" rx="25" ry="31" fill="#0b0a10" filter="url(#ink)" />
      <g filter="url(#ink)">
        <path d="M106 64 C106 44 144 44 144 64 C144 76 138 78 137 90 L113 90 C112 78 106 76 106 64 Z" fill={INK} />
        <path d="M119 90 V82 M125 90 V82 M131 90 V82" stroke="#0b0a10" strokeWidth="2" />
      </g>
      <circle cx="117" cy="66" r="5.5" fill="#0b0a10" /><circle cx="134" cy="66" r="5.5" fill="#0b0a10" />
      <circle className="spook" cx="118" cy="66" r="2.4" fill={PINK} /><circle className="spook" cx="135" cy="66" r="2.4" fill={PINK} />
      {/* the board */}
      <g transform="rotate(5 120 190)">
        <path d="M22 142 L214 136 L218 234 L150 238 L142 228 L134 240 L24 236 Z" fill="#0b0a10" {...stroke} filter="url(#ink)" />
        <text x="120" y={sign.length > 5 ? 200 : 212} textAnchor="middle" className="walker__sign walker__sign--dead" style={sign.length > 5 ? { fontSize: 54 } : undefined} fill={PINK} filter="url(#ink)">{sign}</text>
      </g>
      {/* finger bones over the edge */}
      <path d="M58 132 V152 M67 129 V154 M76 130 V151 M172 136 V156 M181 134 V158 M190 136 V155" {...stroke} strokeWidth="5" filter="url(#ink)" />
    </svg>
  )
}
function Bones({ delay = 0 }) {
  return (
    <svg className="dog" viewBox="0 0 220 150" style={{ '--d': `${delay}s` }} aria-hidden>
      <g filter="url(#ink)">
        <path d="M44 62 C74 52 116 54 152 62" {...stroke} strokeWidth="4.5" strokeDasharray="7 4" />
        {[74, 88, 102, 116, 130].map((x, i) => <path key={x} d={`M${x} 58 C${x - 9} 72 ${x - 7} ${92 - i} ${x + 4} ${94 - i}`} {...stroke} />)}
        <path d="M40 64 C34 76 44 90 58 88 C62 78 56 66 46 62" {...stroke} />
        {/* skull */}
        <path d="M152 60 C150 38 176 28 188 42 L208 52 C212 60 206 66 196 64 L176 70 C164 74 154 70 152 60 Z" fill={INK} />
        <path d="M172 74 L200 70" {...stroke} strokeWidth="3.4" />
        <path d="M160 36 L156 20 L170 32" {...stroke} />
      </g>
      <circle cx="177" cy="51" r="5.4" fill="#0b0a10" /><circle className="spook" cx="178" cy="51" r="2.3" fill={PINK} />
      <g className="tail"><path d="M40 62 C26 50 20 38 26 26" {...stroke} strokeDasharray="6 4" filter="url(#ink)" /></g>
      <g className="leg leg--a"><path d="M56 88 L62 112 L54 136 M136 88 L132 112 L142 136" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--b"><path d="M60 88 L78 112 L84 136 M130 88 L122 112 L114 136" {...stroke} filter="url(#ink)" /></g>
    </svg>
  )
}
function BlackCat({ delay = 0 }) {
  const body = 'M42 96 C34 66 60 28 100 30 C132 32 146 52 152 66 C156 82 154 94 144 98 L128 96 C116 74 84 72 66 98 Z'
  return (
    <svg className="dog cat" viewBox="0 0 220 150" style={{ '--d': `${delay}s` }} aria-hidden>
      <path d={body} fill="#5a2f66" filter="url(#paint)" />
      <path d={body} {...stroke} filter="url(#ink)" />
      {/* hackles up */}
      <path d="M62 44 L56 34 M76 35 L72 24 M92 31 L91 19 M108 32 L111 20 M124 38 L131 28" {...stroke} filter="url(#ink)" />
      <g filter="url(#ink)">
        <path d="M148 64 C150 44 180 40 188 56 C194 70 182 80 166 80 C154 78 148 72 148 64 Z" fill="#2a1733" {...stroke} />
        <path d="M156 50 L156 30 L169 43 M178 43 L188 28 L189 52" {...stroke} />
        <path d="M172 72 L176 76 L180 71 L184 75" {...stroke} strokeWidth="1.6" />
        <path d="M192 64 L212 58 M192 68 L212 71" {...stroke} strokeWidth="1.4" />
      </g>
      <ellipse className="spook" cx="167" cy="59" rx="4" ry="5" fill={PINK} /><ellipse className="spook" cx="181" cy="58" rx="4" ry="5" fill={PINK} />
      <g className="tail"><path d="M44 82 C24 74 30 44 18 34 C14 22 26 12 32 20" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--a"><path d="M52 94 L48 138 M134 96 L142 138" {...stroke} filter="url(#ink)" /></g>
      <g className="leg leg--b"><path d="M64 96 L74 138 M146 96 L132 138" {...stroke} filter="url(#ink)" /></g>
    </svg>
  )
}
function Ghost({ delay = 0 }) {
  const d = 'M30 150 C20 60 46 14 88 14 C132 14 154 60 146 150 L128 134 L112 154 L92 134 L72 156 L54 136 Z'
  return (
    <svg className="ghost" viewBox="0 0 180 230" style={{ '--d': `${delay}s` }} aria-hidden>
      <g className="ghost__body">
        <path d={d} fill="#7fa3b0" opacity=".55" filter="url(#paint)" />
        <path d={d} {...stroke} filter="url(#ink)" />
        <ellipse className="spook" cx="80" cy="62" rx="7" ry="11" fill={PINK} /><ellipse className="spook" cx="112" cy="62" rx="7" ry="11" fill={PINK} />
        <path d="M84 92 C90 84 106 84 110 92 C110 108 86 108 84 92 Z" fill="#0b0a10" {...stroke} filter="url(#ink)" />
        <path d="M36 96 C18 92 10 104 14 116 M142 96 C160 90 170 100 166 114" {...stroke} filter="url(#ink)" />
      </g>
      <ellipse cx="90" cy="222" rx="44" ry="4" fill={INK} opacity=".14" />
    </svg>
  )
}

export function Parade({ dead }) {
  const row = useRef()
  useEffect(() => {
    let raf
    const f = () => {
      const r = row.current?.parentElement.getBoundingClientRect()
      if (r) row.current.style.transform = `translate3d(${(innerHeight - r.top) * 0.35 - 300}px, 0, 0)`
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="parade" aria-hidden>
      <PaintDefs />
      <div className="parade__row" ref={row}>
        {dead ? <>
          <BlackCat delay={-0.2} />
          <Reaper sign="Plgk" paint="#8a4488" />
          <Bones delay={-0.3} />
          <Reaper sign="Portfolio" paint="#4a6672" delay={-0.45} />
          <Ghost />
        </> : <>
          <Cat delay={-0.2} />
          <Walker sign="PLGK" paint="#d0583c" />
          <Dog delay={-0.3} />
          <Walker sign="PORTFOLIO" paint="#d8a24a" delay={-0.45} />
          <Cat delay={-0.6} />
        </>}
      </div>
      <i className="parade__ground" />
    </div>
  )
}

/* ---------- Artboard (after mindofakira's "pick up a tool and try it") ---------- */
const TOOLS = [
  { id: 'pen', label: 'Pen', key: 'P', color: '#f3ece0' },
  { id: 'paint', label: 'Paint', key: 'B', color: '#d0583c' },
  { id: 'eraser', label: 'Eraser', key: 'E', color: null },
]
const DEAD_INK = { pen: '#ece2f4', paint: '#e07fdc' }

// what the board draws by itself: PLGK Portfolio, a little red car on top, an orbit, and a 'hi!'
function doodleScript(W, H) {
  const S = [], u = H
  const cx = W * 0.4, cy = H * 0.55, r = u * 0.27
  const wob = (a, k) => 1 + Math.sin(a * 3 + k) * 0.025 + Math.sin(a * 7 + k * 2) * 0.012
  const circle = (x, y, rr, a0, a1, k = 0, n = 90) => Array.from({ length: n }, (_, i) => {
    const a = a0 + (a1 - a0) * (i / (n - 1))
    return [x + Math.cos(a) * rr * wob(a, k), y + Math.sin(a) * rr * wob(a, k)]
  })
  S.push({ tool: 'pen', pts: circle(cx, cy, r, -2.2, -2.2 + Math.PI * 2.06, 1) })
  // continents
  S.push({ tool: 'pen', pts: circle(cx - r * 0.35, cy + r * 0.1, r * 0.28, 0, Math.PI * 2, 4, 40).map(([x, y]) => [x, cy + (y - cy) * 0.7]) })
  S.push({ tool: 'pen', pts: circle(cx + r * 0.4, cy - r * 0.25, r * 0.18, 0, Math.PI * 2, 2, 30) })
  // orbit
  S.push({ tool: 'pen', pts: Array.from({ length: 80 }, (_, i) => {
    const a = Math.PI * 0.08 + (Math.PI * 1.85) * (i / 79)
    const ex = Math.cos(a) * r * 1.7, ey = Math.sin(a) * r * 0.42
    return [cx + ex * 0.98 - ey * 0.25, cy + ey + ex * 0.18]
  }) })
  // the red car on top of the planet
  const carX = cx - u * 0.05, carY = cy - r - u * 0.075
  S.push({ tool: 'paint', pts: [[carX, carY + u * 0.05], [carX + u * 0.13, carY + u * 0.05], [carX + u * 0.13, carY + u * 0.02], [carX + u * 0.02, carY + u * 0.02], [carX + u * 0.005, carY + u * 0.05]] })
  S.push({ tool: 'pen', pts: circle(carX + u * 0.028, carY + u * 0.07, u * 0.017, 0, Math.PI * 2, 0, 16) })
  S.push({ tool: 'pen', pts: circle(carX + u * 0.105, carY + u * 0.07, u * 0.017, 0, Math.PI * 2, 0, 16) })
  // driver's head
  S.push({ tool: 'pen', pts: circle(carX + u * 0.06, carY - u * 0.005, u * 0.02, 0, Math.PI * 2, 0, 16) })
  // 'hi!'
  const hx = W * 0.66, hy = H * 0.3, hs = u * 0.22
  S.push({ tool: 'pen', pts: [[hx, hy], [hx - hs * 0.08, hy + hs]] })
  S.push({ tool: 'pen', pts: [[hx - hs * 0.05, hy + hs * 0.6], ...circle(hx + hs * 0.14, hy + hs * 0.6, hs * 0.18, Math.PI, Math.PI * 2, 0, 14), [hx + hs * 0.28, hy + hs * 1.0]] })
  S.push({ tool: 'pen', pts: [[hx + hs * 0.52, hy + hs * 0.45], [hx + hs * 0.48, hy + hs]] })
  S.push({ tool: 'pen', pts: circle(hx + hs * 0.54, hy + hs * 0.25, 2, 0, Math.PI * 2, 0, 8) })
  S.push({ tool: 'pen', pts: [[hx + hs * 0.78, hy - hs * 0.05], [hx + hs * 0.72, hy + hs * 0.7]] })
  S.push({ tool: 'pen', pts: circle(hx + hs * 0.71, hy + hs * 0.95, 2.5, 0, Math.PI * 2, 0, 8) })
  // underline swoosh
  S.push({ tool: 'paint', pts: Array.from({ length: 30 }, (_, i) => [hx - hs * 0.15 + i * hs * 0.04, hy + hs * 1.25 + Math.sin(i / 29 * Math.PI) * hs * 0.08]) })
  // stars
  ;[[0.14, 0.25], [0.2, 0.78], [0.86, 0.72], [0.6, 0.85]].forEach(([a, b]) => {
    const x = W * a, y = H * b, k = u * 0.025
    S.push({ tool: 'pen', pts: [[x - k, y], [x + k, y]] })
    S.push({ tool: 'pen', pts: [[x, y - k], [x, y + k]] })
  })
  return S
}

// after dark: the cracked globe with the haunted tree on it, a moon, bats, a grave, and somebody saying boo
function deadScript(W, H) {
  const S = [], u = H, cx = W * 0.4, cy = H * 0.74, r = u * 0.235
  const pen = (pts) => S.push({ tool: 'pen', dead: true, pts }), paint = (pts) => S.push({ tool: 'paint', dead: true, pts })
  // a curve through a few points, so every line is drawn in one go
  const curve = (pts, n = 26) => new THREE.CatmullRomCurve3(pts.map(([a, b]) => new THREE.Vector3(a, b, 0))).getPoints(n).map((v) => [v.x, v.y])
  const arc = (x, y, a, b, t0, t1, n = 40) => Array.from({ length: n }, (_, i) => { const t = t0 + ((t1 - t0) * i) / (n - 1); return [x + Math.cos(t) * a * (1 + Math.sin(t * 5) * 0.012), y + Math.sin(t) * b] })
  const at = (a, b) => [cx + a * u, cy - r + b * u] // from the foot of the tree
  // the moon first, coloured in
  const mx = W * 0.59, my = H * 0.27
  for (let i = -3; i <= 3; i++) { const y = my + i * u * 0.026, w = Math.sqrt(Math.max(0, 1 - (i / 4) ** 2)) * u * 0.105; paint([[mx - w, y], [mx + w, y - 1]]) }
  pen(arc(mx, my, u * 0.125, u * 0.125, -1, 5.4, 60))
  // globe, open where the roots sit, with its cracks
  pen(arc(cx, cy, r, r, -1.18, Math.PI * 2 - 1.96, 90))
  pen(curve([[cx - r * 0.95, cy - r * 0.1], [cx - r * 0.6, cy + r * 0.08], [cx - r * 0.45, cy - r * 0.2], [cx - r * 0.12, cy], [cx - r * 0.05, cy + r * 0.4]]))
  pen(curve([[cx - r * 0.12, cy], [cx + r * 0.25, cy - r * 0.18], [cx + r * 0.42, cy + r * 0.12], [cx + r * 0.9, cy]]))
  // trunk with roots
  pen(curve([at(-0.15, 0.06), at(-0.09, -0.01), at(-0.055, -0.1), at(-0.05, -0.22), at(-0.09, -0.32)]))
  pen(curve([at(0.15, 0.06), at(0.09, -0.01), at(0.055, -0.1), at(0.045, -0.22), at(0.08, -0.33)]))
  pen(curve([at(-0.05, 0.07), at(-0.025, 0.0), at(0, -0.02), at(0.03, 0.01), at(0.05, 0.07)], 16))
  // limbs: out, over, and hanging
  ;[
    [[-0.09, -0.32], [-0.2, -0.42], [-0.34, -0.37], [-0.41, -0.22]], [[-0.06, -0.26], [-0.18, -0.3], [-0.27, -0.23], [-0.3, -0.11]],
    [[0.08, -0.33], [0.17, -0.42], [0.3, -0.36], [0.35, -0.2]], [[0.055, -0.25], [0.17, -0.28], [0.25, -0.2], [0.27, -0.09]],
    [[-0.05, -0.35], [-0.03, -0.45], [-0.12, -0.47], [-0.17, -0.42]], [[0.03, -0.35], [0.05, -0.45], [0.13, -0.47], [0.17, -0.41]],
    [[-0.27, -0.415], [-0.27, -0.33], [-0.23, -0.29]], [[0.24, -0.4], [0.23, -0.32], [0.2, -0.28]], [[-0.36, -0.34], [-0.45, -0.32], [-0.48, -0.24]], [[0.32, -0.32], [0.4, -0.29], [0.42, -0.2]],
  ].forEach((l) => pen(curve(l.map(([a, b]) => at(a, b)), 18)))
  // its face
  ;[-1, 1].forEach((k) => paint([at(k * 0.012, -0.165), at(k * 0.034, -0.185)]))
  paint([at(-0.03, -0.115), at(-0.012, -0.095), at(0, -0.112), at(0.014, -0.094), at(0.03, -0.117)])
  // bats
  ;[[0.13, 0.25, 1], [0.08, 0.5, 0.7], [0.93, 0.4, 0.75]].forEach(([a, b, k]) => {
    const x = W * a, y = H * b, w = u * 0.075 * k
    pen([[x - w * 1.5, y - w * 0.2], [x - w * 0.8, y - w * 0.65], [x - w * 0.25, y - w * 0.1], [x - w * 0.18, y - w * 0.45], [x, y - w * 0.25], [x + w * 0.18, y - w * 0.45], [x + w * 0.25, y - w * 0.1], [x + w * 0.8, y - w * 0.65], [x + w * 1.5, y - w * 0.2],
      [x + w * 0.95, y - w * 0.12], [x + w * 0.65, y + w * 0.22], [x + w * 0.3, y + w * 0.1], [x, y + w * 0.5], [x - w * 0.3, y + w * 0.1], [x - w * 0.65, y + w * 0.22], [x - w * 0.95, y - w * 0.12], [x - w * 1.5, y - w * 0.2]])
  })
  // a grave
  const gx = W * 0.17, gy = H * 0.86, gw = u * 0.075
  pen([[gx - gw, gy], ...arc(gx, gy - gw * 1.6, gw, gw, Math.PI, Math.PI * 2, 18), [gx + gw, gy]])
  pen([[gx - gw * 1.7, gy + 2], [gx - gw * 0.4, gy - 1], [gx + gw * 1.8, gy + 1]])
  pen([[gx, gy - gw * 2.05], [gx, gy - gw * 0.8]]); pen([[gx - gw * 0.4, gy - gw * 1.6], [gx + gw * 0.4, gy - gw * 1.6]])
  // the ghost
  const hx = W * 0.79, hy = H * 0.66, s = u * 0.13
  pen(curve([[hx - s, hy + s * 1.35], [hx - s * 1.0, hy], [hx - s * 0.55, hy - s * 0.95], [hx, hy - s * 1.15], [hx + s * 0.55, hy - s * 0.95], [hx + s, hy], [hx + s, hy + s * 1.35]], 44))
  pen([[hx + s, hy + s * 1.35], [hx + s * 0.62, hy + s * 1.05], [hx + s * 0.32, hy + s * 1.4], [hx, hy + s * 1.08], [hx - s * 0.32, hy + s * 1.4], [hx - s * 0.62, hy + s * 1.05], [hx - s, hy + s * 1.35]])
  ;[-0.3, 0.34].forEach((k) => paint([[hx + s * k, hy - s * 0.35], [hx + s * k, hy - s * 0.12]]))
  pen(arc(hx + s * 0.02, hy + s * 0.3, s * 0.17, s * 0.22, 0, Math.PI * 2, 18))
  // 'boo!'
  const bx = W * 0.72, by = H * 0.29, q = u * 0.15
  pen([[bx, by - q], [bx - q * 0.05, by + q * 0.28]]); pen(arc(bx + q * 0.24, by, q * 0.27, q * 0.29, -2.7, 2.7, 24))
  ;[0.92, 1.62].forEach((k) => pen(arc(bx + q * k, by, q * 0.28, q * 0.29, -1.4, 5, 26)))
  pen([[bx + q * 2.25, by - q], [bx + q * 2.17, by - q * 0.05]]); pen(arc(bx + q * 2.14, by + q * 0.24, 2.5, 2.5, 0, 6.3, 8))
  paint(curve([[bx - q * 0.2, by + q * 0.62], [bx + q * 0.7, by + q * 0.74], [bx + q * 1.5, by + q * 0.6], [bx + q * 2.3, by + q * 0.7]]))
  return S
}
const scriptFor = (dead) => (dead ? deadScript : doodleScript)

function doodleSegment(x, sk, i) {
  const a = sk.pts[i - 1], b = sk.pts[i], paint = sk.tool === 'paint'
  x.globalCompositeOperation = 'source-over'
  x.globalAlpha = paint ? 0.85 : 1
  x.strokeStyle = sk.dead ? (paint ? '#e07fdc' : '#ece2f4') : paint ? '#d0583c' : '#f3ece0'
  x.lineCap = x.lineJoin = 'round'
  x.lineWidth = paint ? 9 : 2.6 + Math.sin(i * 0.4) * 0.6
  x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke()
}

// the board's own drawing, finished: the stamp's picture until the visitor draws one
export function defaultStampArt(dead = false) {
  const c = document.createElement('canvas')
  c.width = 880; c.height = 385
  const x = c.getContext('2d')
  scriptFor(dead)(c.width, c.height).forEach((sk) => { for (let i = 1; i < sk.pts.length; i++) doodleSegment(x, sk, i) })
  return stampArt(c)
}

// the drawing as stamp art: cropped to its ink and thickened, so it still reads at stamp size
function stampArt(c) {
  const k = 200 / c.width, w = 200, h = Math.max(1, Math.round(c.height * k))
  const s = document.createElement('canvas')
  s.width = w; s.height = h
  const sx = s.getContext('2d', { willReadFrequently: true })
  sx.drawImage(c, 0, 0, w, h)
  const d = sx.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  if (x1 < 0) return null // nothing left on the board
  // a lone dot should not be blown up to fill the stamp
  const pw = Math.max(x1 - x0 + 7, 50), ph = Math.max(y1 - y0 + 7, 30)
  const o = document.createElement('canvas'), z = 600 / Math.max(pw, ph)
  o.width = pw * z; o.height = ph * z
  const ox = o.getContext('2d')
  const cx = (x0 + x1 + 1) / 2 - pw / 2, cy = (y0 + y1 + 1) / 2 - ph / 2
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    ox.drawImage(c, -cx * z + Math.cos(a) * 3, -cy * z + Math.sin(a) * 3, w * z, h * z)
  }
  return o.toDataURL('image/png')
}

export function Artboard({ dead = false }) {
  const cv = useRef()
  const [toolId, setTool] = useState('pen')
  const tools = TOOLS.map((t) => ({ ...t, color: (dead && DEAD_INK[t.id]) || t.color }))
  const tool = tools.find((t) => t.id === toolId)
  const deadRef = useRef(dead)
  const [tc, setTc] = useState('00:00:00:00')
  const st = useRef({ down: false, last: null, w: 6, t0: 0, touched: false, auto: false })
  const pen = useRef()
  const replay = useRef(() => {}), swap = useRef(() => {})

  useEffect(() => { if (deadRef.current !== dead) { deadRef.current = dead; swap.current() } }, [dead])

  // when the board comes into view untouched, it draws something by itself
  useEffect(() => {
    const c = cv.current
    let raf, played = false
    // another world, another drawing; unless the visitor has made this board their own
    swap.current = () => { if (played && !st.current.touched) play() }
    const play = () => {
      cancelAnimationFrame(raf)
      const r = c.getBoundingClientRect()
      const script = scriptFor(deadRef.current)(r.width, r.height)
      const x = c.getContext('2d')
      x.clearRect(0, 0, r.width, r.height)
      let si = 0, pi = 1
      st.current.auto = true
      st.current.t0 = performance.now()
      const step = () => {
        if (st.current.touched) { st.current.auto = false; pen.current && (pen.current.style.opacity = 0); return }
        for (let n = 0; n < (deadRef.current ? 7 : 3) && si < script.length; n++) {
          const sk = script[si]
          const b = sk.pts[pi]
          doodleSegment(x, sk, pi)
          if (pen.current) { pen.current.style.opacity = 1; pen.current.style.transform = `translate(${b[0]}px, ${b[1]}px)` }
          pi++
          if (pi >= sk.pts.length) { si++; pi = 1; break }
        }
        if (si < script.length) raf = requestAnimationFrame(step)
        else {
          st.current.auto = false
          // nothing to hand over: this same drawing is already the stamp's default picture
          pen.current && (pen.current.style.opacity = 0)
        }
      }
      raf = requestAnimationFrame(step)
    }
    replay.current = () => { played = true; st.current.touched = false; play() }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !played && !st.current.touched) { played = true; setTimeout(play, 400) }
    }, { threshold: 0.5 })
    io.observe(c)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [])

  useEffect(() => {
    const c = cv.current
    const fit = () => {
      const r = c.getBoundingClientRect()
      const dpr = Math.min(2, devicePixelRatio)
      const old = document.createElement('canvas')
      old.width = c.width
      old.height = c.height
      old.getContext('2d').drawImage(c, 0, 0)
      c.width = r.width * dpr
      c.height = r.height * dpr
      const x = c.getContext('2d')
      x.drawImage(old, 0, 0, c.width, c.height)
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(c)
    let id = setInterval(() => {
      if (!st.current.t0) return
      const ms = performance.now() - st.current.t0
      const f = Math.floor((ms / 1000) * 24) % 24, sec = Math.floor(ms / 1000)
      setTc(`00:${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}:${String(f).padStart(2, '0')}`)
    }, 1000 / 24)
    return () => { ro.disconnect(); clearInterval(id) }
  }, [])

  const pos = (e) => {
    const r = cv.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }
  }
  const down = (e) => {
    st.current.touched = true
    cv.current.setPointerCapture(e.pointerId)
    st.current.down = true
    st.current.last = pos(e)
    if (!st.current.t0) st.current.t0 = performance.now()
  }
  const move = (e) => {
    const s = st.current
    if (!s.down) return
    const p = pos(e)
    const x = cv.current.getContext('2d')
    const dist = Math.hypot(p.x - s.last.x, p.y - s.last.y)
    const speed = dist / Math.max(1, p.t - s.last.t)
    // faster strokes go thinner, like a pressure pen
    const target = tool.id === 'eraser' ? 34 : tool.id === 'paint' ? Math.max(6, 26 - speed * 9) : Math.max(1.2, 7 - speed * 3)
    s.w += (target - s.w) * 0.35
    x.globalCompositeOperation = tool.id === 'eraser' ? 'destination-out' : 'source-over'
    x.strokeStyle = tool.color || '#000'
    x.globalAlpha = tool.id === 'paint' ? 0.85 : 1
    x.lineCap = x.lineJoin = 'round'
    x.lineWidth = s.w
    x.beginPath()
    x.moveTo(s.last.x, s.last.y)
    x.lineTo(p.x, p.y)
    x.stroke()
    s.last = p
  }
  const up = () => {
    if (!st.current.down) return
    st.current.down = false
    // hand the drawing to the envelope stamp
    dispatchEvent(new CustomEvent('plgk:doodle', { detail: stampArt(cv.current) }))
  }
  const clear = () => {
    const c = cv.current
    st.current.touched = true // stops the demo if it is still drawing
    c.getContext('2d').clearRect(0, 0, c.width, c.height)
    st.current.t0 = 0
    setTc('00:00:00:00')
    dispatchEvent(new CustomEvent('plgk:doodle', { detail: null }))
  }

  // back to the board's own drawing, which is also the stamp's default picture
  const reset = () => { clear(); replay.current() }

  return (
    <div className="art">
      <div className="art__tools mono">
        <span>Design your stamp</span>
        <p className="art__note">{dead ? 'Summon anything. It haunts the stamp on the letter you get at the end.' : 'Doodle anything. It becomes the stamp on the letter you get at the end.'}</p>
        {tools.map((t) => (
          <button key={t.id} className={tool.id === t.id ? 'is-on' : ''} onClick={() => setTool(t.id)} style={{ '--c': t.color || 'var(--muted)' }}>
            <b>{t.key}</b>{t.label}
          </button>
        ))}
        <div className="art__acts">
          <button onClick={clear}>Clear</button>
          <button onClick={reset}>Reset</button>
        </div>
      </div>
      <div className="art__board">
        <div className="art__hud mono">
          <span>{dead ? 'Ouija 1 · 1313 × 666 · RIP' : 'Artboard 1 · 1920 × 1080 · RGB'}</span>
          <span>{tc}</span>
        </div>
        <i className="art__pen" ref={pen} aria-hidden />
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-cursor="Draw" />
        <span className="art__hint mono">Drag to draw · faster strokes go thinner</span>
      </div>
    </div>
  )
}

// ---------- Featured worlds: the jesperlandberg wave ribbon, in the planet's own scene.
// The ribbon bulges out at its centre, wrapping round the front of the planet; the ends fall back.
const WW = 4.3, WH = 3.0, WSTEP = 4.5
const waveVS = `
uniform float uOff, uA, uK, uDip, uW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  float X = p.x + uOff;
  p.x = X;
  float bulge = exp(-X * X / (uW * uW));
  // the ripple fades out at the centre, so the bulge peaks right over the planet
  p.z = -uA * sin(X * uK) * (1.0 - bulge) - uDip * bulge;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`
const waveFS = `
uniform sampler2D map; uniform float uO;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb, c.a * uO);
  #include <colorspace_fragment>
}`
export function ReelOrbit() {
  const group = useRef()
  const { camera, gl, pointer } = useThree()
  const hov = useRef(-1)
  const geo = useMemo(() => new THREE.PlaneGeometry(WW, WH, 48, 1), [])
  const mats = useMemo(() => projects.map((p, k) => new THREE.ShaderMaterial({
    uniforms: { map: { value: cardTexture(p, k) }, uOff: { value: 0 }, uA: { value: 0.7 }, uK: { value: Math.PI / WSTEP }, uDip: { value: -4.6 }, uW: { value: 6 }, uO: { value: 1 } },
    vertexShader: waveVS, fragmentShader: waveFS, transparent: true, side: THREE.DoubleSide,
  })), [])
  const cur = useRef(-3), vel = useRef(0)
  useFrame((_, dt) => {
    const r = state.reel
    const g = group.current
    const a = r ? r.a : 0
    g.visible = a > 0.01
    if (!g.visible) { cur.current = -3; if (hov.current !== -1) { hov.current = -1; document.body.style.cursor = '' } return }
    const prev = cur.current
    cur.current += (r.cur - prev) * (1 - Math.pow(0.004, dt))
    vel.current += ((cur.current - prev) / Math.max(dt, 1e-3) - vel.current) * 0.08
    // face the camera, centred on the planet
    g.quaternion.copy(camera.quaternion)
    // which card is under the cursor, and where on it (screen based, the shader moves the cards)
    const fk = cur.current + pointer.x * 1.6
    const hk = a > 0.5 && Math.abs(pointer.y) < 0.62 ? Math.round(fk) : -1
    if (hk !== hov.current) { hov.current = hk; document.body.style.cursor = hk >= 0 && projects[hk] ? 'pointer' : '' }
    mats.forEach((m, k) => {
      const off = (k - cur.current) * WSTEP
      m.uniforms.uOff.value = off
      m.uniforms.uA.value = 0.7 + Math.min(0.8, Math.abs(vel.current) * 0.25)
      m.uniforms.uO.value = a * clamp01(4.2 - Math.abs(k - cur.current))
      g.children[k] && (g.children[k].visible = Math.abs(k - cur.current) < 4.2)
    })
  })
  useEffect(() => {
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
    const click = (e) => {
      if (!state.reel || state.reel.a < 0.5) return
      const b = gl.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      // the shader moves the cards, so pick by screen x instead of the mesh
      const k = Math.round(state.reel.cur + ndc.x * 1.6)
      if (projects[k]) dispatchEvent(new CustomEvent('plgk:open', { detail: projects[k].id }))
    }
    addEventListener('click', click)
    return () => { removeEventListener('click', click); mats.forEach((m) => { m.uniforms.map.value.dispose(); m.dispose() }); geo.dispose() }
  }, [camera, gl, geo, mats])
  return (
    <group ref={group}>
      {mats.map((m, k) => <mesh key={k} geometry={geo} material={m} frustumCulled={false} renderOrder={3} />)}
    </group>
  )
}
const clamp01 = (v) => Math.min(1, Math.max(0, v))
