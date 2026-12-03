/*
 * Page-side half of tools/qa/gallery.mjs (plain script, loaded with page.addInitScript AFTER tools/sim/browser.js and
 * tools/sim/shots-page.js, which pin Date / Math.random and expose window.__shots.frame / loadMods).
 *
 * Every scenario leaves the game paused on the frame to capture (Phaser loop stopped, rendered with game.step), and
 * returns a small meta object; the Node side then takes the screenshot. All time is the harness clock (1/60 s steps),
 * so before/after galleries of the same seed are comparable.
 */
(() => {
  'use strict';
  const S = () => window.__shots;
  const DT = 1000 / 60;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const BIOMES = [
    { bit: 1, id: 'debutmont', seed: 'biome-debutmont-1', sector: 3 },
    { bit: 2, id: 'garbage-dump-glacier', seed: 'biome-garbage-dump-glacier-0', sector: 13 },
    { bit: 4, id: 'pyramid-peak', seed: 'biome-pyramid-peak-0', sector: 7 },
    { bit: 8, id: 'underwater-mountain', seed: 'biome-underwater-mountain-0', sector: 13 },
    { bit: 16, id: 'crystal-cavern', seed: 'biome-crystal-cavern-0', sector: 4 },
    { bit: 32, id: 'space-mountain', seed: 'biome-space-mountain-0', sector: 4 },
    { bit: 64, id: 'candy-cane-canyon', seed: 'biome-candy-cane-canyon-0', sector: 10 },
    { bit: 128, id: 'sky-jellyfish-mountain', seed: 'biome-sky-jellyfish-mountain-1', sector: 7 },
    { bit: 256, id: 'steampunk-slopes', seed: 'biome-steampunk-slopes-0', sector: 13 },
    { bit: 512, id: 'micro-mountain', seed: 'biome-micro-mountain-0', sector: 7 },
    { bit: 1024, id: 'vertigo-vents', seed: 'biome-vertigo-vents-0', sector: 28 },
  ];

  const newPad = () => ({
    push: false, tilt: 0, tuck: false, brake: false, hop: false, reset: false, heli: 0, airBrake: false,
    parachute: false, pause: false, lastSource: 'keyboard',
    pressed: { hop: false, reset: false, pause: false, airBrake: false, parachute: false, confirm: false },
  });

  let env = null;
  let mods = null;
  const scn = (k) => window.__bbGame.scene.getScene(k);
  const active = (k) => window.__bbGame.scene.isActive(k);

  /** Stop the real loop, apply settings, tear down every scene except (optionally) Title. */
  async function init(o = {}) {
    mods = await S().loadMods();
    const game = window.__bbGame;
    game.loop.stop();
    const { updateSetting, createServices } = await import('/src/services.js');
    try { await createServices(game); } catch (e) { /* already booted */ }
    updateSetting(game, 'palette', 'default');
    updateSetting(game, 'reduceMotion', o.reduced ? 'on' : 'off');
    try { const cr = await import('/src/systems/CosmeticRandom.js'); cr.seedCosmeticRandom(65); } catch (e) { /* older tree */ }
    env = { game, t: performance.now(), pad: newPad(), hints: [], scene: null };
    return env;
  }
  /** n frames; the last `render` of them are fully rendered, the rest headless. */
  function step(n, render = 2) {
    for (let i = 0; i < n; i++) S().frame(env, i >= n - render);
  }
  /** step until pred() or maxFrames; returns whether pred became true. */
  function until(pred, maxFrames, render = 0) {
    for (let i = 0; i < maxFrames; i++) {
      try { if (pred()) return true; } catch (e) { /* scene not ready */ }
      S().frame(env, i >= maxFrames - render);
    }
    try { return !!pred(); } catch (e) { return false; }
  }

  async function startRun(seed, mask) {
    const game = env.game;
    const { REG } = mods;
    for (const k of ['RunScene', 'UIScene', 'PauseScene', 'GameOverScene', 'TitleScene', 'ModDraftScene']) { try { game.scene.stop(k); } catch (e) { /* ignore */ } }
    await sleep(250);
    game.registry.set(REG.SEED, seed);
    game.registry.set(REG.LAST_RECORD, null);
    game.registry.set(REG.BIOME_MASK, mask == null ? 1 : mask);
    game.scene.start('RunScene', { seed, dailyRuleId: 'none' });
    step(8, 0);
    game.events.emit(mods.EVT.RUN_START, { seed });
    const scene = scn('RunScene');
    scene.inputRouter = { poll: () => env.pad, setEnabled() {} };
    scene.dailyMods = {}; scene.dailyRuleId = 'none';
    env.scene = scene;
    return scene;
  }

  // ------------------------------------------------------------------ scenarios
  const sc = {};

  /** Title after the power-on intro settles. opts.menu: label of a row to activate afterwards. */
  sc.title = async (o) => {
    await init(o);
    step(o.frames || 260, 2);
    const meta = { scene: 'TitleScene', frames: o.frames || 260 };
    if (o.menu) {
      const t = scn('TitleScene');
      const i = t.menu.items.findIndex((x) => x.label === o.menu);
      if (i < 0) throw new Error('no title row ' + o.menu);
      t.menu.activate(i);
      step(o.after || 45, 2);
      meta.view = o.menu;
    }
    return meta;
  };

  /** Mid-run gameplay in a biome (real generator; the sled is pinned onto the biome then released into the air). */
  sc.biome = async (o) => {
    await init(o);
    const b = BIOMES.find((x) => x.id === o.id);
    const con = await import('/src/constants.js');
    const { SECTOR_M } = await import('/src/systems/TerrainGenerator.js');
    const PPM = con.PIXELS_PER_METER;
    const scene = await startRun(b.seed, b.bit);
    const targetX = (b.sector + 0.6) * SECTOR_M * PPM;
    const pin = () => {
      scene.streamTerrain(targetX);
      const gy = scene.terrain.heightAt(targetX);
      if (Number.isFinite(gy)) scene.sled.setPose(targetX, gy - 15, scene.slopeAt(targetX), 40, 0);
      scene.startX = targetX - b.sector * SECTOR_M * PPM;
      scene.sled.invulnerableMs = 1e9;
    };
    for (let i = 0; i < 50; i++) { pin(); step(1, 0); }
    // release: a fast, slightly rising launch so the shot is airborne (hop-like), invulnerable so no hazard ends it
    const gy = scene.terrain.heightAt(targetX);
    scene.sled.setPose(targetX, gy - 40, scene.slopeAt(targetX), 260, -140);
    scene.sled.invulnerableMs = 1e9;
    step(o.air == null ? 14 : o.air, 2);
    return { scene: 'RunScene', biome: scene.terrain.biomeAtX(scene.sled.x), wantBiome: b.id, seed: b.seed, mask: b.bit,
      sector: scene.terrain._sectorOf(scene.sled.x), grounded: !!scene.sled.grounded, speed: Math.round(scene.sled.speed) };
  };

  /** Arcade bridge: all themed biomes enabled (mask 2046), midway through the first bridge after Debutmont. */
  sc.bridge = async (o) => {
    await init(o);
    const con = await import('/src/constants.js');
    const PPM = con.PIXELS_PER_METER;
    const seed = o.seed || 'gallery-bridge';
    const mask = o.mask == null ? 2046 : o.mask; const scene = await startRun(seed, mask);
    const ter = scene.terrain;
    let bridge = null; let prev = ter.biomeAtX(0); let a = null;
    for (let x = 0; x < 90000 && !bridge; x += 10) {
      const id = ter.biomeAtX(x);
      if (id === null && prev !== null) a = x;
      if (id !== null && prev === null && a !== null) bridge = { startX: a, endX: x };
      prev = id;
    }
    if (!bridge) throw new Error('no bridge found');
    const targetX = bridge.startX + (o.frac || 0.5) * (bridge.endX - bridge.startX);
    const pin = () => {
      scene.streamTerrain(targetX);
      const gy = scene.terrain.heightAt(targetX);
      if (Number.isFinite(gy)) scene.sled.setPose(targetX, gy - 15, scene.slopeAt(targetX), 40, 0);
      scene.startX = targetX - 1000 * PPM;
      scene.sled.invulnerableMs = 1e9;
    };
    for (let i = 0; i < 50; i++) { pin(); step(1, 0); }
    const gy = scene.terrain.heightAt(targetX);
    scene.sled.setPose(targetX, gy - 30, scene.slopeAt(targetX), 260, -80);
    scene.sled.invulnerableMs = 1e9;
    step(10, 2);
    return { scene: 'RunScene', seed, mask, bridgeM: [Math.round(bridge.startX / PPM), Math.round(bridge.endX / PPM)], biome: ter.biomeAtX(scene.sled.x) };
  };

  /** A stock run, optionally paused. */
  sc.pause = async (o) => {
    await init(o);
    const scene = await startRun('gallery-pause', 1);
    step(200, 0);
    scene.pauseRun();
    step(40, 2);
    return { scene: 'PauseScene', pauseActive: active('PauseScene'), seed: 'gallery-pause' };
  };

  /** BSOD wall very close behind the sled, not yet killing. */
  sc.bsodClose = async (o) => {
    await init(o);
    const scene = await startRun('gallery-bsod', 1);
    step(200, 0);
    const pinWall = () => {
      const left = scene.sled.body.bounds.min.x;
      scene.bsod.wallX = left - (o.gap || 34);
    };
    for (let i = 0; i < 20; i++) { pinWall(); step(1, i >= 18 ? 1 : 0); }
    return { scene: 'RunScene', seed: 'gallery-bsod', caught: !!scene.bsodCaught, crashed: !!scene.crashed,
      gapPx: Math.round(scene.sled.body.bounds.min.x - scene.bsod.wallX) };
  };

  /** Drive a stock run into the BSOD wall; returns the scene at the crash (offset frames after) or Game Over. */
  async function crashRun(seed) {
    const scene = await startRun(seed, 1);
    step(200, 0);
    scene.bsod.wallX = scene.sled.body.bounds.min.x - 2;
    scene.bsod.wallSpeedPxS = 10000;
    const ok = until(() => scene.crashed, 120);
    return { scene, ok };
  }

  sc.crash = async (o) => {
    await init(o);
    const { scene, ok } = await crashRun('gallery-crash');
    if (!ok) throw new Error('never crashed');
    step(o.after == null ? 10 : o.after, 2);
    return { scene: 'RunScene', crashed: !!scene.crashed, crashTimerMs: Math.round(scene.crashTimerMs || 0), seed: 'gallery-crash' };
  };

  sc.gameover = async (o) => {
    await init(o);
    const { ok } = await crashRun('gallery-gameover');
    if (!ok) throw new Error('never crashed');
    if (!until(() => active('GameOverScene'), 200)) throw new Error('no GameOverScene');
    const go = scn('GameOverScene');
    // let the board qualifier resolve (real async work) while stepping the reveal
    for (let i = 0; i < 40 && go._reportBoardPending !== false; i++) { step(10, 0); await sleep(50); }
    if (go.entry && !o.entry) { go.skipEntry(); step(10, 0); }
    // #495 states: o.entry forces the initials entry (a fresh profile has too few runs to qualify), o.bank gives the
    // player Shards so the single offer slot shows (nudge or SHOP hint), o.details opens the DETAILS tab.
    if (o.entry && !go.entry) { go._showEntry(); step(10, 0); }
    if (o.bank) {
      const prof = go.registry.get('profile') || {};
      go.registry.set('profile', { ...prof, bank: o.bank });
      go._syncNudge(); if (!go.nudgeText && go._anythingAffordable()) go._buildShopHint();
    }
    step(o.frames || 240, 0);
    if (o.details) { go._setTab('details'); step(4, 0); }
    const meta = { scene: 'GameOverScene', boardPending: go._reportBoardPending, entry: !!go.entry, seed: 'gallery-gameover' };
    if (o.report) {
      go._openLocalReport();
      step(60, 0);
      meta.report = !!go.ghostView;
      if (!go.ghostView) throw new Error('report view did not open');
    }
    step(2, 2);
    return meta;
  };

  window.__gallery = { run: (name, o) => sc[name](o || {}), BIOMES };
})();
