import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { G } from './components/World.jsx'
import { buildSmallTree } from './haunted.js'

/*
  Where the piano stands (src/piano.js): a wedge of rock torn out of the little planet, road and all, adrift in space.
  The messenger has parked the car and sits down to play while Bơ listens; at the keyboard the seat is yours.
  Shapes and colours are the ones from World.jsx, at S metres to a planet unit.
*/
const S = 2.6, DEEP = 6.6 // DEEP: from the grass to the tip
const K = 0.3 // the stage light is far stronger than the planet's sun: paint darker to land on the same colours
const { lerp, clamp, smoothstep } = THREE.MathUtils

// the rim, seen from above, and the ground inside it: level under the piano, uneven further out, sagging at the edge
const rim = (a) => 4.1 * (1 + 0.07 * Math.sin(a * 2 + 1) + 0.06 * Math.sin(a * 3 + 0.5) + 0.035 * Math.sin(a * 7))
function land(x, z) {
  const r = Math.hypot(x, z), e = rim(Math.atan2(z, x))
  return (Math.sin(x * 1.3 + 2) * Math.cos(z * 1.1) + 0.5 * Math.sin(x * 2.9 + z * 2.3)) * 0.09 * smoothstep(r, 1.9, 3) - 0.22 * smoothstep(r, e * 0.78, e)
}

export function createRoadside(dead, rnd) {
  const root = new THREE.Group(), amb = { value: 0 }, own = []
  const grad = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat)
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true; own.push(grad)
  const mats = {}
  const toon = (color, glow = 0, vertexColors = false) => (mats[color + glow + vertexColors] ||= (() => {
    const c = new THREE.Color(color), m = new THREE.MeshToonMaterial({ color: c.clone().multiplyScalar(K), gradientMap: grad, vertexColors, toneMapped: false, emissive: c, emissiveIntensity: glow })
    m.onBeforeCompile = (s) => { // daylight for the toon things only, so the lacquer stays black
      s.uniforms.uAmb = amb
      s.fragmentShader = 'uniform float uAmb;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * uAmb * (0.72 + 0.28 * step(0.1, dot(normal, normalize((viewMatrix * vec4(0.7, 0.7, 0.35, 0.0)).xyz))));\n#include <opaque_fragment>`)
    }
    m.flatShading = true
    return m
  })())
  const lines = {}
  const ink = (w) => (lines[w] ||= new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uW: { value: w } },
    vertexShader: 'uniform float uW; void main(){ vec4 p = vec4(position + normal * uW, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.0108, 0.0091, 0.0065, 1.0); }',
  }))
  const hull = (g) => { // smooth normals, otherwise the outline cracks at the edges
    const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position.clone()); if (g.index) c.setIndex(g.index.clone())
    const m = mergeVertices(c, 1e-4); m.computeVertexNormals(); return m
  }
  // one part: its colour in this world, with the ink line round it
  const part = (parent, geo, live, ghost, x = 0, y = 0, z = 0, w = 0.005, glow = 0) => {
    const g = new THREE.Group(), o = new THREE.Mesh(geo.clone(), toon(dead ? ghost : live, glow)); o.castShadow = o.receiveShadow = true
    g.add(o); if (w) g.add(new THREE.Mesh(hull(geo), ink(w)))
    g.position.set(x, y, z); parent.add(g); return g
  }
  const joint = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g }

  // ---------- the rock ----------
  const inFront = (x, z) => (x * 0.58 + z * 0.81) / Math.hypot(x, z)
  const faces = (tris, tint) => { // flat triangles, each in one colour
    const pos = [], col = [], c = new THREE.Color(), m = new THREE.Vector3()
    for (const t of tris) { m.set(0, 0, 0); t.forEach((p) => { pos.push(p.x, p.y, p.z); m.add(p) }); tint(c, m.multiplyScalar(1 / 3)); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
    return g
  }
  const strip = (a, b, out) => { const n = a.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; out.push([a[i], a[j], b[i]], [a[j], b[j], b[i]]) } }
  const chunks = []
  {
    const N = 46, V = (x, y, z) => new THREE.Vector3(x, y, z), top = [], side = [], hue = (h) => new THREE.Color(h)
    const rings = [0.7, 1.15, 1.6, 2.05, 2.5, 2.95, 3.4, 3.8].map((r, k) => Array.from({ length: N }, (_, i) => {
      const a = ((i + (k % 2) * 0.5 + (rnd() - 0.5) * 0.5) / N) * 6.2832, q = (r / 4.1) * lerp(4.1, rim(a), smoothstep(r, 1.5, 3.4)) + (rnd() - 0.5) * 0.14, x = Math.cos(a) * q, z = Math.sin(a) * q
      return V(x, land(x, z), z)
    }))
    const lip = Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.2832, q = rim(a); return V(Math.cos(a) * q, land(Math.cos(a) * q, Math.sin(a) * q), Math.sin(a) * q) })
    rings.push(lip)
    rings[0].forEach((p, i) => top.push([V(0, 0, 0), rings[0][(i + 1) % N], p]))
    for (let k = 1; k < rings.length; k++) strip(rings[k], rings[k - 1], top)
    top.forEach((t) => { if ((t[1].z - t[0].z) * (t[2].x - t[0].x) - (t[1].x - t[0].x) * (t[2].z - t[0].z) < 0) t.reverse() }) // all face up
    // down to the tip in uneven ledges: a wedge, not a cone
    const ridge = Array.from({ length: N }, () => 0.86 + rnd() * 0.28)
    let last = lip
    for (let k = 1; k <= 11; k++) {
      const v = k / 11, w = Math.pow(1 - v, 0.86) * (k % 3 === 1 ? 1.05 : 0.97)
      const next = Array.from({ length: N }, (_, i) => {
        const a = (i / N) * 6.2832, rough = lerp(1, (ridge[i] + ridge[(i + 1) % N]) / 2, smoothstep(v, 0, 0.3)), q = rim(a) * w * rough * (1 + (rnd() - 0.5) * 0.09)
        return V(Math.cos(a) * q + v * v * 0.7, -0.22 - v * DEEP + (rnd() - 0.5) * 0.24 * (1 - v), Math.sin(a) * q * lerp(1, 0.8, v))
      })
      strip(last, next, side); last = next
    }
    const [g1, g2, g3, bare] = (dead ? ['#4b494d', '#3a383d', '#5a565c', '#454148'] : ['#9db27a', '#84a065', '#c2c98a', '#d8c69c']).map(hue)
    const [s1, s2, s3, soil] = (dead ? ['#38343c', '#2a272e', '#4a4450', '#322b33'] : ['#8d8478', '#756c62', '#a59d8f', '#8a6446']).map(hue)
    const crown = faces(top, (c, m) => {
      if (Math.hypot(m.x, m.z - 0.1) < 1.45 + rnd() * 0.45) c.copy(bare).offsetHSL(0, 0, (rnd() - 0.5) * 0.04)
      else c.copy(g1).lerp(g2, rnd() * 0.8).lerp(g3, rnd() < 0.12 ? 0.6 : 0)
    })
    const root0 = faces(side, (c, m) => {
      const v = -m.y / DEEP
      if (v < 0.07 + rnd() * 0.05) c.copy(g2).lerp(g1, rnd() * 0.5)
      else if (v < 0.17 + rnd() * 0.06) c.copy(soil).offsetHSL(0, 0, (rnd() - 0.5) * 0.05)
      else c.copy(s1).lerp(s2, rnd()).lerp(s3, rnd() < 0.18 ? 0.8 : 0)
      c.multiplyScalar(lerp(1, 0.55, clamp(v, 0, 1)))
    })
    for (const g of [crown, root0]) { const o = new THREE.Mesh(g, toon(dead || g === root0 ? '#ffffff' : '#c9c9c9', 0, true)); o.receiveShadow = true; root.add(o) }
    root.add(new THREE.Mesh(hull(mergeGeometries([crown, root0])), ink(0.045)))
    if (dead) { // it is still hot inside: cracks run down to the tip
      const hot = new THREE.MeshBasicMaterial({ color: '#ff8a3c', toneMapped: false, side: THREE.DoubleSide }), pos = []
      for (let q = 0; q < 13; q++) {
        let i = (rnd() * N) | 0, k = 1 + ((rnd() * 4) | 0)
        for (let n = 0; n < 7 && k < 10; n++, k++) {
          const t = side[k * N * 2 + i * 2], a = t[0], b = rnd() < 0.5 ? t[2] : side[k * N * 2 + ((i + 1) % N) * 2][2]
          if (b !== t[2]) i = (i + 1) % N
          const out = a.clone().setY(0).normalize(), w = V(-out.z, 0, out.x).multiplyScalar(0.03 * (1 - n / 9)), A = a.clone().addScaledVector(out, 0.03), B = b.clone().addScaledVector(out, 0.03)
          pos.push(...[A.clone().add(w), A.clone().sub(w), B.clone().add(w), B.clone().add(w), A.clone().sub(w), B.clone().sub(w)].flatMap((p) => p.toArray()))
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); root.add(new THREE.Mesh(g, hot))
    }
    // crumbs that came away with it
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4 + rnd(), v = 0.12 + rnd() * 0.85, q = rim(a) * (1 - v) + 0.7 + rnd() * 1.5, s = 0.12 + rnd() * rnd() * 0.5
      const g = new THREE.DodecahedronGeometry(s, 0).scale(1, 1.3 + rnd() * 0.5, 0.85)
      const o = part(root, g, i % 3 ? '#8d8478' : '#756c62', i % 3 ? '#4a4450' : '#38343c', Math.cos(a) * q + v * v * 0.7, -v * DEEP, Math.sin(a) * q, 0.03)
      o.rotation.set(rnd() * 3, rnd() * 3, 0); chunks.push({ o, y: o.position.y, s: 0.3 + rnd() * 0.5, f: rnd() * 6 })
    }
  }
  const ribbon = (pts, width, lift, mat) => {
    const n = pts.length, pos = [], idx = []
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = width(i / (n - 1)) / 2, nx = -(b.y - a.y) / l, nz = (b.x - a.x) / l
      for (const s of [-1, 0, 1]) { const x = p.x + nx * k * s, z = p.y + nz * k * s; pos.push(x, land(x, z) + lift, z) }
      if (i) { const j = i * 3; for (const s of [0, 1]) idx.push(j - 3 + s, j + s, j - 2 + s, j - 2 + s, j + s, j + 1 + s) }
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
    const o = new THREE.Mesh(g, mat); mat.side = THREE.DoubleSide; o.receiveShadow = true; root.add(o); return o
  }
  const v2 = (x, y) => new THREE.Vector2(x, y)
  // a stretch of the planet's road, cut off at both ends
  const way = new THREE.SplineCurve([v2(4.4, -3.4), v2(2.8, -2.9), v2(1.3, -2.6), v2(-0.6, -2.15), v2(-1.95, -1.2), v2(-2.3, 0.5), v2(-2.7, 2.2), v2(-3.4, 4)]).getPoints(200).filter((p) => p.length() < rim(Math.atan2(p.y, p.x)) - 0.03)
  ribbon(way, () => 0.62, 0.045, toon(dead ? '#6f6872' : '#c4b28c'))
  if (dead) { // the ground has split and still glows
    const hot = new THREE.MeshBasicMaterial({ color: '#ff8a3c', toneMapped: false })
    for (let i = 0; i < 30; i++) {
      const a = rnd() * 6.283, r = 1.2 + rnd() * 2; let x = Math.cos(a) * r, z = Math.sin(a) * r, d = rnd() * 6.283
      const pts = [v2(x, z)], n = 6 + ((rnd() * 7) | 0)
      for (let j = 0; j < n; j++) { d += (rnd() - 0.5) * 1.7; x += Math.cos(d) * 0.17; z += Math.sin(d) * 0.17; pts.push(v2(x, z)) }
      const over = pts.findIndex((p) => p.length() > rim(Math.atan2(p.y, p.x)) - 0.25) // stop short of the edge, or it hangs in the air
      if (over >= 0) pts.length = over
      if (pts.length > 5) ribbon(pts, (t) => 0.045 * Math.sin(Math.PI * (0.08 + t * 0.9)) + 0.004, 0.05, hot)
    }
  }

  // ---------- woods, everywhere but between you and the piano ----------
  {
    const free = (x, z) => { const r = Math.hypot(x, z); return r < rim(Math.atan2(z, x)) - 0.35 && inFront(x, z) < 0.25 && !way.some((p) => Math.hypot(p.x - x, p.y - z) < 0.62) && Math.hypot(x - 1.2, z + 1.8) > 1.2 }
    const spots = []
    for (let i = 0; i < 900 && spots.length < 26; i++) {
      const a = rnd() * 6.283, r = 2.3 + rnd() * 1.7, x = Math.cos(a) * r, z = Math.sin(a) * r
      if (free(x, z) && !spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 0.5)) spots.push([x, z])
    }
    const m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = new THREE.Vector3()
    const plant = (geo, list, cols, w, size) => {
      if (!list.length) return
      const o = new THREE.InstancedMesh(geo, toon('#ffffff'), list.length), l = new THREE.InstancedMesh(hull(geo), ink(w), list.length); l.instanceMatrix = o.instanceMatrix
      list.forEach(([x, z], i) => {
        const s = S * size * (0.8 + ((i * 7) % 5) * 0.11)
        n.set(x * 0.12, 1, z * 0.12).normalize(); q.setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, i * 2.4))
        o.setMatrixAt(i, m.compose(new THREE.Vector3(x, land(x, z) - 0.03, z), q, new THREE.Vector3(s, s, s))); o.setColorAt(i, new THREE.Color(cols[i % cols.length]))
      })
      o.castShadow = true; o.frustumCulled = l.frustumCulled = false; root.add(o, l)
    }
    if (dead) {
      ;[0, 1, 2].forEach((k) => plant(buildSmallTree(5 + k), spots.filter((_, i) => i % 5 === k), ['#2a292c', '#3b3a3e', '#1f1e21'], 0.004, 1.35))
      plant(G.grave.clone(), spots.filter((_, i) => i % 5 > 2), ['#5f7f8a', '#6b7f8c', '#54707c'], 0.006, 1)
    } else {
      const bole = () => new THREE.CylinderGeometry(0.018, 0.026, 0.12, 5).translate(0, 0.06, 0)
      const round = spots.filter((_, i) => i % 7 < 3), pine = spots.filter((_, i) => i % 7 > 2 && i % 7 < 6), rock = spots.filter((_, i) => i % 7 === 6)
      plant(bole(), round, ['#8a6446'], 0.007, 1.15); plant(new THREE.IcosahedronGeometry(0.1, 0).translate(0, 0.19, 0), round, ['#6f9460', '#85a86a', '#9bb56f', '#c9a25a'], 0.008, 1.15)
      plant(bole(), pine, ['#8a6446'], 0.007, 1.15); plant(mergeGeometries([new THREE.ConeGeometry(0.1, 0.17, 6).translate(0, 0.17, 0), new THREE.ConeGeometry(0.075, 0.14, 6).translate(0, 0.26, 0)]), pine, ['#557a55', '#4d6e57', '#6b8a5a'], 0.008, 1.15)
      plant(new THREE.DodecahedronGeometry(0.06, 0).translate(0, 0.02, 0), rock, ['#a59d8f'], 0.008, 1)
    }
  }

  // ---------- the car, pulled over ----------
  {
    const car = joint(root, 1.2, 0, -1.8), RED = '#c22f33', DK = '#3a2a45', CR = '#dfd2b6', PALE = '#8d7f96'
    car.position.y = land(1.2, -1.8) + 0.03; car.rotation.set(-0.02, 1.02, -0.05); car.scale.setScalar(S)
    part(car, G.carBody, RED, DK, 0, 0, 0, 0.006); part(car, G.carHood, RED, DK, 0, 0, 0, 0.004); part(car, G.carTail, RED, DK, 0, 0, 0, 0.004); part(car, G.carSill, CR, PALE, 0, 0, 0, 0)
    for (const x of [-1, 1]) {
      part(car, G.carDoor, RED, DK, x * 0.125, 0, 0, 0.003)
      part(car, G.carLampRim, CR, PALE, x * 0.09, 0.142, 0.302, 0.003); part(car, G.carLamp, '#fff3c4', '#f0a0ff', x * 0.09, 0.142, 0.318, 0, 0.8)
      part(car, G.carTailLamp, '#ff5a4a', '#d86bff', x * 0.098, 0.128, -0.31, 0.003, 0.5)
      part(car, G.carPost, CR, PALE, x * 0.115, 0.194, 0.15, 0.002).rotation.x = -0.14
      for (const z of [0.2, -0.2]) {
        part(car, G.carFender, '#8f1d22', '#231829', x * 0.152, 0.058, z, 0.003)
        part(car, G.carTyre, '#1f1d1a', '#0f0b14', x * 0.155, 0.056, z, 0.004); part(car, G.carRim, CR, PALE, x * 0.155, 0.056, z, 0); part(car, G.carCap, RED, '#7a3f86', x * 0.155, 0.056, z, 0)
      }
    }
    part(car, G.carGrille, '#2b2622', '#120c17', 0, 0.118, 0.311, 0.002)
    part(car, G.carBumper, CR, PALE, 0, 0.075, 0.318, 0.003); part(car, G.carBumper, CR, PALE, 0, 0.075, -0.316, 0.003)
    part(car, G.carSeat, '#8a5a36', '#4a3350', 0, 0, 0, 0.004); part(car, G.carSeat, '#8a5a36', '#4a3350', 0, 0, -0.205, 0.004)
    part(car, G.carSteer, '#2b2622', '#120c17', 0, 0.212, 0.112, 0).rotation.x = 0.4
    const top = part(car, G.carRail, CR, PALE, 0, 0.194, 0.15, 0.002); top.rotation.x = -0.14
  }

  // ---------- the messenger ----------
  const man = joint(root); man.scale.setScalar(S)
  const COAT = ['#d0583c', '#3d2549'], PANTS = ['#2f3442', '#17131f'], CAP = ['#2f4858', '#1d1526']
  const legs = [-1, 1].map((x) => { const j = joint(man, x * 0.032, 0.125, 0); part(j, G.leg, ...PANTS, 0, 0, 0, 0.006); return j })
  const torso = joint(man)
  part(torso, G.body, ...COAT, 0, 0, 0, 0.007); part(torso, G.strap, '#5a3b26', '#2a1b33', 0, 0, 0, 0.003); part(torso, G.bag, '#8a5a36', '#4a3350', 0, 0, 0, 0.005); part(torso, G.letter, '#f6efe0', '#f0b4ea', 0, 0, 0, 0.003)
  const arms = [-1, 1].map((x) => { const j = joint(torso, x * 0.087, 0.25, 0); part(j, G.arm, ...COAT, 0, 0, 0, 0.006); return j })
  const neck = joint(torso, 0, 0.26, 0), head = joint(neck, 0, -0.26, 0)
  part(head, G.head, '#f1c27d', '#6d6590', 0, 0, 0, 0.007); part(head, G.hair, '#2b1d14', '#2a2038', 0, 0, 0, 0.004); part(head, G.cap, ...CAP, 0, 0, 0, 0.005); part(head, G.brim, ...CAP, 0, 0, 0, 0.004)
  const eye = (parent, x, y, z, s = 1) => part(parent, G.eye, '#1b1813', '#ff8df2', x, y, z, 0, dead ? 0.9 : 0).scale.setScalar(s)
  eye(head, -0.026, 0.32, 0.056); eye(head, 0.026, 0.32, 0.056)
  if (dead) {
    for (const x of [-1, 1]) part(head, G.horn, '#e8dcf0', '#e8dcf0', x * 0.045, 0.41, 0.01, 0).rotation.set(-0.25, 0, x * -0.4)
    part(head, G.grin, '#ff8df2', '#ff8df2', 0, 0.284, 0.0565, 0, 0.9)
  }

  // ---------- Bơ, sitting up to listen ----------
  const dog = joint(root, 1.5, land(1.5, 0.2) + 0.012, 0.2); dog.scale.setScalar(S * 1.08); dog.rotation.y = 0.05
  const FUR = ['#d98a3d', '#8b82a6'], PALE = ['#fbf3e4', '#b9b0cf'], DARK = ['#3b2a20', '#2a2036']
  const soft = (w, h, d, r = 0.012) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2))
  part(dog, soft(0.09, 0.08, 0.085, 0.026), ...FUR, 0, 0.042, -0.032, 0.004) // rump
  part(dog, soft(0.076, 0.115, 0.064, 0.022), ...FUR, 0, 0.088, 0.004, 0.004).rotation.x = 0.24
  part(dog, soft(0.046, 0.062, 0.02, 0.009), ...PALE, 0, 0.094, 0.036, 0.002).rotation.x = 0.12 // bib
  for (const x of [-1, 1]) {
    part(dog, soft(0.03, 0.06, 0.066, 0.014), ...FUR, x * 0.043, 0.034, -0.018, 0.003)
    part(dog, soft(0.028, 0.018, 0.05, 0.008), ...PALE, x * 0.047, 0.01, 0.024, 0.003)
    part(dog, soft(0.024, 0.08, 0.025, 0.009), ...FUR, x * 0.019, 0.05, 0.039, 0.003)
    part(dog, soft(0.027, 0.018, 0.034, 0.008), ...PALE, x * 0.019, 0.01, 0.046, 0.003)
  }
  const tail = joint(dog, 0, 0.026, -0.068)
  part(tail, soft(0.022, 0.022, 0.062, 0.01), ...FUR, 0, 0.012, -0.022, 0.003).rotation.x = 0.55
  part(tail, soft(0.019, 0.026, 0.022, 0.009), ...PALE, 0, 0.035, -0.05, 0.003)
  const dHead = joint(dog, 0, 0.142, 0.018)
  part(dHead, soft(0.07, 0.013, 0.062, 0.006), '#c22f33', '#7a3f86', 0, 0, -0.002, 0.003); part(dHead, soft(0.013, 0.016, 0.006, 0.004), '#f0c068', '#ff8df2', 0, -0.009, 0.032, 0.002, dead ? 0.6 : 0)
  part(dHead, soft(0.098, 0.08, 0.08, 0.02), ...FUR, 0, 0.044, 0.004, 0.004)
  part(dHead, soft(0.018, 0.04, 0.008, 0.004), ...PALE, 0, 0.062, 0.0425, 0) // blaze
  part(dHead, soft(0.05, 0.034, 0.036, 0.012), ...PALE, 0, 0.026, 0.054, 0.003)
  part(dHead, soft(0.02, 0.013, 0.01, 0.004), '#2a1c14', '#1c1424', 0, 0.039, 0.073, 0)
  part(dHead, soft(0.014, 0.018, 0.005, 0.0024), '#e8788a', '#ff8df2', 0.004, 0.007, 0.066, 0.0015)
  const ears = [-1, 1].map((x) => { const e = joint(dHead, x * 0.047, 0.076, 0); part(e, soft(0.016, 0.052, 0.036, 0.007), ...DARK, x * 0.006, -0.02, 0, 0.003); return e })
  for (const x of [-1, 1]) { eye(dHead, x * 0.027, 0.05, 0.0445, 0.72); part(dHead, soft(0.013, 0.005, 0.004, 0.002), ...DARK, x * 0.027, 0.07, 0.0435, 0).rotation.z = x * -0.2 }

  // ---------- the sky ----------
  const sky = new Float32Array(900 * 3), d = new THREE.Vector3()
  for (let i = 0; i < 900; i++) { d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(200); sky.set([d.x, d.y, d.z], i * 3) }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sky, 3))
  const stars = new THREE.PointsMaterial({ color: '#d9cdb2', size: 1.6 * Math.min(devicePixelRatio, 2), sizeAttenuation: false, transparent: true, opacity: 0.6, depthWrite: false }); root.add(new THREE.Points(sg, stars))

  const SEAT = [0.03, 0.18, 0.94], ASIDE = [-1.2, 0, 1.0]
  const hit = [0, 0]; let sway = 0, to = 0, groove = 0, was = -1, look = 0
  return {
    root, DEEP,
    note(x) { hit[x < to ? 0 : 1] = 1; to = clamp(x, -0.5, 0.5); groove = 1 }, // a key went down at x
    // near: 0 the whole clearing .. 1 the keyboard. True while something that casts a shadow is moving
    draw(t, dt, light, near, out) {
      amb.value = light * lerp(dead ? 1.75 : 1.9, dead ? 2.3 : 2.5, out)
      stars.opacity = 0.6 * (1 - smoothstep(out, 0.4, 0.9)) // the page has its own
      chunks.forEach((c) => { c.o.position.y = c.y + Math.sin(t * c.s + c.f) * 0.16; c.o.rotation.y += dt * 0.06 * c.s })
      hit[0] *= Math.pow(0.002, dt); hit[1] *= Math.pow(0.002, dt); groove *= Math.pow(0.55, dt); sway += (to - sway) * (1 - Math.pow(0.02, dt))
      look += ((groove > 0.08 || Math.sin(t * 0.55) < -0.1 ? 0 : 1) - look) * (1 - Math.pow(0.03, dt)) // between songs he glances round at you
      const s = smoothstep(near, 0.3, 0.72), hop = Math.sin(Math.PI * s) * 0.34, sit = 1 - s
      man.position.set(lerp(SEAT[0], ASIDE[0], s), lerp(SEAT[1], ASIDE[1], s) + hop, lerp(SEAT[2], ASIDE[2], s))
      man.rotation.y = Math.PI + lerp(0, -0.75, s) // faces the keys, then turns to watch you play
      const beat = Math.sin(t * 4.2) * groove, idle = Math.sin(t * 1.7) * 0.02
      legs.forEach((l, i) => { l.rotation.x = -1.15 * sit + hop * (i ? 1.6 : -1.6) })
      torso.rotation.set(0.05 * sit + idle * 0.6, 0, sway * 0.16 * sit + beat * 0.035)
      arms.forEach((a, i) => { a.rotation.set(lerp(-0.08 + idle, -1.28 - hit[i] * 0.3 + idle, sit) - hop * 3, 0, (i ? 1 : -1) * (0.05 + hop * 1.4) - sway * 0.4 * sit) })
      neck.rotation.set(0.12 * sit + Math.abs(beat) * 0.12, sway * -0.35 * sit - look * 1.25 * sit, beat * 0.08)
      tail.rotation.set(0, Math.sin(t * (5 + groove * 9)) * (0.3 + groove * 0.4), 0)
      dHead.rotation.set(Math.abs(beat) * 0.08, -0.45 + look * 0.6 + Math.sin(t * 0.4) * 0.1, (Math.sin(t * 0.7) > 0.3 ? 0.16 : 0) * (1 - groove) + beat * 0.1)
      ears.forEach((e, i) => { e.rotation.z = (i ? 1 : -1) * (0.12 + Math.abs(beat) * 0.35) })
      const moved = Math.abs(s - was) > 0.0005 || groove > 0.03; was = s
      return moved
    },
    dispose: () => own.forEach((o) => o.dispose()),
  }
}
