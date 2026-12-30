import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { projects } from '../data/projects.js'
import { WORLDS } from '../state.js'
import discUrl from '../assets/lacrimosa.webp'
import paperUrl from '../assets/lacrimosa-label.webp'

// The projects as folded sleeves standing on a record the size of a stage, a loose page of the score winding up round
// them. Dragging turns the record (scrolling does too, a little). Under the pointer a sleeve opens out; a click walks
// the camera to it and opens the project.

const LOOK = {
  live: { paper: '#fbf6ea', ink: '#15130e', font: 'italic 400 230px "Instrument Serif"', tint: '#ffffff', wax: '#25221c', groove: '#0c0b09', label: '#dfd2b6' },
  dead: { paper: '#b39aa8', ink: '#24101f', font: '400 230px "Jacquard 24"', tint: '#dccbd6', wax: '#2a1f30', groove: '#0f0a12', label: '#a88f86' },
}

// A sleeve is its folds from left to right: [x, z, foot, top].
// at, turn: where it stands and how it is thrown there [lean, turn, tip]; tag: which fold carries the name
const SHEETS = [
  { id: 'hvc-gameon', at: [-3.4, 0, 1.2], turn: [-0.05, 0.3, 0.03], tag: 1, folds: [[-1.25, 0.1, 0, 1.25], [-0.35, -0.45, 0, 1.62], [0.55, 0.3, 0, 1.38], [1.2, -0.25, 0.05, 1.7]] },
  { id: 'aim-garena', at: [-1.5, 1.3, 0.25], turn: [0, 0.06, 0.025], tag: 0, folds: [[-1.15, -0.3, 0, 1.5], [0, 0.42, -0.05, 1.32], [0.95, -0.2, 0, 1.62]] },
  { id: 'drift-arena', at: [0.4, 1.28, 0.1], turn: [0, -0.1, -0.03], tag: 1, folds: [[-0.9, -0.1, 0, 1.55], [-0.35, 0.4, 0, 1.2], [0.5, -0.3, 0, 1.42], [1.1, 0.35, -0.04, 1.02]] },
  { id: 'agent-office', at: [-1.35, 2.72, -0.05], turn: [0.03, 0.55, 0.09], tag: 0, lid: true, folds: [[-0.55, 0.45, 0, 0.95], [0.5, 0.52, 0, 1.04], [0.58, -0.45, 0, 0.98], [-0.48, -0.5, 0, 0.9], [-0.55, 0.45, 0, 0.95]] },
  { id: 'tower', at: [2.2, 1.1, -0.85], turn: [0, -0.15, -0.055], tag: 0, folds: [[-0.6, -0.25, 0, 3.0], [0.08, 0.3, 0, 2.72], [0.62, -0.3, 0, 3.22]] },
  { id: 'hvc-concert', at: [3.7, 0.72, -0.35], turn: [0, -0.35, 0.06], tag: 1, folds: [[-0.8, 0.2, 0, 1.9], [-0.1, -0.35, 0, 2.2], [0.75, 0.3, 0, 1.75]] },
  { id: 'bach-dang', at: [2.75, 0.02, 1.7], turn: [-0.42, -0.3, -0.17], tag: 0, folds: [[-1.15, 0, 0, 1.72], [0.2, 0.22, 0.1, 1.8], [1.05, -0.12, 0.12, 1.62]] },
  { id: 'plgk-travel', at: [-1.75, 0, 2.25], turn: [-0.06, 0.32, 0.02], tag: 0, folds: [[-0.75, 0.22, 0, 1.12], [0.02, -0.28, 0, 1.3], [0.72, 0.2, 0, 1.05]] },
].map((b) => ({ ...b, p: projects.find((p) => p.id === b.id) })).filter((b) => b.p).map((b, i, all) => ({ ...b, track: `${i < all.length / 2 ? 'A' : 'B'}${(i % Math.ceil(all.length / 2)) + 1}` }))

// the case in the middle, a little out of true
const CASE = [[-2.5, 1.05, 0, 1.18], [1.7, 1.32, 0, 1.36], [2.35, -0.85, 0, 1.2], [-2.05, -1.05, 0, 1.3], [-2.5, 1.05, 0, 1.18]]
const DISC = 5.3 // radius of the record underneath
// the score: from the floor in front, once round the pile and over the top of it
const SCORE = Array.from({ length: 121 }, (_, i) => {
  const t = i / 120, a = -1.05 + t * 6.5, r = 4.3 - 2.1 * THREE.MathUtils.smoothstep(t, 0.35, 1), up = t * t * (3 - 2 * t)
  const y = 0.03 + up * 3.75 + Math.sin(t * 17) * 0.16 * Math.min(1, t * 5)
  return [Math.sin(a) * r, Math.cos(a) * r, y, y + 0.5]
})

// one quad per fold, lit by which way it faces; u runs along the sheet, v up it
const SUN = new THREE.Vector3(-0.45, 0.62, 0.64).normalize()
function paper(quads) {
  const pos = [], uv = [], col = [], idx = [], n = new THREE.Vector3(), e = new THREE.Vector3()
  quads.forEach(({ v, t }, i) => {
    n.subVectors(v[1], v[0]).cross(e.subVectors(v[3], v[0])).normalize()
    const c = 0.48 + 0.54 * Math.abs(n.dot(SUN))
    v.forEach((q, j) => { pos.push(q.x, q.y, q.z); uv.push(...t[j]); col.push(c, c, c) })
    idx.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4))
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.addGroup(0, idx.length, 0) // the face, then the same sheet from behind
  g.addGroup(0, idx.length, 1)
  g.computeBoundingBox()
  return g
}
const V = (x, y, z) => new THREE.Vector3(x, y, z)
function fold({ folds: p }) {
  const run = [0]
  for (let i = 1; i < p.length; i++) run.push(run[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const L = run.at(-1), H = Math.max(...p.map((q) => q[3]))
  const quads = p.slice(1).map((b, i) => {
    const a = p[i], u = run[i] / L, w = run[i + 1] / L
    return { v: [V(a[0], a[2], a[1]), V(b[0], b[2], b[1]), V(b[0], b[3], b[1]), V(a[0], a[3], a[1])], t: [[u, a[2] / H], [w, b[2] / H], [w, b[3] / H], [u, a[3] / H]] }
  })
  return { geo: paper(quads), w: L, h: H }
}
// a strip keeps its picture level however it climbs
function ribbon(p) {
  const { geo } = fold({ folds: p }), uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, i % 4 < 2 ? 0 : 1)
  return geo
}
// a lid on a case: the folds' tops, closed
const lid = (f) => paper([{ v: [0, 1, 2, 3].map((i) => V(f[i][0], f[i][3], f[i][1])), t: [[0, 0], [1, 0], [1, 1], [0, 1]] }])

const dice = (seed) => { let s = seed * 7919 + 11; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

function canvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const t = new THREE.CanvasTexture(c), g = c.getContext('2d')
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.paint = (...a) => { g.save(); g.clearRect(0, 0, w, h); draw(g, w, h, ...a); g.restore(); t.needsUpdate = true }
  t.paint()
  return t
}

// projects without a screenshot get a drawing of what they are
const DRAWN = {
  'drift-arena': (g, w, h) => { // skid marks round a bend
    for (const [r, k] of [[0.98, 26], [0.9, 26], [0.62, 18], [0.55, 18]]) {
      g.lineWidth = k * h / 700
      g.setLineDash([h * 0.028, h * 0.012])
      g.beginPath(); g.arc(w * 0.12, h * 1.08, h * r, -Math.PI / 2 - 0.3, 0.1); g.stroke()
    }
  },
  tower: (g, w, h) => { // fourteen floors, some still lit
    for (let y = 0; y < 14; y++) for (let x = 0; x < 5; x++) {
      g.globalAlpha = (x * 7 + y * 5 + x * y) % 4 ? 0.22 : 1
      g.fillRect(w * (0.1 + x * 0.165), h * (0.04 + y * 0.067), w * 0.13, h * 0.045)
    }
  },
  'agent-office': (g, w, h) => { // desks passing messages
    const at = Array.from({ length: 11 }, (_, i) => [w * (0.12 + ((i * 37) % 76) / 100), h * (0.14 + ((i * 53) % 71) / 100)])
    g.lineWidth = h / 160
    at.forEach((a, i) => { const b = at[(i * 3 + 1) % at.length]; g.beginPath(); g.moveTo(...a); g.lineTo(b[0], a[1]); g.lineTo(...b); g.stroke() })
    at.forEach(([x, y], i) => { const s = h * (i % 3 ? 0.045 : 0.075); g.fillRect(x - s, y - s, s * 2, s * 2) })
  },
  'plgk-travel': (g, w, h) => { // contour lines and a route
    g.lineWidth = h / 130
    for (let k = 1; k < 11; k++) {
      g.beginPath()
      for (let i = 0; i <= 90; i++) { const a = (i / 90) * Math.PI * 2, r = h * 0.075 * k * (1 + 0.16 * Math.sin(a * 3 + k * 0.25) + 0.1 * Math.cos(a * 2 - k * 0.2)); g.lineTo(w * 0.56 + Math.cos(a) * r, h * 0.44 + Math.sin(a) * r) }
      g.stroke()
    }
    g.beginPath(); g.arc(w * 0.56, h * 0.44, h * 0.045, 0, 7); g.fill()
  },
}

// a stand-in picture for them, so the scissors have something to cut
function drawing(p) {
  const c = document.createElement('canvas'), g = c.getContext('2d')
  c.width = 900
  c.height = p.id === 'tower' ? 1300 : 700
  g.fillStyle = p.accent
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = g.strokeStyle = '#17150f'
  DRAWN[p.id]?.(g, c.width, c.height)
  return c
}

const INK = '#15130e', CARD = '#f6f0e2'
// a line drawn without lifting the pen
function scrawl(g, rnd, x, y, r, n, width, color) {
  g.strokeStyle = color
  g.lineWidth = width
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  g.moveTo(x, y)
  let a = rnd() * 6.28
  for (let i = 0; i < n; i++) {
    a += 1.7 + rnd() * 2.2
    const k = r * (0.35 + rnd()), nx = x + Math.cos(a) * k * 1.5 + (rnd() - 0.4) * r * 0.5, ny = y + Math.sin(a) * k
    g.quadraticCurveTo(x + Math.cos(a - 1.2) * k * 1.6, y + Math.sin(a - 1.2) * k * 1.6, nx, ny)
    if (i % 5 === 4) { x += (rnd() - 0.45) * r * 1.4; y += (rnd() - 0.5) * r * 0.6 }
  }
  g.stroke()
}
// a few bars of music: running notes, beamed in threes, on a stave that sags
function bars(g, rnd, x, y, w, h, ink) {
  const gap = h / 9, sag = (u) => Math.sin(u * 5 + y) * gap * 0.35
  g.strokeStyle = g.fillStyle = ink
  g.lineCap = 'butt'
  g.lineWidth = Math.max(1, gap * 0.1)
  for (let l = -2; l <= 2; l++) { g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(x + (w * i) / 40, y + h / 2 + l * gap + sag(i / 40)); g.stroke() }
  const step = gap * 1.75
  let beam = [], n = 0, deg = 0
  for (let nx = x + step; nx < x + w - step * 0.6; nx += step, n++) {
    if (n % 13 === 12) { const c = y + h / 2 + sag((nx - x) / w); g.fillRect(nx, c - gap * 2, gap * 0.16, gap * 4); beam = []; continue }
    deg = Math.max(-5, Math.min(5, deg + Math.round((rnd() - 0.5) * 5)))
    const ny = y + h / 2 - deg * gap * 0.5 + sag((nx - x) / w)
    g.beginPath(); g.ellipse(nx, ny, gap * 0.62, gap * 0.44, -0.35, 0, 7); g.fill()
    beam.push([nx + gap * 0.52, ny])
    if (beam.length === 3) {
      const top = Math.min(...beam.map((b) => b[1])) - gap * 2.6
      for (const b of beam) g.fillRect(b[0], top, gap * 0.13, b[1] - top)
      g.fillRect(beam[0][0], top, beam[2][0] - beam[0][0] + gap * 0.13, gap * 0.42)
      beam = []
    }
  }
}
// a scrap: torn down its sides, slightly off square
function scrap(g, rnd, x, y, w, h) {
  const tilt = (rnd() - 0.5) * h * 0.22, n = 9
  g.beginPath()
  for (let i = 0; i <= n; i++) g.lineTo(x + tilt * (1 - i / n) + (rnd() - 0.5) * 9, y + (h * i) / n)
  for (let i = n; i >= 0; i--) g.lineTo(x + w + tilt * (1 - i / n) + (rnd() - 0.5) * 9, y + (h * i) / n)
  g.closePath()
}
// the picture in dots, two colours
function dots(g, img, x, y, w, h, step, on, off) {
  const nx = Math.ceil(w / step), ny = Math.ceil(h / step), c = document.createElement('canvas'), q = c.getContext('2d', { willReadFrequently: true })
  c.width = nx
  c.height = ny
  const s = Math.max(nx / img.width, ny / img.height) * 1.5
  q.drawImage(img, (nx - img.width * s) / 2, (ny - img.height * s) / 2, img.width * s, img.height * s)
  const d = q.getImageData(0, 0, nx, ny).data
  let lo = 255, hi = 0
  const lum = Array.from({ length: nx * ny }, (_, i) => { const l = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; lo = Math.min(lo, l); hi = Math.max(hi, l); return l })
  g.fillStyle = off
  g.fillRect(x, y, w, h)
  g.fillStyle = on
  g.beginPath()
  lum.forEach((l, i) => { const r = step * 0.68 * Math.sqrt(1 - (l - lo) / (hi - lo + 1)); const cx = x + ((i % nx) + 0.5) * step, cy = y + (((i / nx) | 0) + 0.5) * step; g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, 6.29) })
  g.fill()
}

// one side of a sheet: the picture cut up, enlarged, printed in the wrong colours, bars of the music, a giant piece of its name, and a pen over some
function collage(p, W, H, seed, look) {
  const k = 1100 / Math.max(W, H)
  const t = canvas(Math.round(W * k), Math.round(H * k), (g, w, h, img) => {
    const rnd = dice(seed), tall = h > w * 1.3, side = Math.min(w, h)
    g.fillStyle = rnd() < 0.5 ? CARD : p.accent
    g.fillRect(0, 0, w, h)
    if (!img) return
    const cut = (x, y, cw, ch, zoom) => {
      const s = Math.max(cw / img.width, ch / img.height) * zoom, iw = img.width * s, ih = img.height * s
      g.drawImage(img, x - (iw - cw) * rnd(), y - (ih - ch) * rnd(), iw, ih)
    }
    const n = 4, order = [0, 1, 2, 3].sort(() => rnd() - 0.5)
    let at = 0
    const cuts = order.map((o) => (o === 0 ? 1.9 : 0.45 + rnd() * 0.6)), sum = cuts.reduce((a, b) => a + b)
    cuts.forEach((c, i) => {
      const len = c / sum, x = tall ? 0 : at * w, y = tall ? at * h : 0, cw = tall ? w : len * w, ch = tall ? len * h : h
      at += len
      g.save()
      scrap(g, rnd, x - 14, y - 14, cw + 28, ch + 28)
      g.clip()
      const kind = order[i]
      if (kind === 0) cut(x - 30, y - 30, cw + 60, ch + 60, 1.05)
      else if (kind === 1) dots(g, img, x - 30, y - 30, cw + 60, ch + 60, side / 46, INK, p.accent)
      else if (kind === 2) { // a detail, far too close, in negative
        cut(x - 30, y - 30, cw + 60, ch + 60, 2.6)
        g.globalCompositeOperation = 'difference'
        g.fillStyle = p.accent
        g.fillRect(x - 30, y - 30, cw + 60, ch + 60)
      } else { // a page of the score
        g.fillStyle = CARD
        g.fillRect(x - 30, y - 30, cw + 60, ch + 60)
        const bar = side * 0.3
        for (let j = -1; j * bar < ch; j++) bars(g, rnd, x - 20, y + j * bar, cw + 40, bar, INK)
      }
      g.restore()
    })
    // its name, too big for the paper
    const word = p.title.replace(/[^\p{L}\d]/gu, ' ').split(' ').filter(Boolean)[seed % 2] || p.title
    g.save()
    g.translate(w * (0.02 + rnd() * 0.12), h * (0.62 + rnd() * 0.3))
    g.rotate((rnd() - 0.5) * 0.3 - (tall ? 1.2 : 0))
    g.transform(1, 0, -0.25 + rnd() * 0.5, 1, 0, 0)
    g.scale(0.75 + rnd() * 0.7, 1.5 + rnd() * 0.7)
    g.font = look.font.replace('230px', `${Math.round(side * 0.44)}px`)
    g.globalCompositeOperation = 'difference'
    g.fillStyle = rnd() < 0.5 ? p.accent : '#f6f0e2'
    g.fillText(word, 0, 0)
    g.restore()
    g.strokeStyle = rnd() < 0.5 ? CARD : p.accent
    g.lineWidth = side / 70
    g.lineCap = 'round'
    const how = seed % 5
    if (how === 0) scrawl(g, rnd, w * 0.3, h * 0.4, side * 0.17, 20, side / 90, g.strokeStyle)
    else if (how === 1) { // one long line that cannot make up its mind
      g.beginPath(); g.moveTo(-20, h * rnd())
      for (let i = 1; i < 9; i++) g.bezierCurveTo(w * (i / 8 + 0.12), h * (rnd() * 1.4 - 0.2), w * (i / 8 - 0.2), h * (rnd() * 1.4 - 0.2), (w * i) / 8, h * rnd())
      g.stroke()
    } else if (how === 2) for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(w * (0.55 + i * 0.013), h * (0.2 + rnd() * 0.1)); g.lineTo(w * (0.47 + i * 0.013), h * (0.7 + rnd() * 0.12)); g.stroke() } // hatching
    else if (how === 3) for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(w * 0.4 + i * 5, h * 0.45 - i * 7, side * (0.42 + i * 0.02), side * 0.26, -0.2 + i * 0.09, i, 6 + i); g.stroke() } // ringed, three times
    // and some are left alone
  })
  const go = (img) => document.fonts.load(look.font, p.title).finally(() => t.paint(img))
  if (p.image) { const img = new Image(); img.onload = () => go(img); img.src = p.image } else go(drawing(p))
  return t
}

// the bare sides: card for the living, cracked for the dead
const bare = (dead) => canvas(512, 512, (g, w, h) => {
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(30,20,20,${rnd() * (dead ? 0.12 : 0.05)})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 2) }
  if (!dead) return
  g.strokeStyle = '#1b0f1acc'
  for (let i = 0; i < 4; i++) {
    let x = rnd() * w, y = i % 2 ? 0 : h, a = (i % 2 ? 1 : -1) * (Math.PI / 2 + rnd() - 0.5)
    for (let n = 0; n < 12; n++) { g.lineWidth = 4.5 - n * 0.33; g.beginPath(); g.moveTo(x, y); a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 24; y += Math.sin(a) * 24; g.lineTo(x, y); g.stroke() }
  }
})


const pages = (w, h, look, dead) => canvas(w, h, (g) => {
  g.fillStyle = look.paper
  g.fillRect(0, 0, w, h)
  bars(g, dice(dead ? 5 : 3), 0, h * 0.04, w, h * 0.92, look.ink)
})
// the case: the piece it holds, over its own music
const wrapper = (look, theme) => {
  const t = canvas(3168, 330, (g, w, h) => {
    const rnd = dice(9)
    g.fillStyle = look.ink
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 2; i++) bars(g, rnd, 0, h * (0.02 + i * 0.48), w, h * 0.48, look.label + '66')
    g.fillStyle = look.label
    g.font = look.font
    g.textBaseline = 'middle'
    for (const x of [0.02, 0.52]) {
      g.save()
      g.translate(w * x, h * 0.54)
      g.scale(970 / g.measureText(WORLDS[theme]).width, 1.25)
      g.fillText(WORLDS[theme], 0, 0)
      g.restore()
    }
  })
  document.fonts?.load(look.font, WORLDS[theme]).then(() => t.paint())
  return t
}

// the record everything stands on, from above
const wax = (look) => canvas(2048, 2048, (g, w) => {
  const c = w / 2, ring = (r, width, color) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.arc(c, c, r * c, 0, 7); g.stroke() }
  g.fillStyle = look.wax
  g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.fill()
  for (let r = 0.36; r < 0.97; r += 0.0055) ring(r, 2.4, look.groove)
  for (const r of [0.48, 0.63, 0.8]) ring(r, w * 0.007, look.groove)
  ring(0.993, w * 0.004, look.label)
  g.fillStyle = look.label
  g.beginPath(); g.arc(c, c, c * 0.34, 0, 7); g.fill()
  ring(0.3, w * 0.002, INK)
})
// side B is the record of the loader (Loader.jsx), broken right through
const relic = () => {
  const [disc, label] = [discUrl, paperUrl].map((src) => Object.assign(new Image(), { src }))
  const t = canvas(2048, 2048, (g, w) => {
    if (!disc.naturalWidth || !label.naturalWidth) return
    const c = w / 2
    g.drawImage(disc, 0, 0, w, w)
    g.globalCompositeOperation = 'source-atop' // the cracks stay open
    // it is seen from close by here: grooves finer than the photograph has them
    g.lineWidth = 1.2
    for (let r = 0.36, i = 0; r < 0.97; r += 0.0034, i++) { g.strokeStyle = i % 2 ? 'rgba(0,0,0,.4)' : 'rgba(200,170,205,.05)'; g.beginPath(); g.arc(c, c, r * c, 0, 7); g.stroke() }
    g.globalAlpha = 0.08; g.globalCompositeOperation = 'lighter'
    g.drawImage(disc, 0, 0, w, w)
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'
    g.drawImage(label, c * 0.655, c * 0.655, c * 0.69, c * 0.69)
    g.strokeStyle = 'rgba(36,16,31,.5)'; g.lineWidth = 3
    for (const r of [0.32, 0.22]) { g.beginPath(); g.arc(c, c, r * c, 0, 7); g.stroke() }
  })
  Promise.all([disc.decode(), label.decode()]).then(() => t.paint(), () => {})
  return t
}
// light lies still on a turning record
const sheen = () => canvas(512, 512, (g) => {
  const q = g.createConicGradient(0.5, 256, 256)
  for (const [at, a] of [[0, 0], [0.07, 0.2], [0.15, 0], [0.5, 0], [0.58, 0.13], [0.67, 0], [1, 0]]) q.addColorStop(at, `rgba(255,246,226,${a})`)
  g.fillStyle = q
  g.beginPath(); g.arc(256, 256, 254, 0, 7); g.arc(256, 256, 88, 0, 7, true); g.fill()
})

const face = (map, side) => new THREE.MeshBasicMaterial({ map, side, vertexColors: true })
const spring = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - Math.pow(2, -9 * x) * Math.cos(x * 9) } // opens a little too far, then settles
const stop = (e) => e.stopPropagation() // what a plain sheet hides cannot be clicked
const use = (solid, ref) => useEffect(() => { const m = ref.current; solid.add(m); return () => { solid.delete(m) } }, [solid, ref])

// it all moves like stop motion, a few frames a second
const beat = (t) => Math.floor(t * 7) / 7

const Disc = new THREE.CircleGeometry(1, 160)

function Sheet({ b, i, plain, look, hot, setHot, open, focus, tags, solid, t0, still }) {
  const outer = useRef(), box = useRef()
  const { p, at, turn } = b
  const { geo, top, mats } = useMemo(() => {
    const { geo, w, h } = fold(b), back = collage(p, w, h, i * 2 + 2, look)
    back.wrapS = THREE.RepeatWrapping // read it the right way round from behind
    back.repeat.x = -1
    return { geo, top: b.lid && lid(b.folds), mats: [face(collage(p, w, h, i * 2 + 1, look), THREE.FrontSide), face(back, THREE.BackSide)] }
  }, [b, p, i, look])
  useEffect(() => () => { geo.dispose(); top && top.dispose(); mats.forEach((m) => { m.map.dispose(); m.dispose() }) }, [geo, top, mats])
  use(solid, box)
  const mine = hot === i || focus === i, other = !mine && (hot != null || focus != null)
  const v = useMemo(() => {
    const [a, c] = b.folds.slice(b.tag), s = [(a[0] + c[0]) / 2, Math.min(a[3], c[3]) * 0.26, (a[1] + c[1]) / 2]
    return { on: new THREE.Color(look.tint), off: new THREE.Color(look.tint).multiplyScalar(0.5), spot: new THREE.Vector3(...s), v: new THREE.Vector3(), d: new THREE.Vector3(), ray: new THREE.Raycaster(), flat: 0 }
  }, [b, look])
  useFrame((st, dt) => {
    const t = st.clock.elapsedTime, k = 1 - Math.pow(0.002, dt), go = still ? 1 : spring((t - t0.current - 0.1 - i * 0.06) / 0.9)
    // before the pile goes up its pictures are handed to the graphics card, one sheet a frame, so nothing catches then
    if (t0.current === Infinity && (v.n = (v.n ?? -1) + 1) % SHEETS.length === i) mats.forEach((m) => st.gl.initTexture(m.map))
    v.flat += ((mine ? 1 : 0) - v.flat) * k
    // pulled open under the pointer, breathing in its folds otherwise
    const breath = still || mine ? 0 : Math.sin(beat(t) * 1.3 + i * 2.1) * 0.07
    const zig = b.lid ? 1 + breath * 0.4 : 1 + breath - v.flat * 0.7
    box.current.scale.set(Math.max(0.001, go) * (1 + v.flat * 0.07), (0.5 + go * 0.5) * (1 + v.flat * 0.05), zig * (1 + (1 - go) * 1.5))
    outer.current.rotation.set(turn[0], turn[1], turn[2] * (1 - v.flat * 0.8) + (still ? 0 : Math.sin(beat(t) * 0.9 + i * 1.7) * 0.012))
    outer.current.visible = go > 0.001
    for (const m of mats) m.color.lerp(other ? v.off : v.on, k)
    const el = tags.current[i]
    if (!el) return
    // the name lies on whichever side looks at you; if another sheet is in front of it, it stays away
    box.current.localToWorld(v.v.copy(v.spot))
    v.d.subVectors(v.v, st.camera.position)
    const dist = v.d.length()
    v.ray.set(st.camera.position, v.d.normalize())
    const hit = v.ray.intersectObjects([...solid], false)[0]
    const on = mine || !hit || hit.distance > dist - 0.12
    el.style.opacity = focus != null || go < 0.6 || !on ? 0 : other ? 0.5 : 1
    el.style.pointerEvents = on ? '' : 'none'
    el.style.zIndex = mine ? 3 : 2
    v.v.project(st.camera)
    el.style.transform = `translate(${((v.v.x + 1) / 2) * st.size.width}px, ${((1 - v.v.y) / 2) * st.size.height}px) translate(-50%, -50%) rotate(${((i * 37) % 11) - 5}deg)`
  })
  return (
    <group ref={outer} position={at} rotation={turn}>
      <mesh
        ref={box} geometry={geo} material={mats}
        onPointerOver={(e) => { e.stopPropagation(); setHot(i) }}
        onPointerOut={() => setHot((x) => (x === i ? null : x))}
        onClick={(e) => { e.stopPropagation(); if (e.delta < 6) open(i) }}
      />
      {top && <mesh geometry={top} material={plain} onPointerOver={stop} />}
    </group>
  )
}

const UP = THREE.Object3D.DEFAULT_UP
const FAR = SHEETS.map((b) => { // the middle and the size of each, for the camera
  const { geo } = fold(b), c = geo.boundingBox.getCenter(new THREE.Vector3()), s = geo.boundingBox.getSize(new THREE.Vector3())
  geo.dispose()
  return { c: c.applyEuler(new THREE.Euler(...b.turn)).add(new THREE.Vector3(...b.at)), s }
})
function Pile({ theme, host, cue, drag, tags, hot, setHot, open, focus, still }) {
  const [solid] = useState(() => new Set())
  const rig = useRef(), carton = useRef(), page = useRef(), t0 = useRef(Infinity), look = LOOK[theme]
  const kit = useMemo(() => {
    const dead = theme === 'dead', blank = bare(dead), words = wrapper(look, theme), tune = pages(4096, 100, look, dead)
    const plain = [face(blank, THREE.FrontSide), face(blank, THREE.BackSide)]
    plain.forEach((m) => m.color.set(look.paper))
    return { words, blank, plain, tune, wrap: [face(words, THREE.FrontSide), plain[1]], score: [face(tune, THREE.FrontSide), face(tune, THREE.BackSide)], strip: ribbon(SCORE), carton: fold({ folds: CASE }).geo, lid: lid(CASE), floor: dead ? relic() : wax(look), shine: sheen() }
  }, [look, theme])
  useEffect(() => () => { for (const x of [kit.words, kit.blank, kit.tune, ...kit.plain, kit.wrap[0], ...kit.score, kit.strip, kit.carton, kit.lid, kit.floor, kit.shine]) x.dispose() }, [kit])
  use(solid, carton)
  use(solid, page)
  const v = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(0, 1.7, 0), to: new THREE.Vector3(), n: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Euler() }), [])
  useFrame((st, dt) => {
    if (cue.current && t0.current === Infinity) t0.current = st.clock.elapsedTime
    const r = host.current.getBoundingClientRect(), g = drag.current, cam = st.camera
    const sp = THREE.MathUtils.clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1)
    const k = 1 - Math.pow(0.006, dt)
    if (!g.down) { g.angle += g.vel * dt; g.vel *= Math.pow(0.04, dt) }
    if (focus == null) rig.current.rotation.y += (g.angle - 0.12 + (sp - 0.5) * 0.9 - rig.current.rotation.y) * k
    const tan = Math.tan((cam.fov * Math.PI) / 360), aspect = st.size.width / st.size.height
    if (focus != null) { // straight up to the sheet
      const { c, s } = FAR[focus], a = rig.current.rotation.y
      v.to.copy(c).applyAxisAngle(UP, a)
      v.n.set(0, 0, 1).applyEuler(v.e.set(...SHEETS[focus].turn)).applyAxisAngle(UP, a)
      if (v.n.dot(v.d.copy(cam.position).sub(v.to)) < 0) v.n.negate() // you may be behind the pile
      v.pos.copy(v.to).addScaledVector(v.n, Math.max(s.y, s.x / aspect) / 2 / tan * 1.25 + s.z / 2)
    } else {
      const far = Math.max(13.4, 5.5 / (tan * aspect))
      v.to.set(0, 1.3, 0)
      v.pos.set(st.pointer.x * 0.7, 1.3 + far * 0.27 + st.pointer.y * 0.4, far)
    }
    carton.current.scale.y = still ? 1 : Math.max(0.001, spring((st.clock.elapsedTime - t0.current) / 0.8))
    // the page is let go last, and runs out from the front
    const out = still ? 1 : THREE.MathUtils.smoothstep(st.clock.elapsedTime - t0.current, 0.3, 2)
    for (const x of [0, 1]) kit.strip.groups[x].count = Math.round(out * (SCORE.length - 1)) * 6
    cam.position.lerp(v.pos, k)
    v.look.lerp(v.to, k)
    cam.lookAt(v.look)
  })
  const same = { t0, still, solid, plain: kit.plain }
  const flat = [-Math.PI / 2, 0, 0]
  return (
    <>
      <group ref={rig}>
        <mesh geometry={Disc} scale={DISC} rotation={flat}><meshBasicMaterial map={kit.floor} transparent /></mesh>
        <mesh ref={carton} geometry={kit.carton} material={kit.wrap} onPointerOver={stop} onClick={stop}>
          <mesh geometry={kit.lid} material={kit.plain} onPointerOver={stop} onClick={stop} />
        </mesh>
        <mesh ref={page} geometry={kit.strip} material={kit.score} />
        {SHEETS.map((b, i) => <Sheet key={b.id} b={b} i={i} look={look} hot={hot} setHot={setHot} open={open} focus={focus} tags={tags} {...same} />)}
      </group>
      <mesh geometry={Disc} scale={DISC} rotation={flat} position-y={0.006}><meshBasicMaterial map={kit.shine} transparent depthWrite={false} /></mesh>
    </>
  )
}

const STILL = matchMedia('(prefers-reduced-motion: reduce)')

export default function WorkStack({ theme, onOpen, opened }) {
  const host = useRef(), wait = useRef(), tags = useRef([])
  const drag = useRef({ angle: 0, vel: 0, down: false, x: 0, t: 0, far: 0 })
  const [hot, setHot] = useState(null)
  const [focus, setFocus] = useState(null)
  const [near, setNear] = useState(false) // cut and pasted in the first quiet moment after the intro, or once you are on the way down to it
  const [warm, setWarm] = useState(false) // its pictures are with the graphics card
  const [seen, setSeen] = useState(false)
  const cue = useRef(false) // enough of it in view to start building
  const open = (i) => {
    if (focus != null) return
    setFocus(i)
    wait.current = setTimeout(() => onOpen(SHEETS[i].p), STILL.matches ? 0 : 650)
  }
  const was = useRef(null)
  useEffect(() => { // step back once the project is closed
    if (was.current && !opened) { setFocus(null); setHot(null) }
    was.current = opened
  }, [opened])

  useEffect(() => {
    const el = host.current, d = drag.current
    const down = (e) => { d.down = true; d.vel = d.far = 0; d.x = e.clientX; d.t = performance.now() }
    const move = (e) => {
      if (!d.down) return
      const now = performance.now(), da = (e.clientX - d.x) * 0.006
      d.angle += da
      d.far += Math.abs(e.clientX - d.x)
      d.vel = (da * 1000) / Math.max(8, now - d.t)
      d.x = e.clientX
      d.t = now
    }
    const up = () => { d.down = false; if (performance.now() - d.t > 80) d.vel = 0 }
    const watch = (f, rootMargin) => { const io = new IntersectionObserver(([e]) => f(e.isIntersecting), { rootMargin }); io.observe(el); return io }
    const ios = [watch((v) => v && setNear(true), '120% 0px'), watch(setSeen, '40% 0px'), watch((v) => { cue.current ||= v }, '0px 0px -20% 0px')]
    const early = setInterval(() => {
      if (document.documentElement.classList.contains('is-locked')) return
      clearInterval(early)
      ;(window.requestIdleCallback ?? setTimeout)(() => setNear(true), window.requestIdleCallback && { timeout: 2500 })
    }, 400)
    el.addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => { clearInterval(early); clearTimeout(wait.current); ios.forEach((io) => io.disconnect()); el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
  }, [])

  useEffect(() => {
    if (!near) return
    const id = setTimeout(() => setWarm(true), 2500)
    return () => clearTimeout(id)
  }, [near])

  const hp = hot != null ? SHEETS[hot].p : null
  return (
    <div className="stack" ref={host} data-cursor={hp ? 'Open' : 'Drag'}>
      <div className="stack__stage">
        {near && <Canvas flat dpr={[1, 2]} frameloop={seen || !warm ? 'always' : 'never'} camera={{ position: [0, 5, 16], fov: 32 }} gl={{ antialias: true, alpha: true }}>
          <Pile key={theme} theme={theme} host={host} cue={cue} drag={drag} tags={tags} hot={hot} setHot={setHot} open={open} focus={focus} still={STILL.matches} />
        </Canvas>}
        {SHEETS.map((b, i) => (
          <button
            key={b.id} ref={(el) => { tags.current[i] = el }} className={`stack__tag ${hot === i ? 'is-on' : ''}`} style={{ '--accent': b.p.accent }} onClick={(e) => { if (!e.detail || drag.current.far < 6) open(i) }}
            onFocus={() => setHot(i)} onBlur={() => setHot(null)} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)}
          ><i>{b.track}</i>{b.p.title}</button>
        ))}
        <div className="stack__hud mono">
          <span>[ DRAG THE RECORD / CLICK A SLEEVE ]</span>
          <span>{hp ? `${SHEETS[hot].track} · ${hp.kind} · ${hp.year}` : `${String(SHEETS.length).padStart(2, '0')} PROJECTS`}</span>
        </div>
      </div>
    </div>
  )
}
