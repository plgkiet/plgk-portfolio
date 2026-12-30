import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { platforms } from '../data/projects.js'
import { state } from '../state.js'
import { GLYPHS } from '../notes.js'

/*
  Shipping at scale: a music box comes round, opens, and plays as you scroll, while the systems roll by like the
  credits of a film (after arcmarumo.com/profile) and part round it, as wide as it is turned at that moment. The plate
  on it carries the one in the middle. Wind it up and it plays by itself, and can be heard.
*/
const FOV = 24, FAR = 16, TURN = 13 // s for the drum to go round when wound
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x) }
const two = (n) => String(n).padStart(2, '0')

export default function MusicBox({ theme }) {
  const host = useRef(), view = useRef(), rows = useRef([]), air = useRef(), rig = useRef(null), sound = useRef(null)
  const [near, setNear] = useState(false)
  const [cur, setCur] = useState(0)
  const [wound, setWound] = useState(false)
  const winding = useRef(false), now = useRef(0)
  winding.current = wound
  const rest = useRef(null) // where on the way down it was told to rest
  now.current = cur

  const wind = async () => {
    if (wound) { rest.current = scrollY; setWound(false); setTimeout(() => !winding.current && sound.current?.hush(), 1600); return }
    rest.current = null
    setWound(true)
    sound.current ||= (await import('../pianoSound.js')).createSound() // it needs the click
  }
  useEffect(() => () => sound.current?.close(), [])

  // the box itself, built on the way down to it
  useEffect(() => {
    if (!near) return
    let gone = false, gl, box, env
    const build = async () => {
      const { createBox, room } = await import('../musicbox.js')
      await Promise.all(["400 30px 'Special Elite'", "italic 400 120px 'Instrument Serif'", "400 120px 'Jacquard 24'"].map((f) => document.fonts.load(f))).catch(() => {})
      if (gone) return
      gl = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      gl.setPixelRatio(Math.min(1.75, devicePixelRatio))
      gl.toneMapping = THREE.ACESFilmicToneMapping
      gl.shadowMap.enabled = true
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 1, 60), turn = new THREE.Group()
      box = createBox(theme, platforms.map((q) => q.name)); env = room(gl)
      scene.environment = env.texture
      scene.environmentIntensity = theme === 'dead' ? 0.34 : 0.3
      cam.position.z = FAR
      turn.add(box.root); scene.add(turn, box.lights)
      view.current.append(gl.domElement)
      const p = platforms[now.current]
      box.engrave(now.current, p.name, p.stack)
      const fit = () => { const { clientWidth: w, clientHeight: h } = view.current; cam.aspect = w / h; cam.updateProjectionMatrix(); gl.setSize(w, h) }
      fit(); addEventListener('resize', fit)
      rig.current = { gl, scene, cam, turn, box, off: () => removeEventListener('resize', fit) }
      box.update(0, 0.016, 0, 1)
      gl.render(scene, cam) // the first picture takes longest: get it over with while the box is still far below
    }
    build()
    return () => { gone = true; rig.current?.off(); rig.current = null; box?.dispose(); env?.dispose(); if (gl) { gl.dispose(); gl.forceContextLoss(); gl.domElement.remove() } }
  }, [near, theme])
  useEffect(() => { const p = platforms[cur]; rig.current?.box.engrave(cur, p.name, p.stack) }, [cur])

  useEffect(() => {
    const el = host.current, still = matchMedia('(prefers-reduced-motion: reduce)').matches, v = new THREE.Vector3()
    let raf = 0, last = 0, yaw = 0, ajar = 0, played = 0, pace = 0, sink = 0, turned = 0, seen = false, was = -1, fresh = true
    const wide = { l: 0, r: 0, t: 0, b: 0 }
    const note = (x, y) => { // one leaves the box for each that is heard
      const n = document.createElement('i')
      n.innerHTML = `<svg viewBox="0 0 24 24"><path d="${GLYPHS[Math.random() < 0.5 ? 0 : 1]}"/></svg>`
      n.style.cssText = `left:${x}px;top:${y}px;--x:${(Math.random() - 0.5) * 220}px;--r:${(Math.random() - 0.5) * 70}deg`
      n.onanimationend = () => n.remove()
      air.current.append(n)
    }
    const frame = (ms) => {
      raf = seen ? requestAnimationFrame(frame) : 0
      const dt = Math.min(0.1, (ms - last) / 1000 || 0.016), t = ms / 1000
      last = ms
      const r = el.getBoundingClientRect(), W = el.clientWidth, H = view.current.clientHeight, phone = W < 761
      const p = clamp(-r.top / (r.height - H)), ease = (k) => (still || fresh ? 1 : 1 - Math.pow(k, dt))

      // it comes round once, closed, then opens
      const wantYaw = -0.5 - (1 - smooth(p, 0, 0.26)) * 4.4 + smooth(p, 0.26, 1) * 0.95 + (still ? 0 : state.pointer.x * 0.14)
      yaw += (wantYaw - yaw) * ease(0.02)
      // told to rest, it runs down and lets its lid sink; it opens again once you go on
      if (rest.current != null && Math.abs(scrollY - rest.current) > H * 0.3) rest.current = null
      const resting = rest.current != null, wantOpen = winding.current ? 1 : resting ? 0 : smooth(p, 0.16, 0.3)
      pace += ((winding.current ? 1 : 0) - pace) * ease(resting ? 0.22 : 0.1)
      sink += ((resting && pace < 0.35 ? 1 : 0) - sink) * ease(0.1)
      ajar += (wantOpen - ajar) * (resting ? ease(0.32) * sink : ease(0.04))
      played += (dt * pace) / TURN
      turned += (p * 1.6 - turned) * ease(0.02)

      const cy = H * (phone ? 0.315 : 0.52)
      const u = (phone ? Math.min((H * 0.3) / 3.7, (W * 0.74) / 4.2) : Math.min((H * 0.56) / 3.7, (W * 0.34) / 4.2)) * (0.5 + 0.5 * smooth(p, 0, 0.3))
      const px = H / (2 * FAR * Math.tan((FOV * Math.PI) / 360)) // pixels to a unit, at the box
      const g = rig.current
      if (g) {
        const k = u / px, tilt = 0.6 + (still ? 0 : state.pointer.y * -0.05)
        g.turn.scale.setScalar(k)
        g.turn.rotation.set(tilt, yaw, 0, 'XYZ')
        g.box.root.position.y = -0.85 - ajar * 0.55
        g.turn.position.y = (H / 2 - cy) / px + (still ? 0 : Math.sin(t * 0.7) * 0.05)
        g.box.update(t, dt, turned + played, ajar, (midi, ruined) => {
          if (pace < 0.12 || !sound.current) return
          sound.current.play(midi + 12, 0.55, theme === 'dead', ruined)
          if (!still) note(W / 2 + (Math.random() - 0.5) * u * 1.4, cy)
        }, now.current)
        g.scene.updateMatrixWorld()
        let l = 0, rr = 0, top = 1e9, bot = -1e9
        const see = (c, m) => { v.copy(c).applyMatrix4(m).project(g.cam); const x = (v.x * W) / 2, y = ((1 - v.y) / 2) * H; l = Math.max(l, -x); rr = Math.max(rr, x); top = Math.min(top, y); bot = Math.max(bot, y) }
        g.box.body.forEach((c) => see(c, g.box.root.matrixWorld)); g.box.cover.forEach((c) => see(c, g.box.lid.matrixWorld))
        Object.assign(wide, { l, r: rr, t: top, b: bot })
        g.gl.render(g.scene, g.cam)
      } else Object.assign(wide, { l: u * 2, r: u * 2, t: cy - u * 1.6, b: cy + u * 1.6 })

      // the credits
      const gap = Math.max(phone ? 96 : 84, H * (phone ? 0.135 : 0.155)), n = platforms.length, mid = phone ? H * 0.72 : H * 0.52
      const from = H * 0.94, to = H * (phone ? 0.62 : 0.17) - (n - 1) * gap
      let best = 0, by = 1e9
      rows.current.forEach((li, i) => {
        const y = from + (to - from) * p + i * gap, [L, R] = li.children
        li.style.transform = `translate3d(0, ${y}px, 0)`
        if (phone) L.style.transform = R.style.transform = ''
        else {
          const c = (wide.t + wide.b) / 2, half = (wide.b - wide.t) / 2
          const part = (v, w) => 30 + (w + 8) * (1 - smooth(Math.abs(v - c) - half, 0, half * 0.75))
          const lean = (w) => clamp((part(y + 10, w) - part(y - 10, w)) / 20, -1, 1) * 0.16 // each line leans the way it is being pushed
          L.style.transform = `translate3d(${-part(y, wide.l)}px, 0, 0) rotate(${lean(wide.l)}rad)`
          R.style.transform = `translate3d(${part(y, wide.r)}px, 0, 0) rotate(${-lean(wide.r)}rad)`
        }
        const f = Math.abs(y - mid)
        if (f < by) { by = f; best = i }
      })
      if (best !== was) { was = best; setCur(best) }
      fresh = false
    }
    const a = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); a.disconnect() } }, { rootMargin: '200% 0px' })
    const b = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      if (seen && !raf) { last = performance.now(); fresh = true; raf = requestAnimationFrame(frame) }
      if (!seen) { setWound(false); rest.current = null; sound.current?.hush() }
    })
    a.observe(el); b.observe(el)
    return () => { cancelAnimationFrame(raf); a.disconnect(); b.disconnect() }
  }, [theme])

  return (
    <div className="mbox" ref={host}>
      <div className="mbox__stage">
        <ol className="mbox__roll">
          {platforms.map((p, i) => (
            <li key={p.name} ref={(e) => { rows.current[i] = e }} className={i === cur ? 'is-on' : ''}>
              <b>{p.name}</b>
              <span>{p.note}<small className="mono">{p.stack}</small></span>
            </li>
          ))}
        </ol>
        <div className="mbox__view" ref={view} aria-hidden />
        <div className="mbox__air" ref={air} aria-hidden />
        <button className="mbox__hit" onClick={wind} data-cursor={wound ? 'Stop' : 'Wind it'} tabIndex={-1} aria-hidden />
        <div className="mbox__hud mono">
          <button onClick={wind} aria-pressed={wound}>[ {wound ? 'Let it rest' : 'Wind it up'} ]</button>
          <span>{two(cur + 1)} / {two(platforms.length)}</span>
        </div>
      </div>
    </div>
  )
}
