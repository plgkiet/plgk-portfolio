// Shared mutable state between the DOM layer and the WebGL scene.
// Written by scroll / pointer handlers, read every frame inside useFrame.
export const state = {
  intro: 0, // 0 → 1 once the loader is gone (camera dive)
  introStart: -1,
  pointer: { x: 0, y: 0 },
  accent: '#dfd2b6', // tint of the hovered project
  hovering: false,
  hoverId: null, // project hovered in the work list → the messenger runs to its house
  velocity: 0, // scroll velocity from Lenis
  workView: 'list',
  camYaw: 0, // hero drag orbits the camera around the messenger
  dragging: false,
  section: 'hero',
  charScreen: { x: 0, y: 0, vis: false }, // messenger's head in screen px, for the speech bubble
}

export const CREAM = '#dfd2b6'
