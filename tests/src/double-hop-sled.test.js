/** DOUBLE HOP (hop R5): one extra hop per flight at/after the apex, shares the AirBrake latch. */
import { jest } from '@jest/globals';

jest.unstable_mockModule('phaser', () => ({
  default: { Physics: { Matter: { Matter: { Bodies: {}, Body: {
    getVelocity: b => ({...b.velocity}),
    setVelocity: (b,v) => { b.velocity={...v}; },
    getAngularVelocity: b => b.angularVelocity || 0,
    setAngularVelocity: (b,v) => { b.angularVelocity=v; },
  } } } } },
}));
const { Sled } = await import('../../src/entities/Sled.js');
const { BASE_STEP_MS, TUNING } = await import('../../src/systems/PhysicsTuner.js');
const toMatter = x=>x*BASE_STEP_MS/1000;
const toPx = x=>x*1000/BASE_STEP_MS;
function makeSled(vx=530, vy=150){
  const s=Object.create(Sled.prototype);
  Object.assign(s, {
    inWorld:true,destroyed:false,
    world:{engine:{gravity:{y:0}}},
    body:{angle:0,angularVelocity:0,velocity:{x:toMatter(vx),y:toMatter(vy)}},
    msSinceContact:200, groundAngleDeg:0, _groundRunMs:0,dropAheadDeg:90,
    _sinceLaunchMs:200,_lastPad:null,_time:0,
    hopBufferMs:0,pushCooldownMs:0,geyserCooldownMs:0,invulnerableMs:0,
    parachuteFuelMs:880,canopyFuelFullMs:880,boostMs:0,
    airBrakeActive:false,airBrakeKickUsed:false,airBrakeLiftProtected:false,
    _playerHopActive:false,_playerHopElapsedMs:TUNING.hopMinimumHoldMs+10,
    _crawlMs:0,_nudging:false,airEtaMs:Infinity,airSlopeDeg:null,
  });
  return s;
}
const phys={gravityPxS2:900,frictionAir:0,groundFriction:0,restitution:0,
  quadDrag:0,groundResist:0,tiltTorqueDegS2:0,airControl:1,
  maxAngularVelDegS:900,airbrakeLiftMul:1,scrambleJitterDegS2:0,
  beltDrivePxS2:0};
const on={...phys,doubleHopFrac:0.65};
const hopPad={hop:true,variableHop:true,noAutoNudge:true,pressed:{hop:true}};
const none={hop:false,variableHop:true,noAutoNudge:true,pressed:{}};
const step=(s,pad,p=on)=>s.applyControls(pad,p,8,{atmosphereDensity:1,relativeAirX:0,proximity01:0});
const vy=s=>toPx(s.body.velocity.y);
const FULL=TUNING.hopPxS*0.65;

test('fires once at/after the apex with 65% of the hop launch, spends the shared latch, re-arms on contact',()=>{
  const s=makeSled(400,40);
  step(s,hopPad);
  expect(vy(s)).toBeCloseTo(-FULL,6);
  expect(s.airBrakeKickUsed).toBe(true);
  expect(s.hopPulse).toBe(1);
  expect(s.hopBufferMs).toBe(0);
  // a second press in the same flight does nothing
  s.body.velocity.y=toMatter(60);
  step(s,hopPad);
  expect(vy(s)).toBeCloseTo(60,6);
  // genuine touchdown re-arms
  s._sync=()=>{};s.msSinceContact=200;s._contactFlag=true;s.endStep(8);
  expect(s.airBrakeKickUsed).toBe(false);
});

test('honours hopMul',()=>{
  const s=makeSled(400,10);
  step(s,hopPad,{...on,hopMul:1.2});
  expect(vy(s)).toBeCloseTo(-FULL*1.2,6);
});

test('needs the apex: nothing while still rising; a buffered press fires once it is reached',()=>{
  const s=makeSled(400,-200);
  step(s,hopPad);
  expect(vy(s)).toBeCloseTo(-200,6);
  expect(s.airBrakeKickUsed).toBe(false);
  expect(s.hopBufferMs).toBeGreaterThan(0);
  s.body.velocity.y=toMatter(5);
  step(s,none);
  expect(vy(s)).toBeCloseTo(-FULL,6);
});

test('needs genuine air beyond coyote time and an open canopy-free flight',()=>{
  const s=makeSled(400,40);
  s.msSinceContact=TUNING.hopCoyoteMs-20;
  step(s,hopPad);
  expect(s.airBrakeKickUsed).toBe(false);  // coyote window: the ordinary hop path owns it
  const c=makeSled(400,40);
  step(c,{...hopPad,parachute:true});
  expect(c.airBrakeKickUsed).toBe(false);
});

test('is spent by the AirBrake kick, and spends it',()=>{
  const a=makeSled(400,40);
  step(a,{hop:false,airBrake:true,noAutoNudge:true,pressed:{airBrake:true}});
  expect(a.airBrakeKickUsed).toBe(true);
  const before=vy(a);
  step(a,hopPad);
  expect(vy(a)).toBeCloseTo(before,6);
  const b=makeSled(400,40);
  step(b,hopPad);
  const vx0=toPx(b.body.velocity.x);
  step(b,{hop:false,airBrake:true,noAutoNudge:true,pressed:{airBrake:true}});
  expect(b.airBrakeKickPulse||0).toBe(0);
  expect(toPx(b.body.velocity.x)).toBeCloseTo(vx0,6);
});

test('does nothing without the perk (doubleHopFrac 0 / absent)',()=>{
  for(const p of [phys,{...phys,doubleHopFrac:0}]){
    const s=makeSled(400,40);
    step(s,hopPad,p);
    expect(vy(s)).toBeCloseTo(40,6);
    expect(s.airBrakeKickUsed).toBe(false);
  }
});

test('a press about to land is left in the buffer for the ordinary landing hop',()=>{
  const s=makeSled(400,300);
  s.airEtaMs=40;
  step(s,hopPad);
  expect(s.airBrakeKickUsed).toBe(false);
  expect(s.hopBufferMs).toBeGreaterThan(0);
  expect(vy(s)).toBeCloseTo(300,6);
});

test('respawn (setPose) is the only reset path and it clears the shared latch',async()=>{
  const {readFileSync}=await import('node:fs');
  const src=readFileSync(new URL('../../src/entities/Sled.js',import.meta.url),'utf8');
  const body=src.slice(src.indexOf('  setPose('),src.indexOf('  vanish()'));
  expect(body).toContain('this.airBrakeKickUsed = false');
});
