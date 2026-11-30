import { describe, expect, test } from '@jest/globals';
import { InputRouter } from '../../src/systems/InputRouter.js';
import { VirtualPad } from '../../src/systems/VirtualPad.js';

describe('InputRouter.clearForHandoff', () => {
	test('releases keyboard, gamepad, touch and device tilt; consumes stale edges; keeps held-gamepad latch', () => {
		const router = Object.create(InputRouter.prototype);
		router.pad = new VirtualPad();
		router.game = null;
		router.keysDown = new Set(['Space']);
		router._activeKeyBindings = new Map([['Space', { pad: 'hop', actions: ['hop', 'confirm'], confirm: true }]]);
		router.gpPrev = { a: true };
		router.gpPadPrev = { a: true };
		router.pad.setButton('hop', true, 'keyboard');
		router.pad.setButton('confirm', true, 'keyboard');
		router.pad.setButton('hop', true, 'gamepad');
		router.pad.setButton('confirm', true, 'gamepad');
		router.pad.setButton('hop', true, 'touch');
		router.pad.setTilt(0.8, 'device');

		router.clearForHandoff();
		const next = router.pad.poll();
		expect(next.hop).toBe(false);
		expect(next.tilt).toBe(0);
		expect(next.pressed.hop).toBe(false);
		expect(next.pressed.confirm).toBe(false);
		expect(router.keysDown.size).toBe(0);
		expect(router.gpPadPrev).toEqual({ a: true });
	});
});
