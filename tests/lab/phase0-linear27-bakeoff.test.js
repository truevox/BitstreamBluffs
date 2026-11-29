import {INPUTS,PARAMS,BASELINE,STARTERS,checkedWeights,policyObservation,
 linearScore,makeLinearPadProvider,makePrng,mutate,fitness,chooseChampion}
 from '../../tools/lab/spike/linear27-controller.mjs';
const scene=()=>({sled:{x:100,y:40,vx:200,vy:0,angleDeg:30,
 groundAngleDeg:0,grounded:false,body:{angularVelocity:0}},
 terrain:{heightAt:()=>150},hazards:new Map()});
test('fixed width/finite bounded model; no hidden code or undefined values',()=>{
 expect(PARAMS).toBe(INPUTS.length*3);
 expect(STARTERS.length).toBeGreaterThanOrEqual(7);
 for(const m of STARTERS)expect(checkedWeights([...m]).length).toBe(PARAMS);
 for(const invalid of [[1,2],Array(PARAMS).fill(Infinity),Array(PARAMS).fill(13),
  Array(PARAMS).fill(NaN),null,{},Array(PARAMS).fill(undefined)])
  expect(()=>checkedWeights(invalid)).toThrow();
 expect(checkedWeights(BASELINE)).toEqual(BASELINE);
});
test('real sled observations are bounded and vary with hazard, tilt and speed',()=>{
 const s=scene(),a=policyObservation(s);
 expect(a).toHaveLength(INPUTS.length);
 expect(a.every(x=>Number.isFinite(x)&&x>=-1&&x<=1)).toBe(true);
 s.hazards.set(1,[{cx:160,hit:false,def:{placement:'ground',onHit:{effect:'crash'}}}]);
 const b=policyObservation(s);
 expect(b[INPUTS.indexOf('hazardNear')]).toBeGreaterThan(a[INPUTS.indexOf('hazardNear')]);
 expect(b[INPUTS.indexOf('angleError')]).toBeCloseTo(.5);
 s.sled.vx=NaN;expect(()=>policyObservation(s)).toThrow();
});
test('tilt output changes airborne physical input but never on the ground',()=>{
 const s=scene(),pad=makeLinearPadProvider(STARTERS[4]);
 expect(pad(s,100).tilt).toBe(-1);
 s.sled.grounded=true;
 expect(pad(s,101).tilt).toBe(0);
});
test('hazard hop is a pressed edge with cooldown, never duplicated while held',()=>{
 const s=scene(),p=makeLinearPadProvider(STARTERS[5]);
 s.sled.grounded=true;
 s.hazards.set(1,[{cx:155,hit:false,def:{placement:'ground',onHit:{effect:'crash'}}}]);
 expect(p(s,10).pressed.hop).toBe(true);
 expect(p(s,11).pressed.hop).toBe(false);
 expect(p(s,120).pressed.hop).toBe(true);
 s.sled.grounded=false;
 expect(p(s,250).pressed.hop).toBe(false);
});
test('seeded mutation repeats exactly, creates different genomes, no time-based randomness',()=>{
 const a=makePrng('campaign|gen0'),b=makePrng('campaign|gen0');
 const first=mutate(BASELINE,a,3),second=mutate(BASELINE,b,3);
 expect(first).toEqual(second);
 expect(first).not.toEqual(BASELINE);
 expect(first.every(x=>Number.isFinite(x)&&Math.abs(x)<=12)).toBe(true);
 expect(linearScore(BASELINE,[1,...Array(INPUTS.length-1).fill(0)],0)).toBe(1);
});
test('crash penalty and deterministic training-only highest fitness selection',()=>{
 expect(fitness({distance:100,crashed:false})).toBe(100);
 expect(fitness({distance:100,crashed:true})).toBe(75);
 expect(()=>fitness({distance:-1,crashed:false})).toThrow();
 expect(()=>chooseChampion([BASELINE,STARTERS[1]],[[],[3]])).toThrow();
 expect(()=>chooseChampion([BASELINE,STARTERS[1]],[[3],[NaN]])).toThrow();
 expect(chooseChampion([BASELINE,STARTERS[1]],[[1,4],[1,4]]).i).toBe(0);
 expect(chooseChampion([BASELINE,STARTERS[1]],[[3,3],[4,4]]).i).toBe(1);
});
