/**
 * OWNER: UI engineer.
 * Title / main menu, laid out as a synthwave arcade cabinet:
 *
 *   - the chrome SVG wordmark top-centre, over the retro sun (chromatic-split outline layers, a gentle wave,
 *     a passing glint and periodic glitch slices; all motion off under reduce motion);
 *   - one tagline and one status line (level, title, best) under it;
 *   - the menu on a glass panel on the grid floor, left: START RUN (the primary action, RESUME / BACKUP SAVE directly
 *     above it), DAILY RUN, AI LAB (after the first manual run, NEW tag), SHOP and MORE (seed / ghost link, leaderboard,
 *     profile, postcard, how to play, settings, museum in dev builds);
 *   - the TODAY card on the right: the daily challenge, its countdown and streak, and the mission pips;
 *   - the compact jukebox top-right and the control hint at the foot;
 *   - the sun, ranges, rider and grid left open in the centre column.
 *
 * Every rectangle comes from TitleLayout / TitleMoreLayout (overlap-tested in Jest; spec docs/ui/issue-494-title-hierarchy-final.md).
 *
 * Operable by keyboard, gamepad and touch/mouse. HOW TO PLAY: H, pad X/Y or SELECT, or MORE. After
 * ATTRACT_MS without input the cabinet goes into attract mode (panels dim, PRESS START blinks, the rider
 * throws tricks); any input restores it and is swallowed, so waking the cabinet never also fires a menu item.
 *
 * A start (START RUN, DAILY, seed) writes the seed and mask to the registry exactly as before, then warps the
 * backdrop and leaves through Motion.sceneTransition (a quick fade under reduce motion) into SCENES.RUN.
 */
import Phaser from 'phaser';
import { SCENES, REG, GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { EVT } from '../events.js';
import { DailyPatch } from '../systems/DailyPatch.js';
import {dailyEventForDateKey,dailyEventForDate} from '../systems/DailyEvents.js';
import { parseSeedMask } from '../systems/SaveStore.js';
import { maybeShowAnalyticsNotice } from '../ui/AnalyticsNotice.js';
import { onBoard, competingBoard } from '../systems/Ranking.js';
import { upgradeLoadoutForRun } from '../systems/PermanentUpgrades.js';
import { enabledBiomeMask } from '../systems/ProfileStore.js';
import { Theme } from '../ui/Theme.js';
import { NeonText } from '../ui/Neon.js';
import { measureText, ellipsize, wrapText } from '../ui/PixelFont.js';
import { Panel } from '../ui/Panel.js';
import { Button } from '../ui/Button.js';
import { MenuList } from '../ui/MenuList.js';
import { MenuInput } from '../ui/MenuInput.js';
import { Backdrop } from '../ui/Backdrop.js';
import { MissionRerollView } from '../ui/MissionRerollView.js';
import { rerollQuote } from '../systems/MissionReroll.js';
import { TITLE_BANDS, TITLE_HORIZON, overlaps, titleChaseText } from '../ui/MissionsLayout.js';
import { TITLE_BAND, TITLE_TAGLINE, TODAY, TODAY_INNER_W, titleRowIds, labRowVisible, titleMenuGeometry, titleMenuTextRects, titleSaveChips, compactTitleLayout, COMPACT_TITLE_JUKEBOX, playerLineText, missionPips, todayCardLayout, todayCardDesc } from '../ui/TitleLayout.js';
import { TitleMoreView } from '../ui/TitleMoreView.js';
import { useCompactLayout } from '../ui/TouchProfile.js';
import { GlitchPipeline } from '../shaders/GlitchPipeline.js';
import { addScanlines, playCrtPowerOn } from '../ui/Scanlines.js';
import { openDim, closeDim, sceneTransition, isReducedMotion, tweenProgress, Ease, clamp01 } from '../ui/Motion.js';
import { fxTier } from '../ui/FxGate.js';
import { artImage, hasArt, mixColor } from '../ui/MenuArt.js';
// HowToPlayView before Views: it extends Views' View lazily, so either order works, but keep the natural one.
import { HowToPlayView } from '../ui/HowToPlayView.js';
import { LeaderboardView, SettingsView, SeedView, ProfileView, ShopView, DailyModesView, DailyDraftEditorView, DailyDraftLeaderboardView, GhostLinkView } from '../ui/Views.js';
import { titleBadgeLayout } from '../ui/ProfileLayout.js';
import { randomSeed, idToLabel, fmtInt } from '../ui/Format.js';
import { uiSfx } from '../ui/Sound.js';
import { startRunOrDraft } from '../ui/ModDraftLayout.js';
import { JukeboxHUD } from '../ui/JukeboxHUD.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { guestPracticeLaunch } from '../systems/ghost/GuestPractice.js';
import { showTakeoverNotice } from '../ui/TakeoverNotice.js';
import { PostcardOpenView } from '../ui/PostcardOpenView.js';
import {consumePostcardLink} from '../systems/replay/PostcardLink.js';
import { POSTCARD_AUTO_SHARE_KEY } from '../systems/replay/PostcardAutoShare.js';
import { launchTakeover } from '../ui/TakeoverLauncher.js';
// Savestate tooling is lazy: it is only needed once the resume chip / pause menu is used, not to reach the Title.
const suspendController=()=>import('../systems/savestate/manualSuspendController.js');
import {requestSuspendBackupDownload} from '../systems/savestate/suspendBackupDownload.js';
import { hintRow, PRESS_AGAIN } from '../ui/HintGrammar.js';
import {suspendFailureText} from '../systems/savestate/suspendText.js';
import physicsAttractReel from '../data/attractPhysicsReel.json';
import attractDemoTape from '../data/attractDemoTape.json';
import { buildAttractDemoDescriptor, canLaunchAttractDemo } from '../systems/replay/AttractDemo.js';

/** Safe save actions sit directly above START RUN (TitleLayout.saveSpot): one full chip, or BACKUP SAVE + CLEAR OLD SAVE
 * side by side for an incompatible save. They never block the animated rider in the centre. Readonly peek NEVER
 * claims a save or exposes stored bytes.
 */
const SAVE_FULL=titleSaveChips(false).full;
const hasPendingAttractIntent = (registry) => Boolean(
	registry?.get?.(REG.GUEST_PRACTICE) || registry?.get?.(REG.GHOST_REPLAY) ||
	registry?.get?.(REG.TAKEOVER) || registry?.get?.(POSTCARD_AUTO_SHARE_KEY)
);

/** Idle time before attract mode. */
export const ATTRACT_MS = 20000;
/** Input arriving this soon after attract mode ends is the same press that woke it: swallowed. */
const WAKE_SWALLOW_MS = 220;
/** Phaser.BlendModes.ADD. */
const BLEND_ADD = 1;
/** Logo depth: above the backdrop and the panels' glow, below views and the dim. */
const LOGO_DEPTH = 5;

const HINT_TEXT = hintRow([{ keys: ['↑↓'], label: 'SELECT' }, { keys: ['ENTER', 'A'], label: 'CONFIRM' }, { keys: ['H', 'X'], label: 'HOW TO PLAY' }]);
/** Phone (compact) footer: what to tap, not key names (a phone has no ENTER or H). */
const HINT_TEXT_COMPACT = 'TAP A ROW TO CHOOSE.  TAP TODAY OR MISSIONS FOR MORE.';
// #85 limited Museum preview: no saved-data reads or physics execution.
export const MUSEUM_GALLERY_PATH = 'tools/museum-of-bad-physics.html';
import { showStorageNotices } from '../ui/StorageNotice.js';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super(SCENES.TITLE);
  }

  create() {
    this.starting = false;
    this.compact = useCompactLayout(this); // #496: phone landscape gets the 32 px compact Title
    this._compactLayout = null;
    this.view = null;
    this.dim = null;
    this.attract = false;
    this.attractExitAt = -Infinity;
    this._resetIdleClock();
    this.glitchUntil = 0;
    this.nextGlitch = 2600;
    this.nextGlint = 1800;
    this.padSelectPrev = false;
    const theme = (this.theme = new Theme(this));
    theme.bind((pal) => this.cameras.main.setBackgroundColor(pal.bg));
    // Horizon at 150: the sun sits behind the logo and the ranges fill the band between the logo and the
    // menu. The rider carves through the open centre column, between the menu and the card.
    this.backdrop = new Backdrop(this, theme, { horizon: TITLE_HORIZON, alpha: 1, riderX: 266, riderRange: 30 });
    this.daily = DailyPatch.getDailyInfo();

    this._buildLogo();
    this._buildPlayerLine();
    this._buildMenu();
    this._buildCard();
    this._buildFooter();
    showStorageNotices(this, theme); // unreadable save / memory-only storage
    void this._refreshSuspendHint();
    // the rolling band is a menu-only flourish; the power-on plays once per page load (Scanlines.js)
    GlitchPipeline.install(this, { menu: true }); // shared CRT tube (before addScanlines so the overlay skips its duplicate)
    addScanlines(this, 1, { roll: true });
    playCrtPowerOn(this);

    this.input_ = new MenuInput(this, (a, source) => this._onAction(a, source));
    this._bindIdleInputs();
    // Compact song/transport keys top-right, beside the logo; the queue opens under it, over the card.
    const jb = TITLE_BANDS.jukebox;
    // Phone (#496): the strip is one 32 px tap target that opens the player panel (52x32 keys), not four 12 px keys.
    this.jukebox = new JukeboxHUD(this, theme, { x: jb.x, y: jb.y, variant: 'compact', touch: this.compact === true,
      queueAt: { x: GAME_WIDTH - 236, y: jb.y + (this.compact ? COMPACT_TITLE_JUKEBOX.h : jb.h) + 4 } });
    // One soundtrack across Title, Run and Game Over. Browser policy may
    // defer sound until the first gesture, but it is requested immediately.
    this.game.registry.get(REG.AUDIO)?.startMenuMusic?.();
    this.events.once('shutdown', () => {
      this.jukebox?.destroy();
      this.jukebox = null;
      this._unbindIdleInputs();
      this._suspendPeekGeneration=(this._suspendPeekGeneration||0)+1;
      this._suspendBackupBytes=null;
      if (this._postcardHashChange && typeof window !== 'undefined')
        window.removeEventListener('hashchange', this._postcardHashChange);
      this._postcardHashChange = null;
      this._closeView();
    });
    this.cameras.main.fadeIn(180, 5, 6, 15);
    maybeShowAnalyticsNotice(this, theme); // one-time anonymous-analytics notice (non-blocking)
    showTakeoverNotice(this, theme); // #72: why a takeover was refused or aborted, shown once
    // #74: both cold links and same-tab fragment navigations open a PREVIEW.
    // Neither runs a replay until the player explicitly presses OPEN.
    this._postcardHashChange = () => this._maybeOpenPostcardLink();
    if (typeof window !== 'undefined') window.addEventListener('hashchange', this._postcardHashChange);
    this._maybeOpenPostcardLink(true); // create() runs before Phaser marks the scene active
  }

  // ------------------------------------------------------------------ logo

  _buildLogo() {
    const theme = this.theme;
    const words = [
      { fill: 'logoBitstreamFill', line: 'logoBitstreamLine', y: TITLE_BANDS.logo.y + 2, w: 249, h: 42, phase: 0 },
      { fill: 'logoBluffsFill', line: 'logoBluffsLine', y: TITLE_BANDS.logo.y + 39, w: 205, h: 51, phase: 1.4 },
    ];
    this.logoWords = null;
    this.logo = null;
    if (words.every((w) => hasArt(this, w.fill) && hasArt(this, w.line))) {
      this.logoWords = words.map((w) => this._buildLogoWord(w));
    } else {
      this._buildLogoFallback();
    }
    this.sub = new NeonText(this, theme, GAME_WIDTH / 2, TITLE_BAND.tagline.y, TITLE_TAGLINE, {
      color: 'cyan', anchor: 'center', outline: 'dark',
    }).setDepth(LOGO_DEPTH);
    this._initLogoFx();
  }

  /** #636: logo intro, beat-synced glint and the rare reboot glitch (state only; all drawing is in _updateLogo). */
  _initLogoFx() {
    const reduced = isReducedMotion(this);
    const tier = fxTier(this);
    this.logoIntro = { on: !reduced && tier === 'full' && !!this.logoWords, startAt: this._clockNow() + 260, skipped: false };
    this.lastGlintAt = -1e9;
    this.beatPrev = 0;
    this.beatLiveAt = -1e9;
    this.rebootAt = this._clockNow() + 14000 + cosmeticRandom('title/fx').next() * 14000; // first reboot no sooner than 14 s
    this.rebootStart = -1;
    if (this.logoIntro.on) {
      const skip = () => { if (this.logoIntro) this.logoIntro.skipped = true; };
      this.input.keyboard?.once('keydown', skip);
      this.input.once('pointerdown', skip);
      this.input.gamepad?.once?.('down', skip);
      this._logoIntroSkip = skip;
    }
  }

  /** Bass-hit detector over the menu music's analyser (read only). null = no music signal, true = a hit just landed. */
  _logoBeat(t) {
    try {
      const a = this.game.registry.get(REG.AUDIO);
      const d = a && a._stemMusic;
      if (!a || a._destroyed || a._paused || !a._musicWanted || !d || !d.started || d.transportPaused || !d.mixer) return null;
      const e = d.mixer.energy();
      if (!e || !Number.isFinite(e.bass)) return null;
      this.beatLiveAt = t;
      const hit = e.bass > 0.55 && this.beatPrev < 0.42 && t - this.lastGlintAt > 2200;
      this.beatPrev = e.bass;
      return hit;
    } catch (err) {
      return null;
    }
  }

  /** Intro progress 0..1 (1 = settled), or 1 when there is no intro. Skips on any input. */
  _logoIntroP(t) {
    const it = this.logoIntro;
    if (!it || !it.on) return 1;
    if (it.skipped) { it.on = false; return 1; }
    const p = clamp01((t - it.startAt) / 900);
    if (p >= 1) it.on = false;
    return p;
  }

  /**
   * One chrome word: a deep extrusion shadow, magenta and cyan outline copies offset either side (the
   * chromatic split), the greyscale chrome fill tinted cool-top / warm-bottom, an additive glint that sweeps
   * across now and then, and three hidden slices the glitch borrows.
   */
  _buildLogoWord(w) {
    const x = GAME_WIDTH / 2;
    const o = { theme: this.theme, originX: 0.5, originY: 0, depth: LOGO_DEPTH };
    const shadow = artImage(this, w.line, x, w.y + 3, { ...o, tint: (pal) => mixColor(pal.bg, pal.magenta, 0.45) });
    const lineM = artImage(this, w.line, x - 1, w.y, { ...o, tint: 'magenta', alpha: 0.95 });
    const lineC = artImage(this, w.line, x + 1, w.y, { ...o, tint: 'cyan', alpha: 0.95 });
    const fill = artImage(this, w.fill, x, w.y, {
      ...o,
      tint: (pal) => {
        const top = mixColor(pal.text, pal.cyan, 0.42);
        const bottom = mixColor(pal.text, pal.magenta, 0.62);
        return [top, top, bottom, bottom];
      },
    });
    const glint = artImage(this, w.fill, x, w.y, { ...o, tint: 0xffffff, alpha: 0.7, blend: BLEND_ADD });
    glint.setVisible(false);
    const slices = [0, 1, 2].map((i) => {
      const s = artImage(this, w.fill, x, w.y, { ...o, depth: LOGO_DEPTH + 0.1, tint: i % 2 ? 'magenta' : 'cyan', alpha: 0.95 });
      s.setVisible(false);
      return s;
    });
    return { ...w, x, shadow, lineM, lineC, fill, glint, slices, layers: [shadow, lineM, lineC, fill, glint] };
  }

  /** No SVGs (a failed load): the v1 per-letter neon wordmark, so the Title is never blank. */
  _buildLogoFallback() {
    const theme = this.theme;
    this.logo = [];
    const lines = [
      { text: 'BITSTREAM', y: 10, scale: 4, color: 'cyan' },
      { text: 'BLUFFS', y: 46, scale: 4, color: 'magenta' },
    ];
    for (const ln of lines) {
      const total = measureText(ln.text) * ln.scale;
      let x = Math.round(GAME_WIDTH / 2 - total / 2);
      [...ln.text].forEach((ch, i) => {
        const t = new NeonText(this, theme, x, ln.y, ch, { color: ln.color, scale: ln.scale, outline: 'dark' }).setDepth(LOGO_DEPTH);
        this.logo.push({ t, baseY: ln.y, baseX: x, i, base: ln.color, line: ln.text });
        x += (measureText(ch) + 1) * ln.scale;
      });
    }
  }

  _updateLogo(t, reduced) {
    if (this.logo) {
      // fallback: the v1 per-letter wave and colour sweep
      for (const L of this.logo) {
        const wave = reduced ? 0 : Math.round(Math.sin(t * 0.004 + L.i * 0.55 + (L.line === 'BLUFFS' ? 1.5 : 0)) * 2);
        L.t.setPosition(L.baseX, L.baseY + wave);
      }
      return;
    }
    if (!this.logoWords) return;
    const introP = this._logoIntroP(t);
    const beat = reduced ? null : this._logoBeat(t);
    const musicLive = t - this.beatLiveAt < 1500;
    // reboot: every 25-50 s the whole logo collapses to a scan line and pops back (320 ms)
    let rebootSy = 1;
    if (!reduced && fxTier(this) === 'full' && introP >= 1) {
      if (this.rebootStart < 0 && t >= this.rebootAt) { this.rebootStart = t; this.rebootAt = t + 25000 + cosmeticRandom('title/fx').next() * 25000; }
      if (this.rebootStart >= 0) {
        const rt = t - this.rebootStart;
        if (rt >= 320) this.rebootStart = -1;
        else rebootSy = rt < 110 ? 1 - 0.97 * Ease.inCubic(rt / 110) : rt < 170 ? 0.03 : 0.03 + 0.97 * Ease.outBack((rt - 170) / 150);
      }
    }
    // glitch: every 2.6-6 s a 140 ms burst of displaced, tinted slices and a wider RGB split
    let glitching = false;
    if (!reduced) {
      if (t >= this.nextGlitch && t >= this.glitchUntil) {
        this.glitchUntil = t + 140;
        this.nextGlitch = t + 2600 + cosmeticRandom('title/fx').next() * 3400;
        for (const w of this.logoWords) {
          for (const s of w.slices) {
            const sy = Math.floor(cosmeticRandom('title/fx').next() * (w.h - 6));
            s.glitch = { y: sy, h: 2 + Math.floor(cosmeticRandom('title/fx').next() * 5), dx: (cosmeticRandom('title/fx').next() < 0.5 ? -1 : 1) * (3 + Math.floor(cosmeticRandom('title/fx').next() * 5)) };
          }
        }
      }
      glitching = t < this.glitchUntil;
      // with music playing the glint rides the beat (a bass hit, at most every 2.2 s); without it the old timer runs
      if (musicLive) {
        if (beat) { this.nextGlint = t + 4200; this.lastGlintAt = t; }
      } else if (t >= this.nextGlint) this.nextGlint = t + 4200 + cosmeticRandom('title/fx').next() * 2000;
    }
    // the glint sweeps for 700 ms after each schedule point (nextGlint - its period)
    for (const w of this.logoWords) {
      const dy = reduced ? 0 : Math.round(Math.sin(t * 0.0022 + w.phase) * 1.5);
      const split = glitching ? 3 : 1;
      const jit = glitching ? (cosmeticRandom('title/fx').next() < 0.5 ? -1 : 1) : 0;
      // intro: the RGB-split copies start far apart and converge, the chrome fades in last
      const ie = Ease.outCubic(introP);
      const spread = introP < 1 ? Math.round((1 - ie) * 48) : 0;
      const sy = rebootSy;
      const yo = sy < 1 ? Math.round((w.h * (1 - sy)) / 2) : 0;
      for (const L of w.layers) L.setScale(1, sy);
      w.shadow.setPosition(w.x, w.y + 3 + dy + yo).setAlpha(introP < 1 ? ie : 1);
      w.lineM.setPosition(w.x - split - spread, w.y + dy + yo + (glitching ? jit : 0));
      w.lineC.setPosition(w.x + split + spread, w.y + dy + yo - (glitching ? jit : 0));
      w.fill.setPosition(w.x, w.y + dy + yo).setAlpha(introP < 1 ? clamp01((introP - 0.45) / 0.5) : 1);
      if (introP < 1) {
        // three horizontal bands of the chrome slide in from alternating sides and lock into place
        const bh = Math.ceil(w.h / 3);
        w.slices.forEach((sl, i) => {
          sl.setVisible(true).setCrop(0, i * bh, w.w, bh);
          sl.setPosition(w.x + (i % 2 ? 1 : -1) * Math.round((1 - ie) * 120), w.y + dy);
          sl.setAlpha(1 - clamp01((introP - 0.55) / 0.4));
        });
        w.glint.setVisible(false);
        continue;
      }
      for (const s of w.slices) {
        s.setAlpha(0.95);
        if (!glitching || !s.glitch) { s.setVisible(false); continue; }
        s.setVisible(true);
        s.setCrop(0, s.glitch.y, w.w, s.glitch.h);
        s.setPosition(w.x + s.glitch.dx, w.y + dy + yo);
        s.setScale(1, sy);
      }
      // glint: a 10 px vertical band crossing the word, a little later on the second word
      const since = reduced ? -1 : t - (this.nextGlint - 4200) - w.phase * 90;
      if (since >= 0 && since < 700) {
        const gx = Math.round(-14 + (since / 700) * (w.w + 28));
        w.glint.setVisible(true);
        w.glint.setCrop(Math.max(0, gx), 0, 10, w.h);
        w.glint.setPosition(w.x, w.y + dy + yo);
      } else w.glint.setVisible(false);
    }
  }

  // ------------------------------------------------------------------ menu

  /** The Lab scene ships separately; its row exists only when the scene is registered (never a dead row). */
  _labAvailable() {
    try { return !!(this.scene.manager && this.scene.manager.keys && this.scene.manager.keys.LabScene); } catch (e) { return false; }
  }

  _buildMenu() {
    const theme = this.theme;
    const profile = this.registry.get(REG.PROFILE) || {};
    const lab = labRowVisible({ runs: profile.lifetime && profile.lifetime.runs, labAvailable: this._labAvailable() });
    // #494 final: one primary action and four calm rows (five once the Lab unlocks). Everything else lives under MORE
    // (TitleMoreView). Daily has this one launch row; the TODAY card is its read-out and also opens it.
    const defs = {
      start: { kind: 'action', label: 'START RUN', color: 'lime', primary: true, onSelect: () => this.startRun(randomSeed()) },
      daily: { kind: 'action', label: 'DAILY RUN', color: 'magenta', onSelect: () => this._openDailyModes() },
      lab: { kind: 'action', label: 'AI LAB', color: 'cyan', sub: this.registry.get('labVisited') ? undefined : 'NEW', subColor: 'lime', subAlpha: 1, onSelect: () => this._openLab() },
      // Top-level SHOP (2026-12-02): the same ShopView as PROFILE -> SHOP, closing straight back to this menu.
      shop: { kind: 'action', label: 'SHOP', color: 'amber', onSelect: () => this._openView(new ShopView(this, theme, { onClose: () => this._closeView() })) },
      more: { kind: 'action', label: 'MORE', color: 'cyan', onSelect: () => this._openMore() },
    };
    const items = titleRowIds({ lab }).map((id) => defs[id]);
    // Declared AFTER `items`: reading it first was a temporal-dead-zone ReferenceError that blanked the whole Title.
    const compactL = this.compact ? compactTitleLayout({ rows: items.length }) : null;
    this._compactLayout = compactL;
    const geo = compactL ? compactL.menu : titleMenuGeometry(items.length);
    const copy = compactL ? [] : titleMenuTextRects(items);
    if (copy.some(r => r.sub && overlaps(r.label, r.sub, 5))) {
      throw new Error('Title menu label overlaps its sub-label');
    }
    if (!compactL && !geo.fits) {
      console.warn(`Title menu does not fit: ${items.length} rows reach y${geo.lastRowBottom}`);
    }
    // Translucent glass: the grid floor shows through, so the panel reads as a cabinet bezel, not a wall.
    this.menuPanel = new Panel(this, theme, {
      x: geo.x, y: geo.y, w: geo.w, h: geo.h, color: 'cyan', fillAlpha: 0.62,
    });
    this.menu = new MenuList(this, theme, { x: 4, y: geo.inset, w: geo.w - 8, rowH: geo.rowH, items, scale: geo.scale, parent: this.menuPanel,
      ...(compactL ? { columns: geo.columns, rowsPerColumn: geo.rowsPerColumn } : {}) });
  }

  /** Open the AI Lab (scene registered only in builds that ship it). */
  _openLab() {
    if (this.starting || this.view || !this._labAvailable()) return;
    this.registry.set('labVisited', true);
    this.starting = true; // the wipe takes a moment: no second tap may open it twice
    sceneTransition(this, () => this.scene.start('LabScene'), { duration: 300 });
  }

  /**
   * MORE: supporting features, one tap away. Sub-screens opened from here return to it on back.
   * @param {number} [row] the row the cursor opens on: the row a sub-screen was opened from when backing out to MORE.
   *   Opening MORE from the Title menu always starts on the first row.
   */
  _openMore(row) {
    if (this.starting) return;
    let idx = 0;
    const sel = (fn) => { const i = idx++; return () => { this._pendingFromMore = true; this._moreRow = i; fn(); }; };
    const items = [
      { kind: 'action', label: 'ENTER SEED', color: 'cyan', sub: 'GHOST LINK', onSelect: sel(() => this._openSeed()) },
      { kind: 'action', label: 'LEADERBOARD', color: 'amber', onSelect: sel(() => this._openView(new LeaderboardView(this, this.theme, { onClose: () => this._backFromView() }))) },
      { kind: 'action', label: 'PROFILE', color: 'lime', onSelect: sel(() => this._openProfile()) },
      { kind: 'action', label: 'POSTCARD', color: 'magenta', sub: 'O', onSelect: sel(() => this._openPostcard(true)) },
      { kind: 'action', label: 'HOW TO PLAY', color: 'amber', sub: 'H', onSelect: sel(() => this._openHelp(true)) },
      { kind: 'action', label: 'SETTINGS', color: 'cyan', onSelect: sel(() => this._openView(new SettingsView(this, this.theme, { onClose: () => this._backFromView() }))) },
    ];
    // The Museum of Bad Physics is a public page that ships in production: shown to everyone (M also opens it).
    items.push({ kind: 'action', label: 'BAD PHYSICS', color: 'amber', sub: 'MUSEUM  NEW TAB', onSelect: sel(() => this._openMuseum(true)) });
    this._openView(new TitleMoreView(this, this.theme, { items, selected: row, onClose: () => this._closeView() }));
  }

  /** Back out of a sub-screen: to MORE when it was opened from there, else to the Title. */
  _backFromView() {
    const toMore = this._fromMore === true;
    this._closeView();
    if (toMore) this._openMore(this._moreRow);
  }

  _openProfile() {
    const theme = this.theme;
    // The shop is opened FROM the profile and returns TO it. Closing the shop straight to Title
    // would make Escape a two-screen jump, and a keys-only player had no way to tell what had happened.
    const openProfile = () => this._openView(new ProfileView(this, theme, {
      // SHOP-2: a title equipped inside Profile -> TITLES changes the badge, so redraw it on the way out.
      onClose: () => { this._backFromView(); this._refreshPlayerLine(); },
      onShop: () => this._openView(new ShopView(this, theme, { onClose: () => { openProfile(); } })),
    }));
    openProfile();
  }

  // ------------------------------------------------------------------ status line, TODAY card

  /** Level, title and best: one line under the logo. Tapping it opens the profile. */
  _buildPlayerLine() {
    const P = TITLE_BAND.player;
    this.playerText = new NeonText(this, this.theme, P.x + P.w / 2, P.y, '', { color: 'lime', anchor: 'center', outline: 'dark' }).setDepth(LOGO_DEPTH);
    this._bestM = '';
    this._refreshPlayerLine();
    this._loadBest();
    // Compact (#496): a 12 px strip is not a touch target; PROFILE is one tap away under MORE.
    if (this.compact) return;
    this.playerZone = this.add.zone(P.x, P.y - 2, P.w, P.h + 4).setOrigin(0, 0).setInteractive({ useHandCursor: true }).setDepth(LOGO_DEPTH);
    this.playerZone.on('pointerup', () => { if (!this.starting && !this.view && !this.attract) { uiSfx(this, 'uiSelect'); this._pendingFromMore = false; this._openProfile(); } });
  }

  _refreshPlayerLine() {
    if (!this.playerText || !this.playerText.scene) return;
    const badge = titleBadgeLayout({ profile: this.registry.get(REG.PROFILE), levels: (this.registry.get(REG.CONTENT) || {}).progression });
    const level = badge ? badge.level : 1;
    const title = badge && badge.items[1] ? badge.items[1].text : '';
    this.playerText.setText(playerLineText(level, title, this._bestM));
  }

  _loadBest() {
    try {
      const store = this.registry.get(REG.SAVE_STORE);
      Promise.resolve(store.getRecentRuns(1000)).then((all) => {
        // The device BEST is on the board the NEXT run competes on (Ranking): OPEN while permanent upgrades will
        // apply (the default once any are bought), PURE otherwise, so the number is never one the run could not
        // chase. Boost selection is made later on the pre-run screen and is not predicted here.
        const upgraded = upgradeLoadoutForRun(this.registry.get(REG.PROFILE)).enabled;
        const runs = (Array.isArray(all) ? all : []).filter((r) => onBoard(r, competingBoard({ modded: upgraded })));
        if (!runs.length || !this.playerText || !this.playerText.scene) return;
        const m = Math.max(...runs.map((r) => r.distanceM || 0));
        if (m > 0) { this._bestM = fmtInt(m); this._refreshPlayerLine(); }
      }).catch(() => {});
    } catch (e) { /* cosmetic */ }
  }

  /** The right-hand TODAY card: the daily challenge, its countdown and the mission pips. */
  _buildCard() {
    const theme = this.theme;
    const C = TITLE_BAND.card;
    this.cardPanel = new Panel(this, theme, { x: C.x, y: C.y, w: C.w, h: C.h, color: 'magenta', fillAlpha: 0.66 });
    const card = this.cardPanel;
    this.cardG = new Phaser.GameObjects.Graphics(this);
    card.add(this.cardG);
    this.cardDecoUnbind = theme.bind((pal) => this._paintCard(pal));
    card.once('destroy', () => this.cardDecoUnbind && this.cardDecoUnbind());
    const txt = (x, y, text, opts) => {
      const t = new NeonText(this, theme, x, y, text, { outline: 'none', ...opts });
      card.add(t);
      return t;
    };
    this._buildDailyCard(txt);
    this._buildMissions(txt);
    // The card above the missions block opens Daily (the same screen as the DAILY RUN row).
    const z = todayCardLayout().dailyZone;
    const zone = this.add.zone(z.x - C.x, z.y - C.y, z.w, z.h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    zone.on('pointerup', () => { if (!this.starting && !this.view && !this.attract) { uiSfx(this, 'uiSelect'); this._openDailyModes(); } });
    card.add(zone);
    // missions zone is added after (on top) in _buildMissions, so it wins its own band
    if (this.missionsZone) card.bringToTop(this.missionsZone);
  }

  _paintCard(pal) {
    const g = this.cardG;
    if (!g || !g.scene) return;
    const C = TITLE_BAND.card;
    const T = TODAY;
    g.clear();
    // a magenta wash fading down from the header, like a lit marquee
    for (let i = 0; i < 6; i++) {
      g.fillStyle(pal.magenta, 0.09 * (1 - i / 6));
      g.fillRect(3, 3 + i * 3, C.w - 6, 3);
    }
    const rule = (y, color) => {
      const steps = 10;
      const w = C.w - T.pad * 2;
      for (let i = 0; i < steps; i++) {
        g.fillStyle(color, 0.75 * (1 - Math.abs(i - steps / 2) / (steps / 2 + 1)));
        g.fillRect(T.pad + Math.round((i * w) / steps), y, Math.ceil(w / steps), 1);
      }
    };
    rule(T.rule1, pal.magenta);
    rule(T.rule2, pal.cyan);
    if (this.dailyDateText && this.dailyDateText.scene) {
      const w = this.dailyDateText.textWidth + 6;
      const x = C.w - T.pad - w + 3;
      g.fillStyle(pal.amber, 0.14);
      g.fillRect(x, T.head - 1, w, 10);
      g.fillStyle(pal.amber, 0.6);
      g.fillRect(x, T.head + 9, w, 1);
    }
    // mission pips: lime filled = done, cyan outline = open
    const pips = missionPips(this._missionRows());
    pips.forEach((done, i) => {
      const x = T.pad + i * (T.pipW + T.pipGap);
      if (done) {
        g.fillStyle(pal.lime, 1);
        g.fillRect(x, T.pips, T.pipW, T.pipH);
      } else {
        g.fillStyle(pal.cyan, 0.16);
        g.fillRect(x, T.pips, T.pipW, T.pipH);
        g.fillStyle(pal.cyan, 0.75);
        g.fillRect(x, T.pips, T.pipW, 1);
        g.fillRect(x, T.pips + T.pipH - 1, T.pipW, 1);
        g.fillRect(x, T.pips, 1, T.pipH);
        g.fillRect(x + T.pipW - 1, T.pips, 1, T.pipH);
      }
    });
  }

  _missionRows() {
    const view = this.registry.get(REG.MISSIONS);
    return ((view && view.active) || []).slice(0, 3);
  }

  /** Mission block: header, count, X REROLL hint, three pips and the first open mission. Geometry: TitleLayout. */
  _buildMissions(txt) {
    try {
      const T = TODAY;
      const rows = this._missionRows();
      const C = TITLE_BAND.card;
      txt(T.pad, T.missionsHead, 'MISSIONS', { color: 'cyan' });
      this.missionCountText = txt(C.w - T.pad, T.missionsHead, '', { color: 'text', anchor: 'right', alpha: 0.8 });
      this.missionHintText = txt(0, T.missionsHead, '', { color: 'cyan', anchor: 'right', alpha: 0.7 });
      this.missionLineText = txt(T.pad, T.missionLine, '', { color: 'text', alpha: 0.9 });
      this._refreshMissionList();
      const L = todayCardLayout().missionsZone;
      const zone = this.add.zone(L.x - C.x, L.y - C.y, L.w, L.h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this._openReroll());
      this.cardPanel.add(zone);
      this.missionsZone = zone;
      void rows;
    } catch (e) { /* cosmetic: a missing mission service must never block the Title screen */ }
  }

  /** Redraw count, pips and the first open mission (after a reroll). */
  _refreshMissionList() {
    try {
      const rows = this._missionRows();
      const T = TODAY;
      const C = TITLE_BAND.card;
      const done = rows.filter((r) => r && r.done).length;
      if (!this.missionCountText || !this.missionCountText.scene) return;
      if (!rows.length) {
        this.missionCountText.setText('');
        this.missionHintText.setText('');
        this.missionLineText.setText('NO ACTIVE MISSIONS').setAlpha(0.5);
        if (this.cardG) this._paintCard(this.theme.pal);
        return;
      }
      const countText = `${done}/${Math.min(3, rows.length)}`;
      this.missionCountText.setText(countText).setColorKey(done ? 'lime' : 'text');
      const hint = this._compactLayout ? 'TAP TO REROLL' : 'X REROLL'; // phone: the missions block itself is the tap target
      const hintRight = C.w - T.pad - measureText(countText) - 8;
      this.missionHintText.x = hintRight;
      this.missionHintText.setText(measureText('MISSIONS') + 8 + measureText(hint) <= hintRight - T.pad ? hint : '');
      const open = rows.find((r) => r && !r.done);
      const line = open ? String(open.title || '').toUpperCase() : 'ALL DONE - NEW SET TOMORROW';
      this.missionLineText.setText(ellipsize(line, TODAY_INNER_W)).setAlpha(open ? 0.9 : 0.6);
      if (this.cardG) this._paintCard(this.theme.pal);
    } catch (e) { /* cosmetic */ }
  }

  /** Open the mission reroll view (MissionRerollView). Nothing opens while another view or a start is in progress. */
  _openReroll() {
    if (this.starting || this.view) return;
    const rows = ((this.registry.get(REG.MISSIONS) || {}).active) || [];
    if (!rows.length) return;
    uiSfx(this, 'uiSelect');
    this._openView(new MissionRerollView(this, this.theme, {
      onClose: () => { this._closeView(); this._refreshMissionList(); },
      read: () => this._rerollRead(),
      onReroll: (slot) => this._rerollMission(slot),
    }));
  }

  /** What the reroll view draws: the active rows, the price of the next reroll, and the shard balance. */
  _rerollRead() {
    const svc = this.registry.get(REG.MISSIONS_SERVICE);
    const view = this.registry.get(REG.MISSIONS) || {};
    const profile = this.registry.get(REG.PROFILE) || {};
    const ms = svc && typeof svc.now === 'function' ? svc.now() : Date.now();
    const todayUtc = new Date(ms).toISOString().slice(0, 10);
    return { rows: view.active || [], quote: rerollQuote(profile, todayUtc), shards: profile.bank || 0 };
  }

  /** Reroll one slot through the service (which saves, publishes and sets REG.PROFILE). */
  _rerollMission(slot) {
    const svc = this.registry.get(REG.MISSIONS_SERVICE);
    if (!svc || typeof svc.rerollSlot !== 'function') return { ok: false, reason: 'unavailable' };
    return svc.rerollSlot(slot);
  }

  _buildDailyCard(txt) {
    const T = TODAY;
    const C = TITLE_BAND.card;
    this.dailyHeadText = txt(T.pad, T.head, 'TODAY', { color: 'amber', outline: 'glow' });
    this.dailyDateText = txt(C.w - T.pad, T.head, '', { color: 'amber', anchor: 'right' });
    this.dailyRuleText = txt(T.pad, T.ruleName, '', { color: 'magenta', outline: 'glow', scale: 2 });
    this.dailyDescText = txt(T.pad, T.desc1, '', { color: 'text', alpha: 0.82 });
    this.nextPatchText = txt(T.pad, T.next, '', { color: 'cyan' });
    this.chaseText = txt(T.pad, T.chase, '', { color: 'lime' });
    this._applyDaily();
    this._refreshDaily();
    // slow refresh (countdown minutes, midnight rollover); the scene clock stops with the scene
    this.time.addEvent({ delay: 15000, loop: true, callback: () => this._refreshDaily() });
  }

  /** Rebuild everything that shows this.daily: the TODAY card header, rule and description. */
  _applyDaily() {
    const rule = this.daily.rule || { name: '-', description: '', id: '' };
    const event = dailyEventForDateKey(this.daily.dateKey);
    // Personal goals are an additive presentation only: today's original rule, biome mask, seed and competitive
    // lanes NEVER change. An event shows its own name and goal.
    const name = (event ? event.name : rule.name).toUpperCase();
    if (this.dailyHeadText) this.dailyHeadText.setText(event ? 'DAILY EVENT' : 'TODAY');
    if (this.dailyDateText) {
      // MM-DD: the year is noise on a daily card, and the full key is on the DAILY RUN screen
      this.dailyDateText.setText(`${String(this.daily.dateKey).slice(5)} UTC`);
    }
    if (this.dailyRuleText) {
      // 2x when it fits the card, else 1x centred in the same 16 px band
      const big = measureText(name) * 2 <= TODAY_INNER_W;
      this.dailyRuleText.setText(big ? name : ellipsize(name, TODAY_INNER_W));
      this.dailyRuleText.setScale(big ? 2 : 1);
      this.dailyRuleText.y = TODAY.ruleName + (big ? 0 : 4);
    }
    this.dailyDesc = event ? event.goal : (todayCardDesc(rule) || idToLabel(rule.id));
    if (this.dailyDescText) this.dailyDescText.setText(wrapText(this.dailyDesc.toUpperCase(), TODAY_INNER_W, 2));
    if (this.cardG) this._paintCard(this.theme.pal);
  }

  /** Streak, today's best (or NOT PLAYED TODAY) and the NEXT PATCH IN countdown. All synchronous reads, never throws. */
  _refreshDaily() {
    if (!this.nextPatchText || !this.nextPatchText.scene) return;
    const now = new Date();
    // midnight UTC rollover: re-read the daily info so the rule, the DAILY RUN seed and the stats below all agree
    const fresh = DailyPatch.getDailyInfo(now);
    if (fresh.dateKey !== this.daily.dateKey) {
      this.daily = fresh;
      this._applyDaily();
    }
    this.nextPatchText.setText(`NEXT PATCH IN ${DailyPatch.formatCountdown(DailyPatch.msUntilNextRule(now))}`);
    let chase = 'NOT PLAYED TODAY';
    let key = 'amber';
    try {
      const store = this.registry.get(REG.SAVE_STORE);
      const st = store.getDailyStreak(now.getTime());
      const today = store.getDailyStats(now.getTime());
      const played = !!(today && today.attempts > 0);
      chase = titleChaseText(st && st.streak > 0 ? st.streak : 0, played ? fmtInt(today.bestScore) : null);
      if (played) key = 'lime';
    } catch (e) { /* cosmetic: leave the default */ }
    this.chaseText.setText(ellipsize(chase, TODAY_INNER_W)).setColorKey(key);
  }

  // ------------------------------------------------------------------ footer, help

  _buildFooter() {
    const theme = this.theme;
    this.hint = new NeonText(this, theme, GAME_WIDTH / 2, TITLE_BANDS.hint.y + 4, this._compactLayout ? HINT_TEXT_COMPACT : HINT_TEXT, {
      color: 'text', anchor: 'center', vAnchor: 0.5, outline: 'dark',
    });
    this.hint.setAlpha(0.72);
    const saveFull=this._compactLayout?this._compactLayout.chips.full:SAVE_FULL;
    const saveHalfW=this._compactLayout?compactTitleLayout({rows:this._compactLayout.menu.rows,save:'split'}).chips.left.w:titleSaveChips(true).left.w;
    // Phone (#496 follow-up): the 32 px save chips read at scale 2 whenever the words fit (fitScale), else scale 1.
    const chipFit=this._compactLayout?{fitScale:2}:{};
    this.suspendButton=new Button(this,theme,{...saveFull,...chipFit,label:'R RESUME SAVE',color:'lime',
      onClick:()=>this._handleSuspendChip()});
    this.suspendButton.setVisible(false);
    this.suspendBackupButton=new Button(this,theme,{...saveFull,...chipFit,w:saveHalfW,label:'BACKUP SAVE',color:'cyan',
      onClick:()=>this._handleSuspendBackup()});
    this.suspendBackupButton.setVisible(false);
  }

  /** Readonly status hint. A READY result is NEVER a reservation/authority;
   * explicit click atomically reclaims the exact same slot at resume time.
   */
  async _refreshSuspendHint(){
    const generation=this._suspendPeekGeneration=(this._suspendPeekGeneration||0)+1;
    const hint=await (await suspendController()).peekManualSuspend();
    if(this._suspendPeekGeneration!==generation||
      !this.scene?.isActive?.(SCENES.TITLE)||!this.suspendButton?.scene)return;
    this._suspendStatus=hint.status;
    this._suspendConfirm=false;
    this._suspendBackupBytes=null;
    this._placeSaveChips(hint.status==='incompatible');
    this.suspendBackupButton?.setLabel('BACKUP SAVE').setVisible(hint.status==='incompatible');
    if(hint.status==='empty'){
      this._suspendReady=false;this.suspendButton.setVisible(false);return;
    }
    const label={
      ready:'R RESUME SAVE',claimed:hint.canCheckOwner?'CHECK HELD SAVE':'SAVE IN USE',incompatible:'CLEAR OLD SAVE',
      corrupt:'CLEAR BAD SAVE',unavailable:'SAVE OFFLINE',
    }[hint.status]||'SAVE UNAVAILABLE';
    this._suspendReady=hint.status==='ready';
    this._suspendClaimCheckable=hint.status==='claimed'&&hint.canCheckOwner===true;
    const canAct=this._suspendReady||this._suspendClaimCheckable||
      hint.status==='incompatible'||hint.status==='corrupt';
    this.suspendButton.setLabel(label).setDisabled(!canAct).setVisible(true);
  }

  /** One full-width chip above START RUN, or BACKUP SAVE + CLEAR OLD SAVE side by side (TitleLayout.titleSaveChips). */
  _placeSaveChips(split){
    const c=this._compactLayout?compactTitleLayout({rows:this._compactLayout.menu.rows,save:split?'split':'full'}).chips:titleSaveChips(split);
    this.suspendButton.setPosition(c.right.x,c.right.y).resize(c.right.w);
    this.suspendBackupButton.setPosition(c.left.x,c.left.y).resize(c.left.w);
  }

  /** Two distinct user gestures: first read old bytes, second download those
   * unmodified bytes. Neither gesture claims or clears the old READY slot.
   */
  async _handleSuspendBackup(){
    if(this.starting||this.view||this._suspendStatus!=='incompatible')return;
    if(this.attract){this._exitAttract();return;}
    if(this._suspendBackupBytes){
      const result=requestSuspendBackupDownload(this._suspendBackupBytes);
      if(result.ok){
        this._suspendBackupBytes=null;
        this.suspendBackupButton.setLabel('BACKUP SAVE');
        this.hint?.setText('BACKUP DOWNLOADING - ORIGINAL SAVE UNCHANGED');
      }else this.hint?.setText('DOWNLOAD BLOCKED - ' + PRESS_AGAIN.replace('CONFIRM', 'RETRY'));
      return;
    }
    this.starting=true;
    this.suspendBackupButton.setDisabled(true).setLabel('READING SAVE');
    const copied=await (await suspendController()).prepareIncompatibleManualBackup();
    this.starting=false;
    if(!this.scene?.isActive?.(SCENES.TITLE))return;
    this.suspendBackupButton.setDisabled(false);
    if(!copied.ok){
      this.hint?.setText(suspendFailureText(copied.code,'backup'));
      void this._refreshSuspendHint();
      return;
    }
    this._suspendBackupBytes=copied.bytes;
    this.suspendBackupButton.setLabel('DOWNLOAD SAVE');
    this.hint?.setText('SAVE COPY READY - SELECT DOWNLOAD SAVE');
  }

  /** Never erase silently when a build update makes a READY slot unusable.
   * Confirm twice; the atomic clear refuses a slot claimed by another tab.
   */
  async _handleSuspendChip(){
    if(this.starting||this.view)return;
    if(this._suspendReady)return this._resumeSavedRun(true);
    if(this._suspendClaimCheckable){
      if(this.attract){this._exitAttract();return;}
      this.starting=true;this.suspendButton.setDisabled(true).setLabel('CHECKING...');
      const checked=await (await suspendController()).recoverInterruptedManualSuspend();
      this.starting=false;
      if(!this.scene?.isActive?.(SCENES.TITLE))return;
      this.hint?.setText(checked.recovered
       ?'INTERRUPTED SAVE RELEASED - SELECT RESUME'
       :checked.code==='resume-active-other-tab'
        ?'SAVE OPEN IN ANOTHER TAB - NO CHANGE MADE'
        :'SAVE HELD - RECOVERY NOT AVAILABLE');
      void this._refreshSuspendHint();
      return;
    }
    if(!['corrupt','incompatible'].includes(this._suspendStatus))return;
    if(this.attract){this._exitAttract();return;}
    if(!this._suspendConfirm){
      this._suspendConfirm=true;
      this.suspendButton.setLabel('CONFIRM ERASE');
      this.hint?.setText('DISCARD THE UNUSABLE SAVE? ' + PRESS_AGAIN);
      return;
    }
    this.starting=true;this.suspendButton.setDisabled(true);
    const cleared=await (await suspendController()).discardManualSuspend();
    this.starting=false;
    if(!this.scene?.isActive?.(SCENES.TITLE))return;
    this._suspendConfirm=false;
    this.hint?.setText(cleared.ok?'SAVE DISCARDED BY REQUEST':'SAVE BUSY - CLOSE OTHER TABS');
    void this._refreshSuspendHint();
  }

  /** A real one-use local continuation, not a public Verified claim. */
  async _resumeSavedRun(fromButton=false){
    if(!this._suspendReady||this.starting||this.view)return;
    if(fromButton&&this.attract){this._exitAttract();return;}
    this.starting=true;this.suspendButton.setDisabled(true).setLabel('RESTORING...');
    const resumed=await (await suspendController()).resumeManualRun(this,Phaser);
    if(resumed.ok)return resumed; // Title was stopped only after a successful consume.
    this.starting=false;
    if(!this.scene?.isActive?.(SCENES.TITLE))return;
    this.hint?.setText(suspendFailureText(resumed.code,'resume'));
    void this._refreshSuspendHint();
  }

  /** An open view blocks the H/O/M openers, except MORE itself when one of its rows is the caller. */
  _viewBlocks() { return !!this.view && this._pendingFromMore !== true; }

  /** #85: leave Title for the local-file-only Museum page, never mid-run. */
  _openMuseum(fromButton = false) {
    if (this.starting || this._viewBlocks()) return;
    // No screen opens here to consume the MORE origin, so drop it rather than leak it into the next view.
    this._pendingFromMore = false;
    if (!fromButton) uiSfx(this, 'uiSelect');
    if (fromButton && this.attract) { this._exitAttract(); return; }
    // A public page in its own tab, so the game (and any open save) is left untouched. window.open with
    // 'noopener' always returns null, so its result says nothing about a blocked popup: never fall back to
    // navigating this tab, which would end the run in progress.
    try { window.open(MUSEUM_GALLERY_PATH, '_blank', 'noopener'); } catch (e) { /* popup blocked: stay in the game */ }
  }

  /** #74: consume only our fragment and queue inert preview after the Title's
   * own UI has settled. If another modal is open, leave the hash untouched.
   */
  _maybeOpenPostcardLink(initialCreate = false) {
    if (this.starting || this.view || (!initialCreate && !this.scene?.isActive?.(SCENES.TITLE))) return;
    const incoming = consumePostcardLink({
      location: typeof window !== 'undefined' ? window.location : null,
      history: typeof window !== 'undefined' ? window.history : null,
    });
    if (incoming) this.time.delayedCall(180, () => {
      if (this.scene?.isActive(SCENES.TITLE) && !this.starting && !this.view)
        this._openPostcard(false, incoming);
    });
  }

  /** #67/#74: never start gameplay merely because a link was received. */
  _openPostcard(fromButton, incoming = null) {
    if (this.starting || this._viewBlocks()) return;
    if (!fromButton && !incoming) uiSfx(this, 'uiSelect');
    if (fromButton && this.attract) { this._exitAttract(); return; }
    this._openView(new PostcardOpenView(this, this.theme, {
      onClose: () => this._backFromView(), onOpen: (d) => this._launchPostcard(d),
      initialCode: incoming?.ok ? incoming.code : '',
      linkError: incoming && !incoming.ok ? incoming.reason : null,
    }));
  }

  /** #67: hand a validated postcard descriptor to RunScene (an UNRANKED takeover; RunScene re-validates it and checks the fingerprint at N). */
  _launchPostcard(descriptor) {
    if (this.starting) return;
    this.starting = true;
    uiSfx(this, 'uiSelect', { pitch: 1.3 });
    this._closeView();
    launchTakeover(this, descriptor);
  }

  /** @param {boolean} [fromButton] the chip already played its own click */
  _openHelp(fromButton) {
    if (this.starting || this._viewBlocks()) return;
    if (!fromButton) uiSfx(this, 'uiSelect');
    if (fromButton && this.attract) { this._exitAttract(); return; }
    this._openView(new HowToPlayView(this, this.theme, { onClose: () => this._backFromView() }));
  }

  _openSeed() {
    this._openView(new SeedView(this, this.theme, {
      onClose: () => this._backFromView(),
      onSubmit: (seed) => this.startRun(seed || randomSeed()),
      onGhostLink: () => this._openGhostLink(),
    }));
  }

  /** #69: explicit, read-only paste/preview, never startup auto-import. */
  _openGhostLink() {
    // A direct Ghost-in-a-Link URL may be in the address bar, but it never
    // parses or touches a stored ghost unless the player opens this preview.
    const hasHash=typeof location!=='undefined'&&location.hash.startsWith('#bbghost=');
    this._openView(new GhostLinkView(this,this.theme,{
      initial:hasHash?location.href:'',onClose:()=>this._openSeed(),
      onPractice:(tape)=>this.startRun(tape.seed,tape.biomeMask,{guestPractice:tape}),
    }));
  }

  _openView(view) {
    // The dim survives a view-to-view hop (Profile -> Shop) so it does not flash; Motion fades it otherwise.
    const keepDim = this.dim;
    // MORE-origin: set by a MORE row just before it opens its screen, and kept across hops inside that screen
    const fromMore = this._pendingFromMore === true || (!!this.view && this._fromMore === true);
    this._pendingFromMore = false;
    this.dim = null;
    this._closeView();
    this.dim = openDim(this, keepDim, 0.8);
    this.view = view;
    this._fromMore = fromMore;
    // The Title hint row would read faintly through the dim under the view's own controls: hide it while a view is open.
    this.hint?.setVisible(false);
  }

  _closeView() {
    if (this.view) this.view.destroy();
    this.view = null;
    this.hint?.setVisible(true);
    this._fromMore = false;
    closeDim(this, this.dim);
    this.dim = null;
    this.lastInputAt = this.time ? this.time.now : 0;
  }

  // ------------------------------------------------------------------ input, idle / attract

  /**
   * The game loop's clock: what update() is handed. In create() the scene clock has not ticked yet (0, or stale after a
   * restart), so timers set there must use this or a slow boot looks ATTRACT_MS idle on its very first frame.
   */
  _clockNow() {
    const loop = this.game && this.game.loop;
    return loop && Number.isFinite(loop.time) ? loop.time : (this.time ? this.time.now : 0);
  }

  /** Start the idle (attract) countdown from now. */
  _resetIdleClock() { this.lastInputAt = this._clockNow(); }

  /** True (and the input is consumed) when this input should only wake the cabinet. */
  _wakeGate() {
    const now = this.time ? this.time.now : 0;
    this.lastInputAt = now;
    if (this.attract) {
      this._exitAttract();
      return true;
    }
    return now - this.attractExitAt < WAKE_SWALLOW_MS;
  }

  _onAction(action, source) {
    if (this.starting) return;
    if (this.attract && (action === 'confirm' || action === 'hop')) { if (!this._launchAttractDemo()) this._wakeGate(); return; }
    if (this._wakeGate()) return;
    if (this.view) {
      this.view.handleAction(action, source);
      return;
    }
    // pad X / Y and the N key: HOW TO PLAY (the menu has no use for 'alt')
    if (action === 'alt') {
      this._openHelp();
      return;
    }
    this.menu.handleAction(action);
  }

  /** Keyboard/gamepad confirm launches the explicit attract demo; other inputs only wake and are swallowed. */
  _bindIdleInputs() {
    this._onAnyKey = (ev) => {
      const e = ev && (ev.originalEvent || ev);
      if (this.starting) return;
      if (this.attract && e && !e.repeat && (e.key === 'Enter' || e.key === ' ')) { if (!this._launchAttractDemo()) this._wakeGate(); return; }
      if (this._wakeGate()) return;
      if (e && (e.key === 'h' || e.key === 'H') && !e.repeat && !this.view && !this.starting) this._openHelp();
      if (e && (e.key === 'o' || e.key === 'O') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting) this._openPostcard();
      if (e && (e.key === 'm' || e.key === 'M') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting) this._openMuseum();
      if (e && (e.key === 'r' || e.key === 'R') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting) void this._resumeSavedRun();
      if (e && (e.key === 'b' || e.key === 'B') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting && this._suspendStatus==='incompatible') void this._handleSuspendBackup();
      if (e && (e.key === 'x' || e.key === 'X') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting) this._openReroll();
      if (e && (e.key === 'd' || e.key === 'D') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.view && !this.starting && ['corrupt','incompatible'].includes(this._suspendStatus)) void this._handleSuspendChip();
    };
    this._onPointerDown = (pointer) => {
      if (this.attract && this._isAttractDemoButtonPointer(pointer)) return;
      this._wakeGate();
    };
    // Do not wake on pointer movement while attract is showing a real clickable PLAY DEMO target.
    this._onPointerMove = () => { if (!this.attract) this._wakeGate(); };
    this._onRouter = (p) => {
      if (!p || !p.pressed) return;
      // Phaser's pointer hit-test decides whether a touch was on PLAY DEMO or the catcher; do not race it here.
      if (this.attract && p.action === 'anyKey') return;
      if (this.attract && (p.action === 'confirm' || p.action === 'hop')) { if (!this._launchAttractDemo()) this._wakeGate(); return; }
      this._wakeGate();
    };
    if (this.input.keyboard) this.input.keyboard.on('keydown', this._onAnyKey);
    this.input.on('pointerdown', this._onPointerDown);
    this.input.on('pointermove', this._onPointerMove);
    this.game.events.on(EVT.INPUT_ACTION, this._onRouter);
  }

  _unbindIdleInputs() {
    if (this.input && this.input.keyboard && this._onAnyKey) this.input.keyboard.off('keydown', this._onAnyKey);
    if (this.input && this._onPointerDown) this.input.off('pointerdown', this._onPointerDown);
    if (this.input && this._onPointerMove) this.input.off('pointermove', this._onPointerMove);
    if (this.game && this._onRouter) this.game.events.off(EVT.INPUT_ACTION, this._onRouter);
  }

  /** Pad SELECT (button 8) opens HOW TO PLAY; MenuInput does not map it. */
  _pollPadSelect() {
    let down = false;
    let rt = false;
    try {
      const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
      for (const p of pads) {
        if (p && p.connected && p.buttons[8] && p.buttons[8].pressed) down = true;
        if (p && p.connected && p.buttons[7] && p.buttons[7].pressed) rt = true;
      }
    } catch (e) { /* no gamepad API */ }
    if (down && !this.padSelectPrev && !this._wakeGate() && !this.view && !this.starting) this._openHelp();
    // Pad RT opens the mission reroll (RB is the router's hop, X/Y/SELECT are HOW TO PLAY; RT is unbound here).
    if (rt && !this.padRtPrev && !this._wakeGate() && !this.view && !this.starting) this._openReroll();
    this.padSelectPrev = down;
    this.padRtPrev = rt;
  }

  /** The things attract mode dims. */
  _attractTargets() {
    return [this.menuPanel, this.cardPanel, this.jukebox && this.jukebox.panel, this.hint, this.suspendButton, this.suspendBackupButton, this.sub, this.playerText].filter((o) => o && o.scene);
  }

  _isAttractDemoButtonPointer(pointer) {
    if (!this.attract || !this.attractDemoButton || !pointer) return false;
    const bounds = this.attractDemoButton.getBounds?.();
    if (!bounds || typeof bounds.contains !== 'function') return false;
    const x = Number.isFinite(pointer.worldX) ? pointer.worldX : pointer.x;
    const y = Number.isFinite(pointer.worldY) ? pointer.worldY : pointer.y;
    return Number.isFinite(x) && Number.isFinite(y) && bounds.contains(x, y);
  }

  _launchAttractDemo(fromButton = false) {
    const pendingOneShot = hasPendingAttractIntent(this.registry);
    if (!this.attract || !canLaunchAttractDemo({
      suspendStatus: this._suspendStatus,
      suspendReady: this._suspendReady,
      suspendClaimCheckable: this._suspendClaimCheckable,
      modalOpen: !!this.view,
      starting: this.starting,
      pendingOneShot,
    })) return false;
    const built = buildAttractDemoDescriptor(attractDemoTape);
    if (!built.ok) {
      this.attractDemoButton?.setDisabled(true);
      this.attractDemoButton?.setLabel('UNAVAILABLE');
      this.hint?.setText('DEMO UNAVAILABLE - UPDATE THE GAME AND TRY AGAIN');
      return false;
    }
    this.starting = true;
    if (!fromButton) uiSfx(this, 'uiSelect');
    this._exitAttract();
    launchTakeover(this, built.descriptor);
    return true;
  }

  _enterAttract() {
    if (this.attract || this.view || this.starting) return;
    this.attract = true;
    const reduced = isReducedMotion(this);
    const targets = this._attractTargets();
    this.attractBase = targets.map((o) => o.alpha);
    // Compact (#496): the menu and save chips share the centre with PRESS START / PLAY DEMO, so they vanish (alpha 0, restored on exit).
    const hide = new Set(this.compact ? [this.menuPanel, this.suspendButton, this.suspendBackupButton] : []);
    this._fadeTargets(targets, this.attractBase.map((a, i) => (hide.has(targets[i]) ? 0 : a * 0.22)), reduced ? 0 : 600);
    // A full-screen catcher above the menu and jukebox: taps outside PLAY DEMO only wake the cabinet;
    // the explicit demo target is layered above it and can never activate a menu row underneath.
    this.attractCatcher = this.add.zone(0, 0, GAME_WIDTH, GAME_HEIGHT).setOrigin(0, 0).setDepth(450).setInteractive();
    this.attractCatcher.on('pointerdown', (pointer) => {
      if (this._isAttractDemoButtonPointer(pointer)) return;
      this._wakeGate();
    });
    const A = TITLE_BAND.attract;
    this.attractPrompt = new NeonText(this, this.theme, GAME_WIDTH / 2, A.y, 'PRESS START', {
      color: 'text', anchor: 'center', scale: 2, outline: 'dark',
    }).setDepth(30);
    const pendingOneShot = hasPendingAttractIntent(this.registry);
    const demoAllowed = canLaunchAttractDemo({
      suspendStatus: this._suspendStatus,
      suspendReady: this._suspendReady,
      suspendClaimCheckable: this._suspendClaimCheckable,
      modalOpen: !!this.view,
      starting: this.starting,
      pendingOneShot,
    });
    const demo = demoAllowed ? buildAttractDemoDescriptor(attractDemoTape) : { ok: false };
    if (demo.ok) {
      const D = this.compact ? this._compactLayout.attract.demo : { x: 200, y: A.y + 16, w: 80, h: 14 };
      this.attractDemoButton = new Button(this, this.theme, {
        x: D.x, y: D.y, w: D.w, h: D.h, label: 'PLAY DEMO', color: 'cyan', scale: this.compact ? 2 : 1,
        onClick: () => { if (!this._launchAttractDemo(true)) this._wakeGate(); },
      }).setDepth(460);
      this.attractSub = null;
    } else {
      const savePresent = this._suspendReady || this._suspendClaimCheckable ||
        ['ready', 'claimed', 'incompatible', 'corrupt'].includes(this._suspendStatus);
      this.attractSub = new NeonText(this, this.theme, GAME_WIDTH / 2, A.y + 21,
        savePresent ? 'RESUME SAVE FIRST' : pendingOneShot ? 'FINISH CURRENT ACTION FIRST' : 'DEMO UNAVAILABLE', {
          color: 'amber', anchor: 'center', outline: 'dark',
        }).setDepth(30);
    }
    this.nextTrickAt = 0;
    // Title uses only the tiny static pose reel. The real RunScene/Matter demo starts only after explicit PLAY DEMO.
    this.backdrop.startPhysicsAttractReel?.(physicsAttractReel,this.time.now);
  }

  _exitAttract() {
    if (!this.attract) return;
    this.attract = false;
    this.backdrop?.stopPhysicsAttractReel?.();
    this.attractExitAt = this.time.now;
    this.lastInputAt = this.time.now;
    const targets = this._attractTargets();
    const base = targets.map((o, i) => (this.attractBase && this.attractBase[i] !== undefined ? this.attractBase[i] : 1));
    this._fadeTargets(targets, base, isReducedMotion(this) ? 0 : 180);
    for (const k of ['attractCatcher', 'attractPrompt', 'attractSub', 'attractDemoButton']) {
      if (this[k] && this[k].scene) this[k].destroy();
      this[k] = null;
    }
  }

  _fadeTargets(targets, to, ms) {
    const from = targets.map((o) => o.alpha);
    tweenProgress(this, {
      duration: ms,
      ease: Ease.outQuad,
      onUpdate: (p) => targets.forEach((o, i) => { if (o.scene) o.setAlpha(from[i] + (to[i] - from[i]) * p); }),
    });
  }

  _updateAttract(t, reduced) {
    if (!this.attract) {
      if (this.view || this.starting) this.lastInputAt = t;
      else if (t - this.lastInputAt > ATTRACT_MS) this._enterAttract();
      return;
    }
    // PRESS START blinks (steady when reduced); PLAY DEMO remains a stable, explicit action.
    if (this.attractPrompt) {
      const on = reduced || Math.floor(t / 530) % 2 === 0;
      this.attractPrompt.setVisible(on);
      // reduced: nothing flashes or swaps, the prompt just sits there
      this.attractPrompt.setColorKey(!reduced && Math.floor(t / 1060) % 2 ? 'magenta' : 'text');
      // Guard/status text is static so a resumable save is never obscured by an unrelated attract prompt.
    }
    if (!reduced && !this.backdrop?.hasPhysicsAttractReel?.() && t >= this.nextTrickAt) {
      this.backdrop.trick({ height: 30, flips: 2 });
      this.nextTrickAt = t + 4200;
    }
  }

  // ------------------------------------------------------------------ starting a run

  /**
   * DAILY RUN. The seed and the mask are both derived at press time from ONE clock read. `this.daily` is
   * refreshed only every 15 s, so reading the seed from it and the mask from "now" could pair yesterday's
   * seed with today's mask for a press just after 00:00 UTC. RunScene reads the daily rule at create(), so
   * deriving all three from the current day keeps seed, mask and rule on the same date.
   * @returns {void}
   */
  _openDailyModes(){
    const openChoices=()=>this._openView(new DailyModesView(this,this.theme,{
      // Re-read UTC when opening the modal, not from the stale Title card.
      // Daily launch itself still recomputes date/seed/mask at the gesture.
      event:dailyEventForDate(new Date()),
      onClose:()=>this._closeView(),
      onClassic:()=>this._startDaily('classic'),
      onDraft:()=>this._startDaily('draft'),
      onEdit:()=>this._openView(new DailyDraftEditorView(this,this.theme,{
        onClose:openChoices,onPlay:()=>this._startDaily('draft'),
      })),
      onBoard:()=>this._openView(new DailyDraftLeaderboardView(this,this.theme,{
        onClose:openChoices,
      })),
    }));
    openChoices();
  }

  _startDaily(mode='classic') {
    const now = new Date();
    // Decision 2: this menu item is the ONLY way to start an official Daily.
    this.startRun(DailyPatch.getDailyInfo(now).seed, DailyPatch.biomeMaskForDate(now), { official: true,mode });
  }

  /**
   * @param {string} seed seed text, optionally with a `seed@mask` suffix (W3).
   * @param {number} [maskOverride] explicit mask (daily run); wins over any suffix.
   * @param {{official?:boolean}} [o] `official: true` only from the DAILY RUN item (decision 2).
   * @returns {void}
   */
  startRun(seed, maskOverride, o) {
    if (this.starting) return;
    const requestedPractice = o?.guestPractice !== undefined;
    const guest = requestedPractice ? guestPracticeLaunch(o.guestPractice) : null;
    // A malformed guest request must NEVER silently become a normal/ranked run.
    if(requestedPractice&&!guest)return;
    this.starting = true;
    const biomeDefs = Object.values((this.registry.get(REG.CONTENT) || {}).biomes || {});
    const parsed = guest?{seed:guest.seed,biomeMask:guest.biomeMask,hadSuffix:true}
      :parseSeedMask(seed, biomeDefs);
    if(guest)this.registry.set(REG.GUEST_PRACTICE,guest.tape);
    else this.registry.remove?.(REG.GUEST_PRACTICE);
    this.registry.set(REG.SEED, parsed.seed || seed);
    // Decision 2: set on EVERY Title start, so a typed `daily-*` seed (ENTER SEED) is never official.
    this.registry.set(REG.DAILY_OFFICIAL, !guest && !!(o && o.official === true));
    const draft=!guest&&o?.official===true&&o?.mode==='draft';
    this.registry.set(REG.DAILY_MODE,draft?'draft':'classic');
    this.registry.set(REG.DAILY_DRAFT_RANKS,draft?
      {...(this.registry.get(REG.PROGRESSION)?.store?.profile?.dailyDraft?.ranks||{})}:{});
    // A normal/daily start MUST clear the one-shot training flag.
    const owned = this.registry.get(REG.PROFILE)?.bsodGym?.owned === true;
    this.registry.set(REG.BSOD_GYM, !!(o && o.gym === true && owned));
    // A typed `daily-YYYY-MM-DD` with no suffix is a PRACTICE run of that date: it replays that date's
    // mask (and RunScene plays that date's rule), not the profile's own biomes.
    const typedDay = parsed.hadSuffix ? null : DailyPatch.dateKeyFromSeed(parsed.seed);
    const typedDayInfo = typedDay ? DailyPatch.infoForDateKey(typedDay) : null;
    // W3 mask precedence, highest first:
    //   1. an explicit maskOverride (the Daily: date-derived, identical for every player)
    //   2. a `seed@mask` suffix (a shared seed must reproduce the sender's world)
    //   3. a typed `daily-YYYY-MM-DD`: that date's Daily mask (decision 2, practice run)
    //   4. the profile's own enabled-and-unlocked signatures (an ordinary run)
    // Falling back to 0 at step 4 is what CC Friday caught: START RUN ignored the profile entirely.
    const mask = Number.isFinite(maskOverride)
      ? maskOverride >>> 0
      : parsed.hadSuffix
        ? parsed.biomeMask
        : typedDayInfo
          ? typedDayInfo.biomeMask
          : enabledBiomeMask(this.registry.get(REG.PROFILE), biomeDefs);
    this.registry.set(REG.BIOME_MASK, mask);
    uiSfx(this, 'uiSelect', { pitch: 1.3 });
    this._closeView();
    // a module function, not this._launch(): startRun is also driven on plain contexts (title-biome-start)
    launchRun(this);
  }

  /** Leave for the run (see launchRun). Kept as a method so a scene can be driven through it directly. */
  _launch() {
    launchRun(this);
  }

  update(time) {
    this.backdrop.update(time);
    const reduced = isReducedMotion(this);
    this._updateLogo(time, reduced);
    if (!reduced && !this.attract && !this.starting) this.sub.setAlpha(0.78 + 0.2 * Math.sin(time * 0.004));
    this._pollPadSelect();
    this._updateAttract(time, reduced);
  }
}

/**
 * Leave the Title for the run: the grid and ranges warp, the panels slide off, then the scanline wipe into
 * RunScene. Reduced motion: no warp (Backdrop.warp returns 0), a short fade. Without a backdrop or a tween
 * manager (tests) the scene starts at once, exactly as before.
 * @param {TitleScene} scene
 * @returns {void}
 */
function launchRun(scene) {
  const go = () => startRunOrDraft(scene); // Run Glitch Mods: the pick-1-of-3 draft when eligible, else straight to the run
  const bd = scene.backdrop;
  const warpMs = bd && typeof bd.warp === 'function' ? bd.warp({ duration: 700 }) : 0;
  const accent = bd && scene.theme && scene.theme.pal ? scene.theme.pal.cyan : undefined;
  if (warpMs > 0 && scene.time && typeof scene.time.delayedCall === 'function') {
    launchFx(scene, warpMs);
    scene.time.delayedCall(Math.round(warpMs * 0.6), () => sceneTransition(scene, go, { duration: 320, accent }));
    return;
  }
  sceneTransition(scene, go, { accent });
}

/** The launch flourish: menu out left, card out right, footer, tagline and jukebox fade. */
function launchFx(scene, ms) {
  const slide = (o, dx) => {
    if (!o || !o.scene) return;
    const x0 = o.x;
    const a0 = o.alpha;
    tweenProgress(scene, {
      duration: ms,
      ease: Ease.inCubic,
      onUpdate: (p) => { if (o.scene) o.setPosition(x0 + dx * p, o.y).setAlpha(a0 * (1 - p)); },
    });
  };
  slide(scene.menuPanel, -240);
  slide(scene.cardPanel, 180);
  for (const o of [scene.hint, scene.playerText, scene.jukebox && scene.jukebox.panel, scene.sub]) slide(o, 0);
}
