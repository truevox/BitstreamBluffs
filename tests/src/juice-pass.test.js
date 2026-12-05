import { airZoomTarget, easeAirZoom, airZoomMul, punchInMul, qualifiesForPunch, AIR_ZOOM_MAX, PUNCH_AMOUNT, PUNCH_MS, ZOOM_FLOOR } from '../../src/systems/CameraZoom.js';
import { burstScale, sprayCount, auraTier, flowTrailScale } from '../../src/systems/JuiceCurves.js';
import { trickVoice, pentatonicNote, perfectRootOffset, landingVoice } from '../../src/systems/TrickVoices.js';
import { SCORING, TRICK_TYPES } from '../../src/constants.js';
import { SFX } from '../../src/systems/AudioSynth.js';

describe('air-time camera', () => {
  test('target rises monotonically and saturates at 1', () => {
    expect(airZoomTarget(0, 0)).toBe(0);
    expect(airZoomTarget(450, 0)).toBeGreaterThan(0);
    expect(airZoomTarget(450, 0)).toBeLessThan(airZoomTarget(900, 0));
    expect(airZoomTarget(5000, 0)).toBe(1);
    expect(airZoomTarget(0, 500)).toBe(1);
    expect(airZoomTarget(NaN, NaN)).toBe(0);
  });
  test('extra pull-out is at most 12 % and never takes a speed-zoom of 0.51 below the floor once clamped', () => {
    expect(airZoomMul(1)).toBeCloseTo(1 - AIR_ZOOM_MAX, 12);
    expect(airZoomMul(1, 0.5)).toBeCloseTo(0.94, 12);
    expect(airZoomMul(2)).toBeCloseTo(0.88, 12);
    expect(Math.max(0.3 * airZoomMul(1), ZOOM_FLOOR)).toBe(ZOOM_FLOOR);
  });
  test('ease is frame-rate independent', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = easeAirZoom(a, 1, 1000 / 60);
    let b = 0;
    for (let i = 0; i < 120; i++) b = easeAirZoom(b, 1, 1000 / 120);
    expect(a).toBeCloseTo(b, 9);
    expect(easeAirZoom(0.5, 0, 0)).toBe(0.5);
  });
  test('punch-in is 6 % peak, 180 ms, idle outside', () => {
    expect(punchInMul(-1)).toBe(1);
    expect(punchInMul(PUNCH_MS)).toBe(1);
    expect(punchInMul(0)).toBe(1);
    expect(punchInMul(PUNCH_MS * 0.25)).toBeCloseTo(1 + PUNCH_AMOUNT, 12);
    expect(punchInMul(PUNCH_MS * 0.25, 0.5)).toBeCloseTo(1.03, 12);
  });
  test('punch only for perfect with >= 1.5x', () => {
    expect(qualifiesForPunch('perfect', 1.5)).toBe(true);
    expect(qualifiesForPunch('perfect', 1.49)).toBe(false);
    expect(qualifiesForPunch('good', 3)).toBe(false);
  });
});

describe('juice curves', () => {
  test('burst scale is log, bounded and monotone', () => {
    expect(burstScale(0)).toBe(0);
    expect(burstScale(-5)).toBe(0);
    expect(burstScale(100)).toBeLessThan(burstScale(1000));
    expect(burstScale(1e9)).toBe(1);
    expect(sprayCount(0)).toBe(6);
    expect(sprayCount(5)).toBe(32);
  });
  test('aura tiers come from SCORING.speedStyle', () => {
    const [fast, blazing, lud] = SCORING.speedStyle.map((t) => t.minPxS);
    expect(auraTier(fast - 1)).toBe(0);
    expect(auraTier(fast)).toBe(1);
    expect(auraTier(blazing)).toBe(2);
    expect(auraTier(lud)).toBe(3);
  });
  test('flow trail scale 1..1.8', () => {
    expect(flowTrailScale(1)).toBe(1);
    expect(flowTrailScale(3)).toBeCloseTo(1.8, 12);
    expect(flowTrailScale(9)).toBeCloseTo(1.8, 12);
    expect(flowTrailScale(undefined)).toBe(1);
  });
});

describe('trick voices', () => {
  test('every trick type maps to a registered SFX and the voices are distinct per family', () => {
    const names = new Set();
    for (const t of TRICK_TYPES) { const v = trickVoice(t); expect(SFX).toContain(v.sfx); names.add(v.sfx); }
    expect(names.size).toBeGreaterThanOrEqual(5);
    expect(trickVoice('mystery').sfx).toBe('trick');
    expect(trickVoice('helicopterCW').dir).toBe(1);
    expect(trickVoice('helicopterCCW').dir).toBe(-1);
  });
  test('pentatonic climbs with step and caps', () => {
    const notes = [0, 1, 2, 3, 4, 5, 9, 50].map((s) => pentatonicNote(s));
    expect(notes.slice(0, 7)).toEqual([...notes.slice(0, 7)].sort((a, b) => a - b));
    expect(pentatonicNote(0)).toBe(72);
    expect(pentatonicNote(5)).toBe(84);
    expect(pentatonicNote(50)).toBe(pentatonicNote(9));
  });
  test('landing grades route to distinct voices; perfect pitch rises with banked points', () => {
    expect(landingVoice({ quality: 'crash' })).toBeNull();
    expect(landingVoice({ quality: 'good' }).sfx).toBe('landGood');
    expect(landingVoice({ quality: 'sloppy' }).sfx).toBe('landSloppy');
    expect(landingVoice({ quality: 'perfect', hard: true }).sfx).toBe('landPerfect');
    expect(landingVoice({ quality: 'good', hard: true }).sfx).toBe('landHard');
    expect(perfectRootOffset(0)).toBe(0);
    expect(perfectRootOffset(5000)).toBeGreaterThan(perfectRootOffset(300));
    expect(perfectRootOffset(1e9)).toBe(7);
  });
});
