import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { projects } from '../data/projects.js'

// Project cards on a 3D helix (after huyml.co / the "Sphere" view on bleibtgleich.dev).
// Drag to spin, the section's scroll also turns it, click a card to open it.

const W = 2.0
const H = 1.375

function cardTexture(p, i) {
  const c = document.createElement('canvas')
  c.width = 800
  c.height = 550
  const g = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const paint = (img) => {
    g.fillStyle = '#17150f'
    g.fillRect(0, 0, 800, 550)
    if (img) {
      const s = Math.max(800 / img.width, 550 / img.height)
      g.drawImage(img, (800 - img.width * s) / 2, (550 - img.height * s) / 2, img.width * s, img.height * s)
      g.fillStyle = 'rgba(14,13,11,0.25)'
      g.fillRect(0, 0, 800, 550)
    } else {
      const grd = g.createRadialGradient(240, 180, 10, 240, 180, 520)
      grd.addColorStop(0, p.accent + 'cc')
      grd.addColorStop(1, 'transparent')
      g.fillStyle = grd
      g.fillRect(0, 0, 800, 550)
      g.strokeStyle = p.accent + '40'
      for (let x = 0; x < 800; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 550); g.stroke() }
      for (let y = 0; y < 550; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(800, y); g.stroke() }
      g.fillStyle = p.accent
      g.font = '800 220px Archivo, sans-serif'
      g.fillText(String(i + 1).padStart(2, '0'), 36, 230)
    }
    g.fillStyle = '#0e0d0b'
    g.fillRect(0, 470, 800, 80)
    g.fillStyle = p.accent
    g.font = '700 38px Archivo, sans-serif'
    g.fillText(p.title.toUpperCase(), 28, 523)
    g.font = '500 20px "JetBrains Mono", monospace'
    g.textAlign = 'right'
    g.fillText(`${p.kind.toUpperCase()} · ${p.year}`, 772, 520)
    g.textAlign = 'left'
    g.strokeStyle = p.accent
    g.lineWidth = 6
    g.strokeRect(3, 3, 794, 544)
    tex.needsUpdate = true
  }
  paint(null)
  if (p.image) {
    const img = new Image()
    img.onload = () => paint(img)
    img.src = p.image
  } else {
    document.fonts?.ready.then(() => paint(null))
  }
  return tex
}

const cardVert = /* glsl */ `
  uniform float uBend;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    p.z -= (p.x * p.x) * uBend; // slight curve so cards hug the helix
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const cardFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHover;
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    vec2 uv = vUv;
    if (!gl_FrontFacing) uv.x = 1.0 - uv.x; // keep text readable on the far side
    vec2 c = uv - 0.5;
    uv = 0.5 + c * (1.0 - uHover * 0.06); // zoom in on hover
    vec4 t = texture2D(uMap, uv);
    float shade = mix(0.55, 1.0, uHover) * (gl_FrontFacing ? 1.0 : 0.6);
    gl_FragColor = vec4(t.rgb * shade, t.a * uFade);
    #include <colorspace_fragment>
  }
`

function Card({ p, i, onOpen, hovered, setHovered }) {
  const ref = useRef()
  const mat = useRef()
  const tex = useMemo(() => cardTexture(p, i), [p, i])
  const wp = useMemo(() => new THREE.Vector3(), [])
  const uniforms = useMemo(() => ({ uMap: { value: tex }, uHover: { value: 0 }, uFade: { value: 1 }, uBend: { value: 0.12 } }), [tex])
  useFrame((_, dt) => {
    const u = mat.current.uniforms
    u.uHover.value += ((hovered === i ? 1 : 0) - u.uHover.value) * (1 - Math.pow(0.001, dt))
    const s = 1 + u.uHover.value * 0.12
    ref.current.scale.set(s, s, s)
    ref.current.getWorldPosition(wp)
    u.uFade.value = THREE.MathUtils.lerp(0.12, 1, THREE.MathUtils.smoothstep(wp.z, -3, 2.5))
  })
  return (
    <mesh
      ref={ref}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(i) }}
      onPointerOut={() => setHovered((h) => (h === i ? null : h))}
      onClick={(e) => { e.stopPropagation(); if (!e.delta || e.delta < 6) onOpen(p) }}
    >
      <planeGeometry args={[W, H, 24, 1]} />
      <shaderMaterial ref={mat} uniforms={uniforms} vertexShader={cardVert} fragmentShader={cardFrag} side={THREE.DoubleSide} transparent />
    </mesh>
  )
}

function Helix({ onOpen, hovered, setHovered, drag, host }) {
  const group = useRef()
  const N = projects.length
  const R = 3.4
  const STEP = (Math.PI * 2) / 6.2
  const RISE = 0.8
  const focus = useRef(0)
  useFrame((st, dt) => {
    // Screw motion: scroll (while the section is pinned) and drag move a "focus" index;
    // the focused card always sits front-centre.
    const el = host.current
    let sp = 0
    if (el) {
      const r = el.getBoundingClientRect()
      sp = THREE.MathUtils.clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1)
    }
    drag.current.vel *= Math.pow(0.03, dt)
    if (!drag.current.down) drag.current.angle += drag.current.vel * dt
    const target = THREE.MathUtils.clamp(sp * (N - 1) - drag.current.angle, -0.4, N - 0.6)
    focus.current += (target - focus.current) * (1 - Math.pow(0.004, dt))
    group.current.rotation.y = -focus.current * STEP
    group.current.position.y = focus.current * RISE
    st.camera.position.z = innerWidth < 760 ? 13 : 10.5
    st.camera.position.x = st.pointer.x * 0.4
    st.camera.position.y = st.pointer.y * 0.3
    st.camera.lookAt(0, 0, 0)
  })
  return (
    <group ref={group} rotation-x={0.08}>
      {projects.map((p, i) => {
        const a = i * STEP
        return (
          <group key={p.id} position={[Math.sin(a) * R, -i * RISE, Math.cos(a) * R]} rotation-y={a}>
            <Card p={p} i={i} onOpen={onOpen} hovered={hovered} setHovered={setHovered} />
          </group>
        )
      })}
      {/* spine */}
      <mesh>
        <cylinderGeometry args={[0.004, 0.004, N * RISE + 2, 6]} />
        <meshBasicMaterial color="#dfd2b6" transparent opacity={0.35} />
      </mesh>
    </group>
  )
}

export default function WorkOrbit({ onOpen }) {
  const host = useRef()
  const drag = useRef({ angle: 0, vel: 0, down: false, x: 0, t: 0 })
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    const el = host.current
    const down = (e) => { drag.current.down = true; drag.current.x = e.clientX; drag.current.t = performance.now() }
    const move = (e) => {
      if (!drag.current.down) return
      const now = performance.now()
      const dx = e.clientX - drag.current.x
      const dtm = Math.max(1, now - drag.current.t)
      drag.current.angle += dx * 0.004
      drag.current.vel = (dx * 0.004 * 1000) / dtm
      drag.current.x = e.clientX
      drag.current.t = now
    }
    const up = () => { drag.current.down = false }
    el.addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    return () => { el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
  }, [])

  const hp = hovered != null ? projects[hovered] : null
  return (
    <div className="orbit" ref={host} data-cursor="Drag">
      <div className="orbit__sticky">
        <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 10.5], fov: 38 }} gl={{ antialias: true, alpha: true }}>
          <Helix onOpen={onOpen} hovered={hovered} setHovered={setHovered} drag={drag} host={host} />
        </Canvas>
        <div className="orbit__hud mono">
          <span>[ DRAG / SCROLL TO ORBIT ]</span>
          <span style={{ color: hp?.accent }}>{hp ? `${String(hovered + 1).padStart(2, '0')} — ${hp.title}` : `${String(projects.length).padStart(2, '0')} PROJECTS`}</span>
        </div>
      </div>
    </div>
  )
}
