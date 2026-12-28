import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { state } from '../state.js'

/*
  The cursor as a ball under a sheet (after jesperlandberg.com).
  The cursor paints a height field every frame: the old field survives times a decay, spreads a little
  into its neighbours, and a gaussian is stamped where the cursor is (harder when it moves fast).
  The whole 3D scene is rendered to a texture and drawn back through that field: the image is pulled
  uphill (it bulges over the ball) and the slopes are lit, so the trail reads as cloth relaxing behind it.
  No velocity, no pressure: fabric has no momentum, only tension and relaxation.
*/

const quadVS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const trailFS = /* glsl */ `
uniform sampler2D uPrev; uniform vec2 uTexel; uniform float uDecay; uniform float uDiff;
uniform vec2 uPos; uniform float uAmp; uniform float uRad; uniform float uAspect;
varying vec2 vUv;
void main(){
  float c = texture2D(uPrev, vUv).r;
  float n = texture2D(uPrev, vUv + vec2(uTexel.x, 0.0)).r + texture2D(uPrev, vUv - vec2(uTexel.x, 0.0)).r
          + texture2D(uPrev, vUv + vec2(0.0, uTexel.y)).r + texture2D(uPrev, vUv - vec2(0.0, uTexel.y)).r;
  float h = mix(c, n * 0.25, uDiff) * uDecay;
  vec2 d = (vUv - uPos) * vec2(uAspect, 1.0);
  h += uAmp * exp(-dot(d, d) / (uRad * uRad));
  gl_FragColor = vec4(min(h, 1.6), 0.0, 0.0, 1.0);
}`

const sheetFS = /* glsl */ `
uniform sampler2D uScene; uniform sampler2D uTrail; uniform vec2 uTexel; uniform float uWarp; uniform float uShade;
varying vec2 vUv;
void main(){
  vec2 o = uTexel * 5.0;
  float hl = texture2D(uTrail, vUv - vec2(o.x, 0.0)).r, hr = texture2D(uTrail, vUv + vec2(o.x, 0.0)).r;
  float hd = texture2D(uTrail, vUv - vec2(0.0, o.y)).r, hu = texture2D(uTrail, vUv + vec2(0.0, o.y)).r;
  vec2 g = vec2(hr - hl, hu - hd);
  // pulled uphill: the sheet bulges over whatever the ball left behind
  vec2 uv = vUv - g * uWarp;
  // a touch of channel split on the steep parts
  float ab = length(g) * uWarp * 0.25;
  vec4 col = texture2D(uScene, uv);
  col.r = texture2D(uScene, uv + g * ab).r;
  col.b = texture2D(uScene, uv - g * ab).b;
  // light the slopes from the top left: depth, not smear (paper-white stays paper)
  float shade = dot(g, normalize(vec2(-1.0, 1.0))) * uShade;
  float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  col.rgb *= 1.0 + clamp(shade, -0.45, 0.45) * (1.0 - smoothstep(0.75, 0.97, lum));
  gl_FragColor = col; // already in screen colours, see rt below
}`

export default function Sheet() {
  const { gl, scene, camera, size, pointer } = useThree()
  const s = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType, colorSpace: THREE.SRGBColorSpace })
    // Materials must come out exactly as they do straight to the screen (the dead world writes its colours after
    // the sRGB step), or the planet turns pale whenever the sheet is on. This flag makes three.js encode into it.
    rt.isXRRenderTarget = true
    const mk = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false })
    const trail = [mk(), mk()]
    const quad = new THREE.PlaneGeometry(2, 2)
    const trailMat = new THREE.ShaderMaterial({
      uniforms: { uPrev: { value: null }, uTexel: { value: new THREE.Vector2() }, uDecay: { value: 0.95 }, uDiff: { value: 0.3 }, uPos: { value: new THREE.Vector2(-9, -9) }, uAmp: { value: 0 }, uRad: { value: 0.05 }, uAspect: { value: 1 } },
      vertexShader: quadVS, fragmentShader: trailFS, depthTest: false, depthWrite: false,
    })
    const sheetMat = new THREE.ShaderMaterial({
      uniforms: { uScene: { value: rt.texture }, uTrail: { value: null }, uTexel: { value: new THREE.Vector2() }, uWarp: { value: 0.045 }, uShade: { value: 2.4 } },
      vertexShader: quadVS, fragmentShader: sheetFS, depthTest: false, depthWrite: false, transparent: false,
    })
    const tScene = new THREE.Scene(), oScene = new THREE.Scene()
    tScene.add(new THREE.Mesh(quad, trailMat))
    oScene.add(new THREE.Mesh(quad, sheetMat))
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    return { rt, trail, trailMat, sheetMat, tScene, oScene, cam, i: 0, last: new THREE.Vector2(-9, -9), buf: new THREE.Vector2(), moved: false }
  }, [])

  useEffect(() => {
    gl.getDrawingBufferSize(s.buf)
    s.rt.setSize(s.buf.x, s.buf.y)
    const tw = Math.max(64, Math.round(size.width / 4)), th = Math.max(64, Math.round(size.height / 4))
    s.trail.forEach((t) => t.setSize(tw, th))
    s.trailMat.uniforms.uTexel.value.set(1 / tw, 1 / th)
    s.sheetMat.uniforms.uTexel.value.set(1 / tw, 1 / th)
    s.trailMat.uniforms.uAspect.value = size.width / size.height
  }, [gl, size, s])

  useEffect(() => {
    const mv = () => (s.moved = true)
    addEventListener('pointermove', mv)
    return () => {
      removeEventListener('pointermove', mv)
      s.rt.dispose(); s.trail.forEach((t) => t.dispose()); s.trailMat.dispose(); s.sheetMat.dispose()
    }
  }, [s])

  useFrame((_, dt) => {
    const u = s.trailMat.uniforms
    // the ball rides the cursor; it presses harder the faster it moves
    const pos = new THREE.Vector2(pointer.x * 0.5 + 0.5, pointer.y * 0.5 + 0.5)
    const speed = s.last.x < -1 ? 0 : pos.distanceTo(s.last) / Math.max(dt, 1e-3)
    s.last.copy(pos)
    // only in Featured worlds (the reel); elsewhere the field relaxes and the scene renders straight
    const active = s.moved && (state.reel?.a ?? 0) > 0.5
    const present = active ? 1 : 0
    s.ink = active ? 1 : (s.ink ?? 0) * Math.exp(-dt * 2.6)
    if (s.ink < 0.002) { gl.setRenderTarget(null); gl.render(scene, camera); return }
    u.uPos.value.copy(pos)
    u.uAmp.value = present * (0.035 + Math.min(0.1, speed * 0.05)) * Math.min(1, dt * 60)
    u.uDecay.value = Math.exp(-dt * 2.6)
    u.uDiff.value = 1 - Math.exp(-dt * 18)

    // 1) step the height field
    const src = s.trail[s.i], dst = s.trail[1 - s.i]
    u.uPrev.value = src.texture
    gl.setRenderTarget(dst)
    gl.render(s.tScene, s.cam)
    s.i = 1 - s.i
    // 2) the scene into a texture
    gl.setRenderTarget(s.rt)
    gl.setClearColor(0x000000, 0)
    gl.clear()
    gl.render(scene, camera)
    // 3) back to the screen through the sheet
    gl.setRenderTarget(null)
    s.sheetMat.uniforms.uTrail.value = dst.texture
    gl.render(s.oScene, s.cam)
  }, 1)
  return null
}
