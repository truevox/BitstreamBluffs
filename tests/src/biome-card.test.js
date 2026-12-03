import { BIOME_CARD, biomeCardBox, rectsHit, RIGHT_COLUMN, potBox, flowBarBox, BOTTOM_LEFT_BANDS } from '../../src/ui/HudLayout.js';
import { cardPhase, channelPhase, CHANNEL, CARD_TOTAL_MS, biomeAccentKey, biomeCardScales, BIOME_ACCENT } from '../../src/ui/BiomeCard.js';
import { shardRung, SHARD_LADDER } from '../../src/entities/Fx.js';
import { measureText } from '../../src/ui/PixelFont.js';
import { readEffects, readFlashes, tierAtLeast } from '../../src/ui/FxGate.js';
import fs from 'fs';
import path from 'path';

const biomeIds = () => fs.readdirSync(path.resolve('src/data/biomes')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.resolve('src/data/biomes', f), 'utf8')).name);

describe('biome card layout', () => {
  const widest = biomeCardBox(BIOME_CARD.maxW);
  test('stays inside the screen and clear of every fixed HUD row', () => {
    expect(widest.x).toBeGreaterThanOrEqual(0);
    expect(widest.x + widest.w).toBeLessThanOrEqual(480);
    const rows = [
      potBox(measureText('AT RISK'), measureText('+99,999')),
      flowBarBox(),
      { x: 300, y: RIGHT_COLUMN.line.y, w: 172, h: RIGHT_COLUMN.line.h },
      { x: 300, y: RIGHT_COLUMN.overclock.y, w: 172, h: RIGHT_COLUMN.overclock.h },
      { x: 8, y: BOTTOM_LEFT_BANDS.boosts.y, w: 300, h: BOTTOM_LEFT_BANDS.boosts.h },
      { x: 8, y: BOTTOM_LEFT_BANDS.minimap.y, w: BOTTOM_LEFT_BANDS.minimap.w, h: BOTTOM_LEFT_BANDS.minimap.h },
    ];
    for (const r of rows) expect(rectsHit(widest, r)).toBe(false);
  });
  test('every biome name fits the band at scale 2 or more, name scale is an integer', () => {
    for (const nm of biomeIds()) {
      const id = nm.toLowerCase().replace(/ /g, '-');
      const name = nm.toUpperCase();
      const s = biomeCardScales(name);
      expect(Number.isInteger(s.nameScale)).toBe(true);
      expect(s.nameScale).toBeGreaterThanOrEqual(2);
      expect(s.w).toBeLessThanOrEqual(BIOME_CARD.maxW);
      expect(biomeAccentKey(id)).not.toBe('danger');
    }
    expect(Object.values(BIOME_ACCENT)).not.toContain('danger');
  });
});

describe('biome card timelines', () => {
  test('card lasts about 1.8 s and ends', () => {
    expect(CARD_TOTAL_MS).toBe(1800);
    expect(cardPhase(CARD_TOTAL_MS).alive).toBe(false);
    expect(cardPhase(900).alpha).toBe(1);
  });
  test('channel change is under 400 ms and the centre is clear soon after it starts', () => {
    expect(CHANNEL.totalMs).toBeLessThan(400);
    expect(channelPhase(CHANNEL.totalMs).cover).toBe(0);
    expect(channelPhase(CHANNEL.totalMs - 1).stat).toBeLessThan(0.1);
    expect(channelPhase(CHANNEL.closeMs + CHANNEL.holdMs + CHANNEL.openMs).cover).toBeLessThan(0.01);
  });
  test('reduced card is a fade only', () => {
    const p = cardPhase(60, true);
    expect(p.zip).toBe(1);
    expect(p.out).toBe(0);
  });
});

describe('shard colour ladder and effect gate', () => {
  test('climbs cyan, lime, amber, magenta', () => {
    expect([1, 2, 3, 5, 6, 9, 10, 30].map((c) => SHARD_LADDER[shardRung(c)])).toEqual(['cyan', 'cyan', 'lime', 'lime', 'amber', 'amber', 'magenta', 'magenta']);
  });
  test('settings are read defensively', () => {
    expect(readEffects(undefined)).toBe('full');
    expect(readEffects({ effects: 'nope' })).toBe('full');
    expect(readEffects({ effects: 'off' })).toBe('off');
    expect(readFlashes({ flashes: 'reduced' })).toBe('reduced');
    expect(tierAtLeast('reduced', 'full')).toBe(false);
    expect(tierAtLeast('full', 'reduced')).toBe(true);
  });
});
