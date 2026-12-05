/**
 * Readable Chaos, phase 2: the camera pulls out farther at speed. Pure curve (systems/CameraZoom.js) and the shipped
 * RunScene.updateCamera on a prototype stub.
 */
import { jest } from '@jest/globals';

const FakePhaser = {
  Scene: class {},
  Physics: { Matter: { Matter: { Bodies: { rectangle: () => ({}), circle: () => ({}) }, Body: {} } } },
  Renderer: { WebGL: { Pipelines: { PostFXPipeline: class {} } } },
  GameObjects: { Container: class {}, Graphics: class {}, BitmapText: class {}, Zone: class {}, Image: class {}, Rectangle: class {}, Text: class {} },
  BlendModes: { ADD: 1 },
  Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  Math: { Between: (a) => a, Clamp: (v, a, b) => Math.min(b, Math.max(a, v)) },
};
jest.unstable_mockModule('phaser', () => ({ default: FakePhaser }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} } }));

const { RunScene } = await import('../../src/scenes/RunScene.js');
const { speedZoom, ZOOM_STAGES, ZOOM_FLOOR, aheadPx } = await import('../../src/systems/CameraZoom.js');
const { TUNING } = await import('../../src/systems/PhysicsTuner.js');
const { GAME_WIDTH, GAME_HEIGHT } = await import('../../src/constants.js');

const smooth01 = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
/** The v2.6.0 curve (two stages, 0.62 at 1200 px/s), for the before/after comparison. */
const oldZoom = (v) => 1 - (1 - 0.82) * smooth01((v - 150) / 450) - (0.82 - 0.62) * smooth01((v - 600) / 600);

describe('speedZoom', () => {
  test('unchanged where the game is slow: identical to the old curve up to 600 px/s', () => {
    for (let v = 0; v <= 600; v += 10) expect(speedZoom(v)).toBeCloseTo(oldZoom(v), 12);
    expect(speedZoom(0)).toBe(1);
    expect(speedZoom(TUNING.zoomSpeedHi)).toBeCloseTo(TUNING.zoomMin, 12);
  });
  test('anchors: each stage ends at its zoom at its speed, and the last one holds', () => {
    for (const st of ZOOM_STAGES) expect(speedZoom(st.speedHi)).toBeCloseTo(st.zoom, 12);
    const last = ZOOM_STAGES[ZOOM_STAGES.length - 1];
    expect(speedZoom(last.speedHi + 800)).toBeCloseTo(last.zoom, 12);
    expect(speedZoom(NaN)).toBe(1);
  });
  test('monotone and smooth: never zooms back in as speed rises, no step larger than 0.006 per 5 px/s', () => {
    let prev = speedZoom(0);
    for (let v = 5; v <= 2000; v += 5) {
      const z = speedZoom(v);
      expect(z).toBeLessThanOrEqual(prev + 1e-12);
      expect(prev - z).toBeLessThan(0.006);
      prev = z;
    }
  });
  test('noticeably farther out at speed than v2.6.0, and never under the floor', () => {
    expect(speedZoom(850)).toBeLessThan(oldZoom(850) - 0.08);
    expect(speedZoom(1000)).toBeLessThan(oldZoom(1000) - 0.1);
    expect(speedZoom(1200)).toBeLessThan(oldZoom(1200) - 0.1);
    expect(speedZoom(1000)).toBeLessThanOrEqual(0.57);
    expect(speedZoom(1200)).toBeLessThanOrEqual(0.52);
    for (let v = 0; v <= 3000; v += 50) expect(speedZoom(v)).toBeGreaterThanOrEqual(ZOOM_FLOOR);
  });
  test('legibility floor: a 20 px Packet Spike is still at least 9 game px (18 screen px) wide at the floor', () => {
    expect(20 * ZOOM_FLOOR).toBeGreaterThanOrEqual(9);
  });
  test('aheadPx: world px visible ahead of the rider; the visible lead at 850 / 1000 / 1200 px/s grows by 15 % or more', () => {
    expect(aheadPx(1, 100)).toBe(GAME_WIDTH - 100);
    expect(aheadPx(0.5, 100)).toBe((GAME_WIDTH - 100) * 2);
    for (const v of [850, 1000, 1200]) expect(aheadPx(speedZoom(v), 100) / aheadPx(oldZoom(v), 100)).toBeGreaterThanOrEqual(1.15);
  });
});

describe('RunScene.updateCamera uses the curve', () => {
  function makeCam(speed) {
    const s = Object.create(RunScene.prototype);
    const zooms = [];
    Object.assign(s, {
      sled: { x: 50000, y: 3000, vx: speed, vy: 0, speed },
      cameras: { main: { zoom: 1, scrollX: 0, scrollY: 0, setZoom(z) { this.zoom = z; zooms.push(z); } } },
      _camX: 50000 - 182, _camY: 3000 - 90, _zoom: 1, _zoomKick: 0, shakeAmp: 0,
      bg: null, flashRect: null, blindRect: null, zooms,
    });
    return s;
  }
  const settle = (s, frames = 600) => { for (let i = 0; i < frames; i++) { s.sled.x += s.sled.vx * 0.016; s.updateCamera(16); } return s.cameras.main.zoom; };
  test('settles on speedZoom(speed), stepped to 0.005, at cruise and at peak speed', () => {
    for (const v of [300, 650, 850, 1000, 1200, 1400, 1700]) {
      const z = settle(makeCam(v));
      expect(Math.abs(z - speedZoom(v))).toBeLessThanOrEqual(0.0051);
      expect(Math.abs(z * 200 - Math.round(z * 200))).toBeLessThan(1e-9);
    }
  });
  test('the hard clamp allows the new floor (it was 0.6) and a boost kick cannot go under it', () => {
    const s = makeCam(1700);
    settle(s);
    s._zoomKick = 0.2;
    s.updateCamera(16);
    expect(s.cameras.main.zoom).toBeGreaterThanOrEqual(ZOOM_FLOOR - 1e-9);
    expect(s.cameras.main.zoom).toBeLessThan(0.6);
  });
  test('the pull-out is eased: accelerating hard (300 -> 1400 px/s at 400 px/s2), no frame moves the zoom more than two 0.005 steps', () => {
    const s = makeCam(300);
    settle(s);
    s.zooms.length = 0;
    for (let i = 0; i < 400; i++) {
      s.sled.vx = s.sled.speed = Math.min(1400, s.sled.speed + 400 * 0.016);
      s.sled.x += s.sled.vx * 0.016;
      s.updateCamera(16);
    }
    expect(s.zooms.length).toBeGreaterThan(40);
    for (let i = 1; i < s.zooms.length; i++) expect(Math.abs(s.zooms[i] - s.zooms[i - 1])).toBeLessThanOrEqual(0.0101);
    expect(s.cameras.main.zoom).toBeLessThan(0.5);
  });
  test('at 1000+ px/s the look-ahead outruns the follow lag: the rider settles in the left quarter of the screen', () => {
    const sx = (v) => { const s = makeCam(v); settle(s); const cam = s.cameras.main; return (s.sled.x - (cam.scrollX + GAME_WIDTH / 2 - GAME_WIDTH / (2 * cam.zoom))) * cam.zoom; };
    expect(sx(1200)).toBeLessThanOrEqual(75); // was ~130: the 5.5 /s follow lags 218 px behind at this speed
    expect(sx(1000)).toBeLessThanOrEqual(80);
    expect(sx(1200)).toBeGreaterThanOrEqual(35);
    expect(Math.abs(sx(650) - 122)).toBeLessThan(12); // cruise framing is unchanged
  });
  test('the 36 px pin still binds: a camera that got ahead of the rider is pulled back on the same frame', () => {
    const s = makeCam(1200);
    settle(s);
    s._camX = s.sled.x + 60; // camera past the rider (as after a hard slow)
    s.updateCamera(16);
    const cam = s.cameras.main;
    const sx = (s.sled.x - (cam.scrollX + GAME_WIDTH / 2 - GAME_WIDTH / (2 * cam.zoom))) * cam.zoom;
    expect(sx).toBeGreaterThanOrEqual(35);
  });
  test('the rider stays on screen at the floor: screen x between the 36 px pin and the right edge', () => {
    const s = makeCam(1700);
    settle(s);
    const cam = s.cameras.main;
    const left = cam.scrollX + GAME_WIDTH / 2 - GAME_WIDTH / (2 * cam.zoom);
    const sx = (s.sled.x - left) * cam.zoom;
    expect(sx).toBeGreaterThanOrEqual(35);
    expect(sx).toBeLessThan(GAME_WIDTH * 0.6);
  });
});

describe('#155 RunScene Pulp camera integration remains visual-only',()=>{
  function makeScene(mode='drone',reduced=false){
    const s=Object.create(RunScene.prototype);
    const cam={zoom:1,rotation:0,scrollX:0,scrollY:0,
      setZoom(z){this.zoom=z;},setRotation(r){this.rotation=r;}};
    Object.assign(s,{
      sled:{x:50000,y:3000,vx:825,vy:-130,speed:870,grounded:false},
      seed:'pulp-canary',simClock:{tick:936,tickMs:1000/120},
      bsodState:{proximity01:.2},hazards:new Map(),
      cameras:{main:cam},settings:{pulp:mode,reduceMotion:reduced?'on':'off'},
      registry:{get:()=>({reduceMotion:reduced?'on':'off'})},
      _camX:49800,_camY:2910,_zoom:1,_zoomKick:0,shakeAmp:0,
      bg:null,flashRect:null,blindRect:null,
    });
    return s;
  }
  test('100% Pulp camera path repeats exactly at the same authoritative tick across display FPS',()=>{
    const a=makeScene(),b=makeScene();
    const initial=JSON.stringify(a.sled);
    a.updateCamera(16.6);
    b.updateCamera(5.5);
    expect(a._cameraIntent).toEqual(b._cameraIntent);
    for(const key of ['zoom','rotation','scrollX','scrollY'])
      expect(a.cameras.main[key]).toBe(b.cameras.main[key]);
    expect(a.cameras.main.rotation).not.toBe(0);
    expect(JSON.stringify(a.sled)).toBe(initial);
    expect(a.simClock.tick).toBe(936);
    expect(a.shakeAmp).toBe(0);
  });
  test('reduce-motion overrides saved 100% mode and locks zoom and roll',()=>{
    const s=makeScene('drone',true);
    s.updateCamera(16.6);
    expect(s._cameraIntent).toBeNull();
    expect(s.cameras.main.zoom).toBe(1);
    expect(s.cameras.main.rotation).toBe(0);
    expect(s.cameras.main.scrollX).toBe(Math.round(s.sled.x-480*.38));
    s.settings.reduceMotion='off';
    s.registry.get=()=>({reduceMotion:'off'});
    s.updateCamera(16.6);
    expect(s._cameraIntent.mode).toBe('drone');
    s.settings.pulp='original';
    s.updateCamera(16.6);
    expect(s._cameraIntent).toBeNull();
    expect(s.cameras.main.rotation).toBe(0);
  });
  test('Drone seeds the Original handoff from the actual projected rider position',()=>{
    const s=makeScene('drone');
    s.updateCamera(16.6);
    const cam=s.cameras.main,zoom=cam.zoom;
    const viewLeft=cam.scrollX+GAME_WIDTH/2-GAME_WIDTH/(2*zoom);
    const viewTop=cam.scrollY+GAME_HEIGHT/2-GAME_HEIGHT/(2*zoom);
    const unrotatedX=(s.sled.x-viewLeft)*zoom;
    const unrotatedY=(s.sled.y-viewTop)*zoom;
    const dx=unrotatedX-GAME_WIDTH/2,dy=unrotatedY-GAME_HEIGHT/2;
    const cos=Math.cos(cam.rotation),sin=Math.sin(cam.rotation);
    const projectedX=GAME_WIDTH/2+dx*cos-dy*sin;
    const projectedY=GAME_HEIGHT/2+dx*sin+dy*cos;
    // Original's zoom-pivot math treats these as unzoomed screen-pixel anchors.
    // They must describe the actual Drone projection, not riderScreen / zoom.
    expect(s.sled.x-s._camX).toBeCloseTo(projectedX,5);
    expect(s.sled.y-s._camY).toBeCloseTo(projectedY,5);
  });

  test('Drone keeps actual spawn rider at least 94px from left edge',()=>{
    const s=makeScene('drone');
    s.sled.x=44;s.sled.y=180;s.simClock.tick=1;
    s.updateCamera(8.33);
    const c=s.cameras.main;
    const viewLeft=c.scrollX+480/2-480/(2*c.zoom);
    const actualX=(s.sled.x-viewLeft)*c.zoom;
    expect(actualX).toBeGreaterThanOrEqual(94);
    expect(actualX).toBeLessThanOrEqual(202);
    expect(s._cameraIntent.mode).toBe('drone');
  });

  test('both new modes retain world-start clamp and full-screen effects overscan on roll',()=>{
    for(const mode of ['less','drone']){
      const s=makeScene(mode);
      s.sled.x=44;s.sled.y=180;
      s.simClock.tick=1;
      const updates=[];
      const makeRect=()=>({
        setScale(x){updates.push(['scale',x]);return this;},
        setPosition(x,y){updates.push(['pos',x,y]);return this;},
      });
      s.flashRect=makeRect();s.blindRect=makeRect();
      s.updateCamera(16);
      const z=s.cameras.main.zoom;
      const visibleLeft=s.cameras.main.scrollX+480/2-480/(2*z);
      if(mode==='less'){
        expect(visibleLeft).toBeGreaterThanOrEqual(-31);
        expect(s.cameras.main.rotation).toBe(0);
        expect(s.cameras.main.zoom).toBe(1);
      }else{
        expect(s._cameraIntent.mode).toBe('drone');
        expect((s.sled.x-visibleLeft)*z).toBeGreaterThanOrEqual(94);
        expect(updates.filter(x=>x[0]==='scale').length).toBeGreaterThanOrEqual(2);
        // Uniform rectangle expands beyond the zoom compensated viewport.
        expect(updates.at(-2)[1]).toBeGreaterThan(1/z);
      }
    }
  });

  test('leaving Drone restores screen overlays even when the last camera roll is exactly zero',()=>{
    const s=makeScene('drone');
    const rect=()=>({scale:1,x:0,y:0,setScale(v){this.scale=v;return this;},
      setPosition(x,y){this.x=x;this.y=y;return this;}});
    s.flashRect=rect();s.blindRect=rect();
    s.updateCamera(16);
    const droneZoom=s.cameras.main.zoom;
    expect(s.flashRect.scale).toBeGreaterThan(1/droneZoom);
    expect(s._cameraIntent).not.toBeNull();
    // A zero-roll tick still carries the Drone overlay overscan. Rotation
    // alone therefore cannot identify the mode transition.
    s.cameras.main.rotation=0;
    s.settings.pulp='original';
    s.updateCamera(16);
    expect(s._cameraIntent).toBeNull();
    expect(s.flashRect.scale).toBeCloseTo(1/s.cameras.main.zoom,12);
    expect(s.blindRect.scale).toBeCloseTo(1/s.cameras.main.zoom,12);
  });

  test('Drone consumes pending cosmetic impact shake and zoom kick before Original can resume',()=>{
    const s=makeScene('drone');
    s.shakeAmp=23;s._zoomKick=.25;
    s.updateCamera(16);
    expect(s.shakeAmp).toBe(0);
    expect(s._zoomKick).toBe(0);
    s.settings.pulp='original';
    s.updateCamera(16);
    expect(s.shakeAmp).toBe(0);
    expect(s._zoomKick).toBe(0);
    expect(s.cameras.main.rotation).toBe(0);
  });

  test('hazard passage eases camera framing instead of snapping on center crossing',()=>{
    const s=makeScene('drone');
    s.sled.x=50000;s.sled.speed=1100;s.sled.vx=1100;
    s.bsodState.proximity01=0;
    s.hazards.set(1,[{cx:50000+1,cy:s.sled.y}]);
    s.simClock.tick=986;
    s.updateCamera(8.33);
    const before=s._cameraIntent;
    s.sled.x+=9.17;
    s.simClock.tick++;
    s.updateCamera(8.33);
    const after=s._cameraIntent;
    expect(Math.abs(after.riderScreenX-before.riderScreenX)).toBeLessThan(12);
    // The fading influence should eventually disappear with no sim writes.
    s.sled.x+=80;s.simClock.tick+=10;
    s.updateCamera(8.33);
    expect(s._cameraIntent.mode).toBe('drone');
  });

  test('rotated Pulp telegraph cue-fit view stays inscribed in actual viewport',()=>{
    const s=makeScene('drone');
    s.updateCamera(8);
    const c=s.cameras.main;
    const zoom=c.zoom;
    const full={left:100,right:100+480/zoom,top:200,bottom:200+270/zoom};
    const safe=s.pulpCueSafeView(full,c.rotation,zoom);
    expect(safe.left).toBeGreaterThan(full.left);
    expect(safe.right).toBeLessThan(full.right);
    expect(safe.top).toBeGreaterThan(full.top);
    expect(safe.bottom).toBeLessThan(full.bottom);
    // Any corner within the reduced cue-fit rectangle must still project
    // within the real unrotated screen; no clipped cue misjudged as fitting.
    const cx=(full.left+full.right)/2,cy=(full.top+full.bottom)/2;
    for(const x of [safe.left,safe.right])for(const y of [safe.top,safe.bottom]){
      const dx=x-cx,dy=y-cy,a=c.rotation;
      const px=dx*Math.cos(a)-dy*Math.sin(a);
      const py=dx*Math.sin(a)+dy*Math.cos(a);
      expect(Math.abs(px)).toBeLessThanOrEqual(240/zoom+1e-7);
      expect(Math.abs(py)).toBeLessThanOrEqual(135/zoom+1e-7);
    }
    s._cameraIntent=null;
    expect(s.pulpCueSafeView(full,c.rotation,zoom)).toBe(full);
  });

  test('drone reads actual Hazard.cx without writing collision/telegraph or generation state',()=>{
    const s=makeScene();
    s.updateCamera(16.6);
    const calm=s._cameraIntent;
    const hazard={cx:s.sled.x+22,cy:s.sled.y,def:{id:'spike'}};
    s.hazards.set(1,[hazard]);
    const before=JSON.stringify(hazard);
    s.updateCamera(16.6);
    const danger=s._cameraIntent;
    expect(JSON.stringify(hazard)).toBe(before);
    expect(s.hazards.get(1)[0]).toBe(hazard);
    expect(Math.abs(danger.roll)).toBeLessThan(Math.abs(calm.roll));
    expect(danger.riderScreenX).toBeLessThanOrEqual(calm.riderScreenX);
    expect(danger.lookAhead).toBeGreaterThanOrEqual(250);
    expect(typeof danger.focusX).toBe('number');
  });
});
