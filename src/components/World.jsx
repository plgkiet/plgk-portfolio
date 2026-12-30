import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { state, CREAM, BOOT_HOLD, DIVE, ZOOM } from '../state.js'
import { chapters, chapterOf } from '../story.js'
import { ReelOrbit } from './Extras.jsx'
import Reveal, { onlyIn, haunted } from './Reveal.jsx'
import { GroveTree } from './Grove.jsx'
import { buildSmallTree } from '../haunted.js'

/*
  A pocket planet (after messenger.abeto.co): a little messenger walks on a toon-shaded world.
  The road is marked by one signpost per chapter. The character always stands at the top of the world;
  walking rotates the planet underneath, so the camera can stay simple.
*/

export const R = 3
const WATER = -0.05
const UP = new THREE.Vector3(0, 1, 0)
const { clamp, smoothstep, lerp } = THREE.MathUtils

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(26)
const simplex = new SimplexNoise({ random: rand })

const SPAWN = new THREE.Vector3(0, 1, 0)
// invisible waypoints that shape the road and the clearings (nothing is drawn on them), fibonacci-ish spread
const SITES = Array.from({ length: 9 }, (_, i) => { // the map is drawn for nine, however many projects there are
  const y = 0.78 - i * (1.62 / 8)
  const r = Math.sqrt(1 - y * y)
  const th = -Math.PI / 2 + i * 2.39996
  return new THREE.Vector3(r * Math.cos(th), y, r * Math.sin(th)).normalize()
})
const FLAT = [SPAWN, ...SITES]


function baseHeight(d) {
  let h = simplex.noise3d(d.x * 1.25, d.y * 1.25, d.z * 1.25) * 0.17 + simplex.noise3d(d.x * 3.2 + 7, d.y * 3.2, d.z * 3.2) * 0.05
  for (const s of FLAT) {
    const dd = d.dot(s)
    if (dd < 0.95) continue
    const a = Math.acos(clamp(dd, -1, 1))
    const w = 1 - smoothstep(a, 0.13, 0.3)
    h += (0.035 - h) * w
  }
  return h
}

// ---------- the journey ----------
// A winding route that passes every waypoint, skirts lakes and climbs to a signpost per chapter.
// Scroll position maps straight to a point on it, so the messenger walks wherever you scroll.
const isLand = (d) => baseHeight(d) > WATER + 0.035
function nearLand(d) {
  if (isLand(d)) return d
  for (let k = 1; k < 40; k++) {
    const t = d.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(0.03 * k)).normalize()
    if (isLand(t) && !SITES.some((o) => o.dot(t) > Math.cos(0.18))) return t
  }
  return d
}
const slerpDir = (a, b, t) => {
  const ang = a.angleTo(b)
  if (ang < 1e-5) return a.clone()
  const ax = new THREE.Vector3().crossVectors(a, b).normalize()
  return a.clone().applyAxisAngle(ax, ang * t)
}
const WP = [SPAWN.clone()]
const SIGN_WP = [0]
{
  const left = SITES.map((_, i) => i)
  const per = [1, 2, 1, 1, 2, 1, 1]
  let cur = SPAWN.clone(), heading = new THREE.Vector3(0, 0, -1)
  const go = (p) => {
    heading = p.clone().sub(cur).normalize()
    WP.push(p)
    cur = p
  }
  for (let seg = 0; seg < per.length; seg++) {
    for (let n = 0; n < per[seg]; n++) {
      left.sort((a, b) => SITES[b].dot(cur) - SITES[a].dot(cur))
      const o = SITES[left.shift()]
      const side = cur.clone().addScaledVector(o, -cur.dot(o))
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
      side.normalize()
      go(o.clone().multiplyScalar(Math.cos(0.32)).addScaledVector(side, Math.sin(0.32)).normalize())
    }
    // next chapter's signpost: a little further on, bending away from the waypoint
    const turn = new THREE.Vector3().crossVectors(cur, heading).normalize()
    // straight on from the waypoint, no zig-zag
    let sign = cur.clone().addScaledVector(heading, 0.3).addScaledVector(turn, 0).normalize()
    sign = nearLand(sign)
    go(sign)
    SIGN_WP.push(WP.length - 1)
  }
}
// dense, evenly spaced samples (Catmull-Rom on the sphere)
const SUB = 24
const PATH = []
for (let i = 0; i < WP.length - 1; i++) {
  const p0 = WP[i - 1] || WP[i], p1 = WP[i], p2 = WP[i + 1], p3 = WP[i + 2] || WP[i + 1]
  for (let j = 0; j < SUB; j++) {
    const t = j / SUB, t2 = t * t, t3 = t2 * t
    const v = new THREE.Vector3()
      .addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t)
      .addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1)
      .addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t)
      .addScaledVector(p3, 0.5 * t3 - 0.5 * t2)
    PATH.push(v.normalize())
  }
}
PATH.push(WP[WP.length - 1].clone())
// straighten the road: diffuse every kink away, then move the waypoints off the road (not the road round them)
for (let it = 0; it < 1600; it++) {
  for (let i = 1; i < PATH.length - 1; i++) PATH[i].multiplyScalar(2).add(PATH[i - 1]).add(PATH[i + 1]).normalize()
}
{
  const CLEAR = 0.3
  const away = new THREE.Vector3()
  for (const h of SITES) {
    for (let it = 0; it < 6; it++) {
      let best = -2, q = null
      for (const p of PATH) { const d = p.dot(h); if (d > best) { best = d; q = p } }
      if (best <= Math.cos(CLEAR)) break
      away.copy(h).addScaledVector(q, -q.dot(h))
      if (away.lengthSq() < 1e-10) away.set(1, 0, 0).addScaledVector(q, -q.x)
      away.normalize()
      h.copy(q).multiplyScalar(Math.cos(CLEAR + 0.02)).addScaledVector(away, Math.sin(CLEAR + 0.02)).normalize()
    }
  }
}
// and keep them off the chapter stops, the last one most of all, so nothing stands between the car and you
{
  const stops = SIGN_WP.map((w, i) => [PATH[Math.min(w * SUB, PATH.length - 1)], i === SIGN_WP.length - 1 ? 0.6 : 0.34])
  const away = new THREE.Vector3()
  for (const h of SITES) {
    for (const [q, r] of stops) {
      if (h.dot(q) <= Math.cos(r)) continue
      away.copy(h).addScaledVector(q, -q.dot(h))
      if (away.lengthSq() < 1e-10) away.set(1, 0, 0).addScaledVector(q, -q.x)
      away.normalize()
      h.copy(q).multiplyScalar(Math.cos(r)).addScaledVector(away, Math.sin(r)).normalize()
    }
  }
}
export const __PATH = PATH
const CUM = [0]
for (let i = 1; i < PATH.length; i++) CUM.push(CUM[i - 1] + PATH[i - 1].angleTo(PATH[i]))
export const STOPS_S = SIGN_WP.map((w) => CUM[Math.min(w * SUB, CUM.length - 1)])
const STOPS = SIGN_WP.map((w) => PATH[Math.min(w * SUB, PATH.length - 1)])
// signposts sit beside the road; the walkers go around them
export const SIGN_DIRS = SIGN_WP.map((wpi, i) => {
  const k = Math.min(wpi * SUB, PATH.length - 2)
  const tan = PATH[k + 1].clone().sub(PATH[Math.max(0, k - 1)]).normalize()
  const side = new THREE.Vector3().crossVectors(STOPS[i], tan).normalize()
  return STOPS[i].clone().addScaledVector(side, 0.26).normalize()
})
function pathAt(s, out) {
  let lo = 0, hi = CUM.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (CUM[m] <= s) lo = m; else hi = m }
  const span = CUM[hi] - CUM[lo] || 1
  return out.copy(PATH[lo]).lerp(PATH[hi], clamp((s - CUM[lo]) / span, 0, 1)).normalize()
}
const ROAD = PATH.filter((_, i) => i % 2 === 0)
const COS_ROAD = Math.cos(0.11)

function height(d) {
  let h = baseHeight(d)
  let rw = 0
  for (const s of ROAD) {
    const dd = d.dot(s)
    if (dd < COS_ROAD) continue
    rw = Math.max(rw, 1 - smoothstep(Math.acos(clamp(dd, -1, 1)), 0.05, 0.11))
  }
  if (rw > 0) h += (Math.max(0.02, Math.min(h, 0.06)) - h) * rw
  return h
}

// ---------- the road: a smooth ribbon along the journey, laid on the terrain ----------
const ROAD_W = 0.036
function roadTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const x = c.getContext('2d')
  x.fillStyle = '#4a433c'
  x.fillRect(0, 0, 128, 256)
  // a little grain
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,220' : '0,0,0'},${Math.random() * 0.06})`
    x.fillRect(Math.random() * 128, Math.random() * 256, 2, 2)
  }
  x.fillStyle = '#efe4cf'
  x.fillRect(0, 0, 9, 256)
  x.fillRect(119, 0, 9, 256)
  x.fillStyle = '#2f2a25'
  x.fillRect(9, 0, 4, 256)
  x.fillRect(115, 0, 4, 256)
  x.fillStyle = '#e9c46a'
  x.fillRect(59, 30, 10, 110)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}
function buildRoad() {
  const n = PATH.length
  const pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2), idx = []
  const tan = new THREE.Vector3(), side = new THREE.Vector3(), a = new THREE.Vector3()
  let along = 0
  for (let i = 0; i < n; i++) {
    const p = PATH[i]
    tan.copy(PATH[Math.min(n - 1, i + 1)]).sub(PATH[Math.max(0, i - 1)]).normalize()
    side.crossVectors(p, tan).normalize()
    if (i > 0) along += PATH[i - 1].angleTo(p) * R
    for (let k = 0; k < 2; k++) {
      a.copy(p).addScaledVector(side, (k ? 1 : -1) * ROAD_W).normalize()
      // sit just above whichever is higher, the middle or this edge, so the terrain never pokes through
      const h = Math.max(height(a), height(p), WATER + 0.01) + 0.012
      a.multiplyScalar(R + h)
      pos.set([a.x, a.y, a.z], (i * 2 + k) * 3)
      uv.set([k, along / (ROAD_W * R * 4)], (i * 2 + k) * 2)
    }
    if (i < n - 1) {
      const q = i * 2
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
// same sandy cream as before, just with clean edges
const roadMat = new THREE.MeshToonMaterial({ color: '#dcc9a0', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })

// ---------- the haunted tree's detour: the car goes round the tree instead of through it, over open ground ----------
const RING = 0.52 // radius of the loop, as an angle from the tree (which stands on SPAWN, the pole)
const JOIN = PATH.findIndex((p) => p.angleTo(UP) >= RING) // where the journey crosses the loop
const LOOP_END = PATH.findIndex((p) => p.angleTo(UP) >= RING * 1.35)
const LOOP_END_S = CUM[LOOP_END]
const AZ = Math.atan2(PATH[JOIN].z, PATH[JOIN].x)
const TREE_YAW = Math.atan2(pathAt(0.03, new THREE.Vector3()).x, pathAt(0.03, new THREE.Vector3()).z) + 0.7 // its face to the camera, see `twist`
const ringDir = (a) => new THREE.Vector3(Math.sin(RING) * Math.cos(a), Math.cos(RING), Math.sin(RING) * Math.sin(a))
const RING_N = 260
const RING_PTS = Array.from({ length: RING_N + 1 }, (_, i) => ringDir(AZ + (i / RING_N) * Math.PI * 2))
// height of the detour: what the wheels stand on, evened out along the way
function level(pts) {
  const n = pts.length, side = new THREE.Vector3(), a = new THREE.Vector3()
  const at = (i) => (i + (n - 1) * 4) % (n - 1)
  let h = pts.map((p, i) => {
    side.crossVectors(p, a.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)])).normalize()
    return Math.max(WATER + 0.01, height(p), ...[-1, 1].map((k) => height(a.copy(p).addScaledVector(side, k * ROAD_W * 0.6).normalize())))
  })
  h = h.map((_, i) => Math.max(...[-1, 0, 1].map((k) => h[at(i + k)])))
  for (let it = 0; it < 3; it++) h = h.map((_, i) => (h[at(i - 2)] + h[at(i - 1)] + h[i] + h[at(i + 1)] + h[at(i + 2)]) / 5)
  return h
}
// what the car follows while the tree grows: out from the pole, once round, and back onto the journey
const LOOP = (() => {
  const pts = PATH.slice(0, PATH.findIndex((p) => p.angleTo(UP) >= RING * 0.72)).map((p) => p.clone())
  for (let i = 0; i <= 220; i++) pts.push(ringDir(AZ + lerp(0.22, Math.PI * 2 - 0.22, i / 220)))
  for (let i = PATH.findIndex((p) => p.angleTo(UP) >= RING * 1.2); i <= LOOP_END; i++) pts.push(PATH[i].clone())
  // even steps, then round the corners off
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + pts[i - 1].angleTo(pts[i]))
  const N = 400, out = []
  for (let i = 0, j = 0; i <= N; i++) {
    const s = (i / N) * len[len.length - 1]
    while (j < len.length - 2 && len[j + 1] < s) j++
    out.push(pts[j].clone().lerp(pts[j + 1], (s - len[j]) / (len[j + 1] - len[j] || 1)).normalize())
  }
  for (let it = 0; it < 40; it++) for (let i = 1; i < N; i++) out[i].multiplyScalar(2).add(out[i - 1]).add(out[i + 1]).normalize()
  const ringH = level(RING_PTS)
  let hs = out.map((p) => {
    const near = 1 - smoothstep(Math.abs(p.angleTo(UP) - RING), 0.03, 0.08)
    const t = ((Math.atan2(p.z, p.x) - AZ) / (Math.PI * 2) + 2) % 1
    return lerp(Math.max(height(p), WATER + 0.01), ringH[Math.round(t * RING_N)], near)
  })
  for (let it = 0; it < 4; it++) hs = hs.map((h, i) => (hs[Math.max(0, i - 1)] + h * 2 + hs[Math.min(N, i + 1)]) / 4)
  return { pts: out, hs, N, len: len[len.length - 1] }
})()
function loopAt(q, out) {
  const f = clamp(q, 0, 1) * LOOP.N, i = Math.min(LOOP.N - 1, Math.floor(f))
  return out.copy(LOOP.pts[i]).lerp(LOOP.pts[i + 1], f - i).normalize()
}
const loopH = (q) => { const f = clamp(q, 0, 1) * LOOP.N, i = Math.min(LOOP.N - 1, Math.floor(f)); return lerp(LOOP.hs[i], LOOP.hs[i + 1], f - i) }
const nearLoop = (d) => Math.abs(d.angleTo(UP) - RING) < 0.085

// ---------- materials ----------
const grad = (() => {
  const t = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat)
  t.minFilter = t.magFilter = THREE.NearestFilter
  t.needsUpdate = true
  return t
})()
const mats = {}
function toon(color, { flat = true, emissive = '#000000', vertexColors = false, transparent = 0, ghost = '', glow = 0, only = '' } = {}) {
  const key = [color, flat, emissive, vertexColors, transparent, ghost, glow, only].join()
  if (mats[key]) return mats[key]
  const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, flatShading: flat, emissive, vertexColors, transparent: !!transparent, opacity: transparent || 1 })
  if (ghost) haunted(m, ghost, glow) // its colour in the dead world
  if (only) onlyIn(m, only) // lives in one world only
  return (mats[key] = m)
}
const hauntOnlyMats = {}
function hauntOnly(color, lit = false) {
  return (hauntOnlyMats[color + lit] ||= onlyIn(lit ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color, gradientMap: grad }), 'dead'))
}
const outlines = {}
function outlineMat(w, only = '') {
  if (outlines[w + only]) return outlines[w + only]
  const m = new THREE.ShaderMaterial({
    uniforms: { uW: { value: w }, uC: { value: new THREE.Color('#1b1813') } },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      uniform float uW;
      void main() {
        vec4 p = vec4(position + normal * uW, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }
    `,
    fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.0); }',
  })
  return (outlines[w + only] = only ? onlyIn(m, only) : m)
}
// inverted-hull outline needs smooth normals, otherwise hard edges crack open
const outlineCache = new WeakMap()
function outlineGeo(g) {
  if (outlineCache.has(g)) return outlineCache.get(g)
  const c = new THREE.BufferGeometry()
  c.setAttribute('position', g.attributes.position.clone())
  if (g.index) c.setIndex(g.index.clone())
  const m = mergeVertices(c, 1e-4)
  m.computeVertexNormals()
  outlineCache.set(g, m)
  return m
}

function T({ geo, color, ghost, opts, w = 0.008, ...props }) {
  return (
    <group {...props}>
      <mesh geometry={geo} material={toon(color, ghost ? { ...opts, ghost } : opts)} />
      <mesh geometry={outlineGeo(geo)} material={outlineMat(w)} />
    </group>
  )
}

// ---------- planet ----------
function buildPlanet() {
  const geo = new THREE.IcosahedronGeometry(R, 30)
  const pos = geo.attributes.position
  const v = new THREE.Vector3()
  const hs = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize()
    const h = height(v)
    hs[i] = h
    v.multiplyScalar(R + Math.max(h, WATER))
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  const col = new Float32Array(pos.count * 3)
  const g1 = new THREE.Color('#9db27a'), g2 = new THREE.Color('#84a065'), g3 = new THREE.Color('#c2c98a')
  const w1 = new THREE.Color('#6fa9bb'), w2 = new THREE.Color('#8cc2cf')
  const sand = new THREE.Color('#e3d2a6'), plaza = new THREE.Color('#d8c69c')
  const c = new THREE.Color(), ctr = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    const mx = Math.max(hs[i], hs[i + 1], hs[i + 2])
    const mn = Math.min(hs[i], hs[i + 1], hs[i + 2])
    const avg = (hs[i] + hs[i + 1] + hs[i + 2]) / 3
    ctr.set(0, 0, 0)
    for (let k = 0; k < 3; k++) ctr.add(v.fromBufferAttribute(pos, i + k))
    ctr.normalize()
    const nearSite = FLAT.some((s) => ctr.dot(s) > Math.cos(0.105))
    const onRoad = false // the road is a smooth ribbon mesh laid on top (buildRoad)
    if (mx <= WATER) c.copy(w1).lerp(w2, rand())
    else if (mn < WATER + 0.012) c.copy(sand)
    else if (nearSite || onRoad) c.copy(plaza).offsetHSL(0, 0, (rand() - 0.5) * 0.04)
    else c.copy(g1).lerp(g2, rand() * 0.8).lerp(g3, smoothstep(avg, 0.05, 0.17))
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  return geo
}

const placeQ = (dir, yaw) => new THREE.Quaternion().setFromUnitVectors(UP, dir).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
const surface = (dir, sink = 0.01) => dir.clone().multiplyScalar(R + Math.max(height(dir), WATER) - sink)

// obstacles the walker slides around: { dir, r (angular radius), cos }
const OBST = []
const addObst = (dir, r) => OBST.push({ dir, r, cos: Math.cos(r) })
SIGN_DIRS.forEach((d) => addObst(d, 0.014))

function scatter(n, minSep, keepOut) {
  const out = []
  let tries = 0
  while (out.length < n && tries++ < 6000) {
    const d = new THREE.Vector3().randomDirection()
    if (height(d) < WATER + 0.03) continue
    if (FLAT.some((s) => d.dot(s) > Math.cos(keepOut))) continue
    if (PATH.some((s) => d.dot(s) > Math.cos(0.19))) continue // a wide clean verge on both sides of the road
    if (STOPS.some((s) => d.dot(s) > Math.cos(0.2))) continue
    if (out.some((o) => o.dot(d) > Math.cos(minSep))) continue
    out.push(d)
  }
  return out
}

function makeInstanced(geo, items, w, opts = {}) {
  const mesh = new THREE.InstancedMesh(geo, toon('#ffffff', opts), items.length)
  items.forEach((it, i) => {
    mesh.setMatrixAt(i, it.m)
    mesh.setColorAt(i, it.c)
  })
  const o = new THREE.InstancedMesh(outlineGeo(geo), outlineMat(w, opts.only), items.length)
  o.instanceMatrix = mesh.instanceMatrix
  mesh.frustumCulled = o.frustumCulled = false
  const g = new THREE.Group()
  g.add(mesh, o)
  return g
}

// at the last stop the car faces you down the line of the road: nothing may grow in between
const LAST = PATH[PATH.length - 1], ONWARD = LAST.clone().sub(PATH[PATH.length - 4]).normalize(), ASIDE = new THREE.Vector3().crossVectors(LAST, ONWARD).normalize()
const inFarewell = (d) => { const a = d.dot(ONWARD); return d.dot(LAST) > 0.7 && a > -0.03 && Math.abs(d.dot(ASIDE)) < 0.17 }

function buildFlora() {
  const trunk = new THREE.CylinderGeometry(0.018, 0.026, 0.12, 5).translate(0, 0.06, 0)
  const round = new THREE.IcosahedronGeometry(0.1, 0).translate(0, 0.19, 0)
  const pine = mergeGeometries([new THREE.ConeGeometry(0.1, 0.17, 6).translate(0, 0.17, 0), new THREE.ConeGeometry(0.075, 0.14, 6).translate(0, 0.26, 0)])
  const rock = new THREE.DodecahedronGeometry(0.06, 0).translate(0, 0.02, 0)
  const trunks = [], rounds = [], pines = [], rocks = []
  // the dead world's woods stand exactly where the living ones do: bare claws, and graves between them
  const claws = [[], [], []], graves = []
  const clawCols = ['#2a292c', '#3b3a3e', '#1f1e21', '#4a484d']
  const crowns = ['#6f9460', '#85a86a', '#9bb56f', '#c9a25a']
  const pineCols = ['#557a55', '#4d6e57', '#6b8a5a']
  for (const d of scatter(120, 0.09, 0.2)) {
    const s = 0.75 + rand() * 0.6
    const m = new THREE.Matrix4().compose(surface(d), placeQ(d, rand() * 6.28), new THREE.Vector3(s, s * (0.9 + rand() * 0.3), s))
    trunks.push({ m, c: new THREE.Color('#8a6446') })
    if (rand() < 0.55) rounds.push({ m, c: new THREE.Color(crowns[Math.floor(rand() * (rand() < 0.12 ? 4 : 3))]) })
    else pines.push({ m, c: new THREE.Color(pineCols[Math.floor(rand() * 3)]) })
    addObst(d, 0.012 * s)
    const k = s * (1 + rand() * 0.35)
    claws[Math.floor(rand() * 3)].push({ m: new THREE.Matrix4().compose(surface(d), placeQ(d, rand() * 6.28), new THREE.Vector3(k, k * (1 + rand() * 0.35), k)), c: new THREE.Color(clawCols[Math.floor(rand() * 4)]) })
  }
  for (const d of scatter(34, 0.12, 0.16)) {
    const s = (0.6 + rand() * 1.3) * (nearLoop(d) ? 0.01 : 1)
    const m = new THREE.Matrix4().compose(surface(d, 0.015), placeQ(d, rand() * 6.28), new THREE.Vector3(s * 1.2, s * 0.8, s))
    rocks.push({ m, c: new THREE.Color('#a59d8f').offsetHSL(0, 0, (rand() - 0.5) * 0.1) })
    addObst(d, 0.016 * s)
  }
  for (const d of scatter(46, 0.1, 0.16)) {
    const s = 0.75 + rand() * 0.5
    graves.push({ m: new THREE.Matrix4().compose(surface(d, 0.012), placeQ(d, rand() * 6.28).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.35))), new THREE.Vector3(s, s, s)), c: new THREE.Color('#5f7f8a').offsetHSL(0, 0, (rand() - 0.5) * 0.12) })
  }
  const at = new THREE.Vector3()
  for (const list of [trunks, rounds, pines, rocks, graves, ...claws]) list.splice(0, Infinity, ...list.filter(({ m }) => !inFarewell(at.setFromMatrixPosition(m).normalize())))
  OBST.splice(0, Infinity, ...OBST.filter((o) => !inFarewell(o.dir)))
  // nothing dead stands on the loop, or among the big tree's roots
  const clear = ({ m }) => { const d = new THREE.Vector3().setFromMatrixPosition(m).normalize(); return !nearLoop(d) && d.angleTo(UP) > 0.42 }
  const g = new THREE.Group()
  const live = { only: 'live' }, dead = { only: 'dead' }
  // the living woods at the top step down into the ground while the great tree is up
  const aside = (g.userData.aside = new THREE.Group()); g.add(aside)
  for (const [geo, list, w] of [[trunk, trunks, 0.007], [round, rounds, 0.008], [pine, pines, 0.008]]) {
    g.add(makeInstanced(geo, list.filter(clear), w, live)); aside.add(makeInstanced(geo, list.filter((o) => !clear(o)), w, live))
  }
  g.add(makeInstanced(rock, rocks, 0.008))
  claws.forEach((items, i) => g.add(makeInstanced(buildSmallTree(5 + i), items.filter(clear), 0.004, dead)))
  g.add(makeInstanced(G.grave, graves.filter(clear), 0.006, dead))
  return g
}

function buildClouds() {
  const parts = [
    [0, 0, 0, 0.22], [0.2, -0.03, 0.02, 0.16], [-0.2, -0.04, 0, 0.15], [0.07, 0.1, -0.03, 0.15], [-0.08, 0.06, 0.06, 0.13],
  ].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z))
  const geo = mergeGeometries(parts)
  const groups = [0, 1].map((k) => {
    const items = []
    for (let i = 0; i < 4; i++) {
      const d = new THREE.Vector3().randomDirection()
      const s = 0.7 + rand() * 0.6
      const m = new THREE.Matrix4().compose(d.multiplyScalar(R + 2.1 + rand() * 0.6), placeQ(d.clone().normalize(), rand() * 6), new THREE.Vector3(s, s * 0.7, s))
      items.push({ m, c: new THREE.Color('#fbf5ea') })
    }
    const g = makeInstanced(geo, items, 0.01, { ghost: '#2f4650' })
    g.userData.axis = new THREE.Vector3(rand() - 0.5, 1, rand() - 0.5).normalize()
    g.userData.speed = (k ? -1 : 1) * (0.025 + rand() * 0.02)
    return g
  })
  return groups
}

// ---------- car, signposts, characters ----------
// the messenger and Bơ ride a little car instead of walking
const DRIVE = true

// a side silhouette drawn in (z, y), given a width and soft edges
function profile(width, draw, bevel = 0.007) {
  const p = new THREE.Shape()
  draw(p)
  return new THREE.ExtrudeGeometry(p, { depth: width, curveSegments: 10, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 })
    .translate(0, 0, -width / 2)
    .rotateY(-Math.PI / 2)
}

export const G = {
  // open-top two-row roadster (front = +z): driver up front, Bơ in the back
  carBody: profile(0.25, (p) => {
    p.moveTo(-0.3, 0.085)
    p.lineTo(-0.268, 0.06)
    p.absarc(-0.2, 0.06, 0.068, Math.PI, 0, true)
    p.lineTo(0.132, 0.06)
    p.absarc(0.2, 0.06, 0.068, Math.PI, 0, true)
    p.lineTo(0.3, 0.085)
    p.quadraticCurveTo(0.31, 0.142, 0.28, 0.142)
    p.lineTo(-0.28, 0.142)
    p.quadraticCurveTo(-0.31, 0.142, -0.3, 0.085)
  }),
  carHood: profile(0.225, (p) => {
    p.moveTo(0.14, 0.14)
    p.lineTo(0.14, 0.192)
    p.quadraticCurveTo(0.29, 0.192, 0.298, 0.14)
  }),
  carTail: profile(0.225, (p) => {
    p.moveTo(-0.222, 0.14)
    p.lineTo(-0.222, 0.188)
    p.quadraticCurveTo(-0.292, 0.186, -0.298, 0.14)
  }),
  // doors dip in the middle
  carDoor: profile(0.012, (p) => {
    p.moveTo(-0.225, 0.14)
    p.lineTo(-0.225, 0.188)
    p.quadraticCurveTo(-0.16, 0.166, -0.06, 0.166)
    p.quadraticCurveTo(0.09, 0.164, 0.145, 0.192)
    p.lineTo(0.145, 0.14)
  }),
  carFender: profile(0.044, (p) => {
    p.absarc(0, 0, 0.08, 0, Math.PI, false)
    p.absarc(0, 0, 0.066, Math.PI, 0, true)
  }, 0.003),
  carSill: new THREE.BoxGeometry(0.284, 0.016, 0.24).translate(0, 0.082, 0),
  carSeat: new RoundedBoxGeometry(0.21, 0.11, 0.035, 2, 0.014).translate(0, 0.2, 0),
  carGlass: new THREE.BoxGeometry(0.222, 0.066, 0.005).translate(0, 0.038, 0),
  carPost: new THREE.CylinderGeometry(0.006, 0.006, 0.076, 6).translate(0, 0.038, 0),
  carRail: new THREE.CapsuleGeometry(0.006, 0.226, 3, 6).rotateZ(Math.PI / 2).translate(0, 0.075, 0),
  carSteer: new THREE.TorusGeometry(0.032, 0.006, 6, 16),
  carTyre: new THREE.CylinderGeometry(0.056, 0.056, 0.045, 18).rotateZ(Math.PI / 2),
  carRim: new THREE.CylinderGeometry(0.034, 0.034, 0.05, 8).rotateZ(Math.PI / 2),
  carCap: new THREE.CylinderGeometry(0.013, 0.013, 0.056, 8).rotateZ(Math.PI / 2),
  carBumper: new THREE.CapsuleGeometry(0.013, 0.25, 4, 8).rotateZ(Math.PI / 2),
  carGrille: new RoundedBoxGeometry(0.1, 0.036, 0.014, 2, 0.006),
  carBar: new THREE.BoxGeometry(0.006, 0.03, 0.006),
  carLampRim: new THREE.CylinderGeometry(0.029, 0.025, 0.03, 14).rotateX(Math.PI / 2),
  carLamp: new THREE.CylinderGeometry(0.021, 0.021, 0.006, 14).rotateX(Math.PI / 2),
  carTailLamp: new THREE.CylinderGeometry(0.014, 0.014, 0.012, 10).rotateX(Math.PI / 2),

  signPole: new THREE.CylinderGeometry(0.008, 0.01, 0.3, 5).translate(0, 0.15, 0),
  signBoard: new THREE.BoxGeometry(0.16, 0.07, 0.015).translate(0, 0.27, 0),
  // voxel messenger (same box language as plgk-office's VoxelAgent)
  body: new THREE.BoxGeometry(0.13, 0.13, 0.085).translate(0, 0.19, 0),
  head: new THREE.BoxGeometry(0.12, 0.11, 0.11).translate(0, 0.315, 0),
  hair: new THREE.BoxGeometry(0.126, 0.03, 0.116).translate(0, 0.37, -0.004),
  cap: new THREE.BoxGeometry(0.13, 0.035, 0.12).translate(0, 0.395, 0),
  brim: new THREE.BoxGeometry(0.11, 0.012, 0.06).translate(0, 0.382, 0.08),
  leg: new THREE.BoxGeometry(0.05, 0.12, 0.055).translate(0, -0.06, 0),
  arm: new THREE.BoxGeometry(0.04, 0.12, 0.045).translate(0, -0.055, 0),
  bag: new THREE.BoxGeometry(0.085, 0.075, 0.04).translate(0.085, 0.15, 0.03),
  strap: new THREE.BoxGeometry(0.136, 0.016, 0.092).rotateZ(-0.75).translate(0, 0.2, 0),
  letter: new THREE.BoxGeometry(0.06, 0.04, 0.008).translate(0.085, 0.2, 0.03),
  eye: new THREE.BoxGeometry(0.018, 0.026, 0.006),
  // dead world only
  horn: new THREE.ConeGeometry(0.014, 0.07, 5).translate(0, 0.03, 0),
  grin: mergeGeometries([-0.03, -0.015, 0, 0.015, 0.03].map((x, i) => new THREE.BoxGeometry(0.009, i % 2 ? 0.012 : 0.018, 0.004).translate(x, Math.abs(x) * 0.35, 0))),
  wisp: new THREE.IcosahedronGeometry(0.018, 1),
  grave: profile(0.03, (p) => {
    p.moveTo(-0.05, 0)
    p.lineTo(-0.05, 0.1)
    p.absarc(0, 0.1, 0.05, Math.PI, 0, true)
    p.lineTo(0.05, 0)
  }, 0.004),
  // dog "Bơ"
  dBody: new THREE.BoxGeometry(0.08, 0.07, 0.15).translate(0, 0.085, 0),
  dHead: new THREE.BoxGeometry(0.08, 0.075, 0.075).translate(0, 0.14, 0.09),
  dSnout: new THREE.BoxGeometry(0.045, 0.035, 0.04).translate(0, 0.125, 0.14),
  dEar: new THREE.BoxGeometry(0.022, 0.04, 0.02),
  dLeg: new THREE.BoxGeometry(0.022, 0.05, 0.022).translate(0, -0.025, 0),
  dTail: new THREE.BoxGeometry(0.018, 0.018, 0.06).translate(0, 0, -0.03),
  blob: new THREE.CircleGeometry(0.12, 20).rotateX(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.05, 0.07, 28).rotateX(-Math.PI / 2),
}
function signTexture(i) {
  // the chapters are the only landmarks: a big dark pill
  const c = document.createElement('canvas')
  c.width = 720
  c.height = 150
  const x = c.getContext('2d')
  x.fillStyle = 'rgba(14,13,11,0.9)'
  x.beginPath()
  x.roundRect(4, 4, 712, 142, 70)
  x.fill()
  x.strokeStyle = '#e9c9a0'
  x.lineWidth = 4
  x.stroke()
  x.textBaseline = 'middle'
  x.fillStyle = '#e9c9a0'
  x.font = '700 50px "JetBrains Mono", monospace'
  x.fillText(String(i + 1).padStart(2, '0'), 52, 77)
  x.fillStyle = '#f3ece0'
  const title = chapters[i].title.join(' ').toUpperCase()
  let fs = 56
  do { x.font = `800 ${fs}px Archivo, sans-serif` } while (x.measureText(title).width > 500 && --fs > 20)
  x.fillText(title, 160, 79)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Chapter signpost beside the road
function Sign({ i, api }) {
  const label = useRef()
  const { position, quaternion } = useMemo(() => {
    const d = SIGN_DIRS[i]
    return { position: surface(d, 0.005), quaternion: placeQ(d, 0) }
  }, [i])
  const tex = useMemo(() => signTexture(i), [i])
  useEffect(() => {
    api.current.signs[i] = label.current
    return () => tex.dispose()
  }, [api, i, tex])
  return (
    <group position={position} quaternion={quaternion}>
      <T geo={G.signPole} color="#6b4a33" w={0.004} />
      <T geo={G.signBoard} color={CREAM} w={0.005} />
      <sprite ref={label} position={[0, 0.55, 0]} scale={[0.72, 0.15, 1]} renderOrder={6}>
        <spriteMaterial map={tex} transparent depthWrite={false} />
      </sprite>
    </group>
  )
}

function Messenger({ api }) {
  const r = useRef({})
  useEffect(() => {
    api.current.rig = r.current
  }, [api])
  const set = (k) => (el) => (r.current[k] = el)
  const COAT = '#d0583c', PANTS = '#2f3442', SKIN = '#f1c27d', HAIR = '#2b1d14', CAP = '#2f4858', RED = '#c22f33'
  return (
    <group ref={set('root')}>
      <mesh geometry={G.blob} position-y={0.004} renderOrder={1}>
        <meshBasicMaterial color="#1b1813" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      {/* will-o'-the-wisps circling the car, dead world only */}
      {[0, 1, 2].map((i) => <mesh key={i} ref={set('wisp' + i)} geometry={G.wisp} material={hauntOnly(i === 1 ? '#8de8e0' : '#ff9df5', true)} />)}
      <group ref={set('car')}>
        <T geo={G.carBody} color={RED} ghost="#3a2a45" w={0.006} />
        <T geo={G.carHood} color={RED} ghost="#3a2a45" w={0.004} />
        <T geo={G.carTail} color={RED} ghost="#3a2a45" w={0.004} />
        <mesh geometry={G.carSill} material={toon(CREAM, { ghost: '#8d7f96' })} />
        {[-1, 1].map((x) => (
          <group key={x}>
            <T geo={G.carDoor} color={RED} ghost="#3a2a45" position={[x * 0.125, 0, 0]} w={0.003} />
            {[0.2, -0.2].map((z) => <T key={z} geo={G.carFender} color="#8f1d22" ghost="#231829" position={[x * 0.152, 0.058, z]} w={0.003} />)}
            {/* round headlights in cream rims, little round tail lights */}
            <T geo={G.carLampRim} color={CREAM} ghost="#8d7f96" position={[x * 0.09, 0.142, 0.302]} w={0.003} />
            <mesh geometry={G.carLamp} material={toon('#fff3c4', { emissive: '#9a8a50', ghost: '#f0a0ff', glow: 1.2 })} position={[x * 0.09, 0.142, 0.318]} />
            <T geo={G.carTailLamp} color="#ff5a4a" ghost="#d86bff" opts={{ emissive: '#7a1a14', glow: 1 }} position={[x * 0.098, 0.128, -0.31]} w={0.003} />
            <T geo={G.carPost} color={CREAM} ghost="#8d7f96" position={[x * 0.115, 0.194, 0.15]} rotation-x={-0.14} w={0.002} />
          </group>
        ))}
        <T geo={G.carGrille} color="#2b2622" ghost="#120c17" position={[0, 0.118, 0.311]} w={0.002} />
        {[-0.03, -0.01, 0.01, 0.03].map((x) => <mesh key={x} geometry={G.carBar} material={toon(CREAM, { ghost: '#8d7f96' })} position={[x, 0.118, 0.319]} />)}
        <T geo={G.carBumper} color={CREAM} ghost="#8d7f96" position={[0, 0.075, 0.318]} w={0.003} />
        <T geo={G.carBumper} color={CREAM} ghost="#8d7f96" position={[0, 0.075, -0.316]} w={0.003} />
        <T geo={G.carSeat} color="#8a5a36" ghost="#4a3350" w={0.004} />
        <T geo={G.carSeat} color="#8a5a36" ghost="#4a3350" position={[0, 0, -0.205]} w={0.004} />
        <mesh geometry={G.carSteer} material={toon('#2b2622', { ghost: '#120c17' })} position={[0, 0.212, 0.112]} rotation-x={0.4} />
        <group position={[0, 0.194, 0.15]} rotation-x={-0.14}>
          <T geo={G.carRail} color={CREAM} ghost="#8d7f96" w={0.002} />
          <mesh geometry={G.carGlass} material={toon('#bfe3ef', { transparent: 0.4, ghost: '#7d4f94' })} />
        </group>
        {[[-0.155, 0.2], [0.155, 0.2], [-0.155, -0.2], [0.155, -0.2]].map(([x, z], i) => (
          <group key={i} ref={set('wheel' + i)} position={[x, 0.056, z]}>
            <T geo={G.carTyre} color="#1f1d1a" ghost="#0f0b14" w={0.004} />
            <mesh geometry={G.carRim} material={toon(CREAM, { ghost: '#8d7f96' })} />
            <mesh geometry={G.carCap} material={toon(RED, { ghost: '#7a3f86' })} />
          </group>
        ))}
      </group>
      <group ref={set('body')}>
        <group ref={set('legL')} position={[-0.032, 0.125, 0]}><T geo={G.leg} color={PANTS} ghost="#17131f" w={0.006} /></group>
        <group ref={set('legR')} position={[0.032, 0.125, 0]}><T geo={G.leg} color={PANTS} ghost="#17131f" w={0.006} /></group>
        <T geo={G.body} color={COAT} ghost="#3d2549" w={0.007} />
        <T geo={G.strap} color="#5a3b26" ghost="#2a1b33" w={0.003} />
        <T geo={G.bag} color="#8a5a36" ghost="#4a3350" w={0.005} />
        <T geo={G.letter} color="#f6efe0" ghost="#f0b4ea" w={0.003} />
        <group ref={set('armL')} position={[-0.087, 0.25, 0]}><T geo={G.arm} color={COAT} ghost="#3d2549" w={0.006} /></group>
        <group ref={set('armR')} position={[0.087, 0.25, 0]}><T geo={G.arm} color={COAT} ghost="#3d2549" w={0.006} /></group>
        <group ref={set('head')}>
          <T geo={G.head} color={SKIN} ghost="#6d6590" w={0.007} />
          <T geo={G.hair} color={HAIR} ghost="#2a2038" w={0.004} />
          <T geo={G.cap} color={CAP} ghost="#1d1526" w={0.005} />
          <T geo={G.brim} color={CAP} ghost="#1d1526" w={0.004} />
          {/* the haunted one: little horns, a wide stitched grin */}
          {[-1, 1].map((x) => <mesh key={x} geometry={G.horn} material={hauntOnly('#e8dcf0')} position={[x * 0.045, 0.41, 0.01]} rotation={[-0.25, 0, x * -0.4]} />)}
          <mesh geometry={G.grin} material={hauntOnly('#ff8df2', true)} position={[0, 0.284, 0.0565]} />
          <mesh geometry={G.eye} material={toon('#1b1813', { ghost: '#ff8df2', glow: 1.6 })} position={[-0.026, 0.32, 0.056]} />
          <mesh geometry={G.eye} material={toon('#1b1813', { ghost: '#ff8df2', glow: 1.6 })} position={[0.026, 0.32, 0.056]} />
        </group>
      </group>
    </group>
  )
}

// Bơ, the orange dog from plgk-office, tags along behind the messenger
function Dog({ api }) {
  const r = useRef({})
  useEffect(() => {
    api.current.dog = r.current
  }, [api])
  const set = (k) => (el) => (r.current[k] = el)
  const FUR = '#d98a3d', BELLY = '#fbf3e4', DARK = '#3b2a20'
  return (
    <group ref={set('root')}>
      <mesh geometry={G.blob} scale={0.75} position-y={0.004} renderOrder={1}>
        <meshBasicMaterial color="#1b1813" transparent opacity={0.25} depthWrite={false} />
      </mesh>
      <group ref={set('body')}>
        <T geo={G.dBody} color={FUR} ghost="#8b82a6" w={0.005} />
        <T geo={G.dHead} color={FUR} ghost="#8b82a6" w={0.005} />
        <T geo={G.dSnout} color={BELLY} ghost="#a79fc0" w={0.004} />
        <mesh geometry={G.eye} material={toon(DARK, { ghost: '#1c1424' })} position={[0, 0.142, 0.161]} scale={[1.2, 0.8, 1]} />
        <mesh geometry={G.eye} material={toon(DARK, { ghost: '#ff8df2', glow: 1.6 })} position={[-0.022, 0.16, 0.128]} scale={0.8} />
        <mesh geometry={G.eye} material={toon(DARK, { ghost: '#ff8df2', glow: 1.6 })} position={[0.022, 0.16, 0.128]} scale={0.8} />
        <T geo={G.dEar} color={DARK} ghost="#1c1424" position={[-0.032, 0.19, 0.075]} w={0.003} />
        <T geo={G.dEar} color={DARK} ghost="#1c1424" position={[0.032, 0.19, 0.075]} w={0.003} />
        <group ref={set('tail')} position={[0, 0.11, -0.075]} rotation-x={-0.6}><T geo={G.dTail} color={FUR} ghost="#8b82a6" w={0.003} /></group>
        {[[-0.025, 0.05], [0.025, 0.05], [-0.025, -0.05], [0.025, -0.05]].map(([x, z], i) => (
          <group key={i} ref={set('leg' + i)} position={[x, 0.055, z]}><T geo={G.dLeg} color={i < 2 ? FUR : BELLY} ghost="#8b82a6" w={0.003} /></group>
        ))}
      </group>
    </group>
  )
}

// Real Vietnam time drives the sun (plgk-office's timeOfDay idea): warm day, violet dusk, blue night.
function vnHour() {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }))
  const q = new URLSearchParams(location.search).get('hour')
  return q != null && Number.isFinite(+q) ? +q : d.getHours() + d.getMinutes() / 60
}
const SUN = [
  [0, '#7d8cff', 0.7, '#5d6cff'], [5, '#8a8cff', 0.8, '#7a6cd0'], [6.5, '#ffb37a', 2.0, '#ff9a6a'],
  [9, '#fff1d8', 2.7, '#ffcf9a'], [16, '#fff1d8', 2.7, '#ffcf9a'], [17.8, '#ff9a5a', 2.2, '#ff7a6a'],
  [19, '#c87aa8', 1.2, '#b06ad0'], [20, '#7d8cff', 0.75, '#5d6cff'], [24, '#7d8cff', 0.7, '#5d6cff'],
]
function sunAt(h) {
  let i = 0
  while (i < SUN.length - 2 && SUN[i + 1][0] <= h) i++
  const a = SUN[i], b = SUN[i + 1]
  const t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1)
  return {
    color: new THREE.Color(a[1]).lerp(new THREE.Color(b[1]), t),
    intensity: lerp(a[2], b[2], t),
    glow: new THREE.Color(a[3]).lerp(new THREE.Color(b[3]), t),
    night: h >= 19.5 || h < 5.5,
  }
}

// ---------- camera keys per section (data-scene, in DOM order) ----------
// focus: 0 = follow the messenger, 1 = frame the whole planet. x/y shift the frame (fraction of half view).
const KEYS = {
  hero: { focus: 0, d: 6.5, e: 0.16, x: 0.3, y: -0.2 },
  about: { focus: 0.12, d: 7.5, e: 0.82, x: 0.55, y: 0.05 },
  work: { focus: 0.12, d: 7.5, e: 0.82, x: 0.58, y: 0 },
  caps: { focus: 1, d: 48, e: 0.4, x: -0.8, y: 0.6 },
  platforms: { focus: 0.12, d: 7.5, e: 0.82, x: -0.55, y: 0 },
  retro: { focus: 1, d: 30, e: 0.3, x: 0, y: 0 },
  graphic: { focus: 0.12, d: 7.5, e: 0.7, x: 0.55, y: 0 },
  contact: { focus: 0, d: 8.5, e: 0.03, x: 0, y: -0.62 },
}
const ORDER = Object.keys(KEYS)
const sm = (t) => t * t * (3 - 2 * t)

function useScrollKey() {
  const out = useRef({ ...KEYS.hero, name: 'hero' })
  const els = useRef([])
  const stack = useRef()
  return () => {
    if (!els.current.length || els.current.some((e) => !e || !e.isConnected)) els.current = ORDER.map((k) => document.querySelector(`[data-scene="${k}"]`))
    const vh = window.innerHeight
    const center = vh * 0.5
    const tops = els.current.map((el) => (el ? el.getBoundingClientRect().top : Infinity))
    let i = 0
    while (i < tops.length - 1 && tops[i + 1] <= center) i++
    const a = { ...KEYS[ORDER[i]] }
    const b = KEYS[ORDER[Math.min(i + 1, ORDER.length - 1)]]
    const taken = { work: '.stack', platforms: '.mbox' }[ORDER[i]]
    if (taken) { // the record, or the music box, takes the middle: as it comes up the planet leaves for the corner it has on the road
      if (!stack.current?.isConnected || !stack.current.matches(taken)) stack.current = document.querySelector(taken)
      const s = stack.current ? sm(clamp((vh - stack.current.getBoundingClientRect().top) / (vh * 0.8), 0, 1)) : 0
      for (const k in a) a[k] += (KEYS.caps[k] - a[k]) * s
    }
    const t = i === ORDER.length - 1 ? 0 : sm(clamp((vh - tops[i + 1]) / (vh - center), 0, 1))
    for (const k in a) out.current[k] = a[k] + (b[k] - a[k]) * t
    out.current.name = t < 0.5 ? ORDER[i] : ORDER[Math.min(i + 1, ORDER.length - 1)]
    // which section holds the screen centre, and how far through it we are (for the journey)
    const el = els.current[i]
    out.current.name0 = ORDER[i]
    out.current.prog = el ? clamp((center - tops[i]) / Math.max(1, el.offsetHeight), 0, 1) : 0
    return out.current
  }
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
// the opening: the dead planet turns at SPIN for about BOOT_HOLD seconds, then DIVE seconds down to the car.
// The turn starts far enough back that it glides to a stop exactly at the hero view.
const MOONLIGHT = new THREE.Color('#d9ccff'), RIM = new THREE.Color('#ff9a6a'), RIM_DEAD = new THREE.Color('#c04fe0')
const NOON = new THREE.Color('#fff1d8')
const BOOT_SUN = new THREE.Color('#ffe2c4')
const SPIN = 0.9
const SPIN_OUT = (SPIN * DIVE) / 2

export default function World() {
  const planet = useRef()
  const terrain = useRef()
  const marker = useRef()
  const atmo = useRef()
  const sunRef = useRef()
  const hemiRef = useRef()
  const rimRef = useRef()
  const api = useRef({ signs: [] })
  const { camera, raycaster, size } = useThree()
  const readKey = useScrollKey()

  const planetGeo = useMemo(buildPlanet, [])
  const road = useMemo(buildRoad, [])
  const flora = useMemo(buildFlora, [])
  const clouds = useMemo(buildClouds, [])
  const terrainMat = useMemo(() => toon('#ffffff', { vertexColors: true }), [])
  const treeRef = useRef()

  const walk = useRef({ dog: new THREE.Vector3(0.05, 1, 0.08).normalize(), dogV: 0, dogYaw: 0, dogPhase: 0, sun: null, sunT: 0, yaw: 0.5, v: 0, phase: 0, target: null, h: 0.035, autoYaw: 0 })
  const keys = useRef({})
  const tmp = useMemo(
    () => ({ q: new THREE.Quaternion(), qi: new THREE.Quaternion(), dq: new THREE.Quaternion(), c: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), T: new THREE.Vector3(), col: new THREE.Color(), prev: new THREE.Quaternion(), b: new THREE.Vector3() }),
    [],
  )

  const atmoUniforms = useMemo(() => ({ uColor: { value: new THREE.Color('#ffcf9a') } }), [])

  useEffect(() => {
    const hero = document.querySelector('.hero')
    if (!hero) return
    let drag = null
    const down = (e) => {
      if (e.target.closest('a, button')) return
      drag = { x0: e.clientX, x: e.clientX, moved: 0 }
      state.dragging = true
    }
    const move = (e) => {
      if (!drag) return
      const dx = e.clientX - drag.x
      drag.x = e.clientX
      drag.moved = Math.max(drag.moved, Math.abs(e.clientX - drag.x0))
      state.camYaw -= dx * 0.006
    }
    const up = (e) => {
      if (!drag) return
      const click = drag.moved < 6
      drag = null
      state.dragging = false
      if (!click) return
      const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObject(terrain.current, false)[0]
      if (!hit) return
      const local = planet.current.worldToLocal(hit.point.clone()).normalize()
      if (height(local) < WATER + 0.004) return
      walk.current.target = local
      walk.current.free = true
      marker.current.position.copy(surface(local, -0.004))
      marker.current.quaternion.copy(placeQ(local, 0))
      marker.current.userData.t = 0
    }
    const kd = (e) => {
      if (e.target.closest?.('input, textarea')) return
      if (state.section !== 'hero') return
      const k = e.code
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'].includes(k)) {
        keys.current[k] = true
        if (k.startsWith('Arrow')) e.preventDefault()
      }
    }
    const ku = (e) => (keys.current[e.code] = false)
    const blur = () => (keys.current = {})
    hero.addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)
    addEventListener('blur', blur)
    return () => {
      hero.removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('keydown', kd)
      removeEventListener('keyup', ku)
      removeEventListener('blur', blur)
    }
  }, [camera, raycaster]) // eslint-disable-line react-hooks/exhaustive-deps

  const moveDir = (dirWorld, dist) => {
    tmp.a.crossVectors(dirWorld, UP)
    if (tmp.a.lengthSq() < 1e-10) return
    tmp.a.normalize()
    tmp.dq.setFromAxisAngle(tmp.a, dist / R)
    planet.current.quaternion.premultiply(tmp.dq)
  }

  useFrame((st, rawDt) => {
    // a few frames behind the dark first: shaders compile there, not on the way through the record
    walk.current.drawn = (walk.current.drawn || 0) + 1
    if (walk.current.drawn > 4) state.sceneReady = true
    const dt = Math.min(rawDt, 1 / 20)
    const t = st.clock.elapsedTime
    const w = walk.current
    const rig = api.current.rig
    const P = planet.current
    if (!rig || !P) return
    if (state.retro) {
      // frame the planet inside the focus screen: centred on it, sized to its height
      const rr = state.retro
      KEYS.retro.x = clamp(rr.x, -1.6, 1.6)
      KEYS.retro.y = clamp(-rr.y, -1.8, 1.8)
      KEYS.retro.d = clamp(19 / Math.max(0.1, rr.h), 16, 130) // small while the iPad still lies on the desk
      KEYS.retro.e = 0.35
    }
    // ---- the opening ----
    if (state.boot && w.bootT === undefined) w.bootT = t
    if (state.introStart < 0 && state.intro > 0) { state.introStart = t; w.spin0 = w.spin || 0 }
    const it0 = state.introStart < 0 ? 0 : Math.min(1, (t - state.introStart) / DIVE)
    const ip = easeInOut(it0)
    const bt = w.bootT === undefined ? 0 : t - w.bootT
    w.spin = state.introStart < 0 ? -SPIN_OUT - SPIN * (BOOT_HOLD - bt) : w.spin0 * (1 - it0) * (1 - it0)
    state.dead = state.introStart < 0 ? 1 : 1 - smoothstep(it0, 0.05, 0.62)
    rig.root.scale.setScalar(smoothstep(it0, 0.3, 0.6) || 1e-4)
    if (api.current.dog) api.current.dog.root.visible = it0 > 0.6
    let k = readKey()
    state.section = k.name
    if (state.reel) {
      // the Featured ring orbits the planet: centre it and pull back to see the whole orbit
      const a = state.reel.a
      k = { ...k, focus: lerp(k.focus, 1, a), d: lerp(k.d, 15, a), e: lerp(k.e, 0.05, a), x: lerp(k.x, 0, a), y: lerp(k.y, 0, a) }
    }
    // under the piano's rock: already where The Sketches wants it, only below the screen, rising as the page moves down
    if (state.recital) { k = Object.assign(k, KEYS.graphic); k.y = -2.5 * (1 - state.recital.t); if (size.width < size.height) k.x = 0 }
    const gv = state.grove, ga = gv ? gv.a : 0
    if (ga) {
      // the haunted tree: start close on the burnt globe, then rise and back away as it grows
      const p = gv.p, tall = size.width < size.height
      k = { ...k, focus: lerp(k.focus, 1, ga), d: lerp(k.d, lerp(15, 19.5, smoothstep(p, 0.05, 0.75)), ga), e: lerp(k.e, 0.1, ga), x: lerp(k.x, tall ? 0 : 0.26, ga), y: lerp(k.y, 0, ga) }
    }
    { const down = smoothstep(ga, 0, 0.6); flora.userData.aside.scale.setScalar(1 - 0.2 * down); flora.userData.aside.visible = down < 1 }
    w.lift = ga * lerp(0.6, 2.9, smoothstep(gv ? gv.p : 0, 0.05, 0.75))
    if (ip < 1) k = { ...k, focus: lerp(1, k.focus, ip), e: lerp(0.22, k.e, ip), x: lerp(0, k.x, ip), y: lerp(0, k.y, ip) }
    const inHero = k.name === 'hero'
    state.reveal = state.covered ? 0 : 1 // the cursor blob works in every chapter
    // ---- input → desired direction (world tangent plane at the top) ----
    const yaw = state.camYaw + w.autoYaw
    let want = null
    let speed = 1.15
    const kk = keys.current
    const f = (kk.KeyW || kk.ArrowUp ? 1 : 0) - (kk.KeyS || kk.ArrowDown ? 1 : 0)
    const s = (kk.KeyD || kk.ArrowRight ? 1 : 0) - (kk.KeyA || kk.ArrowLeft ? 1 : 0)
    if (inHero && !ga && (f || s)) {
      want = tmp.v.set(-Math.sin(yaw) * f + Math.cos(yaw) * s, 0, -Math.cos(yaw) * f - Math.sin(yaw) * s).normalize()
      w.target = null
      if (kk.ShiftLeft) speed = 2.2
    }
    // on rails: past the hero, scroll position picks the point on the journey
    w.rail = false
    // once you click or steer in the hero you roam freely; leave the hero and it resets,
    // so scrolling back up always lands on the same spot
    if (want && inHero) w.free = true
    if (!inHero || ga > 0.02) w.free = false
    if (!want && !(inHero && w.free)) {
      const ci = chapterOf(k.name0)
      const a = STOPS_S[ci] ?? 0, b = STOPS_S[ci + 1] ?? a
      w.railS = inHero ? a : lerp(a, b, k.prog)
      w.rail = true
    }
    let railed = false, railV = 0
    if (w.rail) {
      // fixed route: the scroll position IS the point on the road. The planet is turned so that
      // point sits under the car, eased the same way whether you scroll down or back up.
      railed = true
      w.target = null
      want = null
      if (w.railSm === undefined || !w.wasRail) w.railSm = w.railS
      const prevS = w.railSm
      w.railSm += (w.railS - w.railSm) * (1 - Math.pow(0.003, dt))
      const ds = w.railSm - prevS
      const here = pathAt(w.railSm, w.railT || (w.railT = new THREE.Vector3()))
      const goalQ = tmp.dq.setFromUnitVectors(here, UP)
      // extra spin of the whole planet about the vertical (used to turn the car to the viewer at the end)
      goalQ.premultiply((tmp.qtw || (tmp.qtw = new THREE.Quaternion())).setFromAxisAngle(UP, w.twist || 0))
      P.quaternion.slerp(goalQ, 1 - Math.pow(w.wasRail ? 0.0005 : 0.05, dt))
      // face along the road (reversing when scrolling back)
      const ahead = pathAt(Math.min(CUM[CUM.length - 1], w.railSm + 0.03), tmp.ahead || (tmp.ahead = new THREE.Vector3())).applyQuaternion(P.quaternion)
      const back = pathAt(Math.max(0, w.railSm - 0.03), tmp.behind || (tmp.behind = new THREE.Vector3())).applyQuaternion(P.quaternion)
      const tx = ahead.x - back.x, tz = ahead.z - back.z
      if (tx * tx + tz * tz > 1e-9) {
        const roadYaw = Math.atan2(tx, tz)
        w.yaw += Math.atan2(Math.sin(roadYaw - w.yaw), Math.cos(roadYaw - w.yaw)) * (1 - Math.pow(0.002, dt))
        if (k.name === 'contact' || inHero) {
          // spin the planet (car and road with it) so the car shows its face: head-on to say goodbye,
          // a three-quarter view in the hero
          const lc = rig.root.parent ? rig.root.parent.worldToLocal(tmp.b.copy(camera.position)) : tmp.b.copy(camera.position)
          lc.applyAxisAngle(UP, -w.spin) // ignore the opening turn, or the car would follow it
          const face = Math.atan2(lc.x, lc.z) + (inHero ? -0.7 : 0) - (gv ? (gv.p - 0.55) * 0.9 * ga : 0) // the camera's own swing round the tree stays a swing
          w.twist = (w.twist || 0) + Math.atan2(Math.sin(face - roadYaw), Math.cos(face - roadYaw)) * (1 - Math.pow(state.dead === 1 ? 0.001 : 0.08, dt))
        }
      }
      if (k.name !== 'contact' && !inHero) w.twist = (w.twist || 0) * Math.pow(0.08, dt)
      railV = Math.min(4, Math.abs(ds) * R / Math.max(dt, 1e-3))
      w.railDir = ds < -1e-6 ? -1 : ds > 1e-6 ? 1 : (w.railDir || 1)
    }
    w.wasRail = w.rail
    tmp.q.copy(P.quaternion)
    tmp.qi.copy(tmp.q).invert()
    if (!want && w.target) {
      const tw = tmp.a.copy(w.target).applyQuaternion(tmp.q)
      const ang = Math.acos(clamp(tw.y, -1, 1))
      if (ang < (w.rail ? 0.006 : 0.018)) {
        w.target = null
      } else {
        want = tmp.v.set(tw.x, 0, tw.z).normalize()
        if (w.rail) speed = clamp(ang * R * 4, 0.5, 4.6)
        else if (ang < 0.08) speed *= 0.5 + ang * 6
      }
    }

    let targetV = 0
    w.mv = w.mv ?? w.yaw
    if (want) {
      const desired = Math.atan2(want.x, want.z)
      if (w.rail && DRIVE) {
        // on the road the car faces along the route; scrolling back just reverses
        const ahead = pathAt(Math.min(CUM[CUM.length - 1], w.railS + 0.05), tmp.ahead || (tmp.ahead = new THREE.Vector3()))
        const back = pathAt(Math.max(0, w.railS - 0.05), tmp.behind || (tmp.behind = new THREE.Vector3()))
        const tg = tmp.tg || (tmp.tg = new THREE.Vector3())
        tg.copy(ahead).sub(back).applyQuaternion(P.quaternion)
        if (tg.x * tg.x + tg.z * tg.z > 1e-8) {
          const roadYaw = Math.atan2(tg.x, tg.z)
          w.yaw += Math.atan2(Math.sin(roadYaw - w.yaw), Math.cos(roadYaw - w.yaw)) * (1 - Math.pow(0.02, dt))
        }
        w.mv = desired
        targetV = speed
      } else {
        let diff = desired - w.yaw
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        w.yaw += diff * (1 - Math.pow(0.0005, dt))
        w.mv = w.yaw
        if (Math.abs(diff) < 1.2) targetV = speed
      }
    }
    w.v += (targetV - w.v) * (1 - Math.pow(0.004, dt))
    w.dirSign = Math.cos(w.mv - w.yaw) < 0 ? -1 : 1
    if (railed) { w.v = railV; w.dirSign = w.railDir; w.mv = w.yaw }

    if (!railed && w.v > 0.002) {
      tmp.prev.copy(P.quaternion)
      moveDir(tmp.a.set(Math.sin(w.mv), 0, Math.cos(w.mv)), w.v * dt)
      // no swimming
      tmp.qi.copy(P.quaternion).invert()
      const c = tmp.c.copy(UP).applyQuaternion(tmp.qi)
      if (height(c) < WATER + 0.006) {
        P.quaternion.copy(tmp.prev)
        w.v *= 0.3
      }
    }
    // slide around trees, rocks (the road itself is kept clear, so rails skip this)
    for (let it = 0; it < (w.rail ? 0 : 2); it++) {
      tmp.qi.copy(P.quaternion).invert()
      const c = tmp.c.copy(UP).applyQuaternion(tmp.qi)
      for (const o of OBST) {
        const d = c.dot(o.dir)
        if (d <= o.cos) continue
        const ang = Math.acos(Math.min(1, d))
        const away = tmp.a.copy(c).addScaledVector(o.dir, -d)
        if (away.lengthSq() < 1e-10) away.set(1, 0, 0)
        away.applyQuaternion(P.quaternion)
        away.y = 0
        away.normalize()
        moveDir(away, (o.r - ang) * R)
        break
      }
    }

    // ---- messenger pose ----
    tmp.qi.copy(P.quaternion).invert()
    const c = tmp.c.copy(UP).applyQuaternion(tmp.qi)
    w.h += (height(c) - w.h) * (1 - Math.pow(0.0001, dt))
    rig.root.position.set(0, R + w.h - 0.004, 0)
    rig.root.rotation.set(0, w.yaw, 0)
    const amt = clamp(w.v / 1.15, 0, 1.4)
    w.phase += w.v * dt * 13
    const sw = Math.sin(w.phase) * 0.75 * Math.min(1, amt)
    rig.legL.rotation.x = sw
    rig.legR.rotation.x = -sw
    rig.body.position.y = Math.abs(Math.cos(w.phase)) * 0.018 * Math.min(1, amt) + Math.sin(t * 2) * 0.003
    rig.body.rotation.x = 0.1 * Math.min(1, amt) + (amt > 1.1 ? 0.12 : 0)
    const waving = k.name === 'contact'
    rig.armL.rotation.x = -sw * 0.9
    rig.armR.rotation.x = waving ? 0 : sw * 0.9
    rig.armR.rotation.z += ((waving ? 2.6 + Math.sin(t * 9) * 0.35 : 0.12) - rig.armR.rotation.z) * (1 - Math.pow(0.001, dt))
    rig.armL.rotation.z = -0.12
    rig.head.rotation.y = Math.sin(t * 0.7) * 0.15 * (1 - Math.min(1, amt))
    rig.car.visible = DRIVE
    if (DRIVE) {
      // seated at the wheel, the car bobs over the bumps
      const bump = Math.sin(w.phase * 0.9) * 0.006 * Math.min(1, amt) + Math.sin(t * 3) * 0.002
      rig.car.position.y = bump
      rig.car.rotation.x = -0.03 * Math.min(1, amt)
      for (let i = 0; i < 4; i++) rig['wheel' + i].rotation.x += (w.dirSign * w.v * dt) / 0.052
      rig.body.position.set(0, 0.035 + bump, 0.045)
      rig.body.rotation.x = 0
      rig.legL.rotation.x = rig.legR.rotation.x = -1.45
      // any further forward and the hands poke through the windscreen
      rig.armL.rotation.x = -0.5
      rig.armL.rotation.z = -0.05
      if (!waving) { rig.armR.rotation.x = -0.5; rig.armR.rotation.z = 0.05 }
      else rig.armR.rotation.x = 0
    } else rig.body.position.x = rig.body.position.z = 0

    // ---- Bơ follows a step behind ----
    const dog = api.current.dog
    if (dog && DRIVE) {
      // Bơ rides shotgun, ears in the wind
      const cy = Math.cos(w.yaw), sy = Math.sin(w.yaw)
      const ox = 0, oz = -0.1
      dog.root.position.set(ox * cy + oz * sy, R + w.h - 0.004 + 0.13 + rig.car.position.y, -ox * sy + oz * cy)
      dog.root.quaternion.setFromAxisAngle(UP, w.yaw + Math.sin(t * 0.9) * 0.25)
      dog.root.scale.setScalar(0.85)
      dog.root.children[0].visible = false
      // sitting up on the back seat: chest raised, front paws straight, hind legs tucked
      dog.body.rotation.x = -0.55
      dog.body.position.z = 0.02
      dog.leg0.rotation.x = dog.leg1.rotation.x = 0.55
      dog.leg2.rotation.x = dog.leg3.rotation.x = -1.0
      dog.tail.rotation.y = Math.sin(t * 14) * 0.6
      dog.body.position.y = 0.012 + Math.abs(Math.sin(t * 7)) * 0.006 * Math.min(1, amt)
      w.dog.copy(c)
    } else if (dog) {
      dog.body.rotation.x = 0
      dog.body.position.z = 0
      const dw = tmp.v.copy(w.dog).applyQuaternion(P.quaternion)
      const goal = tmp.a.set(-Math.sin(w.yaw) * 0.075 + Math.cos(w.yaw) * 0.04, 1, -Math.cos(w.yaw) * 0.075 - Math.sin(w.yaw) * 0.04).normalize()
      const gap = Math.acos(clamp(dw.dot(goal), -1, 1))
      const dogSpeed = gap > 0.025 ? clamp(gap * 9, 0.2, 3.4) / R : 0
      w.dogV += (dogSpeed - w.dogV) * (1 - Math.pow(0.01, dt))
      if (w.dogV > 1e-4 && gap > 1e-4) {
        const step = Math.min(gap, w.dogV * dt)
        const mv = tmp.T.copy(goal).addScaledVector(dw, -dw.dot(goal)).normalize()
        w.dogYaw = THREE.MathUtils.lerp(w.dogYaw, w.dogYaw + Math.atan2(Math.sin(Math.atan2(mv.x, mv.z) - w.dogYaw), Math.cos(Math.atan2(mv.x, mv.z) - w.dogYaw)), 1 - Math.pow(0.002, dt))
        dw.multiplyScalar(Math.cos(step)).addScaledVector(mv, Math.sin(step)).normalize()
      } else {
        // idle: look at the messenger
        const lookYaw = Math.atan2(-dw.x, -dw.z)
        w.dogYaw += Math.atan2(Math.sin(lookYaw - w.dogYaw), Math.cos(lookYaw - w.dogYaw)) * (1 - Math.pow(0.05, dt))
      }
      w.dog.copy(dw).applyQuaternion(tmp.qi)
      // too far behind (or stuck): hop back to the messenger's heel
      if (gap > 0.3 || height(w.dog) < WATER + 0.004) {
        w.dog.copy(goal).applyQuaternion(tmp.qi)
        if (height(w.dog) < WATER + 0.004) w.dog.copy(c)
      }
      // slide around trees and signposts like the messenger does
      for (const o of OBST) {
        const dd = w.dog.dot(o.dir)
        if (dd <= o.cos) continue
        const away = tmp.T.copy(w.dog).addScaledVector(o.dir, -dd)
        if (away.lengthSq() < 1e-10) away.set(1, 0, 0)
        away.normalize()
        w.dog.copy(o.dir).multiplyScalar(o.cos).addScaledVector(away, Math.sin(o.r)).normalize()
      }
      dw.copy(w.dog).applyQuaternion(P.quaternion)
      const dh = Math.max(height(w.dog), WATER)
      dog.root.position.copy(dw).multiplyScalar(R + dh - 0.004)
      dog.root.quaternion.setFromUnitVectors(UP, dw).multiply(tmp.dq.setFromAxisAngle(UP, w.dogYaw))
      const run = clamp(w.dogV * R / 1.5, 0, 1)
      w.dogPhase += dt * (6 + run * 14)
      for (let i = 0; i < 4; i++) dog['leg' + i].rotation.x = Math.sin(w.dogPhase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8 * run
      dog.tail.rotation.y = Math.sin(t * (run > 0.1 ? 10 : 16)) * 0.6
      dog.body.position.y = Math.abs(Math.sin(w.dogPhase)) * 0.015 * run
    }

    // ---- the haunted tree has the pole: the car drives the loop round it, then picks the journey up again ----
    if (treeRef.current) {
      treeRef.current.quaternion.copy(P.quaternion).multiply(tmp.dq.setFromAxisAngle(UP, TREE_YAW))
      treeRef.current.position.copy(UP).applyQuaternion(P.quaternion).multiplyScalar(R + 0.03)
    }
    const loopGoal = gv ? clamp((gv.p - 0.02) / 0.9, 0, 1) : 0
    if (!gv) w.loop = undefined
    else {
      if (w.loop === undefined) w.loop = loopGoal
      const was = w.loop
      w.loop += (loopGoal - was) * (1 - Math.pow(0.003, dt))
      if (w.loop > 0.9995 && loopGoal === 1) w.loop = 1
      const L = tmp.L || (tmp.L = { at: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion() })
      let h
      if (w.loop < 1) {
        loopAt(w.loop, L.at); loopAt(Math.min(1, w.loop + 0.012), L.a); loopAt(Math.max(0, w.loop - 0.012), L.b)
        h = loopH(w.loop)
      } else {
        // waiting where the loop meets the road until the planet has turned that far
        const s = Math.max(w.railSm ?? 0, LOOP_END_S)
        pathAt(s, L.at); pathAt(s + 0.03, L.a); pathAt(s - 0.03, L.b)
        h = Math.max(height(L.at), WATER)
      }
      L.at.applyQuaternion(P.quaternion)
      L.a.sub(L.b).applyQuaternion(P.quaternion).addScaledVector(L.at, -L.a.dot(L.at)).normalize()
      L.b.crossVectors(L.at, L.a)
      L.q.setFromRotationMatrix(L.m.makeBasis(L.b, L.at, L.a)).multiply(tmp.dq.setFromAxisAngle(UP, -w.yaw))
      for (const o of [rig.root, dog?.root]) if (o) { o.position.applyQuaternion(L.q).addScaledVector(L.at, h + 0.01 - w.h); o.quaternion.premultiply(L.q) }
      const roll = ((w.loop - was) * LOOP.len * R) / 0.052
      if (DRIVE) for (let i = 0; i < 4; i++) rig['wheel' + i].rotation.x += roll
    }
    {
      // no road round the tree: the car goes cross-country, and the paved way starts again where it rejoins the journey
      const q = w.loop ?? 0, out = smoothstep(ga, 0.0, 0.2)
      road.setDrawRange(Math.round(LOOP_END * smoothstep(q, 0.0, 0.16) * out) * 6, Infinity)
    }
    for (let i = 0; i < 3; i++) {
      const o = rig['wisp' + i], v = t * (0.8 + i * 0.25) + i * 2.1
      o.position.set(Math.cos(v) * (0.34 + i * 0.05), 0.3 + i * 0.09 + Math.sin(v * 1.7) * 0.07, Math.sin(v) * 0.36)
      o.scale.setScalar(0.75 + 0.3 * Math.sin(t * 5 + i))
    }

    rig.root.getWorldPosition(state.car || (state.car = new THREE.Vector3())) // a change of worlds spreads from here, see Reveal

    // ---- sun from Vietnam time ----
    if (!w.sun || t - w.sunT > 30) { w.sun = sunAt(vnHour()); w.sunT = t }
    const hz = state.haunt > 0.5, day = ga > 0.3 && !hz && state.dead !== 1 // the great tree has its own sun, whatever the hour
    sunRef.current.color.lerp(state.dead === 1 ? BOOT_SUN : hz ? MOONLIGHT : day ? NOON : w.sun.color, 0.05)
    sunRef.current.intensity = lerp(sunRef.current.intensity, state.dead === 1 ? 3 : hz ? 2.5 : day ? 2.1 : w.sun.intensity, 0.05) // always well lit on the loading screen
    hemiRef.current.intensity = lerp(hemiRef.current.intensity, state.dead === 1 || hz || !w.sun.night ? 1.05 : day ? 0.7 : 0.55, 0.05)
    rimRef.current.color.lerpColors(RIM, RIM_DEAD, state.haunt)

    api.current.signs.forEach((sg, i) => {
      if (!sg) return
      const on = chapterOf(k.name) === i
      const tall = size.width < size.height, sc = on ? (tall ? 1 : 1.3) : 0.8
      sg.scale.x += (0.72 * sc - sg.scale.x) * 0.12
      sg.scale.y += (0.15 * sc - sg.scale.y) * 0.12
      sg.material.opacity = on ? 1 : 0.6
      // on a phone the current sign slides along its post rather than run off the screen
      let slide = 0
      if (on && tall) {
        const at = sg.getWorldPosition(tmp.a), far = at.distanceTo(camera.position)
        const half = sg.scale.x / 2 / (far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect), x = at.project(camera).x
        if (Math.abs(x) < 1.1) slide = clamp((Math.max(0, x + half - 0.95) + Math.min(0, x - half + 0.95)) / (half * 2), -0.5, 0.5)
      }
      sg.center.x += (0.5 + slide - sg.center.x) * 0.2
      // the hero only shows its own chapter sign, so nothing peeks out behind the car
      sg.visible = (!inHero || on) && ip > 0.7 && ga < 0.3
    })

    // click marker pulse
    const m = marker.current
    m.userData.t = (m.userData.t ?? 9) + dt
    m.visible = !!w.target
    m.scale.setScalar(1 + Math.sin(m.userData.t * 6) * 0.15)

    clouds.forEach((g) => { g.rotateOnAxis(g.userData.axis, g.userData.speed * dt); g.visible = k.focus > 0.5 && ip === 1 && ga < 0.5 })

    // atmosphere follows the hovered project colour
    if (state.introStart < 0) atmo.current.uniforms.uColor.value.set(state.theme === 'dead' ? '#ffcf9a' : '#ff6a2a')
    else atmo.current.uniforms.uColor.value.lerp(tmp.col.set(state.hovering ? state.accent : hz ? '#a04fc8' : w.sun ? '#' + w.sun.glow.getHexString() : '#ffcf9a'), 1 - Math.pow(0.05, dt))

    // ---- camera ----
    sunRef.current.position.set(-4, 9, 6).applyAxisAngle(UP, w.spin) // the light turns with the view, so the planet seems to spin
    if (!inHero && !state.dragging) w.autoYaw += dt * 0.05 * k.focus
    // back in the hero the slow orbit unwinds, so the opening view is always the same
    if (inHero) w.autoYaw += (Math.round(w.autoYaw / (Math.PI * 2)) * Math.PI * 2 - w.autoYaw) * (1 - Math.pow(0.02, dt))
    const portrait = size.width < size.height
    let d = k.d * (portrait ? (k.focus > 0.5 ? 1.7 : 1.25) : 1)
    // from space the planet is a globe 0.24 of the short side in radius; it comes up from afar once you are through the record's hole (Loader)
    const far = (R * size.height) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.24 * Math.min(size.width, size.height))
    d = lerp(Math.min(190, far * (1 + 7 * Math.pow(1 - clamp((bt - ZOOM[1]) / (BOOT_HOLD - ZOOM[1] - 0.2), 0, 1), 3))), d, ip)
    state.zoom = 48 / d
    const cy = yaw + w.spin + state.pointer.x * 0.06 + (gv ? (gv.p - 0.55) * 0.9 * ga : 0)
    const ce = k.e - state.pointer.y * 0.04
    const T = tmp.T.set(0, R + w.h + 0.24, 0).multiplyScalar(1 - k.focus)
    T.y += w.lift
    camera.position.set(T.x + Math.sin(cy) * Math.cos(ce) * d, T.y + Math.sin(ce) * d, T.z + Math.cos(cy) * Math.cos(ce) * d)
    camera.lookAt(T)
    const sx = portrait && k.name !== 'retro' ? 0 : k.x
    camera.setViewOffset(size.width, size.height, -sx * size.width * 0.5, k.y * size.height * 0.5, size.width, size.height)
    camera.updateMatrixWorld()
    const hp = tmp.a.copy(rig.root.position).setLength(rig.root.position.length() + 0.52).project(camera)
    const cs = state.charScreen
    cs.x = (hp.x * 0.5 + 0.5) * size.width
    cs.y = (-hp.y * 0.5 + 0.5) * size.height
    cs.vis = ip > 0.95 && ga < 0.15 && d < 17 && Math.abs(hp.x) < 0.95 && hp.y < 0.92 && hp.y > -0.9
  })

  return (
    <>
      <ReelOrbit />
      <GroveTree stand={treeRef} />
      <Reveal root={planet} mat={terrainMat} />
      <group ref={planet}>
        <mesh ref={terrain} geometry={planetGeo} material={terrainMat} />
        <mesh geometry={outlineGeo(planetGeo)} material={outlineMat(0.02)} />
        <mesh geometry={road} material={roadMat} onUpdate={() => { if (!roadMat.gradientMap) { roadMat.gradientMap = grad; roadMat.needsUpdate = true } }} />
        <primitive object={flora} />
        {chapters.map((c, i) => <Sign key={c.scene} i={i} api={api} />)}
        <mesh ref={marker} geometry={G.ring} visible={false}>
          <meshBasicMaterial color={CREAM} transparent opacity={0.9} depthWrite={false} />
        </mesh>
      </group>
      {clouds.map((g, i) => <primitive key={i} object={g} />)}
      <Messenger api={api} />
      <Dog api={api} />
      <hemisphereLight ref={hemiRef} args={['#fff3dd', '#4a3b2a', 1.05]} />
      <directionalLight ref={sunRef} position={[-4, 9, 6]} intensity={2.7} color="#fff1d8" />
      <directionalLight ref={rimRef} position={[5, -2, -6]} intensity={1.1} color="#ff9a6a" />
      <mesh scale={R * 1.09}>
        <sphereGeometry args={[1, 48, 32]} />
        <shaderMaterial
          ref={atmo}
          uniforms={atmoUniforms}
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          vertexShader={'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'}
          fragmentShader={'uniform vec3 uColor; varying vec3 vN; void main(){ float i = pow(clamp(0.72 + dot(vN, vec3(0.0,0.0,1.0)), 0.0, 1.0), 4.0); gl_FragColor = vec4(uColor, i * 0.55); }'}
        />
      </mesh>
    </>
  )
}
