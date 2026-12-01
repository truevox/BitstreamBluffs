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
      [0,'hop'],[5,'hop'],[11,'hop'],[1,'airBrake'],[4,'parachute']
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

  test('A, RB, and R3 overlap/release without extra Hop edges', () => {
    const {router,pad} = setup();
    press(pad,0);
    expect(router.poll().pressed.hop).toBe(true);
    press(pad,5);
    expect(router.poll().pressed.hop).toBe(false);
    press(pad,0,0);
    expect(router.poll().hop).toBe(true);
    press(pad,11);
    expect(router.poll().pressed.hop).toBe(false);
    press(pad,5,0);
    expect(router.poll().hop).toBe(true);
    press(pad,11,0);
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
  test('left aero drag and right Hop+trick are simultaneous without a third finger', () => {
    const parent=document.createElement('div');
    document.body.appendChild(parent);
    const pad=new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const overlay=pad.overlay;
    const zones=[...overlay.root.querySelectorAll('[data-zone]')];
    const ev=(id,el,x,y)=>({preventDefault(){},pointerId:id,target:el,clientX:x,clientY:y});
    overlay._onDown(ev(1,zones[0],100,100));
    expect(pad.poll().pressed.hop).toBe(false); // left alone cannot accidentally Hop
    overlay._onMove(ev(1,zones[0],100,45)); // chute
    overlay._onDown(ev(2,zones[1],260,100)); // Hop on right contact
    expect(pad.poll()).toMatchObject({parachute:true,hop:true,pressed:{hop:true}});
    overlay._onMove(ev(2,zones[1],210,100)); // corkscrew
    expect(pad.poll()).toMatchObject({parachute:true,hop:true,corkscrew:true,pressed:{hop:false}});
    overlay._onUp(ev(2,zones[1],210,100));
    expect(pad.poll()).toMatchObject({parachute:true,hop:false,corkscrew:false});
    overlay._onUp(ev(1,zones[0],100,45));
    expect(pad.poll().parachute).toBe(false);
    pad.destroy();
    parent.remove();
  });

  test('right touch jumps immediately; returning to the floating origin neutralizes tricks but preserves Hop', () => {
    const parent=document.createElement('div');
    const pad=new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const overlay=pad.overlay, zone=overlay.root.querySelector('[data-zone="right"]');
    const ev=(x,y,id=5)=>({preventDefault(){},pointerId:id,target:zone,clientX:x,clientY:y});
    overlay._onDown(ev(90,90));
    expect(pad.poll()).toMatchObject({hop:true,tilt:0,pressed:{hop:true}});
    overlay._onMove(ev(90,45));
    expect(pad.poll()).toMatchObject({hop:true,tilt:1,pressed:{hop:false}});
    // Slight jitter inside the exit threshold must NOT release or press another trick.
    overlay._onMove(ev(90,79));
    expect(pad.poll()).toMatchObject({hop:true,tilt:1});
    overlay._onMove(ev(90,90));
    expect(pad.poll()).toMatchObject({hop:true,tilt:0});
    overlay._onUp(ev(90,90));
    expect(pad.poll()).toMatchObject({hop:false,tilt:0});
    pad.destroy();
  });

  test('diagonal gestures hold two independent actions and cancel releases safely', () => {
    const parent=document.createElement('div');
    const pad=new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const overlay=pad.overlay;
    const left=overlay.root.querySelector('[data-zone="left"]');
    const right=overlay.root.querySelector('[data-zone="right"]');
    const ev=(target,id,x,y)=>({preventDefault(){},pointerId:id,target,clientX:x,clientY:y});
    overlay._onDown(ev(left,1,100,100));
    overlay._onMove(ev(left,1,55,55)); // chute+ground/air brake
    overlay._onDown(ev(right,2,240,100));
    overlay._onMove(ev(right,2,285,55)); // forward+heli
    expect(pad.poll()).toMatchObject({parachute:true,airBrake:true,hop:true,tilt:1,heli:1});
    overlay._onUp(ev(right,2,285,55)); // cancel or lost capture
    expect(pad.poll()).toMatchObject({parachute:true,airBrake:true,hop:false,tilt:0,heli:0});
    pad.setOverlayContext(false); // scene pause/hide tears down all held action state
    expect(pad.poll()).toMatchObject({parachute:false,airBrake:false,hop:false});
    pad.destroy();
  });

  test('Trick Deck top Reset/Pause buttons remain active next to drag surfaces', () => {
    const parent=document.createElement('div');
    const pad=new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const overlay=pad.overlay;
    for(const name of ['pause','reset']){
      const target=overlay.root.querySelector('[data-btn="'+name+'"]');
      const prev=document.elementFromPoint;
      document.elementFromPoint=()=>target;
      try{
        overlay._onDown({preventDefault(){},pointerId:3,target,clientX:0,clientY:0});
        expect(pad.held[name].has('touch')).toBe(true);
        overlay._onUp({preventDefault(){},pointerId:3,target});
        expect(pad.held[name].size).toBe(0);
      }finally{document.elementFromPoint=prev;}
    }
    pad.destroy();
  });

  test('layout switches release fingers and rebuild real button actions', () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const pad = new VirtualPad();
    pad.mountTouchOverlay(parent,{touchOverlay:'on',controlLayout:'tricksRight'});
    pad.setOverlayContext(true);
    const zone=pad.overlay.root.querySelector('[data-zone="right"]');
    pad.overlay._onDown({preventDefault(){},pointerId:1,target:zone,clientX:100,clientY:100});
    pad.overlay._onMove({preventDefault(){},pointerId:1,target:zone,clientX:50,clientY:100});
    expect(pad.poll()).toMatchObject({hop:true,corkscrew:true});
    pad.overlay.setControlLayout('classic');
    expect(pad.poll()).toMatchObject({corkscrew:false,hop:false});
    expect([...pad.overlay.root.querySelectorAll('[data-btn]')].map(b=>b.dataset.btn)).toContain('heliLeft');
    expect([...pad.overlay.root.querySelectorAll('[data-btn]')].map(b=>b.dataset.btn)).not.toContain('corkscrew');
    pad.destroy();
    parent.remove();
  });
});
