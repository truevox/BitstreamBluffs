/**
 * Presentation-only audio mapping (no WebAudio, no RNG): trick type -> synth voice, combo-step pentatonic note, and the
 * perfect-landing arpeggio root. AudioSynth turns these into sound; nothing here touches the simulation.
 */

/** @type {Readonly<Record<string,{sfx:string, dir?:number}>>} */
export const TRICK_VOICES = Object.freeze({
  frontflip: Object.freeze({ sfx: 'trickFlip', dir: 1 }),
  backflip: Object.freeze({ sfx: 'trickFlip', dir: -1 }),
  helicopterCW: Object.freeze({ sfx: 'trickHeli', dir: 1 }),
  helicopterCCW: Object.freeze({ sfx: 'trickHeli', dir: -1 }),
  corkscrew: Object.freeze({ sfx: 'trickCork' }),
  tuckGrab: Object.freeze({ sfx: 'trickBrake' }), // a short low thunk: the grab is a held pose, not a spin
  airBrake: Object.freeze({ sfx: 'trickBrake' }),
  parachute: Object.freeze({ sfx: 'trickChute' }),
});

/**
 * @param {string} type TrickEvent type.
 * @returns {{sfx:string, dir?:number}} the voice; unknown types fall back to the generic `trick` sound.
 */
export function trickVoice(type) {
  return TRICK_VOICES[type] || { sfx: 'trick' };
}

const PENTATONIC = [0, 2, 4, 7, 9];
/** Combo step (0-based: first trick of an airtime = 0) -> MIDI note on a major pentatonic from C5, capped at two octaves up. */
export function pentatonicNote(step, base = 72) {
  const s = Math.max(0, Math.min(9, Math.floor(Number(step) || 0)));
  return base + PENTATONIC[s % 5] + 12 * Math.floor(s / 5);
}

/** Semitones the perfect-landing arpeggio rises with banked points (log scale, 0..7). @param {number} banked @returns {number} */
export function perfectRootOffset(banked) {
  const p = Number.isFinite(banked) && banked > 0 ? banked : 0;
  return Math.min(7, Math.round(Math.log2(1 + p / 250) * 1.5));
}

/** Landing event payload -> sfx name + opts (hard stays landHard; crash -> null). */
export function landingVoice(p) {
  if (!p || p.quality === 'crash') return null;
  if (p.quality === 'perfect') return { sfx: 'landPerfect', opts: { semis: perfectRootOffset(p.bankedPoints) } };
  if (p.hard) return { sfx: 'landHard', opts: {} };
  if (p.quality === 'sloppy') return { sfx: 'landSloppy', opts: {} };
  return { sfx: 'landGood', opts: {} };
}
