/**
 * Perf pass: the post shader's per-frame values (postUniforms) moved from every pixel to the CPU, and effects OFF skips the
 * pass (passWanted). These pin the CPU side to the formulas the shader used to evaluate per pixel; the pixel-level proof
 * that old and new shaders draw the same image is tools/qa/shader-equivalence.mjs.
 */
import { postUniforms, passWanted } from '../../src/shaders/postUniforms.js';

const base = { level: 1, motion: 1, hard: 1, threat: 0, speed: 0, crash: 0, time: 1 };
const pu = (o) => postUniforms({ ...base, ...o });

test('threat split: none up to 0.35, 1 texel above, 2 texels at max, full level only', () => {
  expect(pu({ threat: 0.3 }).uThSplit).toBe(0);
  expect(pu({ threat: 0.5 }).uThSplit).toBe(1);
  expect(pu({ threat: 1 }).uThSplit).toBe(2);
  expect(pu({ threat: 1, level: 0.5 }).uThSplit).toBe(0);
});

test('crash split: 5 texels with hard flashes, 2 without, easing out after the hit-stop', () => {
  expect(pu({ crash: 0 }).uCrashPx).toBe(0);
  expect(pu({ crash: 0.1 }).uCrashPx).toBe(5);
  expect(pu({ crash: 0.1, hard: 0 }).uCrashPx).toBe(2);
  expect(pu({ crash: 0.1, level: 0.5 }).uCrashPx).toBe(3); // 2.5 rounds half up, like floor(x + 0.5) in the shader
  expect(pu({ crash: 0.99 }).uCrashPx).toBe(0);
});

test('speed fringe only at the top tiers, 2 texels from 0.9', () => {
  expect(pu({ speed: 0.6 }).uSpeedFringe).toBe(0);
  expect(pu({ speed: 0.7 }).uSpeedFringe).toBe(1);
  expect(pu({ speed: 0.95 }).uSpeedFringe).toBe(2);
});

test('threat tears need full level, motion and threat above 0.12', () => {
  expect(pu({ threat: 0.2 }).uThreatTear).toBe(1);
  expect(pu({ threat: 0.1 }).uThreatTear).toBe(0);
  expect(pu({ threat: 0.2, motion: 0 }).uThreatTear).toBe(0);
  expect(pu({ threat: 0.2, level: 0.5 }).uThreatTear).toBe(0);
});

test('danger pulse steps at 2 Hz near max threat and is steady otherwise', () => {
  expect(pu({ threat: 0.9, time: 10.1 }).uPulse).toBeCloseTo(0.7);
  expect(pu({ threat: 0.9, time: 10.3 }).uPulse).toBeCloseTo(1);
  expect(pu({ threat: 0.5, time: 10.1 }).uPulse).toBe(1);
  expect(pu({ threat: 0.9, time: 10.1, motion: 0 }).uPulse).toBe(1);
});

test('the pass is skipped only at effects off with no glitch running', () => {
  expect(passWanted(0, 0)).toBe(false);
  expect(passWanted(0, 0.5)).toBe(true);
  expect(passWanted(0.5, 0)).toBe(true);
  expect(passWanted(1, 0)).toBe(true);
});
