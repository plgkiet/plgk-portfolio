// The colour behind a turning record: out-of-focus shapes drifting through a gradient map, printed in dots.
// It spreads from the needle, dot by dot, once that is down on the record.
// Runs in a worker, so it keeps moving while the page is busy building the scene (Loader).
const VERT = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }'
const FRAG = `precision highp float;
uniform vec2 uSize; uniform float uT, uCell, uR; uniform vec2 uTip; uniform vec3 uC[5];
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float soft(vec2 p) { return noise(p) * .68 + noise(p * 2.1 + 7.3) * .32; }
float shapes(vec2 px) {
  vec2 p = (px - uSize * .5) / min(uSize.x, uSize.y) * 2.1;
  vec2 w = vec2(soft(p + vec2(uT * .3, 3.)), soft(p + vec2(9., -uT * .26)));
  float v = smoothstep(.2, .78, soft(p * vec2(1., .8) + w * 2.2 + vec2(-uT * .34, uT * .16)));
  return v - v * .75 * exp(-p.x * p.x * 9.) * smoothstep(-.35, -.65, p.y); // never bright under the counter and the credit
}
void main() {
  vec2 px = gl_FragCoord.xy, cell = (floor(px / uCell) + .5) * uCell;
  float v = shapes(px), c = shapes(cell);
  vec3 col = mix(uC[0], uC[1], smoothstep(.12, .42, v));
  col = mix(col, uC[2], smoothstep(.4, .64, v));
  col = mix(col, uC[3], smoothstep(.62, .92, v));
  float r = uCell * .5 * smoothstep(.4, 1., c);
  float dot_ = 1. - smoothstep(r - .7, r + .7, length(px - cell));
  col = mix(col, uC[4], .6 * dot_ * smoothstep(.42, .6, c));
  float m = min(uSize.x, uSize.y), reach = (uR * m - distance(cell, uTip) + (c - .5) * m * .16) / (m * .3);
  float ink = uCell * .8 * clamp(reach, 0., 1.);
  float a = reach >= 1. ? 1. : reach <= 0. ? 0. : 1. - smoothstep(ink - .7, ink + .7, length(px - cell));
  gl_FragColor = vec4(col * a, a);
}`
// from the ground colour up to the brightest shapes, then the dots. Each record's own colours: its wax, its worn rim, its label
const MAPS = {
  dead: ['#151313', '#2a2424', '#5a4d49', '#a99380', '#1d1919'],
  live: ['#2b2822', '#4d463a', '#8f8469', '#dfd2b6', '#3a352b'],
}

const SPREAD = 1.7 // s from the needle to the corners
let gl, u, still, from = Infinity, far = 1 // `from` comes with the needle
const draw = (now) => {
  gl.uniform1f(u('uT'), now / 1000 + 20)
  const t = still ? 1 : Math.min(1, Math.max(0, (performance.timeOrigin + performance.now() - from) / 1000 / SPREAD))
  gl.uniform1f(u('uR'), t * t * (2 - t) * far)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  if (!still) requestAnimationFrame(draw)
}
const size = (w, h, dpr) => {
  gl.canvas.width = w * dpr
  gl.canvas.height = h * dpr
  gl.viewport(0, 0, w * dpr, h * dpr)
  gl.uniform2f(u('uSize'), w * dpr, h * dpr)
  const m = Math.min(w, h)
  gl.uniform2f(u('uTip'), (w / 2 + m * 0.16) * dpr, (h / 2 - m * 0.1) * dpr) // where the needle comes down (styles.css, .vinyl__arm)
  far = Math.hypot(w, h) / m + 0.4
  gl.uniform1f(u('uCell'), Math.round(6 * dpr))
}
onmessage = ({ data }) => {
  if (data.from) from = data.from
  else if (data.canvas) {
    gl = data.canvas.getContext('webgl', { antialias: false })
    if (!gl) return
    still = data.still
    const prog = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      gl.attachShader(prog, s)
    }
    gl.bindAttribLocation(prog, 0, 'a')
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); gl = null; return }
    gl.useProgram(prog)
    const at = {}
    u = (n) => (at[n] ??= gl.getUniformLocation(prog, n))
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.uniform3fv(u('uC'), MAPS[data.theme].flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)))
    size(data.w, data.h, data.dpr)
    draw(0)
  } else if (gl) {
    size(data.w, data.h, data.dpr)
    if (still) draw(0)
  }
}
