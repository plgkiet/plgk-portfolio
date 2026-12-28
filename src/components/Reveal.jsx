import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { state } from '../state.js'

/*
  Hover reveal (after landonorris.com: same model, another material inside a cursor blob).
  Every toon material on the planet is patched so that, inside a soft wobbling blob that trails the cursor,
  the world turns dead: lakes become lava lakes with floating crust plates and black-body glowing seams,
  grass and trees go charred and ashen, the road turns to cold basalt with a few hot seams.
*/

const noise = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`

export const DEAD = { uMouse: { value: new THREE.Vector2(-999, -999) }, uR: { value: 0 }, uT: { value: 0 }, uDpr: { value: 1 }, uHot: { value: 0 } }

const maskGLSL = /* glsl */ `
uniform vec2 uMouse; uniform float uR; uniform float uT; uniform float uDpr;
${noise}
// 1 inside the cursor blob, 0 outside
float deadInside(){
  if (uR < 1.0) return 0.0;
  vec2 d = gl_FragCoord.xy - uMouse;
  float ang = atan(d.y, d.x);
  float wob = snoise(vec3(cos(ang) * 1.3, sin(ang) * 1.3, uT * 0.5)) * 0.13 + snoise(vec3(cos(ang) * 4.0, sin(ang) * 4.0, uT * 1.4)) * 0.05;
  return 1.0 - step(uR * (1.0 + wob), length(d));
}`
const deadGLSL = maskGLSL + /* glsl */ `
varying vec3 vDeadP; uniform float uHot; // 1 on the loading screen: seams glow almost everywhere
vec3 dHash(vec3 p){ p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
// cell edge distance with noise-warped (ragged) borders
float dCrack(vec3 x){
  x += vec3(snoise(x * 1.7), snoise(x * 1.7 + 5.2), snoise(x * 1.7 + 9.1)) * 0.22;
  vec3 i = floor(x), f = fract(x); float f1 = 9.0, f2 = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int k = -1; k <= 1; k++) {
    vec3 g = vec3(float(k), float(y), float(z)); vec3 r = g + dHash(i + g) - f; float d = dot(r, r);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  return sqrt(f2) - sqrt(f1);
}
// black-body-ish ramp: deep red -> orange -> yellow-white
vec3 heat(float t){
  return clamp(vec3(1.6 * t, 1.6 * t * t - 0.15, 3.0 * t * t * t - 1.6), 0.0, 1.6) * vec3(1.0, 0.78, 0.55) + vec3(0.12, 0.01, 0.0) * t;
}
void deadApply(inout vec4 c){
#ifdef DEAD_HIDE
  if (deadInside() > 0.5) discard;
#endif
  if (uR < 1.0) return;
  vec2 d = gl_FragCoord.xy - uMouse;
  float ang = atan(d.y, d.x);
  float wob = snoise(vec3(cos(ang) * 1.3, sin(ang) * 1.3, uT * 0.5)) * 0.13 + snoise(vec3(cos(ang) * 4.0, sin(ang) * 4.0, uT * 1.4)) * 0.05;
  float r = uR * (1.0 + wob);
  float dist = length(d);
  if (dist > r + 30.0 * uDpr) return;

  vec3 col = c.rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float water = smoothstep(0.04, 0.14, col.b - max(col.r, col.g) * 0.9);
  float green = smoothstep(0.02, 0.09, col.g - max(col.r, col.b));
  vec3 p = vDeadP;

  // ground: grey ash over charred basalt, shading kept from the toon light
  float n1 = snoise(p * 3.0) * 0.5 + 0.5, n2 = snoise(p * 11.0) * 0.5 + 0.5;
  vec3 ash = mix(vec3(0.16, 0.15, 0.14), vec3(0.36, 0.34, 0.31), n1 * 0.7 + n2 * 0.3);
  vec3 dead = ash * (0.45 + lum * 1.1);
  // burnt vegetation: charcoal with a little rust, a few patches of grey ash on top
  vec3 charV = mix(vec3(0.07, 0.055, 0.045), vec3(0.22, 0.13, 0.08), n2 * 0.6) * (0.5 + lum * 1.2);
  charV = mix(charV, vec3(0.42, 0.4, 0.37) * (0.6 + lum), smoothstep(0.62, 0.8, n1) * 0.6);
  dead = mix(dead, charV, green);
#ifdef DEAD_TERRAIN
  // cooled lava seams through the ground, hot only in places
  float cg = dCrack(p * 2.6);
  float hotZone = smoothstep(0.55 - uHot * 0.4, 0.8 - uHot * 0.25, snoise(p * 0.8 + 3.0) * 0.5 + 0.5);
  float seam = 1.0 - smoothstep(0.0, 0.035 + uHot * 0.03, cg);
  dead = mix(dead, vec3(0.05, 0.04, 0.035), seam * 0.8);
  dead += heat(0.55 + 0.25 * n2) * seam * hotZone * (1.0 - water) * 0.9;
#endif
  // lava lakes: dark crust plates drifting on a glowing melt
  vec3 q = p * 3.4 + vec3(uT * 0.05, 0.0, uT * 0.03);
  float cl = dCrack(q);
  float melt = 1.0 - smoothstep(0.02, 0.12, cl);
  float t = clamp(0.45 + 0.45 * melt + 0.15 * snoise(q * 2.0 + uT * 0.4), 0.0, 1.0);
  vec3 crust = mix(vec3(0.06, 0.035, 0.03), vec3(0.2, 0.06, 0.03), smoothstep(0.12, 0.0, cl));
  vec3 lake = mix(crust, heat(t) * 1.2, melt);
  dead = mix(dead, lake, water);
  // heat haze darkening towards the blob's edge, then a thin ember line
  float inside = 1.0 - smoothstep(r - 1.5 * uDpr, r, dist);
  float edge = smoothstep(r - 14.0 * uDpr, r, dist) * inside;
  dead = mix(dead, dead * 0.55, edge);
  vec3 o = mix(col, dead, inside);
  float ember = (1.0 - smoothstep(0.0, 2.2 * uDpr, abs(dist - r)));
  float flick = 0.6 + 0.4 * snoise(vec3(cos(ang) * 6.0, sin(ang) * 6.0, uT * 3.0));
  o += heat(0.7) * ember * flick;
  // a faint warm glow spilling just outside the edge
  o += vec3(0.5, 0.12, 0.02) * (1.0 - smoothstep(r, r + 26.0 * uDpr, dist)) * (1.0 - inside) * 0.35;
  c.rgb = o;
}`

const patched = new WeakSet()
// characters vanish inside the blob: the dead land is empty
export function hideInside(o) {
  o.traverse((c) => {
    if (!c.isMesh || c.userData.deadHidden) return
    c.userData.deadHidden = true
    const one = (m) => {
      if (m.isShaderMaterial) {
        const n = m.clone()
        n.uniforms = { ...m.uniforms, ...DEAD }
        n.fragmentShader = maskGLSL + '\n' + m.fragmentShader.replace(/void main\s*\(\s*\)\s*\{/, 'void main(){ if (deadInside() > 0.5) discard;')
        return n
      }
      if (m.isSpriteMaterial) return m
      const n = m.clone()
      deadify(n, false, true)
      return n
    }
    c.material = Array.isArray(c.material) ? c.material.map(one) : one(c.material)
  })
}

export function deadify(m, terrain = false, hide = false) {
  if (!m || patched.has(m) || !(m.isMeshToonMaterial || m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return m
  patched.add(m)
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, DEAD)
    sh.vertexShader = 'varying vec3 vDeadP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 dP = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  dP = instanceMatrix * dP;
  #endif
  vDeadP = dP.xyz;`)
    sh.fragmentShader = deadGLSL + '\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  deadApply(gl_FragColor);')
  }
  m.customProgramCacheKey = () => 'dead' + (terrain ? 'T' : '') + (hide ? 'H' : '')
  if (terrain) m.defines = { ...(m.defines || {}), DEAD_TERRAIN: '' }
  if (hide) m.defines = { ...(m.defines || {}), DEAD_HIDE: '' }
  m.needsUpdate = true
  return m
}

// drives the blob: follows the cursor, grows in over the planet, shrinks away elsewhere
const R = 3
// `mat`: the terrain material. A new one means the planet was rebuilt (hot reload), so its materials need patching again
export default function Reveal({ root, mat, hide }) {
  const { gl, camera, pointer, size } = useThree()
  const tmp = useMemo(() => ({ ray: new THREE.Raycaster(), sph: new THREE.Sphere(new THREE.Vector3(), R * 1.08), hit: new THREE.Vector3(), m: new THREE.Vector2(), buf: new THREE.Vector2(), done: null }), [])
  useFrame((_, dt) => {
    if (tmp.done !== mat && root?.current) {
      root.current.traverse((o) => {
        if (!o.isMesh) return
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        mats.forEach((m) => deadify(m, !!(o.geometry?.attributes?.color && !o.isInstancedMesh && m.vertexColors)))
      })
      tmp.done = mat
    }
    if (hide) for (const o of hide()) if (o && !o.userData.deadHidden) { hideInside(o); o.userData.deadHidden = true }
    const u = DEAD
    u.uT.value += dt
    const planetPx = (R / camera.position.length()) * (size.height / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    if (state.dead > 0) {
      // the loader: the whole planet is burnt, then the blob closes in on its centre and life comes back
      gl.getDrawingBufferSize(tmp.buf)
      const dpr = tmp.buf.x / size.width
      tmp.hit.set(0, 0, 0).project(camera)
      u.uDpr.value = dpr
      u.uMouse.value.set((tmp.hit.x * 0.5 + 0.5) * tmp.buf.x, (tmp.hit.y * 0.5 + 0.5) * tmp.buf.y)
      u.uHot.value = state.dead
      u.uR.value = state.shards < 1 ? 1e5 : state.dead * planetPx * 1.6 * dpr // shards still out in space are burnt too
      return
    }
    u.uHot.value = 0
    const on = state.reveal > 0.5
    tmp.ray.setFromCamera(pointer, camera)
    const over = on && !!tmp.ray.ray.intersectSphere(tmp.sph, tmp.hit)
    gl.getDrawingBufferSize(tmp.buf)
    const dpr = tmp.buf.x / size.width
    u.uDpr.value = dpr
    tmp.m.set((pointer.x * 0.5 + 0.5) * tmp.buf.x, (pointer.y * 0.5 + 0.5) * tmp.buf.y)
    if (u.uMouse.value.x < -900) u.uMouse.value.copy(tmp.m)
    u.uMouse.value.lerp(tmp.m, 1 - Math.pow(0.0005, dt))
    // far-away chapters show a small planet: keep the blob a patch on it instead of swallowing it whole
    const target = over ? Math.min(Math.min(size.width, size.height) * 0.2, planetPx * 0.45) * dpr : 0
    u.uR.value += (target - u.uR.value) * (1 - Math.pow(over ? 0.004 : 0.0005, dt))
  })
  return null
}
