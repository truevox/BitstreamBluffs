import {DEFAULT_STUDY,FIRST_MILESTONE,ROBUSTNESS_STUDY,
 validatedStudy,preregisteredSeeds,studyPopulation,selectTrainedWinner,
 independentStartVerdict,percentile} from '../../tools/lab/spike/phase0-robustness-core.mjs';
const cfg=validatedStudy({starts:30,generations:2,population:5,train:2,holdout:4,ticks:1200});
test('pre-registered training/holdout split is disjoint and holds over 30 starts',()=>{
 const s=preregisteredSeeds(cfg),all=s.training.flat().concat(s.holdout);
 expect(s.training).toHaveLength(2);expect(all).toHaveLength(8);
 expect(new Set(all).size).toBe(all.length);
 expect(s.holdout.every(seed=>seed.includes('|BLIND|'))).toBe(true);
 expect(ROBUSTNESS_STUDY).toMatch('20261129');
});
test('30 independent starts are deterministic and genuinely different at population zero',()=>{
 const hashes=new Set();
 for(let start=0;start<30;start++){
  const a=studyPopulation({start,generation:0,population:5});
  expect(a).toEqual(studyPopulation({start,generation:0,population:5}));
  hashes.add(JSON.stringify(a));
  expect(a[0]).toHaveLength(27);
 }
 expect(hashes.size).toBe(30);
});
test('training-only champion selection and generation mutation do not accept blind data',()=>{
 const candidates=studyPopulation({start:2,generation:0,population:5});
 const result=selectTrainedWinner(candidates,[[1,2],[3,4],[7,8],[0,1],[4,6]]);
 expect(result.i).toBe(2);
 const next=studyPopulation({start:2,generation:1,population:5,
  previousChampion:result.w});
 expect(next[1]).toEqual(result.w);
 expect(()=>selectTrainedWinner(candidates,[[1]])).toThrow();
});
const base=[0,1,2,3].map(i=>({seed:'blind'+i,distance:100,crashed:false}));
test('blind success bar requires 10m mean, 75% improved, and no new crashes',()=>{
 expect(FIRST_MILESTONE.requiredStartSuccessFraction).toBe(.90);
 const pass=base.map((r,i)=>({...r,distance:110+i}));
 expect(independentStartVerdict(base,pass).success).toBe(true);
 expect(independentStartVerdict(base,pass.map((r,i)=>i===3?{...r,crashed:true}:r)).success).toBe(false);
 expect(independentStartVerdict(base,pass.map((r,i)=>i===1||i===2?{...r,distance:90}:r)).success).toBe(false);
 expect(independentStartVerdict(base,base).success).toBe(false);
 expect(()=>independentStartVerdict(base,pass.map(r=>({...r,seed:'tampered'})))).toThrow();
});
test('median and p90 sampling is order independent, inputs are bounded',()=>{
 expect(percentile([100,30,20,40,10],.5)).toBe(30);
 expect(percentile([100,30,20,40,10],.9)).toBe(100);
 expect(()=>validatedStudy({...DEFAULT_STUDY,starts:31})).toThrow();
 expect(()=>validatedStudy({...DEFAULT_STUDY,ticks:999999})).toThrow();
});
