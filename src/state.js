// Shared mutable state between the DOM layer and the WebGL scene.
// Written by scroll / pointer handlers, read every frame inside useFrame.
let saved = null
try { saved = localStorage.getItem('plgk-theme') } catch { /* private mode: just start alive */ }

export const state = {
  theme: saved === 'dead' ? 'dead' : 'live', // which of the two worlds you are in
  haunt: 0, // 0 → 1, eased, for lights and glow; the loader is always lit like day
  grove: null, // { a, p } while the great tree is on stage (Grove)
  fruit: -1, // the project whose planet the pointer is on (Bloom)
  intro: 0, // 0 → 1 once the loader is gone (camera dive)
  introStart: -1,
  boot: 0, // 1 once the record breaks and the view starts to fall through its hole
  dead: 1, // how much of the planet still shows the other world: 1 while loading, 0 once the theme's own has taken over
  pointer: { x: 0, y: 0 },
  accent: '#dfd2b6', // tint of the hovered project
  hovering: false,
  velocity: 0, // scroll velocity from Lenis
  workView: 'list',
  camYaw: 0, // hero drag orbits the camera around the messenger
  dragging: false,
  section: 'hero',
  recital: null, // { t } while the piano has the stage; t: 0 the planet waits below the screen .. 1 it is where The Sketches wants it
  charScreen: { x: 0, y: 0, vis: false }, // messenger's head in screen px, for the speech bubble
}

// what the two worlds are called: a Debussy for the living one, a Mozart for the dead one
export const WORLDS = { live: 'Arabesque', dead: 'Lacrimosa' }
export const lastWorld = saved // null on a first visit

document.documentElement.dataset.theme = 'live' // until a side is chosen (Loader)

export const CREAM = '#dfd2b6'

// seconds from the record breaking to the dive; in between the view falls through its spindle hole (from, to), and only then does the planet come up out of the dark
export const BOOT_HOLD = 3.5
export const ZOOM = [0.55, 2]
// seconds from there down to the first page; it scrolls only once you have landed (App)
export const DIVE = 2.6
