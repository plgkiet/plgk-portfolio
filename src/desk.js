import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bigTree, TRUNK, trunkRadius } from './haunted.js'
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
// the desk has a haunted twin; every texture and prop below asks `dead` which one is being built
let dead = false
let RED = '#c8402f', CREAM = '#f3ece0'
const INK = '#15130e'
const pick = (alive, haunted) => (dead ? haunted : alive)
const HAND = () => pick("italic %px 'Instrument Serif', serif", "%px 'Jacquard 24', serif")
const hand = (px) => HAND().replace('%', px)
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

// A skull, carved like clay: lumps melted together, sockets and nose scooped out. The surface is found by
// walking in from outside along each direction of a sphere; what lies in a hollow is painted dark.
// It takes a quarter of a second, so it is handed out in slices.
function* skullGeo() {
  const len = Math.hypot, { max, min, abs } = Math
  const egg = (x, y, z, cx, cy, cz, a, b, c) => { const k = len((x - cx) / a, (y - cy) / b, (z - cz) / c); return (k - 1) * min(a, b, c) * (k < 1 ? 1 : 0.9) }
  const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 }
  const carve = (a, b, k) => -join(-a, b, k)
  const solid = (X, y, z) => {
    const x = abs(X)
    let d = egg(x, y, z, 0, 0.14, -0.1, 0.41, 0.38, 0.5) // the braincase
    d = join(d, egg(x, y, z, 0, -0.14, 0.18, 0.27, 0.27, 0.24), 0.12) // the face
    d = join(d, egg(x, y, z, 0.245, -0.13, 0.24, 0.1, 0.065, 0.13), 0.07) // cheekbones
    d = join(d, egg(x, y, z, 0.15, 0.065, 0.36, 0.15, 0.045, 0.07), 0.06) // brow
    d = join(d, egg(x, y, z, 0, -0.12, 0.42, 0.035, 0.07, 0.05), 0.05) // bridge of the nose
    d = join(d, egg(x, y, z, 0, -0.36, 0.25, 0.185, 0.17, 0.19), 0.07) // muzzle
    d = join(d, egg(x, y, z, 0, -0.5, 0.31, 0.13, 0.07, 0.11), 0.06) // chin
    d = join(d, egg(x, y, z, 0.2, -0.38, 0.06, 0.05, 0.14, 0.12), 0.06) // hinge of the jaw
    d = carve(d, egg(x, y, z, 0.49, -0.02, 0.16, 0.13, 0.17, 0.17), 0.1) // temples
    return carve(d, egg(x, y, z, 0.3, -0.31, 0.24, 0.1, 0.1, 0.14), 0.07) // hollow cheeks
  }
  const holes = (X, y, z) => {
    const x = abs(X), t = y + (x - 0.155) * 0.28 // sockets droop outwards
    return min(egg(x, t, z, 0.155, -0.04, 0.42, 0.108, 0.098, 0.17), egg(x, y, z, 0.026 + max(0, -0.17 - y) * 0.25, -0.2, 0.46, 0.028, 0.062, 0.12), egg(x, y, z, 0, -0.375, 0.42, 0.15, 0.062, 0.1))
  }
  const sdf = (x, y, z) => carve(solid(x, y, z), holes(x, y, z), 0.022)
  const g = new THREE.SphereGeometry(1, 260, 190), p = g.attributes.position, n = g.attributes.normal
  const col = new Float32Array(p.count * 3), light = new THREE.Color('#d8cbe0'), dark = new THREE.Color('#0c0711'), c = new THREE.Color()
  const oy = -0.08, oz = 0.06, e = 0.004
  for (let i = 0; i < p.count; i++) {
    if (i % 1500 === 1499) yield
    const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i)
    let r = 0.95
    for (let k = 0; k < 60; k++) { const d = sdf(dx * r, oy + dy * r, oz + dz * r); r -= d * 0.7; if (abs(d) < 0.0006 || r < 0.05) break }
    r = max(r, 0.05)
    const x = dx * r, y = oy + dy * r, z = oz + dz * r
    p.setXYZ(i, x, y, z)
    const nx = sdf(x + e, y, z) - sdf(x - e, y, z), ny = sdf(x, y + e, z) - sdf(x, y - e, z), nz = sdf(x, y, z + e) - sdf(x, y, z - e), l = len(nx, ny, nz) || 1
    n.setXYZ(i, nx / l, ny / l, nz / l)
    c.copy(light).lerp(dark, THREE.MathUtils.smoothstep(-solid(x, y, z), 0.008, 0.06))
    col.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const row = []
  ;[[-0.352, 0.026, 8], [-0.408, 0.022, 8]].forEach(([y, h, count]) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count - 0.5) * 1.75, big = 1 - abs(a) * 0.12
      const t = new THREE.SphereGeometry(1, 12, 10).scale(0.0185 * big, h * 1.15 * big, 0.016)
      row.push(t.rotateY(a).translate(Math.sin(a) * 0.15, y, 0.26 + Math.cos(a) * 0.165))
    }
  })
  return { bone: g, teeth: mergeGeometries(row) }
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
  if (dead) return deadPlanet(x, cx, cy, r, line)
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

// its burnt twin: cracked, thorny, with a crooked tree where the car was
function deadPlanet(x, cx, cy, r, line) {
  x.save(); x.translate(cx, cy); x.lineCap = x.lineJoin = 'round'
  const ink = x.strokeStyle, lw = x.lineWidth
  const claw = (a, s) => {
    x.save(); x.rotate(a); x.translate(0, -r * 0.98)
    x.strokeStyle = line ? ink : '#9a4b98'; x.lineWidth = line ? lw : s * 0.13
    x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -s * 0.6)
    ;[[-0.5, -1.0, -0.65, -0.6], [0.45, -1.1, 0.7, -0.75], [-0.1, -1.25, -0.25, -1.4]].forEach(([a1, b1, a2, b2]) => { x.moveTo(0, -s * 0.5); x.quadraticCurveTo(a1 * s, b1 * s, a2 * s, b2 * s) })
    x.stroke(); x.restore()
  }
  ;[-1.9, -1.2, -0.8, 0.8, 1.3, 2.1, 2.7, -2.6].forEach((a, i) => claw(a, r * (0.18 + (i % 3) * 0.05)))
  x.beginPath(); x.arc(0, 0, r, 0, 7)
  if (line) x.stroke()
  else { x.fillStyle = '#4a4649'; x.fill() }
  x.save(); x.beginPath(); x.arc(0, 0, r, 0, 7); x.clip()
  x.strokeStyle = line ? ink : '#ff9a3c'; x.lineWidth = line ? lw * 0.6 : r * 0.028
  ;[[-0.9, -0.1, -0.4, 0.05, -0.2, 0.5, 0.1, 0.95], [-0.4, 0.05, -0.1, -0.2, 0.25, -0.1, 0.9, -0.35], [0.25, -0.1, 0.35, 0.3, 0.7, 0.4, 0.95, 0.6]].forEach((c) => {
    x.beginPath(); x.moveTo(c[0] * r, c[1] * r); for (let i = 2; i < 8; i += 2) x.lineTo(c[i] * r, c[i + 1] * r); x.stroke()
  })
  x.restore()
  // the big one
  x.strokeStyle = x.fillStyle = line ? ink : '#b05aae'
  x.beginPath(); x.moveTo(-r * 0.24, -r * 0.95); x.quadraticCurveTo(-r * 0.08, -r * 1.05, -r * 0.09, -r * 1.5); x.lineTo(r * 0.09, -r * 1.5); x.quadraticCurveTo(r * 0.08, -r * 1.05, r * 0.24, -r * 0.95); x.closePath(); x.fill()
  x.lineWidth = r * 0.06
  ;[[-0.3, -1.95, -0.62, -1.5], [0.32, -2.0, 0.66, -1.5], [-0.45, -1.6, -0.6, -1.25], [0.45, -1.65, 0.62, -1.25], [0.02, -1.95, 0.25, -1.9]].forEach(([a, b, c, d]) => { x.beginPath(); x.moveTo(0, -r * 1.42); x.quadraticCurveTo(a * r, b * r, c * r, d * r); x.stroke() })
  x.fillStyle = line ? '#cdbfd0' : '#ffd0f7'
  ;[-1, 1].forEach((k) => { x.beginPath(); x.moveTo(k * r * 0.015, -r * 1.27); x.lineTo(k * r * 0.07, -r * 1.35); x.lineTo(k * r * 0.055, -r * 1.25); x.fill() })
  x.beginPath(); x.moveTo(-r * 0.06, -r * 1.19); x.lineTo(r * 0.06, -r * 1.19); x.lineTo(0, -r * 1.07); x.fill()
  x.restore()
}

function feltTex() {
  const t = paint(512, 512, (x, w, h) => {
    x.fillStyle = pick('#2b2a28', '#221c2b'); x.fillRect(0, 0, w, h)
    for (let i = 0; i < 26000; i++) {
      const v = 25 + rand() * 45
      x.fillStyle = dead ? `rgba(${v * 0.85},${v * 0.7},${v * 1.15},.5)` : `rgba(${v},${v},${v - 3},.5)`; x.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1)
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
const DEAD_CODE = [
  [0, ['#c792ea', 'export function '], ['#ff8df2', 'Afterlife'], ['#d6d2c8', '({ letter }) {']],
  [1, ['#c792ea', 'const '], ['#d6d2c8', 'ghosts = '], ['#ff8df2', 'summon'], ['#d6d2c8', '('], ['#f78c6c', '13'], ['#d6d2c8', ')']],
  [1, ['#c792ea', 'const '], ['#d6d2c8', 'roots = '], ['#ff8df2', 'useRoots'], ['#d6d2c8', '(ashes)']],
  [0],
  [1, ['#7d6a8a', '// the messenger never came back']],
  [1, ['#ff8df2', 'useFrame'], ['#d6d2c8', '((_, dt) => {']],
  [2, ['#d6d2c8', 'tree.'], ['#ff8df2', 'grow'], ['#d6d2c8', '(dt * '], ['#f78c6c', '0.0666'], ['#d6d2c8', ')']],
  [2, ['#d6d2c8', 'tree.'], ['#ff8df2', 'lookAt'], ['#d6d2c8', '(you)']],
  [1, ['#d6d2c8', '})']],
  [0],
  [1, ['#c792ea', 'return '], ['#d6d2c8', '(']],
  [2, ['#f07178', '<Lacrimosa'], ['#ffcb6b', ' graves'], ['#d6d2c8', '={'], ['#f78c6c', '46'], ['#d6d2c8', '}'], ['#f07178', '>']],
  [3, ['#f07178', '<Messenger'], ['#ffcb6b', ' horns'], ['#f07178', ' />']],
  [3, ['#f07178', '<Dog'], ['#ffcb6b', ' stillGoodBoy'], ['#f07178', ' />']],
  [2, ['#f07178', '</Lacrimosa>']],
  [1, ['#d6d2c8', ')']],
  [0, ['#d6d2c8', '}']],
]
const editorTex = () => paint(1600, 1000, (x, w, h) => {
  x.fillStyle = '#181612'; x.fillRect(0, 0, w, h)
  x.fillStyle = '#100f0c'; x.fillRect(0, 0, w, 56); x.fillRect(0, 56, 250, h)
  ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(34 + i * 32, 28, 10, 0, 7); x.fill() })
  x.font = "500 21px 'JetBrains Mono', monospace"; x.textBaseline = 'middle'
  x.fillStyle = '#181612'; x.fillRect(250, 8, 210, 48); x.fillStyle = CREAM; x.fillText(pick('Planet.jsx', 'Afterlife.jsx'), 270, 32)
  ;['src', pick('  Planet.jsx', '  Afterlife.jsx'), '  Messenger.jsx', '  Dog.jsx', '  Crystals.jsx', '  Letter.jsx', '  Desk.jsx', 'public', 'package.json'].forEach((t, i) => {
    if (i === 1) { x.fillStyle = '#2a261e'; x.fillRect(0, 80 + i * 38, 250, 38) }
    x.fillStyle = i === 1 ? CREAM : '#8d867a'; x.fillText(t, 24, 99 + i * 38)
  })
  pick(CODE, DEAD_CODE).forEach(([ind, ...parts], i) => {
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
  x.fillText(pick('main   0 errors   60 fps', 'grave   13 errors   66 fps'), 24, h - 17)
})
const phoneTex = () => paint(560, 1180, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, pick('#2a1710', '#0e0a16')); g.addColorStop(0.55, pick('#b5532f', '#4a2358')); g.addColorStop(1, pick('#e9b97e', '#c06ab8'))
  x.fillStyle = g; x.fillRect(0, 0, w, h)
  planet(x, w / 2, h * 1.02, 300)
  x.textAlign = 'center'; x.fillStyle = CREAM
  x.font = "500 30px 'Archivo', sans-serif"; x.fillText(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), w / 2, 160)
  x.font = "700 150px 'Archivo', sans-serif"; x.fillText(pick(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), '03:33'), w / 2, 300)
  x.fillStyle = 'rgba(20,14,10,.62)'; x.beginPath(); x.roundRect(28, 380, w - 56, 124, 34); x.fill()
  x.fillStyle = RED; x.beginPath(); x.roundRect(48, 404, 76, 76, 18); x.fill(); logo(x, 86, 442, 58, CREAM)
  x.textAlign = 'left'; x.fillStyle = CREAM; x.font = "700 27px 'Archivo', sans-serif"; x.fillText('The messenger', 144, 432)
  x.font = "400 25px 'Archivo', sans-serif"; x.fillText(pick('Almost there with your letter!', 'Something is following me.'), 144, 468)
  x.fillStyle = '#000'; x.beginPath(); x.roundRect(w / 2 - 75, 28, 150, 42, 21); x.fill()
})
const pageTex = () => paint(800, 1130, (x, w, h) => {
  x.fillStyle = pick('#f1e8d6', '#cdbfd0'); x.fillRect(0, 0, w, h)
  if (dead) for (let i = 0; i < 7; i++) { // damp has been at it
    const a = rand() * w, b = rand() * h, r = 60 + rand() * 150, g = x.createRadialGradient(a, b, r * 0.5, a, b, r)
    g.addColorStop(0, 'rgba(74,40,84,.13)'); g.addColorStop(0.92, 'rgba(74,40,84,.24)'); g.addColorStop(1, 'rgba(74,40,84,0)')
    x.fillStyle = g; x.fillRect(0, 0, w, h)
  }
  x.fillStyle = 'rgba(21,19,14,.16)'
  for (let a = 40; a < w; a += 38) for (let b = 40; b < h; b += 38) x.fillRect(a, b, 3, 3)
  x.fillStyle = INK; x.font = hand(76); x.fillText(pick('worlds to build', 'worlds to bury'), 70, 130)
  x.strokeStyle = RED; x.lineWidth = 5; x.beginPath(); x.moveTo(70, 156); x.quadraticCurveTo(270, 138, 480, 154); x.stroke()
  x.font = hand(50)
  ;pick(['a planet you can drive on', 'a crystal that opens', 'one good letter', 'coffee'], ['a planet that burnt', 'a tree with a face', 'one unsent letter', 'sleep']).forEach((t, i) => {
    const y = 235 + i * 72
    x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(74, y - 30, 32, 32)
    if (i < 3) { x.strokeStyle = RED; x.lineWidth = 6; x.beginPath(); x.moveTo(76, y - 16); x.lineTo(90, y - 2); x.lineTo(118, y - 42); x.stroke() }
    x.fillStyle = INK; x.fillText(t, 134, y)
  })
  x.strokeStyle = INK; x.lineWidth = 4; planet(x, 400, pick(830, 900), pick(165, 140), true)
})
const envTex = () => paint(900, 600, (x, w, h) => {
  x.fillStyle = pick('#e8dcc4', '#4b3d58'); x.fillRect(0, 0, w, h)
  const g = x.createLinearGradient(0, 0, 0, h * 0.6); g.addColorStop(0, pick('#dccfb3', '#43364f')); g.addColorStop(1, pick('#cdbf9f', '#382c43'))
  x.strokeStyle = 'rgba(60,44,24,.28)'; x.lineWidth = 3
  x.beginPath(); x.moveTo(0, h); x.lineTo(w / 2, h * 0.45); x.lineTo(w, h); x.stroke()
  x.shadowColor = 'rgba(40,26,10,.4)'; x.shadowBlur = 16; x.shadowOffsetY = 5
  x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w / 2, h * 0.58); x.fill()
})
const sealTex = () => paint(256, 256, (x) => {
  x.fillStyle = pick('#8f2f22', '#a0409a'); x.fillRect(0, 0, 256, 256)
  x.strokeStyle = pick('#6e2218', '#74296f'); x.lineWidth = 9; x.beginPath(); x.arc(128, 128, 100, 0, 7); x.stroke()
  logo(x, 128, 128, 140, '#e8d3b8')
})
const coffeeTex = () => paint(512, 512, (x, w) => {
  const c = w / 2, g = x.createRadialGradient(c, c, 20, c, c, c)
  g.addColorStop(0, pick('#b87a45', '#3a1546')); g.addColorStop(0.8, pick('#8a4f26', '#220c2c')); g.addColorStop(1, pick('#4a2510', '#0c0510'))
  x.fillStyle = g; x.fillRect(0, 0, w, w)
  const milk = pick('#fbf1de', '#ffc6f6'), crema = pick('#a8652f', '#2c0f37')
  x.strokeStyle = pick('rgba(226,170,110,.55)', 'rgba(240,140,230,.4)'); x.lineWidth = 9; x.beginPath(); x.arc(c, c, 218, 0, 7); x.stroke()
  x.lineJoin = x.lineCap = 'round'
  if (dead) {
    // a skull poured in milk, its outline rippling out through the crema (same bone as the wax seal)
    const bone = new Path2D('M60 30C41 30 31 42 31 57C31 66 35 71 41 74C43 76 43 79 43 82C43 87 46 89 50 89H70C74 89 77 87 77 82C77 79 77 76 79 74C85 71 89 66 89 57C89 42 79 30 60 30Z')
    const gaps = new Path2D('M39 56C43 51 52 53 55 60C54 68 44 70 40 65C38 62 38 59 39 56ZM81 56C82 59 82 62 80 65C76 70 66 68 65 60C68 53 77 51 81 56ZM60 66L65 75H61L60 73L59 75H55ZM50 80H52.5V89H50ZM58.7 80H61.3V89H58.7ZM67.5 80H70V89H67.5Z')
    x.translate(c, c + 4); x.scale(4.7, 4.7); x.translate(-60, -59.5)
    ;[[17, 0.28], [13, 0], [9, 0.55], [5, 0]].forEach(([w, a]) => { x.lineWidth = w; x.strokeStyle = a ? `rgba(224,120,216,${a})` : crema; x.stroke(bone) })
    x.shadowColor = '#d04fd0'; x.shadowBlur = 14; x.fillStyle = milk; x.fill(bone)
    x.shadowBlur = 0; x.fillStyle = crema; x.fill(gaps)
    return
  }
  // a tulip: leaves of milk folded into each other, a heart on top, then the jug pulled back through them
  const heart = (y0, y1, w, dip) => { // from the notch at y0 to the tip at y1
    const h = y1 - y0
    x.beginPath(); x.moveTo(c, y0 + dip)
    x.bezierCurveTo(c + w * 0.2, y0 - h * 0.16, c + w, y0 - h * 0.06, c + w, y0 + h * 0.36)
    x.bezierCurveTo(c + w, y0 + h * 0.68, c + w * 0.34, y0 + h * 0.84, c, y1)
    x.bezierCurveTo(c - w * 0.34, y0 + h * 0.84, c - w, y0 + h * 0.68, c - w, y0 + h * 0.36)
    x.bezierCurveTo(c - w, y0 - h * 0.06, c - w * 0.2, y0 - h * 0.16, c, y0 + dip)
    x.closePath()
  }
  x.shadowColor = '#d9a066'
  ;[[150, 186, 1], [160, 174, 0], [166, 166, 1], [178, 150, 0], [184, 143, 1], [204, 116, 0], [212, 106, 1]].forEach(([y, w, m]) => {
    heart(y, 442, w, 46); x.shadowBlur = m ? 7 : 0; x.fillStyle = m ? milk : crema; x.fill()
  })
  x.shadowBlur = 0
  heart(92, 288, 88, 26); x.fillStyle = crema; x.fill()
  x.shadowBlur = 7; heart(106, 268, 70, 24); x.fillStyle = milk; x.fill(); x.shadowBlur = 0
  x.strokeStyle = crema; x.lineWidth = 5; x.beginPath(); x.moveTo(c, 262); x.quadraticCurveTo(c + 5, 350, c - 2, 452); x.stroke()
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
  const PINK = pick('#f0896f', '#e79be0')
  x.fillStyle = '#15130f'; x.fillRect(0, 0, w, h)
  x.fillStyle = RED; x.fillRect(0, h - 150, w, 92)
  x.fillStyle = CREAM; x.fillRect(0, h - 58, w, 58)
  // portrait: the messenger
  x.strokeStyle = PINK; x.lineWidth = 6; x.strokeRect(44, 44, 330, 430)
  x.save(); x.beginPath(); x.rect(47, 47, 324, 424); x.clip()
  for (let y = 50; y < 474; y += 14) { x.fillStyle = pick('rgba(240,137,111,.13)', 'rgba(231,155,224,.13)'); x.fillRect(47, y, 324, 5) }
  x.fillStyle = RED; x.beginPath(); x.roundRect(84, 372, 250, 160, 40); x.fill()
  x.fillStyle = pick('#e0a878', '#8a80ac'); x.fillRect(180, 330, 58, 60); x.beginPath(); x.roundRect(114, 168, 190, 190, 22); x.fill()
  if (dead) { x.fillStyle = CREAM; [[128, -1], [290, 1]].forEach(([a, k]) => { x.beginPath(); x.moveTo(a - 16, 130); x.quadraticCurveTo(a + k * 4, 100, a + k * 14, 66); x.quadraticCurveTo(a + k * 22, 104, a + 16, 130); x.fill() }) }
  x.fillStyle = pick('#28323a', '#1d1526'); x.beginPath(); x.roundRect(100, 122, 218, 88, 20); x.fill(); x.fillRect(100, 190, 28, 60); x.fillRect(290, 190, 28, 60)
  x.fillStyle = pick(INK, '#ffb0f5'); x.fillRect(154, 252, 20, 28); x.fillRect(244, 252, 20, 28)
  x.strokeStyle = pick(INK, '#ffb0f5'); x.lineWidth = 7; x.setLineDash(dead ? [7, 6] : []); x.beginPath(); x.arc(209, 290, pick(26, 38), 0.35, Math.PI - 0.35); x.stroke(); x.setLineDash([])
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
  x.fillStyle = CREAM; x.font = "800 50px 'Archivo', sans-serif"; x.fillText(pick('ACCESS: ALL WORLDS', 'ACCESS: LACRIMOSA'), 44, h - 86)
  for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(760 + i * 62, h - 126); x.lineTo(796 + i * 62, h - 104); x.lineTo(760 + i * 62, h - 82); x.fill() }
  x.fillStyle = INK; x.font = "500 25px 'JetBrains Mono', monospace"; x.fillText(pick('If found, please return to the red car on top of the planet.', 'If found, do not return. Leave it under the tree.'), 44, h - 20)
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
    x.fillStyle = pick('#e9dcc3', '#241a2e'); x.fillRect(0, 0, w, h)
    x.fillStyle = RED; x.fillRect(0, 7, w, 7); x.fillRect(0, h - 14, w, 7)
    x.textBaseline = 'middle'; x.font = hand(62); x.fillText('plgk portfolio', 30, h / 2 - 2, 296)
    ;[360, 420, 480].forEach((a, i) => { x.fillStyle = i === 1 ? pick('#5d8a45', '#5a6f8a') : pick('#7f9c52', '#6d3a76'); x.beginPath(); x.moveTo(a - 20, 88); x.lineTo(a, 34); x.lineTo(a + 20, 88); x.fill(); x.fillStyle = '#7a5a3a'; x.fillRect(a - 3, 88, 6, 10) })
    logo(x, 640, h / 2 + 4, 150, RED)
    ;[780, 850, 920, 990].forEach((a) => { x.fillStyle = RED; x.beginPath(); x.roundRect(a - 24, 58, 48, 22, 7); x.fill(); x.fillRect(a - 9, 42, 18, 18); x.fillStyle = INK; x.beginPath(); x.arc(a - 13, 82, 7, 0, 7); x.arc(a + 13, 82, 7, 0, 7); x.fill() })
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}
const ROWS = [['esc', 14, 0.62], ["`1234567890-=⌫", 14, 1], ['⇥QWERTYUIOP[]\\', 14, 1], ["⇪ASDFGHJKL;'↩", 13, 1], ['⇧ZXCVBNM,./⇧', 12, 1], ['⌃⌥⌘ ⌘⌥◂▸', 8, 1]]

// ---------- the scene ----------
// The slow shapes of the haunted desk, made once and one at a time so the page can breathe in between.
let skull, tree
const getSkull = () => {
  if (!skull) { const work = skullGeo(); let s; do s = work.next(); while (!s.done); skull = s.value }
  return skull
}
const getTree = () => (tree ||= ownTree())
function ownTree() { const geo = bigTree().geo.clone(); geo.setDrawRange(0, Infinity); return { geo } }
export async function warmDesk(haunted, rest) {
  if (!haunted) return
  if (!skull) {
    const work = skullGeo()
    let s
    do { await rest(); s = work.next() } while (!s.done)
    skull ||= s.value
  }
  if (!tree) { await rest(); getTree() }
  await rest()
}

export function createDesk(canvas, haunted = false) {
  dead = haunted
  RED = pick('#c8402f', '#8e3f9b'); CREAM = pick('#f3ece0', '#e6dbf0')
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

  const key = new THREE.DirectionalLight(pick('#ffdcae', '#c3b2ff'), pick(3.4, 3.1))
  key.position.set(-7, 11, -5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 10, bottom: -10, near: 1, far: 34 })
  key.shadow.radius = 7; key.shadow.blurSamples = 20; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02
  const rim = new THREE.DirectionalLight(pick('#8fb0c8', '#ff5fd6'), pick(0.5, 1.1))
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
  const glow = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false })
  const M = {
    alu: std({ color: pick('#8f8d8a', '#5b5266'), metalness: 0.85, roughness: 0.42 }),
    dark: std({ color: '#3a3938', metalness: 0.8, roughness: 0.4 }),
    black: std({ color: '#0b0b0b', roughness: 0.3 }),
    key: std({ color: '#161616', roughness: 0.62 }),
    white: std({ color: pick('#efece6', '#cfc4de'), roughness: 0.35 }),
    cream: std({ color: pick('#e6d9c0', '#a99bb8'), roughness: 0.5 }),
    red: std({ color: RED, roughness: 0.38 }),
    steel: std({ color: '#c9c6c0', metalness: 0.9, roughness: 0.25 }),
  }

  // the mat floats in the page's own starry dark: nothing is drawn around it, so the canvas stays clear there
  const felt = feltTex(); felt.repeat.set(9, 6)
  const mat = put(scene, slab(14.6, 10, 0.05, 0.3, 0.015), std({ color: pick('#2f2e2b', '#2a2235'), roughness: 0.95 }), 0, -0.05, -1.15)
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
    put(mac, face(w * 0.4, d * 0.32, 0.07), std({ color: pick('#858380', '#524a5e'), metalness: 0.7, roughness: 0.5 }), 0, 0.152, d * 0.29).castShadow = false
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
    const glaze = std({ color: pick('#ebe6dc', '#3d3150'), roughness: 0.2, side: THREE.DoubleSide })
    put(cup, lathe([[0, 0.03], [0.55, 0.03], [0.62, 0.08], [1.0, 0.16], [1.12, 0.22], [1.14, 0.2], [1.02, 0.11], [0.6, 0], [0, 0]]), glaze)
    put(cup, lathe([[0, 0.09], [0.42, 0.09], [0.56, 0.2], [0.7, 0.5], [0.76, 0.86], [0.775, 0.88], [0.75, 0.89], [0.72, 0.86], [0.66, 0.5], [0.5, 0.24], [0, 0.2]]), glaze)
    if (!dead) put(cup, new THREE.TorusGeometry(0.535, 0.016, 10, 64).rotateX(Math.PI / 2), M.red, 0, 0.17, 0) // a red line round the foot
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
  put(book, slab(2.56, 3.56, 0.12, 0.12, 0.03), std({ color: pick('#2a1d16', '#1d1226'), roughness: 0.75 }))
  put(book, slab(2.44, 3.44, 0.06, 0.08, 0.01), M.cream, 0, 0.11, 0)
  put(book, face(2.42, 3.42, 0.08), std({ map: pageTex(), roughness: 0.9 }), 0, 0.172, 0).castShadow = false
  for (let i = 0; i < 15; i++) { const r = put(book, new THREE.TorusGeometry(0.1, 0.018, 8, 20), M.steel, -1.05 + i * 0.15, 0.14, -1.74); r.rotation.y = Math.PI / 2 }
  const pencil = new THREE.Group(); scene.add(pencil)
  { const a = put(pencil, new THREE.CylinderGeometry(0.075, 0.075, 2.3, 24), M.white); const t = put(pencil, new THREE.ConeGeometry(0.075, 0.24, 24), M.white, 0, 1.27, 0); a.rotation.y = t.rotation.y = 0; put(pencil, new THREE.CylinderGeometry(0.0765, 0.0765, 0.03, 24), M.steel, 0, -0.95, 0) }
  const letter = new THREE.Group(); scene.add(letter)
  put(letter, slab(2.5, 1.66, 0.05, 0.04, 0.012), M.cream)
  put(letter, face(2.48, 1.64, 0.03), std({ map: envTex(), roughness: 0.85 }), 0, 0.052, 0).castShadow = false
  put(letter, new THREE.CylinderGeometry(0.2, 0.215, 0.04, 40), std({ color: pick('#8f2f22', '#a0409a'), roughness: 0.35 }), 0, 0.07, 0.1)
  put(letter, face(0.38, 0.38, 0.19), std({ map: sealTex(), roughness: 0.35 }), 0, 0.092, 0.1).castShadow = false

  // the red roadster from the planet, parked empty as a desk toy (same silhouette as World.jsx, front = +z)
  const car = new THREE.Group(); scene.add(car)
  {
    const toy = new THREE.Group(); car.add(toy)
    toy.scale.setScalar(2.1); toy.rotation.y = Math.PI
    // a side silhouette drawn in (z, y), given a width and soft edges
    const side = (width, draw, bevel = 0.009) => {
      const p = new THREE.Shape(); draw(p)
      return new THREE.ExtrudeGeometry(p, { depth: width, curveSegments: 20, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4 })
        .translate(0, 0, -width / 2).rotateY(-Math.PI / 2)
    }
    const disc = (r, w) => new THREE.CylinderGeometry(r, r, w, 32).rotateZ(Math.PI / 2)
    const bar = (r, w) => new THREE.CapsuleGeometry(r, w, 6, 14).rotateZ(Math.PI / 2)
    const leather = std({ color: pick('#8a5130', '#3c2a49'), roughness: 0.55 })
    const carpet = std({ color: pick('#4a2a1c', '#1d1428'), roughness: 0.9 })
    const lamp = dead ? glow('#ff8df2') : M.white
    put(toy, side(0.25, (p) => {
      p.moveTo(-0.3, 0.085); p.lineTo(-0.268, 0.06)
      p.absarc(-0.2, 0.06, 0.068, Math.PI, 0, true)
      p.lineTo(0.132, 0.06)
      p.absarc(0.2, 0.06, 0.068, Math.PI, 0, true)
      p.lineTo(0.3, 0.085)
      p.quadraticCurveTo(0.31, 0.142, 0.28, 0.142); p.lineTo(-0.28, 0.142); p.quadraticCurveTo(-0.31, 0.142, -0.3, 0.085)
    }), M.red)
    put(toy, side(0.225, (p) => { p.moveTo(0.12, 0.14); p.lineTo(0.12, 0.194); p.quadraticCurveTo(0.285, 0.194, 0.298, 0.14) }), M.red)
    put(toy, side(0.225, (p) => { p.moveTo(-0.2, 0.14); p.lineTo(-0.2, 0.19); p.quadraticCurveTo(-0.29, 0.188, -0.298, 0.14) }), M.red)
    ;[-1, 1].forEach((k) => {
      // doors dip in the middle
      put(toy, side(0.012, (p) => {
        p.moveTo(-0.205, 0.14); p.lineTo(-0.205, 0.19)
        p.quadraticCurveTo(-0.14, 0.168, -0.05, 0.168); p.quadraticCurveTo(0.07, 0.168, 0.125, 0.194); p.lineTo(0.125, 0.14)
      }, 0.007), M.red, k * 0.118)
      put(toy, new THREE.BoxGeometry(0.012, 0.012, 0.24), M.steel, k * 0.14, 0.078, 0)
      // two bucket seats
      put(toy, slab(0.088, 0.1, 0.03, 0.02, 0.01), leather, k * 0.051, 0.148, -0.045)
      const back = put(toy, slab(0.088, 0.032, 0.085, 0.014, 0.01), leather, k * 0.051, 0.15, -0.108); back.rotation.x = -0.16
      put(toy, new THREE.CylinderGeometry(0.027, 0.022, 0.03, 28).rotateX(Math.PI / 2), M.steel, k * 0.088, 0.148, 0.3)
      put(toy, new THREE.SphereGeometry(0.021, 24, 16).scale(1, 1, 0.5), lamp, k * 0.088, 0.148, 0.315).castShadow = false
      put(toy, new THREE.CylinderGeometry(0.013, 0.013, 0.012, 20).rotateX(Math.PI / 2), glow(pick('#ff5a3c', '#ff8df2')), k * 0.1, 0.125, -0.31).castShadow = false
      const post = put(toy, new THREE.CylinderGeometry(0.005, 0.005, 0.074, 10).translate(0, 0.037, 0), M.steel, k * 0.106, 0.19, 0.118); post.rotation.x = -0.35
      ;[-0.2, 0.2].forEach((z) => {
        put(toy, side(0.044, (p) => { p.absarc(0, 0, 0.08, 0, Math.PI, false); p.absarc(0, 0, 0.064, Math.PI, 0, true) }, 0.004), M.red, k * 0.128, 0.06, z)
        put(toy, disc(0.055, 0.044), M.black, k * 0.128, 0.055, z)
        put(toy, disc(0.034, 0.049), M.cream, k * 0.128, 0.055, z)
        put(toy, disc(0.012, 0.055), M.red, k * 0.128, 0.055, z)
      })
    })
    put(toy, slab(0.214, 0.31, 0.006, 0.02, 0.002), carpet, 0, 0.148, -0.04)
    const pane = put(toy, new THREE.BoxGeometry(0.206, 0.064, 0.004).translate(0, 0.034, 0), std({ color: pick('#cfe3ea', '#b79be0'), transparent: true, opacity: 0.32, roughness: 0.08 }), 0, 0.19, 0.118)
    pane.rotation.x = -0.35; pane.castShadow = false
    put(toy, bar(0.0055, 0.212), M.steel, 0, 0.19 + 0.0695, 0.118 - 0.0253)
    const wheel = put(toy, new THREE.TorusGeometry(0.026, 0.0045, 10, 32), M.black, 0.051, 0.196, 0.066); wheel.rotation.x = 0.5
    put(toy, new THREE.BoxGeometry(0.048, 0.006, 0.004), M.steel, 0.051, 0.196, 0.066).rotation.x = 0.5
    ;[-1, 1].forEach((k) => put(toy, bar(0.012, 0.24), M.steel, 0, 0.085, k * 0.312))
    put(toy, slab(0.1, 0.016, 0.034, 0.006, 0.003), M.black, 0, 0.112, 0.304)
    ;[-2, -1, 0, 1, 2].forEach((n) => put(toy, new THREE.BoxGeometry(0.005, 0.03, 0.006), M.steel, n * 0.018, 0.129, 0.313))
  }

  // earbuds case
  const buds = new THREE.Group(); scene.add(buds)
  if (!dead) put(buds, slab(1.0, 0.8, 0.34, 0.33, 0.14), M.white)
  else {
    // nobody listens to music here: a small skull instead, lying back so it looks up at you
    const { bone, teeth } = getSkull()
    const head = new THREE.Group(); head.rotation.x = -0.72; head.scale.setScalar(1.12); buds.add(head)
    put(head, bone, std({ vertexColors: true, roughness: 0.62 }))
    put(head, teeth, std({ color: '#e6dcec', roughness: 0.45 }))
    ;[-1, 1].forEach((k) => { put(head, new THREE.SphereGeometry(0.03, 14, 10), glow('#ff8df2', 1.1), k * 0.155, -0.045, 0.34).castShadow = false })
    head.position.y = -new THREE.Box3().setFromObject(head).min.y - 0.02
  }

  // two candles, burnt to different heights
  const candles = new THREE.Group()
  if (dead) {
    scene.add(candles)
    const wax = std({ color: '#c9b3d6', roughness: 0.5, emissive: '#6a2a5c', emissiveIntensity: 0.35 })
    ;[[0, 0, 0.95, 0.2], [0.5, 0.22, 0.5, 0.24]].forEach(([x, z, h, r]) => {
      put(candles, new THREE.CylinderGeometry(r * 1.9, r * 2.1, 0.05, 32), M.dark, x, 0.025, z)
      put(candles, new THREE.CylinderGeometry(r, r * 1.08, h, 32), wax, x, h / 2 + 0.04, z)
      for (let i = 0; i < 5; i++) { const a = i * 1.3 + x, l = h * (0.25 + rand() * 0.45); put(candles, new THREE.CapsuleGeometry(0.035, l, 4, 8), wax, x + Math.cos(a) * r, h - l / 2, z + Math.sin(a) * r) }
      put(candles, new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), M.black, x, h + 0.08, z)
      const f = put(candles, new THREE.SphereGeometry(0.075, 16, 12), glow('#ffb9f2', 1.1), x, h + 0.24, z); f.scale.set(0.8, 2, 0.8); f.castShadow = false
      const core = put(candles, new THREE.SphereGeometry(0.04, 12, 8), glow('#fff2fd', 1.2), x, h + 0.2, z + 0.05); core.scale.y = 1.8; core.castShadow = false
    })
    const p = new THREE.PointLight('#ff86e4', 9, 7, 1.8); p.position.set(0.2, 1.7, 0.4); candles.add(p)
  }

  // potted monstera
  const plant = new THREE.Group(); scene.add(plant)
  {
    const clay = std({ color: pick('#b9603c', '#4a3558'), roughness: 0.8 })
    put(plant, new THREE.CylinderGeometry(0.62, 0.46, 0.8, 40), clay, 0, 0.4, 0)
    put(plant, new THREE.CylinderGeometry(0.67, 0.65, 0.16, 40), std({ color: pick('#c46a44', '#5a4169'), roughness: 0.8 }), 0, 0.78, 0)
    put(plant, new THREE.CylinderGeometry(0.56, 0.56, 0.02, 32), std({ color: '#2c1c12', roughness: 1 }), 0, 0.862, 0)
    if (dead) {
      // the big tree's cutting, roots spilling over the rim
      const s = 0.6, y = 0.9, { geo } = getTree()
      const t = put(plant, geo, std({ color: '#a5529f', roughness: 0.7 }), 0, y, 0); t.scale.setScalar(s)
      const c = new THREE.CatmullRomCurve3(TRUNK).getPoints(60)
      const cut = (pts) => {
        const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)))), p = g.attributes.position
        for (let i = 0; i < p.count; i++) {
          const a = p.getX(i), b = p.getY(i), m = c.reduce((u, v) => (Math.abs(v.y - b) < Math.abs(u.y - b) ? v : u)), r = trunkRadius(b) * 1.1
          p.setXYZ(i, a + m.x, b, m.z + Math.sqrt(Math.max(0.01, r * r - a * a)) + 0.03)
        }
        const o = put(plant, g, faceMat, 0, y, 0); o.scale.setScalar(s); o.castShadow = false
      }
      const faceMat = glow('#ffb8f4'); faceMat.side = THREE.DoubleSide
      ;[-1, 1].forEach((k) => cut([[0.05, 0.98], [0.17, 0.94], [0.25, 1.16]].map(([a, b]) => [a * k, b])))
      cut([[-0.18, 0.72], [-0.09, 0.69], [-0.04, 0.61], [0.02, 0.69], [0.08, 0.62], [0.19, 0.74], [0.12, 0.4], [0.02, 0.28], [-0.12, 0.44]])
    }
    const blade = leafGeo(), green = std({ map: leafTex(), roughness: 0.42, side: THREE.DoubleSide }), stalk = std({ color: '#5d8a45', roughness: 0.6 })
    const out = new THREE.Vector3(), tip = new THREE.Vector3(), nor = new THREE.Vector3(), sideV = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    // [direction, reach, height, size, droop]: big low leaves outside, young ones upright in the middle
    ;(dead ? [] : [[0.35, 0.62, 1.55, 0.86, 0.42], [1.4, 0.6, 1.4, 0.8, 0.5], [2.45, 0.66, 1.6, 0.88, 0.4], [3.5, 0.6, 1.45, 0.82, 0.45], [4.5, 0.62, 1.7, 0.8, 0.3], [5.45, 0.6, 1.5, 0.84, 0.45], [0.95, 0.3, 2.15, 0.66, 0.12], [3.0, 0.3, 2.25, 0.7, 0.1], [5.0, 0.28, 2.4, 0.6, 0.02]]).forEach(([a, reach, y0, size, droop]) => {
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

  // name badge: an ID card in a clear sleeve, on a lanyard gathered beside the coffee
  const badge = new THREE.Group(); scene.add(badge)
  {
    const id = new THREE.Group(); id.position.set(0.05, 0, 0.95); id.rotation.y = -0.2; badge.add(id)
    put(id, slab(2.42, 1.58, 0.035, 0.08, 0.008), M.cream, 0, 0.015, 0.11)
    put(id, face(2.4, 1.56, 0.075), std({ map: cardTex(), roughness: 0.5 }), 0, 0.052, 0.11).castShadow = false
    const sl = put(id, face(2.74, 1.98, 0.1), new THREE.MeshPhysicalMaterial({ map: sleeveTex(), transparent: true, depthWrite: false, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.1 }), 0, 0.075, 0)
    sl.castShadow = false

    // the strap: a flat ribbon following a curve on the desk, lifted a little where it crosses itself
    const curve = new THREE.CatmullRomCurve3([
      [0.22, 0.1, -0.95], [0.08, 0.08, -1.5], [0.02, 0.05, -2.2], [0.17, 0.05, -3.2], [0.3, 0.05, -4.4], [0.32, 0.05, -5.55], [0.62, 0.07, -6.35],
      [1.18, 0.07, -6.38], [1.48, 0.05, -5.55], [1.52, 0.05, -4.2], [1.36, 0.05, -3.0], [1.05, 0.05, -2.1], [0.45, 0.1, -1.5], [0.22, 0.13, -0.95],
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
    put(badge, new THREE.IcosahedronGeometry(0.17, 1), std({ color: pick('#8fa85a', '#57515c'), flatShading: true }), -0.24, 0.17, -0.32)
    const band = ring(0.25, 0.012, -0.24, 0.17, -0.32); band.rotation.x = Math.PI / 2 - 0.35
  }

  // a silver rangefinder at the back of the desk; in the dead world something looks back through the lens
  const photo = new THREE.Group(); scene.add(photo)
  {
    // silver plates round a black leather body
    const skin = std({ color: '#141315', roughness: 0.85 }), metal = std({ color: pick('#dcdad6', '#d3cfda'), metalness: 0.5, roughness: 0.36 })
    const drum = (r0, r1, l) => new THREE.CylinderGeometry(r1, r0, l, 48).rotateX(Math.PI / 2) // r1 is the front
    put(photo, slab(2.4, 0.72, 0.16, 0.3, 0.03), metal)
    put(photo, slab(2.36, 0.68, 0.86, 0.29, 0.02), skin, 0, 0.14, 0)
    put(photo, slab(2.4, 0.72, 0.38, 0.3, 0.05), metal, 0, 0.98, 0)
    // top plate: shutter dial, release, rewind knob, hot shoe
    put(photo, new THREE.CylinderGeometry(0.2, 0.2, 0.13, 36), metal, 0.52, 1.42, 0)
    put(photo, new THREE.CylinderGeometry(0.17, 0.17, 0.05, 32), metal, 0.92, 1.38, 0.02)
    put(photo, new THREE.CylinderGeometry(0.08, 0.08, 0.12, 24), M.steel, 0.92, 1.44, 0.02)
    put(photo, new THREE.CylinderGeometry(0.21, 0.21, 0.15, 36), metal, -0.85, 1.43, 0)
    put(photo, slab(0.12, 0.34, 0.03, 0.02, 0.005), M.dark, -0.85, 1.505, 0)
    put(photo, slab(0.4, 0.34, 0.05, 0.03, 0.01), M.black, -0.1, 1.355, -0.08)
    // windows on the front
    ;[[-0.85, 0.36], [0.72, 0.42]].forEach(([x, w]) => {
      put(photo, new THREE.BoxGeometry(w, 0.21, 0.04), M.black, x, 1.17, 0.36)
      put(photo, new THREE.BoxGeometry(w - 0.09, 0.13, 0.02), std({ color: pick('#8fb0b8', '#c86be0'), metalness: 0.6, roughness: 0.15 }), x, 1.17, 0.376)
    })
    put(photo, new THREE.CylinderGeometry(0.075, 0.075, 0.03, 24).rotateX(Math.PI / 2), M.black, -0.42, 1.17, 0.37)
    // lens, in steps
    put(photo, drum(0.56, 0.54, 0.14), metal, 0, 0.64, 0.4)
    put(photo, drum(0.48, 0.48, 0.26), M.black, 0, 0.64, 0.58)
    put(photo, drum(0.5, 0.5, 0.05), metal, 0, 0.64, 0.6)
    put(photo, drum(0.44, 0.46, 0.14), M.black, 0, 0.64, 0.77)
    put(photo, drum(0.39, 0.39, 0.02), M.black, 0, 0.64, 0.835)
    const glass = put(photo, new THREE.SphereGeometry(0.36, 40, 20), std({ color: pick('#20384a', '#5a1f68'), metalness: 0.7, roughness: 0.08 }), 0, 0.64, 0.82)
    glass.scale.z = 0.3; glass.castShadow = false
    if (dead) {
      const iris = put(photo, new THREE.SphereGeometry(0.23, 32, 16), glow('#ff8df2'), 0, 0.68, 0.875); iris.scale.z = 0.3; iris.castShadow = false
      const slit = put(photo, new THREE.SphereGeometry(0.2, 24, 12), glow('#140818'), 0, 0.68, 0.91); slit.scale.set(0.25, 0.98, 0.3); slit.castShadow = false
    }
    ;[-1, 1].forEach((k) => { put(photo, new THREE.TorusGeometry(0.075, 0.018, 8, 20), M.steel, k * 1.24, 1.12, 0) })
  }

  // ---------- the iPad: rebuilt when the screen's proportions change ----------
  const pad = new THREE.Group(); scene.add(pad)
  const hole = new THREE.MeshBasicMaterial({ color: 0, opacity: 0, transparent: true, blending: THREE.NoBlending, toneMapped: false })
  const TOP = 0.13
  let ratio = 0, X = 2, Z = 1.55
  const place = (o, x, z, ry = 0) => { o.position.x = x; o.position.z = z; o.rotation.y = ry }
  // the car sits in the gap between the plant, the notebook and the laptop; a portrait view crops that side,
  // so there it parks by the coffee, which makes room
  let portrait = false
  const parkCar = () => {
    if (portrait) place(car, X + 0.86, -Z - 0.38, 0.75); else place(car, -X - 2.15, -Z - 1.55, -1.25)
    place(cup, X + (portrait ? 2.35 : 1.87), -Z - 1.05, -0.5) // halfway between the laptop and the lanyard, unless the car is there
  }
  function shape(r) {
    dead = haunted // both desks may be alive at once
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
    place(book, -X - 1.95, -0.1, 0.13)
    pencil.position.set(-X - 1.75, 0.25, 0.5); pencil.rotation.set(Math.PI / 2, 0, 0.75, 'YXZ'); pencil.rotation.y = 0.55
    place(letter, -X - 1.2, Z + 0.95, -0.2)
    parkCar()
    place(buds, X + 1.35, 2.6, 0.3)
    place(plant, -X - 2.85, -Z - 2.6, pick(0, 0.25))
    place(candles, -X - 4.35, -Z - 1.35)
    place(badge, X + 3.5, 1)
    place(photo, X + 1.8, -Z - 3.75, -0.12)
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
    if (portrait !== wide < 1) { portrait = wide < 1; parkCar(); gl.shadowMap.needsUpdate = true }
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
    redraw: () => { last = '' },
    // compile off the main path, so the first scroll onto the desk does not hitch
    ready: (box) => { shape(box.w / box.h); return gl.compileAsync(scene, cam) },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose()
        const m = o.material
        if (m) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose() }
      })
      env.dispose(); gl.dispose(); gl.forceContextLoss()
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
