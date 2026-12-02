/**
 * Shared constants. FOUNDATION-OWNED and frozen: public names are a contract -
 * do not change without updating src/ARCHITECTURE.md.
 * Pure module: no Phaser import (safe to import from Jest tests).
 */

/** Virtual canvas size in pixels (design doc section 2). */
export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 270;

/** World scale: 1 metre = 20 world pixels. Distance score = pixels / PIXELS_PER_METER. */
export const PIXELS_PER_METER = 20;

/** Largest physics sub-step in ms (design doc section 3). 60 FPS frame = 16.7 ms => 3 sub-steps of 5.6 ms. */
export const MAX_PHYSICS_STEP_MS = 8;

/** Target frame rate. */
export const TARGET_FPS = 60;

/** Scene keys. Always use these, never string literals. */
export const SCENES = Object.freeze({
  PRELOAD: 'PreloadScene',
  TITLE: 'TitleScene',
  RUN: 'RunScene',
  UI: 'UIScene',
  PAUSE: 'PauseScene',
  GAME_OVER: 'GameOverScene',
  /** #72: where a Replay Takeover ends (retry from the same tick, or back). Never GAME_OVER. */
  TAKEOVER_END: 'TakeoverEndScene',
  /** Run Glitch Mods: the pre-run pick-1-of-3 overlay (presentation; the choice reaches RunScene via REG.GLITCH_MOD). */
  MOD_DRAFT: 'ModDraftScene',
});

/** Keys used with `game.registry` (shared across scenes). See ARCHITECTURE.md section 4. */
export const REG = Object.freeze({
  /** @type {string} current run seed string (set by TitleScene, read by RunScene). */
  SEED: 'seed',
  /** One-shot mode set by TitleScene: discovered & bought BSOD Gym only. */
  BSOD_GYM: 'bsodGymMode',
  /**
   * @type {number} biome mask for the next run (W3; set by TitleScene, read by RunScene). 0 = base terrain.
   * Additive: absent means 0, so every existing path that never sets it behaves exactly as before.
   */
  BIOME_MASK: 'biomeMask',
  /** @type {import('./systems/SaveStore.js').Settings} live settings object. Mutate only via updateSetting(). */
  SETTINGS: 'settings',
  /** @type {import('./systems/SaveStore.js').SaveStore} */
  SAVE_STORE: 'saveStore',
  /** #441: explicit platform capability boundary; no SDK or reward authority in own-site Ride. */
  PLATFORM: 'platformAdapter',
  /** @type {import('./systems/ghost/GhostLibrary.js').GhostLibrary} local ghost tapes per course (issue #56). Additive. */
  GHOSTS: 'ghostLibrary',
  /** One-shot ghost tape for RunScene to replay instead of live input (verification / replay viewer). Additive. */
  GHOST_REPLAY: 'ghostReplay',
  /** One-shot, untrusted, read-only trace opponent for a nonrewarding practice run. */
  GUEST_PRACTICE: 'guestPracticeTape',
  /** One-shot #72 Replay Takeover descriptor (`bb-takeover`, Takeover.buildTakeoverDescriptor). RunScene validates it and FAILS CLOSED. */
  TAKEOVER: 'takeoverDescriptor',
  /** Memory-only tape of the last takeover's live suffix (never written to GhostLibrary, IDB or localStorage). */
  LAST_TAKEOVER_TAPE: 'lastTakeoverTape',
  /** One-shot `{reason, message}` the TitleScene shows after a refused or aborted takeover. */
  TAKEOVER_NOTICE: 'takeoverNotice',
  /** @type {object|null} ghost tape of the run that just ended. Additive. */
  LAST_GHOST_TAPE: 'lastGhostTape',
  /** @type {import('./systems/InputRouter.js').InputRouter} */
  INPUT: 'inputRouter',
  /** @type {import('./systems/AudioSynth.js').AudioSynth} */
  AUDIO: 'audioSynth',
  /** @type {import('./data/index.js').Content} all JSON content, loaded once at boot. */
  CONTENT: 'content',
  /** @type {import('./systems/SaveStore.js').RunRecord|null} record of the run that just ended (for GameOverScene). */
  LAST_RECORD: 'lastRecord',
  /** @type {Object|null} live player profile (W1 progression, owned by ProgressionService). Additive. */
  PROFILE: 'profile',
  /** @type {Object|null} awards object of the last run: XP parts, level-up, Resonance progress. Additive. */
  LAST_AWARDS: 'lastAwards',
  /** @type {import('./systems/ProgressionService.js').ProgressionService|null} Additive. */
  PROGRESSION: 'progression',
  /** W2: published mission view (the three actives with progress). Additive. */
  MISSIONS: 'missions',
  /** W2: the MissionsService instance (registry view is REG.MISSIONS). Additive. */
  MISSIONS_SERVICE: 'missionsService',
  /**
   * @type {boolean} decision 2: the next run is the OFFICIAL Daily. Set true only by TitleScene's DAILY RUN
   * item (and kept by Game Over RETRY of an official run); every other start path sets it false. RunScene
   * also requires the seed to be today's daily seed. Additive: absent means a practice/ordinary run.
   */
  DAILY_OFFICIAL: 'dailyOfficial',
  /**
   * One-shot Run Glitch Mod chosen in the pre-run draft (ModDraftScene): a mod id, or 'none' for NO MOD. RunScene reads and CLEARS
   * it in create() and freezes it into the run (like the upgrade loadout). Absent = no draft ran = stock. Additive.
   */
  GLITCH_MOD: 'glitchMod',
  /** `{seed, id}` of the last draft pick (a mod id or 'none'): pre-highlights the same card on a retry of that seed. Presentation only. */
  GLITCH_MOD_MEMORY: 'glitchModMemory',
  /**
   * One-shot loadout of a SUSPENDED run being resumed (#424): `{upgradeRanks: ranks|null, glitchMod: id|null}` copied from the saved
   * recorder header by manualSuspendController. RunScene reads and CLEARS it in create() and builds its upgrade loadout and Glitch Mod
   * from it, never from the live profile or REG.GLITCH_MOD (mirrors a replay's tape header). Absent = an ordinary start.
   */
  RESUME_LOADOUT: 'resumeLoadout',
  /** Contest lane is CLASSIC unless explicitly selected as an official Draft Daily. */
  DAILY_MODE: 'dailyMode',
  /** Frozen independent editable Draft preset for the next launch. */
  DAILY_DRAFT_RANKS: 'dailyDraftRanks',
  /**
   * @type {import('./systems/CrashReport.js').CrashReportData|null} Readable Chaos phase 3: the last run-ending crash
   * (killer, distance, hop verdict, Game Over line, death x). Registry only: never in the RunRecord or its ledger hash.
   * Read by GameOverScene (header line) and RunScene (DIED HERE on a same-seed retry). Additive.
   */
  LAST_CRASH: 'lastCrash',
});

/** Palette keys. Each palette in src/data/palettes.json must define every key (as "#rrggbb"). */
export const PALETTE_KEYS = Object.freeze([
  'bg', // near-black background
  'bgAlt', // slightly lighter background (panels, scanlines)
  'cyan',
  'magenta',
  'lime',
  'amber',
  'text', // default UI text
  'danger', // hazards / crash flash
]);

/** Names of palettes in palettes.json. */
export const PALETTE_NAMES = Object.freeze(['default', 'colorblind']);

/**
 * Base physics tuning from design doc section 4.2, in doc units (px, seconds, degrees).
 * Gameplay engineer: see ARCHITECTURE.md section 7 for Matter unit conversion.
 */
export const PHYSICS = Object.freeze({
  gravityPxS2: 900,
  maxTiltTorqueDegS2: 420,
  dragUntucked: 0.015,
  airControlFactor: 0.7,
  tuckGravityMul: 0.85, // -15% gravity
  tuckDragMul: 0.5, // "reduces drag" (doc gives no number; tunable)
  pushMaxSpeedPxS: 10, // W only works below this speed...
  pushMinSlopeDeg: -5, // ...and when slope >= -5 degrees
  airBrakeDecel: 0.60, // #247 owner feedback: stronger one-time -60% horizontal speed; keep upward kick unchanged
  parachuteGravityMul: 0.5, // down arrow
  parachuteDurationMs: 880, // +10%; hold-to-spend shared reservoir each jump
  slowFactor: 0.5, // 'slow' hazard default speed multiplier
  scrambleDurationMs: 2000, // 'scramble' hazard default duration
});

/** Scoring constants (design doc section 6.1). */
export const SCORING = Object.freeze({
  pointsPerMeter: 1,
  comboStart: 1,
  comboStep: 0.25, // per unique trick type before landing
  perfectLandingBonus: 20,
  resetPenaltyPoints: 50, // Shift emergency reset: pending combo dropped + this many points (floored at 0)
  /**
   * Only these trick types add a comboStep when first performed in a jump. Air brake / parachute keep their base
   * points but do not step the multiplier, so flips and helicopter spins are the stars.
   */
  comboStepTypes: Object.freeze(['backflip', 'frontflip', 'helicopterCCW', 'helicopterCW', 'corkscrew', 'tuckGrab']),
  /**
   * SIM_REVISION 13 style layer.
   * GRAB: holding tuck continuously while airborne registers a grab at tuckGrabStepMs; count 1/2/3 at 1x/2x/3x that hold
   * (cap tuckGrabMaxCount). Still holding tuck at touchdown, or released < tuckGrabReleaseGraceMs before it, drops the
   * landing one grade (perfect->good, good->sloppy; sloppy stays sloppy, never a crash).
   * STYLE MIX: a jump whose combo spans >= styleMixFamilies distinct trick families gets one extra comboStep.
   * LAST SECOND: a rotation completed within lastSecondMs of a clean landing is paid again x lastSecondFrac.
   */
  tuckGrabStepMs: 350,
  tuckGrabMaxCount: 3,
  tuckGrabReleaseGraceMs: 150,
  styleMixFamilies: 3,
  lastSecondMs: 150,
  lastSecondFrac: 0.5,
  /**
   * THE LINE: clean landings pour their points into a pot instead of banking; the pot banks (x lineMul) after lineBankMs
   * continuously grounded. lineMul = min(lineMulMax, 1 + lineMulStep x (landings - 1)). A crash loses the pot.
   */
  lineBankMs: 1500,
  // Bumps and washboard terrain throw the sled up for a few ms; only air longer than this restarts the bank timer.
  lineAirGraceMs: 150,
  lineMulStep: 0.1,
  lineMulMax: 2.0,
  /** Perfect-with-trick streak: each extra link adds this to the landing boost's perfect multiplier (capped). */
  perfectStreakBoostStep: 0.1,
  perfectStreakBoostMax: 2.0,
  perfectStreakHitStopMin: 3,
  /** STYLE SHIELD: every Nth perfect-with-trick landing in a run grants one shield charge (source 'styleShield', max 1 held). */
  styleShieldEvery: 6,
  /**
   * Flow streak: run-level multiplier that survives landings (applied to banked trick points on top of the combo
   * multiplier; distance and flat bonuses are never multiplied).
   */
  flowStart: 1,
  flowPerfectStep: 0.25, // perfect landing after >= 1 combo-step trick (flip / helicopter)
  flowGoodStep: 0.15, // good landing after >= 1 combo-step trick
  flowMax: 3,
  flowSloppyKeep: 0.5, // sloppy landing keeps this fraction of the bonus above flowStart
  flowTimeoutMs: 9000, // run-clock ms without a clean (perfect/good) landing; each expiry halves the bonus above 1.0
  flowClearBelow: 0.05, // a halving that leaves less than this bonus above flowStart clears flow to 1.0 (flow lost)
  /** Helicopter spin phase further than this from a whole turn at touchdown counts as an incomplete spin. */
  midSpinToleranceDeg: 60,
  /** Milestone bonus: every milestoneEveryM metres, pay milestoneBasePoints x min(sector, milestoneMaxSector). */
  milestoneEveryM: 500,
  milestoneBasePoints: 100,
  milestoneMaxSector: 10,
  /**
   * VELOCITY BONUS (Speed & Style pass, SIM_REVISION 10): a trick completed while the sled's HORIZONTAL speed |vx| is at
   * or above a tier's minPxS is worth `mul` x its normal value (highest matching tier wins). Ascending order is required.
   * Read through ScoreManager.speedTier(); the HUD reuses the same table for its speed callouts.
   */
  speedStyle: Object.freeze([
    Object.freeze({ minPxS: 490, label: 'FAST', mul: 1.15 }),
    Object.freeze({ minPxS: 620, label: 'BLAZING', mul: 1.3 }),
    Object.freeze({ minPxS: 780, label: 'LUDICROUS', mul: 1.5 }),
  ]),
  /** Max characters of a combo display name (480 px pixel HUD). */
  comboNameMaxChars: 28,
  /** Base trick values; final = base * rotationFactor * airtimeFactor (core engineer defines the factors). */
  trickBase: Object.freeze({
    backflip: 100,
    frontflip: 100,
    helicopterCCW: 80,
    helicopterCW: 80,
    corkscrew: 135, // composite pitch+yaw: harder than a helicopter
    tuckGrab: 60, // hold-tuck grab: linear hold factor (1/2/3) instead of rotationFactor
    airBrake: 40,
    parachute: 40,
  }),
});

/**
 * MOMENTUM OVERCLOCK + LANDING SHOCKWAVE (rev 13; owner issue #232 Part 1, scoped down). Tier 0..maxTier, run-clock only.
 * A PERFECT landing whose jump held a trick FAMILY (flip / heli / cork / grab; never air brake or parachute) that the previous
 * family landing did not, adds a tier. Boost and drag scale with the tier; a PERFECT family landing at tier >= 1 fires a forward
 * ground wave (reachPx[tier]) that shatters whitelisted ground hazards.
 */
export const OVERCLOCK = Object.freeze({
  maxTier: 3,
  /** Run-clock ms without a refreshing landing before the tier bleeds one step (the timer then restarts). */
  decayMs: 6000,
  /** Landing boost amount x (1 + boostAmountPerTier x tier); boost cap x (1 + boostCapPerTier x tier). */
  boostAmountPerTier: 0.12,
  boostCapPerTier: 0.15,
  /** From this tier on, drag x (1 - dragReliefPerTier x (tier - dragReliefFromTier + 1)). No gravity change. */
  dragReliefFromTier: 2,
  dragReliefPerTier: 0.06,
  /** Shockwave reach in px ahead of the landing x, by tier after the landing update (index = tier). */
  reachPx: Object.freeze([0, 200, 275, 350]),
  /** Per shattered hazard: bonus points ('shatter' bonus kind), shards credited like pickups, forward speed kick (capped per wave). */
  shatterPoints: 75,
  shatterShards: 2,
  shatterKickPxS: 30,
  shatterKickMaxPxS: 90,
  /** Hazard def ids a shockwave may shatter. Ground placement only; glitchChasm, air hazards, gustFront and the BSOD wall never. */
  shatterWhitelist: Object.freeze([
    'packetSpike', 'rollingBoulder', 'dewDrop', 'gearGate', 'overflowFirewall', 'garbageDataVent', 'groomerCat',
    'seaweedTangle', 'chocolateRiver', 'shatterWall',
  ]),
});

/** Trick type identifiers (see TrickEvent in events.js). */
export const TRICK_TYPES = Object.freeze([
  'backflip',
  'frontflip',
  'helicopterCCW',
  'helicopterCW',
  'corkscrew',
  'tuckGrab',
  'airBrake',
  'parachute',
]);

/** Landing quality identifiers. */
export const LANDING_QUALITY = Object.freeze({
  PERFECT: 'perfect',
  GOOD: 'good',
  SLOPPY: 'sloppy',
  CRASH: 'crash',
});

/** Terrain streaming and generation constants (design doc section 8). */
export const TERRAIN = Object.freeze({
  bufferAheadScreens: 3,
  keepBehindScreens: 2,
  minPointSpacingPx: 8,
  maxPointSpacingPx: 40, // generator guarantees consecutive points are within [min,max] px in x
  maxSlopeDeg: 55, // generator guarantees |slope| below this on non-noise chunks
  difficultyRampStartM: 1000,
});

/**
 * Glitch event timing. Doc section 2 says 3-6 s, section 9 says 5-15 s: we ramp from the
 * slow range (early) to the fast range (after TERRAIN.difficultyRampStartM). See ARCHITECTURE.md.
 */
export const GLITCH = Object.freeze({
  earlyGapMs: Object.freeze([5000, 15000]),
  lateGapMs: Object.freeze([3000, 6000]),
  durationMs: Object.freeze([50, 200]),
  kinds: Object.freeze(['rgbSplit', 'scanlineWobble', 'stutter', 'dropout', 'static']),
});

/** Restart-loop budget (design doc pillar 3). Informational; used by UI/QA. */
export const TIMING = Object.freeze({
  crashToGameOverMs: 1200,
  retryToFirstFrameMs: 500,
  maxBootToPlayMs: 3000,
});

// Board membership (OPEN vs PURE) is decided only in src/systems/Ranking.js; the old
// MODDED_RUNS_RANKED constant was removed on 2026-12-02 (two boards: modded runs rank on OPEN).

/** Persistence names. */
export const STORAGE = Object.freeze({
  settingsKey: 'bb.settings',
  dbName: 'bitstream-bluffs',
  runsStore: 'runs',
  saveVersion: 1,
});
