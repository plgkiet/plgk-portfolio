// Shared mutable state between the DOM layer and the WebGL scene.
// Written by scroll / pointer handlers, read every frame inside useFrame.
export const state = {
  intro: 0, // 0 → 1 once the loader is gone (camera dive)
  introStart: -1,
  boot: 0, // 1 once the loader shows the planet (dead and turning, seen from space)
  dead: 1, // how much of the planet is burnt: 1 while loading, 0 once it has come back to life
  pointer: { x: 0, y: 0 },
  accent: '#dfd2b6', // tint of the hovered project
  hovering: false,
  velocity: 0, // scroll velocity from Lenis
  workView: 'list',
  camYaw: 0, // hero drag orbits the camera around the messenger
  dragging: false,
  section: 'hero',
  charScreen: { x: 0, y: 0, vis: false }, // messenger's head in screen px, for the speech bubble
}

export const CREAM = '#dfd2b6'

// seconds the dead planet turns on the loading screen before the dive
export const BOOT_HOLD = 2.6
