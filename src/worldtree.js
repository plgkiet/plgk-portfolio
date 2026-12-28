import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rng, weaver } from './haunted.js'

/*
  The living world's great tree, grown the same way as the haunted one (aC: the middle a vertex grows from, aB: when
  it is born, 0 → 1). Strands climb out of the ground, twist round each other into one trunk and part again as
  boughs, each holding up a shelf of blossom. Foot at the origin, the globe's centre at -R, its front is +z.
*/
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const { lerp, smoothstep, clamp } = THREE.MathUtils
const SUN = V(0.72, 0.62, 0.32).normalize() // the light is painted on: the sun hangs behind it, to the right

// [middle of the shelf, its half width / height / depth]
const SHELVES = [
  [V(-2.45, 2.2, 0.25), 0.95, 0.4, 0.7], [V(-1.45, 3.05, -0.15), 1.0, 0.45, 0.75], [V(-0.35, 3.78, 0.05), 0.95, 0.45, 0.75], [V(0.85, 3.65, -0.2), 0.95, 0.45, 0.75],
  [V(1.85, 2.95, 0.1), 0.9, 0.42, 0.7], [V(2.75, 2.2, 0.1), 0.85, 0.38, 0.65], [V(-0.75, 2.75, 0.75), 0.75, 0.33, 0.5], [V(0.3, 3.1, -1.1), 0.95, 0.4, 0.6],
]
const ramp = (hexes) => { const c = hexes.map((h) => new THREE.Color(h).convertLinearToSRGB()); return (t, out) => { const f = clamp(t, 0, 0.9999) * (c.length - 1), i = Math.floor(f); return out.lerpColors(c[i], c[i + 1], f - i) } }
const pink = ramp(['#9a5f9c', '#d583b0', '#f29dbd', '#f9b9cb', '#fdd3d3', '#fff0e2']), green = ramp(['#33502f', '#547b45', '#7fa457', '#aac56d', '#dbe39a'])

export function buildWorldTree(fruits, R = 3, seed = 29) {
  const rand = rng(seed), w = weaver(), blobs = []
  const axis = new THREE.CatmullRomCurve3([V(-0.12, -0.1), V(0.02, 0.35), V(0.2, 0.8), V(0.12, 1.25), V(0.02, 1.6)])

  SHELVES.forEach(([c, rx, ry, rz], k) => {
    // the strand: root tip → foot → round the trunk → bough
    const a0 = (k / SHELVES.length) * 6.2832 + 0.3, pts = [], len = 0.17 + rand() * 0.13, bend = (rand() - 0.5) * 0.9
    for (let i = 0; i < 7; i++) {
      const t = 1 - i / 7, th = 0.1 + len * t, a = a0 + bend * t, lift = R + 0.3 * Math.pow(1 - t, 2.4) - 0.1 * t * t
      pts.push(V(Math.sin(th) * Math.cos(a) * lift, Math.cos(th) * lift - R, Math.sin(th) * Math.sin(a) * lift))
    }
    const foot = pts.length
    for (let i = 1; i <= 9; i++) {
      const t = i / 9, p = axis.getPoint(t), a = a0 + t * 2.9, q = lerp(0.3, 0.14, smoothstep(t, 0, 0.55))
      pts.push(p.add(V(Math.cos(a) * q, 0, Math.sin(a) * q)))
    }
    const fork = pts[pts.length - 1].clone(), under = c.clone().add(V(0, -ry * 0.7, 0)), span = under.clone().sub(fork)
    const top = pts.length
    for (let i = 1; i <= 8; i++) { // out first, then up into the shelf
      const t = i / 8, p = fork.clone().add(V(span.x * Math.pow(t, 0.85), span.y * Math.pow(t, 1.25), span.z * t)), f = Math.sin(t * Math.PI)
      pts.push(p.add(V(Math.sin(t * 8 + k) * 0.1 * f, Math.sin(t * 7 + k * 2) * 0.13 * f, Math.cos(t * 6 + k) * 0.12 * f)))
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), n = 90, line = curve.getPoints(n), tf = foot / (pts.length - 1), tt = top / (pts.length - 1)
    const birth = (t) => (t < tf ? 0.02 + 0.2 * (1 - t / tf) : t < tt ? 0.02 + 0.28 * ((t - tf) / (tt - tf)) : 0.3 + 0.42 * ((t - tt) / (1 - tt)))
    const thick = (t) => (t < tf ? lerp(0.02, 0.2, Math.pow(t / tf, 0.8)) : t < tt ? lerp(0.2, 0.145, (t - tf) / (tt - tf)) : lerp(0.145, 0.04, Math.pow((t - tt) / (1 - tt), 0.8)))
    w.tube(line, (t, a) => thick(t) * (1 + 0.1 * Math.sin(a * 3 + t * 30) + 0.05 * Math.sin(t * 55 + k)), birth, 10)

    // the shelf: a few round tufts side by side, flat underneath
    const m = 7
    for (let j = 0; j < m; j++) {
      const a = j * 2.4 + k, q = Math.sqrt((j + 0.3) / m), s = lerp(0.46, 0.3, q) * (0.9 + rand() * 0.25)
      const at = c.clone().add(V(Math.cos(a) * q * rx, (1 - q * q) * ry * 0.6 + (rand() - 0.5) * 0.12 - q * 0.1, Math.sin(a) * q * rz))
      blobs.push({ c: at, r: s, b: 0.7 + 0.24 * q, w: clamp(k / 8 * 0.55 + rand() * 0.45, 0, 1), shelf: c })
      // a twig up into it
      const from = line[Math.round(n * lerp(tt + 0.12, 0.97, rand()))], mid = from.clone().lerp(at, 0.5).add(V(0, -0.08, 0))
      w.tube(new THREE.QuadraticBezierCurve3(from, mid, at).getPoints(8), (t) => 0.045 * (1 - t) + 0.012, (t) => 0.62 + 0.14 * t, 5)
    }
  })
  const { geo: bark } = w.done()

  // ---------- blossom ----------
  const light = (n, p) => 0.5 + 0.38 * n.dot(SUN) + 0.035 * p.x + 0.04 * (p.y - 3)
  const c = new THREE.Color(), d = V(), at = V(), q = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = V(0, 0, 1), inner = [], put = []
  for (const o of blobs) {
    const g = new THREE.IcosahedronGeometry(o.r * 0.9, 1), P = g.attributes.position, aG = [], aF = [], n = P.count
    g.deleteAttribute('uv'); g.deleteAttribute('normal')
    for (let i = 0; i < n; i++) {
      d.fromBufferAttribute(P, i); at.copy(d).normalize()
      const l = light(at, o.c) - 0.3
      green(l, c); aG.push(c.r, c.g, c.b); pink(l, c); aF.push(c.r, c.g, c.b)
      P.setXYZ(i, d.x + o.c.x, d.y * 0.85 + o.c.y, d.z + o.c.z)
    }
    g.setAttribute('aG', new THREE.Float32BufferAttribute(aG, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 3))
    g.setAttribute('aC', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => o.c.toArray()).flat(), 3))
    g.setAttribute('aB', new THREE.Float32BufferAttribute(new Array(n).fill(o.b), 1)); g.setAttribute('aW', new THREE.Float32BufferAttribute(new Array(n).fill(o.w), 1))
    inner.push(g)
    const many = Math.round(o.r * o.r * 560)
    for (let i = 0; i < many; i++) {
      const y = 1 - ((i + 0.5) / many) * 2, a = i * 2.39996 + o.w * 9, h = Math.sqrt(1 - y * y)
      d.set(Math.cos(a) * h, y, Math.sin(a) * h).add(V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.25)).normalize()
      const stray = rand() < 0.07 ? 1.12 + rand() * 0.22 : 0.95 + rand() * 0.12
      at.set(d.x * o.r * stray, d.y * o.r * 0.85 * stray - (stray > 1.1 ? 0.05 : 0), d.z * o.r * stray).add(o.c)
      if (blobs.some((e) => e !== o && e.c.distanceTo(at) < e.r * 0.82)) continue // buried
      const l = light(d, at) + (rand() - 0.5) * 0.26, s = (0.092 + rand() * 0.05) * (stray > 1.1 ? 0.75 : 1)
      q.setFromUnitVectors(Z, d.clone().add(V(rand() - 0.5, rand() - 0.5, rand() - 0.1).multiplyScalar(0.9)).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(Z, rand() * 6))
      put.push({ m: M.compose(at, q, V(s, s, s)).toArray(), g: green(l, c).toArray(), f: pink(l + 0.06, c).toArray(), b: Math.min(1, o.b + rand() * 0.06), w: clamp(o.w + (rand() - 0.5) * 0.25, 0, 1) })
    }
  }
  // one blossom: five cupped petals, light at the tips
  const pos = [], shade = []
  for (let j = 0; j < 5; j++) {
    const a = j * 1.2566, p = (r, t, z, s) => { pos.push(Math.cos(a + t) * r, Math.sin(a + t) * r, z); shade.push(s * (0.96 + 0.03 * (j % 3))) }
    p(0, 0, 0, 0.8); p(0.85, -0.52, 0.28, 0.98); p(1.12, 0, 0.2, 1.05); p(0, 0, 0, 0.8); p(1.12, 0, 0.2, 1.05); p(0.85, 0.52, 0.28, 0.98)
  }
  const blossom = new THREE.InstancedBufferGeometry()
  blossom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); blossom.setAttribute('aS', new THREE.Float32BufferAttribute(shade, 1))
  const inst = (name, size, key) => blossom.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(put.flatMap((o) => o[key])), size))
  inst('aM', 16, 'm'); inst('aG', 3, 'g'); inst('aF', 3, 'f'); inst('aB', 1, 'b'); inst('aW', 1, 'w')
  // a mat4 attribute takes four slots, so hand it over as columns
  const full = blossom.getAttribute('aM').array; blossom.deleteAttribute('aM')
  const buf = new THREE.InstancedInterleavedBuffer(full, 16); for (let i = 0; i < 4; i++) blossom.setAttribute('aM' + i, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))
  blossom.instanceCount = put.length

  // ---------- where the fruit hangs: from the undersides, either side of the trunk ----------
  const hangs = Array.from({ length: fruits }, (_, i) => {
    const t = ((i + 0.5) / fruits) * 2 - 1, x = Math.sign(t || 1) * (0.5 + Math.abs(t) * 2.7)
    const o = blobs.reduce((a, b) => { const f = (e) => Math.max(0, Math.abs(e.c.x - x) - e.r * 0.5) * 8 + e.c.y - e.c.z * 0.6; return f(b) < f(a) ? b : a })
    return { p: V(x, o.c.y - o.r * 0.5, o.c.z + 0.12), len: 0.2 + (i % 3) * 0.13 + rand() * 0.06, r: 0.175 + rand() * 0.03 }
  })
  return { bark, inner: mergeGeometries(inner), blossom, hangs }
}
