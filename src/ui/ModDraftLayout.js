/**
 * OWNER: UI engineer. Phaser-free helpers for the Run Glitch Mod draft (ModDraftScene): card rectangles, the selection model, the
 * launch decision (draft or straight to the run) and the choice hand-off through the registry. Presentation only: the simulation
 * reads the chosen id once, in RunScene.create (`REG.GLITCH_MOD`), and never anything in here.
 */
import { REG, SCENES, GAME_WIDTH } from '../constants.js';
import { draftCards, glitchDraftEligible, GLITCH_MOD_NONE, isGlitchModId, GLITCH_DRAFT_SIZE } from '../systems/GlitchMods.js';

/** Auto-pick timer (ms): the highlighted card is chosen when it runs out. */
export const DRAFT_AUTO_MS = 3000;
/** After the highlight moves, the timer never shows less than this, so a late nudge is not cut off. */
export const DRAFT_NUDGE_MIN_MS = 1500;
/** Ignore input for this long after the scene opens (a held retry key must not pick a card). */
export const DRAFT_INPUT_GRACE_MS = 140;

export const CARD = Object.freeze({ w: 146, h: 112, gap: 8, y: 52, lift: 6 });
/** Touch-sized hit box of the NO MOD button. */
export const NO_MOD_BUTTON = Object.freeze({ w: 132, h: 32, y: 180 }); // 32 px: the phone touch minimum (DESIGN.md)

/** @returns {{x:number,y:number,w:number,h:number}[]} the 3 card rectangles (unlifted), centred on the 480 px canvas. */
export function cardRects(count = GLITCH_DRAFT_SIZE) {
  const total = count * CARD.w + (count - 1) * CARD.gap;
  const x0 = Math.round((GAME_WIDTH - total) / 2);
  return Array.from({ length: count }, (_, i) => ({ x: x0 + i * (CARD.w + CARD.gap), y: CARD.y, w: CARD.w, h: CARD.h }));
}

/** @returns {{x:number,y:number,w:number,h:number}} the NO MOD button rectangle (centred). */
export function noModRect() {
  return { x: Math.round((GAME_WIDTH - NO_MOD_BUTTON.w) / 2), y: NO_MOD_BUTTON.y, w: NO_MOD_BUTTON.w, h: NO_MOD_BUTTON.h };
}

/** Selection index: 0..count-1 = a card, -1 = NO MOD. */
export const SEL_NONE = -1;

/**
 * Where the highlight starts: the card (or NO MOD) picked last time for THIS seed, else the middle card.
 * @param {string[]} cards @param {string} seed @param {{seed:string, id:string}|null|undefined} memory
 * @returns {number}
 */
export function initialSelection(cards, seed, memory) {
  if (memory && typeof memory === 'object' && memory.seed === seed) {
    if (memory.id === GLITCH_MOD_NONE) return SEL_NONE;
    const i = cards.indexOf(memory.id);
    if (i >= 0) return i;
  }
  return Math.min(1, cards.length - 1);
}

/** Move the highlight by `dir` (-1 left / +1 right), wrapping through NO MOD at the ends is NOT done: it clamps to the cards. */
export function moveSelection(sel, dir, count = GLITCH_DRAFT_SIZE) {
  if (sel === SEL_NONE) return dir < 0 ? 0 : count - 1;
  return Math.max(0, Math.min(count - 1, sel + dir));
}

/** '1'..'3' -> card index, else -1. @param {string} key @returns {number} */
export function numberKeyIndex(key, count = GLITCH_DRAFT_SIZE) {
  const n = Number(key);
  return typeof key === 'string' && key.length === 1 && Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : -1;
}

/** The mod id (or the NO MOD sentinel) a selection stands for. */
export function selectionId(cards, sel) {
  return sel === SEL_NONE || !cards[sel] ? GLITCH_MOD_NONE : cards[sel];
}

/**
 * Should the next run show the draft? Reads only the registry flags the Title / Game Over set before a start, mirroring RunScene's
 * own exclusions (official Daily, Daily Draft, BSOD Gym, ghost / takeover / guest handoffs). Fails closed (no draft) on anything odd.
 * @param {{get:function(string):any}} registry
 * @returns {boolean}
 */
export function draftEligibleForRegistry(registry) {
  try {
    const get = (k) => registry.get(k);
    const profile = get(REG.PROFILE);
    return glitchDraftEligible({
      upgradesEnabled: !!profile && profile.upgradesEnabled === true,
      dailyOfficial: get(REG.DAILY_OFFICIAL) === true,
      dailyMode: get(REG.DAILY_MODE),
      bsodGym: get(REG.BSOD_GYM) === true,
      replay: get(REG.GHOST_REPLAY) != null,
      takeover: get(REG.TAKEOVER) != null,
      guest: get(REG.GUEST_PRACTICE) != null,
    });
  } catch (e) {
    return false;
  }
}

/**
 * Leave a menu scene for the run: through the Glitch Mod draft when this run is eligible, else straight to RunScene. Always clears a
 * stale `REG.GLITCH_MOD` first, so a start that skips the draft can never inherit an earlier pick.
 * @param {{scene:{start:function(string):void}, registry:{get:function, set:function, remove?:function}}} scene
 * @returns {boolean} true when the draft was opened
 */
export function startRunOrDraft(scene) {
  try { scene.registry.remove?.(REG.GLITCH_MOD); } catch (e) { /* stubs */ }
  const draft = draftEligibleForRegistry(scene.registry);
  scene.scene.start(draft ? SCENES.MOD_DRAFT : SCENES.RUN);
  return draft;
}

/** Hand the choice to RunScene (one-shot) and remember it for a retry of this seed. @returns {string} the stored id */
export function commitChoice(registry, seed, id) {
  const pick = isGlitchModId(id) ? id : GLITCH_MOD_NONE;
  registry.set(REG.GLITCH_MOD, pick);
  registry.set(REG.GLITCH_MOD_MEMORY, { seed: String(seed), id: pick });
  return pick;
}

/** Cards for the seed currently in the registry. */
export function cardsForRegistry(registry) {
  return draftCards(String(registry.get(REG.SEED) != null ? registry.get(REG.SEED) : 'default'));
}
