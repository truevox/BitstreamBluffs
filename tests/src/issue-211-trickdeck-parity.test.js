/** #211: keyboard-inspired two-hand trick deck, gamepad aliases and touch parity. */
import { EventEmitter } from 'events';
import { InputRouter } from '../../src/systems/InputRouter.js';
import { VirtualPad } from '../../src/systems/VirtualPad.js';
import { TouchOverlay, touchClustersFor } from '../../src/systems/TouchOverlay.js';
import { defaultSettings } from '../../src/systems/SaveStore.js';
import { EVT } from '../../src/events.js';

const game = () => ({ events: new EventEmitter(), canvas: null, registry: { get: () => undefined } });
const physical = () => ({ connected: true, mapping: 'standard', axes: [0,0,0,0],
  buttons: Array.from({length:17}, () => ({pressed:false,value:0})) });
const press = (pad, i, value = 1) => { pad.buttons[i] = {pressed:value > 0, value}; };
const held = (router) => Object.keys(router.pad.held).filter(n => router.pad.held[n].size > 0).sort();
const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, {code, bubbles:true,cancelable:true}));
function setup(layout = 'tricksRight') {
  const g = game();
  const router = new InputRouter(g);
  router.applySettings({...defaultSettings(),controlLayout:layout});
  g.events.emit(EVT.RUN_START);
  const pad = physical();
  navigator.getGamepads = () => [pad];
  return {g,router,pad};
}
afterEach(() => { delete navigator.getGamepads; window.dispatchEvent(new Event('blur')); });

const trickInputs = [
  ['ArrowUp', 'tiltForward', p => {p.axes[3] = -1;}],
  ['ArrowDown', 'tiltBack', p => {p.axes[3] = 1;}],
  ['ArrowRight', 'heliRight', p => {p.axes[2] = 1;}],
  ['ArrowLeft', 'corkscrew', p => {p.axes[2] = -1;}],
  ['KeyW', 'parachute', p => {p.axes[1] = -1;}],
  ['KeyA', 'airBrake', p => {p.axes[0] = -1;}],
  ['KeyS', 'divebomb', p => {p.axes[1] = 1;}],
  ['KeyD', 'tuck', p => {p.axes[0] = 1;}],
  ['Space', 'hop', p => {press(p,0);}]
];

describe('#211 Trick Deck controller follows default Tricks Right keyboard', () => {
  test.each(trickInputs)('%s and gamepad directional input have the same raw action %s', (code, action, fire) => {
    const {router,pad} = setup();
    key('keydown',code);
    expect(router.pad.held[action].has('keyboard')).toBe(true);
    key('keyup',code);
    fire(pad);
    router.poll();
    expect(router.pad.held[action].has('gamepad')).toBe(true);
    expect(router.pad.state.lastSource).toBe('gamepad');
    router.destroy();
  });

  test('trigger and face aliases are additive, not replacements', () => {
    const cases = [
      [6,'tiltBack'],[7,'tiltForward'],[2,'corkscrew'],[3,'heliRight'],
      [0,'hop'],[5,'hop'],[1,'airBrake'],[4,'parachute']
    ];
    for (const [button,action] of cases) {
      const {router,pad} = setup();
      press(pad,button);
      router.poll();
      expect(router.pad.held[action].has('gamepad')).toBe(true);
      press(pad,button,0);
      router.poll();
      expect(router.pad.held[action].has('gamepad')).toBe(false);
      router.destroy();
    }
  });

  test('A and RB can overlap and release independently without double Hop edge', () => {
    const {router,pad} = setup();
    press(pad,0);
    expect(router.poll().pressed.hop).toBe(true);
    press(pad,5);
    expect(router.poll().pressed.hop).toBe(false);
    press(pad,0,0);
    expect(router.poll().hop).toBe(true);
    press(pad,5,0);
    expect(router.poll().hop).toBe(false);
    press(pad,5);
    expect(router.poll().pressed.hop).toBe(true);
    router.destroy();
  });

  test('independent keyboard/gamepad/touch holds do not steal releases', () => {
    const {router,pad} = setup();
    key('keydown','KeyA');
    press(pad,1); // gamepad B = AIR BRAKE
    router.poll();
    router.pad.setButton('airBrake',true,'touch');
    key('keyup','KeyA');
    press(pad,1,0);
    expect(router.poll().airBrake).toBe(true);
    router.pad.setButton('airBrake',false,'touch');
    expect(router.poll().airBrake).toBe(false);
    router.destroy();
  });

  test('releasing a trigger alias leaves right-stick tilt held until stick returns', () => {
    const {router,pad} = setup();
    press(pad,7);
    pad.axes[3] = -1;
    expect(router.poll().tilt).toBe(1);
    press(pad,7,0);
    expect(router.poll().tilt).toBe(1);
    pad.axes[3] = 0;
    expect(router.poll().tilt).toBe(0);
    router.destroy();
  });

  test('Tricks Left keyboard preference does not reverse controller hand responsibilities', () => {
    const {router,pad} = setup('tricksLeft');
    pad.axes[3] = -1;
    pad.axes[1] = -1;
    const state = router.poll();
    expect(state.tilt).toBe(1);
    expect(state.parachute).toBe(true);
    router.destroy();
  });

  test('Classic controller is unaffected by Trick Deck bindings', () => {
    const {router,pad} = setup('classic');
    press(pad,2); // X still airbrake
    press(pad,6); // LT still tuck
    press(pad,7); // RT still push
    const s = router.poll();
    expect(s).toMatchObject({airBrake:true,tuck:true,push:true,corkscrew:false});
    router.destroy();
  });

  test('disconnect releases Trick Deck aliases and analog tilt', () => {
    const {router,pad} = setup();
    pad.axes[3] = -1;
    press(pad,5);
    expect(router.poll()).toMatchObject({tilt:1,hop:true});
    navigator.getGamepads = () => [null];
    expect(router.poll()).toMatchObject({tilt:0,hop:false});
    expect(held(router)).toEqual([]);
    router.destroy();
  });
});

describe('#211 touch thumb clusters', () => {
  test('left holds aero while right can hold trick/Hop concurrently', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const pad = new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const {overlay} = pad;
    const clusters = touchClustersFor('trickDeck');
    expect(clusters.LEFT.map(b => b.name)).toEqual(['parachute','airBrake','divebomb','tuck']);
    expect(clusters.RIGHT.map(b => b.name)).toContain('corkscrew');
    overlay._assign(1,'parachute');
    overlay._assign(2,'corkscrew');
    overlay._assign(3,'hop');
    expect(pad.poll()).toMatchObject({parachute:true,corkscrew:true,hop:true});
    overlay._onUp({preventDefault() {},pointerId:2});
    expect(pad.poll()).toMatchObject({parachute:true,corkscrew:false,hop:true});
    overlay.releaseAll();
    expect(pad.poll()).toMatchObject({parachute:false,hop:false});
    pad.destroy();
    parent.remove();
  });

  test('layout switches release fingers and rebuild real button actions', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const pad = new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    pad.overlay._assign(1,'corkscrew');
    pad.overlay.setControlLayout('classic');
    expect(pad.poll().corkscrew).toBe(false);
    expect([...pad.overlay.root.querySelectorAll('[data-btn]')].map(b=>b.dataset.btn)).toContain('heliLeft');
    expect([...pad.overlay.root.querySelectorAll('[data-btn]')].map(b=>b.dataset.btn)).not.toContain('corkscrew');
    pad.destroy();
    parent.remove();
  });
});
