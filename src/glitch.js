/*
  The end of the archive: past the last channel the screen gives out. The picture tears into bands, blocks of it
  smear, columns of the panel stick on one colour, and then parts of it go dark for good. How far it has gone
  follows the scroll, so scrolling back mends it. Drawn small and scaled up, a few pictures a second.
*/
const FPS = 9
const STUCK = ['#ff2a6d', '#19f0c8', '#f4f0ff', '#2f6bff', '#7dff3a', '#ffd21f', '#050505', '#050505']

const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
const smooth = (x, a, b) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) }

export function createGlitch(canvas, p, number) {
  const g = canvas.getContext('2d')
  const photo = p.image ? Object.assign(new Image(), { src: p.image }) : null
  // what is broken for good, the same each time: [where, how wide, colour, when it goes]
  const r0 = rng(8)
  const lines = Array.from({ length: 46 }, (_, i) => {
    const x = i % 3 ? 0.62 + (r0() + r0() - 1) * 0.3 : r0() // most of them close together, where the panel took the hit
    return [x, 1 + Math.floor(r0() * r0() * 5), STUCK[Math.floor(r0() * STUCK.length)], 0.12 + r0() * 0.75]
  })
  let W = 0, H = 0, step = -1, was = -1, key = '', pic, red, cyan

  // the last channel once more, as something that can be cut up; and its two halves of the colours
  const paint = (dead) => {
    const [c, x] = sheet(W, H)
    x.fillStyle = '#060607'; x.fillRect(0, 0, W, H)
    if (photo?.naturalWidth) {
      const k = Math.max(W / photo.naturalWidth, H / photo.naturalHeight), w = photo.naturalWidth * k, h = photo.naturalHeight * k
      x.drawImage(photo, (W - w) / 2, (H - h) / 2, w, h)
    } else {
      const f = x.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.3, H * 0.3, W * 0.62)
      f.addColorStop(0, p.accent); f.addColorStop(1, '#0d0d0d')
      x.globalAlpha = 0.75; x.fillStyle = f; x.fillRect(0, 0, W, H); x.globalAlpha = 1
      x.fillStyle = '#efe7d6'; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.font = `900 ${H * 0.16}px Archivo, sans-serif`
      x.fillText(number, W / 2, H / 2)
    }
    x.fillStyle = p.accent; x.textAlign = 'left'; x.textBaseline = 'alphabetic'
    x.font = `400 ${H * 0.1}px ${dead ? "'Jacquard 24', " : ''}'Instrument Serif', serif`
    x.fillText(p.title, W * 0.06, H * 0.82)
    pic = c
    ;[red, cyan] = ['#ff2020', '#20ffff'].map((tint) => {
      const [t, y] = sheet(W, H)
      y.drawImage(c, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = tint; y.fillRect(0, 0, W, H)
      return t
    })
  }

  // a band of the picture, moved over, its colours apart
  const band = (sy, y, h, dx, split) => {
    g.fillStyle = '#060607'; g.fillRect(0, y, W, h)
    g.globalCompositeOperation = 'lighter'
    for (const [im, o] of [[red, -split], [cyan, split]]) {
      const x = Math.round(dx + o)
      for (const at of [x, x - Math.sign(x || 1) * W]) g.drawImage(im, 0, sy, W, h, at, y, W, h) // what leaves on one side comes in on the other
    }
    g.globalCompositeOperation = 'source-over'
  }

  return {
    // q: 0 fine .. 1 gone; returns how far the live picture under it is thrown to the side, in fractions of the width
    draw(ms, q, dead, still) {
      if (q <= 0) { if (was > 0) { g.clearRect(0, 0, W, H); canvas.hidden = true } was = q; return 0 }
      const n = still ? 0 : Math.floor((ms / 1000) * FPS)
      if (n === step && Math.abs(q - was) < 0.02) return null
      step = n; was = q
      canvas.hidden = false
      const w = Math.max(1, Math.round(canvas.clientWidth / 2)), h = Math.max(1, Math.round(canvas.clientHeight / 2))
      const k = `${w} ${h} ${dead} ${!!photo?.naturalWidth}`
      if (k !== key) { key = k; W = canvas.width = w; H = canvas.height = h; paint(dead) }
      const r = rng(n * 131 + 7), split = 1 + q * W * 0.018
      g.clearRect(0, 0, W, H)

      // it loses its hold: the whole picture slips up and round
      const lost = smooth(q, 0.38, 0.6)
      if (lost > 0) {
        const roll = Math.floor((still ? 0.3 : (ms / 1000) * 0.22) * H * lost) % H
        g.globalAlpha = lost
        band(roll, 0, H - roll, 0, split)
        if (roll) band(0, H - roll, roll, 0, split)
        g.globalAlpha = 1
        g.fillStyle = '#060607'; g.fillRect(0, H - roll - 5, W, 9)
      }
      // torn bands
      for (let i = 0, N = Math.round(2 + q * 15); i < N; i++) {
        const bh = Math.ceil(H * (0.008 + r() * r() * 0.12)), y = Math.floor(r() * (H - bh))
        band(y, y, bh, (r() - 0.5) * W * (0.06 + q * 0.6), split * (1 + r() * 2))
      }
      // smears: one column of the picture pulled out sideways
      for (let i = 0, N = Math.round(q * 9); i < N; i++) {
        const bh = Math.ceil(H * (0.01 + r() * 0.06)), y = Math.floor(r() * (H - bh)), x = Math.floor(r() * W * 0.7)
        g.drawImage(pic, x, y, 2, bh, x, y, W * (0.1 + r() * 0.5), bh)
      }
      // blocks that decode to nonsense
      const u = Math.ceil(W / 44)
      for (let i = 0, N = Math.round(smooth(q, 0.15, 0.9) * 26); i < N; i++) {
        const x = Math.floor(r() * 44) * u, y = Math.floor((r() * H) / u) * u, bw = u * (1 + Math.floor(r() * 5))
        if (r() < 0.6) g.drawImage(pic, r() * W * 0.8, r() * H * 0.8, bw, u, x, y, bw, u)
        else { g.fillStyle = STUCK[Math.floor(r() * STUCK.length)]; g.globalAlpha = 0.75; g.fillRect(x, y, bw, u); g.globalAlpha = 1 }
      }
      // the panel itself: columns stuck on, and a corner that has died
      for (const [x, lw, c, when] of lines) if (q > when) { g.fillStyle = c; g.fillRect(Math.round(x * W), 0, lw, H) }
      const gone = smooth(q, 0.45, 1) * 0.72
      if (gone > 0) {
        g.fillStyle = '#030304'
        const b = rng(21), cols = 44, rows = Math.ceil(H / u)
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const d = Math.hypot((1 - i / cols) * 0.95, j / rows) + (b() - 0.5) * 0.22
          if (d < gone) g.fillRect(i * u, j * u, u, u)
        }
      }
      if (q > 0.7) {
        const s = Math.round(H * 0.034), x = Math.round(W * 0.08), y = Math.round(H * 0.6)
        g.font = `500 ${s}px 'JetBrains Mono', monospace`; g.textAlign = 'left'; g.textBaseline = 'middle'
        const tw = g.measureText('NO SIGNAL').width
        g.fillStyle = '#030304'; g.fillRect(x - s * 0.6, y - s, tw + s * 1.2, s * 2)
        g.fillStyle = '#efe7d6'; g.fillText('NO SIGNAL', x, y)
      }
      return (r() < 0.5 ? r() - 0.5 : 0) * 0.05 * q
    },
  }
}
