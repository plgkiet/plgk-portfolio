import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from './logo.js'

/*
  The desk the archive lives on. A real 3D scene with one hole in it: the iPad's glass is drawn
  fully transparent, so the live planet behind the page shows through, and the DOM screen (Retro.jsx)
  is pinned onto that glass with the same camera. Scrolling flies the camera from the desk to the
  point where the glass lands exactly on the screen's own layout box.

  Everything is static, so shadows are baked once and a frame is drawn only when the camera moves.
  Units: 1 ≈ 6 cm. y is up, +z is towards the viewer, the iPad sits at the origin.
*/

const FOV = 30
const RED = '#c8402f', CREAM = '#f3ece0', INK = '#15130e'
const lerp = (a, b, t) => a + (b - a) * t

// ---------- geometry ----------
function rrect(w, h, r, S = THREE.Shape) {
  const s = new S(), x = w / 2, y = h / 2
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0)
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2)
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI)
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5)
  return s
}
// a flat slab lying on the desk, bottom at y = 0, with softly rounded edges
function slab(w, d, h, r, b = 0.02) {
  const g = new THREE.ExtrudeGeometry(rrect(w - b * 2, d - b * 2, Math.max(0.01, r - b)), { depth: h - b * 2, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 14 })
  return g.translate(0, 0, b).rotateX(-Math.PI / 2)
}
// a flat face with 0..1 uvs, for printed or lit surfaces
function face(w, d, r = 0.01) {
  const g = new THREE.ShapeGeometry(rrect(w, d, r), 14)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / d + 0.5)
  return g.rotateX(-Math.PI / 2)
}

// One monstera leaf: stalk joint at the origin, tip towards +y, face towards +z, about 1.35 long.
// A heart with deep splits running in from the rim and a few holes beside the midrib.
const SPLITS = [0.5, 0.86, 1.22, 1.6, 2.0]
function leafRim(a) { // a: angle from the tip, 0..PI
  const r = a < 1.75 ? lerp(1, 0.74, Math.sin((a / 1.75) * Math.PI / 2)) : lerp(0.74, 0.1, ((a - 1.75) / (Math.PI - 1.75)) ** 2.6)
  const tip = Math.max(0, 1 - a / 0.3) * 0.12
  return [Math.sin(a) * r, Math.cos(a) * (r + tip)]
}
function leafGeo() {
  const side = []
  const add = (x, y) => side.push([x, y])
  let a = 0.02
  SPLITS.forEach((c, i) => {
    const gap = 0.05 + (i % 2) * 0.015
    for (; a < c - gap; a += 0.05) add(...leafRim(a))
    // the slit: in along one edge, round the end, out along the other
    const [rx, ry] = leafRim(c), mx = 0, my = ry * 0.62 - 0.02
    const deep = 0.34 + (i % 2) * 0.1
    const ix = lerp(mx, rx, deep), iy = lerp(my, ry, deep), l = Math.hypot(rx - mx, ry - my), nx = -(ry - my) / l, ny = (rx - mx) / l
    add(...leafRim(c - gap)); add(ix + nx * 0.022, iy + ny * 0.022); add(ix - (rx - mx) / l * 0.02, iy - (ry - my) / l * 0.02); add(ix - nx * 0.022, iy - ny * 0.022); add(...leafRim(c + gap))
    a = c + gap + 0.04
  })
  for (; a < Math.PI; a += 0.05) add(...leafRim(a))
  const pts = [...side.map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(0, 0), ...side.slice().reverse().map(([x, y]) => new THREE.Vector2(-x, y))]
  const sh = new THREE.Shape(pts)
  ;[[0.13, 0.56, 0.75], [0.15, 0.3, 0.95], [0.15, 0.06, 1.2]].forEach(([x, y, t]) => [1, -1].forEach((k) => {
    sh.holes.push(new THREE.Path().absellipse(x * k, y, 0.075, 0.026, 0, Math.PI * 2, true, (Math.PI / 2 - t) * k))
  }))
  // extra vertices inside, so the blade can arch instead of folding along long triangles
  let g = new TessellateModifier(0.13, 5).modify(new THREE.ShapeGeometry(sh, 8))
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i)
    uv.setXY(i, x / 1.8 + 0.5, (y + 0.65) / 1.85)
    p.setZ(i, Math.abs(x) * 0.2 - x * x * 0.34 - y * y * 0.2 + Math.sin(y * 9 + Math.abs(x) * 5) * 0.012)
  }
  g.deleteAttribute('normal')
  g = mergeVertices(g, 1e-4)
  g.computeVertexNormals()
  return g
}

// ---------- drawn textures ----------
function paint(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
function logo(x, cx, cy, w, color) {
  const k = w / LOGO_VB_W
  x.save(); x.translate(cx - w / 2, cy - w * 0.23); x.scale(k, k)
  x.fillStyle = color; x.fill(new Path2D(logoPath), 'evenodd'); x.restore()
}
// the little planet with trees and the red car, used on the screens and the notebook
function planet(x, cx, cy, r, line) {
  x.save(); x.translate(cx, cy)
  const tree = (a, s) => {
    x.save(); x.rotate(a); x.translate(0, -r)
    if (line) { x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -s * 0.4); x.moveTo(-s * 0.35, -s * 0.35); x.lineTo(0, -s * 1.2); x.lineTo(s * 0.35, -s * 0.35); x.closePath(); x.stroke() }
    else { x.fillStyle = '#7a5a3a'; x.fillRect(-s * 0.07, -s * 0.45, s * 0.14, s * 0.5); x.fillStyle = '#4f7a4a'; x.beginPath(); x.moveTo(-s * 0.36, -s * 0.35); x.lineTo(0, -s * 1.25); x.lineTo(s * 0.36, -s * 0.35); x.fill() }
    x.restore()
  }
  ;[-1.9, -1.2, -0.75, -0.4, 0.45, 0.8, 1.3, 2.1, 2.7, -2.6].forEach((a, i) => tree(a, r * (0.2 + (i % 3) * 0.05)))
  x.beginPath(); x.arc(0, 0, r, 0, 7)
  if (line) x.stroke()
  else {
    x.fillStyle = '#a9b56e'; x.fill(); x.save(); x.clip()
    x.fillStyle = '#7fb4bd'
    ;[[-0.5, 0.2, 0.42, 0.28], [0.45, -0.25, 0.3, 0.4], [0.3, 0.62, 0.34, 0.18]].forEach(([a, b, c, d]) => { x.beginPath(); x.ellipse(a * r, b * r, c * r, d * r, 0.5, 0, 7); x.fill() })
    x.fillStyle = '#e3cfa8'; x.fillRect(-r * 0.05, -r, r * 0.1, r * 2)
    x.restore()
  }
  x.fillStyle = RED
  x.beginPath(); x.roundRect(-r * 0.2, -r * 1.14, r * 0.4, r * 0.12, r * 0.03); x.fill()
  x.fillStyle = line ? RED : CREAM; x.fillRect(-r * 0.08, -r * 1.25, r * 0.16, r * 0.12)
  x.restore()
}

function feltTex() {
  const t = paint(512, 512, (x, w, h) => {
    x.fillStyle = '#2b2a28'; x.fillRect(0, 0, w, h)
    for (let i = 0; i < 26000; i++) {
      const v = 25 + rand() * 45
      x.fillStyle = `rgba(${v},${v},${v - 3},.5)`; x.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1)
    }
  })
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
const CODE = [
  [0, ['#c792ea', 'export function '], ['#82aaff', 'Planet'], ['#d6d2c8', '({ letter }) {']],
  [1, ['#c792ea', 'const '], ['#d6d2c8', 'crystals = '], ['#82aaff', 'voronoi'], ['#d6d2c8', '('], ['#f78c6c', '150'], ['#d6d2c8', ')']],
  [1, ['#c792ea', 'const '], ['#d6d2c8', 'road = '], ['#82aaff', 'useRoad'], ['#d6d2c8', '(worlds)']],
  [0],
  [1, ['#5f6b62', '// the messenger never gets lost']],
  [1, ['#82aaff', 'useFrame'], ['#d6d2c8', '((_, dt) => {']],
  [2, ['#d6d2c8', 'planet.'], ['#82aaff', 'spin'], ['#d6d2c8', '(dt * '], ['#f78c6c', '0.05'], ['#d6d2c8', ')']],
  [2, ['#d6d2c8', 'car.'], ['#82aaff', 'follow'], ['#d6d2c8', '(road)']],
  [1, ['#d6d2c8', '})']],
  [0],
  [1, ['#c792ea', 'return '], ['#d6d2c8', '(']],
  [2, ['#f07178', '<World'], ['#ffcb6b', ' trees'], ['#d6d2c8', '={'], ['#f78c6c', '240'], ['#d6d2c8', '}'], ['#f07178', '>']],
  [3, ['#f07178', '<Messenger'], ['#ffcb6b', ' carries'], ['#d6d2c8', '={letter}'], ['#f07178', ' />']],
  [3, ['#f07178', '<Dog'], ['#ffcb6b', ' goodBoy'], ['#f07178', ' />']],
  [2, ['#f07178', '</World>']],
  [1, ['#d6d2c8', ')']],
  [0, ['#d6d2c8', '}']],
]
const editorTex = () => paint(1600, 1000, (x, w, h) => {
  x.fillStyle = '#181612'; x.fillRect(0, 0, w, h)
  x.fillStyle = '#100f0c'; x.fillRect(0, 0, w, 56); x.fillRect(0, 56, 250, h)
  ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(34 + i * 32, 28, 10, 0, 7); x.fill() })
  x.font = "500 21px 'JetBrains Mono', monospace"; x.textBaseline = 'middle'
  x.fillStyle = '#181612'; x.fillRect(250, 8, 210, 48); x.fillStyle = CREAM; x.fillText('Planet.jsx', 285, 32)
  ;['src', '  Planet.jsx', '  Messenger.jsx', '  Dog.jsx', '  Crystals.jsx', '  Letter.jsx', '  Desk.jsx', 'public', 'package.json'].forEach((t, i) => {
    if (i === 1) { x.fillStyle = '#2a261e'; x.fillRect(0, 80 + i * 38, 250, 38) }
    x.fillStyle = i === 1 ? CREAM : '#8d867a'; x.fillText(t, 24, 99 + i * 38)
  })
  CODE.forEach(([ind, ...parts], i) => {
    const y = 104 + i * 46
    x.fillStyle = '#4e493f'; x.fillText(String(i + 1).padStart(2), 274, y)
    let px = 326 + ind * 26
    parts.forEach(([c, t]) => { x.fillStyle = c; x.fillText(t, px, y); px += x.measureText(t).width })
  })
  // live preview
  x.fillStyle = '#0b0a08'; x.fillRect(1010, 56, w - 1010, h)
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(243,236,224,${rand()})`; x.fillRect(1010 + rand() * 590, 56 + rand() * 900, 2, 2) }
  planet(x, 1305, 540, 190)
  x.fillStyle = RED; x.fillRect(0, h - 36, w, 36); x.fillStyle = CREAM; x.font = "500 19px 'JetBrains Mono', monospace"
  x.fillText('main   0 errors   60 fps', 24, h - 17)
})
const phoneTex = () => paint(560, 1180, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a1710'); g.addColorStop(0.55, '#b5532f'); g.addColorStop(1, '#e9b97e')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  planet(x, w / 2, h * 1.02, 300)
  x.textAlign = 'center'; x.fillStyle = CREAM
  x.font = "500 30px 'Archivo', sans-serif"; x.fillText(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), w / 2, 160)
  x.font = "700 150px 'Archivo', sans-serif"; x.fillText(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), w / 2, 300)
  x.fillStyle = 'rgba(20,14,10,.62)'; x.beginPath(); x.roundRect(28, 380, w - 56, 124, 34); x.fill()
  x.fillStyle = RED; x.beginPath(); x.roundRect(48, 404, 76, 76, 18); x.fill(); logo(x, 86, 442, 58, CREAM)
  x.textAlign = 'left'; x.fillStyle = CREAM; x.font = "700 27px 'Archivo', sans-serif"; x.fillText('The messenger', 144, 432)
  x.font = "400 25px 'Archivo', sans-serif"; x.fillText('Almost there with your letter!', 144, 468)
  x.fillStyle = '#000'; x.beginPath(); x.roundRect(w / 2 - 75, 28, 150, 42, 21); x.fill()
})
const pageTex = () => paint(800, 1130, (x, w, h) => {
  x.fillStyle = '#f1e8d6'; x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(21,19,14,.16)'
  for (let a = 40; a < w; a += 38) for (let b = 40; b < h; b += 38) x.fillRect(a, b, 3, 3)
  x.fillStyle = INK; x.font = "italic 76px 'Instrument Serif', serif"; x.fillText('worlds to build', 70, 130)
  x.strokeStyle = RED; x.lineWidth = 5; x.beginPath(); x.moveTo(70, 156); x.quadraticCurveTo(270, 138, 480, 154); x.stroke()
  x.font = "italic 50px 'Instrument Serif', serif"
  ;['a planet you can drive on', 'a crystal that opens', 'one good letter', 'coffee'].forEach((t, i) => {
    const y = 235 + i * 72
    x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(74, y - 30, 32, 32)
    if (i < 3) { x.strokeStyle = RED; x.lineWidth = 6; x.beginPath(); x.moveTo(76, y - 16); x.lineTo(90, y - 2); x.lineTo(118, y - 42); x.stroke() }
    x.fillStyle = INK; x.fillText(t, 134, y)
  })
  x.strokeStyle = INK; x.lineWidth = 4; planet(x, 400, 830, 165, true)
})
const envTex = () => paint(900, 600, (x, w, h) => {
  x.fillStyle = '#e8dcc4'; x.fillRect(0, 0, w, h)
  const g = x.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, '#dccfb3'); g.addColorStop(1, '#cdbf9f')
  x.strokeStyle = 'rgba(60,44,24,.28)'; x.lineWidth = 3
  x.beginPath(); x.moveTo(0, h); x.lineTo(w / 2, h * 0.45); x.lineTo(w, h); x.stroke()
  x.shadowColor = 'rgba(40,26,10,.4)'; x.shadowBlur = 16; x.shadowOffsetY = 5
  x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w / 2, h * 0.58); x.fill()
})
const sealTex = () => paint(256, 256, (x) => {
  x.fillStyle = '#8f2f22'; x.fillRect(0, 0, 256, 256)
  x.strokeStyle = '#6e2218'; x.lineWidth = 9; x.beginPath(); x.arc(128, 128, 100, 0, 7); x.stroke()
  logo(x, 128, 128, 140, '#e8d3b8')
})
const coffeeTex = () => paint(512, 512, (x, w) => {
  const c = w / 2, g = x.createRadialGradient(c, c, 20, c, c, c)
  g.addColorStop(0, '#b87a45'); g.addColorStop(0.8, '#8a4f26'); g.addColorStop(1, '#4a2510')
  x.fillStyle = g; x.fillRect(0, 0, w, w)
  // latte art: the logo poured in milk, with a soft edge where it bleeds into the crema
  x.strokeStyle = 'rgba(240,220,188,.5)'; x.lineWidth = 9; x.beginPath(); x.arc(c, c, 218, 0, 7); x.stroke()
  const k = 350 / LOGO_VB_W, art = new Path2D(logoPath)
  x.translate(c - 175, c - (LOGO_VB_H * k) / 2); x.scale(k, k)
  x.lineJoin = 'round'
  x.shadowColor = '#e9c79a'; x.shadowBlur = 14
  x.strokeStyle = x.fillStyle = '#f6e6cb'; x.lineWidth = 2.6
  x.stroke(art); x.fill(art, 'evenodd')
})
const leafTex = () => paint(512, 512, (x, w, h) => {
  const X = (a) => (a / 1.8 + 0.5) * w, Y = (b) => h - ((b + 0.65) / 1.85) * h
  const g = x.createRadialGradient(X(0), Y(0.2), 10, X(0), Y(0.2), w * 0.55)
  g.addColorStop(0, '#3f7a3c'); g.addColorStop(0.6, '#2f6634'); g.addColorStop(1, '#24532c')
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.strokeStyle = '#a9c983'; x.lineCap = 'round'
  x.lineWidth = 6; x.beginPath(); x.moveTo(X(0), Y(0)); x.lineTo(X(0), Y(1.1)); x.stroke()
  // side veins run down the middle of each lobe, between the splits
  x.lineWidth = 2.4; x.globalAlpha = 0.75
  ;[0.3, 0.68, 1.04, 1.4, 1.8, 2.3].forEach((a) => [1, -1].forEach((k) => {
    const [rx, ry] = leafRim(a)
    x.beginPath(); x.moveTo(X(0), Y(Math.max(0, ry * 0.62 - 0.04))); x.quadraticCurveTo(X(rx * 0.5 * k), Y(ry * 0.78), X(rx * 0.94 * k), Y(ry * 0.95)); x.stroke()
  }))
})
// the ID card: portrait, name, barcode, a pixel code and the planet
const cardTex = () => paint(1300, 850, (x, w, h) => {
  const PINK = '#f0896f'
  x.fillStyle = '#15130f'; x.fillRect(0, 0, w, h)
  x.fillStyle = RED; x.fillRect(0, h - 150, w, 92)
  x.fillStyle = CREAM; x.fillRect(0, h - 58, w, 58)
  // portrait: the messenger
  x.strokeStyle = PINK; x.lineWidth = 6; x.strokeRect(44, 44, 330, 430)
  x.save(); x.beginPath(); x.rect(47, 47, 324, 424); x.clip()
  for (let y = 50; y < 474; y += 14) { x.fillStyle = 'rgba(240,137,111,.13)'; x.fillRect(47, y, 324, 5) }
  x.fillStyle = RED; x.beginPath(); x.roundRect(84, 372, 250, 160, 40); x.fill()
  x.fillStyle = '#e0a878'; x.fillRect(180, 330, 58, 60); x.beginPath(); x.roundRect(114, 168, 190, 190, 22); x.fill()
  x.fillStyle = '#28323a'; x.beginPath(); x.roundRect(100, 122, 218, 88, 20); x.fill(); x.fillRect(100, 190, 28, 60); x.fillRect(290, 190, 28, 60)
  x.fillStyle = INK; x.fillRect(154, 252, 20, 28); x.fillRect(244, 252, 20, 28)
  x.strokeStyle = INK; x.lineWidth = 7; x.beginPath(); x.arc(209, 296, 26, 0.35, Math.PI - 0.35); x.stroke()
  x.fillStyle = CREAM; x.fillRect(246, 420, 62, 42); x.strokeStyle = '#8f2f22'; x.lineWidth = 4; x.beginPath(); x.moveTo(246, 420); x.lineTo(277, 444); x.lineTo(308, 420); x.stroke()
  x.restore()
  x.textBaseline = 'alphabetic'
  logo(x, 580, 118, 330, PINK)
  // barcode
  x.fillStyle = PINK
  for (let a = 900; a < 1250;) { const b = 3 + Math.floor(rand() * 4) * 3; x.fillRect(a, 48, b, 96); a += b + 4 + Math.floor(rand() * 3) * 3 }
  x.font = "500 24px 'JetBrains Mono', monospace"; x.fillText('BINH DUONG, VN  /  10.98 N 106.65 E', 414, 222)
  x.fillRect(414, 242, 836, 4)
  x.fillStyle = CREAM; x.font = "800 74px 'Archivo', sans-serif"; x.fillText('Pham Le Gia Kiet', 410, 326, 836)
  x.fillStyle = PINK; x.font = "500 34px 'JetBrains Mono', monospace"; x.fillText('Creative developer', 414, 380)
  // pixel code
  for (let a = 0; a < 17; a++) for (let b = 0; b < 9; b++) if (rand() > 0.48) x.fillRect(414 + a * 25, 416 + b * 25, 23, 23)
  x.strokeStyle = CREAM; x.lineWidth = 5; planet(x, 1075, 560, 78, true)
  x.fillStyle = CREAM; x.font = "800 64px 'Archivo', sans-serif"; x.fillText('PLGK-2026', 44, 556, 330)
  x.fillStyle = PINK; x.font = "500 26px 'JetBrains Mono', monospace"; x.fillText('PLGK Portfolio, dept.', 44, 604); x.fillText('of worlds', 44, 640)
  x.fillStyle = CREAM; x.font = "800 50px 'Archivo', sans-serif"; x.fillText('ACCESS: ALL WORLDS', 44, h - 86)
  for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(760 + i * 62, h - 126); x.lineTo(796 + i * 62, h - 104); x.lineTo(760 + i * 62, h - 82); x.fill() }
  x.fillStyle = INK; x.font = "500 25px 'JetBrains Mono', monospace"; x.fillText('If found, please return to the red car on top of the planet.', 44, h - 20)
})
// clear vinyl: welded edges, a punched slot and a few soft reflections
const sleeveTex = () => paint(1200, 860, (x, w, h) => {
  x.fillStyle = 'rgba(235,240,245,.1)'; x.fillRect(0, 0, w, h)
  x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 7; x.beginPath(); x.roundRect(6, 6, w - 12, h - 12, 44); x.stroke()
  x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 3; x.beginPath(); x.roundRect(30, 30, w - 60, h - 60, 30); x.stroke()
  x.setLineDash([5, 7]); x.lineWidth = 10; x.strokeStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.roundRect(19, 19, w - 38, h - 38, 36); x.stroke(); x.setLineDash([])
  const g = x.createLinearGradient(0, 0, w, h * 0.7)
  ;[[0, 0], [0.2, 0], [0.27, 0.2], [0.34, 0.03], [0.4, 0.13], [0.43, 0], [1, 0]].forEach(([a, b]) => g.addColorStop(a, `rgba(255,255,255,${b})`))
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.roundRect(w / 2 - 70, 44, 140, 34, 17); x.fill()
  x.globalCompositeOperation = 'source-over'; x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 5; x.stroke()
})
const strapTex = () => {
  const t = paint(1024, 128, (x, w, h) => {
    x.fillStyle = '#e9dcc3'; x.fillRect(0, 0, w, h)
    x.fillStyle = RED; x.fillRect(0, 7, w, 7); x.fillRect(0, h - 14, w, 7)
    x.textBaseline = 'middle'; x.font = "italic 62px 'Instrument Serif', serif"; x.fillText('plgk portfolio', 30, h / 2 - 2)
    ;[360, 420, 480].forEach((a, i) => { x.fillStyle = i === 1 ? '#5d8a45' : '#7f9c52'; x.beginPath(); x.moveTo(a - 20, 88); x.lineTo(a, 34); x.lineTo(a + 20, 88); x.fill(); x.fillStyle = '#7a5a3a'; x.fillRect(a - 3, 88, 6, 10) })
    logo(x, 640, h / 2 + 4, 150, RED)
    ;[780, 850, 920, 990].forEach((a) => { x.fillStyle = RED; x.beginPath(); x.roundRect(a - 24, 58, 48, 22, 7); x.fill(); x.fillRect(a - 9, 42, 18, 18); x.fillStyle = INK; x.beginPath(); x.arc(a - 13, 82, 7, 0, 7); x.arc(a + 13, 82, 7, 0, 7); x.fill() })
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}
const ROWS = [['esc', 14, 0.62], ["`1234567890-=⌫", 14, 1], ['⇥QWERTYUIOP[]\\', 14, 1], ["⇪ASDFGHJKL;'↩", 13, 1], ['⇧ZXCVBNM,./⇧', 12, 1], ['⌃⌥⌘ ⌘⌥◂▸', 8, 1]]

// ---------- the scene ----------
export function createDesk(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  gl.setClearColor(0, 0)
  gl.toneMapping = THREE.ACESFilmicToneMapping
  gl.toneMappingExposure = 1.05
  gl.shadowMap.enabled = true
  gl.shadowMap.type = THREE.VSMShadowMap
  gl.shadowMap.autoUpdate = false
  const scene = new THREE.Scene()
  const pm = new THREE.PMREMGenerator(gl)
  const room = new RoomEnvironment()
  const env = pm.fromScene(room, 0.03)
  scene.environment = env.texture
  scene.environmentIntensity = 0.32
  room.dispose(); pm.dispose()
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80)

  const key = new THREE.DirectionalLight('#ffdcae', 3.4)
  key.position.set(-7, 11, -5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 10, bottom: -10, near: 1, far: 34 })
  key.shadow.radius = 7; key.shadow.blurSamples = 20; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02
  const rim = new THREE.DirectionalLight('#8fb0c8', 0.5)
  rim.position.set(8, 6, 6)
  scene.add(key, rim)

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...o })
  const put = (parent, g, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  const lit = (map, k = 1) => new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: map, emissiveIntensity: k, roughness: 0.4, envMapIntensity: 0.4 })
  const M = {
    alu: std({ color: '#8f8d8a', metalness: 0.85, roughness: 0.42 }),
    dark: std({ color: '#3a3938', metalness: 0.8, roughness: 0.4 }),
    black: std({ color: '#0b0b0b', roughness: 0.3 }),
    key: std({ color: '#161616', roughness: 0.62 }),
    white: std({ color: '#efece6', roughness: 0.35 }),
    cream: std({ color: '#e6d9c0', roughness: 0.5 }),
    red: std({ color: RED, roughness: 0.38 }),
    steel: std({ color: '#c9c6c0', metalness: 0.9, roughness: 0.25 }),
  }

  // the mat floats in the page's own starry dark: nothing is drawn around it, so the canvas stays clear there
  const felt = feltTex(); felt.repeat.set(9, 6)
  const mat = put(scene, slab(14.6, 10, 0.05, 0.3, 0.015), std({ color: '#2f2e2b', roughness: 0.95 }), 0, -0.05, -1.15)
  put(mat, face(14.5, 9.9, 0.28), std({ map: felt, bumpMap: felt, bumpScale: 1.4, roughness: 1 }), 0, 0.051, 0).castShadow = false

  // MacBook, open behind the iPad
  const mac = new THREE.Group(); scene.add(mac)
  {
    const w = 5.2, d = 3.6
    put(mac, slab(w, d, 0.15, 0.2, 0.03), M.alu)
    put(mac, face(w * 0.86, d * 0.47, 0.06), M.black, 0, 0.152, -d * 0.19).castShadow = false
    const kw = w * 0.845, kx0 = -kw / 2, rows = ROWS.length, kh = (d * 0.455) / 5.62
    const cells = []
    let z = -d * 0.19 - (d * 0.455) / 2
    ROWS.forEach(([t, n, hh], r) => {
      const chars = r === 0 ? ['esc', ...Array.from({ length: 13 }, (_, i) => (i < 12 ? `F${i + 1}` : ''))] : [...t]
      const wt = chars.map((c, i) => (r === rows - 1 && c === ' ' ? 4.6 : r > 0 && (i === 0 || i === chars.length - 1) && r < rows - 1 ? [0, 1, 1.4, 1.8, 2.3][r] : 1))
      const sum = wt.reduce((a, b) => a + b, 0)
      let x = kx0
      chars.forEach((c, i) => { const cw = (kw * wt[i]) / sum; cells.push([x + cw / 2, z + (kh * hh) / 2, cw - 0.035, kh * hh - 0.035, c]); x += cw })
      z += kh * hh
    })
    const keys = new THREE.InstancedMesh(slab(1, 1, 0.035, 0.12, 0.012), M.key, cells.length)
    const m4 = new THREE.Matrix4()
    cells.forEach(([x, zz, a, b], i) => keys.setMatrixAt(i, m4.makeScale(a, 1, b).setPosition(x, 0.153, zz)))
    keys.receiveShadow = true
    mac.add(keys)
    // the legends are one printed sheet lying on the caps
    const lw = kw, ld = d * 0.455
    const legends = paint(1400, Math.round((1400 * ld) / lw), (x, W) => {
      const k = W / lw
      x.fillStyle = '#d9d6cf'; x.textAlign = 'center'; x.textBaseline = 'middle'
      cells.forEach(([cx, cz, , , c]) => { x.font = `500 ${c.length > 1 ? 15 : 27}px 'Archivo', sans-serif`; x.fillText(c, (cx + lw / 2) * k, (cz + d * 0.19 + ld / 2) * k) })
    })
    put(mac, face(lw, ld), new THREE.MeshStandardMaterial({ map: legends, transparent: true, roughness: 0.7 }), 0, 0.191, -d * 0.19).castShadow = false
    put(mac, face(w * 0.4, d * 0.32, 0.07), std({ color: '#858380', metalness: 0.7, roughness: 0.5 }), 0, 0.152, d * 0.29).castShadow = false
    // a planet sticker on the palm rest
    const stick = paint(256, 256, (x) => { x.fillStyle = CREAM; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.fillStyle = INK; x.beginPath(); x.arc(128, 128, 114, 0, 7); x.fill(); planet(x, 128, 146, 66) })
    const sk = put(mac, face(0.7, 0.7, 0.34), new THREE.MeshStandardMaterial({ map: stick, transparent: true, roughness: 0.4 }), 1.95, 0.154, d * 0.31); sk.castShadow = false; sk.rotation.y = -0.25
    const lid = new THREE.Group()
    lid.position.set(0, 0.13, -d / 2 + 0.05); lid.rotation.x = Math.PI / 2 - 0.42
    mac.add(lid)
    // built flat with its hinge at z = 0, face up, then swung open
    put(lid, slab(w, d, 0.08, 0.2, 0.03), M.alu, 0, -0.08, -d / 2)
    put(lid, face(w - 0.06, d - 0.06, 0.18), M.black, 0, 0.002, -d / 2).castShadow = false
    put(lid, face(w - 0.26, d - 0.34, 0.09), lit(editorTex(), 0.95), 0, 0.005, -d / 2 - 0.02).castShadow = false
  }

  // iPhone
  const phone = new THREE.Group(); scene.add(phone)
  put(phone, slab(1.2, 2.5, 0.14, 0.2, 0.035), M.dark)
  put(phone, face(1.14, 2.44, 0.18), M.black, 0, 0.142, 0).castShadow = false
  put(phone, face(1.07, 2.37, 0.15), lit(phoneTex(), 0.9), 0, 0.144, 0).castShadow = false

  // coffee: saucer, cup, handle, latte
  const cup = new THREE.Group(); scene.add(cup)
  {
    const lathe = (pts) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 64)
    const glaze = std({ color: '#d9c8a8', roughness: 0.28, side: THREE.DoubleSide })
    put(cup, lathe([[0, 0.03], [0.55, 0.03], [0.62, 0.08], [1.0, 0.16], [1.12, 0.22], [1.14, 0.2], [1.02, 0.11], [0.6, 0], [0, 0]]), glaze)
    put(cup, lathe([[0, 0.09], [0.42, 0.09], [0.56, 0.2], [0.7, 0.5], [0.76, 0.86], [0.775, 0.88], [0.75, 0.89], [0.72, 0.86], [0.66, 0.5], [0.5, 0.24], [0, 0.2]]), glaze)
    const top = put(cup, face(1.42, 1.42, 0.7), std({ map: coffeeTex(), roughness: 0.35 }), 0, 0.78, 0)
    top.castShadow = false; top.rotation.y = 0.45 // the cup is turned, the logo still faces you
    // both ends stop inside the wall's thickness, so nothing pokes through into the coffee
    const V = (x, y) => new THREE.Vector3(x, y, 0)
    put(cup, new THREE.TubeGeometry(new THREE.CubicBezierCurve3(V(0.722, 0.71), V(1.22, 0.86), V(1.12, 0.2), V(0.615, 0.37)), 40, 0.06, 16), glaze)
    const s = put(cup, new THREE.CapsuleGeometry(0.035, 1.1, 6, 12), M.steel, 0.35, 0.27, 0.86); s.rotation.set(0, 0.35, Math.PI / 2 - 0.05)
    const b = put(cup, new THREE.SphereGeometry(0.15, 24, 12), M.steel, -0.32, 0.25, 1.1); b.scale.set(1.35, 0.35, 0.9); b.rotation.y = 0.35
  }

  // notebook, pencil, the letter
  const book = new THREE.Group(); scene.add(book)
  put(book, slab(2.56, 3.56, 0.12, 0.12, 0.03), std({ color: '#2a1d16', roughness: 0.75 }))
  put(book, slab(2.44, 3.44, 0.06, 0.08, 0.01), M.cream, 0, 0.11, 0)
  put(book, face(2.42, 3.42, 0.08), std({ map: pageTex(), roughness: 0.9 }), 0, 0.172, 0).castShadow = false
  for (let i = 0; i < 15; i++) { const r = put(book, new THREE.TorusGeometry(0.1, 0.018, 8, 20), M.steel, -1.05 + i * 0.15, 0.14, -1.74); r.rotation.y = Math.PI / 2 }
  const pencil = new THREE.Group(); scene.add(pencil)
  { const a = put(pencil, new THREE.CylinderGeometry(0.075, 0.075, 2.3, 24), M.white); const t = put(pencil, new THREE.ConeGeometry(0.075, 0.24, 24), M.white, 0, 1.27, 0); a.rotation.y = t.rotation.y = 0; put(pencil, new THREE.CylinderGeometry(0.0765, 0.0765, 0.03, 24), M.steel, 0, -0.95, 0) }
  const letter = new THREE.Group(); scene.add(letter)
  put(letter, slab(2.5, 1.66, 0.05, 0.04, 0.012), M.cream)
  put(letter, face(2.48, 1.64, 0.03), std({ map: envTex(), roughness: 0.85 }), 0, 0.052, 0).castShadow = false
  put(letter, new THREE.CylinderGeometry(0.2, 0.215, 0.04, 40), std({ color: '#8f2f22', roughness: 0.35 }), 0, 0.07, 0.1)
  put(letter, face(0.38, 0.38, 0.19), std({ map: sealTex(), roughness: 0.35 }), 0, 0.092, 0.1).castShadow = false

  // the messenger's red car, as a desk toy
  const car = new THREE.Group(); scene.add(car)
  {
    put(car, slab(0.72, 1.34, 0.26, 0.16, 0.06), M.red, 0, 0.12, 0)
    put(car, slab(0.6, 0.62, 0.05, 0.08, 0.02), std({ color: '#5a3322' }), 0, 0.36, 0.14)
    put(car, slab(0.56, 0.16, 0.2, 0.05, 0.03), std({ color: '#8a5130' }), 0, 0.36, 0.42)
    put(car, slab(0.6, 0.04, 0.24, 0.015, 0.01), M.cream, 0, 0.36, -0.2)
    ;[[-0.35, -0.4], [0.35, -0.4], [-0.35, 0.42], [0.35, 0.42]].forEach(([x, z]) => {
      const t = put(car, new THREE.CylinderGeometry(0.16, 0.16, 0.13, 24), M.black, x, 0.16, z); t.rotation.z = Math.PI / 2
      const c = put(car, new THREE.CylinderGeometry(0.08, 0.08, 0.14, 20), M.cream, x, 0.16, z); c.rotation.z = Math.PI / 2
    })
    ;[-0.22, 0.22].forEach((x) => { const l = put(car, new THREE.SphereGeometry(0.07, 16, 12), M.cream, x, 0.27, -0.65); l.scale.z = 0.5 })
    put(car, slab(0.34, 0.3, 0.3, 0.05, 0.03), std({ color: '#e0a878' }), 0, 0.42, 0.16)
    put(car, slab(0.38, 0.34, 0.12, 0.06, 0.03), std({ color: '#28323a' }), 0, 0.7, 0.16)
  }

  // earbuds case
  const buds = put(scene, slab(1.0, 0.8, 0.34, 0.33, 0.14), M.white)

  // potted monstera
  const plant = new THREE.Group(); scene.add(plant)
  {
    const clay = std({ color: '#b9603c', roughness: 0.8 })
    put(plant, new THREE.CylinderGeometry(0.62, 0.46, 0.8, 40), clay, 0, 0.4, 0)
    put(plant, new THREE.CylinderGeometry(0.67, 0.65, 0.16, 40), std({ color: '#c46a44', roughness: 0.8 }), 0, 0.78, 0)
    put(plant, new THREE.CylinderGeometry(0.56, 0.56, 0.02, 32), std({ color: '#2c1c12', roughness: 1 }), 0, 0.862, 0)
    const blade = leafGeo(), green = std({ map: leafTex(), roughness: 0.42, side: THREE.DoubleSide }), stalk = std({ color: '#5d8a45', roughness: 0.6 })
    const out = new THREE.Vector3(), tip = new THREE.Vector3(), nor = new THREE.Vector3(), sideV = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    // [direction, reach, height, size, droop]: big low leaves outside, young ones upright in the middle
    ;[[0.35, 0.62, 1.55, 0.86, 0.42], [1.4, 0.6, 1.4, 0.8, 0.5], [2.45, 0.66, 1.6, 0.88, 0.4], [3.5, 0.6, 1.45, 0.82, 0.45], [4.5, 0.62, 1.7, 0.8, 0.3], [5.45, 0.6, 1.5, 0.84, 0.45], [0.95, 0.3, 2.15, 0.66, 0.12], [3.0, 0.3, 2.25, 0.7, 0.1], [5.0, 0.28, 2.4, 0.6, 0.02]].forEach(([a, reach, y0, size, droop]) => {
      const y = y0 + 0.4 // high enough to leave the pot in view
      out.set(Math.cos(a), 0, Math.sin(a))
      const end = out.clone().multiplyScalar(reach).setY(y)
      put(plant, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(out.clone().multiplyScalar(0.08).setY(0.85), out.clone().multiplyScalar(reach * 0.35).setY(y * 0.95), end), 16, 0.028, 8), stalk)
      tip.copy(out).multiplyScalar(Math.cos(droop)).addScaledVector(up, -Math.sin(droop))
      nor.copy(up).addScaledVector(tip, -up.dot(tip)).normalize()
      sideV.crossVectors(tip, nor)
      const l = put(plant, blade, green)
      l.matrixAutoUpdate = false
      l.matrix.makeBasis(sideV, tip, nor).scale(new THREE.Vector3(size, size, size)).setPosition(end)
    })
  }

  // name badge: an ID card in a clear sleeve, on a lanyard looped behind the coffee
  const badge = new THREE.Group(); scene.add(badge)
  {
    const id = new THREE.Group(); id.position.set(0.05, 0, 0.95); id.rotation.y = -0.2; badge.add(id)
    put(id, slab(2.42, 1.58, 0.035, 0.08, 0.008), M.cream, 0, 0.015, 0.11)
    put(id, face(2.4, 1.56, 0.075), std({ map: cardTex(), roughness: 0.5 }), 0, 0.052, 0.11).castShadow = false
    const sl = put(id, face(2.74, 1.98, 0.1), new THREE.MeshPhysicalMaterial({ map: sleeveTex(), transparent: true, depthWrite: false, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.1 }), 0, 0.075, 0)
    sl.castShadow = false

    // the strap: a flat ribbon following a curve on the desk, lifted a little where it crosses itself
    const curve = new THREE.CatmullRomCurve3([
      [0.22, 0.1, -0.95], [0.62, 0.06, -1.9], [1.22, 0.05, -3.2], [0.95, 0.07, -4.6], [-0.35, 0.12, -5.25], [-1.95, 0.06, -5.0], [-2.2, 0.04, -4.45],
      [-1.35, 0.05, -4.2], [-0.2, 0.09, -4.15], [0.52, 0.05, -3.5], [0.6, 0.12, -2.5], [0.42, 0.14, -1.7], [0.22, 0.13, -0.95],
    ].map((a) => new THREE.Vector3(...a)), false, 'centripetal')
    const N = 220, W = 0.17, len = curve.getLength(), pos = [], uvs = [], idx = []
    const a = new THREE.Vector3(), d = new THREE.Vector3()
    for (let i = 0; i <= N; i++) {
      curve.getPointAt(i / N, a); curve.getTangentAt(i / N, d)
      const l = Math.hypot(d.x, d.z), nx = -d.z / l, nz = d.x / l
      pos.push(a.x - nx * W, a.y, a.z - nz * W, a.x + nx * W, a.y, a.z + nz * W)
      uvs.push(((i / N) * len) / 2.72, 1, ((i / N) * len) / 2.72, 0)
      if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals()
    put(badge, g, std({ map: strapTex(), roughness: 0.85, side: THREE.DoubleSide }))

    // crimp, split ring, clasp
    const cr = put(badge, slab(0.42, 0.34, 0.12, 0.05, 0.03), M.red, 0.22, 0.05, -0.86); cr.rotation.y = 0.05
    const ring = (r, t, x, y, z) => { const o = put(badge, new THREE.TorusGeometry(r, t, 12, 40), M.steel, x, y, z); o.rotation.x = Math.PI / 2; return o }
    ring(0.15, 0.022, 0.22, 0.1, -0.58)
    const c1 = put(badge, new THREE.CapsuleGeometry(0.055, 0.16, 6, 14), M.steel, 0.225, 0.11, -0.32); c1.rotation.x = Math.PI / 2
    const hook = ring(0.12, 0.028, 0.235, 0.1, -0.1); hook.scale.set(0.8, 1.25, 1)
    // charms on the split ring: a star and a tiny planet
    const chain = (x0, z0, x1, z1) => { for (let i = 0; i < 4; i++) { const t = i / 3, o = ring(0.035, 0.01, lerp(x0, x1, t), 0.07, lerp(z0, z1, t)); if (i % 2) o.rotation.x = 0.3 } }
    chain(0.36, -0.52, 0.52, -0.42)
    const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.075 : 0.17, t = (i / 10) * Math.PI * 2 + 0.3; return new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r) }))
    put(badge, new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }).rotateX(-Math.PI / 2), M.steel, 0.7, 0.03, -0.35)
    chain(0.08, -0.52, -0.08, -0.4)
    put(badge, new THREE.IcosahedronGeometry(0.17, 1), std({ color: '#8fa85a', flatShading: true }), -0.24, 0.17, -0.32)
    const band = ring(0.25, 0.012, -0.24, 0.17, -0.32); band.rotation.x = Math.PI / 2 - 0.35
  }

  // ---------- the iPad: rebuilt when the screen's proportions change ----------
  const pad = new THREE.Group(); scene.add(pad)
  const hole = new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: true, blending: THREE.NoBlending, toneMapped: false })
  const TOP = 0.13
  let ratio = 0, X = 2, Z = 1.55
  const place = (o, x, z, ry = 0) => { o.position.x = x; o.position.z = z; o.rotation.y = ry }
  function shape(r) {
    ratio = r
    if (r >= 1) { X = 2; Z = 2 / r } else { Z = 2; X = 2 * r }
    pad.children.forEach((c) => c.geometry.dispose()); pad.clear()
    const b = 0.15, sr = 0.05 * 2 * Math.max(X, Z)
    put(pad, slab((X + b) * 2 + 0.03, (Z + b) * 2 + 0.03, TOP, sr + b, 0.035), M.dark)
    const s = rrect((X + b) * 2 - 0.03, (Z + b) * 2 - 0.03, sr + b - 0.015); s.holes.push(rrect(X * 2, Z * 2, sr, THREE.Path))
    put(pad, new THREE.ShapeGeometry(s, 20).rotateX(-Math.PI / 2), M.black, 0, TOP + 0.002, 0).castShadow = false
    const g = put(pad, face(X * 2, Z * 2, sr), hole, 0, TOP + 0.002, 0); g.castShadow = g.receiveShadow = false
    // the rest is arranged around it
    place(mac, -0.55, -Z - 2.35, 0.07)
    place(phone, X + 1.3, 0.35, -0.16)
    place(cup, X + 2.35, -Z - 1.05, -0.5)
    place(book, -X - 1.95, -0.1, 0.13)
    pencil.position.set(-X - 1.75, 0.25, 0.5); pencil.rotation.set(Math.PI / 2, 0, 0.75, 'YXZ'); pencil.rotation.y = 0.55
    place(letter, -X - 1.2, Z + 0.95, -0.2)
    place(car, X + 0.85, -Z + 0.0 - 0.55, 0.75)
    place(buds, X + 1.35, 2.6, 0.3)
    place(plant, -X - 2.85, -Z - 2.6)
    place(badge, X + 3.5, 0)
    gl.shadowMap.needsUpdate = true
  }

  // ---------- camera ----------
  const T = new THREE.Vector3(), v = new THREE.Vector3()
  let last = ''
  /*
    z: 0 = the whole desk, 1 = the glass fills its layout box. px/py: pointer, a slight lean.
    box: { w, h, cx, cy, sw, sh }, the screen's layout box (size and centre) inside the stage.
    Returns to(u, v): where a point of the glass (0..1) lands in the stage, in px.
  */
  function update(z, px, py, box) {
    const { w, h, cx, cy, sw, sh } = box
    if (Math.abs(w / h - ratio) > 0.004) shape(w / h)
    const unit = w / (X * 2) // px per unit once docked
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const D1 = sh / unit / (2 * half)
    const wide = sw / sh
    const D0 = Math.max(10.5 / wide, 8.2) / (2 * half) * (wide < 1 ? 0.72 : 1.4)
    const k = z * z * (3 - 2 * z)
    // the tilt resolves a little before the push-in ends, so the landing is square on
    const tilt = lerp(0.72, 0, Math.min(1, k * 1.12)) + py * 0.05 * (1 - k)
    const yaw = lerp(-0.2, 0, Math.min(1, k * 1.12)) + px * 0.07 * (1 - k)
    const D = Math.exp(lerp(Math.log(D0), Math.log(D1), k))
    T.set(lerp(0.15, -(cx - sw / 2) / unit, k), TOP, lerp(wide < 1 ? -Z * 1.32 : -Z * 1.32 - 0.75, -(cy - sh / 2) / unit, k))
    const sig = [tilt, yaw, D, T.x, T.z, sw, sh, w].map((n) => n.toFixed(4)).join()
    cam.aspect = wide
    cam.position.set(T.x + D * Math.sin(tilt) * Math.sin(yaw), T.y + D * Math.cos(tilt), T.z + D * Math.sin(tilt) * Math.cos(yaw))
    cam.up.set(-Math.sin(yaw), 0, -Math.cos(yaw))
    cam.lookAt(T)
    cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    if (sig !== last) {
      last = sig
      const dpr = Math.min(devicePixelRatio, 2)
      if (canvas.width !== Math.floor(sw * dpr) || canvas.height !== Math.floor(sh * dpr)) { gl.setPixelRatio(dpr); gl.setSize(sw, sh, false) }
      gl.render(scene, cam)
    }
    return (a, b) => {
      v.set((a - 0.5) * 2 * X, TOP + 0.002, (b - 0.5) * 2 * Z).project(cam)
      return [(v.x * 0.5 + 0.5) * sw, (-v.y * 0.5 + 0.5) * sh]
    }
  }

  return {
    update,
    // compile off the main path, so the first scroll onto the desk does not hitch
    ready: (box) => { shape(box.w / box.h); return gl.compileAsync(scene, cam) },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose()
        const m = o.material
        if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose() }
      })
      env.dispose(); gl.dispose()
    },
  }
}

// CSS matrix that carries a w×h box onto four points: top-left, top-right, bottom-right, bottom-left
export function quadMatrix(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3
  const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det, i = (dx1 * sy - sx * dy1) / det
  const a = x1 - x0 + g * x1, b = x3 - x0 + i * x3, d = y1 - y0 + g * y1, e = y3 - y0 + i * y3
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, i / h, 0, 0, 1, 0, x0, y0, 0, 1].map((n) => +n.toFixed(8)).join()})`
}
