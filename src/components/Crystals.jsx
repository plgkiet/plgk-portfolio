import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { state } from '../state.js'

/*
  The loading screen: the planet itself, cut into crystals that drift in from space and lock together.
  The sphere is split into Voronoi cells with straight, planar cuts. Every crystal wears its patch of the real
  terrain (road and trees riding on it, in the planet's own materials) on top of a smoky quartz body: a tapering
  column, a bevel, an off-centre point. Once they are all home the whole planet takes their place.
*/

const N = 150
const R = 3
const Y = new THREE.Vector3(0, 1, 0)
const V = (x, y, z) => new THREE.Vector3(x, y, z)

// Quartz without a second render pass: the view ray is refracted per colour channel, broken up on invented inner
// facets and looked up in a small studio of soft boxes. Real edges carry a thin bevel that catches the light.
const quartz = new THREE.ShaderMaterial({
  uniforms: { uLife: { value: 0 } }, // 1: moss and soil instead of embers under the crust
  vertexShader: /* glsl */ `
    attribute vec3 aBary; attribute float aDepth;
    varying vec3 vB; varying float vD; varying vec3 vP; varying vec3 vN; varying vec3 vL;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vB = aBary; vD = aDepth; vP = position; vN = normal;
      vL = inverse(mat3(modelViewMatrix)) * mv.xyz; // the view ray in the crystal's own space
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform mat3 normalMatrix; uniform float uLife;
    varying vec3 vB; varying float vD; varying vec3 vP; varying vec3 vN; varying vec3 vL;
    float box(vec3 d, vec3 c, float a, float b){ return smoothstep(a, b, dot(d, normalize(c))); }
    vec3 studio(vec3 d){
      vec3 c = mix(vec3(0.012, 0.010, 0.010), vec3(0.075, 0.066, 0.060), smoothstep(-0.5, 1.0, d.y));
      c += vec3(1.0, 0.90, 0.76) * box(d, vec3(-0.6, 0.75, 0.45), 0.80, 0.93) * 1.5;
      c += vec3(0.62, 0.70, 0.80) * box(d, vec3(0.9, 0.35, 0.3), 0.88, 0.97) * 0.55;
      c += vec3(1.0, 0.95, 0.88) * box(d, vec3(0.1, 0.25, 1.0), 0.965, 0.985) * 1.1;
      c += vec3(0.80, 0.84, 0.92) * box(d, vec3(-0.95, -0.1, 0.2), 0.94, 0.975) * 0.5;
      c += mix(vec3(1.0, 0.34, 0.09), vec3(0.42, 0.6, 0.26), uLife) * box(d, vec3(0.25, -0.9, 0.2), 0.72, 0.97) * 0.32;
      return c;
    }
    vec3 look(vec3 d){ return studio(normalize(normalMatrix * d)); }
    // one bounce off a facet somewhere inside
    vec3 inner(vec3 r){
      vec3 f = normalize(floor((r + vP * 1.5) * 1.9) + 0.5);
      return reflect(r, f);
    }
    void main(){
      vec3 n = normalize(vN), v = normalize(vL);
      float fres = 0.05 + 0.95 * pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 5.0);
      vec3 rg = refract(v, n, 1.0 / 1.54);
      vec3 inside = vec3(look(inner(refract(v, n, 1.0 / 1.50))).r, look(inner(rg)).g, look(inner(refract(v, n, 1.0 / 1.59))).b);
      // smoky at the crust, clearing towards the point
      vec3 tint = mix(vec3(0.34, 0.27, 0.23), vec3(0.80, 0.75, 0.70), smoothstep(0.0, 1.0, vD));
      vec3 c = inside * tint + look(reflect(v, n)) * fres;
      // the hot crust, seen through the stone
      float up = clamp(dot(rg, normalize(vP)) * 0.5 + 0.5, 0.0, 1.0);
      float warm = exp(-vD * 9.0) * 0.20 + exp(-vD * 3.0) * up * up * 0.045;
      c += mix(vec3(1.0, 0.24, 0.045), vec3(0.42, 0.62, 0.2), uLife) * warm;
      vec3 w = fwidth(vB);
      vec3 e = 1.0 - smoothstep(w * 0.1, w * 1.0, vB);
      float edge = max(e.x, max(e.y, e.z));
      c += mix(mix(vec3(1.0, 0.45, 0.15), vec3(0.75, 0.9, 0.5), uLife), vec3(1.0, 0.92, 0.82), smoothstep(0.0, 0.4, vD)) * edge * (0.012 + 0.16 * max(dot(normalize(normalMatrix * n), normalize(vec3(-0.5, 0.75, 0.45))), 0.0));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})

function build(terrain, terrainMat, road, roadMat, flora) {
  let seed = 7
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rv = () => V(rand() - 0.5, rand() - 0.5, rand() - 0.5)
  const cells = Array.from({ length: N }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996
    const dir = V(r * Math.cos(a), y, r * Math.sin(a)).addScaledVector(rv(), 0.2).normalize()
    return {
      dir,
      home: dir.clone().multiplyScalar(R * 0.86),
      off: rv().normalize().multiplyScalar(2.5).addScaledVector(dir, 3 + rand() * 6),
      axis: rv().normalize(),
      turn: 2 + rand() * 3,
      delay: rand() * 0.5,
      m: new THREE.Matrix4(),
      meshes: [],
    }
  })
  // the planes that cut each cell out (all through the planet's centre, so neighbours share a face)
  const reach = Math.cos(4.2 / Math.sqrt(N) * 1.7)
  for (const c of cells) c.planes = cells.filter((o) => o !== c && o.dir.dot(c.dir) > reach).map((o) => c.dir.clone().sub(o.dir).normalize())
  const nearest = (p) => {
    let b = 0, bd = -Infinity
    for (let i = 0; i < N; i++) { const d = cells[i].dir.dot(p); if (d > bd) { bd = d; b = i } }
    return b
  }
  // convex polygon of flat vertex records (position first), keeping the side the plane faces
  const clip = (poly, n) => {
    const at = (p) => p[0] * n.x + p[1] * n.y + p[2] * n.z
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = at(a), db = at(b)
      if (da >= 0) out.push(a)
      if (da * db < 0) { const t = da / (da - db); out.push(a.map((x, k) => x + (b[k] - x) * t)) }
    }
    return out
  }

  const group = new THREE.Group()
  const add = (cell, geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.matrixAutoUpdate = false
    cell.meshes.push(mesh)
    group.add(mesh)
  }

  // share a mesh out between the cells, cutting the triangles that straddle a border
  const cut = (src, mat, onPoly) => {
    const g = src.index ? src.toNonIndexed() : src
    const names = ['position', ...Object.keys(g.attributes).filter((n) => n !== 'position')]
    const attrs = names.map((n) => g.attributes[n])
    const out = cells.map(() => names.map(() => []))
    const c = V(), p = V()
    for (let i = 0; i < attrs[0].count; i += 3) {
      const tri = [0, 1, 2].map((k) => attrs.flatMap((at) => Array.from(at.array.subarray((i + k) * at.itemSize, (i + k + 1) * at.itemSize))))
      const near = tri.map((t) => nearest(p.set(t[0], t[1], t[2])))
      let owners = [near[0]]
      const split = near[0] !== near[1] || near[1] !== near[2]
      if (split) {
        c.set(0, 0, 0)
        for (const t of tri) c.add(p.set(t[0], t[1], t[2]))
        c.normalize()
        const best = cells[nearest(c)].dir.dot(c)
        owners = cells.flatMap((o, k) => (near.includes(k) || o.dir.dot(c) > best - 0.08 ? [k] : []))
      }
      for (const o of owners) {
        let poly = tri
        if (split) for (const n of cells[o].planes) { poly = clip(poly, n); if (poly.length < 3) break }
        if (poly.length < 3) continue
        if (split && onPoly) onPoly(cells[o], poly)
        for (let k = 1; k < poly.length - 1; k++) for (const vtx of [poly[0], poly[k], poly[k + 1]]) {
          let s = 0
          attrs.forEach((at, j) => { for (let q = 0; q < at.itemSize; q++) out[o][j].push(vtx[s++]) })
        }
      }
    }
    cells.forEach((cell, ci) => {
      if (!out[ci][0].length) return
      const geo = new THREE.BufferGeometry()
      names.forEach((n, j) => geo.setAttribute(n, new THREE.Float32BufferAttribute(out[ci][j], attrs[j].itemSize)))
      add(cell, geo, mat)
    })
  }

  const rims = new Map(cells.map((c) => [c, []]))
  cut(terrain, terrainMat, (cell, poly) => {
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], pa = V(a[0], a[1], a[2]), pb = V(b[0], b[1], b[2])
      if (pa.distanceToSquared(pb) < 1e-10) return
      const side = cell.planes.findIndex((n) => Math.abs(n.dot(pa)) < 1e-5 && Math.abs(n.dot(pb)) < 1e-5)
      if (side >= 0) rims.get(cell).push([pa, pb])
    })
  })
  cut(road, roadMat)

  // the stone under each patch
  for (const cell of cells) {
    const { dir } = cell
    const flat = (p) => p.clone().multiplyScalar(1 / p.dot(dir)) // onto the plane that touches the cell
    const ux = V().crossVectors(dir, cell.axis).normalize(), uy = V().crossVectors(dir, ux)
    let outline = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => dir.clone().addScaledVector(ux, x).addScaledVector(uy, y).toArray())
    for (const n of cell.planes) outline = clip(outline, n)
    const corners = outline.map((p) => V(...p)).filter((p, i, all) => p.distanceTo(all[(i + 1) % all.length]) > 0.012)
    const at = (g, rad, inset) => dir.clone().multiplyScalar(rad).addScaledVector(V().copy(g).sub(dir), rad * inset)
    const shoulder = R * (0.74 + rand() * 0.06), tipR = R * (0.5 + rand() * 0.1), skew = rv().multiplyScalar(0.28)
    const depth = (p) => THREE.MathUtils.clamp((R - p.dot(dir)) / (R - tipR), 0, 1)
    const pos = [], nor = [], bar = [], dep = []
    // `real`: which edges (ab, bc, ca) are true edges of the stone and get the bevel
    const face = (a, b, c, real) => {
      const n = V().crossVectors(V().copy(b).sub(a), V().copy(c).sub(a))
      if (n.lengthSq() < 1e-14) return
      n.normalize()
      const mid = V().copy(a).add(b).add(c).multiplyScalar(1 / 3)
      const axisPt = dir.clone().multiplyScalar(mid.dot(dir) + 0.1)
      if (n.dot(mid.sub(axisPt)) < 0) { face(a, c, b, [real[2], real[1], real[0]]); return }
      const keep = [real[1] ? 0 : 99, real[2] ? 0 : 99, real[0] ? 0 : 99] // edge opposite a, b, c
      ;[a, b, c].forEach((p, k) => {
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); dep.push(depth(p))
        bar.push(...keep.map((off, j) => off + (j === k ? 1 : 0)))
      })
    }
    // column: straight down from the cut in the crust, narrowing a little
    for (const [a, b] of rims.get(cell)) {
      const la = at(flat(a), shoulder, 0.9), lb = at(flat(b), shoulder, 0.9)
      face(a, b, lb, [true, false, false])
      face(a, lb, la, [false, true, false])
    }
    // bevel and point, every corner cut a little differently
    const ring1 = corners.map((g) => at(g, shoulder, 0.9))
    const ring2 = corners.map((g) => at(g, shoulder - R * (0.05 + rand() * 0.09), 0.5 + rand() * 0.16))
    const tip = dir.clone().multiplyScalar(tipR).add(skew.addScaledVector(dir, -skew.dot(dir)))
    corners.forEach((_, i) => {
      const j = (i + 1) % corners.length
      face(ring1[i], ring1[j], ring2[j], [true, true, false])
      face(ring1[i], ring2[j], ring2[i], [false, true, true])
      face(ring2[i], ring2[j], tip, [true, true, true])
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    geo.setAttribute('aBary', new THREE.Float32BufferAttribute(bar, 3))
    geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1))
    add(cell, geo, quartz)
  }

  // trees and rocks ride on the crystal they stand on (a mesh and its outline share one instanceMatrix)
  const riders = new Map()
  const m = new THREE.Matrix4(), p = V()
  flora.traverse((o) => {
    if (!o.isInstancedMesh || riders.has(o.instanceMatrix)) return
    const base = [], cell = []
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m)
      base.push(m.clone())
      cell.push(cells[nearest(p.setFromMatrixPosition(m))])
    }
    riders.set(o.instanceMatrix, { base, cell })
  })
  return { group, cells, riders }
}

const q = new THREE.Quaternion(), v = V(), s = V(), back = new THREE.Matrix4(), tmp = new THREE.Matrix4()

function pose({ cells, riders }, t, still) {
  for (const c of cells) {
    const a = Math.min(1, Math.max(0, (t - c.delay) / 0.5))
    const away = still ? 0 : Math.pow(1 - a, 3)
    const grow = THREE.MathUtils.smoothstep(a, 0, still ? 1 : 0.3) || 1e-4
    v.copy(c.home).addScaledVector(c.off, away).applyAxisAngle(Y, away * 2)
    c.m.compose(v, q.setFromAxisAngle(c.axis, away * c.turn), s.setScalar(grow)).multiply(back.makeTranslation(-c.home.x, -c.home.y, -c.home.z))
    for (const mesh of c.meshes) { mesh.matrix.copy(c.m); mesh.matrixWorldNeedsUpdate = true }
  }
  for (const [attr, r] of riders) {
    r.base.forEach((b, i) => tmp.multiplyMatrices(r.cell[i].m, b).toArray(attr.array, i * 16))
    attr.needsUpdate = true
  }
}

// `whole`: refs to the meshes the crystals stand in for
export default function Crystals({ terrain, terrainMat, road, roadMat, flora, whole }) {
  const parts = useMemo(() => {
    const t0 = performance.now()
    const b = build(terrain, terrainMat, road, roadMat, flora)
    if (import.meta.env.DEV) window.__crystalsMs = performance.now() - t0
    return b
  }, [terrain, terrainMat, road, roadMat, flora])
  const still = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  useFrame(() => {
    // before the loader lifts both are drawn, so nothing has to compile halfway through
    const busy = state.boot && state.shards < 1
    quartz.uniforms.uLife.value = state.theme === 'dead' ? 1 : 0
    if (busy || parts.group.visible) pose(parts, state.boot ? state.shards : 1, still)
    parts.group.visible = !state.boot || busy
    for (const r of whole) if (r.current) r.current.visible = !busy
  })
  return <primitive object={parts.group} />
}
