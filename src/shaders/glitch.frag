#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

// Global glitch + always-on CRT layer (Phaser PostFX fragment shader).
// Readable Chaos: displacement is limited to a few thin bands / small blocks, the colour inversion only hits a band
// (or one 1/24 s tick of the whole frame at the highest intensities), static covers only some rows, and nothing ever
// blanks the screen. uSafe = 1 (reduced effects) scales everything down and removes the inversion / strobing.

uniform sampler2D uMainSampler;
uniform float uIntensity; // 0 = off, 1 = full glitch (already envelope-shaped by GlitchPipeline)
uniform float uTime;      // seconds
uniform float uKind;      // 0 none, 1 rgbSplit, 2 scanlineWobble, 3 stutter, 4 dropout, 5 static
uniform float uSeed;      // 0..1, derived from the event id (seed-bound pattern)
uniform float uSafe;      // 1 = reduced effects (no inversion, weaker)
uniform float uCrt;       // always-on scanline/CRT strength, 0..1
uniform vec3 uBg;        // clear colour showing through transparent camera pixels
uniform vec3 uDanger;    // palette danger colour (theme-driven; threat vignette tint)
uniform float uLevel;    // effects level scale: 1 full, 0.5 reduced, 0 off (EffectsLevel.js)
uniform float uMotion;   // 1 = animated extras allowed (tears, jitter, pulse); 0 = static (reduced effects / reduce motion)
uniform float uHard;     // 1 = hard flashes allowed (inversion); 0 = softer
uniform float uThreat;   // 0..1 BSOD proximity
uniform float uSpeed;    // 0..1 speed tier / velocity
uniform float uCrash;    // 0 = none, else 0..1 progress of the crash beat window
uniform float uCurve;    // CRT barrel strength (0 = flat; menus and off)
uniform vec2 uResolution; // render size in px (set by Phaser PostFXPipeline)
// Per-frame values derived from the uniforms above, computed once on the CPU (postUniforms.js) instead of per pixel
uniform float uThSplit;     // threat RGB split in whole texels (0, 1 or 2)
uniform float uCrashPx;     // crash RGB split in whole texels (0 = none)
uniform float uSpeedFringe; // speed edge-fringe texels at the top tiers (0 = none)
uniform float uThreatTear;  // 1 = threat tear bands and row jitter on
uniform float uPulse;       // danger vignette pulse factor (1 = steady)

varying vec2 outTexCoord;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Camera texture is premultiplied and transparent where nothing is drawn: composite over the clear colour so the
// effects act on what the player actually sees.
vec3 tex(vec2 p) {
  vec4 t = texture2D(uMainSampler, clamp(p, 0.0, 1.0));
  return t.rgb + uBg * (1.0 - t.a);
}

float kindIs(float n) {
  return step(abs(uKind - n), 0.5);
}

// Integer-texel offset in uv units (never fractional, so pixels stay crisp).
vec2 texel(float nx, float ny) {
  return vec2(nx, ny) / uResolution;
}

// Snap a uv to the centre of its source texel (nearest sampling, no blur).
vec2 snapUv(vec2 p) {
  return (floor(p * uResolution) + 0.5) / uResolution;
}

void main() {
  vec2 uv = outTexCoord;
  float inside = 1.0;
  float crtOn = step(0.001, uLevel);
  if (uCurve > 0.0 && crtOn > 0.5) {
    // very subtle barrel (max ~2% at the corners); nearest-sampled so pixels stay hard-edged
    vec2 c = uv - 0.5;
    c *= 1.0 + uCurve * dot(c, c);
    uv = snapUv(c + 0.5);
    inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  }
  vec2 baseUv = uv;
  float I = uIntensity * mix(1.0, 0.4, uSafe);
  vec3 col = vec3(0.0);

  // The glitch layer is compiled only into the variant used while a glitch runs (GLITCH_LAYER, see postUniforms.js):
  // software GL (SwiftShader) cannot skip a branch it cannot prove uniform, so the lean variant leaves it out entirely.
#ifdef GLITCH_LAYER
  if (I > 0.003) {
    float wRgb = kindIs(1.0);
    float wWob = kindIs(2.0);
    float wStut = kindIs(3.0);
    float wDrop = kindIs(4.0);
    float wStat = kindIs(5.0);

    float tick = floor(uTime * 24.0);   // glitch animates at 24 steps per second
    float seed = uSeed * 97.0;

    // --- horizontal tearing: a handful of thin bands slide sideways
    float bandN = 10.0 + floor(hash11(seed + 1.0) * 14.0);
    float band = floor(uv.y * bandN);
    float bh = hash21(vec2(band, tick + seed));
    float tearProb = I * (0.16 + 0.24 * wStut + 0.14 * wWob + 0.08 * wStat);
    float tear = step(1.0 - tearProb, bh) * (hash21(vec2(band + 7.0, tick + seed)) * 2.0 - 1.0);
    uv.x += tear * 0.055 * I * (1.0 + wStut);

    // --- scanline wobble
    uv.x += sin(uv.y * uResolution.y * 0.3 + uTime * 46.0) * 0.0035 * I * (0.5 + 1.8 * wWob);

    // --- block displacement
    vec2 grid = vec2(7.0 + floor(hash11(seed + 3.0) * 8.0), 5.0 + floor(hash11(seed + 5.0) * 6.0));
    vec2 bid = floor(uv * grid);
    float blk = step(1.0 - I * (0.05 + 0.22 * (wStut + wStat + wDrop) + 0.06 * wRgb), hash21(bid + tick * 0.37 + seed));
    uv += vec2(hash21(bid + 3.1) - 0.5, (hash21(bid + 9.7) - 0.5) * 0.35) * 0.11 * blk * I;

    // --- stutter: briefly re-sample an earlier horizontal slice
    float hold = wStut * step(0.6, hash11(tick * 1.3 + seed)) * step(0.35, I);
    uv.y = mix(uv.y, fract(uv.y + 0.07 * (hash11(tick + seed) - 0.5) * 4.0), hold * 0.6);

    uv = clamp(uv, vec2(0.0), vec2(1.0));

    // --- RGB channel split
    float ang = hash11(seed + 11.0) * 6.2831853;
    float split = (0.003 + 0.011 * (0.4 + wRgb)) * I;
    vec2 dir = vec2(cos(ang), sin(ang) * 0.3);
    col = vec3(
      tex(uv + dir * split).r,
      tex(uv).g,
      tex(uv - dir * split).b
    );

    // --- dropout: signal-loss bands darken (never the whole frame)
    float dropBand = step(0.55, hash21(vec2(floor(uv.y * 18.0), tick + seed)));
    col *= 1.0 - 0.55 * wDrop * dropBand * I;

    // --- static: noise over some rows only
    float rowMask = step(0.6, hash21(vec2(floor(uv.y * uResolution.y * 0.5), tick + seed * 2.0)));
    float n = hash21(floor(uv * uResolution) + tick);
    col = mix(col, vec3(n), 0.45 * wStat * rowMask * I);

    // --- colour inversion flicker: a band, plus one whole-frame tick at high intensity
    float flick = step(0.55, hash11(tick * 1.7 + seed));
    float y0 = hash11(seed + tick);
    float inBand = step(y0, outTexCoord.y) * step(outTexCoord.y, y0 + 0.08 + 0.2 * I);
    float whole = step(0.9, hash11(tick * 2.3 + seed * 3.0)) * step(0.8, I);
    float inv = (1.0 - uSafe) * step(0.3, I) * max(flick * inBand * (0.4 + wStat + wDrop), whole * 0.8);
    col = mix(col, vec3(1.0) - col, clamp(inv, 0.0, 1.0));
  }
  bool glitched = I > 0.003;
#else
  bool glitched = false;
#endif
  // Without a glitch the plain sample is taken below, and only when the colour split does not already replace it.
  bool sampled = glitched;

  // --- post layer driven by gameplay state (all scaled by the effects level; integer texel offsets only)
  vec2 q0 = outTexCoord - 0.5;
  float r2 = dot(q0, q0) * 2.0;
  if (uLevel > 0.0) {
    float tick8 = floor(uTime * 8.0);
    float tick12 = floor(uTime * 12.0);
    vec2 puv = baseUv;

    // threat: horizontal tear bands + subtle row jitter, integer texels only (animated, full level only)
    if (uThreatTear > 0.5) {
      float th = uThreat * uThreat;
      float band = floor(baseUv.y * 14.0);
      float tb = hash21(vec2(band, tick8 + 41.0));
      float tearOn = step(1.0 - th * 0.22, tb);
      float tearPx = floor(hash21(vec2(band + 3.0, tick8)) * 5.0) + 2.0;
      float row2 = floor(baseUv.y * uResolution.y);
      float jit = step(1.0 - th * 0.07, hash21(vec2(row2, tick12 + 7.0)));
      float dirn = hash21(vec2(row2, tick12)) < 0.5 ? -1.0 : 1.0;
      puv += texel(tearOn * tearPx * dirn + jit * dirn, 0.0);
    }
    // speed: faint chromatic fringe at the screen edges at the top tiers (whole texel, outward)
    float spFringe = 0.0;
    if (uSpeedFringe > 0.0) spFringe = smoothstep(0.62, 0.95, r2) > 0.0 ? uSpeedFringe : 0.0;
    float splitPx = max(max(uThSplit, spFringe), uCrashPx);
    if (splitPx > 0.0 || puv != baseUv) {
      float sgn = (outTexCoord.x < 0.5) ? -1.0 : 1.0;
      float sx = (uCrashPx > 0.0 || uThSplit > 0.0) ? 1.0 : sgn;
      vec3 split = vec3(tex(puv + texel(splitPx * sx, 0.0)).r, tex(puv).g, tex(puv - texel(splitPx * sx, 0.0)).b);
      // keep the glitch layer's result where a glitch is running (uIntensity, not I: a faint reduced glitch still blends)
      col = uIntensity > 0.003 ? mix(glitched ? col : tex(baseUv), split, 0.5) : split;
      sampled = true;
    }
    if (!sampled) { col = tex(baseUv); sampled = true; }

    // crash: inversion band sweeping top to bottom (hard flashes only), soft dark band otherwise
    if (uCrash > 0.0 && uCrash < 0.7) {
      float cy = uCrash / 0.7 * 1.3 - 0.15;
      float inBandC = step(abs(outTexCoord.y - cy), 0.09);
      if (uHard > 0.5) col = mix(col, vec3(1.0) - col, inBandC);
      else col = mix(col, col * 0.55, inBandC * 0.7);
    }

    // stepped (quantised) edge darkening: speed (neutral black) and threat (palette danger tint, 2 Hz pulse near max)
    float d = clamp(r2, 0.0, 1.0);
    float steps = floor(smoothstep(0.30, 0.95, d) * 4.0) / 4.0; // 4 hard steps, no gradient
    col *= 1.0 - steps * uSpeed * 0.34 * uLevel;
    col = mix(col, uDanger, steps * uThreat * 0.38 * uLevel * uPulse);
  }
  if (!sampled) col = tex(baseUv);

  // --- always-on subtle CRT: alt-row scanlines, a faint phosphor mask, a gentle vignette, corners fade to the bg colour
  float crt = uCrt * uLevel;
  float row = floor(outTexCoord.y * uResolution.y);
  col *= 1.0 - crt * 0.045 * mod(row, 2.0);
  float m = mod(floor(outTexCoord.x * uResolution.x), 3.0);
  vec3 mask = vec3(m < 0.5 ? 1.0 : 0.955, abs(m - 1.0) < 0.5 ? 1.0 : 0.955, m > 1.5 ? 1.0 : 0.955);
  col *= mix(vec3(1.0), mask * 1.015, crt * 0.8);
  col *= 1.0 - crt * 0.16 * smoothstep(0.35, 0.85, r2);
  // rounded tube corners (hard-edged, integer pixels)
  if (uCurve > 0.0 && crtOn > 0.5) {
    vec2 px = abs(outTexCoord - 0.5) * uResolution;
    vec2 ext = uResolution * 0.5 - 7.0;
    vec2 dd = max(px - ext, 0.0);
    float corner = step(dot(dd, dd), 49.0);
    col = mix(uBg * 0.2, col, corner * inside);
  }

  gl_FragColor = vec4(col, 1.0);
}
