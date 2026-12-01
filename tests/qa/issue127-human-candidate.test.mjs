import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { TerrainGenerator } from '../../src/systems/TerrainGenerator.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readGroup = (name) => fs.readdirSync(path.join(root, 'src/data', name))
  .filter((file) => file.endsWith('.json'))
  .sort()
  .map((file) => JSON.parse(fs.readFileSync(path.join(root, 'src/data', name, file), 'utf8')));
const byId = (items) => Object.fromEntries(items.map((item) => [item.id, item]));

test('#127 human candidate has a first fatal target and no earlier powerups', () => {
  const generator = new TerrainGenerator({
    seed: 'human127-00258',
    biomeMask: 0,
    chunkDefs: readGroup('chunks'),
    hazardDefs: byId(readGroup('hazards')),
    powerupDefs: byId(readGroup('powerups')),
    modDefs: byId(readGroup('terrainMods')),
    biomeDefs: readGroup('biomes'),
  });
  const chunks = Array.from({ length: 12 }, (_, index) => generator.getChunk(index)).filter(Boolean);
  const fatal = chunks.flatMap((chunk) => (chunk.hazards || [])
    .filter((hazard) => generator.crashHazardIds.has(hazard.defId))
    .map((hazard) => ({ ...hazard, chunk: chunk.index })))
    .sort((a, b) => a.x - b.x);
  const firstFatal = fatal[0];

  assert.deepEqual(
    { defId: firstFatal?.defId, chunk: firstFatal?.chunk, x: firstFatal?.x },
    { defId: 'glitchChasm', chunk: 4, x: 7406 },
  );
  assert.equal(fatal.some((hazard) => hazard.x < 7406), false);
  const priorPowerups = chunks.flatMap((chunk) => chunk.powerups || [])
    .filter((powerup) => powerup.x < 7406);
  assert.deepEqual(priorPowerups, []);
  const earlyNonfatal = chunks.flatMap((chunk) => (chunk.hazards || [])
    .filter((hazard) => !generator.crashHazardIds.has(hazard.defId)))
    .filter((hazard) => hazard.x < 7406);
  assert.equal(earlyNonfatal.some((hazard) => hazard.defId === 'groomerCat'), true);
});
