/**
 * #494 MORE origin: PROFILE -> SHARD SHOP is a hop, not a close. Closing the profile first ran the host's onClose (back to
 * MORE) before the shop opened, so the MORE origin was lost and BACK from the profile later landed on the bare Title.
 */
import { jest } from '@jest/globals';

const FakePhaser = {
  Scene: class {},
  Renderer: { WebGL: { Pipelines: { PostFXPipeline: class {} } } },
  GameObjects: { Container: class {}, Graphics: class {}, BitmapText: class {}, Zone: class {}, Image: class {}, Rectangle: class {}, Text: class {} },
  BlendModes: { ADD: 1 },
  Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  Math: { Between: (a) => a, Clamp: (v, a, b) => Math.min(b, Math.max(a, v)) },
};
jest.unstable_mockModule('phaser', () => ({ default: FakePhaser }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));

const { ProfileView } = await import('../../src/ui/Views.js');

const view = (over) => Object.assign(Object.create(ProfileView.prototype), { scene: { sound: null, registry: { get: () => null } }, alive: true, ...over });

test('with a shop host, SHARD SHOP hands over without running onClose', () => {
  const onClose = jest.fn();
  const onShop = jest.fn();
  view({ onClose, _onShop: onShop })._openShop();
  expect(onShop).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});

test('without a shop host it still just closes', () => {
  const onClose = jest.fn();
  view({ onClose, _onShop: null })._openShop();
  expect(onClose).toHaveBeenCalledTimes(1);
});
