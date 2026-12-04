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
    // o.level: a profile at that Sync Level with every biome up to it unlocked (so Profile has signature toggles)
    if (o.level) {
      const t0 = scn('TitleScene');
      const lv = (t0.registry.get('content')?.progression?.levels || []);
      const row = lv.find((l) => l.level === o.level);
      t0.registry.set('profile', { ...(t0.registry.get('profile') || {}), xp: row ? row.xpMin : 0, level: o.level, bank: o.bank ?? 1500,
        pendingBiomes: lv.filter((l) => l.biome && l.level <= o.level).map((l) => l.biome) });
    }
    if (o.menu || o.more) {
      const t = scn('TitleScene');
      let i = o.menu ? t.menu.items.findIndex((x) => x.label === o.menu) : -1;
      if (i < 0) {
        // #494: supporting rows live under MORE; open it, then (for o.menu) pick the row inside it
        t.menu.activate(t.menu.items.findIndex((x) => x.label === 'MORE'));
        step(40, 2);
        meta.view = 'MORE';
        if (o.menu) {
          const j = t.view.menu.items.findIndex((x) => x.label === o.menu);
          if (j < 0) throw new Error('no title row ' + o.menu);
          t.view.menu.activate(j);
          step(o.after || 45, 2);
          meta.view = o.menu;
        }
      } else {
        t.menu.activate(i);
        step(o.after || 45, 2);
        meta.view = o.menu;
      }
    }
    if (o.jukebox) { scn('TitleScene').jukebox._toggleQueue(); step(10, 2); meta.jukebox = true; }
    // o.call: call a method on the open view (e.g. Profile's _openSignatures); o.down: press DOWN n times on the view
    if (o.call) {
      // one method name, or a list called in turn (each may be async, e.g. the Shop's archive manager)
      for (const name of [].concat(o.call)) { const t = scn('TitleScene'); await t.view[name](); step(45, 2); }
      meta.call = o.call;
    }
    // o.scroll: scroll the open view's list window to that first row (clamped), the way a drag would
    if (o.scroll !== undefined) { const t = scn('TitleScene'); t.view.menu.scrollTo(o.scroll); step(20, 2); meta.scroll = t.view.menu.top; }
    if (o.down) { const t = scn('TitleScene'); for (let k = 0; k < o.down; k++) { t.view.handleAction('down'); step(4, 2); } step(20, 2); meta.down = o.down; }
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
    if (o.jukebox) { go.jukebox._toggleQueue(); step(10, 0); }
    if (o.tools) { go._openTools?.(); step(10, 0); }
    // phone follow-ups: open one Game Over modal by its opener (o.modal = 'ghosts' | 'ranks' | 'montage')
    if (o.modal) {
      const open = { ghosts: '_openGhosts', ranks: '_openLocalRankings', montage: '_openMontage' }[o.modal];
      if (!open || typeof go[open] !== 'function') throw new Error('no Game Over opener for ' + o.modal);
      go[open](); step(40, 0); await sleep(300); step(20, 0);
    }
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

  /**
   * #495 probe: Game Over in a named state, measured from the REAL scene (bounds of every drawn object against the
   * GameOverLayout rectangles), then an instant retry through that state. o.state: normal | entry | offer | details |
   * ranks | report | shop | tap. Returns {state, overlaps, outside, retried, scene}.
   */
  sc.gameover495 = async (o) => {
    await init(o);
    const { ok } = await crashRun('gallery-gameover');
    if (!ok) throw new Error('never crashed');
    if (!until(() => active('GameOverScene'), 200)) throw new Error('no GameOverScene');
    const go = scn('GameOverScene');
    for (let i = 0; i < 40 && go._reportBoardPending !== false; i++) { step(10, 0); await sleep(50); }
    if (go.entry) { go.skipEntry(); step(10, 0); }
    step(240, 0);
    const st = o.state || 'normal';
    if (st === 'entry') { go._showEntry(); step(10, 0); }
    if (st === 'offer') {
      go.registry.set('profile', { ...(go.registry.get('profile') || {}), bank: 400 });
      go._syncNudge(); step(4, 0);
    }
    if (st === 'details') { go._setTab('details'); step(4, 0); }
    if (st === 'ranks') { go._openLocalRankings(); step(30, 0); }
    if (st === 'report') { go._setTab('details'); step(4, 0); go._openLocalReport(); step(60, 0); }
    if (st === 'shop') { go._openShop({ requested: true }); step(10, 0); }
    // ---- measure
    const b = (obj) => { const r = obj.getBounds(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
    const named = [];
    const push = (name, obj) => { if (obj && obj.scene && obj.visible !== false && obj.alpha > 0) named.push({ name, ...b(obj) }); };
    push('title', go.title); push('crashLine', go.crashLine); push('rule', go.rule);
    push('left', go.left); push('right', go.right);
    go.buttons.forEach((x, i) => push('button' + i, x));
    (go.moreBtns || []).forEach((m) => push('more-' + m.id, m.btn));
    push('footer', go.footer); push('xp', go.xpText); push('level', go.levelText); push('rewards', go.rewardsText);
    push('shopHint', go.shopHint); push('nudge', go.nudgeText);
    named.push({ name: 'jukebox', ...go.jukebox.bounds });
    const hit = (a, c) => a.x < c.x + c.w - 0.01 && c.x < a.x + a.w - 0.01 && a.y < c.y + c.h - 0.01 && c.y < a.y + a.h - 0.01;
    const overlaps = [];
    for (let i = 0; i < named.length; i++) for (let j = i + 1; j < named.length; j++) {
      const a = named[i], c = named[j];
      const pair = [a.name, c.name].sort().join('|');
      if (hit(a, c)) overlaps.push(`${a.name} x ${c.name}`);
    }
    // Text objects inside the panels: none may leave the panel, and no two on the visible tab may overlap.
    const inner = [];
    const collect = (panel, c, tag) => {
      if (!c || c.visible === false) return;
      for (const ch of c.list || []) {
        if (ch.visible === false) continue;
        if (ch.main && typeof ch.main.text === 'string' && ch.main.text !== '' && ch.alpha > 0) inner.push({ tag, text: ch.main.text, ...b(ch) });
        else if (ch.list && !ch.zone) collect(panel, ch, tag);
      }
    };
    collect(go.left, go.left, 'left'); collect(go.right, go.right, 'right');
    const outside = [];
    const P = { left: b(go.left), right: b(go.right) };
    for (const t of inner) {
      const p = P[t.tag];
      if (t.x < p.x - 0.5 || t.x + t.w > p.x + p.w + 0.5 || t.y + t.h > p.y + p.h + 0.5) outside.push(`${t.tag}:${t.text}`);
    }
    // Neon text bounds include the 1px dark outline; shrink 1px for the overlap test so adjacent rows do not false-hit.
    const sh = (t) => ({ ...t, x: t.x + 1, y: t.y + 1, w: t.w - 2, h: t.h - 2 });
    const innerOver = [];
    for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) {
      if (inner[i].tag === inner[j].tag && hit(sh(inner[i]), sh(inner[j]))) innerOver.push(`${inner[i].text} x ${inner[j].text}`);
    }
    // ---- retry through this state (real key / pointer events)
    const key = (k, extra) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : k, bubbles: true, ...extra }));
    const before = { entry: !!go.entry, shopOpen: !!go.shopOpen, modal: !!go.ghostView };
    if (st === 'tap') go._onPointer({ x: 240, y: 190 }, []); else key(o.press === 'enter' && st !== 'entry' ? 'Enter' : ' ');
    step(40, 0);
    const retried = active('RunScene') || active('ModDraftScene');
    return { scene: 'GameOverScene', state: st, before, overlaps, outside, innerOver, retried, runScene: active('RunScene'), named: named.length, inner: inner.length };
  };

  window.__gallery = { run: (name, o) => sc[name](o || {}), step, BIOMES };
})();
