/**
 * Regression guard (v2.28.0 hotfix): the savestate `currentPhys` schema whitelists PhysicsTuner's effective fields
 * exactly. DOUBLE HOP added `doubleHopFrac` to the tuner output without the schema, so every stock Suspend was
 * refused in the compiled build ("scene-remainder:currentPhys/fields") while unit fixtures built from the schema
 * stayed green. Compare the LIVE tuner output (perk off and every perk on) against the schema's field list.
 */
import { PhysicsTuner } from '../../src/systems/PhysicsTuner.js';
import { upgradeEffects, UPGRADE_IDS } from '../../src/systems/PermanentUpgrades.js';
import { CURRENT_PHYS_NUMERIC_FIELDS, CURRENT_PHYS_OTHER_FIELDS } from '../../src/systems/savestate/sceneRemainderState.js';

const schema = [...CURRENT_PHYS_NUMERIC_FIELDS, ...CURRENT_PHYS_OTHER_FIELDS].sort();
const maxed = upgradeEffects(Object.fromEntries(UPGRADE_IDS.map((id) => [id, 20])));

test.each([
  ['stock run', {}],
  ['every upgrade and rank-5 perk active', { upgradeEffects: maxed, sledVx: 5000, bsodDanger: true }],
])('PhysicsTuner.getEffective fields equal the savestate currentPhys schema (%s)', (_name, ctx) => {
  const eff = new PhysicsTuner().getEffective(ctx);
  expect(Object.keys(eff).sort()).toEqual(schema);
});
