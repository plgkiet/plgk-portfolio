import { useEffect, useRef, useState } from 'react'
import { chapters, chapterOf } from '../story.js'
import { state } from '../state.js'

const pad = (n) => String(n).padStart(2, '0')

// Types text out character by character once `on` turns true.
function useTyped(text, on, speed = 28) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!on) return
    setN(0)
    let i = 0
    const id = setInterval(() => {
      i++
      setN(i)
      if (i >= text.length) clearInterval(id)
    }, speed)
    return () => clearInterval(id)
  }, [text, on, speed])
  return text.slice(0, n)
}

// Chapter cover: huge outlined number, two masked title lines, typed narration (drone.riotters HUD voice).
export function Chapter({ scene }) {
  const i = chapterOf(scene)
  const c = chapters[i]
  const ref = useRef()
  const num = useRef()
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.45 })
    io.observe(ref.current)
    let raf
    const f = () => {
      const r = ref.current?.getBoundingClientRect()
      if (r && num.current) num.current.style.transform = `translate3d(0, ${(r.top + r.height / 2 - innerHeight / 2) * -0.25}px, 0)`
      raf = requestAnimationFrame(f)
    }
    f()
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [])
  const typed = useTyped(c.line, on)
  return (
    <div className={`chapter ${on ? 'is-on' : ''} is-${c.side}`} ref={ref}>
      <span className="chapter__num" ref={num} aria-hidden>{pad(i + 1)}</span>
      <span className="mono chapter__tag">[ Chapter {pad(i + 1)} / {pad(chapters.length)} ]</span>
      <h2 className="chapter__title">
        <span className="line"><span>{c.title[0]}</span></span>
        <span className="line"><span><em>{c.title[1]}</em></span></span>
      </h2>
      <p className="mono chapter__line">{typed}<i className="caret" /></p>
    </div>
  )
}

// Speech bubble pinned over the 3D messenger's head (after the dialogue in messenger.abeto.co).
// the messenger is behind a solid panel: don't float his bubble over it
const PANELS = '.platforms__table, .graphic__list, .art, .reel__stage, .parade, .env'
// on phones the text runs right across the planet, so his bubble also waits for it to pass
const TEXT = `${PANELS}, .panel, .work__list, .sec-head, .chapter__title, .chapter__line, .marquee`
function hidden(p) {
  const at = (y, sel) => !!document.elementFromPoint(p.x, y)?.closest(sel)
  if (innerWidth > 760) return at(p.y + 30, PANELS)
  return [-90, -45, 0, 45].some((dy) => at(p.y + dy, TEXT))
}
const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches

export function Speech() {
  const box = useRef()
  const [scene, setScene] = useState('hero')
  useEffect(() => {
    let raf, last = ''
    const f = () => {
      const s = state.section
      if (s !== last) { last = s; setScene(s) }
      const el = box.current
      const p = state.charScreen
      if (el) {
        const letterOpen = !!document.querySelector('.letter.is-open')
        const show = p.vis && state.intro && chapters[chapterOf(s)]?.speech && state.workView !== 'orbit' && !letterOpen && !state.covered && !hidden(p) && s !== 'hero' && !state.reel
        el.style.opacity = show ? 1 : 0
        el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
        // keep the bubble on screen: flip under the head near the top, slide sideways near the edges
        const b = el.firstChild
        const bw = b.offsetWidth, bh = b.offsetHeight
        const below = p.y - bh - 24 < 84
        el.classList.toggle('is-below', below)
        const half = bw / 2 + 14
        const dx = Math.min(innerWidth - half, Math.max(half, p.x)) - p.x
        el.style.setProperty('--dx', `${dx}px`)
      }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  const text = chapters[chapterOf(scene)]?.[touch ? 'touch' : 'speech'] || chapters[chapterOf(scene)]?.speech || ''
  const typed = useTyped(text, true, 22)
  return (
    <div className="speech" ref={box} aria-live="polite">
      <div className="speech__bubble">
        <b className="mono">The messenger</b>
        <span>{typed}</span>
      </div>
    </div>
  )
}

// Left rail readout: current chapter number and name.
export function ChapterRail() {
  const [i, setI] = useState(0)
  useEffect(() => {
    let raf, last = -1
    const f = () => {
      const n = Math.max(0, chapterOf(state.section))
      if (n !== last) { last = n; setI(n) }
      raf = requestAnimationFrame(f)
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  const c = chapters[i]
  return (
    <div className="rail mono">
      <b key={i}>{pad(i + 1)}</b>
      <span>/{pad(chapters.length)}</span>
      <em key={'t' + i}>{c.title.join(' ')}</em>
    </div>
  )
}
