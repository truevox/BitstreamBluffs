/**
 * OWNER: UI engineer.
 * HUD overlay launched in parallel by RunScene (`scene.launch(SCENES.UI)`) and stopped by RunScene on shutdown.
 * Read-only: it only LISTENS to game.events (SCORE_CHANGED, COMBO_CHANGED, DISTANCE_CHANGED, TRICK, LANDING,
 * POWERUP_*, HAZARD_HIT / EFFECT_END, ZONE_*, GLITCH_*, CRASH, RESPAWN, GAME_PAUSE / RESUME, RUN_START) and never reaches
 * into RunScene. It may miss RUN_START (it is launched in the same frame RunScene emits it), so everything is
 * initialised from the registry / DailyPatch as well.
 *
 * Speed has no contract event: it is derived from DISTANCE_CHANGED over time. RunScene MAY additionally emit the
 * optional event HUD_SPEED_EVENT with {speedPxS} (about 10 Hz) for an exact reading (see ARCHITECTURE.md UI addenda).
 *
 * Layout (480x270): score top-left with the boosts (power-up) chips under the stats column, combo top-right, zone chip + warnings
 * top-centre, trick popups below them, the run minimap bottom-left on its own (never top-right; the rider or a banner fades it),
 * seed / daily rule bottom-right. The middle band where the rider lives stays clear.
 * Centre banners (warnings, BOOST, PERFECT LANDING, sector strip, bank line, crash banner, popups) never share a slot:
 * `_layout()` stacks the visible ones top to bottom (ui/HudLayout.js `stackY`) from their classic y, pushing them under the fixed
 * HUD rows, the zone chip and the touch buttons they would touch. The sector / mission strip is a full-width band and takes its
 * slot in that same stack (a `full` item), so it cannot overlap the banners above or below it. The bottom row (tutorial chip) does the same with `placeX`.
 */
import Phaser from 'phaser';
import { SCENES, REG, GAME_WIDTH, GAME_HEIGHT, PIXELS_PER_METER, SCORING } from '../constants.js';
import { EVT } from '../events.js';
import { missionToastText, stripToastText } from '../ui/MissionsUi.js';
import { DailyPatch } from '../systems/DailyPatch.js';
import { Theme } from '../ui/Theme.js';
import { NeonText, strokeRectPx } from '../ui/Neon.js';
import { measureText } from '../ui/PixelFont.js';
import { glitchAllowed } from '../systems/EffectsLevel.js';
import { fmtInt, fmtMult, fmtSec, idToLabel } from '../ui/Format.js';
import { uiSfx } from '../ui/Sound.js';
import { stackY, placeX, STRIP_BAND, bottomLeftStack, RIGHT_COLUMN, TRICK_SLOT, potBox, BOOSTS_ROW, boostChipWidth, boostsLayout, rectsHit } from '../ui/HudLayout.js';
import { isReducedMotion } from '../ui/Motion.js';
import { BiomeCard } from '../ui/BiomeCard.js';
import {
  POPUP_MAX_W, flowColor, flowGlowLayers, flowFlash, crackPoints, crackVisible, FLOW_CRACK_MS,
  stampLayout, stampTimeline, stampPopScale, stampAlpha,
  readAirRotation, rotationReadout, completedTurnsFromTrick,
  potIntensity, potPulse, formatPot, mergeExtras, formatLine, lineRingFrac, overclockTier,
} from '../ui/TrickHud.js';
import { hudTierStep } from '../ui/SpeedTierHud.js';
import { killerName } from '../systems/CrashReport.js';
import { RunMinimap } from '../ui/RunMinimap.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { TakeoverHud } from '../ui/TakeoverHud.js';
import { PostcardReady } from '../ui/PostcardReady.js';
import { ATTRACT_DEMO_SOURCE } from '../systems/replay/AttractDemo.js';
import { applyHudResync } from '../ui/HudResync.js';
import { hintLabel } from '../ui/HintText.js';
import { glitchMod } from '../systems/GlitchMods.js';

/** #72: the HUD tag of a Replay Takeover run (guest practice keeps its own). */
const TAKEOVER_TAG = 'TAKEOVER // UNRANKED PRACTICE';
const ATTRACT_DEMO_TAG = 'ATTRACT DEMO // UNRANKED';

/** Optional extra event (additive): payload {speedPxS:number}. */
export const HUD_SPEED_EVENT = 'bb:hudSpeed';

const TRICK_NAMES = {
  backflip: 'BACKFLIP', frontflip: 'FRONTFLIP', helicopterCCW: 'HELI CCW', helicopterCW: 'HELI CW',
  airBrake: 'AIR BRAKE', parachute: 'PARACHUTE', corkscrew: 'CORKSCREW', tuckGrab: 'GRAB',
};
const ZONE_INFO = {
  highBandwidth: { name: 'HIGH BANDWIDTH', sub: 'LOW FRICTION', color: 'cyan' },
  compression: { name: 'COMPRESSION', sub: 'HIGH GRAVITY', color: 'magenta' },
  wirelessBridge: { name: 'WIRELESS BRIDGE', sub: 'BOUNCE PADS', color: 'lime' },
};
const POWERUP_INFO = {
  clockPulse: { name: 'CLOCK PULSE', color: 'cyan' },
  packetBurst: { name: 'PACKET BURST', color: 'lime' },
  hashedBackup: { name: 'BACKUP COPY', color: 'amber' },
  // B1 biome pickups (spec §4): each has its own name and icon (_drawIcon)
  mapleWax: { name: 'MAPLE WAX', color: 'amber' },
  slickWaxSpray: { name: 'SLICK WAX', color: 'cyan' },
  aquaLungBubble: { name: 'AQUA-LUNG', color: 'cyan' },
  sweetToothCoating: { name: 'SWEET-TOOTH', color: 'magenta' },
  // B2 biome pickups
  crystalClearGoggles: { name: 'GOGGLES', color: 'cyan' },
  heatShield: { name: 'HEAT SHIELD', color: 'magenta' },
  // rev 13: earned, not picked up (every 6th perfect-with-trick landing); rides the shield chip plumbing
  styleShield: { name: 'STYLE SHIELD', color: 'cyan' },
  // B3 biome pickups
  sandrunnerSkis: { name: 'SANDRUNNER SKIS', color: 'amber' },
  royalJellyWax: { name: 'JELLY WAX', color: 'amber' },
  clockworkTreads: { name: 'CLOCKWORK TREADS', color: 'cyan' },
  // B4 biome pickups (both the shared stabilize kind)
  gravityStabilizer: { name: 'GRAV STABILIZER', color: 'amber' },
  stabilizerRails: { name: 'STABILIZER RAILS', color: 'lime' },
  // Shard Magnet: the black hole that vacuums up shards
  shardMagnet: { name: 'SHARD MAGNET', color: 'magenta' },
  // Run Glitch Mods: the active pre-run pick rides the chip plumbing; its name and colour come from the event payload (onPowerCollected)
  glitchMod: { name: 'GLITCH MOD', color: 'magenta' },
};
/** B1: a biome hazard names itself on the effect warning line instead of the generic effect label. */
const HAZARD_LABEL = {
  groomerCat: 'GROOMER CAT',
  seaweedTangle: 'SEAWEED TANGLE',
  chocolateRiver: 'CHOCOLATE RIVER',
  // B2: the two blind hazards
  shatterWall: 'SHATTER WALL',
  ashCloud: 'ASH CLOUD',
  // B4: the gust (a crash hazard such as the Meteor never shows an effect line)
  gustFront: 'GUST FRONT',
};
/**
 * Power-up KINDS (B0, biome full treatment). Biome pickups are keyed by id like the base ones once their content lands;
 * until a pickup id has its own POWERUP_INFO row, its chip, popup colour and icon come from its effect kind here.
 */
const POWERUP_KIND_INFO = {
  ward: { color: 'cyan' },
  glide: { color: 'lime' },
  stabilize: { color: 'amber' },
};
/** Hazard effects on screen. `showMs`: minimum time the warning stays up (a gust is instant, so it reports 0 ms). */
const EFFECT_INFO = {
  scramble: { label: 'PHYSICS SCRAMBLE', color: 'danger' },
  slow: { label: 'SPEED CUT', color: 'amber' },
  blind: { label: 'BLINDED', color: 'amber' },
  gust: { label: 'GUST', color: 'cyan', showMs: 700 },
};

const CHAIN_LIFE_MS = 2500;
/** Backstop only: RunScene's HintScheduler (systems/HintScheduler.js) owns hint timing and always sends the hide. */
const HINT_MAX_MS = 8000;

/** Flow hot-bar: compact readout under the AT RISK pot (top-right). Geometry lives in ui/HudLayout.js RIGHT_COLUMN. */
const FLOW_Y = RIGHT_COLUMN.flow.y;
const FLOW_BAR_W = RIGHT_COLUMN.flow.barW;
const FLOW_BAR_H = RIGHT_COLUMN.flow.barH;
const FLOW_BAR_Y = FLOW_Y + RIGHT_COLUMN.flow.barDy;
/** Draw a hollow pixel-exact rectangle (t px thick) with fillRect, so strokes never blur. */
const frameRect = (g, x, y, w, h, t = 1) => {
  g.fillRect(x, y, w, t);
  g.fillRect(x, y + h - t, w, t);
  g.fillRect(x, y + t, t, h - 2 * t);
  g.fillRect(x + w - t, y + t, t, h - 2 * t);
};
/** Speed readout colour per VELOCITY BONUS tier index (-1 = none). Palette keys only (DESIGN.md 3.2). */
const SPEED_TIER_COLORS = ['lime', 'amber', 'magenta'];
const speedTierColor = (index) => SPEED_TIER_COLORS[index] || 'cyan';
/** Speed callouts: only tiers from this index up shout, and at most once per cooldown (run-clock ms). */
const SPEED_CALLOUT_MIN_TIER = 1;
const SPEED_CALLOUT_COOLDOWN_MS = 4000;

/** The named-combo bank line (the payoff) is its own big line; the small popups stack under it. */
const BANK_Y = 80;
const POPUP_Y = 100;
const POPUP_STEP = 11;
const MAX_POPUPS = 3;
/** Row of the shard counter (the speed row above it is 10 px high; its pop stays under that). */
const SHARD_Y = 53;
/** Classic top y of each centre slot (used when nothing above it is showing). */
const SLOT = { warn: 22, boost: 24, air: TRICK_SLOT.air, stamp: TRICK_SLOT.stamp, flash: 46, strip: 59, bank: BANK_Y, banner: 86, popup: POPUP_Y };
/**
 * Strip slide timings. `runEnd` must finish well inside RunScene's 950 ms crash-to-Game-Over stop (RUN_END is
 * emitted at the crash, and the stop is checked once per frame), so it ends at 800 ms.
 */
const STRIP_TIMING = {
  normal: { inMs: 220, holdMs: 500, outMs: 220 },
  runEnd: { inMs: 200, holdMs: 400, outMs: 200 },
};
/** Alpha of the boosts chips while the rider passes behind them (they never move for the rider). */
const BOOSTS_OCCLUDED_ALPHA = 0.35;
const HINT_ROWS = [GAME_HEIGHT - 23, GAME_HEIGHT - 44];

export class UIScene extends Phaser.Scene {
  constructor() {
    super(SCENES.UI);
  }

  create() {
    this.frozen = false;
    this.listeners = [];
    const theme = (this.theme = new Theme(this));
    const content = this.registry.get(REG.CONTENT) || {};
    this.content = content;
    this.hud = this.add.container(0, 0);

    // state
    this.score = 0;
    this.meters = 0;
    this.multiplier = 1;
    this.speedMs = 0;
    this.speedTierIndex = -1;
    this.lastDist = { m: 0, t: 0 };
    this.exactSpeedUntil = 0;
    this.powerups = new Map();
    this.effects = new Map();
    this.zones = [];
    this.popups = [];
    this.glitchUntil = 0;
    this.nowMs = 0;
    this.runId = '';
    this.dailyRuleId = '';
    this.shards = 0;
    this.chain = 0;
    this.chainUntil = 0;
    this.pending = 0;
    this.pendingRaw = 0;
    this.hintId = null;
    this.hintUntil = 0;
    this.stripQueue = [];
    this.stripBusy = false;
    this.missionToastsThisRun = new Set();
    this.bestShown = false;
    this.flow = 1;
    this.flowFrac = 0;
    this.flowStep = 0;
    this.flowGainAt = -1e9;
    this.flowCrack = null;
    this.extras = {};
    this.airTurns = 0;
    this.airKey = '';
    this.stampAt = -1e9;
    this.stampLay = null;
    this.zoneY = 3;
    this.boostsTop = BOOSTS_ROW.y;
    this.boostsBox = null;
    this.boostsKey = '';
    this.boostsAlpha = 1;
    this.hintX = 0;
    this.hintY = HINT_ROWS[0];
    this.touchRects = [];
    this.touchAt = -1e9;
    this.bannerScale = 3;
    this.boostScale = 2;

    this._buildStats();
    this._buildCenter();
    this._buildFooter();
    this._buildSeedInfo(this.registry.get(REG.SEED));
    this.minimap = new RunMinimap(this);
    this.scan = null; // the in-run CRT tube lives in the world post shader (GlitchPipeline); an overlay here doubled it

    const on = (evt, fn) => {
      this.game.events.on(evt, fn, this);
      this.listeners.push([evt, fn]);
    };
    on(EVT.RUN_START, this.onRunStart);
    on(EVT.GYM_ATTEMPT_RESET, this.onGymAttemptReset);
    on(EVT.GYM_READY_GO, this.onGymReadyGo);
    on(EVT.GYM_SETUP_UNLOCKED, this.onGymSetupUnlocked);
    on(EVT.SCORE_CHANGED, this.onScore);
    on(EVT.COMBO_CHANGED, this.onCombo);
    on(EVT.DISTANCE_CHANGED, this.onDistance);
    on(HUD_SPEED_EVENT, this.onSpeed);
    on(EVT.TRICK, this.onTrick);
    on(EVT.LANDING, this.onLanding);
    on(EVT.POWERUP_COLLECTED, this.onPowerCollected);
    on(EVT.POWERUP_EXPIRED, this.onPowerExpired);
    on(EVT.HAZARD_HIT, this.onHazard);
    on(EVT.KODIAK, this.onKodiak);
    on(EVT.EFFECT_END, this.onEffectEnd);
    on(EVT.ZONE_ENTER, this.onZoneEnter);
    on(EVT.ZONE_EXIT, this.onZoneExit);
    on(EVT.GLITCH_START, this.onGlitchStart);
    on(EVT.GLITCH_END, this.onGlitchEnd);
    on(EVT.CRASH, this.onCrash);
    on(EVT.RESPAWN, this.onRespawn);
    on(EVT.GAME_PAUSE, this.onPause);
    on(EVT.GAME_RESUME, this.onResume);
    on(EVT.RUN_END, this.onRunEnd);
    on(EVT.LANDING_BOOST, this.onBoost);
    on(EVT.OVERCLOCK_CHANGED, (p) => this._ingestExtras(p)); // carries `overclockTier`: pips light / dim at once, not on the next 100 ms sync
    on(EVT.NEAR_MISS, this.onNearMiss);
    on(EVT.SHARD_COLLECTED, this.onShard);
    on(EVT.MILESTONE, this.onMilestone);
    on(EVT.NEW_BEST, this.onNewBest);
    // W3: biome banner. Uses the same serialised strip queue as milestones and missions, so two strips
    // never show at once. Overlap with the FLOW indicator, the trick popups and the other centre banners
    // is prevented by _layout, which stacks the strip band with them as one full-width slot.
    on(EVT.BIOME_ENTER, this.onBiomeEnter);
    on(EVT.TUTORIAL_HINT, this.onHint);
    on(EVT.FLOW_CHANGED, this.onFlowChanged);
    on(EVT.FLOW_LOST, this.onFlowLost);
    on(EVT.LINE_BANKED, this.onLineBanked);
    on(EVT.LINE_LOST, this.onLineLost);
    // W2: toast the moment a mission is met, not just at run end.
    on(EVT.MISSION_COMPLETED, this.onMissionCompleted);
    on(EVT.MUSIC_TRACK_CHANGED, this.onMusicTrackChanged);
    on(EVT.HUD_RESYNC, (s) => applyHudResync(this, s)); // #72: takeover handoff rebuilds the whole HUD from sim state
    this.takeoverHud = new TakeoverHud(this, this.theme, this.hud); // #72: SEEKING n% / READY banner
    this.postcardReady = new PostcardReady(this, this.theme, this.hud); // #67: P = postcard at READY, window countdown
    // Run Glitch Mods: UIScene can miss RUN_START while launching, so also read the frozen run constant directly (like practiceTag).
    this._showGlitchMod(this.scene.get(SCENES.RUN)?.glitchModId);

    const cleanup = () => {
      for (const [evt, fn] of this.listeners) this.game.events.off(evt, fn, this);
      this.listeners.length = 0;
    };
    this.events.once('shutdown', cleanup);
    this.events.once('destroy', cleanup);
  }

  // ---------------------------------------------------------------- build

  _t(x, y, text, opts) {
    const t = new NeonText(this, this.theme, x, y, text, opts);
    this.hud.add(t);
    return t;
  }

  _buildStats() {
    this.scoreLabel = this._t(8, 4, 'SCORE', { color: 'cyan' });
    this.scoreLabel.setAlpha(0.8);
    this.scoreText = this._t(8, 13, '0', { color: 'text', scale: 2 });
    this.distText = this._t(8, 31, '0 M', { color: 'lime' });
    this.speedText = this._t(8, 41, '0 KM/H', { color: 'cyan' });
    this.comboLabel = this._t(GAME_WIDTH - 8, 4, 'COMBO', { color: 'magenta', anchor: 'right' });
    this.comboLabel.setAlpha(0.8);
    this.comboText = this._t(GAME_WIDTH - 8, 13, 'x1.00', { color: 'lime', scale: 2, anchor: 'right' });
    this.comboInfo = this._t(GAME_WIDTH - 8, 31, '', { color: 'amber', anchor: 'right' });
    // AT RISK pot: pending trick points x combo x flow, framed and pulsing harder as the pot grows (ui/TrickHud.js potPulse)
    this.potG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.potG);
    this.pendingText = this._t(RIGHT_COLUMN.right - RIGHT_COLUMN.pot.pad, RIGHT_COLUMN.pot.y + 2, '', { color: 'amber', scale: 2, anchor: 'right', outline: 'glow' });
    this.potLabel = this._t(0, RIGHT_COLUMN.pot.y + 7, 'AT RISK', { color: 'amber', anchor: 'right', outline: 'dark' });
    this.potLabel.setVisible(false);
    this.potBoxRect = null;
    // optional LINE pot row and OVERCLOCK pips (rendered only when the sim provides linePot / lineMul / lineBankFrac / overclockTier)
    this.lineG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.lineG);
    this.lineText = this._t(RIGHT_COLUMN.right, RIGHT_COLUMN.line.y, '', { color: 'amber', anchor: 'right', outline: 'dark' });
    this.ocText = this._t(0, RIGHT_COLUMN.overclock.y, 'OVERCLOCK', { color: 'magenta', anchor: 'right', outline: 'dark' });
    this.ocG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.ocG);
    this.lineText.setVisible(false);
    this.ocText.setVisible(false);
    this.shardText = this._t(8, SHARD_Y, '', { color: 'cyan' });
    this.chainText = this._t(8, SHARD_Y, '', { color: 'amber' });
    this.shardLabel = '';
    this.shardText.setVisible(false);
    this.chainText.setVisible(false);
    // flow streak: label + draining timeout bar, only visible while flow > 1
    this.flowText = this._t(GAME_WIDTH - 8, FLOW_Y, 'FLOW x1.1', { color: 'cyan', anchor: 'right', outline: 'glow' });
    this.flowG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.flowG);
    this.flowLostText = this._t(GAME_WIDTH - 8, FLOW_Y, 'FLOW LOST', { color: 'danger', anchor: 'right', outline: 'glow' });
    this.flowText.setVisible(false);
    this.flowG.setVisible(false);
    this.flowLostText.setAlpha(0);
  }

  _buildCenter() {
    const cx = GAME_WIDTH / 2;
    // zone chip (graphics repainted on palette change)
    this.zoneG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.zoneG);
    const runScene=this.scene.get(SCENES.RUN);
    const demoTakeover = runScene?.takeover?.descriptor?.source === ATTRACT_DEMO_SOURCE;
    this.practiceTag=this._t(cx,16,demoTakeover?ATTRACT_DEMO_TAG:(runScene?.takeover?TAKEOVER_TAG:'GUEST PRACTICE / UNRANKED'),
      {color:'magenta',anchor:'center',outline:'none'});
    this.practiceTag.setVisible(runScene?.unrankedPractice===true);
    this.zoneText = this._t(cx, 6, '', { color: 'cyan', anchor: 'center', outline: 'none' });
    this.zoneChip = { w: 0, key: 'cyan' };
    this.theme.bind(() => this._paintZone());
    this.zoneG.setVisible(false);
    this.zoneText.setVisible(false);
    this.warnY = 22;
    this.flash = this._t(cx, 46, '', { color: 'amber', scale: 2, anchor: 'center', vAnchor: 0.5, outline: 'glow' });
    this.flash.setAlpha(0);
    this.banner = this._t(cx, 100, '', { color: 'danger', scale: 3, anchor: 'center', vAnchor: 0.5 });
    this.banner.setAlpha(0);
    // Only shown during the one-second frozen respawn beat. No trick hints.
    this.gymReadyText = this._t(cx, 126, 'READY', {
      color: 'lime', scale: 3, anchor: 'center', vAnchor: 0.5, outline: 'glow',
    });
    // UIScene can miss RUN_START while being launched, so also read the
    // authoritative Gym flag directly for the very first READY hold.
    this.gymReadyText.setVisible(this.registry.get(REG.BSOD_GYM) === true);
    this.boostText = this._t(cx, 24, '', { color: 'lime', scale: 2, anchor: 'center', vAnchor: 0.5, outline: 'glow' });
    this.boostText.setAlpha(0);
    // payoff line of a landing: "DOUBLE BACKFLIP + HELI x1.5 +450" (big, glowing, fades after ~1.1 s)
    this.bankLine = this._t(cx, BANK_Y, '', { color: 'amber', scale: 2, anchor: 'center', vAnchor: 0.5, outline: 'glow' });
    this.bankLine.setAlpha(0);
    // mid-air rotation counter ("BACK 1.5") and the landing grade stamp share one centre slot; the stamp replaces the old PERFECT flash / bank line
    this.airText = this._t(cx, TRICK_SLOT.air, '', { color: 'cyan', scale: 2, anchor: 'center', vAnchor: 0.5, outline: 'glow' });
    this.airText.setAlpha(0);
    this.stampC = this.add.container(cx, 0);
    this.hud.add(this.stampC);
    this.stampTitle = new NeonText(this, this.theme, 0, 0, '', { color: 'lime', scale: 3, anchor: 'center', vAnchor: 0.5, outline: 'glow' });
    this.stampChain = new NeonText(this, this.theme, 0, 0, '', { color: 'text', anchor: 'center', outline: 'dark' });
    this.stampPts = new NeonText(this, this.theme, 0, 0, '', { color: 'amber', scale: 2, anchor: 'center', outline: 'glow' });
    this.stampC.add([this.stampTitle, this.stampChain, this.stampPts]);
    this.stampC.setVisible(false);
    // slide-in strip (milestones / new best) just above the rider band
    this.stripC = this.add.container(0, 0);
    this.hud.add(this.stripC);
    this.stripG = new Phaser.GameObjects.Graphics(this);
    this.stripT = new NeonText(this, this.theme, cx, 61, '', { color: 'cyan', scale: STRIP_BAND.textScale, anchor: 'center', outline: 'glow' });
    this.stripC.add([this.stripG, this.stripT]);
    this.stripC.setVisible(false);
    this.biomeCard = new BiomeCard(this, this.theme, this.hud); // #636: replaces the plain biome strip
    this.hud.sendToBack(this.stripC); // the band sits behind the HUD rows it crosses (score / shards / flow stay readable)
    this.theme.bind(() => this._paintStrip());
    // tutorial chip
    this.hintG = new Phaser.GameObjects.Graphics(this);
    this.hintT = new NeonText(this, this.theme, cx, GAME_HEIGHT - 19, '', { color: 'text', anchor: 'center', outline: 'none' });
    this.hud.add([this.hintG, this.hintT]);
    this.hintChip = { w: 0, key: 'cyan' };
    this.theme.bind(() => this._paintHint());
    this.hintG.setVisible(false);
    this.hintT.setVisible(false);
  }

  _buildFooter() {
    this.powerG = new Phaser.GameObjects.Graphics(this);
    this.hud.add(this.powerG);
    this.theme.bind(() => this._paintPowerups());
  }

  _buildSeedInfo(seed, official) {
    if (this.seedText) {
      this.seedText.destroy();
      this.ruleText.destroy();
    }
    const info = DailyPatch.getDailyInfo();
    // before RUN_START arrives, use the rule this seed plays (a typed daily-<date> replays that date's rule)
    this.dailyRuleId = this.dailyRuleId || DailyPatch.ruleIdForSeed(seed);
    // decision 2: before RUN_START arrives, mirror RunScene's rule (registry flag AND today's daily seed)
    const isOfficial = typeof official === 'boolean'
      ? official
      : this.registry.get(REG.DAILY_OFFICIAL) === true && String(seed || '') === info.seed;
    this.seedText = this._t(GAME_WIDTH - 8, GAME_HEIGHT - 20, `SEED ${String(seed || '-').toUpperCase()}`, {
      color: 'text', anchor: 'right', outline: 'dark',
    });
    this.seedText.setAlpha(0.7);
    const rule = DailyPatch.getRuleById(this.dailyRuleId);
    const name = rule ? rule.name.toUpperCase() : idToLabel(this.dailyRuleId);
    this.ruleText = this._t(GAME_WIDTH - 8, GAME_HEIGHT - 10, this.dailyRuleId ? `${DailyPatch.hudRuleLabel(seed, isOfficial)}  ${name}` : '', {
      color: 'amber', anchor: 'right', outline: 'dark',
    });
    this.ruleText.setAlpha(0.85);
  }

  // ---------------------------------------------------------------- painters

  _paintZone() {
    const g = this.zoneG;
    g.clear();
    if (!this.zoneChip.w) return;
    const pal = this.theme.pal;
    const c = pal[this.zoneChip.key];
    const w = this.zoneChip.w;
    const x = Math.round(GAME_WIDTH / 2 - w / 2);
    g.fillStyle(pal.bg, 0.72);
    const y = this.zoneY;
    g.fillRect(x, y, w, 13);
    strokeRectPx(g, x, y, w, 13, c, 0.9);
    g.fillStyle(c, 1);
    g.fillRect(x - 3, y, 2, 13);
    g.fillRect(x + w + 1, y, 2, 13);
  }

  _paintStrip() {
    const g = this.stripG;
    g.clear();
    const pal = this.theme.pal;
    g.fillStyle(pal.bg, 0.6);
    g.fillRect(0, 59, GAME_WIDTH, 17);
    g.fillStyle(pal[this.stripKey || 'cyan'], 0.9);
    g.fillRect(0, 59, GAME_WIDTH, 1);
    g.fillRect(0, 75, GAME_WIDTH, 1);
  }

  _paintHint() {
    const g = this.hintG;
    g.clear();
    if (!this.hintChip.w) return;
    const pal = this.theme.pal;
    const w = this.hintChip.w;
    const x = this.hintX || Math.round(GAME_WIDTH / 2 - w / 2);
    const y = this.hintY;
    g.fillStyle(pal.bg, 0.78);
    g.fillRect(x, y, w, 13);
    strokeRectPx(g, x, y, w, 13, pal[this.hintChip.key], 0.9);
  }

  _paintPowerups() {
    const g = this.powerG;
    const pal = this.theme.pal;
    const { chip, barGap, barH } = BOOSTS_ROW;
    g.clear();
    for (const [id, p] of this.powerups) {
      if (!p.rect) continue;
      const key = this._powerColor(id);
      const c = pal[key];
      const { x, y } = p.rect;
      const blink = p.total > 0 && p.remaining < 1000 && Math.floor(this.nowMs / 120) % 2 === 0;
      g.fillStyle(pal.bg, 0.75);
      g.fillRect(x, y, chip, chip);
      strokeRectPx(g, x, y, chip, chip, c, blink ? 0.3 : 1);
      this._drawIcon(g, id, x + chip / 2, y + chip / 2, c);
      if (p.total > 0) {
        g.fillStyle(pal.bgAlt, 1);
        g.fillRect(x, y + chip + barGap, chip, barH);
        g.fillStyle(c, blink ? 0.4 : 1);
        g.fillRect(x, y + chip + barGap, Math.round(chip * Math.max(0, Math.min(1, p.remaining / p.total))), barH);
      }
    }
  }

  /** Effect kind of a power-up id from content ('' when unknown). */
  _powerKind(id) {
    const d = this.content && this.content.powerups && this.content.powerups[id];
    return (d && d.effect && d.effect.kind) || '';
  }

  /** HUD info for a power-up id: its own POWERUP_INFO row, else its kind's (B0), else a cyan chip named after the id. */
  _powerInfo(id) {
    if (POWERUP_INFO[id]) return POWERUP_INFO[id];
    const k = POWERUP_KIND_INFO[this._powerKind(id)];
    return { name: idToLabel(id), color: k ? k.color : 'cyan' };
  }

  _drawIcon(g, id, cx, cy, c) {
    g.lineStyle(1, c, 1);
    g.fillStyle(c, 1);
    const kind = POWERUP_INFO[id] ? '' : this._powerKind(id);
    if (kind === 'ward') {
      // ward: a ring with a bar through it ("this mechanic is off")
      g.strokeCircle(cx, cy, 6);
      g.lineBetween(cx - 4, cy + 4, cx + 4, cy - 4);
    } else if (kind === 'glide') {
      // glide: two runner lines with a speed tick
      g.lineBetween(cx - 6, cy + 2, cx + 5, cy + 2);
      g.lineBetween(cx - 4, cy + 5, cx + 6, cy + 5);
      g.fillTriangle(cx - 2, cy - 6, cx - 2, cy - 1, cx + 4, cy - 3.5);
    } else if (kind === 'stabilize') {
      // stabilize: a level bar on a pivot
      g.lineBetween(cx - 6, cy - 1, cx + 6, cy - 1);
      g.fillTriangle(cx, cy, cx - 4, cy + 6, cx + 4, cy + 6);
    } else if (id === 'mapleWax') {
      // maple leaf: a three-lobed leaf on a stem
      g.fillTriangle(cx, cy - 7, cx - 3, cy - 1, cx + 3, cy - 1);
      g.fillTriangle(cx - 7, cy - 3, cx - 1, cy + 1, cx - 2, cy - 4);
      g.fillTriangle(cx + 7, cy - 3, cx + 1, cy + 1, cx + 2, cy - 4);
      g.fillRect(cx - 2, cy - 2, 4, 4);
      g.lineBetween(cx, cy + 2, cx, cy + 7);
    } else if (id === 'slickWaxSpray') {
      // spray can with a mist of dots
      g.strokeRect(cx - 6, cy - 2, 5, 9);
      g.fillRect(cx - 5, cy - 5, 3, 3);
      g.fillCircle(cx + 2, cy - 4, 1);
      g.fillCircle(cx + 5, cy - 6, 1);
      g.fillCircle(cx + 5, cy - 2, 1);
      g.fillCircle(cx + 2, cy, 1);
    } else if (id === 'aquaLungBubble') {
      // one big bubble with a glint, two small ones rising
      g.strokeCircle(cx - 1, cy + 2, 5);
      g.fillCircle(cx - 3, cy, 1);
      g.strokeCircle(cx + 5, cy - 4, 2);
      g.strokeCircle(cx + 2, cy - 7, 1);
    } else if (id === 'sweetToothCoating') {
      // a tooth (crown + two roots) with a coating line across it
      g.fillRect(cx - 5, cy - 6, 10, 6);
      g.fillTriangle(cx - 5, cy, cx - 1, cy, cx - 4, cy + 6);
      g.fillTriangle(cx + 1, cy, cx + 5, cy, cx + 4, cy + 6);
      g.lineBetween(cx - 7, cy - 3, cx + 7, cy - 3);
    } else if (id === 'crystalClearGoggles') {
      // B2: goggles (two lenses on a strap) with a glint
      g.strokeCircle(cx - 3.5, cy + 1, 3);
      g.strokeCircle(cx + 3.5, cy + 1, 3);
      g.lineBetween(cx - 7, cy - 1, cx + 7, cy - 1);
      g.fillCircle(cx - 4.5, cy, 1);
    } else if (id === 'sandrunnerSkis') {
      // B3: two skis with upturned tips
      g.lineBetween(cx - 7, cy - 2, cx + 4, cy - 2);
      g.lineBetween(cx - 7, cy + 3, cx + 4, cy + 3);
      g.lineBetween(cx + 4, cy - 2, cx + 7, cy - 5);
      g.lineBetween(cx + 4, cy + 3, cx + 7, cy);
    } else if (id === 'royalJellyWax') {
      // B3: a honeycomb cell with a drop of jelly
      const hx = [];
      for (let k = 0; k < 6; k++) hx.push({ x: cx + Math.cos((k * Math.PI) / 3) * 6, y: cy + Math.sin((k * Math.PI) / 3) * 6 });
      g.strokePoints(hx, true, true);
      g.fillCircle(cx, cy + 1, 2.5);
    } else if (id === 'gravityStabilizer') {
      // B4: a gyroscope ring with a level bar
      g.strokeEllipse(cx, cy, 13, 9);
      g.lineBetween(cx - 6, cy, cx + 6, cy);
      g.fillCircle(cx, cy, 1.5);
    } else if (id === 'stabilizerRails') {
      // B4: two rails with ties under a squashed spring
      g.lineBetween(cx - 7, cy + 2, cx + 7, cy + 2);
      g.lineBetween(cx - 7, cy + 5, cx + 7, cy + 5);
      for (let k = -5; k <= 5; k += 5) g.lineBetween(cx + k, cy + 1, cx + k, cy + 6);
      g.lineBetween(cx - 5, cy - 1, cx - 2.5, cy - 4);
      g.lineBetween(cx - 2.5, cy - 4, cx, cy - 1);
      g.lineBetween(cx, cy - 1, cx + 2.5, cy - 4);
      g.lineBetween(cx + 2.5, cy - 4, cx + 5, cy - 1);
    } else if (id === 'clockworkTreads') {
      // B3: a tread loop round a cog
      g.strokeRect(cx - 7, cy - 4, 14, 8);
      g.strokeCircle(cx, cy, 2.5);
      for (let k = 0; k < 4; k++) g.fillRect(cx - 6 + k * 3.5, cy - 5, 1.5, 1.5);
    } else if (id === 'heatShield') {
      // B2: a round shield with a flame inside
      g.strokeCircle(cx, cy, 6);
      g.fillTriangle(cx, cy - 4, cx - 3, cy + 3, cx + 3, cy + 3);
      g.fillTriangle(cx - 2, cy - 1, cx - 4, cy + 3, cx, cy + 3);
    } else if (id === 'shardMagnet') {
      // a black hole: dark core in a ring, with an orbiting shard
      g.strokeCircle(cx, cy, 6);
      g.fillCircle(cx, cy, 2.5);
      g.fillTriangle(cx + 5, cy - 6, cx + 7, cy - 4, cx + 5, cy - 2);
    } else if (id === 'glitchMod') {
      // a glitch: two offset bars and a square tear
      g.strokeRect(cx - 6, cy - 5, 8, 4);
      g.strokeRect(cx - 2, cy + 1, 8, 4);
      g.fillRect(cx + 3, cy - 6, 3, 3);
    } else if (id === 'clockPulse') {
      g.strokeCircle(cx, cy, 6);
      g.lineBetween(cx, cy, cx, cy - 4);
      g.lineBetween(cx, cy, cx + 3, cy + 1);
    } else if (id === 'packetBurst') {
      g.fillTriangle(cx - 5, cy - 6, cx - 5, cy + 6, cx, cy);
      g.fillTriangle(cx, cy - 6, cx, cy + 6, cx + 5, cy);
    } else if (id === 'hashedBackup' || id === 'styleShield') {
      g.beginPath();
      g.moveTo(cx - 5, cy - 6);
      g.lineTo(cx + 5, cy - 6);
      g.lineTo(cx + 5, cy + 1);
      g.lineTo(cx, cy + 6);
      g.lineTo(cx - 5, cy + 1);
      g.closePath();
      g.strokePath();
      g.fillRect(cx - 1, cy - 3, 2, 5);
    } else {
      g.strokeRect(cx - 5, cy - 5, 10, 10);
    }
  }

  // ---------------------------------------------------------------- events

  onRunStart(p) {
    this.practiceTag?.setText?.(p?.takeover===true?TAKEOVER_TAG:'GUEST PRACTICE / UNRANKED');
    this.practiceTag?.setVisible?.(p?.practice===true);
    // First Gym launch gets the same frozen READY cue as later catches.
    this.gymReadyText?.setVisible?.(p?.gym === true);
    this.missionToastsThisRun.clear();
    this.runId = (p && p.runId) || '';
    this.score = 0;
    this.meters = 0;
    this.speedMs = 0;
    this._setSpeedTier(-1);
    this.lastDist = { m: 0, t: this.nowMs };
    this.multiplier = 1;
    this.scoreText.setText('0');
    this.distText.setText('0 M');
    this.speedText.setText('0 KM/H');
    this.comboText.setText(fmtMult(1)).setColorKey('lime');
    this.comboInfo.setText('');
    this._setPending(0);
    this.shards = 0;
    this.chain = 0;
    this.shardText.setVisible(false);
    this.chainText.setVisible(false);
    this._setFlow(1, 0);
    this.flowCrack = null;
    this.extras = {};
    this._paintExtras();
    this._resetTrickHud();
    this.tweens.killTweensOf(this.flowLostText);
    this.flowLostText.setAlpha(0);
    this.tweens.killTweensOf(this.bankLine);
    this.bankLine.setAlpha(0);
    this.bestShown = false;
    this._hideHint();
    for (const id of [...this.powerups.keys()]) this._removePowerup(id);
    for (const k of [...this.effects.keys()]) this._removeEffect(k);
    this.zones = [];
    this._refreshZone();
    this.frozen = false;
    this.tweens.resumeAll();
    this._showGlitchMod(p && p.glitchMod);
    if (p) {
      this.dailyRuleId = p.dailyRuleId || this.dailyRuleId;
      this._buildSeedInfo(p.seed, p.dailyOfficial === true);
    }
  }

  /** Gym retries keep the gameplay scene alive. Clear ALL attempt-local HUD
   * projections without resetting music, controls, or scene-level ownership. */
  onGymAttemptReset(p) {
    this.score = 0;
    this.meters = 0;
    this.multiplier = 1;
    this._setSpeedTier(-1);
    this.lastDist = { m: 0, t: this.nowMs };
    this.scoreText.setText('0');
    this.distText.setText('0 M');
    this.comboText.setText(fmtMult(1)).setColorKey('lime');
    this.comboInfo.setText('');
    this._setFlow(1, 0);
    this._setPending(0, true);
    this.shards = 0;
    this.chain = 0;
    this.chainUntil = 0;
    this.shardLabel = '';
    this.shardText.setText('').setVisible(false);
    this.chainText.setText('').setVisible(false);
    for (const p of [...this.popups]) this._dropPopup(p);
    this.stripQueue = [];
    this.stripBusy = false;
    this.tweens.killTweensOf(this.stripC);
    this.stripC.setVisible(false);
    this.biomeCard?.stop();
    this._hideHint();
    for (const id of [...this.powerups.keys()]) this._removePowerup(id);
    for (const id of [...this.effects.keys()]) this._removeEffect(id);
    this.flowCrack = null;
    this.extras = {};
    this._paintExtras();
    this._resetTrickHud();
    this.tweens.killTweensOf(this.flowLostText);
    this.flowLostText.setAlpha(0);
    this.tweens.killTweensOf(this.bankLine);
    this.bankLine.setAlpha(0);
    this.gymReadyText?.setVisible?.(!!p?.readyMs);
  }

  onGymReadyGo() {
    this.gymReadyText?.setVisible?.(false);
    this._flash('GO');
  }

  onGymSetupUnlocked() {
    this._banner('GYM SETUP UNLOCKED', 'cyan', 1);
  }

  onRunEnd() {
    this.comboInfo.setText('');
    this._setPending(0);
    this._toastMissions();
  }

  /**
   * W2: a mission was completed mid-run. Shares the milestone strip queue so HUD stacking is
   * unchanged and the toast cannot collide with a MILESTONE or NEW BEST slide.
   * @param {{id:string,title?:string,xp?:number,shards?:number}} p
   */
  onMissionCompleted(p) {
    if (!p) return;
    if (p.id) this.missionToastsThisRun.add(p.id);
    this._strip(missionToastText(p, p.title), 'lime', { mission: p });
  }

  /**
   * Run-end mission toast. RunScene stops this HUD CRASH_TO_GAMEOVER_MS (950 ms) after RUN_END, and one strip
   * already takes 940 ms, so a second queued toast was always cut off (audit UI-3). Every completion not
   * already toasted mid-run is folded into ONE strip ("2 MISSIONS DONE  +100 XP"; a single one keeps its
   * title), together with any mid-run mission toast still waiting in the queue, run on the shorter RUN_END
   * timing and put ahead of any stale strip still waiting in the queue.
   * Game Over lists the missions by name right after. ProgressionService has already published the awards
   * by the time RUN_END reaches this scene (it is registered first in createServices); if it somehow has
   * not, nothing is toasted rather than throwing at run end.
   */
  _toastMissions() {
    try {
      const awards = this.registry.get(REG.LAST_AWARDS);
      const done = awards && awards.missions && Array.isArray(awards.missions.completed)
        ? awards.missions.completed : [];
      // Mid-run toasts that have not started sliding yet would be cut off too: fold them in.
      const fresh = this.stripQueue.filter((j) => j.mission).map((j) => j.mission);
      this.stripQueue = this.stripQueue.filter((j) => !j.mission);
      for (const c of done) {
        if (!c) continue;
        if (c.id && this.missionToastsThisRun.has(c.id)) continue;
        if (c.id) this.missionToastsThisRun.add(c.id);
        fresh.push(c);
      }
      if (!fresh.length) return;
      const text = fresh.length === 1
        ? missionToastText(fresh[0], fresh[0].title)
        : stripToastText(`${fresh.length} MISSIONS`, fresh.reduce((n, c) => n + (Number(c.xp) || 0), 0));
      this._strip(text, 'lime', { front: true, timing: STRIP_TIMING.runEnd });
    } catch (e) { /* cosmetic */ }
  }

  /** Optional LINE pot / OVERCLOCK fields on any HUD payload: render when present, never invent them. */
  _ingestExtras(p) {
    const next = mergeExtras(this.extras, p);
    if (next !== this.extras) {
      this.extras = next;
      this._paintExtras();
    }
  }

  onScore(p) {
    this._ingestExtras(p);
    const prev = this.score;
    this.score = p.total || 0;
    this.scoreText.setText(fmtInt(this.score));
    if (this.score - prev >= 40) this._pop(this.scoreText, 2, 2.4);
  }

  onCombo(p) {
    this._ingestExtras(p);
    const m = p.multiplier || 1;
    const grew = m > this.multiplier + 1e-6;
    this.multiplier = m;
    this.comboText.setText(fmtMult(m));
    this.comboText.setColorKey(m >= 2.5 ? 'magenta' : m >= 1.5 ? 'amber' : 'lime');
    const n = (p.tricks && p.tricks.length) || 0;
    this.comboInfo.setText(n > 0 ? `${n} TRICK${n > 1 ? 'S' : ''} PENDING` : '');
    if (grew) this._pop(this.comboText, 2, 2.5);
    this._setPending(n > 0 ? p.pendingPoints || 0 : 0);
  }

  _setPending(raw, quiet) {
    const prev = this.pending;
    this.pendingRaw = raw;
    // what a clean landing would bank: pending x combo x the flow carried in
    this.pending = Math.round(raw * (this.multiplier || 1) * (this.flow || 1));
    if (this.pending <= 0) {
      this.pendingText.setText('');
      this._paintPot();
      return;
    }
    this.pendingText.setText(formatPot(this.pending));
    this._paintPot();
    if (this.pending > prev && !quiet) this._pop(this.pendingText, 2, 2.3);
  }

  /** The AT RISK pot: label, frame and pulse. Called when the pot changes and every frame while it is up. */
  _paintPot() {
    const g = this.potG;
    g.clear();
    if (this.pending <= 0) {
      this.potLabel.setVisible(false);
      this.potBoxRect = null;
      return;
    }
    const pal = this.theme.pal;
    const reduced = this._reduced();
    const i = potIntensity(this.pending);
    const pulse = potPulse(this.nowMs, this.pending, reduced);
    const labelPx = measureText('AT RISK');
    const box = potBox(labelPx, measureText(this.pendingText.main.text));
    this.potBoxRect = box;
    const key = i >= 0.6 ? 'magenta' : 'amber';
    const c = pal[key];
    g.fillStyle(pal.bg, 0.7);
    g.fillRect(box.x, box.y, box.w, box.h);
    if (i >= 0.35) { // the bigger the pot, the more glow rings around the frame
      g.fillStyle(c, 0.28 * pulse.alpha);
      frameRect(g, box.x - 1, box.y - 1, box.w + 2, box.h + 2, 1);
      if (i >= 0.7) frameRect(g, box.x - 2, box.y - 2, box.w + 4, box.h + 4, 1);
    }
    g.fillStyle(c, pulse.alpha);
    frameRect(g, box.x, box.y, box.w, box.h, pulse.frame);
    const numW = measureText(this.pendingText.main.text) * Math.max(2, this.pendingText.scaleX); // follows the number's pop so they never touch
    this.potLabel.setVisible(true).setX(RIGHT_COLUMN.right - RIGHT_COLUMN.pot.pad - numW - RIGHT_COLUMN.pot.labelGap);
    this.potLabel.setColorKey(key).setAlpha(reduced ? 1 : 0.65 + 0.35 * pulse.k);
    this.pendingText.setAlpha(1).setColorKey(pulse.hot ? 'text' : key);
  }

  /** LINE pot row (with bank-timer ring) and OVERCLOCK pips. Hidden unless the payloads carried the fields. */
  _paintExtras() {
    const pal = this.theme.pal;
    const ex = this.extras || {};
    const lg = this.lineG;
    lg.clear();
    const line = formatLine(ex);
    this.lineText.setVisible(!!line);
    if (line) {
      this.lineText.setText(line);
      const ring = lineRingFrac(ex);
      if (ring !== null) {
        const r = RIGHT_COLUMN.line.ringR;
        const cx = RIGHT_COLUMN.right - measureText(line) - r - 5;
        const cy = RIGHT_COLUMN.line.y + 4;
        lg.lineStyle(1, pal.bgAlt, 1);
        lg.strokeCircle(cx, cy, r);
        if (ring > 0.01) {
          lg.lineStyle(2, pal[ring < 0.25 ? 'danger' : 'amber'], 1);
          lg.beginPath();
          lg.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ring, false);
          lg.strokePath();
        }
      }
    }
    const tier = overclockTier(ex);
    const og = this.ocG;
    og.clear();
    this.ocText.setVisible(tier > 0);
    if (tier > 0) {
      const { pip, pipGap, y } = RIGHT_COLUMN.overclock;
      const total = 3 * pip + 2 * pipGap;
      const x0 = RIGHT_COLUMN.right - total;
      for (let k = 0; k < 3; k++) {
        og.fillStyle(pal[k < tier ? 'magenta' : 'bgAlt'], 1);
        og.fillRect(x0 + k * (pip + pipGap), y + 1, pip, pip);
      }
      this.ocText.setX(x0 - 4);
    }
  }

  _reduced() {
    try { return isReducedMotion(this); } catch (e) { return false; }
  }

  _resetTrickHud() {
    this.airTurns = 0;
    this.airKey = '';
    this.airText.setAlpha(0).setText('');
    this.stampAt = -1e9;
    this.stampLay = null;
    this.stampC.setVisible(false);
  }

  onBoost(p) {
    if (!p) return;
    const perfect = p.quality === 'perfect';
    const t = this.boostText;
    this.tweens.killTweensOf(t);
    t.setText(`BOOST +${fmtInt(Math.round(p.amountPxS || 0))}`).setColorKey(perfect ? 'amber' : 'lime');
    const base = perfect ? 3 : 2;
    this.boostScale = base;
    t.__snap = true;
    // pops about its centre by 25 %: stays inside the gap to the next slot
    t.setAlpha(1).setScale(base * 1.25);
    this.tweens.add({ targets: t, scaleX: base, scaleY: base, duration: 150, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: perfect ? 900 : 600, duration: 300 });
    // speed readout flash
    this.speedText.setColorKey('amber');
    this._pop(this.speedText, 1, perfect ? 1.4 : 1.3); // the shard row is 12 px below: a bigger pop would run into it
    this.time.delayedCall(450, () => { if (this.speedText.scene) this.speedText.setColorKey(speedTierColor(this.speedTierIndex)); });
    uiSfx(this, 'boost', { intensity: perfect ? 1 : 0.35 });
  }

  onNearMiss(p) {
    const bsod = p && p.hazardType === 'bsod';
    // One discovery is allowed; after that, no Surfing the Void tutorial,
    // chain callout or refill popup. Players notice the behavior themselves.
    const first = bsod && p.gymDiscovered === true;
    if (bsod && !first) return; // Secret mechanic: no repeat popups after discovery.
    const label = first ? 'BITSTREAM BLUFF' : 'NEAR MISS';
    this._popup(`${label} +${fmtInt((p && p.points) || 25)}`, bsod ? 'amber' : 'magenta');
    if (first) this._strip('BSOD GYM DISCOVERED', 'cyan');
    const earned = Array.isArray(p?.achievementsEarned) ? p.achievementsEarned : [];
    if (earned.includes('bluff-the-bsod')) this._strip('BLUFFING THE BSOD UNLOCKED', 'amber');
    if (earned.includes('surfing-the-void')) this._strip('SURFING THE VOID UNLOCKED', 'amber');
    uiSfx(this, 'nearMiss');
  }

  onShard(p) {
    if (!p) return;
    this.shards = p.count != null ? p.count : this.shards + 1;
    this.chain = p.chain || 0;
    this.chainUntil = this.nowMs + CHAIN_LIFE_MS;
    this.shardLabel = `SHARDS ${fmtInt(this.shards)}`;
    this.shardText.setText(this.shardLabel).setVisible(true);
    this._pop(this.shardText, 1, 1.4);
    const show = this.chain > 1;
    this.chainText.setVisible(show);
    if (show) {
      this.chainText.setText(`x${this.chain}`);
      this._pop(this.chainText, 1, 1.5);
    }
    uiSfx(this, 'shard', { step: Math.max(0, this.chain - 1) });
  }

  onMilestone(p) {
    const pts = p && p.points > 0 ? `  +${fmtInt(p.points)}` : '';
    this._strip(`SECTOR ${(p && p.sector) || ''}${pts}`, 'cyan');
    uiSfx(this, 'milestone');
  }

  onBiomeEnter(p) {
    if (!p || !p.name) return;
    // #636: the CRT channel-change card replaces the plain strip (never both)
    if (this.biomeCard) this.biomeCard.play(p.entering ? p.name : 'Bitstream', p.entering ? p.id : null, { reduced: isReducedMotion(this) });
    else if (p.entering) this._strip(p.name.toUpperCase(), 'magenta');
    else this._strip('BITSTREAM', 'cyan');
  }

  onMusicTrackChanged(payload) {
    // Song changes are announced by the actual in-world billboard owned by
    // RunScene. Never display a second, competing central HUD toast.
  }

  onNewBest() {
    if (this.bestShown) return;
    this.bestShown = true;
    this._strip('NEW BEST DISTANCE', 'amber');
    uiSfx(this, 'newBest');
  }

  onHint(p) {
    if (!p) return;
    if (!p.show) {
      if (this.hintId === p.id) this._hideHint();
      return;
    }
    const router = this.registry.get(REG.INPUT);
    const ov = router && router.pad && router.pad.overlay;
    const src = router && router.pad && router.pad.state && router.pad.state.lastSource;
    const mode = (ov && ov.isVisible && ov.isVisible()) || src === 'touch' ? 'touch' : src === 'gamepad' ? 'gamepad' : 'keyboard';
    // Label wording per control layout lives in ui/HintText.js (valley push hints never teach the BSOD escape).
    const layout = this.registry.get(REG.SETTINGS)?.controlLayout || 'tricksRight';
    const label = hintLabel(p.id, mode, layout, this.registry.get(REG.SETTINGS)?.keyBindings);
    if (!label) return;
    this.hintId = p.id;
    this.hintX = 0; // _layout picks the free spot on the next frame
    this.hintY = HINT_ROWS[0];
    this.hintT.setText(label).setVisible(true);
    this.hintChip = { w: measureText(label) + 14, key: 'cyan' };
    this.hintG.setVisible(true);
    this._paintHint();
    this.hintUntil = this.nowMs + HINT_MAX_MS;
  }

  _hideHint() {
    this.hintId = null;
    this.hintUntil = 0;
    this.hintChip.w = 0;
    this.hintG.setVisible(false);
    this.hintT.setVisible(false);
    this._paintHint();
  }

  /**
   * @param {string} text
   * @param {string} key palette key
   * @param {{front?:boolean, timing?:{inMs:number,holdMs:number,outMs:number}, mission?:Object}} [o]
   *   front = jump the queue; mission = the completion this toast announces (so RUN_END can fold it)
   */
  _strip(text, key, o = {}) {
    const job = { text, key, timing: o.timing || STRIP_TIMING.normal };
    if (o.mission) job.mission = o.mission;
    if (o.front) this.stripQueue.unshift(job);
    else this.stripQueue.push(job);
    if (!this.stripBusy) this._nextStrip();
  }

  _nextStrip() {
    const job = this.stripQueue.shift();
    if (!job) {
      this.stripBusy = false;
      return;
    }
    this.stripBusy = true;
    this.stripKey = job.key;
    this._paintStrip();
    this.stripT.setText(job.text).setColorKey(job.key);
    const c = this.stripC;
    this.tweens.killTweensOf(c);
    c.__snap = true;
    c.setVisible(true).setX(-GAME_WIDTH);
    // normal: slide in 220 ms, hold 500 ms, slide out 220 ms (< 1 s total); RUN_END: shorter, see STRIP_TIMING
    const tm = job.timing || STRIP_TIMING.normal;
    this.tweens.add({ targets: c, x: 0, duration: tm.inMs, ease: 'Cubic.easeOut' });
    this.tweens.add({
      targets: c, x: GAME_WIDTH, delay: tm.inMs + tm.holdMs, duration: tm.outMs, ease: 'Cubic.easeIn',
      onComplete: () => { c.setVisible(false); this._nextStrip(); },
    });
  }

  onDistance(p) {
    const m = p.meters || 0;
    this.meters = m;
    this.distText.setText(`${fmtInt(m)} M`);
    if (this.nowMs < this.exactSpeedUntil) return;
    const dt = (this.nowMs - this.lastDist.t) / 1000;
    if (dt > 0.05 && dt < 2) {
      const v = (m - this.lastDist.m) / dt;
      this.speedMs = this.speedMs ? this.speedMs * 0.6 + v * 0.4 : v;
      this.speedText.setText(`${fmtInt(Math.max(0, this.speedMs) * 3.6)} KM/H`);
    }
    this.lastDist = { m, t: this.nowMs };
  }

  onSpeed(p) {
    if (!p) return;
    this._ingestExtras(p);
    this.exactSpeedUntil = this.nowMs + 600;
    this.speedMs = (p.speedPxS || 0) / PIXELS_PER_METER;
    this.speedText.setText(`${fmtInt(this.speedMs * 3.6)} KM/H`);
    // VELOCITY BONUS tiers are scored on HORIZONTAL speed, so the readout uses vx when RunScene sends it (a steep
    // fall must not shout BLAZING when the trick would not get it).
    const tierSpeed = Number.isFinite(p.vxPxS) ? Math.abs(p.vxPxS) : p.speedPxS;
    const tier = hudTierStep(this.speedTierIndex, tierSpeed);
    if (tier.index !== this.speedTierIndex) this._setSpeedTier(tier.index);
    // FAST is common (about a third of tricks) so it only tints; higher tiers get a callout, at most one per cooldown.
    if (tier.rose && tier.index >= SPEED_CALLOUT_MIN_TIER && this.nowMs >= (this.speedCalloutUntil || 0)) {
      this.speedCalloutUntil = this.nowMs + SPEED_CALLOUT_COOLDOWN_MS;
      this._popup(`${SCORING.speedStyle[tier.index].label}!`, speedTierColor(tier.index));
    }
    if (Number.isFinite(p.flowTimeoutMs) && p.flowTimeoutMs > 0) this.flowTimeoutMs = p.flowTimeoutMs;
    // flow resync (also covers a missed FLOW_* event and a timeout refresh at the x3.0 cap)
    if (p.flow != null) {
      if (p.flow > 1.001 && (Math.abs(p.flow - this.flow) > 1e-6 || Math.abs((p.flowFrac || 0) - this.flowFrac) > 0.02)) {
        this._setFlow(p.flow, p.flowFrac || 0);
      } else if (p.flow <= 1.001 && this.flow > 1.001) {
        this._setFlow(1, 0);
      }
    }
  }

  onTrick(p) {
    const name = TRICK_NAMES[p.type] || idToLabel(p.type);
    const count = p.count > 1 ? ` X${p.count}` : '';
    // speedTier: optional label from ScoreManager (null when slow); ASCII separator, the pixel font has no middle dot
    const tierTag = typeof p.speedTier === 'string' && p.speedTier ? ` / ${p.speedTier}` : '';
    this._popup(`${p.isNew ? 'NEW ' : ''}${name}${count} +${fmtInt(p.value)}${tierTag}`, p.isNew ? 'lime' : 'cyan');
    this.airTurns = completedTurnsFromTrick(this.airTurns, p); // fallback for the rotation counter if the tracker cannot be read
  }

  onLanding(p) {
    this._ingestExtras(p);
    if (p.midSpin) this._popup('SPIN CUT  GRADE DOWN', 'magenta');
    this.airTurns = 0;
    this.airKey = '';
    this.airText.setAlpha(0);
    this._stamp(p);
  }

  /**
   * Landing grade stamp: PERFECT! (lime) / CLEAN (cyan) / SLOPPY (amber), the banked chain name and "+N" under it. Size grows with the
   * banked points (log scale). Driven by _updateStamp each frame: scale-pop, hold, fade (ui/TrickHud.js stampTimeline). A crash has its own banner.
   */
  _stamp(p) {
    const lay = stampLayout(p, POPUP_MAX_W);
    if (!lay) return;
    this.stampLay = lay;
    this.stampAt = this.nowMs;
    this.stampTl = stampTimeline(this._reduced());
    const set = (nt, line, key, anchorMid) => {
      nt.setVisible(!!line);
      if (!line) return;
      nt.setText(line.text).setScale(line.scale);
      if (key) nt.setColorKey(key);
      nt.setY(anchorMid ? line.y + line.h / 2 : line.y);
    };
    set(this.stampTitle, lay.title, lay.color, true);
    set(this.stampChain, lay.chain, 'text', false);
    set(this.stampPts, lay.pts, 'amber', false);
    this.stampC.__snap = true;
    this.stampC.__snapX = true;
    this.stampC.setVisible(true).setAlpha(1);
    this._updateStamp();
  }

  _updateStamp() {
    const lay = this.stampLay;
    if (!lay) return;
    const t = this.nowMs - this.stampAt;
    const tl = this.stampTl;
    const a = stampAlpha(t, tl);
    if (a <= 0) {
      this.stampLay = null;
      this.stampC.setVisible(false);
      return;
    }
    this.stampC.setAlpha(a);
    const k = stampPopScale(t, tl);
    this.stampTitle.setScale(lay.title.scale * k);
    const detail = Math.min(1, Math.max(0, (t - 90) / 120)); // the detail lines land just after the title slams in
    this.stampChain.setAlpha(detail);
    this.stampPts.setAlpha(detail);
  }

  /** Live mid-air rotation counter: reads the tracker's accumulators (read-only); falls back to completed turns from EVT.TRICK. */
  _updateAir() {
    let tr = null;
    try { tr = this.scene.get(SCENES.RUN)?.tricks ?? null; } catch (e) { tr = null; }
    let ro = null;
    if (tr && typeof tr._air === 'boolean') ro = rotationReadout(readAirRotation(tr));
    else if (this.airTurns > 0) ro = { text: `ROT x${this.airTurns}`, color: 'lime', halves: this.airTurns * 2 };
    const t = this.airText;
    if (!ro) {
      if (t.alpha !== 0) t.setAlpha(0);
      this.airKey = '';
      return;
    }
    t.setText(ro.text).setColorKey(ro.color);
    t.setAlpha(1);
    if (ro.text !== this.airKey) {
      const grew = ro.halves > (this.airHalves || 0);
      this.airKey = ro.text;
      this.airHalves = ro.halves;
      if (grew && !this._reduced()) this._pop(t, 2, 2.4);
    }
  }

  // ---------------------------------------------------------------- flow

  /** Apply flow state to the meter: visibility, text, colour. frac = remaining timeout 0..1. */
  _setFlow(flow, frac) {
    this.flow = flow;
    this.flowFrac = Math.max(0, Math.min(1, frac));
    const on = flow > 1.001;
    this.flowText.setVisible(on);
    this.flowG.setVisible(on);
    if (on) {
      this.flowCrack = null;
      this.flowText.setText(`FLOW x${flow.toFixed(2)}`).setColorKey(flowColor(flow));
      this._paintFlow();
    }
    this._setPending(this.pendingRaw, true);
  }

  /**
   * Flow hot-bar: a framed, notched bar that runs hotter as flow climbs. Glow rings appear at x2, x2.5 and x3 and pulse;
   * a gain flashes the bar white for ~260 ms; the low-timeout blink stays. Reduce motion: steady glow, no flash flicker.
   */
  _paintFlow() {
    const g = this.flowG;
    g.clear();
    if (this.flow <= 1.001) return;
    const pal = this.theme.pal;
    const reduced = this._reduced();
    const x = GAME_WIDTH - 8 - FLOW_BAR_W;
    const y = FLOW_BAR_Y;
    const low = !reduced && this.flowFrac < 0.25 && Math.floor(this.nowMs / 110) % 2 === 0;
    const c = pal[low ? 'danger' : flowColor(this.flow)];
    const layers = flowGlowLayers(this.flow);
    const beat = reduced ? 0.8 : 0.6 + 0.4 * Math.sin(this.nowMs * (0.006 + layers * 0.002));
    for (let k = layers; k >= 1; k--) { // outermost ring first, so inner rings stay crisp
      g.fillStyle(c, (0.5 - 0.1 * k) * beat);
      frameRect(g, x - 1 - k, y - 1 - k, FLOW_BAR_W + 2 + 2 * k, FLOW_BAR_H + 2 + 2 * k, 1);
    }
    g.fillStyle(pal.bg, 0.8);
    g.fillRect(x - 1, y - 1, FLOW_BAR_W + 2, FLOW_BAR_H + 2);
    g.fillStyle(pal.bgAlt, 1);
    g.fillRect(x, y, FLOW_BAR_W, FLOW_BAR_H);
    const fill = Math.round(FLOW_BAR_W * this.flowFrac);
    g.fillStyle(c, 1);
    g.fillRect(x, y, fill, FLOW_BAR_H);
    g.fillStyle(pal.bg, 0.55); // notches at quarters: the bar reads as a gauge, not a line
    for (let q = 1; q < 4; q++) g.fillRect(x + Math.round((FLOW_BAR_W * q) / 4), y, 1, FLOW_BAR_H);
    g.fillStyle(c, 1);
    frameRect(g, x - 1, y - 1, FLOW_BAR_W + 2, FLOW_BAR_H + 2, 1);
    const flash = flowFlash(this.nowMs - this.flowGainAt);
    if (flash > 0) {
      g.fillStyle(pal.text, 0.85 * flash);
      g.fillRect(x, y, Math.max(fill, 2), FLOW_BAR_H);
      frameRect(g, x - 2, y - 2, FLOW_BAR_W + 4, FLOW_BAR_H + 4, 1);
    }
  }

  /** FLOW LOST: the bar splits along a jagged crack and flickers out (danger colour) for ~650 ms after the flow clears. */
  _paintFlowCrack() {
    const g = this.flowG;
    g.clear();
    const cr = this.flowCrack;
    if (!cr) return;
    const age = this.nowMs - cr.at;
    if (!crackVisible(age, this._reduced())) return;
    const pal = this.theme.pal;
    const x = GAME_WIDTH - 8 - FLOW_BAR_W;
    const y = FLOW_BAR_Y;
    const fill = Math.max(8, Math.round(FLOW_BAR_W * cr.frac));
    const pts = crackPoints(FLOW_BAR_W, FLOW_BAR_H, Math.min(0.85, cr.frac * 0.8));
    const cx = pts[0].x;
    const drop = Math.min(2, Math.floor(age / 120)); // the halves slump apart a little
    g.fillStyle(pal.bgAlt, 1);
    g.fillRect(x, y, FLOW_BAR_W, FLOW_BAR_H);
    g.fillStyle(pal.danger, 1);
    g.fillRect(x, y + drop, Math.min(fill, cx), FLOW_BAR_H);
    if (fill > cx + 2) g.fillRect(x + cx + 2, y - drop, fill - cx - 2, FLOW_BAR_H);
    g.fillStyle(pal.text, 1);
    for (const q of pts) g.fillRect(x + q.x, y + Math.min(FLOW_BAR_H - 1, q.y), 1, 2);
    g.fillStyle(pal.danger, 1);
    frameRect(g, x - 1, y - 1, FLOW_BAR_W + 2, FLOW_BAR_H + 2, 1);
  }

  onFlowChanged(p) {
    if (!p) return;
    const flow = p.flow || 1;
    const rose = flow > this.flow + 1e-6;
    const step = Math.floor(flow * 2); // colour steps at 1.5 / 2 / 2.5
    this._setFlow(flow, p.timeoutFrac != null ? p.timeoutFrac : 1);
    if (flow > 1.001) {
      this.tweens.killTweensOf(this.flowText);
      this.flowText.setAlpha(1);
      if (rose) {
        this.flowGainAt = this.nowMs;
        this._pop(this.flowText, 1, step > this.flowStep ? 2.6 : 1.8);
        uiSfx(this, 'flowUp', { flow });
      } else {
        // sloppy landing, shield hit or timeout halving: partly lost (the bar was refilled by the event's timeoutFrac)
        this._pop(this.flowText, 1, 1.4);
        uiSfx(this, 'uiBack', { pitch: 0.8, volume: 0.6 });
        if (p.reason === 'timeout') {
          this.flowText.setColorKey('danger');
          this.time.delayedCall(350, () => {
            if (this.flowText.scene && this.flow > 1.001) this.flowText.setColorKey(flowColor(this.flow));
          });
        }
      }
    }
    this.flowStep = step;
  }

  /** THE LINE banked: a short strip with the points that landed in the total. */
  onLineBanked(p) {
    if (p && Number.isFinite(p.points) && p.points > 0) this._strip(`LINE BANKED +${fmtInt(Math.round(p.points))}`, 'lime');
  }

  /** THE LINE lost to a crash / wreck / reset. */
  onLineLost(p) {
    if (p && Number.isFinite(p.points) && p.points > 0) this._strip(`LINE LOST -${fmtInt(Math.round(p.points))}`, 'danger');
  }

  onFlowLost() {
    const lostFlow = this.flow;
    const lostFrac = this.flowFrac;
    this._setFlow(1, 0);
    this.flowStep = 0;
    if (lostFlow > 1.001) { // crack the bar open instead of letting it vanish
      this.flowCrack = { at: this.nowMs, flow: lostFlow, frac: Math.max(0.3, lostFrac) };
      this.flowG.setVisible(true);
      this._paintFlowCrack();
    }
    const t = this.flowLostText;
    this.tweens.killTweensOf(t);
    t.setY(FLOW_Y).setAlpha(1).setScale(1.6);
    this.tweens.add({ targets: t, scaleX: 1, scaleY: 1, duration: 150, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, y: FLOW_Y + 6, delay: 800, duration: 300 });
    uiSfx(this, 'flowLost');
  }

  onPowerCollected(p) {
    const id = p.id;
    const total = p.durationMs || 0;
    const old = this.powerups.get(id);
    if (old) old.text.destroy();
    const info = this._powerInfo(id);
    const t = this._t(0, BOOSTS_ROW.y + 6, '', { color: 'text', outline: 'dark' });
    t.setAlpha(this.boostsAlpha);
    // Glitch Mod chip: a permanent label (the mod name) instead of the `xN` charge count, coloured by the mod's palette key.
    const label = id === 'glitchMod' && typeof p.label === 'string' ? p.label : null;
    if (label) { t.setText(label); this.glitchModKey = p.colorKey || 'magenta'; }
    this.powerups.set(id, { total, remaining: total, charges: p.charges || 0, text: t, label });
    if (!label) t.setText(total > 0 ? `${fmtSec(total)}S` : `x${p.charges || 1}`);
    this.boostsKey = '';
    this._layoutPowerups();
    this._popup(label || info.name, this._powerColor(id));
  }

  /** Run Glitch Mods: the active mod's HUD chip (reuses the power-up chip: permanent label, no timer). No-op for no / unknown mod. */
  _showGlitchMod(modId) {
    const m = glitchMod(modId);
    if (!m) return;
    this.onPowerCollected({ id: 'glitchMod', durationMs: 0, charges: 0, granted: true, label: m.name, colorKey: m.color });
  }

  _powerColor(id) {
    if (id === 'glitchMod' && this.glitchModKey) return this.glitchModKey;
    const info = this._powerInfo(id);
    return (this.content.powerups && this.content.powerups[id] && this.content.powerups[id].colorKey) || info.color;
  }

  onPowerExpired(p) {
    if (this.powerups.has(p.id)) this._removePowerup(p.id);
  }

  _removePowerup(id) {
    const e = this.powerups.get(id);
    if (e) e.text.destroy();
    this.powerups.delete(id);
    this.boostsKey = '';
    this._layoutPowerups();
  }

  /** Label width (unscaled font px) a chip reserves: timers reserve `00.0S` so the row does not shuffle as they count down. */
  _powerLabelPx(p) {
    if (p.label) return measureText(p.label);
    if (p.total > 0) return Math.max(measureText('00.0S'), measureText(p.text.main.text));
    return measureText(p.text.main.text || 'x1');
  }

  /** Top-left boosts chips (ui/HudLayout.js BOOSTS_ROW): under the score / distance / speed rows, and under the shard row when it shows. */
  _layoutPowerups() {
    const row = [this.shardText, this.chainText].find((t) => t && this._shown(t));
    const top = row ? Math.max(BOOSTS_ROW.y, Math.ceil(this._trect(row).y + 8 + 3)) : BOOSTS_ROW.y;
    if (!this.powerups) return;
    const list = [...this.powerups.values()];
    const { chips, box } = boostsLayout(list.map((p) => boostChipWidth(this._powerLabelPx(p))), top);
    const key = chips.map((r) => `${r.x},${r.y},${r.w}`).join('|');
    list.forEach((p, i) => {
      p.rect = chips[i];
      p.text.setPosition(chips[i].x + BOOSTS_ROW.chip + BOOSTS_ROW.labelGap, chips[i].y + 6);
    });
    this.boostsTop = top;
    this.boostsBox = box;
    if (key !== this.boostsKey) {
      this.boostsKey = key;
      if (this.powerG) this._paintPowerups();
    }
  }

  /**
   * The rider, a centre banner or the full-width strip passing over the boosts chips dims them (like the minimap); they
   * never move, and they never push a banner down into the playfield.
   */
  _dimPowerups() {
    const box = this.boostsBox;
    const rider = this.minimap && this.minimap.rider;
    const a = box && ((rider && rectsHit(box, rider, 2)) || (this._minimapOccluders || []).some((o) => rectsHit(box, o)))
      ? BOOSTS_OCCLUDED_ALPHA : 1;
    if (a === this.boostsAlpha || !this.powerG) return;
    this.boostsAlpha = a;
    this.powerG.setAlpha(a);
    for (const p of this.powerups.values()) p.text.setAlpha(a);
  }

  /**
   * Issue #47: one warning per pack and the pass bonuses, through the centre popup line. Attack telegraphs are
   * drawn on the bear itself (ring, "!" and name tag), so they never stack popups on top of banners.
   */
  onKodiak(p) {
    if (!p) return;
    if (p.type === 'incoming') {
      const side = p.from === 'both' ? 'BOTH SIDES' : p.from === 'behind' ? 'BEHIND' : 'AHEAD';
      const who = p.mode === 'mixed' ? 'MIXED KODIAK PACK' : `${p.members?.[0] || ''} PACK`;
      this._popup(`!! ${who} ${side} !!`, 'danger');
    } else if (p.type === 'passed') this._popup(`${p.air ? 'BEAR HOP' : 'KODIAK PASSED'} +${p.points}`, 'lime');
    else if (p.type === 'shove') this._popup(`BUMPED BY ${p.short}`, 'amber');
  }

  onHazard(p) {
    if (p.effect === 'crash') return;
    const info = EFFECT_INFO[p.effect];
    if (!info) return;
    const dur = Math.max(p.durationMs || 0, info.showMs || 0);
    let e = this.effects.get(p.effect);
    if (!e) {
      const t = this._t(GAME_WIDTH / 2, this.warnY + this.effects.size * 11, '', { color: info.color, anchor: 'center', outline: 'dark' });
      t.__snap = true;
      e = { text: t, remaining: 0, total: 0 };
      this.effects.set(p.effect, e);
    }
    e.remaining = e.total = dur;
    e.label = (p.hazardId && HAZARD_LABEL[p.hazardId]) || null;
    this._updateEffect(p.effect, e);
  }

  _updateEffect(key, e) {
    const info = EFFECT_INFO[key];
    e.text.setText(`!! ${e.label || info.label} ${fmtSec(e.remaining)} !!`);
    e.text.setColorKey(Math.floor(this.nowMs / 150) % 2 === 0 ? info.color : 'text');
  }

  onEffectEnd(p) {
    if (p && this.effects.has(p.effect)) this._removeEffect(p.effect);
  }

  _removeEffect(key) {
    const e = this.effects.get(key);
    if (e) e.text.destroy();
    this.effects.delete(key); // the rest glide up in _layout
  }

  onZoneEnter(p) {
    this.zones = this.zones.filter((z) => z.modId !== p.modId);
    this.zones.push({ modId: p.modId });
    this._refreshZone();
    const info = ZONE_INFO[p.modId];
    if (info) this._pop(this.zoneText, 1, 1.5);
  }

  onZoneExit(p) {
    this.zones = this.zones.filter((z) => z.modId !== p.modId);
    this._refreshZone();
  }

  _refreshZone() {
    const z = this.zones[this.zones.length - 1];
    if (!z) {
      this.zoneChip.w = 0;
      this.zoneG.setVisible(false);
      this.zoneText.setVisible(false);
      this._paintZone();
      return;
    }
    const info = ZONE_INFO[z.modId] || { name: idToLabel(z.modId), sub: '', color: 'cyan' };
    const mod = this.content.terrainMods && this.content.terrainMods[z.modId];
    const key = (mod && mod.colorKey) || info.color;
    const label = info.sub ? `${info.name} // ${info.sub}` : info.name;
    this.zoneText.setText(label).setColorKey(key);
    this.zoneChip = { w: measureText(label) + 14, key };
    this.zoneG.setVisible(true);
    this.zoneText.setVisible(true);
    this._paintZone();
  }

  onGlitchStart(p) {
    this.glitchUntil = this.nowMs + Math.min(250, (p && p.durationMs) || 100);
    this.glitchPower = Math.max(1, Math.round(((p && p.intensity) || 0.5) * 4));
  }

  onGlitchEnd() {
    this.glitchUntil = 0;
    this.hud.setPosition(0, 0).setAlpha(1);
  }

  onCrash(p) {
    if (p && p.negated) {
      this._banner('BACKUP COPY USED', 'amber', 1);
    } else {
      // Readable Chaos phase 3: the banner names the killer (CrashReport.killerName; a hazard that cannot kill never is)
      const hz = (this.registry.get(REG.CONTENT) || {}).hazards || {};
      const name = killerName(p && p.cause, p && p.hazardId ? hz[p.hazardId] : null);
      this._banner(name, 'danger', name.length * 18 > 460 ? 2 : 3); // 6 px a glyph at scale 3 in a 480 px HUD
      this.comboInfo.setText('');
      // the landing stamp's slot sits inside CrashFx's SIGNAL LOST stamp: a crash right after a landing must not leave it there
      this.stampLay = null;
      this.stampC?.setVisible(false);
    }
    this.airTurns = 0;
    this.airKey = '';
    this.airText?.setAlpha(0);
  }

  onRespawn(p) {
    this.airTurns = 0;
    this.airKey = '';
    this.airText.setAlpha(0);
    if (p && p.reason === 'manual') this._popup(p.comboPenalty > 0 ? `RESET  -${p.comboPenalty} COMBO` : 'RESET', 'amber');
  }

  onPause() {
    this.frozen = true;
    this.tweens.pauseAll();
  }

  onResume() {
    this.frozen = false;
    this.tweens.resumeAll();
  }

  // ---------------------------------------------------------------- effects

  _pop(textObj, base, peak) {
    this.tweens.killTweensOf(textObj);
    textObj.setScale(peak);
    this.tweens.add({ targets: textObj, scaleX: base, scaleY: base, duration: 220, ease: 'Back.easeOut' });
  }

  _flash(text) {
    const f = this.flash;
    this.tweens.killTweensOf(f);
    f.__snap = true;
    f.setText(text).setAlpha(1).setScale(2.5);
    this.tweens.add({ targets: f, scaleX: 2, scaleY: 2, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: f, alpha: 0, delay: 750, duration: 300 });
  }

  _banner(text, color, scale) {
    const b = this.banner;
    this.tweens.killTweensOf(b);
    this.bannerScale = scale;
    b.__snap = true;
    b.setText(text).setColorKey(color).setScale(scale * 1.25).setAlpha(1);
    this.tweens.add({ targets: b, scaleX: scale, scaleY: scale, duration: 140, ease: 'Back.easeOut' });
    this.tweens.add({ targets: b, alpha: 0, delay: 900, duration: 250 });
  }

  /** Records the HUD speed tier and tints the speed readout to match (none = the default cyan). */
  _setSpeedTier(index) {
    this.speedTierIndex = index;
    if (this.speedText && this.speedText.scene) this.speedText.setColorKey(speedTierColor(index));
  }

  _popup(text, color) {
    // older popups drop one slot (positions come from _layout, which glides them down)
    for (const p of this.popups) this.tweens.killTweensOf(p);
    const t = this._t(GAME_WIDTH / 2, POPUP_Y, text, { color, anchor: 'center', outline: 'dark' });
    t.__snap = true;
    t.setScale(1.25);
    this.popups.unshift(t);
    this.tweens.add({ targets: t, scaleX: 1, scaleY: 1, duration: 140, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: t, alpha: 0, delay: 650, duration: 350,
      onComplete: () => this._dropPopup(t),
    });
    while (this.popups.length > MAX_POPUPS) this._dropPopup(this.popups[this.popups.length - 1]);
    // earlier popups keep fading from where they are
    for (const p of this.popups) {
      if (p !== t) {
        this.tweens.add({ targets: p, alpha: 0, delay: 400, duration: 300, onComplete: () => this._dropPopup(p) });
      }
    }
  }

  _dropPopup(t) {
    const i = this.popups.indexOf(t);
    if (i >= 0) this.popups.splice(i, 1);
    this.tweens.killTweensOf(t);
    if (t.scene) t.destroy();
  }

  // ---------------------------------------------------------------- layout

  /** Screen box of a NeonText (game px), from its current scale and anchor. */
  _trect(nt) {
    const s = nt.scaleX;
    const w = measureText(nt.main.text) * s;
    const h = 8 * s;
    return { x: nt.x - w * nt.main.originX, y: nt.y - h * nt.main.originY, w, h };
  }

  _shown(nt) {
    return nt.visible && nt.alpha > 0.03 && !!nt.main.text;
  }

  /** Boxes of the fixed HUD rows that are showing (what the centre banners must not touch). */
  _fixedRects() {
    const out = [];
    for (const nt of [this.scoreLabel, this.scoreText, this.distText, this.speedText, this.shardText, this.chainText,
      this.comboLabel, this.comboText, this.comboInfo, this.flowText, this.flowLostText, this.lineText, this.ocText]) {
      if (this._shown(nt)) out.push(this._trect(nt));
    }
    if (this.potBoxRect) out.push(this.potBoxRect); // the AT RISK frame (label + number + padding)
    if (this.flowG.visible) {
      const ring = 1 + Math.max(flowGlowLayers(this.flow), 1); // frame plus glow rings (a gain flash reaches one ring out)
      out.push({ x: GAME_WIDTH - 8 - FLOW_BAR_W - ring, y: FLOW_BAR_Y - ring, w: FLOW_BAR_W + 2 * ring, h: FLOW_BAR_H + 2 * ring });
    }
    return out;
  }

  /** Boxes (game px) of the on-screen touch buttons, read from the DOM overlay and mapped through the canvas rectangle. */
  _refreshTouchRects() {
    this.touchAt = this.nowMs;
    const router = this.registry.get(REG.INPUT);
    const ov = router && router.pad && router.pad.overlay;
    const root = ov && ov.isVisible && ov.isVisible() && ov.root;
    const canvas = this.game.canvas;
    const out = [];
    if (root && root.querySelectorAll && canvas && canvas.getBoundingClientRect) {
      const cr = canvas.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        const sx = GAME_WIDTH / cr.width;
        const sy = GAME_HEIGHT / cr.height;
        for (const el of root.querySelectorAll('.bb-cl, .bb-thumb')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) out.push({ x: (r.left - cr.left) * sx, y: (r.top - cr.top) * sy, w: r.width * sx, h: r.height * sy });
        }
      }
    }
    this.touchRects = out;
  }

  /**
   * Where the sled is on screen (game px), padded to include the rider and canopy; null when unknown. Read-only: only RunScene's camera view and the
   * sled's x / y are read. The stamp and the rotation counter slide sideways around this box, so they never cover the sled (it drifts toward
   * the middle of the screen at speed).
   */
  _sledRect() {
    try {
      const rs = this.scene.get(SCENES.RUN);
      const wv = rs.cameras.main.worldView;
      const sl = rs.sled;
      if (!sl || !wv || !(wv.width > 0) || !Number.isFinite(sl.x) || !Number.isFinite(sl.y)) return null;
      const k = GAME_WIDTH / wv.width;
      return { x: (sl.x - wv.x) * k - 34, y: (sl.y - wv.y) * k - 38, w: 68, h: 56 };
    } catch (e) { return null; }
  }

  _glideX(obj, tx, dt) {
    if (obj.__laidX === undefined || obj.__snapX) {
      obj.__laidX = true;
      obj.__snapX = false;
      obj.x = tx;
      return;
    }
    const d = tx - obj.x;
    obj.x = Math.abs(d) < 1 ? tx : Math.round(obj.x + d * Math.min(1, dt / 90));
  }

  _glide(obj, ty, dt) {
    if (obj.__snap || obj.__laid === undefined) {
      obj.__snap = false;
      obj.__laid = true;
      obj.y = ty;
      return;
    }
    const d = ty - obj.y;
    obj.y = Math.abs(d) < 1 ? ty : Math.round(obj.y + d * Math.min(1, dt / 70));
  }

  /** Stack the centre slots and place the bottom row. Called every frame; cheap (a dozen rectangles). */
  _layout(dt) {
    if (this.nowMs - this.touchAt > 500) this._refreshTouchRects();
    const cx = GAME_WIDTH / 2;
    const touch = this.touchRects;
    // top-left boosts chips under the stats column (they follow the shard row when it appears). Like the minimap they never
    // push a banner into the playfield: a centre banner or the strip crossing them only dims them (_dimPowerups).
    this._layoutPowerups();
    const keep = this._fixedRects().concat(touch);

    // zone chip: top centre, below the touch pause / reset buttons when those are up
    let chipBox = null;
    if (this.zoneChip.w) {
      const w = this.zoneChip.w + 8;
      const y = stackY([{ w, h: 13, pref: 3 }], { cx, gap: 3, keepOuts: touch })[0];
      if (y !== this.zoneY) {
        this.zoneY = y;
        this._paintZone();
      }
      this.zoneText.setY(y + 3);
      chipBox = { x: cx - w / 2, y, w, h: 13 };
    } else this.zoneY = 3;
    if (chipBox) keep.push(chipBox);

    // centre stack, in priority order; each entry is {obj, w, h, pref, kind}
    const slots = [];
    const add = (obj, w, h, pref, kind) => slots.push({ obj, w, h, pref, kind });
    for (const e of this.effects.values()) add(e.text, measureText(e.text.main.text), 8, SLOT.warn, 'top');
    if (this._shown(this.boostText)) add(this.boostText, measureText(this.boostText.main.text) * this.boostScale, 8 * this.boostScale, SLOT.boost, 'mid');
    if (this.airText && this._shown(this.airText)) add(this.airText, measureText(this.airText.main.text) * 2, 16, SLOT.air, 'mid');
    if (this.stampC && this.stampLay && this.stampC.visible && this.stampC.alpha > 0.03) {
      slots.push({ obj: this.stampC, w: this.stampLay.w, h: this.stampLay.h, pref: SLOT.stamp, kind: 'top' });
    }
    if (this._shown(this.flash)) add(this.flash, measureText(this.flash.main.text) * 2, 16, SLOT.flash, 'mid');
    // The strip is a FULL-WIDTH band, not a text box: its background fill crosses the whole row, so measuring
    // only its text (the W2 defect) let it paint over "FLOW x1.25" and the trick popups. It takes its slot in
    // this same stack (between the flash and the bank line, in SLOT order) as a `full` item, tested across
    // the whole row. It used to be placed separately with placeBand, which ignored the stack, so it sat on
    // the PERFECT flash, the bank line and the CRASH banner (audit U5a/b/c).
    const stripUp = this.stripC.visible && Boolean(this.stripT.main.text);
    if (stripUp) slots.push({ obj: this.stripC, w: GAME_WIDTH, h: STRIP_BAND.h, pref: SLOT.strip, kind: 'band', full: true });
    if (this._shown(this.bankLine)) add(this.bankLine, measureText(this.bankLine.main.text) * 2, 16, SLOT.bank, 'mid');
    if (this._shown(this.banner)) add(this.banner, measureText(this.banner.main.text) * this.bannerScale, 8 * this.bannerScale, SLOT.banner, 'mid');
    for (const p of this.popups) add(p, measureText(p.main.text), 8, SLOT.popup, 'top');
    const ys = stackY(slots, { cx, startY: 0, gap: 3, width: GAME_WIDTH, keepOuts: keep });
    const sled = slots.some((sl) => sl.obj === this.stampC || sl.obj === this.airText) ? this._sledRect() : null;
    // The minimap dims under these instead of pushing the full-width strip down into the playfield (and never moves for them).
    this._minimapOccluders = slots.map((sl, i) => (sl.full
      ? { x: 0, y: ys[i], w: GAME_WIDTH, h: sl.h }
      : { x: cx - sl.w / 2, y: ys[i], w: sl.w, h: sl.h }));
    slots.forEach((sl, i) => {
      if (sl.kind === 'band') {
        // The container's band is drawn at local y 59..76 and its text at local y 61: shift so the BAND
        // top lands on its stacked y. Never lower than the screen allows.
        const bandTop = Math.min(ys[i], Math.max(SLOT.strip, GAME_HEIGHT - sl.h));
        const ty = bandTop - SLOT.strip;
        if (this.stripC.__snap) { this.stripC.__snap = false; this.stripC.y = ty; } else this.stripC.y += (ty - this.stripC.y) * Math.min(1, dt / 70);
        return;
      }
      this._glide(sl.obj, sl.kind === 'mid' ? ys[i] + sl.h / 2 : ys[i], dt);
      if (sl.obj === this.stampC || sl.obj === this.airText) {
        const left = sled ? placeX(sl.w, ys[i], sl.h, cx - sl.w / 2, [sled], { min: 4, max: GAME_WIDTH - 4, gap: 2 }) : null;
        this._glideX(sl.obj, (left === null ? cx - sl.w / 2 : left) + sl.w / 2, dt);
      }
    });

    // bottom-left: the minimap on its own (never top-right). Only the touch buttons, a DOM overlay the map cannot fade
    // under, move it: it lifts above them or slides right of them.
    const stack = bottomLeftStack(touch);
    const bottom = touch.slice();
    if (this.seedText && this.seedText.visible) bottom.push(this._trect(this.seedText), this._trect(this.ruleText));
    // Everything that is not the touch cluster only DIMS the map (rider, banners, song billboard, fixed HUD rows, seed lines).
    this._minimapSlot = { ...stack.minimap, corner: stack.slot };
    this._minimapDimmers = this._fixedRects().concat(chipBox ? [chipBox] : [], this._minimapOccluders || [],
      this.seedText && this.seedText.visible ? [this._trect(this.seedText), this._trect(this.ruleText)] : []);
    // The tutorial chip yields to the minimap, never the other way round.
    bottom.push(stack.minimap);
    if (this.hintChip.w) {
      const w = this.hintChip.w;
      let hx = null;
      let hy = HINT_ROWS[0];
      for (const row of HINT_ROWS) {
        hy = row;
        hx = placeX(w, row, 13, Math.round(cx - w / 2), bottom, { min: 4, max: GAME_WIDTH - 4 });
        if (hx !== null) break;
      }
      if (hx === null) hx = Math.round(cx - w / 2);
      if (hx !== this.hintX || hy !== this.hintY) {
        this.hintX = hx;
        this.hintY = hy;
        this._paintHint();
      }
      this.hintT.setPosition(hx + w / 2, hy + 4);
    }
    // the shard chain chip follows the (popping) shard counter
    if (this.chainText.visible) this.chainText.setX(8 + measureText(this.shardLabel) * this.shardText.scaleX + 6);
  }

  // ---------------------------------------------------------------- frame

  update(time, delta) {
    if (this.frozen) return;
    this.nowMs += delta;
    this.biomeCard?.update(delta);
    // power-up timers
    let dirty = false;
    for (const [id, p] of this.powerups) { // Map deletion during iteration is safe: no per-frame snapshot array
      if (p.total > 0) {
        p.remaining -= delta;
        if (p.remaining <= 0) {
          this._removePowerup(id);
          continue;
        }
        p.text.setText(`${fmtSec(p.remaining)}S`);
        dirty = true;
      } else if (!p.label) {
        p.text.setText(`x${p.charges || 1}`);
      }
    }
    if (dirty) this._paintPowerups();
    // effect timers
    for (const [key, e] of this.effects) {
      e.remaining -= delta;
      if (e.remaining <= 0) this._removeEffect(key);
      else this._updateEffect(key, e);
    }
    // speed decays when no distance ticks arrive
    if (this.nowMs >= this.exactSpeedUntil && this.nowMs - this.lastDist.t > 1500 && this.speedMs > 0) {
      this.speedMs = 0;
      this._setSpeedTier(-1);
      this.speedText.setText('0 KM/H');
    }
    // the on-screen touch controls own the bottom-right corner: hide the seed / daily rule lines while they are shown
    const router = this.registry.get(REG.INPUT);
    const ov = router && router.pad && router.pad.overlay;
    const covered = !!(ov && ov.isVisible && ov.isVisible());
    if (this.seedText && this.seedText.visible === covered) {
      this.seedText.setVisible(!covered);
      this.ruleText.setVisible(!covered);
    }
    // glitch jitter of the HUD (subtle)
    if (this.nowMs < this.glitchUntil && glitchAllowed(this.registry.get(REG.SETTINGS), isReducedMotion(this))) {
      this.hud.setPosition(cosmeticRandom('ui/glitch').int(-this.glitchPower, this.glitchPower), 0);
      this.hud.setAlpha(cosmeticRandom('ui/glitch').next() < 0.3 ? 0.6 : 1);
    } else if (this.hud.x !== 0 || this.hud.alpha !== 1) {
      this.hud.setPosition(0, 0).setAlpha(1);
    }
    // flow timeout drains in run time (resynced ~10 Hz by HUD_SPEED_EVENT)
    if (this.flow > 1.001) {
      this.flowFrac = Math.max(0, this.flowFrac - delta / (this.flowTimeoutMs || SCORING.flowTimeoutMs));
      this._paintFlow();
    } else if (this.flowCrack) {
      if (this.nowMs - this.flowCrack.at >= FLOW_CRACK_MS) {
        this.flowCrack = null;
        this.flowG.clear();
        this.flowG.setVisible(false);
      } else this._paintFlowCrack();
    }
    this._updateAir();
    this._updateStamp();
    this._layout(delta);
    // A passing song billboard only dims the minimap; it never moves it.
    let sign = null;
    try { sign = this.scene.get(SCENES.RUN)?.songBillboard?.screenRect?.() ?? null; } catch { /* run scene gone */ }
    let occluders = this._minimapDimmers;
    if (sign) { // reuse one scratch array instead of concat() per frame
      const buf = this._occluderBuf || (this._occluderBuf = []);
      buf.length = 0;
      if (occluders) for (let i = 0; i < occluders.length; i++) buf.push(occluders[i]);
      buf.push(sign);
      occluders = buf;
    }
    this.minimap?.update(delta, { slot: this._minimapSlot, occluders });
    this._dimPowerups();
    // zone chip pulse
    if (this.zoneText.visible) this.zoneG.setAlpha(0.75 + 0.25 * Math.sin(this.nowMs * 0.008));
    // tutorial chip fallback timeout, shard chain expiry
    if (this.hintId && this.nowMs > this.hintUntil) this._hideHint();
    if (this.chain > 0 && this.nowMs > this.chainUntil) {
      this.chain = 0;
      this.chainText.setVisible(false);
    }
    // AT RISK pot: frame, label and number pulse faster and harder as the pot grows (also the combo urgency cue)
    if (this.pending > 0) this._paintPot();
  }
}
