/*
  The piano's voice, made from sine partials: a little stretched like real strings, the high ones dying first,
  with a felt knock at the start and a hall behind it. The dead piano has drifted out of tune, and a ruined key
  is a dead note: a thud, and nothing after it. Call only from a click or a key press, browsers insist.
*/
export function createSound() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)()
  const out = ctx.createGain(), limit = ctx.createDynamicsCompressor(), hall = ctx.createConvolver(), wet = ctx.createGain()
  out.gain.value = 0.55; wet.gain.value = 0.32
  const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { low += ((Math.random() * 2 - 1) - low) * 0.35; d[i] = low * Math.pow(1 - i / len, 3.2) } }
  hall.buffer = ir
  out.connect(limit); out.connect(hall); hall.connect(wet); wet.connect(limit); limit.connect(ctx.destination)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) }
  const drift = (m) => Math.sin(m * 12.9898) * 34 // cents
  function knock(t, k, cut) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = noise; f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1)
    s.connect(f); f.connect(g); g.connect(out); s.start(t)
  }
  return {
    play(midi, vel = 0.7, dead = false, ruined = false) {
      if (ctx.state !== 'running') ctx.resume()
      out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0.55, ctx.currentTime, 0.02)
      const t = ctx.currentTime + 0.005, f0 = 440 * Math.pow(2, (midi - 69) / 12 + (dead ? drift(midi) / 1200 : 0))
      knock(t, ruined ? 0.9 : 0.1 * vel, ruined ? 240 : 1400)
      const ring = (ruined ? 0.09 : dead ? 2.2 : 3.8) * Math.pow(2, -(midi - 60) / 26)
      const pan = ctx.createStereoPanner(); pan.pan.value = (midi - 64) / 70; pan.connect(out)
      for (let n = 1; n <= (ruined ? 2 : 8); n++) {
        const f = f0 * n * Math.sqrt(1 + 0.0004 * n * n)
        if (f > 9000) break
        const o = ctx.createOscillator(), g = ctx.createGain(), end = Math.max(0.08, ring / (1 + 0.4 * (n - 1)))
        const a = (0.2 * vel * Math.pow(n, -1.35) * (n === 7 ? 0.3 : 1)) / Math.pow(2, (midi - 60) / 48)
        o.frequency.value = f; if (dead) o.detune.value = Math.sin(n * 7 + midi) * 9
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.setTargetAtTime(a * 0.45, t + 0.004, end * 0.06); g.gain.setTargetAtTime(0, t + end * 0.18, end * 0.32)
        o.connect(g); g.connect(pan); o.start(t); o.stop(t + end * 2.2 + 0.1)
        if (n === 1) o.onended = () => pan.disconnect()
      }
    },
    hush() { out.gain.setTargetAtTime(0, ctx.currentTime, 0.25) },
    close() { ctx.close() },
  }
}
