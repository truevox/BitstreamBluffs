/** WP3: HUD speed-tier hysteresis (src/ui/SpeedTierHud.js). Expected values come from SCORING.speedStyle. */
import { SCORING } from '../../src/constants.js';
import { hudTierStep, HUD_TIER_DROP_RATIO } from '../../src/ui/SpeedTierHud.js';

const tiers = SCORING.speedStyle;
const last = tiers.length - 1;

describe('hudTierStep', () => {
  test('exports the drop ratio used for hysteresis', () => {
    expect(HUD_TIER_DROP_RATIO).toBe(0.9);
  });

  test('stays at none below the first tier', () => {
    expect(hudTierStep(-1, 0)).toEqual({ index: -1, rose: false });
    expect(hudTierStep(-1, tiers[0].minPxS - 1)).toEqual({ index: -1, rose: false });
  });

  test('rises from none to the first tier exactly at minPxS and reports rose', () => {
    expect(hudTierStep(-1, tiers[0].minPxS)).toEqual({ index: 0, rose: true });
  });

  test('a rise that skips tiers lands on the highest reached tier', () => {
    expect(hudTierStep(-1, tiers[last].minPxS + 50)).toEqual({ index: last, rose: true });
    expect(hudTierStep(0, tiers[last].minPxS)).toEqual({ index: last, rose: true });
  });

  test('no rose flag when staying at the same tier', () => {
    expect(hudTierStep(1, tiers[1].minPxS + 1)).toEqual({ index: 1, rose: false });
  });

  test('hysteresis: just under minPxS keeps the tier', () => {
    const idx = 1;
    const justUnder = tiers[idx].minPxS - 1;
    expect(justUnder).toBeGreaterThanOrEqual(HUD_TIER_DROP_RATIO * tiers[idx].minPxS);
    expect(hudTierStep(idx, justUnder)).toEqual({ index: idx, rose: false });
  });

  test('hysteresis: below 0.9 * minPxS drops one tier', () => {
    const idx = 1;
    const under = HUD_TIER_DROP_RATIO * tiers[idx].minPxS - 1;
    expect(under).toBeGreaterThanOrEqual(HUD_TIER_DROP_RATIO * tiers[idx - 1].minPxS); // a single-tier drop
    expect(hudTierStep(idx, under)).toEqual({ index: idx - 1, rose: false });
  });

  test('a drop from the first tier goes back to none', () => {
    expect(hudTierStep(0, HUD_TIER_DROP_RATIO * tiers[0].minPxS - 1)).toEqual({ index: -1, rose: false });
  });

  test('multi-tier drop falls through every tier the speed no longer holds in one call', () => {
    const speed = HUD_TIER_DROP_RATIO * tiers[0].minPxS - 1; // below every keep line
    expect(hudTierStep(last, speed)).toEqual({ index: -1, rose: false });
    expect(hudTierStep(last, 0)).toEqual({ index: -1, rose: false });
  });

  test('multi-tier drop stops at the highest tier the speed still holds', () => {
    // below LUDICROUS's and BLAZING's keep lines, still above FAST's
    const speed = HUD_TIER_DROP_RATIO * tiers[1].minPxS - 1;
    expect(speed).toBeGreaterThanOrEqual(HUD_TIER_DROP_RATIO * tiers[0].minPxS);
    expect(hudTierStep(last, speed)).toEqual({ index: 0, rose: false });
  });

  test('a non-finite speed keeps the previous state', () => {
    for (const bad of [NaN, Infinity, -Infinity, undefined]) {
      expect(hudTierStep(1, bad)).toEqual({ index: 1, rose: false });
      expect(hudTierStep(-1, bad)).toEqual({ index: -1, rose: false });
    }
  });
});
