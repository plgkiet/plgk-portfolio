import { useEffect, useRef } from 'react'
import { state } from '../state.js'

/*
  The end of the road: a broken lacquer mask comes out of the dark as you scroll to it, and gold runs down it.
  It turns with the cursor. A click lets it melt away and come back; changing worlds does too, with the other
  world's metal (src/mask.js).
*/
export default function Mask() {
  const stage = useRef()
  useEffect(() => {
    const el = stage.current, still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let mask, raf, gone = false, loading = false, seen = false, g = 0, broken = 0, last = 0
    const mouse = { x: 0, y: 0, in: false }
    const load = async () => {
      if (loading) return
      loading = true
      try {
        const { createMask } = await import('../mask.js')
        if (gone) return
        const cv = document.createElement('canvas')
        el.append(cv)
        const m = createMask(cv)
        m.wear(state.theme)
        await m.compile()
        if (gone) return m.dispose()
        mask = m
      } catch (e) {
        console.warn('mask unavailable', e)
        el.replaceChildren(); el.hidden = true // the road simply ends here
      }
    }
    const frame = (ms) => {
      raf = seen ? requestAnimationFrame(frame) : 0
      const dt = Math.min(0.1, (ms - last) / 1000 || 0.016); last = ms
      if (!mask) return
      const b = el.getBoundingClientRect(), c = el.firstChild.getBoundingClientRect(), vh = innerHeight
      // from the stage peeking in, to its middle a little under the middle of the window
      const p = Math.min(1, Math.max(0, (vh * 0.92 - b.top) / (vh * 0.32 + b.height / 2)))
      const swap = mask.worn !== state.theme
      if (swap && g < 0.02) mask.wear(state.theme)
      broken = Math.max(0, broken - dt)
      const want = swap || broken > 0 ? 0 : p
      // eased, and never hurried: a fast scroll still gets the whole slow awakening
      g += Math.min(0.38 * dt, Math.max(-1.3 * dt, (want - g) * (1 - Math.pow(0.05, dt))))
      if (still) { g = p > 0.3 ? 1 : 0; if (swap) mask.wear(state.theme) }
      else if (want === 1 && g > 0.995) g = 1
      mask.draw(ms / 1000, dt, g, ((mouse.x - c.left) / c.width) * 2 - 1, 1 - ((mouse.y - c.top) / c.height) * 2, mouse.in && !still, still)
    }
    const move = (e) => {
      mouse.x = e.clientX; mouse.y = e.clientY
      mouse.in = e.pointerType !== 'touch' && el.contains(e.target)
    }
    const hit = () => { broken = 0.55 }
    mouse.x = innerWidth / 2; mouse.y = innerHeight / 2
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting && state.intro) { load(); near.disconnect() } }, { rootMargin: '120% 0px' })
    const vis = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && !raf) { last = performance.now(); raf = requestAnimationFrame(frame) } if (seen) load() })
    near.observe(el); vis.observe(el)
    addEventListener('pointermove', move, { passive: true })
    if (!still) el.addEventListener('click', hit)
    return () => {
      gone = true; cancelAnimationFrame(raf); near.disconnect(); vis.disconnect()
      removeEventListener('pointermove', move); el.removeEventListener('click', hit)
      mask?.dispose(); el.replaceChildren()
    }
  }, [])
  return <div className="route__mask" ref={stage} aria-hidden />
}
