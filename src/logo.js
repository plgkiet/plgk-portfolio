import * as THREE from 'three'
import data from './data/logo.json'

// Contours traced from plgk_logo.png (see README: "Logo"). Units: logo ≈ 2 wide, centered at 0.
export const logoAspect = data.aspect

export function logoShapes() {
  return data.shapes.map(({ outer, holes }) => {
    const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)))
    s.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
    return s
  })
}

// SVG path (y down) for the loader / nav mark. viewBox: 0 0 200 (200 / aspect)
export const LOGO_VB_W = 200
export const LOGO_VB_H = Math.round((200 / data.aspect) * 10) / 10
export const logoPath = (() => {
  const toPt = ([x, y]) => `${((x + 1) * 100).toFixed(2)} ${((-y + 1 / data.aspect) * 100).toFixed(2)}`
  const ring = (pts) => 'M' + pts.map(toPt).join('L') + 'Z'
  return data.shapes.map((s) => ring(s.outer) + s.holes.map(ring).join('')).join('')
})()

// every contour on its own, so each can be traced end to end (the loader)
export const logoRings = (() => {
  const toPt = ([x, y]) => `${((x + 1) * 100).toFixed(2)} ${((-y + 1 / data.aspect) * 100).toFixed(2)}`
  const ring = (pts) => 'M' + pts.map(toPt).join('L') + 'Z'
  return data.shapes.flatMap((s) => [s.outer, ...s.holes]).map(ring)
})()
