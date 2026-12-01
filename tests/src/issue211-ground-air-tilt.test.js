/** Owner 2026-12-01: pitch/flip input produces NO grounded rotation torque.
 * Physics contract, not merely a UI mask: applies to all input devices/modes. */
import { jest } from '@jest/globals';
jest.unstable_mockModule('phaser', () => ({
  default:{ Physics:{ Matter:{ Matter:{ Bodies:{}, Body:{
    getVelocity:b=>({...b.velocity}),
    setVelocity:(b,v)=>{b.velocity={...v};},
    getAngularVelocity:b=>b.angularVelocity||0,
    setAngularVelocity:(b,w)=>{b.angularVelocity=w;},
  }}}}},
}));
const {Sled}=await import('../../src/entities/Sled.js');
const {BASE_STEP_MS,TUNING}=await import('../../src/systems/PhysicsTuner.js');
const fromPx=v=>v*BASE_STEP_MS/1000;
const physical=({grounded})=>{
  const s=Object.create(Sled.prototype);
  Object.assign(s,{
    inWorld:true,destroyed:false,world:{engine:{gravity:{y:0}}},
    body:{angle:0,angularVelocity:0,velocity:{x:fromPx(530),y:0}},
    msSinceContact:grounded?0:200,groundAngleDeg:0,_groundRunMs:0,
    _sinceLaunchMs:200,_lastPad:null,_time:0,
    hopBufferMs:0,pushCooldownMs:0,geyserCooldownMs:0,invulnerableMs:0,
    parachuteFuelMs:880,canopyFuelFullMs:880,boostMs:0,
    airBrakeActive:false,airBrakeKickUsed:false,airBrakeLiftProtected:false,
    _playerHopActive:false,_playerHopElapsedMs:TUNING.hopMinimumHoldMs+10,
    _crawlMs:0,_nudging:false,airEtaMs:Infinity,airSlopeDeg:null,
  });
  return s;
};
const phys={gravityPxS2:900,frictionAir:0,groundFriction:0,restitution:0,
  quadDrag:0,groundResist:0,tiltTorqueDegS2:420,airControl:1,
  maxAngularVelDegS:900,airbrakeLiftMul:1,scrambleJitterDegS2:0,
  beltDrivePxS2:0};
const step=(s,pad)=>s.applyControls({...pad,noAutoNudge:true,pressed:{}},phys,8,
  {atmosphereDensity:1,relativeAirX:0,proximity01:0});

describe('SIM11: flip controls only influence airborne rotation',()=>{
  test.each([1,-1])('grounded tilt %s applies zero torque, no lean pose',tilt=>{
    const s=physical({grounded:true});
    for(let n=0;n<12;n++)step(s,{tilt});
    expect(s.body.angularVelocity).toBe(0);
    expect(s._lastTilt).toBe(0);
  });
  test.each([1,-1])('airborne tilt %s retains player rotation authority',tilt=>{
    const s=physical({grounded:false});
    step(s,{tilt});
    expect(Math.sign(s.body.angularVelocity)).toBe(Math.sign(tilt));
    expect(s._lastTilt).toBe(tilt);
  });
  test('grounded corkscrew and helicopter are inert',()=>{
    const s=physical({grounded:true});
    for(let n=0;n<8;n++)step(s,{tilt:0,corkscrew:true,heli:1});
    expect(s.corkscrewActive).toBe(false);
    expect(s.heliInput).toBe(1); // raw input may be held, actual heli animation is gated by grounded
    expect(s.body.angularVelocity).toBe(0);
  });
});
