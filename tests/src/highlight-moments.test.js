import {suggestHighlightMoments} from '../../src/systems/replay/HighlightMoments.js';

const c=(tick,vx=0,vy=0,omega=0)=>[tick,0,0,0,vx,vy,omega,0];

test('final-seconds moment is clamped and never claims to be a verified rescue',()=>{
  expect(suggestHighlightMoments({endTick:1200})).toEqual([{kind:'finish',label:'FINAL SECONDS',tick:600,evidenceTick:1200}]);
  expect(suggestHighlightMoments({endTick:90})[0].tick).toBe(1);
  expect(suggestHighlightMoments({endTick:2})[0].tick).toBe(1);
  expect(suggestHighlightMoments({endTick:1})).toEqual([]);
  expect(suggestHighlightMoments({endTick:0})).toEqual([]);
  expect(suggestHighlightMoments({endTick:72001})).toEqual([]);
});

test('real checkpoint fields: strongest rotation, fastest section and last-chance in deterministic priority',()=>{
  const tape={endTick:3000,checkpoints:[c(360,130,0,0),c(840,0,0,-3),c(1320,60,175,0),c(2200,5,0,1)]};
  expect(suggestHighlightMoments(tape)).toEqual([
    {kind:'finish',label:'FINAL SECONDS',tick:2400,evidenceTick:3000},
    {kind:'rotation',label:'HIGH ROTATION',tick:600,evidenceTick:840},
    {kind:'speed',label:'FAST SECTION',tick:1080,evidenceTick:1320},
  ]);
  expect(suggestHighlightMoments(tape)).toEqual(suggestHighlightMoments(tape));
});

test('no trick, crash cause or obstacle is inferred; spacing avoids duplicate-looking suggestions',()=>{
  const tape={endTick:1400,checkpoints:[c(900,400,0,5),c(980,500,0,7)]};
  expect(suggestHighlightMoments(tape)).toEqual([{kind:'finish',label:'FINAL SECONDS',tick:800,evidenceTick:1400}]);
});

test('bad values, corrupt hostile checkpoints and too many rows are inert and bounded',()=>{
  for(const tape of [null,{}, {endTick:NaN}, {endTick:Infinity}, {endTick:'1000'},
    {endTick:1000,checkpoints: new Array(1201).fill(c(200,1000,1000,1000))},
    {endTick:1000,checkpoints:[[200,0,0,0,Number.NaN,1000,1000,0]]},
    {endTick:1000,checkpoints:[[200,0,0,0,1000,1000]]},
    {endTick:1000,checkpoints:[[200,0,0,0,Infinity,0,Infinity,0]]}]){
    const got=suggestHighlightMoments(tape);
    expect(got.length).toBeLessThanOrEqual(1);
  }
});

test('earliest equal-strength signal wins, unchanged input and frozen receipts',()=>{
  const cps=[c(600,200,0,4),c(1200,200,0,4),c(1800,200,0,4)];
  const tape={endTick:3600,checkpoints:cps};
  const before=JSON.stringify(tape);
  const got=suggestHighlightMoments(tape);
  expect(got[1].evidenceTick).toBe(600);
  expect(JSON.stringify(tape)).toBe(before);
  expect(Object.isFrozen(got)).toBe(true);
  expect(Object.isFrozen(got[0])).toBe(true);
});
