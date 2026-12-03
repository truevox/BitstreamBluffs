/**
 * Ruleset identity (Replay Contract v1, section 7; issue #123).
 *
 * `rulesetId = sha256(BB-CJSON(ruleset document))`. The document (`bb-ruleset` v1) is assembled ONLY from the sources
 * and decisions in rulesetRegistry.js plus the content JSON handed in by the caller (this module does no I/O). Pure:
 * no Phaser, no fs, no network, no clock, no randomness, and it never executes loaded or uploaded code; it only reads
 * the constants of modules this repository ships.
 *
 * What the id does NOT see: behavior that lives in function bodies (Sled geometry/density, contact logic, update
 * order, `x > 480` style literals, Matter patching). `SIM_REVISION` is the human attestation for those: bump it in the
 * same PR as any change to causal code behavior, even a bug fix, even when no constant moved. Backstops: golden
 * canaries (#117) and the source tripwire (tools/ruleset/source-digest.json, NOT part of the id).
 */
import { canonicalBytes, parseCanonical } from './canonicalJson.js';
import { digestOf } from './canonicalSha256.js';
import {
  CONTENT_GROUPS, HIDDEN_LITERALS, SOURCE_EXTRACTS, omitKeysFor, RULESET_SOURCES, RulesetRegistryError,
  classifyExports, classifyExtract, projectData, scanNumericConsts,
} from './rulesetRegistry.js';

import * as constantsNs from '../../constants.js';
import * as physicsTunerNs from '../PhysicsTuner.js';
import * as bsodPursuitNs from '../BsodPursuit.js';
import * as simClockNs from '../SimClock.js';
import * as terrainGeneratorNs from '../TerrainGenerator.js';
import * as hazardMotionNs from '../HazardMotion.js';
import * as kodiaksNs from '../Kodiaks.js';
import * as permanentUpgradesNs from '../PermanentUpgrades.js';
import * as boostsNs from '../Boosts.js';
import * as dailyDraftNs from '../DailyDraft.js';
import * as runRandomNs from '../RunRandom.js';
import * as ghostTapeNs from '../ghost/GhostTape.js';
import * as dailyPatchNs from '../DailyPatch.js';
import * as trickTrackerNs from '../TrickTracker.js';
import * as biomeEffectsNs from '../BiomeEffects.js';
import * as wardsNs from '../Wards.js';
import * as bsodBluffTrackerNs from '../BsodBluffTracker.js';
import * as shardMagnetNs from '../ShardMagnet.js';
import * as bsodAerodynamicsNs from '../BsodAerodynamics.js';
import * as rngNs from '../Rng.js';
import * as scoreManagerNs from '../ScoreManager.js';
import * as overclockNs from '../Overclock.js';
import * as glitchModsNs from '../GlitchMods.js';
import * as terrainContactNs from '../TerrainContact.js';
import * as pmathNs from '../pmath.js';
import * as matterPortableNs from '../MatterPortable.js';

/**
 * Hand-bumped simulation revision, integer >= 1, part of the ruleset document (and so of the id). Bump it, in the
 * same PR, for ANY change to causal code behavior; see the module comment. It is independent of package.json's version
 * and of GHOST_PHYSICS_VERSION (kept only for legacy tape mapping, not bumped further).
 */
// 2: #47, release v2.19.0: Kodiak collisions become deterministic nonlethal shoves.
//    This exact shipped ruleset is archived as sha256:b57634769e7337327e81c011cc0837e5b3422b1665a276ed3ae70dbe01048877.
// 3: #140, release v2.19.1: biome-sector entry redraws graphics without rebuilding
//    live colliders, changing authoritative outcomes on biome-mask crossings.
// 4: #119, release v2.19.7 (owner-approved 2026-11-22): terrain colliders are always built fresh from the chunk's
//    points; the recycled body pool (whose vertex bits depended on the body's previous position) is removed, so tick
//    outcomes change wherever a recycled collider was touched. #121 (portable math) also claims 4: whichever merges
//    second takes the next revision.
// 5: #121, release v2.19.12 (this identity's revision was first cut as v2.19.8 before the v2.19.11 stable-id merge): every
//    authoritative transcendental (sin, cos, tan, asin, acos, atan, atan2, exp, expm1, log, log1p,
//    log2, log10, pow, hypot, tanh, sinh, cosh, cbrt) comes from the pinned @stdlib-backed src/systems/pmath.js instead of the
//    native Math, and Phaser's bundled Matter has its nine trig/pow/acos functions replaced (src/systems/MatterPortable.js), so
//    Chromium, Firefox and WebKit produce identical authoritative state. Last-bit differences from the native-Math revision 3
//    (about 1% of sin/cos results differ from V8) change tick-level outcomes of every older tape.
// 6: #65 (gameplay): Debutmont is the base biome (owns every sector the mask does not select) and
//    arcade bridges (null biome) separate biomes, so tick outcomes change for a given seed and mask.
// 7: #128 (owner-approved 2026-11-23): buffered-strong opening with physical
//    soft finish replaces the default BSOD chase; nominal wall speed stays
//    fingerprinted, and the actual wall slows smoothly in the final 3000px.
// 8: #253 marker rendering no longer prequeues unjoined terrain chunks on retries;
//    this changes canonical causal terrain state despite being a visual-origin bug.
// 9: #247 owner-approved 60% one-shot AirBrake with fixed former upward kick;
//    remove held AirBrake float, and fingerprint one-per-flight activation state.
// 10: Speed & Style pass (owner-requested 2026-11-30): VELOCITY BONUS — tricks pay SCORING.speedStyle multipliers by horizontal speed.
//     Also rev 10: AFTERBURNER / FLOW KEEPER upgrade tracks (landing-boost scale + NITRO TAIL drag window, flow timeout + SOFT LANDING) and UPGRADE_MILESTONES.
//     Also rev 10 (WP5): Daily Draft rules v3 - all 12 tracks are Draft-legal and Draft + run loadouts obey the base upgrade prerequisite tree (UPGRADE_PREREQS).
//     Also rev 10 (WP6): rank-5 perks SLIPSTREAM (speed), STICK IT (flip), KICKFLIP (airbrake), THERMAL (canopy), METEOR (divebomb), ADRENALINE (bsodGrace) via upgradeEffects(). THERMAL = in-air rotation events refund canopy fuel; DOUBLE HOP (hop R5) = one extra mid-air hop sharing the AirBrake latch.
//     Also rev 10 (WP8): STYLE DIVIDEND economy track (UPGRADE_CATALOG `economy: true`, UPGRADE_PREREQS). It pays shards in creditRun only; ECONOMY_UPGRADE_IDS keep it out of upgradeEffects, run loadouts, recorded ranks, replay manifests and the Daily Draft (DRAFT_UPGRADES = the 12 sled tracks).
//     Also rev 10 (WP9): Shard Magnet perks at rank 5. FLOW FEED (magnetMagnitude): each shard collected while a magnet runs adds FLOW_FEED_MS (500) to the flow timer while flow > 1, never above the flow timeout (ScoreManager.feedFlow). AFTERGLOW (magnetMeasure): each such shard adds AFTERGLOW_MS (150) to the magnet, never above its full duration. LODESTONE (magnetMyriad): a run starts with a LODESTONE_MS (5000) magnet where magnets drop; applied once at run start, never on savestate restore or Gym/practice retry. Effect keys flowFeedMs / afterglowMs / lodestoneMs are 0 below rank 5.
// 11: 2026-12-01 owner override: grounded flip/tilt controls no longer exert
//     rotation torque. Airborne flips retain their current authority.
// 12: 2026-12-01 owner request (Marvin): per-biome terrain feel profiles + exclusive signature chunks,
//     1500 m biome regions, 300-440 m arcade bridges, hazardSpacingMul; mask-0 terrain unchanged.
// 13: 2026-12-02 fun pass (owner-requested, pre-third-party-launch break): scoring overhaul and run modifiers.
//     - ScoreManager: THE LINE (consecutive-trick chain pays a growing line multiplier), GRAB (hold-to-grab air bonus),
//       STYLE MIX (distinct-trick variety bonus), LAST SECOND (late-save landing bonus), perfect-landing streak,
//       Style Shield (a banked streak absorbs one sloppy landing), and the grounded tuck (SimWorld/Sled input path).
//     - Overclock.js: Momentum Overclock speed tiers and the Landing Shockwave (new causal module; data in constants.OVERCLOCK).
//     - GlitchMods.js: Run Glitch Mods (8 seeded run modifiers, pick 1 of 3 before each run, recorded as a mod id).
//     - Boards: OPEN / PURE run classes; permanent upgrades are on by default in OPEN runs (loadout enters the ruleset).
//     - Mission reroll and NEXT UNLOCK teaser are presentation/economy only and do not alter tick outcomes.
//     Older tapes, ghosts and replays do not replay identically (pre-third-party-launch compatibility policy: no migration).
export const SIM_REVISION = 13;

/**
 * `SIM_REVISION` of the last ruleset RELEASED on main. While the current SIM_REVISION is above
 * this value it is still unreleased, so causal behavior may change inside it without a bump and the source tripwire
 * accepts a `behavior-change-unreleased:` attestation. Set this to SIM_REVISION in the PR that releases a ruleset: from
 * then on a behavior change needs a real SIM_REVISION bump. Not part of the ruleset document or the id.
 */
export const LAST_RELEASED_SIM_REVISION = 13; // v2.30.0 release (fun pass: scoring overhaul, Overclock, Glitch Mods)

export const RULESET_FORMAT = 'bb-ruleset';
export const RULESET_FORMAT_VERSION = 1;
/** `bb-pad` input protocol v1 (contract 4.4). Defined by the contract, not (yet) by a source module. */
export const INPUT_PROTOCOL = Object.freeze({ id: 'bb-pad', version: 1 });

export const RULESET_ID_RE = /^sha256:[0-9a-f]{64}$/;

/** Module namespaces by registry id: the only code this module reads constants from. */
export const DEFAULT_SOURCES = Object.freeze({
  constants: constantsNs,
  physicsTuner: physicsTunerNs,
  bsodPursuit: bsodPursuitNs,
  simClock: simClockNs,
  terrainGenerator: terrainGeneratorNs,
  hazardMotion: hazardMotionNs,
  kodiaks: kodiaksNs,
  permanentUpgrades: permanentUpgradesNs,
  boosts: boostsNs,
  dailyDraft: dailyDraftNs,
  runRandom: runRandomNs,
  ghostTape: ghostTapeNs,
  dailyPatch: dailyPatchNs,
  trickTracker: trickTrackerNs,
  biomeEffects: biomeEffectsNs,
  wards: wardsNs,
  bsodBluffTracker: bsodBluffTrackerNs,
  shardMagnet: shardMagnetNs,
  bsodAerodynamics: bsodAerodynamicsNs,
  rng: rngNs,
  scoreManager: scoreManagerNs,
  overclock: overclockNs,
  glitchMods: glitchModsNs,
  terrainContact: terrainContactNs,
  pmath: pmathNs,
  matterPortable: matterPortableNs,
});

const KEY_OK = /^[A-Za-z0-9_.:$-]{1,64}$/;
const PROTO_IDS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'hasOwnProperty']);

function setPath(doc, path, value) {
  const parts = path.split('.');
  let o = doc;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o[k] === undefined) o[k] = {};
    else if (o[k] === null || typeof o[k] !== 'object' || Array.isArray(o[k])) throw new RulesetRegistryError('path-conflict', path);
    o = o[k];
  }
  const last = parts[parts.length - 1];
  if (Object.prototype.hasOwnProperty.call(o, last)) throw new RulesetRegistryError('duplicate-path', path);
  o[last] = value;
}

/** Registry self-consistency: no two decisions may write the same path. Throws RulesetRegistryError. */
export function assertRegistryShape() {
  const paths = new Set();
  const note = (p) => {
    if (paths.has(p)) throw new RulesetRegistryError('duplicate-path', p);
    paths.add(p);
  };
  for (const s of RULESET_SOURCES) {
    const decisions = [...Object.values(s.exports)];
    for (const members of Object.values(s.statics || {})) decisions.push(...Object.values(members));
    for (const d of decisions) {
      if (d.exclude !== undefined) {
        if (typeof d.exclude !== 'string' || d.exclude.length < 8) throw new RulesetRegistryError('missing-reason', s.id);
        continue;
      }
      for (const p of Array.isArray(d.at) ? d.at : [d.at]) note(p);
    }
  }
  for (const ex of SOURCE_EXTRACTS) {
    for (const d of Object.values(ex.consts)) {
      if (d.exclude === undefined) for (const p of [].concat(d.at)) note(p);
      else if (typeof d.exclude !== 'string' || d.exclude.length < 8) throw new RulesetRegistryError('missing-reason', ex.id);
    }
  }
  for (const h of HIDDEN_LITERALS) note(h.at);
}

/**
 * Assemble the ruleset document from this repository's constants and the supplied content/engine facts.
 *
 * @param {Object} inputs
 * @param {Object} inputs.content   `{chunks, hazards, powerups, terrainMods, biomes}`: each an object keyed by def id
 *                                  holding the FULL JSON def (cosmetic keys are removed here, by NON_SIM_KEYS + EXTRA_NON_SIM_KEYS).
 * @param {{phaser:string, matter:string}} inputs.engineVersions resolved versions (package-lock phaser; bundled Matter).
 * @param {Object<string,string>} inputs.sourceTexts text of every SOURCE_EXTRACTS file by repo path (modules that cannot be
 *                                  imported in node; their numeric constants are scanned, never executed).
 * @param {number} [inputs.simRevision=SIM_REVISION] test seam for two-version proofs; production never overrides it.
 * @param {Object} [sources=DEFAULT_SOURCES] module namespaces by registry id (test seam; a namespace with an
 *                                  unregistered export makes this throw `unregistered-export`).
 * @returns {Object} plain, canonicalizable ruleset document.
 * @throws {RulesetRegistryError}
 */
export function assembleRuleset(inputs, sources = DEFAULT_SOURCES) {
  assertRegistryShape();
  const { content, engineVersions } = inputs;
  const simRevision = inputs.simRevision === undefined ? SIM_REVISION : inputs.simRevision;
  if (!Number.isSafeInteger(simRevision) || simRevision < 1) throw new RulesetRegistryError('bad-sim-revision', String(simRevision));
  if (!engineVersions || typeof engineVersions.phaser !== 'string' || typeof engineVersions.matter !== 'string') {
    throw new RulesetRegistryError('bad-engine-versions', 'phaser and matter version strings required');
  }

  const doc = {
    format: RULESET_FORMAT,
    formatVersion: RULESET_FORMAT_VERSION,
    simRevision,
    versions: {},
    engine: {},
    constants: {},
    tables: {},
    content: {},
  };

  for (const source of RULESET_SOURCES) {
    const ns = sources[source.id];
    if (!ns) throw new RulesetRegistryError('missing-source', source.id);
    const { unregistered, stale } = classifyExports(source, ns);
    if (unregistered.length) throw new RulesetRegistryError('unregistered-export', `${source.file}: ${unregistered.join(', ')}`);
    if (stale.length) throw new RulesetRegistryError('stale-registry-entry', `${source.file}: ${stale.join(', ')}`);
    const place = (decision, value, label) => {
      if (decision.exclude !== undefined) return;
      const data = projectData(value, decision.omit || [], label);
      for (const at of Array.isArray(decision.at) ? decision.at : [decision.at]) setPath(doc, at, data);
    };
    for (const [name, decision] of Object.entries(source.exports)) place(decision, ns[name], `${source.id}.${name}`);
    for (const [cls, members] of Object.entries(source.statics || {})) {
      for (const [m, decision] of Object.entries(members)) place(decision, ns[cls][m], `${source.id}.${cls}.${m}`);
    }
  }

  for (const ex of SOURCE_EXTRACTS) {
    const text = inputs.sourceTexts && inputs.sourceTexts[ex.file];
    if (typeof text !== 'string') throw new RulesetRegistryError('missing-source-text', ex.file);
    const { unregistered, stale } = classifyExtract(ex, text);
    if (unregistered.length) throw new RulesetRegistryError('unregistered-export', `${ex.file}: ${unregistered.join(', ')}`);
    if (stale.length) throw new RulesetRegistryError('stale-registry-entry', `${ex.file}: ${stale.join(', ')}`);
    const found = scanNumericConsts(text);
    for (const [name, d] of Object.entries(ex.consts)) {
      if (d.exclude !== undefined) continue;
      for (const at of [].concat(d.at)) setPath(doc, at, projectData(found[name], d.omit || [], `${ex.id}.${name}`));
    }
  }

  for (const h of HIDDEN_LITERALS) setPath(doc, h.at, h.value);

  // Derived values (formulas mirrored from RunScene; the pin test asserts the formula text is still there).
  setPath(doc, 'engine.gravity.y', doc.constants.physics.gravityPxS2 / 1000);
  setPath(doc, 'engine.phaser', engineVersions.phaser);
  setPath(doc, 'engine.matter', engineVersions.matter);
  setPath(doc, 'versions.inputProtocol', { id: INPUT_PROTOCOL.id, version: INPUT_PROTOCOL.version });

  for (const group of CONTENT_GROUPS) {
    const defs = content && content[group];
    if (!defs || typeof defs !== 'object' || Array.isArray(defs)) throw new RulesetRegistryError('bad-content', `${group} must be an object keyed by id`);
    const out = {};
    for (const id of Object.keys(defs)) {
      if (!KEY_OK.test(id) || PROTO_IDS.has(id)) throw new RulesetRegistryError('bad-content-id', `${group}.${id}`);
      out[id] = projectData(defs[id], omitKeysFor(group), `content.${group}.${id}`);
    }
    doc.content[group] = out;
  }
  return doc;
}

/** Canonical bytes of a ruleset document (throws CJSONError if the document is not canonicalizable). */
export function rulesetBytes(doc) {
  return canonicalBytes(doc);
}

/** `rulesetId` of a ruleset document: `sha256:` + hex of its canonical bytes. */
export function rulesetIdOf(doc) {
  return digestOf(doc);
}

const REQUIRED_BLOCKS = ['versions', 'engine', 'constants', 'tables', 'content'];

/**
 * Shape check for a ruleset document (loaded from an archive, say). Throws RulesetRegistryError. Does NOT prove the
 * document matches any claimed id: callers always recompute the id from the bytes.
 * @param {*} doc
 * @returns {Object} the same doc
 */
export function assertRulesetShape(doc) {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) throw new RulesetRegistryError('bad-ruleset', 'not an object');
  if (doc.format !== RULESET_FORMAT) throw new RulesetRegistryError('bad-ruleset', `format must be ${RULESET_FORMAT}`);
  if (doc.formatVersion !== RULESET_FORMAT_VERSION) throw new RulesetRegistryError('unsupported-ruleset-version', String(doc.formatVersion));
  if (!Number.isSafeInteger(doc.simRevision) || doc.simRevision < 1) throw new RulesetRegistryError('bad-ruleset', 'simRevision must be an integer >= 1');
  for (const b of REQUIRED_BLOCKS) {
    if (doc[b] === null || typeof doc[b] !== 'object' || Array.isArray(doc[b])) throw new RulesetRegistryError('bad-ruleset', `missing block ${b}`);
  }
  for (const k of Object.keys(doc)) {
    if (k !== 'format' && k !== 'formatVersion' && k !== 'simRevision' && !REQUIRED_BLOCKS.includes(k)) {
      throw new RulesetRegistryError('bad-ruleset', `unknown top-level key ${k}`);
    }
  }
  const { tickHz } = doc.versions;
  if (!Number.isSafeInteger(tickHz) || tickHz < 1) throw new RulesetRegistryError('bad-ruleset', 'versions.tickHz');
  if (typeof doc.engine.phaser !== 'string' || typeof doc.engine.matter !== 'string') throw new RulesetRegistryError('bad-ruleset', 'engine versions');
  return doc;
}

/**
 * Parse archived ruleset bytes strictly (canonical bytes only) and return `{doc, rulesetId}`. The id is ALWAYS computed
 * from the bytes; a filename or any other claim is never trusted.
 * @param {Uint8Array} bytes
 * @returns {{doc:Object, rulesetId:string}}
 */
export function parseRuleset(bytes) {
  const doc = assertRulesetShape(parseCanonical(bytes));
  return { doc, rulesetId: rulesetIdOf(doc) };
}
