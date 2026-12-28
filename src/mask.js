import * as THREE from 'three'

/*
  The mask at the end of the road: the lower half of a face in glazed porcelain, broken off under the eyes.
  Liquid gold wells up along the break and runs down the cheeks, while the jaw melts, pulling strands and
  letting drops go. It wears the page's colours: cream and gold, or violet and lava in the dead world.
  The face is a height field over the plane (x -1..1, y chin -1.4 .. the break near 0); the liquid is worked out
  per pixel on top of it, so it can flow. Everything is driven by one number, g, from the scroll.
*/

const { smoothstep, clamp, lerp } = THREE.MathUtils
const gauss = (d) => Math.exp(-d * d)
const bump = (x, y, cx, cy, rx, ry) => gauss(Math.hypot((x - cx) / rx, (y - cy) / ry))

// ---------- the sculpt ----------
const MOUTH = -0.78, LIP = 0.3
function height(x0, y) {
  const x = Math.abs(x0)
  let z = 0.95 * Math.sqrt(Math.max(0.03, 1 - (x / 1.12) ** 2 - ((y + 0.02) / 1.75) ** 2))
  z += 0.09 * bump(x, y, 0.58, -0.24, 0.26, 0.2) // cheekbone
  z -= 0.05 * bump(x, y, 0.62, -0.7, 0.24, 0.28) // hollow under it
  // nose: ridge, tip, wings
  const k = smoothstep(-y, -0.35, 0.38)
  z += lerp(0.06, 0.29, k) * gauss(x / lerp(0.095, 0.12, k)) * smoothstep(y, -0.58, -0.37) * smoothstep(0.75 - y, 0, 0.4)
  z += 0.06 * bump(x, y, 0, -0.38, 0.1, 0.1)
  z += 0.105 * bump(x, y, 0.13, -0.43, 0.075, 0.08)
  // mouth: closed, only a change in the light, never a colour
  z += 0.09 * bump(x, y, 0, MOUTH, 0.32, 0.22)
  const s = Math.max(0, 1 - (x / LIP) ** 2), line = MOUTH - 0.012 * gauss(x / 0.07), full = s * s * (1.6 - 0.6 * s), curve = 0.6 + 0.4 * s
  z += 0.036 * full * gauss((y - line - 0.05 * curve) / (0.045 * curve)) + 0.05 * full * gauss((y - line + 0.068 * curve) / (0.058 * curve))
  z -= 0.034 * gauss((y - line) / 0.02) * s
  z -= 0.035 * bump(x, y, 0, -1.0, 0.2, 0.07)
  z += 0.1 * bump(x, y, 0, -1.2, 0.27, 0.17) // chin
  return z
}
// height and its slope both ways, baked once
const BOX = { x: -1.5, y: -1.6, w: 3 }
function bake() {
  const N = 512, H = new Float64Array(N * N), out = new Uint16Array(N * N * 4), d = BOX.w / (N - 1), half = THREE.DataUtils.toHalfFloat
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = height(BOX.x + i * d, BOX.y + j * d)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const q = j * N + i, a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), c = Math.max(0, j - 1), e = Math.min(N - 1, j + 1)
    out[q * 4] = half(H[q])
    out[q * 4 + 1] = half((H[j * N + b] - H[j * N + a]) / ((b - a) * d))
    out[q * 4 + 2] = half((H[e * N + i] - H[c * N + i]) / ((e - c) * d))
  }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.HalfFloatType)
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true
  return t
}

// ---------- the liquid ----------
// the break, left to right: it climbs from one temple to the other, with one bare shard at the nose
const BREAK = [[-1.2, 0.1], [-0.9, 0.02], [-0.76, -0.09], [-0.6, 0.03], [-0.42, -0.13], [-0.27, -0.06], [-0.16, 0.06], [-0.08, 0.05], [0.05, 0.27], [0.1, 0.08], [0.2, -0.05], [0.36, 0.0], [0.5, -0.08], [0.68, 0.14], [0.8, 0.08], [0.92, 0.25], [1.2, 0.34]]
// gold runs: [x, length, half width, when it starts]; few and uneven, the left side weeps more
const RUNS = [[-0.42, 0.78, 0.036, 0], [-0.76, 0.36, 0.028, 0.3], [-0.56, 0.17, 0.019, 0.55], [0.5, 0.5, 0.032, 0.15], [0.345, 0.14, 0.018, 0.6], [0.8, 0.24, 0.024, 0.4]]
// strands off the jaw: [x, where they leave the jaw, length, half width]
const STRANDS = [[-0.62, -1.0, 0.24, 0.028], [-0.2, -1.31, 0.6, 0.044], [0.06, -1.35, 0.26, 0.03], [0.4, -1.21, 0.4, 0.036]]
const f = (n) => n.toFixed(4)
const vecs = (list) => list.map((v) => `vec${v.length}(${v.map(f)})`).join(', ')

const liquid = /* glsl */ `
  uniform sampler2D uFace; uniform float uT, uGold, uMelt; uniform vec3 uM;
  const vec2 BR[${BREAK.length}] = vec2[](${vecs(BREAK)});
  const vec4 RU[${RUNS.length}] = vec4[](${vecs(RUNS)});
  const vec4 ST[${STRANDS.length}] = vec4[](${vecs(STRANDS)});
  vec4 face(vec2 p){ return texture2D(uFace, (p - vec2(${f(BOX.x)}, ${f(BOX.y)})) / ${f(BOX.w)}); }
  float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  // the break: x = distance to it, y = height of the edge above this x
  vec2 rimAt(vec2 p){
    float d = 9.0, top = 0.0;
    for (int i = 0; i < ${BREAK.length - 1}; i++) {
      vec2 a = BR[i], e = BR[i + 1] - a, w = p - a; float t = clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
      d = min(d, length(w - e * t));
      if (p.x >= a.x && p.x < BR[i + 1].x) top = a.y + e.y * (p.x - a.x) / e.x;
    }
    return vec2(d, top);
  }
  // one run hanging from (x, y): thin neck, heavy end, never quite straight
  float run(vec2 p, float x, float y, float len, float w, float seed){
    float s = clamp((y - p.y) / max(len, 0.001), 0.0, 1.0);
    float cx = x + sin(p.y * 11.0 + seed * 9.0) * 0.016 + sin(p.y * 5.0 + seed * 4.0) * 0.02 - sin(y * 11.0 + seed * 9.0) * 0.016 - sin(y * 5.0 + seed * 4.0) * 0.02;
    float swell = 0.1 * sin(p.y * 26.0 + uT * 1.1 + seed * 7.0); // the flow moving down inside it
    float r = w * (0.72 + 0.4 * smoothstep(0.55, 1.0, s) + swell) * min(1.0, len * 9.0);
    return length(vec2(p.x - cx, p.y - clamp(p.y, y - len, y))) - r;
  }
  float ease(float t){ t = clamp(t, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
  // < 0 inside the gold
  float gold(vec2 p, vec2 rim){
    float side = smoothstep(0.24, 0.34, abs(p.x)); // none on the nose
    float d = rim.x - mix(-0.03, 0.017 + 0.005 * sin(p.x * 31.0), side * smoothstep(0.0, 0.25, uGold));
    for (int i = 0; i < ${RUNS.length}; i++) {
      vec4 r = RU[i]; float near = p.x - r.x;
      if (abs(near) > 0.16) continue;
      float len = r.y * ease((uGold - 0.12 - r.w * 0.5) / 0.6) * (1.0 + 0.05 * sin(uT * 0.6 + r.x * 8.0));
      len += 0.16 * exp(-(r.x - uM.x) * (r.x - uM.x) * 16.0) * uM.z; // warmth from the cursor: it runs further
      if (len > 0.004) d = smin(d, run(p, r.x, rimAt(vec2(r.x, 0.0)).y, len, r.z, r.x), 0.045);
    }
    return d;
  }
  // < 0 inside the face's outline
  float outline(vec2 p){
    float ry = p.y > 0.25 ? 1.1 : 1.65; vec2 q = vec2(max(abs(p.x), 0.001) / 0.96, max(abs(p.y - 0.25), 0.001) / ry);
    float v = pow(q.x, 1.9) + pow(q.y, 2.4) - 1.0;
    return v / length(vec2(1.9 / 0.96 * pow(q.x, 0.9), 2.4 / ry * pow(q.y, 1.4)));
  }
  float strands(vec2 p){
    float d = 9.0;
    if (p.y > -0.9) return d;
    for (int i = 0; i < ${STRANDS.length}; i++) {
      vec4 s = ST[i]; float seed = s.x * 3.7, cyc = fract(uT * 0.055 + seed * 0.37);
      if (abs(p.x - s.x) > 0.2) continue;
      // it stretches, lets a drop go, and draws back
      float pull = uMelt * (0.72 + 0.28 * smoothstep(0.0, 0.62, cyc) - 0.28 * smoothstep(0.62, 0.8, cyc));
      float len = 0.1 + s.z * pull;
      d = smin(d, run(p, s.x, s.y, len, s.w * 0.85, seed), 0.02);
      float fall = max(0.0, cyc - 0.62) / 0.38, on = step(0.62, cyc) * step(0.6, uMelt);
      float r = s.w * 0.8 * (1.0 - smoothstep(0.55, 1.0, fall)) * on;
      vec2 c = vec2(s.x + sin(seed) * 0.01, s.y - 0.1 - s.z - fall * fall * 1.1);
      if (r > 0.002) d = min(d, length((p - c) * vec2(1.0, 0.8)) - r);
    }
    return d;
  }
  // a rounded shoulder of radius r, given the depth inside an edge
  float shoulder(float inside, float r){ float q = clamp(inside, 0.0, r); return sqrt(q * (2.0 * r - q)); }
  // face and strands without the gold: smooth enough for the vertices to follow
  float body(vec2 p, float z0, float of, float jaw){ return mix(z0, 0.5, smoothstep(-0.05, 0.06, of)) + (shoulder(-jaw, 0.05) - 0.05) * 0.6; }
  // the finished surface at p; z0 is the bare face there. out: sil = outline, au = gold (both < 0 inside)
  float surface(vec2 p, float z0, out float sil, out float au){
    vec2 rim = rimAt(p); float of = outline(p), jaw = smin(of, strands(p), 0.12);
    au = gold(p, rim);
    float cut = p.y > rim.y ? rim.x : -rim.x;
    sil = max(jaw, min(cut, au));
    return body(p, z0, of, jaw) + (shoulder(-cut, 0.014) - 0.014) * step(rim.x, 0.02) + shoulder(-au, 0.03) * 0.95;
  }
`

export function createMask(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  gl.setClearColor(0, 0)
  gl.toneMapping = THREE.ACESFilmicToneMapping
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.5, 60)

  // glaze is mostly what it reflects: a dark studio with a few soft boxes
  const studio = new THREE.Scene(), pm = new THREE.PMREMGenerator(gl)
  const panel = (w, h, x, y, z, k) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide })); o.position.set(x, y, z); o.lookAt(0, 0, 0); studio.add(o) }
  studio.background = new THREE.Color(0.02, 0.02, 0.022)
  panel(1.9, 7, -6.4, 0.8, 1.6, 10); panel(1.0, 6, 6.5, 1.5, 0.2, 13); panel(5, 1.2, 0.5, 6.5, 3.5, 8); panel(3, 0.8, 2, -6, 3, 2.5); panel(0.8, 2.4, 2.2, 3, 7, 3)
  const env = pm.fromScene(studio, 0.025)
  scene.environment = env.texture
  studio.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }); pm.dispose()
  const key = new THREE.DirectionalLight('#fff', 1.2)
  key.position.set(-3, 3, 4); scene.add(key)

  const U = {
    uFace: { value: bake() }, uT: { value: 0 }, uGold: { value: 0 }, uMelt: { value: 0 }, uShow: { value: 0 },
    uM: { value: new THREE.Vector3(9, 9, 0) }, uAu: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uHeat: { value: 0 },
  }
  const mat = new THREE.MeshPhysicalMaterial({ color: '#cdbb98', roughness: 0.42, ior: 1.5, specularIntensity: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.14 })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader = 'varying vec2 vP;\n' + liquid + s.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      vP = position.xy; float of = outline(vP);
      vec3 transformed = vec3(vP, body(vP, face(vP).x, of, smin(of, strands(vP), 0.12)));`)
    s.fragmentShader = 'varying vec2 vP; uniform mat3 normalMatrix; uniform vec3 uAu, uGlow; uniform float uHeat, uShow;\n' + liquid + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', /* glsl */ `
        vec4 fc = face(vP); float sil, au, x1, x2; const float E = 0.0025;
        float z = surface(vP, fc.x, sil, au);
        float aa = max(fwidth(vP.x), fwidth(vP.y));
        float cover = 1.0 - smoothstep(-aa, aa * 0.5, sil);
        if (cover < 0.004) discard;
        // the slope: the baked one for the face, measured on the spot for the liquid
        vec2 slope = vec2(surface(vP + vec2(E, 0.0), fc.x + fc.y * E, x1, x2) - surface(vP - vec2(E, 0.0), fc.x - fc.y * E, x1, x2),
                          surface(vP + vec2(0.0, E), fc.x + fc.z * E, x1, x2) - surface(vP - vec2(0.0, E), fc.x - fc.z * E, x1, x2)) / (2.0 * E);
        vec3 fine = normalize(vec3(-slope, 1.0));
        float metal = 1.0 - smoothstep(-aa, aa, au);`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(diffuseColor.rgb, uAu, metal);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.2, metal);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(normalMatrix * fine); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        float glowAu = exp(-max(au, 0.0) * 30.0) * (1.0 - metal);
        totalEmissiveRadiance += uGlow * uHeat * (metal * (0.55 + 0.45 * sin(vP.y * 18.0 + uT * 1.3 + vP.x * 9.0)) + glowAu * 0.2);`)
      .replace('#include <dithering_fragment>', 'float a = cover * uShow; gl_FragColor = vec4(gl_FragColor.rgb * a, a); // premultiplied: it fades against the page')
  }
  const NX = 220, NY = 340, geo = new THREE.PlaneGeometry(2.16, 3.55, NX, NY).translate(0, 0.42 - 3.55 / 2, 0)
  const head = new THREE.Group(), mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(0, 0.72, -0.45); mesh.frustumCulled = false
  head.add(mesh); scene.add(head)

  let worn = null
  function wear(theme) {
    const dead = theme === 'dead'
    worn = theme
    U.uAu.value.set(dead ? '#e0641c' : '#f0b04c')
    U.uGlow.value.set(dead ? '#ff5a10' : '#8a5210')
    U.uHeat.value = dead ? 1.5 : 0.45
    mat.color.set(dead ? '#3a2352' : '#cfb98f')
    key.color.set(dead ? '#e3a6e0' : '#fff0d6')
    mat.envMapIntensity = scene.environmentIntensity = dead ? 1 : 0.9
  }

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), at = new THREE.Vector3(), n = new THREE.Vector3(), v2 = new THREE.Vector2()
  let W = 0, H = 0, warm = 0
  return {
    wear,
    get worn() { return worn },
    // t: seconds, dt: step, g: 0 not there .. 1 done, px/py: the cursor over the canvas, -1..1 (may be outside), still: no idle motion
    draw(t, dt, g, px, py, over, still) {
      const w = canvas.clientWidth, h = canvas.clientHeight
      if (w !== W || h !== H) {
        W = w; H = h
        gl.setPixelRatio(Math.min(devicePixelRatio, 2)); gl.setSize(w, h, false)
        cam.aspect = w / h
        cam.position.set(0, 0, Math.max(3.4, 2.4 / cam.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(12))) + 0.4)
        cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      }
      const lx = clamp(px, -1.2, 1.2), ly = clamp(py, -1.2, 1.2), e = 1 - Math.pow(0.04, dt)
      head.rotation.y += (0.12 + lx * 0.27 + (still ? 0 : Math.sin(t * 0.4) * 0.06) - head.rotation.y) * e
      head.rotation.x += (-0.04 - ly * 0.16 + (still ? 0 : Math.sin(t * 0.55) * 0.02) - head.rotation.x) * e
      head.rotation.z = -0.07
      head.position.y = still ? 0 : Math.sin(t * 0.7) * 0.02
      head.updateMatrixWorld()
      warm += ((over && g > 0.9 ? 1 : 0) - warm) * (1 - Math.pow(0.12, dt))
      if (over) {
        ray.setFromCamera(v2.set(px, py), cam)
        n.set(0, 0, 1).transformDirection(mesh.matrixWorld)
        plane.setFromNormalAndCoplanarPoint(n, at.set(0, 0, 0.8).applyMatrix4(mesh.matrixWorld))
        if (ray.ray.intersectPlane(plane, at)) { mesh.worldToLocal(at); U.uM.value.x += (at.x - U.uM.value.x) * Math.min(1, dt * 4) }
      }
      U.uM.value.z = warm
      // first light slides over the lacquer, then the gold runs and the jaw gives way
      U.uShow.value = smoothstep(g, 0, 0.32)
      scene.environmentRotation.y = (1 - smoothstep(g, 0, 0.6)) * 1.5
      U.uGold.value = smoothstep(g, 0.22, 0.92) * 0.999
      U.uMelt.value = smoothstep(g, 0.35, 1)
      U.uT.value = still ? 0 : t
      gl.render(scene, cam)
    },
    compile: () => gl.compileAsync(scene, cam),
    dispose() {
      geo.dispose(); mat.dispose(); U.uFace.value.dispose(); env.dispose(); gl.dispose(); gl.forceContextLoss()
    },
  }
}
