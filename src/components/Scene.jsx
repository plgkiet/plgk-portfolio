import { Suspense, lazy, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
// the planet is heavy to build: load it only once the loader has finished drawing
const World = lazy(() => import('./World.jsx'))
import Sheet from './Sheet.jsx'
import { state } from '../state.js'

// Far star shell, slowly turning; drifts a little with scroll.
// a star right beside the camera (seen from space on the loading screen) must stay a speck, not a square
const capStar = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n\tgl_PointSize = min(gl_PointSize, 4.0);')
}

function Stars() {
  const ref = useRef()
  const geo = useMemo(() => {
    const N = 1600
    const p = new Float32Array(N * 3)
    const v = new THREE.Vector3()
    for (let i = 0; i < N; i++) {
      v.randomDirection().multiplyScalar(40 + Math.random() * 30)
      p.set([v.x, v.y, v.z], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    return g
  }, [])
  useFrame((st) => {
    ref.current.rotation.y = st.clock.elapsedTime * 0.004 + window.scrollY * 0.00005
  })
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.14} color="#d9cdb2" transparent opacity={0.7} sizeAttenuation depthWrite={false} onBeforeCompile={capStar} />
    </points>
  )
}

function Pointer() {
  useFrame(({ pointer }, dt) => {
    state.pointer.x += (pointer.x - state.pointer.x) * (1 - Math.pow(0.05, dt))
    state.pointer.y += (pointer.y - state.pointer.y) * (1 - Math.pow(0.05, dt))
  })
  return null
}

export default function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 4, 12], fov: 32, near: 0.05, far: 200 }}
        gl={{ antialias: true, alpha: true }}
        eventSource={document.body}
        eventPrefix="client"
        onCreated={(s) => { if (import.meta.env.DEV) window.__r3f = s }}
      >
        <Stars />
        <Suspense fallback={null}><World /></Suspense>
        <Pointer />
        <Sheet />
      </Canvas>
    </div>
  )
}
