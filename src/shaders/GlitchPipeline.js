/**
 * OWNER: input/audio/glitch engineer.
 * Public signatures are a contract - do not change without updating src/ARCHITECTURE.md.
 *
 * Phaser 3.90 PostFX pipeline: RGB split, scanline wobble / horizontal tearing, block displacement, colour
 * inversion flicker and an always-on faint scanline/CRT layer (see glitch.frag). Registered once in main.js postBoot
 * under the name GLITCH_PIPELINE_KEY. RunScene attaches it with `GlitchPipeline.install(this)` in create().
 * Driven by EVT.GLITCH_START / GLITCH_END on game.events (payload kind/intensity/durationMs; the seed-bound block
 * pattern comes from the hex tag in the event id, e.g. 'g12-3fa9'). The glitch also expires on its own after
 * durationMs (+ a small grace), so a pause mid-glitch can never leave the screen glitched.
 * Reduced effects: when settings.screenShake === false (or effects !== 'full') the shader runs in "safe" mode.
 * Post layer (presentation only, read from the scene each frame, never written back): uThreat (BSOD proximity), uSpeed
 * (velocity), uCrash (crash beat window), plus the CRT tube (barrel, mask, rounded corners). Levels come from
 * systems/EffectsLevel.js; 'off' is flat. Installed on RunScene (world camera) and on the opaque menu scenes
 * (CRT only, `install(scene, { menu: true })`). WebGL only.
 */
import Phaser from 'phaser';
import fragShader from './glitch.frag?raw';
import { EVT } from '../events.js';
import { REG } from '../constants.js';
import { effectsScale, allowHardFlash, glitchAllowed, markTube } from '../systems/EffectsLevel.js';
import { isReducedMotion } from '../ui/Motion.js';
import { getPalette } from '../ui/Palette.js';
import { postUniforms, passWanted, shaderVariants, needsGlitchLayer } from './postUniforms.js';

export const GLITCH_PIPELINE_KEY = 'GlitchPipeline';

/** Shader kind ids (must match glitch.frag). */
/** Crash beat visual window (ms after the crash is decided): 70 ms hit-stop + a short tail. */
const CRASH_FX_MS = 320;
/** Speed (px/s) mapped to uSpeed 0..1: from the FAST tier start to just past LUDICROUS. */
const SPEED_LO = 420;
const SPEED_HI = 820;

const KIND_ID = { rgbSplit: 1, scanlineWobble: 2, stutter: 3, dropout: 4, static: 5 };

/** @param {string} id @returns {number} 0..1 seed-bound pattern value from the event id. */
export function patternFromId(id) {
  const s = String(id || '');
  const m = /-([0-9a-f]{1,8})$/i.exec(s);
  if (m) return (parseInt(m[1], 16) % 65536) / 65536;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return (h % 65536) / 65536;
}

export class GlitchPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  /** @param {Phaser.Game} game */
  constructor(game) {
    const v = shaderVariants(fragShader);
    // shaders[0] 'lean' (no glitch layer) is the default; shaders[1] 'full' is swapped in only while a glitch draws
    super({ game, name: GLITCH_PIPELINE_KEY, shaders: [{ name: 'lean', fragShader: v.lean }, { name: 'full', fragShader: v.full }] });
    /** 0..1 current glitch strength (read by the shader; normally driven by the active event). */
    this.intensity = 0;
    /** Always-on CRT layer strength 0..1. */
    this.crt = 1;
    /** @type {{id:string, kind:number, seed:number, start:number, duration:number, intensity:number}|null} */
    this.ev = null; // NOT `active`: that name is Phaser's own pipeline on/off flag (a null here silently disabled the pipeline)
    /** Force reduced-effects mode regardless of settings (tests / debug). */
    this.forceSafe = false;
    /** Scene whose state feeds the post layer (set by install). @type {Phaser.Scene|null} */
    this.fxScene = null;
    /** Menu scenes: CRT tube only, no gameplay uniforms. */
    this.menu = false;
    this._threat = 0;
    this._speed = 0;
    this._danger = null;
  }

  /** @returns {object} current settings (never throws). */
  _settings() {
    try { return this.game.registry.get(REG.SETTINGS) || {}; } catch (e) { return {}; }
  }

  /** Begin a glitch from an event payload. @param {import('../events.js').GlitchStartPayload} p @returns {void} */
  startEvent(p) {
    if (!p) return;
    // visual emission only: the director still schedules (and RNG is consumed) identically in every mode
    if (!glitchAllowed(this._settings(), isReducedMotion(this.game))) return;
    this.ev = {
      id: p.id,
      kind: KIND_ID[p.kind] || 1,
      seed: patternFromId(p.id),
      start: this.game.loop.time,
      duration: Math.max(30, Number(p.durationMs) || 100),
      intensity: Math.max(0, Math.min(1, p.intensity == null ? 0.7 : p.intensity)),
    };
  }

  /** @param {string} [id] @returns {void} */
  endEvent(id) {
    if (!this.ev || (id && this.ev.id !== id)) return;
    this.ev = null;
    this.intensity = 0;
  }

  /** @returns {void} sets shader uniforms each frame. */
  onPreRender() {
    const a = this.ev;
    let kind = 0;
    let seed = 0;
    if (a) {
      const el = this.game.loop.time - a.start;
      if (el > a.duration + 60) {
        this.ev = null;
        this.intensity = 0;
      } else {
        const attack = Math.min(1, el / 16);
        const release = el > a.duration ? Math.max(0, 1 - (el - a.duration) / 60) : 1;
        // slight deterministic flicker inside the event so it is not a flat wash
        const flick = 0.82 + 0.18 * Math.sin(el * 0.11 + a.seed * 40);
        this.intensity = a.intensity * attack * release * flick;
        kind = a.kind;
        seed = a.seed;
      }
    }
    const st = this._settings();
    const rm = isReducedMotion(this.game);
    const lvl = effectsScale(st, rm);
    let safe = this.forceSafe || lvl < 1 ? 1 : 0;
    if (st && st.screenShake === false) safe = 1;
    const dt = Math.min(0.1, (this.game.loop.delta || 16) / 1000);
    const sc = this.fxScene;
    let threatT = 0;
    let speedT = 0;
    let crash = 0;
    if (sc && !this.menu) {
      try {
        const b = sc.bsodState;
        if (b && b.active && Number.isFinite(b.proximity01) && !sc.crashed) threatT = Math.max(0, Math.min(1, b.proximity01));
        if (sc.sled && !sc.crashed && Number.isFinite(sc.sled.speed)) {
          speedT = Math.max(0, Math.min(1, (Math.abs(sc.sled.speed) - SPEED_LO) / (SPEED_HI - SPEED_LO)));
        }
        if (sc.crashed && Number.isFinite(sc.crashTimerMs) && sc.crashTimerMs < CRASH_FX_MS) crash = Math.max(0.001, sc.crashTimerMs / CRASH_FX_MS);
      } catch (e) { /* presentation only */ }
    }
    // smooth (presentation clock only): attack ~0.25 s, release ~0.5 s
    this._threat += (threatT - this._threat) * Math.min(1, dt * (threatT > this._threat ? 4 : 2));
    this._speed += (speedT - this._speed) * Math.min(1, dt * 3);
    if (this._threat < 0.002) this._threat = 0;
    if (this._speed < 0.002) this._speed = 0;
    if (!this._danger || this._dangerAt !== st.palette) {
      let d = 0xff2a55;
      try { d = getPalette(this.game).danger; } catch (e) { /* no content yet */ }
      this._danger = [((d >> 16) & 255) / 255, ((d >> 8) & 255) / 255, (d & 255) / 255];
      this._dangerAt = st.palette;
    }
    const uIntensity = this.ev || this.intensity > 0 ? this.intensity : 0;
    // Pick the variant first: every set1f below goes to the current shader, and each program keeps its own uniforms.
    const shader = this.shaders[needsGlitchLayer(uIntensity) ? 1 : 0] || this.currentShader;
    this.currentShader = shader;
    this.set2f('uResolution', this.renderer.width, this.renderer.height);
    this.set1i('uMainSampler', 0);
    const motion = lvl >= 1 && !rm ? 1 : 0;
    const hard = allowHardFlash(st, rm) ? 1 : 0;
    const time = this.game.loop.time / 1000;
    this.set1f('uLevel', lvl);
    this.set1f('uMotion', motion);
    this.set1f('uHard', hard);
    this.set1f('uThreat', this._threat);
    this.set1f('uSpeed', this._speed);
    this.set1f('uCrash', crash);
    const pu = postUniforms({ level: lvl, motion, hard, threat: this._threat, speed: this._speed, crash, time });
    for (const k in pu) this.set1f(k, pu[k]);
    this.set1f('uCurve', lvl >= 1 ? (this.menu ? 0.0001 : 0.045) : lvl > 0 ? (this.menu ? 0.0001 : 0.025) : 0);
    this.set3f('uDanger', this._danger[0], this._danger[1], this._danger[2]);
    this.set1f('uIntensity', uIntensity);
    this.set1f('uTime', time);
    this.set1f('uKind', kind);
    this.set1f('uSeed', seed);
    this.set1f('uSafe', safe);
    this.set1f('uCrt', this.crt);
    if (!this._bg) {
      const c = this.game.config.backgroundColor;
      this._bg = c && c.red !== undefined ? [c.redGL, c.greenGL, c.blueGL] : [0.02, 0.024, 0.06];
    }
    this.set3f('uBg', this._bg[0], this._bg[1], this._bg[2]);
  }

  /**
   * Attach the pipeline to the scene's main camera and subscribe to EVT.GLITCH_START / GLITCH_END on game.events
   * (sets intensity for the event's duration). Unsubscribes automatically on scene shutdown.
   * @param {Phaser.Scene} scene
   * @param {{menu?:boolean}} [o] menu: CRT tube only (no threat / speed / crash uniforms; glitch events still apply).
   * @returns {() => void} uninstall function.
   */
  static install(scene, o = {}) {
    const cam = scene.cameras.main;
    const game = scene.game;
    cam.setPostPipeline(GLITCH_PIPELINE_KEY);
    const find = () => {
      const r = cam.getPostPipeline(GLITCH_PIPELINE_KEY);
      return Array.isArray(r) ? r[0] : r;
    };
    const first = find();
    if (first) { first.fxScene = scene; first.menu = !!o.menu; }
    markTube(scene); // Scanlines.js skips its duplicate scanline/vignette image when the shader owns the tube
    // Effects OFF draws nothing the camera would not: skip the full-screen pass (onPreRender only runs while active, so
    // this check lives on the scene's frame instead).
    const gate = () => {
      const pl = find();
      if (!pl) return;
      const lvl = effectsScale(pl._settings(), isReducedMotion(game));
      pl.active = passWanted(lvl, pl.ev ? 1 : pl.intensity);
    };
    gate();
    scene.events.on('prerender', gate);
    const onStart = (p) => { const pl = find(); if (pl && pl.startEvent) pl.startEvent(p); };
    const onEnd = (p) => { const pl = find(); if (pl && pl.endEvent) pl.endEvent(p && p.id); };
    game.events.on(EVT.GLITCH_START, onStart);
    game.events.on(EVT.GLITCH_END, onEnd);
    let done = false;
    const uninstall = () => {
      if (done) return;
      done = true;
      game.events.off(EVT.GLITCH_START, onStart);
      game.events.off(EVT.GLITCH_END, onEnd);
      scene.events.off('prerender', gate);
      scene.events.off('shutdown', uninstall);
      scene.events.off('destroy', uninstall);
      try { cam.resetPostPipeline(); } catch (e) { /* camera already destroyed */ }
    };
    scene.events.once('shutdown', uninstall);
    scene.events.once('destroy', uninstall);
    return uninstall;
  }
}
