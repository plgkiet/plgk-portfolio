import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { buildWorldTree } from '../worldtree.js'
import { rng } from '../haunted.js'
import { projects } from '../data/projects.js'
import { state } from '../state.js'

/*
  The living theme's side of the Grove: a great tree that comes into leaf, then blossom, then bears a glowing little
  world for every project (click one to open it), with a thread of light winding round it. BloomStand stands on the globe, BloomSky stays in the sky.
  `stage.live`: 0 .. 1, how much of the stage this tree has (Grove.jsx).
*/
const { smoothstep, clamp } = THREE.MathUtils
const bayer = 'float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }\nfloat bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }\nfloat bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }\n'
const u = { uG: { value: 0 }, uF: { value: 0 }, uTime: { value: 0 } }
const pars = 'attribute vec3 aC; attribute float aB; uniform float uG; uniform float uF; uniform float uTime;\n'
const sway = 'vec3(sin(uTime * 0.8 + aC.x * 1.3 + aC.y), 0.35 * sin(uTime * 1.1 + aC.z * 2.0), cos(uTime * 0.65 + aC.z * 1.2)) * 0.045 * aB * aB'
const born = 'smoothstep(0.0, 0.16, uG * 1.16 - aB)'
const pop = 'float e = clamp((uG * 1.3 - aB - 0.06) / 0.2, 0.0, 1.0); float gk = 1.0 + 2.4 * pow(e - 1.0, 3.0) + 1.4 * pow(e - 1.0, 2.0);' // a tuft springs open
const INK = 'void main(){ gl_FragColor = vec4(0.055, 0.05, 0.04, 1.0); }'
const paint = 'varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.0); }'

function materials() {
  const grad = new THREE.DataTexture(new Uint8Array([95, 165, 255]), 3, 1, THREE.RedFormat)
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true
  const bark = new THREE.MeshToonMaterial({ gradientMap: grad })
  bark.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = pars + 'varying vec3 vP; varying vec3 vD; varying float vN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `float gk = ${born}; vec3 transformed = aC + (position - aC) * gk + ${sway}; vP = position; vD = position - aC; vN = normal.y;`)
    // long grain, sun on the right-hand side, moss where the roots face up
    sh.fragmentShader = 'varying vec3 vP; varying vec3 vD; varying float vN;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      float grain = sin(atan(vD.z, vD.x) * 5.0 + vP.y * 4.0 + sin(vP.x * 7.0 + vP.z * 5.0) * 1.2);
      vec3 wood = mix(vec3(0.42, 0.24, 0.12), vec3(0.24, 0.12, 0.065), step(0.45, grain));
      wood = mix(wood, vec3(0.80, 0.52, 0.24), step(0.62, normalize(vD).x + 0.18 * grain) * step(0.25, vP.y));
      diffuseColor.rgb = mix(wood, vec3(0.24, 0.35, 0.13), step(0.62, vN + 0.2 * sin(vP.x * 11.0) * sin(vP.z * 9.0)) * step(vP.y, 0.16));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * 0.14;')
  }
  const flat = (inst) => new THREE.ShaderMaterial({
    uniforms: u, side: inst ? THREE.DoubleSide : THREE.FrontSide, fragmentShader: paint,
    vertexShader: (inst ? 'attribute vec4 aM0; attribute vec4 aM1; attribute vec4 aM2; attribute vec4 aM3; attribute float aS;\n#define aC aM3.xyz\n' + pars.replace('attribute vec3 aC; ', '') : pars) + `
      attribute vec3 aG; attribute vec3 aF; attribute float aW; varying vec3 vCol;
      void main(){ ${pop}
        float f = smoothstep(0.0, 0.3, uF * 1.3 - aW);
        vCol = mix(aG, aF, f)${inst ? ' * aS' : ''};
        vec3 p = ${inst ? 'aC + (mat4(aM0, aM1, aM2, aM3) * vec4(position, 0.0)).xyz * gk * (0.8 + 0.2 * f + 0.35 * sin(f * 3.1416))' : 'aC + (position - aC) * gk'};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + ${sway}, 1.0); }`,
  })
  return {
    grad, bark, inner: flat(false), blossom: flat(true),
    barkLine: new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, fragmentShader: INK,
      vertexShader: pars + `void main(){ float gk = ${born}; gl_Position = projectionMatrix * modelViewMatrix * vec4(aC + (position - aC + normal * 0.016) * gk + ${sway}, 1.0); }` }),
  }
}

// ---------- the fruit: lamps with a map on them; under the pointer they take their project's colour ----------
const fruitFS = /* glsl */ `
varying vec3 vN; varying vec3 vP; uniform vec3 uTint; uniform float uHot;
void main(){
  float rim = 1.0 - clamp(vN.z, 0.0, 1.0), land = step(0.15, sin(vP.x * 3.4 + 1.0) + sin(vP.y * 4.1) + sin(vP.z * 3.7 + 2.0));
  vec3 c = mix(vec3(1.0, 0.95, 0.70), vec3(0.97, 0.66, 0.20), smoothstep(0.1, 0.95, rim));
  c = mix(c, c * vec3(0.98, 0.84, 0.58), land * 0.8);
  c = mix(c, uTint * (1.15 - 0.6 * rim) + 0.12 - 0.2 * land * uTint, uHot);
  gl_FragColor = vec4(c, 1.0);
}`
function lamps() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,205,110,.75)'); g.addColorStop(0.35, 'rgba(255,180,80,.28)'); g.addColorStop(1, 'rgba(255,160,60,0)')
  x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  const map = new THREE.CanvasTexture(cv)
  return {
    map, ball: new THREE.IcosahedronGeometry(1, 3), cap: new THREE.CylinderGeometry(0.16, 0.34, 0.2, 6).translate(0, 1.02, 0),
    skins: projects.map((p) => new THREE.ShaderMaterial({ fragmentShader: fruitFS, uniforms: { uTint: { value: new THREE.Color(p.accent).convertLinearToSRGB() }, uHot: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' })),
    halo: new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    stem: new THREE.CylinderGeometry(0.01, 0.014, 1, 5).translate(0, -0.5, 0), stemMat: new THREE.MeshBasicMaterial({ color: '#4a3018' }),
  }
}

// a thread of light that comes round the tree twice
function thread() {
  const pts = Array.from({ length: 60 }, (_, i) => { const t = i / 59, a = 0.9 - t * 10.2, q = 2.75 - t * 1.15 + Math.sin(t * 9) * 0.12; return new THREE.Vector3(Math.cos(a) * q * 1.05, 3.5 - t * 3.25 + Math.cos(a - 0.4) * 0.62 * (1 - t), Math.sin(a) * q * 0.9) })
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 320, 0.022, 5)
}
const threadMat = () => new THREE.ShaderMaterial({
  uniforms: { uK: { value: 0 }, uTime: u.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'varying float vT; uniform float uK; void main(){ vT = uv.x; float w = smoothstep(0.0, 0.25, vT) * smoothstep(0.0, 0.12, uK * 1.12 - vT); gl_Position = projectionMatrix * modelViewMatrix * vec4(position - normal * 0.022 * (1.0 - w), 1.0); }',
  fragmentShader: 'varying float vT; uniform float uK; uniform float uTime; void main(){ if (vT > uK * 1.12) discard; float run = pow(0.5 + 0.5 * cos((vT * 2.0 - uTime * 0.16) * 6.2832), 8.0); gl_FragColor = vec4(mix(vec3(0.96, 0.78, 0.50), vec3(1.0, 0.96, 0.84), run) * (0.55 + 0.45 * run), 1.0); }',
})

export function BloomStand({ stage }) {
  const root = useRef(), fruit = useRef([]), hot = useRef(-1), size1 = useRef(projects.map(() => 1))
  const tree = useMemo(() => buildWorldTree(projects.length), [])
  const M = useMemo(materials, [])
  const F = useMemo(lamps, []), L = useMemo(() => ({ geo: thread(), mat: threadMat() }), [])
  const { camera, gl } = useThree()
  useEffect(() => {
    const cv = gl.domElement, v = new THREE.Vector3()
    // which planet is under this point of the screen
    const pick = (e) => {
      if (!root.current?.visible || !state.grove || state.grove.a < 0.8 || e.target.closest?.('a, button')) return -1
      const b = cv.getBoundingClientRect()
      let best = -1, near = Infinity
      fruit.current.forEach((o, i) => {
        if (!o || !o.visible) return
        const ball = o.children[1]; ball.getWorldPosition(v)
        const far = v.distanceTo(camera.position), px = (ball.scale.x / (far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * b.height / 2
        v.project(camera)
        const d = Math.hypot(((v.x + 1) / 2) * b.width + b.left - e.clientX, ((1 - v.y) / 2) * b.height + b.top - e.clientY)
        if (d < Math.max(px * 1.25, 18) && d < near) { near = d; best = i }
      })
      return best
    }
    const show = (i) => { if (i === hot.current) return; hot.current = i; state.fruit = i; document.body.style.cursor = i >= 0 ? 'pointer' : '' }
    const move = (e) => show(pick(e))
    const click = (e) => { const i = pick(e); if (i >= 0) dispatchEvent(new CustomEvent('plgk:open', { detail: projects[i].id })) }
    addEventListener('pointermove', move); addEventListener('click', click)
    return () => { removeEventListener('pointermove', move); removeEventListener('click', click); show(-1) }
  }, [camera, gl])
  useEffect(() => () => {
    tree.bark.dispose(); tree.inner.dispose(); tree.blossom.dispose(); L.geo.dispose(); L.mat.dispose(); Object.values(M).forEach((m) => m.dispose())
    F.skins.forEach((m) => m.dispose()); Object.values(F).forEach((x) => x.dispose?.())
  }, [tree, M, F, L])

  useFrame(({ clock }) => {
    const g = state.grove, a = g ? g.a : 0, p = g ? g.p : 0, t = clock.elapsedTime
    root.current.visible = stage.live > 0.001 || !state.boot
    if (!root.current.visible) return
    const on = smoothstep(a, 0.3, 0.95) * stage.live
    u.uG.value = clamp((p - 0.04) / 0.5, 0, 1) * on
    u.uF.value = smoothstep(p, 0.5, 0.74) * on
    u.uTime.value = t
    L.mat.uniforms.uK.value = smoothstep(p, 0.6, 0.88) * on
    fruit.current.forEach((o, i) => {
      if (!o) return
      const e = clamp((p - 0.72 - i * 0.012) / 0.1, 0, 1) * on, s = e * e * (3 - 2 * e), h = tree.hangs[i]
      o.visible = s > 0.01
      o.rotation.set(Math.sin(t * 0.9 + i * 1.7) * 0.07, 0, Math.sin(t * 0.7 + i * 2.3) * 0.09)
      const k = (size1.current[i] += ((hot.current === i ? 1.4 : 1) - size1.current[i]) * 0.15)
      o.children[0].scale.set(1, h.len * s || 1e-4, 1)
      const ball = o.children[1]
      ball.position.y = -h.len * s - h.r * s * k * 0.95
      ball.scale.setScalar(h.r * s * k || 1e-4)
      ball.children[0].rotation.y = t * 0.35 + i
      F.skins[i].uniforms.uHot.value = clamp((k - 1) / 0.4, 0, 1)
    })
  })
  return (
    <group ref={root}>
      <mesh geometry={tree.bark} material={M.barkLine} frustumCulled={false} />
      <mesh geometry={tree.bark} material={M.bark} frustumCulled={false} />
      <mesh geometry={tree.inner} material={M.inner} frustumCulled={false} />
      <mesh geometry={tree.blossom} material={M.blossom} frustumCulled={false} />
      <mesh geometry={L.geo} material={L.mat} frustumCulled={false} renderOrder={2} />
      {tree.hangs.map((h, i) => (
        <group key={i} ref={(el) => (fruit.current[i] = el)} position={h.p}>
          <mesh geometry={F.stem} material={F.stemMat} />
          <group>
            <mesh geometry={F.ball} material={F.skins[i]} />
            <mesh geometry={F.cap} material={F.stemMat} />
            <sprite material={F.halo} scale={5} renderOrder={1} />
          </group>
        </group>
      ))}
    </group>
  )
}

// ---------- the sun: still a record if you look closely, burning through its grooves ----------
const sunVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const sunFS = bayer + /* glsl */ `
varying vec2 vUv; uniform float uTime; uniform float uO;
void main(){
  vec2 d = (vUv - 0.5) * 2.0; float r = length(d), a = atan(d.y, d.x), th = bayer8(gl_FragCoord.xy / 2.0), w = fwidth(r);
  if (r > 0.99) discard;
  float body = 1.0 - smoothstep(0.55 - w, 0.55, r);
  // light spilling off the edge, in dots and faint rings
  float h = pow(1.0 - smoothstep(0.5, 1.0, r), 2.2) * 0.62 * (0.8 + 0.2 * cos(r * 90.0));
  float dots = step(th + 0.015, h);
  float s = pow(abs(cos(a - uTime * 0.16)), 9.0) + 0.5 * pow(abs(cos(a + 1.2 - uTime * 0.16)), 18.0);
  vec3 col = mix(vec3(1.0, 0.86, 0.55), vec3(0.88, 0.70, 0.62), smoothstep(0.2, 0.55, r));
  col = mix(col, vec3(1.0, 0.93, 0.78), s * 0.35);
  col *= 1.0 - 0.08 * smoothstep(0.35, 0.65, abs(fract(r * 30.0) - 0.5) * 2.0) * step(0.21, r);
  col = mix(col, vec3(1.0, 0.97, 0.82), 1.0 - smoothstep(0.14, 0.27, r));
  float glow = pow(1.0 - smoothstep(0.4, 1.0, r), 2.0) * 0.25;
  gl_FragColor = vec4(mix(vec3(0.96, 0.80, 0.60), col, body), max(max(glow, dots * 0.8), body) * uO);
}`
const wing = (() => {
  const s = new THREE.Shape(); s.moveTo(0, 0.05); s.quadraticCurveTo(0.16, 0.16, 0.42, 0.03); s.quadraticCurveTo(0.2, 0.03, 0, -0.05)
  return new THREE.ShapeGeometry(s)
})()
const BIRD = new THREE.MeshBasicMaterial({ color: '#efe4cf', side: THREE.DoubleSide })
const PETALS = 110

export function BloomSky({ stage }) {
  const root = useRef(), sun = useRef(), birds = useRef([]), petals = useRef()
  const mat = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uO: { value: 0 } }, vertexShader: sunVS, fragmentShader: sunFS, transparent: true, depthWrite: false }), [])
  const P = useMemo(() => {
    const s = new THREE.Shape(); s.moveTo(0, -0.05); s.quadraticCurveTo(0.05, 0, 0, 0.055); s.quadraticCurveTo(-0.05, 0, 0, -0.05)
    const rand = rng(4), m = new THREE.InstancedMesh(new THREE.ShapeGeometry(s, 4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PETALS), c = new THREE.Color()
    m.frustumCulled = false
    const seeds = Array.from({ length: PETALS }, (_, i) => { m.setColorAt(i, c.set(['#f3a9c6', '#ffe3e0', '#d98fc0'][i % 3])); return { a: rand() * 6.28, r: 0.6 + Math.sqrt(rand()) * 2.7, f: rand(), v: 0.05 + rand() * 0.05, w: rand() * 6 } })
    return { m, seeds, o: new THREE.Object3D() }
  }, [])
  useEffect(() => () => { mat.dispose(); P.m.geometry.dispose(); P.m.material.dispose(); P.m.dispose() }, [mat, P])
  useFrame(({ clock, camera, size }) => {
    const g = state.grove, a = g ? g.a : 0, p = g ? g.p : 0, t = clock.elapsedTime
    root.current.visible = stage.live > 0.001 || !state.boot
    if (!root.current.visible) return
    sun.current.quaternion.copy(camera.quaternion)
    mat.uniforms.uTime.value = t
    mat.uniforms.uO.value = (1 - state.dead) * smoothstep(a, 0.6, 1) * smoothstep(p, 0, 0.16) * stage.live
    sun.current.position.set(size.width < size.height ? 1.9 : 3.2, -1.2 + 2.1 * smoothstep(p, 0, 0.7), -5)
    const on = smoothstep(a, 0.3, 0.95) * stage.live
    birds.current.forEach((b, i) => {
      if (!b) return
      const w = t * (0.22 + i * 0.03) + i * 1.9, r = 3.4 + (i % 3) * 0.6
      b.position.set(Math.cos(w) * r, 2.7 + i * 0.3 + Math.sin(w * 2) * 0.3, Math.sin(w) * r * 0.7)
      b.quaternion.copy(camera.quaternion)
      const f = Math.sin(t * 6 + i * 2) * 0.8
      b.children[0].rotation.y = f; b.children[1].rotation.y = Math.PI - f
      b.scale.setScalar(smoothstep(p, 0.3, 0.5) * on * (0.55 + (i % 2) * 0.25) || 1e-4)
    })
    const fall = smoothstep(p, 0.6, 0.76) * on
    P.m.visible = fall > 0.01
    if (P.m.visible) {
      P.seeds.forEach((s, i) => {
        const k = (s.f + t * s.v) % 1, y = 3.9 - k * 4.6, drift = k * 1.3
        P.o.position.set(Math.cos(s.a) * s.r + Math.sin(t * 0.7 + s.w) * 0.25 - drift, y, Math.sin(s.a) * s.r + Math.cos(t * 0.5 + s.w) * 0.2)
        P.o.rotation.set(t * 1.3 + s.w, t * 0.9 + s.a, s.w)
        P.o.scale.setScalar(Math.min(1, k * 12, (1 - k) * 8) * fall * 1.5 || 1e-4)
        P.o.updateMatrix(); P.m.setMatrixAt(i, P.o.matrix)
      })
      P.m.instanceMatrix.needsUpdate = true
    }
  })
  return (
    <group ref={root}>
      <mesh ref={sun} renderOrder={-1} material={mat}><planeGeometry args={[6.4, 6.4]} /></mesh>
      {[0, 1, 2, 3].map((i) => <group key={i} ref={(el) => (birds.current[i] = el)}><mesh geometry={wing} material={BIRD} /><mesh geometry={wing} material={BIRD} /></group>)}
      <primitive ref={petals} object={P.m} />
    </group>
  )
}
