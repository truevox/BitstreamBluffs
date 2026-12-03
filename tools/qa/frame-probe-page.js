/*
 * Page-side half of tools/qa/frame-probe.mjs (plain script; loaded with page.addInitScript AFTER tools/sim/browser.js and
 * tools/sim/shots-page.js). Self-contained on purpose: it only imports modules that exist in BOTH the cosmetic tree and the
 * pre-cosmetic baseline (events, constants, services), so the same helper can drive either tree's dev server.
 *
 *   await window.__frameProbe.run({ seed, mask, frames, warmup, hops, god, patch })  ->  { ms:[], cpu:[], info:{} }
 *
 * Every measured frame = one fixed 1/60 s Phaser game.step() (update + REAL render of all scenes) followed by a 1x1
 * gl.readPixels, which blocks until the GPU has finished the frame. `ms` = step + readPixels, `cpu` = step only (JS + command
 * submission). Settings (effects level etc.) are NOT touched here: the Node side seeds localStorage `bb.settings` before boot.
 */
(() => {
  'use strict';
  const DT = 1000 / 60;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const newPad = () => ({
    push: false, tilt: 0, tuck: false, brake: false, hop: false, reset: false, heli: 0, airBrake: false, parachute: false, pause: false,
    lastSource: 'keyboard', pressed: { hop: false, reset: false, pause: false, airBrake: false, parachute: false, confirm: false },
  });

  async function run(o = {}) {
    const seed = o.seed || 'frame-probe-1';
    const frames = o.frames || 900;
    const warmup = o.warmup == null ? 120 : o.warmup;
    const [ev, con] = await Promise.all([import('/src/events.js'), import('/src/constants.js')]);
    const { EVT } = ev; const { REG } = con;
    const game = window.__bbGame;
    game.loop.stop();
    const { createServices } = await import('/src/services.js');
    try { await createServices(game); } catch (e) { /* already booted */ }
    for (const k of ['RunScene', 'UIScene', 'PauseScene', 'GameOverScene', 'TitleScene', 'ModDraftScene']) { try { game.scene.stop(k); } catch (e) { /* ignore */ } }
    const audio = game.registry.get(REG.AUDIO);
    if (audio) for (const k of ['playSfx', 'glitch', 'setSpeed', 'setIntensity', 'startMusic', 'stopMusic', 'duckMusic', 'unlock']) audio[k] = () => {};
    game.registry.set(REG.AUDIO, null);
    await sleep(250);
    const env = { game, pad: newPad(), scene: null, t: 0, hints: [] };
    const gl = game.renderer && game.renderer.gl;
    const px = new Uint8Array(4);
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null;

    game.registry.set(REG.SEED, seed);
    game.registry.set(REG.LAST_RECORD, null);
    game.registry.set(REG.BIOME_MASK, o.mask == null ? 1 : o.mask);
    game.scene.start('RunScene', { seed, dailyRuleId: 'none' });
    const step = (render, flush) => {
      env.t += DT;
      const t0 = performance.now();
      if (render) game.step(env.t, DT); else game.headlessStep(env.t, DT);
      const t1 = performance.now();
      if (flush && gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t2 = performance.now();
      return [t1 - t0, t2 - t0];
    };
    let clock = Date.UTC(2026, 0, 5, 12, 0, 0);
    Date.now = () => clock;
    const tick = (render, flush) => { clock += DT; return step(render, flush); };
    for (let i = 0; i < 8; i++) tick(false, false);
    game.events.emit(EVT.RUN_START, { seed });
    const scene = game.scene.getScene('RunScene');
    scene.inputRouter = { poll: () => env.pad, setEnabled() {} };
    scene.dailyMods = {}; scene.dailyRuleId = 'none';
    env.scene = scene;
    // page-side monkeypatch hook for per-effect profiling: a function body string taking (env, scene, game)
    if (o.patchSrc) (new Function('env', 'scene', 'game', o.patchSrc))(env, scene, game);

    // --ab: reversible per-effect switches, cycled in short blocks inside ONE page so machine-load drift hits every condition equally
    const ab = o.ab ? (() => {
      const names = o.ab; const cam = scene.cameras.main; const own = (obj, ms) => ({ off: () => { if (obj) for (const m of ms) obj[m] = () => {}; }, on: () => { if (obj) for (const m of ms) delete obj[m]; } });
      const sw = {
        atmo: own(scene.bg && scene.bg.atmo, ['drawAmbient', 'drawTunnel', 'drawShootingStar']),
        bsodWall: { off: () => { if (scene.bsodWall) { scene.bsodWall.update = () => {}; scene.bsodWall.hide && scene.bsodWall.hide(); } }, on: () => { if (scene.bsodWall) delete scene.bsodWall.update; } },
        echoes: own(scene.echoes, ['update']),
        shimmer: own(scene.fx, ['shimmer', 'aura', 'suction']),
      };
      return { names, sw, cam, key: null };
    })() : null;
    let abPipe = null;
    if (ab) { const gp = await import('/src/shaders/GlitchPipeline.js'); abPipe = gp.GLITCH_PIPELINE_KEY; ab.crtOn = () => { ab.cam.setPostPipeline(abPipe); const r = ab.cam.getPostPipeline(abPipe); const pl = Array.isArray(r) ? r[0] : r; if (pl) { pl.fxScene = scene; pl.menu = false; } }; ab.crtOff = () => ab.cam.resetPostPipeline(); }
    let abCrt = true;
    const abApply = (cond) => {
      for (const k of Object.keys(ab.sw)) ab.sw[k].on();
      const wantCrt = !(cond === 'noCrt' || cond === 'allOff');
      if (wantCrt !== abCrt) { if (wantCrt) ab.crtOn(); else ab.crtOff(); abCrt = wantCrt; }
      if (cond === 'allOff') for (const k of Object.keys(ab.sw)) ab.sw[k].off();
      else if (cond.startsWith('no') && cond !== 'noCrt') ab.sw[cond[2].toLowerCase() + cond.slice(3)].off();
    };
    const abRes = {}; const block = o.abBlock || 15;
    const st = { lastHop: -1e9 };
    const hopPolicy = window.__shots.hopPolicy;
    const ms = []; const cpu = []; const info = { renderer, crashFrames: 0, minBsodGap: null, hops: 0, god: !!o.god, restarts: 0 };
    const total = warmup + frames;
    for (let f = 0; f < total; f++) {
      const s = scene.sled;
      if (s) {
        if (o.god) s.invulnerableMs = 1e9;
        // push whenever slow, hop at hazards (the shared policy) plus a periodic hop for visual variety
        if (s.speed < 90) { env.pad.push = true; }
        hopPolicy(env, st);
        if (env.pad.hop) info.hops++;
        else if (s.grounded && (f % (o.hopEvery || 150)) === 100 && env.t - st.lastHop > 700) { env.pad.hop = true; env.pad.pressed.hop = true; st.lastHop = env.t; info.hops++; }
      }
      // BSOD threat: the scripted sled outruns the wall, so at frame bsodAt pull the wall back to bsodGap px behind the sled
      // (a page-side poke of the probe run only; the threat then stays in view for most of the sample). 0 disables.
      if (o.bsodGap > 0 && f === warmup + (o.bsodAt == null ? 60 : o.bsodAt) && scene.bsod && scene.bsodState && Number.isFinite(scene.bsodState.gapPx)) {
        scene.bsod.wallX += scene.bsodState.gapPx - o.bsodGap; info.bsodPokedAt = f;
      }
      const r = tick(o.render !== false, o.render !== false);
      try { const pr = scene.bsodState && scene.bsodState.proximity01; if (Number.isFinite(pr)) { info.maxProximity = Math.max(info.maxProximity || 0, pr); if (pr > 0 && f >= warmup) info.threatFrames = (info.threatFrames || 0) + 1; } } catch (e) { /* ignore */ }
      env.pad.hop = false; env.pad.pressed.hop = false; env.pad.push = false;
      if (f >= warmup) { ms.push(r[1]); cpu.push(r[0]); }
      if (ab && f >= warmup) {
        const fi = f - warmup;
        // record the frame under the condition that was ACTIVE for it (applied at block start, below)
        const act = ab.active; if (act) { const rec = abRes[act] || (abRes[act] = { ms: [], cpu: [] }); if (fi % block !== 0) { rec.ms.push(r[1]); rec.cpu.push(r[0]); } }
      }
      if (ab && f >= warmup - 1) {
        const fi2 = f + 1 - warmup;
        if (fi2 >= 0 && fi2 % block === 0) {
          const cond = ab.names[Math.floor(fi2 / block) % ab.names.length]; ab.active = cond; abApply(cond);
          try { if (scene.bsodState && Number.isFinite(scene.bsodState.gapPx) && scene.bsodState.gapPx > 2200) scene.bsod.wallX += scene.bsodState.gapPx - (o.bsodGap || 1200); } catch (e) { /* ignore */ }
        }
      }
      if (scene.crashed) { info.crashFrames++; if (o.stopOnCrash) { info.endedAt = f; break; } }
      try { const gap = scene.bsodState && Number.isFinite(scene.bsodState.gapPx) ? scene.bsodState.gapPx : null; if (gap != null) info.minBsodGap = info.minBsodGap == null ? gap : Math.min(info.minBsodGap, gap); } catch (e) { /* ignore */ }
    }
    try { info.distM = Math.round((scene.sled.x - scene.startX) / con.PIXELS_PER_METER); info.speed = Math.round(scene.sled.speed); } catch (e) { /* ignore */ }
    try { info.settings = { ...game.registry.get(REG.SETTINGS) }; } catch (e) { /* ignore */ }
    try { info.bsodState = scene.bsodState ? JSON.parse(JSON.stringify(scene.bsodState)) : null; } catch (e) { /* ignore */ }
    try { info.canvas = [game.canvas.width, game.canvas.height]; } catch (e) { /* ignore */ }
    info.crashed = !!scene.crashed;
    return { ms, cpu, info, ab: ab ? abRes : null };
  }

  window.__frameProbe = { run };
})();
