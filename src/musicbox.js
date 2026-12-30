import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from './logo.js'
import { WORLDS } from './state.js'

/*
  The music box (components/MusicBox.jsx), a hundred and some years old: near-black rosewood, brass scrollwork let into
  it, twisted columns, and in it a pinned cylinder that turns against a steel comb. The pins are the tune, a short
  arrangement after the piece on this side of the record: when one passes the comb its tooth springs, and rings if the
  box is wound. Nothing on it is clean: hands have worn the edges, the brass has browned, soot sits in the corners.
  Side B was forgotten somewhere damp: the inlay has dropped out in places, some teeth are gone, the lid hangs by one hinge.
*/
export const STEPS = 48 // the cylinder once round
const TUNES = { // [step, midi]
  live: [[0, 57], [1, 64], [2, 69], [3, 73], [4, 76], [5, 73], [6, 56], [7, 63], [8, 68], [9, 71], [10, 75], [11, 71], [12, 54], [13, 61], [14, 66], [15, 69], [16, 73], [17, 69], [18, 59], [19, 66], [20, 71], [21, 75], [22, 78], [23, 83],
    [24, 52], [24, 80], [25, 78], [26, 76], [27, 73], [28, 76], [29, 73], [30, 57], [30, 71], [31, 73], [32, 71], [33, 68], [36, 52], [36, 64], [38, 68], [40, 71], [42, 59], [42, 76], [45, 80]],
  dead: [[0, 50], [1, 77], [2, 76], [4, 74], [5, 73], [6, 57], [7, 79], [8, 77], [10, 76], [11, 74], [12, 50], [12, 69], [15, 77], [17, 76], [18, 57], [18, 69], [21, 79], [23, 77], [24, 46], [24, 70], [26, 74], [27, 77], [30, 45], [30, 76], [33, 73],
    [36, 50], [36, 74], [37, 77], [38, 81], [41, 79], [42, 77], [43, 76], [45, 74], [47, 73]],
}
const TEETH = 40, LOW = 44
const LOST = { live: [], dead: [9, 24, 25, 33] } // teeth that have snapped off

const LOOK = {
  live: { wood: [74, 34, 20], worn: '#a5653a', brass: '#bb9a5c', hi: '#e8c98c', lo: '#5d3f1c', rough: 92, steel: '#a9a5a0', iron: '#39302a', paper: '#dccaa2', ink: '#2c1a10', font: 'italic 400 120px "Instrument Serif"', polish: 88, key: '#ffe0bd', glow: '#ffb06a', glows: 2.6 },
  dead: { wood: [62, 45, 45], worn: '#77635c', brass: '#81715a', hi: '#b3a386', lo: '#362b28', rough: 138, steel: '#716a6b', iron: '#2a2427', paper: '#a8937f', ink: '#24101f', font: '400 120px "Jacquard 24"', polish: 158, key: '#e6d3dd', glow: '#a06fc4', glows: 2.2 },
}

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
function noise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const mist = (x, y, s) => noise(x, y, s) * 0.55 + noise(x * 2.2, y * 2.2, s + 1) * 0.28 + noise(x * 4.7, y * 4.7, s + 2) * 0.17
const step = (x, a, b) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) }
const pixels = (w, h, f) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'), im = g.createImageData(w, h)
  c.width = w; c.height = h
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) f(x, y, im.data, k)
  g.putImageData(im, 0, 0)
  return c
}

function mark(g, x, y, width) { g.save(); g.translate(x - width / 2, y - (width * LOGO_VB_H) / LOGO_VB_W / 2); g.scale(width / LOGO_VB_W, width / LOGO_VB_W); g.fill(new Path2D(logoPath), 'evenodd'); g.restore() }
const sheet = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f?.(c.getContext('2d'), w, h); return c }
const dyed = (mask, color) => sheet(mask.width, mask.height, (g, w, h) => { g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h) })
const dice = (seed) => { let s = seed * 7919 + 11; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

function crack(g, rnd, x, y, a, n, len, k = 1) {
  const pts = [[x, y]]
  for (let i = 0; i < n; i++) { a += (rnd() - 0.5) * 0.5; x += Math.cos(a) * len; y += Math.sin(a) * len * 0.5; pts.push([x, y]) }
  for (const [dy, color, w] of [[1.6, 'rgba(200,160,120,.2)', 1.4], [0, '#050302', 3]]) pts.slice(1).forEach((p, i) => { g.strokeStyle = color; g.lineWidth = (w * (1 - i / n) + 0.5) * k; g.beginPath(); g.moveTo(pts[i][0], pts[i][1] + dy); g.lineTo(p[0], p[1] + dy); g.stroke() })
}

// ---- scrollwork: a stem that winds up into itself, putting out leaves as it goes
function leaf(g, x, y, a, len, fat) {
  g.save(); g.translate(x, y); g.rotate(a)
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -fat, len * 0.7, -fat * 0.9, len, fat * 0.25); g.bezierCurveTo(len * 0.65, fat * 0.1, len * 0.3, fat * 0.7, 0, 0); g.fill()
  g.restore()
}
function curl(g, x, y, a, r, dir, w, turns = 1.55) { // starts at x, y heading along a
  const cx = x - Math.sin(a) * r * dir, cy = y + Math.cos(a) * r * dir, a0 = Math.atan2(y - cy, x - cx), n = 70
  for (let i = 0; i <= n; i++) {
    const t = i / n, b = a0 + dir * t * turns * Math.PI * 2, q = r * (1 - 0.84 * Math.pow(t, 0.85)), px = cx + Math.cos(b) * q, py = cy + Math.sin(b) * q
    g.beginPath(); g.arc(px, py, w * (0.62 + 0.5 * Math.sin(Math.min(1, t * 1.5) * Math.PI)) * (1 - t * 0.35), 0, 7); g.fill()
    if (i % 6 === 2 && t < 0.6) leaf(g, px, py, b + dir * 1.12, r * (0.72 - t * 0.6), w * 2.6 * dir) // they lie along the turn, like flames
  }
  g.beginPath(); g.arc(cx, cy, w * 2, 0, 7); g.fill()
}
function vine(g, pts, rs, w) { // along a bent line, a curl to either side in turn
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), n = 140, v = new THREE.Vector3(), t = new THREE.Vector3()
  for (let i = 0; i <= n; i++) { c.getPoint(i / n, v); g.beginPath(); g.arc(v.x, v.y, w * (1.2 - 0.6 * (i / n)), 0, 7); g.fill() }
  for (let i = 0; i < 9; i++) { const u = 0.08 + i * 0.1, d = i % 2 ? 1 : -1; c.getPoint(u, v); c.getTangent(u, t); leaf(g, v.x, v.y, Math.atan2(t.y, t.x) + d * 0.55, w * 7.5, w * 2.1 * d) }
  rs.forEach((r, i) => { const u = i / rs.length; c.getPoint(u, v); c.getTangent(u, t); curl(g, v.x, v.y, Math.atan2(t.y, t.x), r, i % 2 ? -1 : 1, w * (0.95 - 0.2 * u)) })
  c.getPoint(1, v); c.getTangent(1, t)
  for (const d of [-0.7, 0, 0.7]) leaf(g, v.x, v.y, Math.atan2(t.y, t.x) + d, w * 7, w * 2)
}
const mirror = (g, w, h, ways, f) => { for (const [a, b] of ways === 4 ? [[1, 1], [-1, 1], [1, -1], [-1, -1]] : [[1, 1], [-1, 1]]) { g.save(); g.translate(a < 0 ? w : 0, b < 0 ? h : 0); g.scale(a, b); f(); g.restore() } }

export function createBox(theme, names) {
  const look = LOOK[theme], dead = theme === 'dead', trash = []
  const own = (x) => (trash.push(x), x)
  const tex = (c) => { const t = own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }

  // rosewood, and what a century leaves on things: one tile of each, used everywhere
  const plank = pixels(512, 256, (x, y, d, k) => {
    const wave = mist(x / 170, y / 30, 3) * 6 + y / 17, ring = Math.abs((wave % 1) - 0.5) * 2, fibre = noise(x / 30, y / 1.2, 8), pore = hash(x >> 4, y, 12) > 0.93 ? 0.6 : 1
    let m = (0.5 + ring * ring * 0.55 + fibre * 0.32) * pore * (0.72 + 0.56 * mist(x / 90, y / 60, 14))
    const grey = dead ? step(mist(x / 44, y / 30, 21), 0.55, 0.78) * 0.4 : 0
    for (let i = 0; i < 3; i++) d[k + i] = look.wood[i] * m * (1 - grey) + [92, 82, 78][i] * m * grey
    d[k + 3] = 255
  })
  const soot = pixels(256, 256, (x, y, d, k) => { d[k] = 10; d[k + 1] = 6; d[k + 2] = 4; d[k + 3] = 200 * step(mist(x / 38, y / 38, 50), 0.4, 0.85) + 26 * hash(x, y, 1) })
  const flakes = pixels(256, 128, (x, y, d, k) => { d[k] = d[k + 1] = d[k + 2] = 0; d[k + 3] = 255 * step(mist(x / 17, y / 15, 90) + (hash(x, y, 4) - 0.5) * 0.05, dead ? 0.6 : 0.735, dead ? 0.62 : 0.75) })
  // browned brass: stains, pits where the damp got in, and the bright lines of old polishing
  const patina = pixels(512, 256, (x, y, d, k) => {
    const n = mist(x / 48, y / 40, 60), brown = step(n, 0.36, 0.72), pit = step(mist(x / 7, y / 7, 66), 0.66, 0.8), rub = 0.86 + 0.24 * noise(x / 1.1, y / 60, 9), v = rub * (0.9 + 0.16 * hash(x, y, 2)), green = dead ? step(mist(x / 30, y / 30, 71), 0.56, 0.74) : 0
    const c = [[238, 138], [226, 108], [204, 76]].map(([a, b]) => (a + (b - a) * brown) * (1 - 0.62 * pit) * v)
    d[k] = c[0] * (1 - green) + 72 * green; d[k + 1] = c[1] * (1 - green) + 112 * green; d[k + 2] = c[2] * (1 - green) + 98 * green; d[k + 3] = 255
  })
  const dull = pixels(256, 128, (x, y, d, k) => { d[k] = d[k + 2] = 255; d[k + 1] = Math.min(255, look.rough + 90 * step(mist(x / 24, y / 20, 60), 0.36, 0.72) + 34 * (hash(x, y, 3) - 0.5)); d[k + 3] = 255 })
  const raw = (c) => { const t = own(new THREE.CanvasTexture(c)); t.anisotropy = 8; return t }
  const std = (o) => own(new THREE.MeshStandardMaterial(o))
  const brassMap = tex(patina), dullMap = raw(dull)
  const brass = std({ color: look.brass, map: brassMap, roughnessMap: dullMap, metalnessMap: dullMap, metalness: 1, roughness: 1 })
  const steel = std({ color: look.steel, map: brassMap, roughnessMap: dullMap, metalness: 0.95, roughness: 0.8 })
  steel.map = tex(pixels(256, 128, (x, y, d, k) => { const v = 255 * (0.62 + 0.38 * noise(x / 40, y / 1.3, 5)) * (1 - 0.55 * step(mist(x / 26, y / 22, 33), 0.52, 0.75)); d[k] = v; d[k + 1] = v * 0.95; d[k + 2] = v * 0.9; d[k + 3] = 255 }))
  const fine = std({ color: new THREE.Color(look.brass).multiplyScalar(0.72), roughnessMap: dullMap, metalness: 1, roughness: 0.95 }) // for the small parts, where stains would only look like spots
  const teethSteel = std({ color: look.steel, metalness: 1, roughness: dead ? 0.55 : 0.34 })
  const iron = std({ color: look.iron, roughnessMap: dullMap, metalness: 0.7, roughness: 0.95 })

  // a board: wood, brass let into it (draw(g) gives the pattern), then the years
  const board = (w, h, seed, draw) => {
    const rnd = dice(seed), inlay = sheet(w, h, (g) => { g.fillStyle = g.strokeStyle = '#fff'; draw?.(g, w, h); if (draw) { g.globalCompositeOperation = 'destination-out'; const o = (seed * 97) % 200; g.drawImage(flakes, o * 0.2, 0, 200, 128, 0, 0, w, h) } })
    const whole = draw && sheet(w, h, (g) => { g.fillStyle = g.strokeStyle = '#fff'; draw(g, w, h) })
    const scuffs = (g, color) => { // where hands and sleeves have been: the edges
      g.strokeStyle = color; g.lineCap = 'round'
      for (let i = 0; i < 260; i++) {
        const side = i % 4, near = Math.pow(rnd(), 3) * h * 0.06, t = rnd(), x = side < 2 ? t * w : side === 2 ? near : w - near, y = side < 2 ? (side ? h - near : near) : t * h, l = h * (0.01 + rnd() * 0.05)
        g.globalAlpha = 0.06 + rnd() * 0.24; g.lineWidth = 0.6 + rnd() * h * 0.004
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (side < 2 ? l : (rnd() - 0.5) * 4), y + (side < 2 ? (rnd() - 0.5) * 4 : l)); g.stroke()
      }
      g.globalAlpha = 1
    }
    const color = sheet(w, h, (g) => {
      g.drawImage(plank, 0, 0, w, h)
      if (draw) {
        g.drawImage(dyed(whole, '#050302'), 0, h * 0.004) // the bed it is cut into
        const metal = dyed(inlay, look.brass)
        const mg = metal.getContext('2d'); mg.globalCompositeOperation = 'source-atop'
        mg.globalAlpha = 0.85; mg.drawImage(patina, 0, 0, w, h); mg.globalAlpha = 0.55; mg.globalCompositeOperation = 'source-atop'; mg.fillStyle = look.brass; mg.fillRect(0, 0, w, h)
        g.drawImage(dyed(inlay, look.hi), -h * 0.0025, -h * 0.004); g.drawImage(dyed(inlay, look.lo), h * 0.0025, h * 0.004)
        g.drawImage(metal, 0, 0)
      }
      g.globalAlpha = 0.75; g.drawImage(soot, 0, 0, w, h); g.globalAlpha = 1
      const e = g.createLinearGradient(0, 0, 0, h); e.addColorStop(0, '#0007'); e.addColorStop(0.12, '#0000'); e.addColorStop(0.8, '#0000'); e.addColorStop(1, '#000a'); g.fillStyle = e; g.fillRect(0, 0, w, h)
      scuffs(g, look.worn)
      for (let i = 0; i < (dead ? 9 : 4); i++) crack(g, rnd, rnd() * w, rnd() * h, rnd() < 0.5 ? 0 : Math.PI, 10, w * (dead ? 0.03 : 0.02), h / 400)
      for (let i = 0; i < 26; i++) { g.globalAlpha = 0.05 + rnd() * 0.14; g.strokeStyle = '#e8cfae'; g.lineWidth = 0.7; const x = rnd() * w, y = rnd() * h, a = rnd() * 7, l = h * (0.03 + rnd() * 0.16); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke() }
      g.globalAlpha = 1
    })
    const orm = sheet(w >> 1, h >> 1, (g, a, b) => { // green: how rough, blue: metal
      g.fillStyle = `rgb(255,${look.polish},0)`; g.fillRect(0, 0, a, b)
      g.drawImage(dyed(soot, 'rgb(255,215,0)'), 0, 0, a, b)
      if (draw) g.drawImage(dyed(inlay, `rgb(255,${look.rough + 12},235)`), 0, 0, a, b)
    })
    const bump = sheet(w >> 1, h >> 1, (g, a, b) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, a, b); g.globalAlpha = 0.25; g.drawImage(plank, 0, 0, a, b); g.globalAlpha = 1
      if (draw) { g.drawImage(dyed(whole, '#101010'), 0, 0, a, b); g.filter = 'blur(1px)'; g.drawImage(dyed(inlay, '#fff'), 0, 0, a, b) }
    })
    const o = raw(orm)
    return std({ map: tex(color), roughnessMap: o, metalnessMap: o, bumpMap: raw(bump), bumpScale: 2.2, metalness: 1, roughness: 1 })
  }
  const frame = (g, w, h, b) => { g.lineWidth = h * 0.011; g.strokeRect(b, b, w - b * 2, h - b * 2); g.lineWidth = h * 0.004; g.strokeRect(b * 1.3, b * 1.3, w - b * 2.6, h - b * 2.6) }
  const front = (g, w, h) => {
    frame(g, w, h, h * 0.085)
    mirror(g, w, h, 2, () => {
      vine(g, [[w * 0.255, h * 0.5], [w * 0.2, h * 0.36], [w * 0.13, h * 0.3], [w * 0.075, h * 0.2]], [h * 0.12, h * 0.095, h * 0.075], h * 0.0135)
      vine(g, [[w * 0.255, h * 0.5], [w * 0.2, h * 0.66], [w * 0.13, h * 0.7], [w * 0.075, h * 0.8]], [h * 0.12, h * 0.095, h * 0.075].map((r) => r), h * 0.0135)
      for (const [y, d] of [[0.215, 1], [0.785, -1]]) vine(g, [[w * 0.5, h * y], [w * 0.42, h * (y - 0.03 * d)], [w * 0.34, h * (y + 0.02 * d)], [w * 0.28, h * (y - 0.02 * d)]], [h * 0.05, h * 0.045, h * 0.04, h * 0.035], h * 0.009)
    })
  }
  const flank = (g, w, h) => {
    frame(g, w, h, h * 0.085)
    mirror(g, w, h, 4, () => vine(g, [[w * 0.5, h * 0.5], [w * 0.4, h * 0.36], [w * 0.27, h * 0.32], [w * 0.13, h * 0.2]], [h * 0.15, h * 0.125, h * 0.1, h * 0.07], h * 0.0145))
    g.beginPath(); g.arc(w / 2, h / 2, h * 0.055, 0, 7); g.fill()
  }
  const crown = (g, w, h) => {
    frame(g, w, h, h * 0.055)
    mirror(g, w, h, 4, () => {
      vine(g, [[w * 0.5, h * 0.265], [w * 0.38, h * 0.24], [w * 0.24, h * 0.2], [w * 0.1, h * 0.12]], [h * 0.07, h * 0.085, h * 0.08, h * 0.06], h * 0.0095)
      vine(g, [[w * 0.25, h * 0.5], [w * 0.2, h * 0.4], [w * 0.13, h * 0.32], [w * 0.09, h * 0.2]], [h * 0.085, h * 0.075, h * 0.055], h * 0.009)
    })
    g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.243, h * 0.226, 0, 0, 7); g.fill(); g.restore() // room for the mark
    g.lineWidth = h * 0.009; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.235, h * 0.215, 0, 0, 7); g.stroke()
    g.lineWidth = h * 0.003; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.224, h * 0.2, 0, 0, 7); g.stroke()
    mark(g, w / 2, h / 2, w * 0.29)
  }
  const plain = board(768, 384, 1), trim = plain

  const root = new THREE.Group()
  const put = (geo, mat, x = 0, y = 0, z = 0, to = root) => { const m = new THREE.Mesh(own(geo), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m); return m }
  const block = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, r)
  const tube = (r, len, seg = 40, r2 = r) => new THREE.CylinderGeometry(r, r2, len, seg).rotateZ(Math.PI / 2) // along x

  // ---- the case: x across, z towards you, y up from the table
  const W = 3.3, D = 2.2, H = 1.12, T = 0.13, Y = 0.3
  put(block(W + 0.36, 0.12, D + 0.36, 0.05), trim, 0, 0.13)
  put(block(W + 0.2, 0.12, D + 0.2, 0.05), plain, 0, 0.23)
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(new THREE.LatheGeometry([[0, -0.1], [0.09, -0.1], [0.13, -0.06], [0.1, -0.02], [0.15, 0.03], [0.17, 0.08]].map((q) => new THREE.Vector2(...q)), 28), fine, x * (W / 2), 0.02, z * (D / 2))
  const face = (at, m) => Array.from({ length: 6 }, (_, i) => (i === at ? m : plain))
  put(block(W, H, T), face(4, board(1536, 520, 3, front)), 0, Y + H / 2, D / 2 - T / 2)
  put(block(W, H, T), face(5, board(1536, 520, 4, front)), 0, Y + H / 2, -D / 2 + T / 2)
  put(block(T, H, D - T), face(0, board(1000, 520, 5, flank)), W / 2 - T / 2, Y + H / 2)
  put(block(T, H, D - T), face(1, board(1000, 520, 6, flank)), -W / 2 + T / 2, Y + H / 2)
  put(block(W - T, 0.06, D - T, 0.02), plain, 0, Y + 0.2)
  for (const z of [-1, 1]) put(block(W + 0.08, 0.07, 0.09, 0.03), trim, 0, Y + H - 0.02, z * (D / 2)) // a rim round the mouth
  for (const x of [-1, 1]) put(block(0.09, 0.07, D + 0.08, 0.03), trim, x * (W / 2), Y + H - 0.02, 0)

  // a string of brass beads round the foot and the mouth, and a twisted column on each corner
  const ring = (w, d, gap) => { const out = []; for (const [n, f] of [[Math.round(w / gap), (t, e) => [(t - 0.5) * w, (e * d) / 2]], [Math.round(d / gap), (t, e) => [(e * w) / 2, (t - 0.5) * d]]]) for (const e of [-1, 1]) for (let i = 0; i < n; i++) out.push(f(i / n, e)); return out }
  const beads = [...ring(W + 0.2, D + 0.2, 0.066).map(([x, z]) => [x, Y + 0.012, z, 1]), ...ring(W + 0.34, D + 0.34, 0.05).map(([x, z]) => [x, 0.205, z, 0.62])]
  const string = new THREE.InstancedMesh(own(new THREE.SphereGeometry(0.029, 10, 8)), fine, beads.length), bm = new THREE.Matrix4()
  beads.forEach(([x, y, z, k], i) => string.setMatrixAt(i, bm.makeScale(k, k, k).setPosition(x, y, z)))
  string.castShadow = string.receiveShadow = true
  root.add(string); trash.push(string)
  const twist = new THREE.CylinderGeometry(1, 1, H - 0.2, 40, 70), tp = twist.attributes.position
  for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), z = tp.getZ(i), y = tp.getY(i), a = Math.atan2(z, x), q = Math.hypot(x, z) * (0.05 + 0.04 * Math.abs(Math.sin(1.5 * (a + y * 9)))); tp.setXYZ(i, Math.cos(a) * q, y, Math.sin(a) * q) }
  twist.computeVertexNormals()
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const cx = x * (W / 2 + 0.015), cz = z * (D / 2 + 0.015)
    put(twist, fine, cx, Y + H / 2 - 0.02, cz)
    for (const y of [Y + 0.05, Y + H - 0.09]) { put(new THREE.CylinderGeometry(0.1, 0.1, 0.045, 24), fine, cx, y, cz); put(new THREE.TorusGeometry(0.085, 0.02, 10, 28).rotateX(Math.PI / 2), fine, cx, y + (y < 1 ? 0.045 : -0.045), cz) }
  }

  // the plate on the front says what is playing
  const plate = document.createElement('canvas'), pg = plate.getContext('2d')
  plate.width = 1024; plate.height = 300
  const plateMap = tex(plate)
  put(block(1.5, 0.44, 0.03, 0.012), face(4, std({ map: plateMap, roughnessMap: dullMap, metalness: 0.6, roughness: 0.85 })), 0, Y + H * 0.5, D / 2 + 0.008)
  for (const x of [-1, 1]) put(new THREE.SphereGeometry(0.022, 12, 8), steel, x * 0.7, Y + H * 0.5, D / 2 + 0.024)
  const cardMap = tex(sheet(1100, 760)), cg = cardMap.image.getContext('2d')
  const engrave = (at, name, small) => {
    const g = pg, w = plate.width, h = plate.height
    g.globalAlpha = 1; g.fillStyle = look.brass; g.fillRect(0, 0, w, h)
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.7; g.drawImage(patina, 40, 30, 300, 88, 0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.52; g.fillStyle = look.hi; g.fillRect(0, 0, w, h); g.globalAlpha = 1
    const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#fff0'); q.addColorStop(0.42, dead ? '#ffe9c022' : '#ffe2a855'); q.addColorStop(0.6, '#fff0'); g.fillStyle = q; g.fillRect(0, 0, w, h)
    const cutIn = (f) => { g.fillStyle = g.strokeStyle = look.hi; g.save(); g.translate(1.6, 2.4); f(); g.restore(); g.fillStyle = g.strokeStyle = '#120a06'; f() }
    cutIn(() => { g.lineWidth = 3; g.strokeRect(22, 22, w - 44, h - 44); g.lineWidth = 1.5; g.strokeRect(32, 32, w - 64, h - 64) })
    g.textAlign = 'center'; g.textBaseline = 'middle'
    let s = 124; do { g.font = look.font.replace('120px', `${s}px`); s -= 4 } while (g.measureText(name).width > w - 170)
    cutIn(() => g.fillText(name, w / 2, h / 2 + 6))
    g.font = "400 27px 'Special Elite', 'Courier New', monospace"
    cutIn(() => { g.fillText(`No. ${at + 1}`, w / 2, 62); g.fillText(small, w / 2, h - 58) })
    plateMap.needsUpdate = true
    card(at)
  }
  // the tune sheet, pinned inside the lid as they all had: the airs it plays, the one that is on ticked
  const border = sheet(1100, 760, (g, w, h) => {
    g.fillStyle = g.strokeStyle = '#fff'; frame(g, w, h, 30)
    mirror(g, w, h, 4, () => { vine(g, [[w * 0.5, 66], [w * 0.36, 62], [w * 0.22, 72], [w * 0.09, 64]], [20, 23, 24, 22], 2.8); vine(g, [[66, h * 0.5], [62, h * 0.38], [74, h * 0.24]], [20, 22], 2.8) })
  })
  const foxing = pixels(275, 190, (x, y, d, k) => { const n = mist(x / 34, y / 34, 77), e = step(Math.min(x, y, 275 - x, 190 - y), 16, 0) * 0.35, sp = hash(x >> 1, y >> 1, 6) > 0.994 ? 0.4 : 0; d[k] = dead ? 58 : 92; d[k + 1] = dead ? 34 : 52; d[k + 2] = dead ? 46 : 20; d[k + 3] = 255 * Math.min(0.85, step(n, 0.42, 0.85) * (dead ? 0.42 : 0.42) + e + sp) })
  function card(at) {
    const g = cg, w = 1100, h = 760
    g.fillStyle = look.paper; g.fillRect(0, 0, w, h)
    g.globalAlpha = 0.8; g.drawImage(dyed(border, look.ink), 0, 0); g.globalAlpha = 1
    g.fillStyle = look.ink; g.textBaseline = 'middle'; g.textAlign = 'center'
    g.font = look.font.replace('120px', dead ? '118px' : '112px'); g.fillText(WORLDS[theme], w / 2, 164)
    g.font = "400 21px 'Special Elite', 'Courier New', monospace"; g.fillText('SEVEN AIRS FOR LARGE ENTERPRISES', w / 2, 236)
    g.font = "400 33px 'Special Elite', 'Courier New', monospace"
    names.forEach((n, i) => {
      const y = 296 + i * 51
      g.globalAlpha = i === at ? 1 : 0.72; g.textAlign = 'left'
      g.fillText(`${i + 1}.`, 225, y); g.fillText(n, 290, y)
      const x = 306 + g.measureText(n).width; g.fillStyle = look.ink + '88'; for (let q = x; q < 850; q += 13) g.fillRect(q, y + 8, 2.5, 2.5); g.fillStyle = look.ink
      if (i === at) { g.strokeStyle = dead ? '#6d2a5a' : '#8c2a1c'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(172, y); g.lineTo(184, y + 12); g.lineTo(208, y - 18); g.stroke() }
    })
    g.globalAlpha = 1; g.globalCompositeOperation = 'multiply'; g.drawImage(foxing, 0, 0, w, h); g.globalCompositeOperation = 'source-over'
    g.fillStyle = '#0002'; g.fillRect(w / 2 - 1, 0, 2, h); g.fillStyle = '#fff2'; g.fillRect(w / 2 + 1, 0, 2, h) // it was folded once
    cardMap.needsUpdate = true
  }

  // ---- the lid, hinged along the back
  const lid = new THREE.Group()
  lid.position.set(0, Y + H + 0.02, -D / 2)
  root.add(lid)
  const LT = 0.2
  put(block(W + 0.12, 0.09, D + 0.12, 0.035), trim, 0, 0.05, D / 2, lid)
  const top = Array(6).fill(plain); top[2] = board(1536, 1024, 7, crown)
  put(block(W - 0.05, LT, D - 0.05, 0.05), top, 0, 0.05 + LT / 2, D / 2, lid)
  const under = (w, d, y, mat) => { const m = put(new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2), mat, 0, y, D / 2, lid); m.castShadow = false; return m }
  under(W - 0.16, D - 0.16, 0.002, board(1024, 680, 8, (g, w, h) => { frame(g, w, h, h * 0.045); mirror(g, w, h, 4, () => vine(g, [[w * 0.145, h * 0.5], [w * 0.09, h * 0.36], [w * 0.11, h * 0.22], [w * 0.07, h * 0.1]], [h * 0.05, h * 0.055, h * 0.045], h * 0.0065)) }))
  const paper = under(1.82, 1.257, -0.004, std({ map: cardMap, roughness: 0.95, envMapIntensity: 0.5 }))
  paper.rotation.y = dead ? 0.05 : 0.008
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(new THREE.SphereGeometry(0.016, 10, 8), brass, x * 0.87, -0.008, D / 2 + z * 0.59, lid)
  for (const x of [-1, 1]) if (!(dead && x > 0)) put(tube(0.045, 0.34, 16), brass, x * 1.05, 0, -0.03, lid)
  put(block(0.24, 0.2, 0.04, 0.02), brass, 0, -0.02, D + 0.075, lid) // the hasp
  const chain = put(tube(0.012, 1, 8), fine) // the stay that holds it
  chain.castShadow = false

  // ---- the works
  const works = new THREE.Group()
  works.position.set(-0.12, Y + 0.38, -0.12)
  root.add(works)
  const slot = std({ color: '#0a0706', roughness: 1 })
  const screw = (x, y, z, r, to) => { put(new THREE.CylinderGeometry(r * 0.92, r, 0.036, 26), steel, x, y, z, to); const s = put(new THREE.BoxGeometry(r * 1.7, 0.006, r * 0.24), slot, x, y + 0.018, z, to); s.rotation.y = x * 7 + z * 3; s.castShadow = false }
  put(block(2.7, 0.07, 1.62, 0.025), iron, 0, 0.05, 0.06, works)
  for (const x of [-1, 1]) for (const z of [-1, 1]) screw(x * 1.24, 0.1, z * 0.7, 0.06, works)
  const R = 0.36, LEN = 1.56, CY = 0.5, CZ = -0.14
  const drum = new THREE.Group()
  drum.position.set(0.28, CY, CZ)
  works.add(drum)
  put(tube(R, LEN, 72), brass, 0, 0, 0, drum)
  for (const x of [-1, 1]) put(tube(R + 0.03, 0.035, 72), brass, x * (LEN / 2), 0, 0, drum)
  const gear = (r, n, thick) => {
    const s = new THREE.Shape(), hole = new THREE.Path()
    for (let i = 0; i < n; i++) for (const [t, k] of [[0, 0.9], [0.2, 1], [0.5, 1], [0.7, 0.9]]) { const a = ((i + t) / n) * Math.PI * 2; s[i || t ? 'lineTo' : 'moveTo'](Math.cos(a) * r * k, Math.sin(a) * r * k) }
    for (let i = 0; i < 5; i++) { const h = new THREE.Path(), a = (i / 5) * Math.PI * 2; h.absarc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.17, 0, Math.PI * 2); s.holes.push(h) }
    hole.absarc(0, 0, r * 0.1, 0, Math.PI * 2); s.holes.push(hole)
    return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 14 }).rotateY(Math.PI / 2)
  }
  put(gear(0.45, 44, 0.05), fine, LEN / 2 + 0.05, 0, 0, drum)
  put(tube(0.05, 2.3, 16), steel, 0.05, 0, 0, drum)
  for (const x of [-0.62, 1.22]) put(block(0.07, 0.62, 0.34, 0.02), fine, x, 0.34, CZ, works) // what it is hung from
  // the spring in its barrel, driving it
  const spring = new THREE.Group()
  spring.position.set(-0.98, 0.5, CZ)
  works.add(spring)
  put(tube(0.4, 0.44, 48), brass, 0, 0, 0, spring); put(gear(0.47, 40, 0.05), fine, 0.23, 0, 0, spring)
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; put(tube(0.045, 0.05, 14), steel, -0.23, Math.cos(a) * 0.24, Math.sin(a) * 0.24, spring) }
  // the fan that keeps it from running away
  const fan = new THREE.Group()
  fan.position.set(1.3, 0.3, -0.62)
  works.add(fan)
  put(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 10), steel, 0, 0, 0, fan); put(block(0.24, 0.17, 0.014, 0.005), brass, 0, 0.1, 0, fan)

  const worm = new THREE.CatmullRomCurve3(Array.from({ length: 81 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.9) * 0.042, -0.2 + i * 0.0024, Math.sin(i * 0.9) * 0.042)))
  put(new THREE.TubeGeometry(worm, 240, 0.011, 7), steel, 0, 0, 0, fan) // the endless screw
  for (const y of [-0.24, 0.23]) put(block(0.2, 0.04, 0.14, 0.012), brass, 1.3, 0.3 + y, -0.62, works)
  put(block(0.05, 0.5, 0.12, 0.012), brass, 1.4, 0.3, -0.62, works)

  const pitch = (i) => -LEN / 2 + 0.07 + ((LEN - 0.14) * i) / (TEETH - 1)
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
  // the pins: the tune first, then the inner voices, which only show
  const pins = TUNES[theme].map(([s, midi]) => ({ s, tooth: midi - LOW, midi }))
  for (let i = 0; i < 230; i++) pins.push({ s: Math.floor(hash(i, 1, 9) * STEPS) + 0.5 * (i % 2), tooth: Math.floor(hash(i, 2, 9) * TEETH) })
  const pinMesh = new THREE.InstancedMesh(own(new THREE.CylinderGeometry(0.0075, 0.0105, 0.048, 6)), steel, pins.length)
  pins.forEach((p, i) => {
    const a = Math.PI / 2 - (p.s / STEPS) * Math.PI * 2 // it meets the comb when the drum has turned s steps
    m4.compose(v3.set(pitch(p.tooth), Math.cos(a) * (R + 0.018), Math.sin(a) * (R + 0.018)), q4.setFromEuler(e3.set(a, 0, 0)), one)
    pinMesh.setMatrixAt(i, m4)
  })
  drum.add(pinMesh); trash.push(pinMesh)

  // the comb: long teeth for the low notes
  const comb = new THREE.Group()
  comb.position.set(0.28, CY, CZ + R + 0.035)
  works.add(comb)
  const root0 = 0.52
  put(block(LEN + 0.1, 0.07, 0.34, 0.015), steel, 0, -0.02, root0 + 0.15, comb)
  const sign = sheet(1024, 80, (g, w, h) => { g.fillStyle = '#140d0a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "italic 400 52px 'Instrument Serif', serif"; g.fillText(`plgk  ·  ${WORLDS[theme]}  ·  MMXXVI`, w / 2, h / 2) })
  put(new THREE.PlaneGeometry(1.3, 0.1).rotateX(-Math.PI / 2), std({ map: tex(sign), transparent: true, roughness: 1 }), 0, 0.0165, root0 + 0.09, comb).castShadow = false
  put(block(LEN + 0.02, 0.4, 0.2, 0.02), iron, 0, -0.24, root0 + 0.15, comb)
  for (const x of [-0.66, -0.22, 0.22, 0.66]) screw(x, 0.03, root0 + 0.2, 0.062, comb)
  const teeth = new THREE.InstancedMesh(own(new THREE.BoxGeometry(((LEN - 0.14) / TEETH) * 0.74, 0.02, 1).translate(0, 0, -0.5)), teethSteel, TEETH)
  teeth.instanceMatrix.setUsage(THREE.DynamicDrawUsage); teeth.castShadow = true; teeth.frustumCulled = false
  comb.add(teeth); trash.push(teeth)
  const swing = new Float32Array(TEETH)
  const setTeeth = (t) => {
    for (let i = 0; i < TEETH; i++) {
      const lost = LOST[theme].includes(i)
      m4.compose(v3.set(pitch(i), 0, root0), q4.setFromEuler(e3.set(Math.sin(t * 90 + i) * 0.05 * swing[i], 0, 0)), one.set(1, 1, lost ? 0.16 : root0))
      teeth.setMatrixAt(i, m4)
    }
    one.set(1, 1, 1)
    teeth.instanceMatrix.needsUpdate = true
  }

  // the crank, out through the right side
  const crank = new THREE.Group()
  crank.position.set(W / 2, Y + 0.88, CZ - 0.12)
  root.add(crank)
  put(tube(0.11, 0.04, 28), fine, 0.01, 0, 0, crank); put(tube(0.04, 0.42, 16), steel, 0.2, 0, 0, crank)
  put(block(0.06, 0.62, 0.1, 0.025), fine, 0.4, 0.25, 0, crank)
  put(tube(0.025, 0.2, 12), steel, 0.48, 0.5, 0, crank)
  put(new THREE.SphereGeometry(0.1, 24, 18), trim, 0.62, 0.5, 0, crank).scale.x = 1.45

  // ---- light
  const lights = new THREE.Group()
  // one lamp, high on the left, and the dark; a little cold light from behind draws the edge
  const key = new THREE.SpotLight(look.key, dead ? 620 : 470, 0, 0.42, 0.75, 2), rim = new THREE.DirectionalLight(dead ? '#9a7ad0' : '#8fb0e8', dead ? 1.8 : 1), low = new THREE.DirectionalLight(dead ? '#d8bcc4' : '#ffd0a0', dead ? 1.3 : 0.9)
  key.position.set(-4.4, 7.4, 5.6); rim.position.set(4, 2.6, -5); low.position.set(-1.5, 0.6, 6)
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 3
  Object.assign(key.shadow.camera, { near: 4, far: 18 })
  lights.add(key, key.target, rim, low)
  const glow = new THREE.PointLight(look.glow, 0, 4, 1.6)
  glow.position.set(0, Y + H + 0.35, 0.1)
  root.add(glow)

  // the corners it is measured by (MusicBox parts the text round them)
  const body = [], cover = []
  for (const x of [-1, 1]) for (const z of [-1, 1]) { for (const y of [0, Y + H]) body.push(new THREE.Vector3(x * (W / 2 + 0.16), y, z * (D / 2 + 0.16))); }
  body.push(new THREE.Vector3(W / 2 + 0.76, Y + 1.25, CZ), new THREE.Vector3(W / 2 + 0.76, Y + 0.3, CZ))
  for (const x of [-1, 1]) for (const z of [0, D + 0.06]) cover.push(new THREE.Vector3(x * (W / 2 + 0.06), 0.26, z))

  let was = null
  const a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0)
  return {
    root, lights, body, cover, lid, engrave,
    // turn: how many times the drum has gone round; ajar 0..1; heard(midi, ruined) for each pin of the tune that passes
    update(t, dt, turn, ajar, heard, air = 0) {
      drum.position.x += (0.28 - 0.024 + air * 0.008 - drum.position.x) * (1 - Math.pow(0.002, dt)) // a new air: the drum steps along
      const at = turn * STEPS
      if (was != null && at !== was && Math.abs(at - was) < STEPS) {
        const lo = Math.min(was, at), hi = Math.max(was, at)
        for (const p of pins) if (Math.floor((hi - p.s) / STEPS) > Math.floor((lo - p.s) / STEPS)) {
          swing[p.tooth] = 1
          if (p.midi && at > was) heard?.(p.midi, LOST[theme].includes(p.tooth))
        }
      }
      was = at
      drum.rotation.x = turn * Math.PI * 2
      spring.rotation.x = -turn * Math.PI * 2 * (44 / 40)
      crank.rotation.x = turn * Math.PI * 6 + 0.6
      fan.rotation.y = turn * Math.PI * 60
      for (let i = 0; i < TEETH; i++) swing[i] *= Math.pow(0.004, dt)
      setTeeth(t)
      lid.rotation.x = -ajar * 1.88
      lid.rotation.z = dead ? ajar * 0.05 : 0
      glow.intensity = ajar * look.glows * (dead ? 0.8 + 0.2 * Math.sin(t * 7) * Math.sin(t * 2.3) : 1)
      // from the case to the lid
      a3.set(-W / 2 + 0.18, Y + H - 0.05, 0.1)
      b3.set(-W / 2 + 0.18, 0, D * 0.5).applyEuler(lid.rotation).add(lid.position)
      chain.visible = ajar > 0.02
      chain.position.addVectors(a3, b3).multiplyScalar(0.5)
      b3.sub(a3); chain.scale.set(b3.length(), 1, 1); chain.quaternion.setFromUnitVectors(X, b3.normalize())
    },
    dispose() { trash.forEach((x) => x.dispose()) },
  }
}

// a room for the brass to reflect
export function room(renderer) {
  const p = new THREE.PMREMGenerator(renderer), scene = new RoomEnvironment(), rt = p.fromScene(scene, 0.04)
  scene.dispose(); p.dispose()
  return rt
}
