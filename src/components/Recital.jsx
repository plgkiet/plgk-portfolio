import { useEffect, useRef, useState } from 'react'
import { state } from '../state.js'
import { GLYPHS } from '../notes.js'

/*
  An interlude after the archive: the messenger has pulled over beside a grand piano (src/piano.js, src/roadside.js).
  The dark after the archive is the top of one black key; scrolling backs away from it to the keyboard, to the messenger playing, then to the whole
  rock they are drifting on. From there it is one move down: the rock leaves by the top as the planet comes up. Click, drag or type to play; or let it play by itself. Every note leaves the keys
  as a glyph; in the dead world it snaps and falls, like the ones on the record in the loader.
*/
const TYPED = 'awsedftgyhujkolp' // one octave and a bit from middle C, laid out like the keys
// two short phrases of our own: [beat, key]
const broken = (chords, up) => chords.flatMap((c, i) => c.map((m, j) => [i * up.length + up[j], m]))
const SONGS = {
  live: { beat: 0.25, notes: [...broken([[41, 48, 57, 60, 64, 67, 72, 67], [43, 50, 59, 62, 67, 71, 74, 71], [40, 47, 55, 59, 64, 67, 71, 67], [45, 52, 60, 64, 69, 72, 76, 72]], [0, 1, 2, 3, 4, 5, 6, 7]), [32, 41], [32, 53], [33, 60], [34, 64], [35, 69], [36, 72], [38, 76], [40, 36], [40, 48], [40.3, 55], [40.6, 64], [40.9, 67], [41.2, 72]] },
  dead: { beat: 0.36, notes: [...broken([[45, 52, 57, 60, 64, 63], [44, 51, 56, 59, 63, 62], [43, 50, 55, 58, 62, 61], [41, 48, 53, 56, 60, 59]], [0, 1, 2, 3, 4, 5]), [24, 40], [24, 47], [25, 52], [26, 56], [27, 59], [29, 33], [29, 45], [30, 52], [31, 60], [31.5, 63]] },
}

const ramp = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)))

export default function Recital({ dead }) {
  const sec = useRef(), stage = useRef(), notes = useRef(), song = useRef(() => {})
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const el = stage.current, root = sec.current, still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let piano, sound, step = 0, wait = 0, raf = 0, gone = false, loading = false, seen = false, last = 0, light = 0, lift = 0, held = null, deep = 1, near = 1, out = 0, hands = 0
    let timers = []
    const mouse = { x: 0, y: 0 }
    const load = async () => {
      if (loading || gone) return
      loading = true
      const theme = state.theme
      try {
        if (theme === 'dead') await document.fonts.load("50px 'Jacquard 24'").catch(() => {})
        const { createPiano } = await import('../piano.js')
        if (gone) return
        const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true')
        el.prepend(cv)
        const p = createPiano(cv, theme === 'dead')
        p.cv = cv
        await p.compile()
        if (gone) { p.dispose(); cv.remove(); return }
        piano = p
      } catch (e) {
        console.warn('piano unavailable', e)
        root.hidden = true
        return
      }
      loading = false
    }
    const spark = (k) => {
      const [x, y] = piano.where(k), s = document.createElement('span'), size = 26 + Math.random() * 18, side = Math.random() * 2 - 1
      const glyph = `<svg viewBox="0 0 24 24"><path d="${GLYPHS[(Math.random() * 2) | 0]}"/></svg>`
      s.className = `vinyl__note ${piano.dead ? 'is-dead' : ''}`
      s.style.cssText = `left:${x}px;top:${y}px;--x:${side * 9}vmin;--y:${-(piano.dead ? 14 : 24) - Math.random() * 12}vmin;--r:${side * 22}deg;--s:${size}px;--t:0s`
      s.innerHTML = `<i>${glyph}</i>`.repeat(piano.dead ? 2 : 1)
      notes.current.append(s)
      timers.push(setTimeout(() => s.remove(), 2400))
      if (notes.current.childElementCount > 40) notes.current.firstChild.remove()
    }
    const strike = async (midi, vel = 0.7, hold) => {
      if (!piano || light < 0.2) return
      const k = piano.press(midi, hold)
      if (!k) return
      if (!still) spark(k)
      try {
        sound ||= (await import('../pianoSound.js')).createSound()
        if (gone) sound.close(); else sound.play(midi, vel, piano.dead, k.ruin > 0)
      } catch { /* no audio here: it still moves */ }
    }
    let tune = []
    const stop = () => { tune.forEach(clearTimeout); tune = []; setPlaying(false) }
    song.current = () => {
      if (tune.length) return stop()
      if (!piano) return
      const { beat, notes: list } = SONGS[state.theme]
      setPlaying(true)
      list.forEach(([b, m]) => tune.push(setTimeout(() => strike(m, 0.5 + Math.random() * 0.2, 0.3), b * beat * 1000 + Math.random() * 18)))
      tune.push(setTimeout(stop, (Math.max(...list.map((n) => n[0])) * beat + 2) * 1000))
    }
    const frame = (ms) => {
      raf = seen ? requestAnimationFrame(frame) : 0
      const dt = Math.min(0.1, (ms - last) / 1000 || 0.016); last = ms
      const r = root.getBoundingClientRect(), vh = innerHeight, p = -r.top / Math.max(1, r.height - vh) // 0: pinned .. 1: leaves
      const left = r.bottom / vh // 1: The Sketches are at the bottom edge .. 0: they have the screen
      state.recital = p > 0 && left > 0 ? { t: 1 - Math.min(1, left / 1.25) } : null // it rises as fast as the page scrolls
      if (!piano) return
      if (piano.dead !== (state.theme === 'dead')) { // lights out, change pianos, lights up
        light = Math.max(0, light - dt * 2.4)
        if (light === 0) { stop(); piano.dispose(); piano.cv.remove(); piano = null; lift = 0; load(); return }
      } else {
        const on = r.top < vh * 0.6 ? 1 : 0 // nothing to see yet but the key
        light += Math.sign(on - light) * Math.min(Math.abs(on - light), dt * 1.6)
        const up = light > 0.35 ? 1 : 0
        lift += Math.sign(up - lift) * Math.min(Math.abs(up - lift), dt * 0.42)
      }
      if (still) { light = 1; lift = 1 }
      // unless you play, the messenger plays to himself, too softly to hear
      if (piano && !still && !tune.length && light > 0.5 && deep < 0.2 && out < 0.5 && ms - hands > 5000 && (wait -= dt) < 0) {
        const { beat, notes: list } = SONGS[state.theme], n = list.length, i = step++ % n, k = piano.press(list[i][1], 0.24)
        wait = Math.max(0, ((list[i + 1]?.[0] ?? list[i][0] + 6) - list[i][0]) * beat)
        if (k && i % 3 === 0) spark(k)
      }
      const ease = still ? 1 : 1 - Math.pow(0.004, dt)
      deep += (1 - ramp(p, 0, 0.3) - deep) * ease
      near += (1 - ramp(p, 0.38, 0.56) - near) * ease
      out += (ramp(p, 0.64, 0.93) - out) * ease
      if (p >= 1 || out > 0.999) out = ramp(p, 0.64, 0.93)
      if (deep < 0.001) deep = 0
      if (out < 0.001) out = 0
      const fade = 1 - ramp(out, 0.4, 0.9) // the night behind gives way to the page's own
      root.style.setProperty('--deep', deep.toFixed(3)); root.style.setProperty('--near', near.toFixed(3)); root.style.setProperty('--light', light.toFixed(3)); root.style.setProperty('--out', out.toFixed(3)); root.style.setProperty('--fade', fade.toFixed(3))
      el.classList.toggle('is-out', out > 0.3 || deep > 0.35)
      if (out > 0.3) { if (tune.length) stop() }
      piano?.draw(still ? 0 : ms / 1000, dt, { light: light * light * (3 - 2 * light), lift: lift * lift * (3 - 2 * lift), deep, near, out }, still ? 0 : mouse.x, still ? 0 : mouse.y)
    }
    const spot = (e) => { const b = el.getBoundingClientRect(); mouse.x = ((e.clientX - b.left) / b.width) * 2 - 1; mouse.y = 1 - ((e.clientY - b.top) / b.height) * 2 }
    const touch = (e) => { const k = out < 0.2 && deep < 0.3 && piano?.pick(mouse.x, mouse.y); if (k && k !== held) { hands = performance.now(); strike(k.midi, 0.75) } if (k || !e.buttons) held = k }
    const down = (e) => { if (e.target.closest('button')) return; spot(e); held = null; touch(e) }
    const move = (e) => {
      spot(e)
      if (e.buttons === 1) touch(e)
      else { held = null; if (piano) el.classList.toggle('is-key', out < 0.2 && deep < 0.3 && !!piano.pick(mouse.x, mouse.y)) }
    }
    const type = (e) => {
      if (!seen || light < 0.5 || deep > 0.3 || out > 0.2 || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, [contenteditable]')) return
      const r = root.getBoundingClientRect(), i = TYPED.indexOf(e.key.toLowerCase())
      if (i < 0 || e.key.length > 1 || r.top > innerHeight * 0.4 || r.bottom < innerHeight * 0.6) return
      e.stopPropagation() // the messenger drives on some of these
      if (!e.repeat) { hands = performance.now(); strike(60 + i, 0.75) }
    }
    const ahead = new IntersectionObserver(([e]) => { if (e.isIntersecting && state.intro) { load(); ahead.disconnect() } }, { rootMargin: '100% 0px' })
    const vis = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      if (seen) { load0(); if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame) } } else { stop(); sound?.hush(); state.recital = null }
    })
    const load0 = () => { if (!piano) load() }
    ahead.observe(root); vis.observe(root)
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move, { passive: true }); addEventListener('keydown', type, true)
    return () => {
      gone = true; state.recital = null; cancelAnimationFrame(raf); ahead.disconnect(); vis.disconnect(); tune.forEach(clearTimeout); timers.forEach(clearTimeout)
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); removeEventListener('keydown', type, true)
      piano?.dispose(); piano?.cv.remove(); sound?.close()
    }
  }, [])
  return (
    <section className="recital" ref={sec}>
      <div className="recital__stage" ref={stage}>
        <div className="recital__dark" aria-hidden />
        <div className="recital__notes" ref={notes} aria-hidden />
        <div className="recital__copy">
          <span className="mono">[ INTERLUDE — ROADSIDE ]</span>
          <h2>{dead ? <>Nobody listens <em>here anymore.</em></> : <>The road can wait, <em>play something.</em></>}</h2>
        </div>
        <div className="recital__bar mono">
          <button onClick={() => song.current()} aria-pressed={playing} data-cursor={playing ? 'Stop' : 'Listen'}>{playing ? '■ Stop' : '▶ Play for me'}</button>
          <span className="is-mouse">Click the keys, or type A – L</span><span className="is-touch">Tap the keys</span>
        </div>
      </div>
    </section>
  )
}
