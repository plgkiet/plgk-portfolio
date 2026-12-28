import * as THREE from 'three'

/*
  Haunted trees, grown from a seed: a gnarled trunk, roots that hug the globe, limbs that reach up, bend over
  and trail thin tendrils. Every vertex knows the middle of its branch (aC) and when that bit is born (aB, 0 → 1),
  so a shader can grow the whole tree from one number: unborn parts have no thickness yet.
*/

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export function weaver() {
  const pos = [], nor = [], cen = [], born = [], idx = []
  // a tapered tube through `pts`; radius(t) and birth(t) with t = 0 → 1 along it
  const tube = (pts, radius, birth, sides) => {
    const n = pts.length - 1, base = pos.length / 3
    const tan = V(), nrm = V(), bin = V(), dir = V(), q = new THREE.Quaternion(), prev = V()
    for (let i = 0; i <= n; i++) {
      tan.copy(pts[Math.min(n, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize()
      if (!i) nrm.set(0, 0, 1).addScaledVector(tan, -tan.z).normalize()
      else nrm.applyQuaternion(q.setFromUnitVectors(prev, tan))
      prev.copy(tan)
      bin.crossVectors(tan, nrm)
      const t = i / n
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2
        dir.copy(nrm).multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a))
        const r = radius(t, a)
        const c = pts[i]
        pos.push(c.x + dir.x * r, c.y + dir.y * r, c.z + dir.z * r)
        nor.push(dir.x, dir.y, dir.z)
        cen.push(c.x, c.y, c.z)
        born.push(birth(t))
      }
    }
    const w = sides + 1
    for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) {
      const a = base + i * w + j
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
    }
  }
  const done = () => {
    const top = born.reduce((m, b) => Math.max(m, b), 0)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute('aC', new THREE.Float32BufferAttribute(cen, 3))
    g.setAttribute('aB', new THREE.Float32BufferAttribute(born.map((b) => b / top), 1))
    g.setIndex(idx)
    return { geo: g, top }
  }
  return { tube, done }
}

// The big one. `R` is the globe it stands on (its foot is at the origin, the globe's centre at -R).
export const TRUNK = [V(0, -0.25), V(-0.05, 0.3), V(-0.02, 0.75), V(0.08, 1.2), V(0.02, 1.7), V(-0.08, 2.15), V(0.02, 2.6)]
export const trunkRadius = (y) => 0.3 + 0.32 * Math.exp(-Math.max(0, y + 0.1) * 3) + 0.05 * Math.sin(y * 4.2 + 0.6) - Math.max(0, y - 0.9) * 0.075
// grown once, shared by the planet and the desk
let grown
export const bigTree = () => (grown ||= buildBigTree(3))

function buildBigTree(R, seed = 11) {
  const rand = rng(seed)
  const w = weaver()
  const perches = []
  const curve = new THREE.CatmullRomCurve3(TRUNK)
  const trunk = curve.getPoints(44)
  const knots = (a, y) => 1 + 0.07 * Math.sin(a * 5 + y * 3.4) + 0.04 * Math.sin(a * 9 - y * 5)
  w.tube(trunk, (t, a) => { const y = trunk[Math.round(t * 44)].y; return Math.max(0.1, trunkRadius(y)) * knots(a, y) }, (t) => t * 0.3, 18)

  // roots: out over the globe, following its curve and diving in at the end
  const N = 9
  for (let k = 0; k < N; k++) {
    const len = 0.2 + rand() * 0.17, r0 = 0.15 + rand() * 0.07
    let a = (k / N) * Math.PI * 2 + (rand() - 0.5) * 0.35
    const bend = (rand() - 0.5) * 1.5, pts = []
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, th = 0.045 + len * t
      a += (bend / 16) * t + Math.sin(t * 9 + k) * 0.022
      const lift = R + 0.42 * Math.pow(1 - t, 3.2) + 0.05 * Math.sin(t * Math.PI * 3) * (1 - t) - 0.09 * t * t
      pts.push(V(Math.sin(th) * Math.cos(a) * lift, Math.cos(th) * lift - R, Math.sin(th) * Math.sin(a) * lift))
    }
    w.tube(pts, (t) => r0 * Math.pow(1 - t, 0.8) + 0.012, (t) => 0.02 + t * 0.26, 8)
  }

  const side = V(), up = V(0, 1, 0)
  // out: the way it leans. A limb climbs, arches over, then hangs.
  const limb = (p0, d0, out, len, r0, b0, depth) => {
    const n = [26, 17, 11, 8][depth], pts = [p0.clone()], dirs = [d0.clone()]
    const d = d0.clone(), p = p0.clone(), ph = rand() * 6.28, wild = [0.17, 0.24, 0.24, 0.2][depth]
    const hang = [0.1, 0.17, 0.3, 0.42][depth] * (0.75 + rand() * 0.5)
    side.crossVectors(out, up).normalize()
    const sd = side.clone()
    for (let i = 1; i <= n; i++) {
      const t = i / n
      d.addScaledVector(out, t < 0.6 ? 0.09 : 0.02)
      d.y += t < 0.3 && depth < 2 ? 0.05 : -hang * (0.35 + t)
      d.addScaledVector(sd, Math.sin(t * 8 + ph) * wild).addScaledVector(up, Math.sin(t * 11 + ph * 2) * wild * 0.7)
      d.normalize()
      p.addScaledVector(d, len / n)
      pts.push(p.clone()); dirs.push(d.clone())
    }
    const b1 = b0 + len * [0.16, 0.17, 0.18, 0.2][depth]
    const rad = (t) => r0 * Math.pow(1 - t, 0.75) + 0.006
    w.tube(pts, (t, a) => rad(t) * (depth ? 1 : 1 + 0.09 * Math.sin(a * 3 + t * 16)), (t) => b0 + (b1 - b0) * t, [10, 7, 5, 4][depth])
    if (depth === 0) { const i = Math.round(n * 0.45); perches.push({ p: pts[i].clone().add(V(0, rad(0.45) * 0.9, 0)), b: b0 + (b1 - b0) * 0.45 }) }
    if (depth === 3) return
    const kids = [5, 4, 2][depth]
    for (let k = 0; k < kids; k++) {
      const t = 0.28 + ((k + rand() * 0.6) / kids) * 0.7, i = Math.min(n - 1, Math.round(t * n))
      const s = k % 2 ? 1 : -1
      const o = out.clone().addScaledVector(sd, s * (0.5 + rand() * 0.9)).setY(0).normalize()
      const nd = dirs[i].clone().addScaledVector(o, 0.55).addScaledVector(up, depth ? (rand() - 0.55) * 0.9 : 0.35 + rand() * 0.55).normalize()
      limb(pts[i], nd, o, len * (0.4 + rand() * 0.2), rad(t) * 0.72, b0 + (b1 - b0) * t, depth + 1)
    }
  }
  // [height on the trunk 0..1, angle, climb, length, thickness]: wide in the plane that faces you, some depth
  ;[
    [0.52, Math.PI * 0.97, 0.35, 2.5, 0.17], [0.56, 0.12, 0.5, 2.8, 0.2], [0.72, Math.PI * 1.12, 0.8, 2.6, 0.17],
    [0.8, -0.35, 1.0, 2.6, 0.16], [0.97, Math.PI * 0.86, 1.7, 2.5, 0.17], [0.97, 0.35, 1.9, 2.4, 0.16], [0.9, 1.5, 1.2, 1.7, 0.12], [0.86, -1.7, 1.1, 2.0, 0.13],
  ].forEach(([t, a, climb, len, r]) => {
    const p = curve.getPoint(t), out = V(Math.cos(a), 0, Math.sin(a))
    limb(p, out.clone().addScaledVector(up, climb).normalize(), out, len, r, t * 0.3, 0)
  })
  const { geo, top } = w.done()
  perches.forEach((q) => (q.b /= top))
  return { geo, perches }
}

// A small one for the globe's own woods, light enough to instance by the hundred. Foot at 0, about 0.34 tall.
export function buildSmallTree(seed) {
  const rand = rng(seed)
  const w = weaver()
  const lean = (rand() - 0.5) * 0.05
  const trunk = [V(0, -0.02), V(lean, 0.06), V(-lean * 0.5, 0.12), V(lean, 0.19)]
  w.tube(trunk, (t) => 0.034 - 0.018 * t, (t) => t, 5)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 6.283 + rand() * 0.7, out = V(Math.cos(a), 0, Math.sin(a))
    const p = trunk[k % 2 ? 3 : 2].clone(), d = out.clone().setY(0.9 + rand() * 1.1).normalize()
    const pts = [p.clone()], len = 0.15 + rand() * 0.09
    for (let i = 1; i <= 6; i++) {
      d.addScaledVector(out, 0.2); d.y -= 0.1 + 0.11 * i
      p.addScaledVector(d.normalize(), len / 6)
      pts.push(p.clone())
      if (i === 3) { // one twig that flicks up
        const q = p.clone().add(V(out.x * 0.02 - out.z * 0.03, 0.05, out.z * 0.02 + out.x * 0.03))
        w.tube([p.clone(), q, q.clone().add(V(out.x * 0.035, 0.005, out.z * 0.035))], (t) => 0.007 * (1 - t) + 0.001, () => 1, 3)
      }
    }
    w.tube(pts, (t) => 0.014 * (1 - t) + 0.0015, () => 1, 4)
  }
  const { geo } = w.done()
  geo.deleteAttribute('aC'); geo.deleteAttribute('aB')
  return geo
}
