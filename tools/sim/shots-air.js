/*
 * Page-side airborne-framing survey (window.__shotsAir.run). Loaded by tools/sim/shots.mjs (mode "air").
 * Drives hop-policy runs and, for every airborne frame, measures how much terrain the camera actually shows:
 *   heightPx      ground under the rider minus rider y (world px)
 *   underVisible  the ground directly under the rider is inside the view
 *   colFrac       share of 32 evenly spaced screen columns whose terrain surface is inside the view
 * Options: {seeds, maxSec, shots:false, trace:N (per-frame camera rows for the N frames before the peak), traceAfter:N (and N after)}
 * and screenshots the highest air of each seed (the worst "nothing but numbers" frame).
 */
(() => {
  'use strict';
  const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))]; };
  const r2 = (v) => Math.round(v * 100) / 100;
  const COLS = 32;

  function measure(sc) {
    const s = sc.sled; const v = sc._view; const H = sc.heightFn;
    if (!v || !H) return null;
    const gy = H(s.x);
    let inView = 0;
    for (let i = 0; i < COLS; i++) {
      const x = v.left + ((i + 0.5) / COLS) * (v.right - v.left);
      const y = H(x);
      if (Number.isFinite(y) && y >= v.top && y <= v.bottom) inView++;
    }
    return { heightPx: gy - s.y, underVisible: gy >= v.top && gy <= v.bottom, colFrac: inView / COLS, zoom: sc.cameras.main.zoom };
  }

  async function run(o) {
    const S = window.__shots;
    const seeds = o.seeds || ['sim-01', 'sim-02', 'sim-03', 'sim-04', 'sim-05', 'sim-06'];
    const air = []; const ground = []; const shots = []; const traces = [];
    let airFrames = 0; let blindFrames = 0; let bareFrames = 0;
    for (const seed of seeds) {
      const env = await S.boot(seed); const st = { lastHop: -1e9 };
      let best = null; let bestF = -1; let peak = 0; let jumpPeak = 0; let replayFrom = null;
      const frames = [];
      for (let f = 0; f < 60 * (o.maxSec || 120); f++) {
        S.hopPolicy(env, st);
        S.frame(env, false);
        const sc = env.scene; const s = sc.sled;
        if (sc.crashed || sc.pendingCrash) break;
        const m = measure(sc); if (!m) continue;
        if (s.grounded) { ground.push(m.colFrac); continue; }
        airFrames++;
        if (!m.underVisible) blindFrames++;
        if (m.colFrac < 0.25) bareFrames++;
        air.push(m);
        if (m.heightPx > peak) { peak = m.heightPx; best = m; bestF = f; }
      }
      frames.push(bestF);
      if (best && o.shots !== false) {
        // replay the seed to the peak frame and render it (the run is deterministic)
        const env2 = await S.boot(seed); const st2 = { lastHop: -1e9 };
        const tr = [];
        const endF = bestF + (o.traceAfter | 0);
        for (let f = 0; f <= endF; f++) {
          S.hopPolicy(env2, st2); S.frame(env2, f >= bestF - 2 && f <= bestF);
          if (f === bestF) { const mp = measure(env2.scene); await window.__shot(`air-peak-${seed}`, { seed, frame: bestF, heightPx: Math.round(mp.heightPx), underVisible: mp.underVisible, colFrac: r2(mp.colFrac), zoom: mp.zoom }); shots.push({ seed, heightPx: Math.round(mp.heightPx), colFrac: r2(mp.colFrac) }); }
          if (env2.scene.crashed) break;
          if (o.trace && f > bestF - (o.trace | 0)) {
            const sc = env2.scene; const s = sc.sled; const cam = sc.cameras.main; const z = cam.zoom; const mm = measure(sc);
            const riderY = (s.y - cam.scrollY - cam.height / 2) * z + cam.height / 2;
            tr.push({ f, g: s.grounded ? 1 : 0, h: Math.round(mm.heightPx), vy: Math.round(s.vy), z, fit: r2(sc._groundFitZ ?? 0), riderY: Math.round(riderY), groundY: Math.round(riderY + mm.heightPx * z), col: r2(mm.colFrac) });
          }
        }
        if (tr.length) traces.push({ seed, rows: tr });
      }
    }
    const hs = air.map((m) => m.heightPx); const cf = air.map((m) => m.colFrac);
    const summary = {
      airFrames, groundFrames: ground.length,
      airShare: r2(airFrames / Math.max(1, airFrames + ground.length)),
      groundUnderRiderOffscreen: r2(blindFrames / Math.max(1, airFrames)),
      airFramesUnderQuarterTerrain: r2(bareFrames / Math.max(1, airFrames)),
      heightPx: { p50: Math.round(q(hs, 0.5)), p90: Math.round(q(hs, 0.9)), p99: Math.round(q(hs, 0.99)), max: Math.round(Math.max(...hs)) },
      airColFrac: { p10: r2(q(cf, 0.1)), p50: r2(q(cf, 0.5)) },
      groundColFrac: { p10: r2(q(ground, 0.1)), p50: r2(q(ground, 0.5)) },
      shots, ...(traces.length ? { traces } : {}),
    };
    console.log('[air]', JSON.stringify(summary));
    return summary;
  }
  window.__shotsAir = { run, measure };
})();
