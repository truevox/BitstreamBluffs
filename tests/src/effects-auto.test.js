/**
 * SCREEN FX AUTO (default): FULL with a real GPU, REDUCED on a software renderer (SwiftShader, llvmpipe, Microsoft Basic
 * Render Driver...), where the full CRT and threat shader costs about 15% frame time and REDUCED about 6%. v2.32.0 wrote
 * effects: 'full' into every save as its default, so a stored FULL from before AUTO existed is read as AUTO once.
 */
import { isSoftwareRendererName, setSoftwareRenderer, effectsLevel, effectsScale } from '../../src/systems/EffectsLevel.js';
import { sanitizeSettings, defaultSettings } from '../../src/systems/SaveStore.js';

afterEach(() => setSoftwareRenderer(false));

test('software renderer names are recognised; real GPUs are not', () => {
  for (const n of ['Google SwiftShader', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'llvmpipe (LLVM 15.0.7, 256 bits)', 'Mesa softpipe', 'Microsoft Basic Render Driver', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)']) {
    expect(isSoftwareRendererName(n)).toBe(true);
  }
  for (const n of ['ANGLE (Intel, Vulkan 1.4.354 (Intel(R) Arc(tm) Graphics (MTL)), Intel open-source Mesa driver)', 'Mali-G57 MC2',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)', 'Apple M2', 'WebKit WebGL', '', null, undefined]) {
    expect(isSoftwareRendererName(n)).toBe(false);
  }
});

test('AUTO is FULL on a real GPU and REDUCED on a software renderer', () => {
  expect(effectsLevel({ effects: 'auto' })).toBe('full');
  expect(effectsScale({ effects: 'auto' })).toBe(1);
  setSoftwareRenderer(true);
  expect(effectsLevel({ effects: 'auto' })).toBe('reduced');
  expect(effectsScale({ effects: 'auto' })).toBe(0.5);
});

test('an explicit choice wins over the renderer, and Reduce Motion still caps AUTO', () => {
  setSoftwareRenderer(true);
  expect(effectsLevel({ effects: 'full' })).toBe('full');
  expect(effectsLevel({ effects: 'off' })).toBe('off');
  setSoftwareRenderer(false);
  expect(effectsLevel({ effects: 'auto' }, true)).toBe('reduced');
});

test('AUTO is the default, and a pre-AUTO stored FULL migrates to AUTO once', () => {
  expect(defaultSettings().effects).toBe('auto');
  expect(sanitizeSettings({}).effects).toBe('auto');
  expect(sanitizeSettings({ effects: 'full' }).effects).toBe('auto'); // v2.32.0 default, never a deliberate choice
  const migrated = sanitizeSettings({ effects: 'full' });
  expect(sanitizeSettings({ ...migrated, effects: 'full' }).effects).toBe('full'); // chosen after AUTO existed: kept
  expect(sanitizeSettings({ effects: 'reduced' }).effects).toBe('reduced');
  expect(sanitizeSettings({ effects: 'off' }).effects).toBe('off');
  expect(sanitizeSettings({ effects: 'max' }).effects).toBe('auto');
});
