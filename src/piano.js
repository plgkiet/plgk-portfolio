import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { createRoadside } from './roadside.js'
import { logoPath, LOGO_VB_W, LOGO_VB_H } from './logo.js'

/*
  A grand piano on a drifting rock (src/roadside.js), under one light. Metres, keyboard towards +z, bass on the left,
  the lid hinged on the bass side. In the dead world it has been left to rot: keys missing, strings sprung, cobwebs,
  candles. All 88 keys can be played (Recital, pianoSound).
*/
const { lerp, clamp, smoothstep } = THREE.MathUtils
const LOW = 21, KEYS = 88, FLOOR = 0.64, TOP = 0.98, FRONT = 0.42, BACK = 0.45, KEY_Y = 0.725, DARK = 40 // C sharp above middle C: the view backs out of it
const BLACK = new Set([1, 3, 6, 8, 10])

// ---------- shapes, in (x, -z) ----------
function outline(front) { // the case from above; front: where it stops towards the player
  const s = new THREE.Shape()
  s.moveTo(-0.75, -front); s.lineTo(-0.75, 0.98)
  s.bezierCurveTo(-0.75, 1.22, -0.6, 1.34, -0.4, 1.34); s.bezierCurveTo(-0.14, 1.34, -0.02, 1.16, 0.06, 0.94)
  s.bezierCurveTo(0.2, 0.52, 0.75, 0.62, 0.75, 0.06); s.lineTo(0.75, -front)
  const p = s.getPoints(24)
  if (p[0].distanceTo(p[p.length - 1]) < 1e-6) p.pop()
  return p
}
function inset(p, d) { // d > 0 inwards; the points run clockwise
  const n = p.length
  return p.map((c, i) => {
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n]
    const u = new THREE.Vector2(c.y - a.y, a.x - c.x).normalize(), v = new THREE.Vector2(b.y - c.y, c.x - b.x).normalize()
    const m = u.clone().add(v).normalize()
    return c.clone().addScaledVector(m, d / Math.max(0.35, m.dot(u)))
  })
}
const flat = (s, h, bevel = 0) => new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12 }).rotateX(-Math.PI / 2).translate(0, bevel, 0)
const box = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1))
function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
const mark = (x, cx, cy, w, color) => { const k = w / LOGO_VB_W; x.save(); x.translate(cx - w / 2, cy - (LOGO_VB_H * k) / 2); x.scale(k, k); x.fillStyle = color; x.fill(new Path2D(logoPath), 'evenodd'); x.restore() }

export function createPiano(canvas, dead) {
  let seed = 17
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (a, b) => (dead ? b : a)
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  gl.setClearColor(0, 0)
  gl.toneMapping = THREE.ACESFilmicToneMapping
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 400)

  // what the lacquer reflects: a dark hall with a strip light or two
  const hall = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl)
  hall.background = new THREE.Color(0.012, 0.011, 0.012)
  const strip = (w, h, x, y, z, k, c) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); o.position.set(x, y, z); o.lookAt(0, 0.6, 0); hall.add(o) }
  strip(2.4, 2.4, 0.5, 7, 0.5, 14, pick('#ffe6c0', '#cfb2ff')); strip(1, 5, 7, 2, -2, 5, pick('#ffd9a0', '#ff7ad8')); strip(0.7, 5, -6, 2, 3.5, 3, pick('#b8c8e0', '#8f7cff')); strip(5, 0.5, 1, 2.4, 7, 1.6, pick('#ffe6c0', '#cfb2ff'))
  const env = pm.fromScene(hall, 0.03)
  scene.environment = env.texture
  hall.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }); pm.dispose()

  const std = (o) => new THREE.MeshStandardMaterial(o)
  const M = {
    lacquer: new THREE.MeshPhysicalMaterial({ color: pick('#070706', '#191320'), roughness: pick(0.2, 0.62), clearcoat: pick(1, 0.15), clearcoatRoughness: pick(0.05, 0.5) }),
    brass: std({ color: pick('#c9963f', '#5d4a4a'), metalness: 1, roughness: pick(0.28, 0.6) }),
    plate: std({ color: pick('#c08d3a', '#4b3547'), metalness: 0.85, roughness: pick(0.42, 0.7) }),
    wood: std({ color: pick('#6b4320', '#2c1f2c'), roughness: 0.6 }),
    leather: std({ color: pick('#14110e', '#2a1a2c'), roughness: 0.55 }),
    felt: std({ color: pick('#5c1713', '#4a1f45'), roughness: 1 }),
    white: std({ color: '#fff', roughness: pick(0.25, 0.6) }),
    ebony: new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.3 }),
  }
  const put = (parent, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o }
  const piano = new THREE.Group(); scene.add(piano)

  // ---------- the case ----------
  const rim = outline(FRONT), inner = inset(rim, 0.045)
  const wall = new THREE.Shape(rim); wall.holes.push(new THREE.Path(inner))
  put(piano, flat(wall, TOP - FLOOR, 0.006), M.lacquer, 0, FLOOR, 0)
  put(piano, flat(new THREE.Shape(inner), 0.02), M.lacquer, 0, FLOOR, 0)
  put(piano, flat(new THREE.Shape(inner), 0.01), M.plate, 0, 0.83, 0)
  put(piano, box(1.4, 0.035, 0.16), M.plate, 0, 0.855, 0.3)
  put(piano, box(1.38, 0.03, 0.035), M.felt, 0, 0.885, 0.13)
  put(piano, box(1.38, 0.05, 0.02), M.lacquer, 0, 0.905, 0.13)
  // strings, from the tuning pins to the bent side
  const reach = (x) => { let y = 0; for (let i = 0; i < inner.length; i++) { const a = inner[i], b = inner[(i + 1) % inner.length]; if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) y = Math.max(y, lerp(a.y, b.y, (x - a.x) / (b.x - a.x))) } return y }
  const line = [], pins = []
  for (let i = 0; i < 96; i++) {
    const x = -0.67 + (i / 95) * 1.34, end = reach(x) - 0.05
    if (dead && rnd() < 0.3) continue
    line.push(x, 0.885, 0.3, x + 0.02, 0.885, -end); pins.push([x, 0.25 + (i % 3) * 0.03])
  }
  const thread = (pts, color, opacity) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity })) }
  const strings = thread(line, pick('#e8c98a', '#8d7488'), 0.7); piano.add(strings)
  const pin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 6), M.brass, pins.length), m4 = new THREE.Matrix4()
  pins.forEach(([x, z], i) => pin.setMatrixAt(i, m4.makeTranslation(x, 0.885, z))); piano.add(pin)
  ;[-0.42, -0.1, 0.24].forEach((x) => { const l = reach(x) - 0.06; put(piano, box(0.022, 0.03, l + 0.2), M.plate, x, 0.905, 0.1 - l / 2) }) // the frame's struts

  // keybed, arms, slip, and the name on the fallboard
  put(piano, box(1.5, 0.075, 0.27, 0.012), M.lacquer, 0, FLOOR + 0.0375, FRONT + 0.105)
  ;[-1, 1].forEach((k) => { put(piano, box(0.062, 0.18, 0.235, 0.022), M.lacquer, k * 0.719, 0.79, FRONT + 0.105) })
  put(piano, box(1.38, 0.028, 0.018), M.lacquer, 0, 0.722, FRONT + 0.215)
  put(piano, box(1.376, 0.006, 0.012, 0.002), M.felt, 0, 0.748, FRONT + 0.012)
  const name = new THREE.Mesh(new THREE.PlaneGeometry(0.17, (0.17 * LOGO_VB_H) / LOGO_VB_W), std({ color: pick('#f0c068', '#b79aae'), emissive: pick('#7a4d14', '#3a2440'), emissiveIntensity: 0.55, metalness: 0.3, roughness: 0.4, transparent: true, alphaTest: 0.05, map: paint(512, Math.round((512 * LOGO_VB_H) / LOGO_VB_W), (x, w, h) => mark(x, w / 2, h / 2, w * 0.96, '#fff')) }))
  name.position.set(0, 0.865, FRONT + 0.0085); piano.add(name)

  // ---------- keys ----------
  const W = 1.372 / 52, keys = []
  for (let i = 0, w = 0; i < KEYS; i++) {
    const black = BLACK.has((LOW + i) % 12)
    if (!black) w++
    keys.push({ midi: LOW + i, black, x: -0.686 + (black ? w * W : (w - 0.5) * W), down: 0, v: 0, hit: 0, ruin: 0, tilt: 0, y: 0 })
  }
  if (dead) keys.forEach((k, i) => { // some are gone, some stand up like teeth, some never came back
    const r = rnd()
    if (Math.abs(i - 39) < 3) return
    if (r < 0.07) k.ruin = 1
    else if (r < 0.15) { k.ruin = 2; k.tilt = -0.1 - rnd() * 0.22 }
    else if (r < 0.24) { k.ruin = 3; k.tilt = 0.05 }
    else k.tilt = (rnd() - 0.5) * 0.02
  })
  const make = (black, w, h, l, mat) => {
    const list = keys.filter((k) => k.black === black), o = new THREE.InstancedMesh(box(w, h, l, black ? 0.004 : 0.0022).translate(0, 0, l / 2), mat, list.length)
    o.castShadow = black; o.receiveShadow = true; o.userData.list = list; o.frustumCulled = false; piano.add(o)
    list.forEach((k, i) => { k.mesh = o; k.i = i })
    return o
  }
  const whites = make(false, W - 0.0011, 0.022, 0.172, M.white), blacks = make(true, 0.0125, 0.02, 0.108, M.ebony)
  const eul = new THREE.Euler(), quat = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0)
  const setKey = (k) => {
    eul.set(k.tilt + k.down * 0.05, 0, dead && !k.black ? k.tilt * 0.15 : 0)
    k.mesh.setMatrixAt(k.i, m4.compose(pos.set(k.x, KEY_Y + (k.black ? 0.016 : 0) + 0.006, BACK), quat.setFromEuler(eul), k.ruin === 1 ? none : one))
    k.mesh.instanceMatrix.needsUpdate = true
  }
  const tint = new THREE.Color(), hot = new THREE.Color(pick('#ffc46a', '#ff8df2'))
  const ivory = keys.map((k) => new THREE.Color(k.black ? pick('#0b0a09', '#120d15') : dead ? new THREE.Color('#b9a68f').lerp(new THREE.Color('#6d5866'), rnd() * 0.75) : '#efe8da'))
  const setTint = (k, i) => { k.mesh.setColorAt(k.i, tint.copy(ivory[i]).lerp(hot, k.hit * (k.black ? 0.45 : 0.6))); k.mesh.instanceColor.needsUpdate = true }
  keys.forEach((k, i) => { setKey(k); setTint(k, i) })
  whites.computeBoundingSphere(); blacks.computeBoundingSphere()

  // ---------- music desk and its sheet ----------
  const desk = new THREE.Group(); desk.position.set(0, TOP - 0.03, 0.2); desk.rotation.x = -0.3; piano.add(desk)
  put(desk, box(0.78, 0.27, 0.014), M.lacquer, 0, 0.135, 0); put(desk, box(0.78, 0.014, 0.05), M.lacquer, 0, 0.006, 0.025)
  const sheet = paint(1024, 700, (x, w, h) => {
    x.fillStyle = pick('#efe4cc', '#a8949a'); x.fillRect(0, 0, w, h)
    if (dead) for (let i = 0; i < 16; i++) { const a = rnd() * w, b = rnd() * h, r = 40 + rnd() * 150, g = x.createRadialGradient(a, b, r * 0.4, a, b, r); g.addColorStop(0, 'rgba(50,22,50,.2)'); g.addColorStop(0.9, 'rgba(50,22,50,.34)'); g.addColorStop(1, 'rgba(50,22,50,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h) }
    const ink = pick('#1c1712', '#221022')
    x.fillStyle = ink; x.textAlign = 'center'; x.font = pick("italic 46px 'Instrument Serif', serif", "54px 'Jacquard 24', serif")
    x.fillText(pick('Interlude', 'Dead Notes'), w * 0.25, 74); x.fillText(pick('for the road', 'for nobody'), w * 0.75, 74)
    x.strokeStyle = ink
    for (let s = 0; s < 5; s++) for (const o of [40, w / 2 + 30]) {
      const y0 = 125 + s * 112, l = w / 2 - 70
      x.lineWidth = 1.6; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(o, y0 + i * 11); x.lineTo(o + l, y0 + i * 11); x.stroke() }
      for (let n = 0; n < 11; n++) { const a = o + 40 + n * ((l - 60) / 10), b = y0 + 22 + Math.sin(n * 0.9 + s * 2 + o) * 22; x.beginPath(); x.ellipse(a, b, 8, 6, -0.4, 0, 7); x.fill(); x.lineWidth = 2.6; x.beginPath(); x.moveTo(a + 7, b); x.lineTo(a + 7, b - 36); if (n % 3 === 0) x.lineTo(a + 18, b - 24); x.stroke() }
    }
    x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(w / 2 - 2, 0, 4, h)
  })
  put(desk, new THREE.PlaneGeometry(0.36, 0.246), std({ map: sheet, roughness: 0.9, side: THREE.DoubleSide }), 0, 0.137, 0.012).rotation.z = pick(0, 0.05)

  // ---------- lid, held up by its stick ----------
  const lid = new THREE.Group(); lid.position.set(-0.76, TOP + 0.004, 0); piano.add(lid)
  put(lid, flat(new THREE.Shape(inset(outline(0.08), -0.012)), 0.024, 0.005), M.lacquer, 0.76, 0, 0)
  put(lid, box(1.52, 0.022, 0.33), M.lacquer, 0.76, 0.038, -0.09)
  const stick = put(piano, new THREE.CylinderGeometry(0.009, 0.009, 1, 10), M.lacquer)

  // ---------- legs, lyre, stool ----------
  const leg = new THREE.LatheGeometry([[0, 0], [0.028, 0], [0.032, 0.04], [0.03, 0.1], [0.045, 0.34], [0.062, 0.5], [0.066, 0.56], [0, 0.56]].map((a) => new THREE.Vector2(...a)), 8)
  ;[[-0.64, 0.4], [0.64, 0.4], [-0.38, -1.02]].forEach(([x, z]) => {
    put(piano, leg, M.lacquer, x, 0.08, z); put(piano, new THREE.CylinderGeometry(0.036, 0.03, 0.05, 20), M.brass, x, 0.07, z)
    const c = put(piano, new THREE.CylinderGeometry(0.03, 0.03, 0.024, 24), M.brass, x, 0.03, z); c.rotation.z = Math.PI / 2
  })
  ;[-0.07, 0.07].forEach((x) => put(piano, box(0.022, 0.5, 0.03), M.lacquer, x, 0.39, 0.22))
  put(piano, box(0.28, 0.07, 0.1, 0.012), M.lacquer, 0, 0.12, 0.24)
  ;[-0.07, 0, 0.07].forEach((x) => { put(piano, box(0.026, 0.01, 0.14, 0.005), M.brass, x, 0.085, 0.34) })
  const stool = new THREE.Group(); scene.add(stool)
  put(stool, box(0.62, 0.09, 0.34, 0.035), M.leather, 0, 0.46, 0); put(stool, box(0.6, 0.05, 0.32, 0.01), M.lacquer, 0, 0.4, 0)
  ;[[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => put(stool, new THREE.CylinderGeometry(0.02, 0.014, 0.39, 12), M.lacquer, a * 0.26, 0.195, b * 0.12))
  stool.position.set(0.05, 0, 1.08); stool.rotation.y = pick(0.12, -0.16)

  // ---------- what the years did ----------
  const flames = [], candle = [], follow = [] // follow: what has to move with the lid, each given its angle
  if (dead) {
    piano.rotation.z = -0.012
    for (let i = 0; i < 7; i++) { // sprung strings
      const x = -0.55 + rnd() * 1.1, z = -0.1 - rnd() * reach(x) * 0.6, h = 0.16 + rnd() * 0.3, turns = 1.5 + rnd() * 2, r = 0.02 + rnd() * 0.035
      const c = new THREE.CatmullRomCurve3(Array.from({ length: 30 }, (_, j) => { const t = j / 29, k = r * t * 1.5; return new THREE.Vector3(x + t * 0.08 + Math.cos(t * turns * 6.28) * k, Math.sin(t * 1.9) * h, z + Math.sin(t * turns * 6.28) * k) }))
      const wire = put(piano, new THREE.TubeGeometry(c, 60, 0.0016, 5), M.brass, 0, 0.885, 0)
      follow.push((a) => { wire.scale.y = Math.min(1, ((TOP - 0.885 + (x - 2 * r + 0.76) * Math.tan(a)) * 0.85) / h) }) // held down until the lid lets it up
    }
    const spin = (o, a, b, n = 7, rings = 8) => { // spokes from a corner, threads sagging between them
      const p = [], O = new THREE.Vector3(...o), A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), at = (i, r) => { const e = A.clone().lerp(B, i / n); return O.clone().lerp(e, r).add(new THREE.Vector3(0, -0.012 * r, 0)) }
      for (let i = 0; i <= n; i++) p.push(...O.toArray(), ...at(i, 1).toArray())
      for (let r = 1; r <= rings; r++) for (let i = 0; i < n; i++) { const t = Math.pow(r / rings, 1.2) * 0.94, u = at(i, t), v = at(i + 1, t), m = u.clone().add(v).multiplyScalar(0.5).lerp(O, 0.035); p.push(...u.toArray(), ...m.toArray(), ...m.toArray(), ...v.toArray()) }
      return p
    }
    const web = (...a) => { const l = thread(spin(...a), '#cbb8d2', 0.34); piano.add(l); return l }
    // one hangs from the underside of the lid, so it is spun again as the lid moves
    const under = (a, r, z) => [-0.76 + Math.cos(a) * r + Math.sin(a) * 0.008, TOP + Math.sin(a) * r - Math.cos(a) * 0.008, z]
    const hung = web([0, 0, 0], [1, 0, 0], [0, 0, 1]); hung.frustumCulled = false
    follow.push((a) => { const g = hung.geometry.attributes.position; g.array.set(spin(under(a, 0.07, -0.2), under(a, 0.62, -0.35), [-0.3, 0.95, -0.95])); g.needsUpdate = true })
    web([-0.62, 0.62, 0.36], [-0.62, 0.2, 0.36], [-0.15, 0.62, 0.3])
    web([0.39, 1.2, 0.13], [0.72, 0.98, 0.2], [0.39, 0.98, 0.18], 5, 6)
    const wax = std({ color: '#c9b3d6', roughness: 0.5, emissive: '#5a2450', emissiveIntensity: 0.35 })
    ;[[0.6, 0.25, 0.17], [0.52, 0.32, 0.09], [0.67, 0.34, 0.06]].forEach(([x, z, h], i) => {
      put(piano, new THREE.CylinderGeometry(0.022, 0.025, h, 20), wax, x, TOP + h / 2, z)
      for (let j = 0; j < 4; j++) { const a = j * 1.7 + i, l = h * (0.3 + rnd() * 0.5); put(piano, new THREE.CapsuleGeometry(0.004, l, 3, 6), wax, x + Math.cos(a) * 0.022, TOP + h - l / 2, z + Math.sin(a) * 0.022) }
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb9f2').multiplyScalar(1.3), toneMapped: false }))
      f.position.set(x, TOP + h + 0.022, z); f.scale.set(1, 2.4, 1); piano.add(f); flames.push(f)
    })
    const p = new THREE.PointLight('#ff86e4', 0, 2.6, 1.8); p.position.set(0.58, TOP + 0.32, 0.36); piano.add(p); candle.push(p)
  }

  // ---------- the clearing it stands in, one light, dust ----------
  const place = createRoadside(dead, rnd); scene.add(place.root)
  const LAMP = new THREE.Vector3(0.9, 5.6, 0.7)
  const spot = new THREE.SpotLight(pick('#ffe2b4', '#c9a8ff'), 0, 14, 0.5, 0.9, 1.4)
  spot.position.copy(LAMP); spot.target.position.set(0, 0, 0.05); spot.castShadow = true
  spot.shadow.mapSize.set(2048, 2048); spot.shadow.radius = 4; spot.shadow.bias = -0.0002; spot.shadow.normalBias = 0.012; spot.shadow.camera.near = 2; spot.shadow.camera.far = 9
  const back = new THREE.DirectionalLight(pick('#9fb4d8', '#e05fd0'), 0); back.position.set(-4, 3, -5)
  scene.add(spot, spot.target, back)
  const beamU = { uK: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color(pick('#ffdca6', '#b48cff')) } }
  const H = 5.5, beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 1.95, H, 72, 1, true).translate(0, -H / 2, 0), new THREE.ShaderMaterial({
    uniforms: beamU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // the page shows through: colour may not exceed alpha
    vertexShader: 'varying vec3 vN, vV; varying float vY; varying float vA; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; vY = -position.y / 5.5; vA = atan(position.z, position.x); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform float uK, uT; uniform vec3 uC; varying vec3 vN, vV; varying float vY; varying float vA; void main(){ float e = abs(dot(normalize(vN), normalize(vV))); float rays = 0.8 + 0.2 * sin(vA * 13.0 + uT * 0.15) * sin(vA * 7.0 - uT * 0.1); float k = pow(e, 2.6) * rays * mix(0.4, 0.085, sqrt(vY)) * smoothstep(1.0, 0.7, vY) * smoothstep(0.0, 0.05, vY); k *= uK; gl_FragColor = vec4(uC * k, k); }',
  }))
  beam.position.copy(LAMP); beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 0.05).sub(LAMP).normalize()); beam.renderOrder = 5; scene.add(beam)
  const N = 170, motes = new Float32Array(N * 3), way = Array.from({ length: N }, () => [rnd() * 6.28, rnd(), Math.sqrt(rnd()), 0.3 + rnd() * 0.7])
  const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(motes, 3))
  const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ color: pick('#ffe7c2', '#dcb8ff'), size: 0.016, map: paint(32, 32, (x) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32) }), transparent: true, opacity: 0, depthWrite: false })); dust.frustumCulled = false; dust.renderOrder = 6; scene.add(dust)

  // ---------- per frame ----------
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), ray = new THREE.Raycaster(), v2 = new THREE.Vector2()
  let w0 = 0, h0 = 0, open = -1, lean = 0, nod = 0
  return {
    dead,
    // light 0..1, lid 0..1, deep: 1 so close to one black key that it is all there is .. 0,
    // near: 1 the keyboard .. 0 the whole clearing, out: 0 .. 1 the whole rock; px/py: the cursor, -1..1
    draw(t, dt, { light, lift, deep, near, out }, px, py) {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (!w || !h) return
      if (w !== w0 || h !== h0) { w0 = w; h0 = h; gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(w, h, false); cam.aspect = w / h }
      const e = 1 - Math.pow(0.05, dt); lean += (px - lean) * e; nod += (py - nod) * e
      const n = near * near * (3 - 2 * near), wide = w / h, tan = Math.tan(THREE.MathUtils.degToRad(15))
      // the whole stage, then over the player's shoulder; a phone only sees the middle octaves
      const d0 = Math.max(6.6, 2.75 / (2 * tan * wide)), d1 = wide < 1 ? 1.45 : Math.max(1.35, 1.62 / (2 * tan * wide))
      let yaw = lerp(0.62 + lean * 0.1, lean * 0.05, n), pitch = lerp(0.2 + nod * 0.04, 0.72 + nod * 0.03, n), d = Math.exp(lerp(Math.log(d0), Math.log(d1), n))
      const o = out * out * (3 - 2 * out)
      A.set(lerp(-0.05, 0, n), lerp(wide < 1 ? 1.02 : 0.92, 0.78, n), lerp(0, 0.5, n))
      if (o > 0) { // the whole rock, adrift
        const d2 = Math.max(24, 11 / (2 * tan * wide))
        yaw = lerp(yaw, 0.3 + lean * 0.12, o); pitch = lerp(pitch, 0.25 + nod * 0.04, o); d = Math.exp(lerp(Math.log(d), Math.log(d2), o))
        A.lerp(B.set(0.15, -place.DEEP * 0.36, 0), clamp((d - d0) / (d2 - d0), 0, 1)); A.y += Math.sin(t * 0.7) * 0.14 * o
      }
      if (deep > 0) { // the page's darkness is the top of this key
        const from = 0.004, k = Math.pow(deep, 1.3), full = d
        d = Math.exp(lerp(Math.log(full), Math.log(from), k)); pitch = lerp(pitch, 1.05, Math.min(1, k * 1.5)); yaw *= 1 - k
        A.lerp(B.set(keys[DARK].x, KEY_Y + 0.032, BACK + 0.055).applyMatrix4(piano.matrixWorld), (full - d) / (full - from))
      }
      const flatBlack = smoothstep(deep, 0.1, 0.55); M.ebony.roughness = lerp(0.3, 1, flatBlack); M.ebony.specularIntensity = 1 - flatBlack; M.ebony.color.setScalar(1 - flatBlack * 0.6) // no shine on it from this close
      cam.near = clamp(d * 0.2, 0.0008, 0.1)
      cam.position.set(A.x + Math.sin(yaw) * Math.cos(pitch) * d, A.y + Math.sin(pitch) * d, A.z + Math.cos(yaw) * Math.cos(pitch) * d)
      cam.lookAt(A)
      if (wide > 1.2) cam.setViewOffset(w, h, -w * 0.1 * (1 - n) * (1 - o), 0, w, h); else cam.clearViewOffset()
      cam.updateProjectionMatrix(); cam.updateMatrixWorld()

      const flick = dead ? 0.82 + 0.18 * Math.sin(t * 2.1) * Math.sin(t * 3.7) - (Math.sin(t * 0.9) > 0.965 ? 0.55 : 0) : 1
      const k = light * flick
      spot.intensity = pick(120, 105) * k * (1 - o * 0.6); back.intensity = pick(0.5, 0.9) * light; scene.environmentIntensity = pick(0.9, 0.8) * (0.06 + 0.94 * k)
      beamU.uK.value = k * 0.6 * (1 - n * 0.6) * (1 - o); beamU.uT.value = t
      strings.material.opacity = 0.65 * k; dust.material.opacity = 0.8 * k * (1 - n * 0.85) * (1 - o)
      way.forEach(([a, y, r, s], i) => { const q = (y + t * 0.006 * s * (dead ? -1 : 1) + 10) % 1, R = (0.1 + (1 - q) * 1.5) * r, b = a + t * 0.03 * s; motes[i * 3] = LAMP.x * q * 0.65 + Math.cos(b) * R; motes[i * 3 + 1] = q * 3.6 + Math.sin(t * 0.4 * s + a) * 0.03; motes[i * 3 + 2] = 0.05 + q * 0.4 + Math.sin(b) * R })
      dustG.attributes.position.needsUpdate = true
      flames.forEach((f, i) => { f.scale.y = 2.4 + Math.sin(t * 9 + i * 2) * 0.35; f.visible = light > 0.05 }); candle.forEach((p) => { p.intensity = light * (0.55 + 0.1 * Math.sin(t * 11) * Math.sin(t * 7.3)) })

      if (Math.abs(lift - open) > 0.0005) {
        open = lift
        const a = lift * pick(0.66, 0.5); lid.rotation.z = a
        A.set(0.7, TOP - 0.01, -0.02); B.set(-0.76 + Math.cos(a) * 1.18, TOP + Math.sin(a) * 1.18, -0.02); C.subVectors(B, A)
        stick.visible = a > 0.12; stick.position.copy(A).addScaledVector(C, 0.5); stick.scale.y = C.length(); stick.quaternion.setFromUnitVectors(Y, C.normalize())
        follow.forEach((f) => f(a))
        gl.shadowMap.needsUpdate = true
      }
      keys.forEach((q, i) => {
        const want = q.v > 0 ? 1 : 0; q.v = Math.max(0, q.v - dt)
        if (q.down !== want) { q.down += (want - q.down) * Math.min(1, dt * (want ? 45 : 14)); if (Math.abs(q.down - want) < 0.01) q.down = want; setKey(q) }
        if (q.hit > 0) { q.hit = q.hit < 0.01 ? 0 : q.hit * Math.pow(0.12, dt); setTint(q, i) }
      })
      if (place.draw(t, dt, k * 0.75 + light * 0.25, near, o)) gl.shadowMap.needsUpdate = true
      gl.render(scene, cam)
    },
    // which key is under the cursor, if any
    pick(px, py) {
      ray.setFromCamera(v2.set(px, py), cam)
      const hit = ray.intersectObjects([whites, blacks], false)[0]
      return hit ? hit.object.userData.list[hit.instanceId] : null
    },
    press(midi, hold = 0.18) { const k = keys[midi - LOW]; if (!k) return null; k.v = hold; k.hit = 1; place.note(k.x); return k },
    // where a key's front edge is on the canvas, in px
    where(k) { A.set(k.x, KEY_Y + 0.03, BACK + (k.black ? 0.09 : 0.14)).applyMatrix4(piano.matrixWorld).project(cam); return [(A.x * 0.5 + 0.5) * w0, (0.5 - A.y * 0.5) * h0] },
    compile: () => gl.compileAsync(scene, cam),
    dispose() {
      scene.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) { m.map?.dispose(); m.dispose() } if (o.isInstancedMesh) o.dispose() })
      place.dispose(); env.dispose(); gl.dispose(); gl.forceContextLoss()
    },
  }
}
