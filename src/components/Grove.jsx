import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { bigTree, TRUNK, trunkRadius } from '../haunted.js'
import { state } from '../state.js'
import { projects } from '../data/projects.js'
import { BloomStand, BloomSky } from './Bloom.jsx'

/*
  A great tree grows out of the top of the globe as you scroll: haunted in the dead theme (here), in flower and
  bearing planets in the living one (Bloom.jsx). Change theme and one sinks back before the other comes up.
  Grove is the DOM side (a tall section with a pinned stage), GroveTree the 3D side, drawn in the planet's scene.
  They talk through state.grove = { a: how much the scene has taken over, p: how far through it we are }.
*/

const { smoothstep, clamp } = THREE.MathUtils
const GLOBE = 3
const stage = { kind: state.theme, s: 1, live: 0, dead: 0 } // which tree has the stage, and how much of it

const bayer = /* glsl */ `
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }
`

const grow = { uG: { value: 0 }, uTime: { value: 0 } }
const growPars = 'attribute vec3 aC; attribute float aB; uniform float uG; uniform float uTime;\n'
const growFn = /* glsl */ `
  float gk = smoothstep(0.0, 0.16, uG * 1.16 - aB);
  vec3 sway = vec3(sin(uTime * 0.9 + aB * 7.0 + aC.y), 0.0, cos(uTime * 0.7 + aB * 6.0 + aC.x)) * 0.05 * aB * aB;`

function treeMaterials() {
  const grad = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat)
  grad.minFilter = grad.magFilter = THREE.NearestFilter
  grad.needsUpdate = true
  const bark = new THREE.MeshToonMaterial({ color: '#a5529f', gradientMap: grad })
  bark.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, grow)
    sh.vertexShader = growPars + 'varying vec3 vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', growFn + '\n  vec3 transformed = aC + (position - aC) * gk + sway; vP = position;')
    // the shade side breaks up into ordered dots, and the foot fades into the ash it came from
    sh.fragmentShader = 'varying vec3 vP;\n' + bayer + sh.fragmentShader.replace('#include <dithering_fragment>', /* glsl */ `#include <dithering_fragment>
      float lm = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
      float th = bayer8(gl_FragCoord.xy / 2.0);
      gl_FragColor.rgb *= mix(0.62, 1.0, step(th, smoothstep(0.12, 0.42, lm)));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.13, 0.09, 0.15), 0.75 * step(th, 1.0 - smoothstep(-0.35, 0.55, vP.y)));`)
  }
  const line = new THREE.ShaderMaterial({
    uniforms: grow, side: THREE.BackSide,
    vertexShader: growPars + `void main(){ ${growFn}
      gl_Position = projectionMatrix * modelViewMatrix * vec4(aC + (position - aC + normal * 0.022) * gk + sway, 1.0); }`,
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.055, 0.035, 0.065, 1.0); }',
  })
  return { bark, line, grad }
}

// ---------- the face: flat cut-outs laid on the front of the trunk ----------
function faceGeometry() {
  const curve = new THREE.CatmullRomCurve3(TRUNK).getPoints(80)
  const mid = (y) => curve.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a))
  const draw = (pts) => {
    const s = new THREE.Shape()
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
    return s
  }
  const eye = [[0.05, 0.98], [0.1, 0.93], [0.17, 0.95], [0.22, 1.03], [0.25, 1.15], [0.17, 1.08], [0.09, 1.04]]
  const mouth = [[-0.18, 0.72], [-0.12, 0.67], [-0.09, 0.71], [-0.05, 0.62], [-0.01, 0.68], [0.04, 0.6], [0.08, 0.7], [0.13, 0.66], [0.19, 0.74],
    [0.17, 0.52], [0.11, 0.36], [0.07, 0.43], [0.02, 0.27], [-0.03, 0.38], [-0.08, 0.31], [-0.13, 0.46], [-0.17, 0.56]]
  const nose = [[0, 0.9], [0.05, 0.79], [0.01, 0.81], [-0.05, 0.79]]
  const g = new THREE.ShapeGeometry([draw(eye), draw(eye.map(([x, y]) => [-x, y]).reverse()), draw(mouth), draw(nose)])
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), c = mid(y), r = trunkRadius(y) * 1.1
    p.setXYZ(i, x + c.x, y, c.z + Math.sqrt(Math.max(0.01, r * r - x * x)) + 0.03)
  }
  return g
}

// ---------- the moon is a compact disc ----------
const discVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const discFS = bayer + /* glsl */ `
varying vec2 vUv; uniform float uTime; uniform float uO;
void main(){
  vec2 d = (vUv - 0.5) * 2.0; float r = length(d), a = atan(d.y, d.x);
  float th = bayer8(gl_FragCoord.xy / 2.0);
  // halo, all dots
  if (r > 0.62) { float h = pow(1.0 - smoothstep(0.62, 1.0, r), 2.4) * 0.42 * uO; if (h < th + 0.02) discard; gl_FragColor = vec4(0.62, 0.33, 0.66, 1.0); return; }
  if (r < 0.085) discard;
  if (uO < th + 0.004) discard;
  // two bright wedges that wheel round, like light on a disc
  float s = pow(abs(cos(a - uTime * 0.22)), 7.0) + 0.55 * pow(abs(cos(a * 1.0 + 1.1 - uTime * 0.22)), 16.0);
  vec3 rain = 0.5 + 0.5 * cos(6.283 * (vec3(0.0, 0.33, 0.6) + r * 1.5 + a * 0.35));
  vec3 base = vec3(0.86, 0.62, 0.85);
  vec3 col = mix(base, vec3(0.97, 0.86, 0.96), step(th, 0.35 + 0.4 * s));
  col = mix(col, mix(vec3(0.72, 0.4, 0.78), rain, 0.45), step(th, s * 0.42) * step(0.24, r));
  col *= 1.0 - 0.1 * step(0.5, fract(r * 34.0)) * step(0.24, r);
  if (r < 0.2) col = mix(vec3(0.42, 0.25, 0.46), col, step(0.185, r) + step(r, 0.1));
  gl_FragColor = vec4(col, 1.0);
}`

const BLACK = new THREE.MeshBasicMaterial({ color: '#1a1122', side: THREE.DoubleSide })
const GLOW = new THREE.MeshBasicMaterial({ color: '#ffb8f4' })

const crow = {
  body: new THREE.ConeGeometry(0.075, 0.34, 6).rotateX(-Math.PI / 2 - 0.55).translate(0, 0.13, -0.04),
  head: new THREE.IcosahedronGeometry(0.066, 1).translate(0, 0.26, 0.1),
  beak: new THREE.ConeGeometry(0.024, 0.12, 4).rotateX(Math.PI / 2 + 0.15).translate(0, 0.25, 0.2),
  eye: new THREE.IcosahedronGeometry(0.015, 0),
}
function Crow({ at, turn, set }) {
  return (
    <group ref={set} position={at} rotation-y={turn} visible={false}>
      {['body', 'head', 'beak'].map((k) => <mesh key={k} geometry={crow[k]} material={BLACK} />)}
      <mesh geometry={crow.eye} material={GLOW} position={[0.055, 0.275, 0.125]} />
      <mesh geometry={crow.eye} material={GLOW} position={[-0.055, 0.275, 0.125]} />
    </group>
  )
}
const wing = (() => {
  const s = new THREE.Shape()
  ;[[0, 0.05], [0.12, 0.13], [0.3, 0.12], [0.46, 0.02], [0.35, 0.02], [0.3, -0.07], [0.2, -0.02], [0.13, -0.11], [0.06, -0.04], [0, -0.09]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  return new THREE.ShapeGeometry(s)
})()

// `stand`: the group World keeps planted on the turning globe; moon and bats stay in the sky
export function GroveTree({ stand }) {
  const root = useRef(), stood = useRef(), sky = useRef(), face = useRef(), moon = useRef(), crows = useRef([]), bats = useRef([])
  const { geo, perches } = useMemo(bigTree, [])
  const mats = useMemo(treeMaterials, [])
  const faceGeo = useMemo(faceGeometry, [])
  const faceMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffb8f4', side: THREE.DoubleSide }), [])
  const discMat = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uO: { value: 0 } }, vertexShader: discVS, fragmentShader: discFS, depthWrite: false }), [])
  const disc = discMat.uniforms
  const sitting = useMemo(() => [perches[2], perches[1], perches[0]].filter(Boolean), [perches])
  const pos = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => () => { geo.dispose(); faceGeo.dispose(); faceMat.dispose(); mats.bark.dispose(); mats.line.dispose(); mats.grad.dispose(); discMat.dispose() }, [geo, faceGeo, faceMat, mats, discMat])

  useFrame(({ clock, camera, size }, dt) => {
    const g = state.grove, a = g ? g.a : 0, t = clock.elapsedTime
    if (a < 0.01) { stage.kind = state.theme; stage.s = 1 }
    else if (stage.kind === state.theme) stage.s = Math.min(1, stage.s + dt / 1.1)
    else if ((stage.s -= dt / 0.7) <= 0) { stage.kind = state.theme; stage.s = 0 }
    const mine = stage.s * stage.s * (3 - 2 * stage.s) * (a > 0.001 ? 1 : 0)
    stage.dead = stage.kind === 'dead' ? mine : 0; stage.live = stage.kind === 'dead' ? 0 : mine
    // drawn once behind the loading dark so nothing has to compile when you scroll here
    root.current.visible = a > 0.001 || !state.boot
    stood.current.visible = sky.current.visible = stage.dead > 0.001 || !state.boot
    if (!root.current.visible || !stood.current.visible) return
    const p = g ? g.p : 0
    const G = clamp((p - 0.06) / 0.72, 0, 1) * smoothstep(a, 0.3, 0.95) * stage.dead // leaving, it sinks back into the ash
    grow.uG.value = G
    grow.uTime.value = disc.uTime.value = t
    // eyes open late, then gutter like a candle
    const wake = smoothstep(G, 0.5, 0.62)
    face.current.visible = wake > 0.01
    face.current.scale.set(1, 1, 1)
    faceMat.color.set('#ffb8f4').multiplyScalar(wake * (0.86 + 0.14 * Math.sin(t * 7) * Math.sin(t * 2.3)))
    moon.current.quaternion.copy(camera.quaternion)
    disc.uO.value = (1 - state.dead) * smoothstep(a, 0.6, 1) * smoothstep(p, 0.0, 0.16) * stage.dead
    moon.current.position.set(size.width < size.height ? 1.9 : 3.2, -1.2 + 2.1 * smoothstep(p, 0, 0.7), -5)
    crows.current.forEach((c, i) => {
      if (!c) return
      const s = smoothstep(G * 1.16, sitting[i].b + 0.14, sitting[i].b + 0.24)
      c.visible = s > 0.01
      c.scale.setScalar(s * (i ? 0.95 : 1.3) || 1e-4)
      c.rotation.x = Math.sin(t * 1.4 + i * 2) * 0.05
      c.position.y = sitting[i].p.y + (1 - s) * 0.8
    })
    bats.current.forEach((b, i) => {
      if (!b) return
      const w = t * (0.35 + i * 0.05) + i * 1.7, r = 3.1 + (i % 3) * 0.7
      pos.set(Math.cos(w) * r, 3.1 + i * 0.35 + Math.sin(w * 2.3) * 0.4, Math.sin(w) * r * 0.7)
      b.position.copy(pos)
      b.quaternion.copy(camera.quaternion)
      const f = Math.sin(t * 13 + i * 2) * 0.9
      b.children[0].rotation.y = f; b.children[1].rotation.y = Math.PI - f
      b.scale.setScalar(smoothstep(G, 0.35, 0.6) * (0.7 + (i % 2) * 0.3) || 1e-4)
    })
  })
  return (
    <group ref={root}><group ref={stand}><BloomStand stage={stage} /><group ref={stood}>
      <mesh geometry={geo} material={mats.line} frustumCulled={false} />
      <mesh geometry={geo} material={mats.bark} frustumCulled={false} />
      <mesh ref={face} geometry={faceGeo} material={faceMat} />
      {sitting.map((q, i) => <Crow key={i} at={q.p} turn={i === 1 ? -0.9 : 0.9} set={(el) => (crows.current[i] = el)} />)}
    </group></group><group position-y={GLOBE + 0.03}><BloomSky stage={stage} /><group ref={sky}>
      <mesh ref={moon} renderOrder={-1} material={discMat}>
        <planeGeometry args={[6.4, 6.4]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <group key={i} ref={(el) => (bats.current[i] = el)}>
          <mesh geometry={wing} material={BAT} /><mesh geometry={wing} material={BAT} />
        </group>
      ))}
    </group></group></group>
  )
}
const BAT = new THREE.MeshBasicMaterial({ color: '#4a6672', side: THREE.DoubleSide })

// ---------- the page side ----------
const VERSES = { dead: [
  [0.04, 'Nothing should live here', 'anymore.'],
  [0.3, 'Yet under the ash, a root remembers', 'rain.'],
  [0.56, 'It climbs. It bends. It opens its', 'eyes.'],
  [0.8, 'Go on, messenger. It only wants a', 'letter.'],
], live: [
  [0.04, 'Someone buried a letter here,', 'once.'],
  [0.3, 'It drank the rain and learned to', 'climb.'],
  [0.56, 'Then every branch broke into', 'bloom.'],
  [0.8, 'And the fruit it bears are little', 'worlds.'],
] }

export function Grove({ theme }) {
  const dead = theme === 'dead', verses = VERSES[dead ? 'dead' : 'live'], note = useRef()
  const sec = useRef(), bar = useRef(), pct = useRef(), lines = useRef([])
  useEffect(() => {
    let raf
    const f = () => {
      const r = sec.current.getBoundingClientRect(), vh = innerHeight
      const p = clamp(-r.top / (r.height - vh), 0, 1)
      // in as the section arrives, out as the next one slides over it
      const a = Math.min(clamp((vh - r.top) / (vh * 0.9), 0, 1), clamp((r.bottom - vh * 0.1) / (vh * 0.8), 0, 1))
      state.grove = a > 0.001 ? { a: a * a * (3 - 2 * a), p } : null
      bar.current.style.transform = `scaleY(${p})`
      pct.current.textContent = String(Math.round(p * 100)).padStart(3, '0')
      let on = -1
      VERSES.live.forEach(([at], i) => { if (p >= at) on = i })
      lines.current.forEach((el, i) => el && el.classList.toggle('is-on', i === on))
      const say = projects[state.fruit]?.title ?? note.current.dataset.say
      if (note.current.textContent !== say) note.current.textContent = say
      raf = requestAnimationFrame(f)
    }
    f()
    return () => { cancelAnimationFrame(raf); state.grove = null }
  }, [])
  return (
    <section className="grove" ref={sec} aria-label={dead ? 'The haunted tree' : 'The world tree'}>
      <div className="grove__stage">
        <div className="grove__grid" aria-hidden><i /><i /><i /></div>
        <b className="grove__name" aria-hidden>{dead ? 'Rootbound' : 'Worldtree'}</b>
        <span className="grove__tag mono">[ + {dead ? 'Dead' : 'Living'} world ]<br /><span ref={note} data-say={dead ? 'Something still grows' : 'Every fruit is a world'} /></span>
        <div className="grove__verse">
          {verses.map(([, line, word], i) => <p key={i} ref={(el) => (lines.current[i] = el)}>{line} <em>{word}</em></p>)}
        </div>
        <div className="grove__meter mono" aria-hidden>
          <span>Growth</span><i><b ref={bar} /></i><span ref={pct}>000</span>
        </div>
      </div>
    </section>
  )
}
