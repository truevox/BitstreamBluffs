/**
 * P1 #75: presentation-only, source-locked playable attract intro.
 *
 * Extends the production RunScene without changing its source-pinned, historical simulation.
 * The ordinary RunScene path is always delegated to super unchanged. The demo branch still
 * calls authoritative seekTo() with full trace/checkpoint verification, never bypassing it.
 */
import { RunScene } from './RunScene.js';
import { ATTRACT_DEMO_SOURCE } from '../systems/replay/AttractDemo.js';
import { SEEK_BUDGET_MS } from '../systems/replay/Takeover.js';
import { EVT } from '../events.js';

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export class PlayableAttractRunScene extends RunScene {
  _takeoverPreludeStep() {
    const t = this.takeover;
    if (!t || t.phase !== 'seeking' || t.descriptor?.source !== ATTRACT_DEMO_SOURCE)
      return super._takeoverPreludeStep();
    if (this._leaving) return;

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // Visible two-second 120Hz replay; use the real Matter RunScene, not an independent scene simulator.
    // The maximum of six ticks/frame prevents a slow display from fast-forwarding through the demo.
    const tickMs = Number.isFinite(this.simClock?.tickMs) && this.simClock.tickMs > 0
      ? this.simClock.tickMs : 1000 / 120;
    t.demoSeekAccumulatorMs = (Number.isFinite(t.demoSeekAccumulatorMs) ? t.demoSeekAccumulatorMs : 0)
      + clamp(Number.isFinite(this._frameDt) ? this._frameDt : 16.7, 0, 50);
    const maxTicks = Math.min(6, Math.floor(t.demoSeekAccumulatorMs / tickMs));
    if (maxTicks < 1) { this.renderFrame(0); return; }
    t.demoSeekAccumulatorMs -= maxTicks * tickMs;

    // DO NOT disable replay verification: any desync must abort to the safe Title fallback.
    const r = this.seekTo(t.targetTick, { maxTicks, budgetMs: SEEK_BUDGET_MS });
    if (Number.isFinite(r.steps) && r.steps < maxTicks)
      t.demoSeekAccumulatorMs += (maxTicks - r.steps) * tickMs;
    t.seekMs += (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    t.seekTicks += r.steps;
    t.seekFrames++;
    if (r.desync) { this._abortTakeover('desync', r); return; }
    if (r.crashed) { this._abortTakeover('prefix-crash', r); return; }

    this.renderFrame(0);
    try { this.inputRouter?.poll(); } catch { /* input is only drained; simulation stayed verified */ }
    if (r.done) {
      this._finishSeek();
      if (this.takeover?.phase === 'ready') this._takeoverGo();
      return;
    }
    this.game.events.emit(EVT.TAKEOVER_STATE, {
      phase: 'seeking', tick: r.tick, target: t.targetTick,
      pct: Math.floor(100 * r.tick / t.targetTick), source: ATTRACT_DEMO_SOURCE,
    });
  }

  _takeoverGo() {
    if (this.takeover?.descriptor?.source === ATTRACT_DEMO_SOURCE)
      try { this.inputRouter?.clearForHandoff?.(); } catch { /* existing super handoff drains input too */ }
    return super._takeoverGo();
  }
}
