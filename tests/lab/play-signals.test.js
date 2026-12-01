import {createLabPlaySignals,phaserRideSource} from '../../src/systems/lab/labPlaySignals.js';
import {evaluateLabWorkerBudget as budget} from '../../src/systems/lab/LabResourceGovernor.js';

const emitter=()=>{const m=new Map();return{
 on(e,f){(m.get(e)??m.set(e,new Set()).get(e)).add(f);},
 off(e,f){m.get(e)?.delete(f);},
 emit(e){for(const f of [...(m.get(e)??[])])f();},
 count:()=>[...m.values()].reduce((a,s)=>a+s.size,0)};};
const fakeGame=(status='stopped')=>{
 const events=emitter(),st={status};
 const sys={isActive:()=>st.status==='running',isPaused:()=>st.status==='paused'};
 return{events,st,game:{scene:{getScene:k=>k==='RunScene'?{sys,events}:undefined}}};
};
const fakeDoc=(state='visible')=>{const l=new Set();return{visibilityState:state,
 addEventListener:(e,f)=>e==='visibilitychange'&&l.add(f),
 removeEventListener:(e,f)=>e==='visibilitychange'&&l.delete(f),
 set(v){this.visibilityState=v;[...l].forEach(f=>f());},n:()=>l.size};};
const req={authorizedSlots:3,requestedSlots:3,activeWorkers:0};

test('Ride start/end from scene events drive rideActive; pause keeps Ride active',async()=>{
 const g=fakeGame(),sig=createLabPlaySignals({game:g.game,documentRef:fakeDoc(),navigatorRef:{hardwareConcurrency:8,deviceMemory:16}});
 await sig.start();
 const seen=[];sig.subscribe(s=>seen.push(s.rideActive));
 expect(sig.snapshot().rideActive).toBe(false);
 g.events.emit('start');expect(sig.snapshot().rideActive).toBe(true);
 g.events.emit('pause');expect(sig.snapshot().rideActive).toBe(true);
 g.events.emit('shutdown');expect(sig.snapshot().rideActive).toBe(false);
 expect(seen).toEqual([true,false]);
 sig.dispose();
});

test('Initial Ride state reads scene status; unknown ride source fails closed',async()=>{
 expect(phaserRideSource(fakeGame('running').game).isActive()).toBe(true);
 expect(phaserRideSource(fakeGame('paused').game).isActive()).toBe(true);
 expect(phaserRideSource(fakeGame('stopped').game).isActive()).toBe(false);
 const none=createLabPlaySignals({documentRef:fakeDoc(),navigatorRef:{}});
 expect(none.snapshot().rideActive).toBe(true);
 expect(createLabPlaySignals({game:{scene:{getScene:()=>undefined}},documentRef:fakeDoc(),navigatorRef:{}}).snapshot().rideActive).toBe(false);
});

test('Governor admits at title, backs off in Ride and when hidden, recovers',async()=>{
 const g=fakeGame(),d=fakeDoc(),sig=createLabPlaySignals({game:g.game,documentRef:d,navigatorRef:{hardwareConcurrency:8,deviceMemory:16}});
 await sig.start();
 const lim=()=>budget(sig.budgetInputs(req)).admissionLimit;
 expect(lim()).toBe(3);
 g.events.emit('start');expect(lim()).toBe(0);
 expect(budget(sig.budgetInputs(req)).reasons).toContain('ride-priority');
 g.events.emit('shutdown');expect(lim()).toBe(3);
 d.set('hidden');expect(lim()).toBe(0);
 expect(budget(sig.budgetInputs(req)).reasons).toContain('tab-hidden');
 d.set('visible');expect(lim()).toBe(3);
 sig.dispose();
});

test('Missing hardware/battery stay unknown and map to governor defaults',async()=>{
 const sig=createLabPlaySignals({game:fakeGame().game,documentRef:{},navigatorRef:{}});
 await sig.start();
 const s=sig.snapshot();
 expect(s).toMatchObject({visibility:'unknown',batterySource:'unsupported',pressure:'unknown'});
 expect(s.hardwareConcurrency).toBeUndefined();expect(s.batteryLevel).toBeUndefined();
 const r=budget(sig.budgetInputs(req));
 expect(r).toMatchObject({admissionLimit:0,observations:{cpu:'unknown',memory:'unknown',battery:'unknown'}});
 expect(r.reasons).toContain('visibility-unknown');
 sig.dispose();
});

test('Battery present: reported values and change events feed the governor; refusal stays unknown',async()=>{
 const bl=new EventTarget();Object.assign(bl,{level:.3,charging:false});
 const d=fakeDoc(),sig=createLabPlaySignals({game:fakeGame().game,documentRef:d,
  navigatorRef:{hardwareConcurrency:8,deviceMemory:16,getBattery:async()=>bl}});
 await sig.start();
 expect(sig.snapshot()).toMatchObject({batteryLevel:.3,batteryCharging:false,batterySource:'reported'});
 expect(budget(sig.budgetInputs(req)).admissionLimit).toBe(1);
 bl.level=.1;bl.dispatchEvent(new Event('levelchange'));
 expect(budget(sig.budgetInputs(req)).admissionLimit).toBe(0);
 bl.charging=true;bl.dispatchEvent(new Event('chargingchange'));
 expect(budget(sig.budgetInputs(req)).admissionLimit).toBe(3);
 sig.dispose();
 const denied=createLabPlaySignals({game:fakeGame().game,documentRef:d,navigatorRef:{getBattery:async()=>{throw Error('no');}}});
 await denied.start();
 expect(denied.snapshot()).toMatchObject({batterySource:'unavailable'});
 expect(denied.snapshot().batteryLevel).toBeUndefined();
 denied.dispose();
});

test('dispose unsubscribes scene, visibility and battery listeners and stops notifications',async()=>{
 const g=fakeGame(),d=fakeDoc(),bl=new EventTarget();Object.assign(bl,{level:.9,charging:true});
 let added=0,removed=0;const add=bl.addEventListener.bind(bl),rem=bl.removeEventListener.bind(bl);
 bl.addEventListener=(...a)=>{added++;return add(...a);};bl.removeEventListener=(...a)=>{removed++;return rem(...a);};
 const sig=createLabPlaySignals({game:g.game,documentRef:d,navigatorRef:{getBattery:async()=>bl}});
 let calls=0;const cb=()=>{calls++;};sig.subscribe(cb);await sig.start();
 expect(g.events.count()).toBeGreaterThan(0);expect(d.n()).toBe(1);
 calls=0;sig.dispose();sig.dispose();
 expect(g.events.count()).toBe(0);expect(d.n()).toBe(0);expect(removed).toBe(added);
 g.events.emit('start');d.set('hidden');bl.dispatchEvent(new Event('levelchange'));
 expect(calls).toBe(0);
});

test('Nothing is attached before start(); late battery after dispose is ignored',async()=>{
 const g=fakeGame(),d=fakeDoc();let resolve;
 const sig=createLabPlaySignals({game:g.game,documentRef:d,navigatorRef:{getBattery:()=>new Promise(r=>{resolve=r;})}});
 expect(g.events.count()).toBe(0);expect(d.n()).toBe(0);
 const p=sig.start();sig.dispose();resolve({level:.5,charging:false,addEventListener(){throw Error('should not attach');}});
 await p;expect(g.events.count()).toBe(0);expect(d.n()).toBe(0);
});
