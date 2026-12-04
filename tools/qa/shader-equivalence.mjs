#!/usr/bin/env node
/**
 * Pixel-equivalence check for src/shaders/glitch.frag (perf work must not change the picture).
 *
 * Renders the OLD shader (a git ref, default origin/main, or --old=FILE) and the NEW one (this checkout) on the same
 * random premultiplied 480x270 texture in headless Chromium (SwiftShader, CI-comparable), over a grid of states: effects
 * level, motion, hard flashes, threat, speed, crash beat, glitch kind and intensity, and time. Uniforms the old shader
 * derived per pixel come from src/shaders/postUniforms.js for the new one, as GlitchPipeline sets them. The new shader is
 * compiled in both variants (lean, full; shaderVariants): each state is checked against the variant GlitchPipeline would
 * pick, and the full variant against every state. Every pixel must match within --tol (default 1/255).
 *
 *   node tools/qa/shader-equivalence.mjs [--old=FILE | --ref=origin/main] [--tol=1] [--chrome=PATH]
 * Exit 0 = equivalent; 1 = a mismatch (the worst cases are printed).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { postUniforms, shaderVariants, needsGlitchLayer } from '../../src/shaders/postUniforms.js';

const args = process.argv.slice(2);
const val = (n, d = null) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const oldSrc = val('old') ? readFileSync(val('old'), 'utf8')
  : execFileSync('git', ['show', `${val('ref', 'origin/main')}:src/shaders/glitch.frag`], { encoding: 'utf8' });
const variants = shaderVariants(readFileSync(new URL('../../src/shaders/glitch.frag', import.meta.url), 'utf8'));
const tol = Number(val('tol', 1));
const W = 480, H = 270;

const cases = [];
for (const level of [0, 0.5, 1]) for (const motion of level >= 1 ? [0, 1] : [0]) for (const hard of level >= 1 ? [0, 1] : [0])
  for (const threat of [0, 0.2, 0.5, 0.9]) for (const speed of [0, 0.7, 0.95]) for (const crash of [0, 0.1, 0.5])
    for (const [intensity, kind] of [[0, 0], [0.002, 1], [0.005, 2], [0.6, 1], [0.6, 3], [0.6, 5]]) for (const time of [1.23, 7.77]) {
      if (level === 0 && (threat || speed || crash)) continue; // the scene never feeds these at off, and the shader ignores them
      cases.push({ level, motion, hard, threat, speed, crash, intensity, kind, time });
    }

const browser = await chromium.launch({
  executablePath: val('chrome', process.env.CHROMIUM_EXECUTABLE || undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.setContent(`<canvas id="c" width="${W}" height="${H}"></canvas>`);
const res = await page.evaluate(({ oldSrc, variants, cases, W, H, tol }) => {
  const gl = document.getElementById('c').getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false });
  if (!gl) return { error: 'no WebGL' };
  const vs = 'attribute vec2 aPos; varying vec2 outTexCoord; void main(){ outTexCoord = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const program = (fs) => { const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  let P;
  try { P = { old: program(oldSrc), lean: program(variants.lean), full: program(variants.full) }; } catch (e) { return { error: String(e) }; }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  // deterministic premultiplied texture: noise, hard-edged blocks and fully transparent patches (the bg shows through)
  const px = new Uint8Array(W * H * 4); let h = 2166136261;
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, a = ((x >> 4) + (y >> 4)) % 5 === 0 ? 0 : rnd() < 0.2 ? Math.floor(rnd() * 255) : 255;
    for (let c = 0; c < 3; c++) px[i + c] = Math.floor(rnd() * (a + 1));
    px[i + 3] = a;
  }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const draw = (p, u) => {
    gl.useProgram(p);
    const loc = gl.getAttribLocation(p, 'aPos'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const [k, v] of Object.entries(u)) {
      const l = gl.getUniformLocation(p, k); if (!l) continue;
      if (Array.isArray(v)) (v.length === 2 ? gl.uniform2fv : gl.uniform3fv).call(gl, l, v); else gl.uniform1f(l, v);
    }
    gl.uniform1i(gl.getUniformLocation(p, 'uMainSampler'), 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const out = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out); return out;
  };
  const report = [];
  for (const c of cases) {
    const curve = c.level >= 1 ? 0.045 : c.level > 0 ? 0.025 : 0;
    const u = { uIntensity: c.intensity, uTime: c.time, uKind: c.kind, uSeed: 0.37, uSafe: c.level < 1 ? 1 : 0, uCrt: 1,
      uBg: [0.02, 0.024, 0.06], uDanger: [1, 0.165, 0.333], uLevel: c.level, uMotion: c.motion, uHard: c.hard, uThreat: c.threat,
      uSpeed: c.speed, uCrash: c.crash, uCurve: curve, uResolution: [W, H], ...c.pu };
    const a = draw(P.old, u);
    for (const v of c.full ? ['full'] : ['lean', 'full']) {
      const b = draw(P[v], u);
      let bad = 0, worst = 0;
      for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > worst) worst = d; if (d > tol) bad++; }
      report.push({ variant: v, c: { ...c, pu: undefined }, bad, worst });
    }
  }
  return { report };
}, { oldSrc, variants, cases: cases.map((c) => ({ ...c, pu: postUniforms(c), full: needsGlitchLayer(c.intensity) })), W, H, tol });
await browser.close();
if (res.error) { console.error('FAIL_SHADER_EQUIVALENCE', res.error); process.exit(1); }
const failing = res.report.filter((r) => r.bad > 0).sort((x, y) => y.bad - x.bad);
const worst = Math.max(...res.report.map((r) => r.worst));
if (failing.length) {
  console.error(`FAIL_SHADER_EQUIVALENCE ${failing.length}/${res.report.length} states differ beyond ${tol}/255 (worst channel diff ${worst})`);
  for (const r of failing.slice(0, 12)) console.error(JSON.stringify(r));
  process.exit(1);
}
console.log(`PASS_SHADER_EQUIVALENCE ${res.report.length} state/variant checks (${cases.length} states), ${W}x${H} each, worst channel diff ${worst}/255 (tolerance ${tol})`);
