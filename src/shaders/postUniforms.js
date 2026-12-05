/**
 * Pure helpers for GlitchPipeline (no Phaser import, so tests and tools can load them).
 *
 * postUniforms() turns per-frame state into the uniforms the shader used to derive per pixel from other uniforms. The
 * values are the same for every pixel, so computing them once per frame on the CPU saves that work on every pixel. That
 * matters under software GL (SwiftShader), where the shader math was most of the pass cost. glitch.frag reads them as
 * uThSplit, uCrashPx, uSpeedFringe, uThreatTear and uPulse.
 *
 * passWanted() says whether the post pass has anything to draw. At effects 'off' with no glitch running the shader is
 * an exact identity, so the pipeline is switched off instead of spending a full-screen pass on a copy.
 */

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * @param {{level:number, motion:number, hard:number, threat:number, speed:number, crash:number, time:number}} s
 *   level: effects scale (1 / 0.5 / 0); motion and hard: 1 or 0; threat and speed: 0..1; crash: 0 or 0..1 beat
 *   progress; time: seconds (the uTime value).
 * @returns {{uThSplit:number, uCrashPx:number, uSpeedFringe:number, uThreatTear:number, uPulse:number}}
 */
export function postUniforms(s) {
  const f = Math.fround;
  const level = f(s.level), threat = f(s.threat), speed = f(s.speed), crash = f(s.crash), time = f(s.time);
  const motion = s.motion > 0.5 ? 1 : 0;
  // threat RGB split grows 1 -> 2 whole texels (3 smeared the 12 px sled past reading at max threat)
  const uThSplit = level > 0.99 && threat > 0.35 ? Math.floor(1 + Math.min(1, Math.max(0, (threat - 0.35) / 0.65)) * 1.999) : 0;
  // crash: hard frozen split during the hit-stop, easing out over the beat
  let crashPx = 0;
  if (crash > 0) crashPx = (s.hard > 0.5 ? 5 : 2) * level * (crash < 0.22 ? 1 : 1 - smoothstep(0.22, 1, crash));
  const uCrashPx = Math.floor(crashPx + 0.5);
  // speed: faint chromatic fringe at the screen edges at the top tiers (the edge mask itself stays per pixel)
  const uSpeedFringe = level > 0.99 && speed > 0.66 ? 1 + (speed >= 0.9 ? 1 : 0) : 0;
  // threat tear bands and row jitter: animated, full level only
  const uThreatTear = level >= 0.99 && motion > 0.5 && threat > 0.12 ? 1 : 0;
  // stepped danger vignette pulses at 2 Hz near max threat
  const fr = time * 2 - Math.floor(time * 2);
  const uPulse = threat > 0.8 && motion > 0.5 ? 0.7 + 0.3 * (fr >= 0.5 ? 1 : 0) : 1;
  return { uThSplit, uCrashPx, uSpeedFringe, uThreatTear, uPulse };
}

/**
 * @param {number} level effects scale (1 / 0.5 / 0)
 * @param {number} intensity current glitch intensity (0 when none is running)
 * @returns {boolean} false only when the shader would be an exact copy: effects off and no glitch.
 */
export function passWanted(level, intensity) {
  return level > 0 || intensity > 0.003;
}

/**
 * The post shader is compiled twice. 'full' carries the glitch layer (GLITCH_LAYER); 'lean' leaves it out and is used
 * whenever no glitch is drawing, which is almost always. Software GL runs a branch it cannot prove uniform for every
 * pixel, so leaving the code out is what makes the common case cheap.
 * @param {string} src glitch.frag source
 * @returns {{lean:string, full:string}}
 */
export function shaderVariants(src) {
  return { lean: src, full: `#define GLITCH_LAYER 1\n${src}` };
}

/** @param {number} intensity the uIntensity value for this frame @returns {boolean} true when the glitch layer is needed. */
export function needsGlitchLayer(intensity) {
  return intensity > 0.003;
}
