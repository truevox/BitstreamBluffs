import historical from '../../tools/qa/fixtures/trick-baseline-sim11.json';
import {compareTrickFlow,normalizeLanding,STUNT_FAMILIES,SHADOW_SCORING_CANDIDATE}
 from '../../tools/scoring/trick-flow-shadow.mjs';
const event=(tick,type,count,value)=>[tick,type,count,value];
const landed=(tick,tricks,options={})=>({tick,quality:'good',
 banked:tricks.reduce((n,x)=>n+x[3],0),bonus:0,tricks,...options});
const flight=(tick,type='corkscrew')=>landed(tick,[event(tick-1,type,1,100)]);
const compare=(landings,config)=>compareTrickFlow(landings,config);

test('provisional audit exactly reconciles original, source-stamped real Chromium bank/bonus receipt',()=>{
 const r=compare(historical.expected.landings);
 expect(historical.sourceCommit).toMatch(/^[a-f0-9]{40}$/);
 expect(r.kind).toBe('UNAPPROVED_DEV_ONLY_TRICK_FLOW_SHADOW');
 expect(r.totals.stockIncludingLandingBonus).toBe(11060);
 expect(r.totals.stockIncludingLandingBonus).toBe(historical.expected.trickPoints);
 expect(r.totals.stockBanked).toBe(11040);
 expect(r.totals.shadowBanked).toBe(7313);
 expect(r.totals.shadowIncludingLandingBonus).toBe(7333);
 expect(r.rows.map(x=>x.shadowBanked)).toEqual([2825,2244,2244]);
 expect(r.rows.map(x=>x.utilityRaw)).toEqual([89,89,89]);
 expect(r.rows.map(x=>x.varietyRate)).toEqual([0,0,0]);
 expect(r.rows.every(x=>x.varietyFamilies.join(',')==='corkscrew')).toBe(true);
});

test('airbrake and parachute remain scored utilities but NEVER count as stunt diversity',()=>{
 const utility=landed(500,[event(20,'airBrake',1,44),event(21,'parachute',1,45)]);
 const r=compare([utility,landed(1000,[event(950,'airBrake',1,44),event(955,'parachute',1,45)])]);
 expect(r.rows.every(row=>row.varietyRate===0&&row.utilityRaw===89)).toBe(true);
 expect(r.totals.stockBanked).toBe(178);
 expect(r.totals.shadowBanked).toBe(178);
 expect(r.rows.flatMap(x=>x.detail).every(x=>x.stunt===false&&x.freshness===1)).toBe(true);
 expect(STUNT_FAMILIES).not.toHaveProperty('airBrake');
 expect(STUNT_FAMILIES).not.toHaveProperty('parachute');
});

test('equal raw/airtime/landing baselines: real stunt-family diversity earns more than corkscrew spam',()=>{
 const repetitive=landed(600,[event(100,'corkscrew',1,100),event(200,'corkscrew',2,100),
  event(300,'corkscrew',3,100),event(400,'corkscrew',4,100)]);
 const diverse=landed(600,[event(100,'corkscrew',1,100),event(200,'backflip',1,100),
  event(300,'frontflip',1,100),event(400,'helicopterCW',1,100)]);
 const a=compare([repetitive]),b=compare([diverse]);
 expect(a.totals.stockBanked).toBe(b.totals.stockBanked);
 expect(a.rows[0].varietyRate).toBe(0);
 expect(b.rows[0].varietyRate).toBeCloseTo(.45);
 expect(b.totals.shadowBanked).toBe(580);
 expect(a.totals.shadowBanked).toBe(340);
 expect(b.totals.shadowBanked).toBeGreaterThan(a.totals.shadowBanked);
});

test('two helicopter directions are ONE stunt family, not free double variety',()=>{
 const r=compare([landed(400,[event(50,'helicopterCW',1,100),
  event(100,'helicopterCCW',1,100)])]);
 expect(r.rows[0].varietyFamilies).toEqual(['helicopter']);
 expect(r.rows[0].varietyRate).toBe(0);
 expect(r.rows[0].shadowBanked).toBe(190);
});

test('A/B landings do not magically restore freshness within bounded 4-landing history',()=>{
 const r=compare([flight(100),flight(200,'backflip'),flight(300),
  flight(400,'backflip'),flight(500)]);
 expect(r.rows.map(x=>x.shadowBanked)).toEqual([100,100,90,90,80]);
 expect(r.rows[4].detail[0].freshness).toBeCloseTo(.8);
});

test('freshness gradually recovers after FOUR separate valid other landings',()=>{
 const r=compare([flight(100),flight(200,'backflip'),flight(300,'frontflip'),
  flight(400,'helicopterCCW'),flight(500,'backflip'),flight(600)]);
 expect(r.rows.at(-1).detail[0].freshness).toBe(1);
 expect(r.rows.at(-1).shadowBanked).toBe(100);
});

test('fatigue never zeroes a genuinely performed stunt; crash awards zero and resets state',()=>{
 const many=Array.from({length:20},(_,i)=>flight((i+1)*100));
 const r=compare(many);
 expect(r.rows.slice(5).every(x=>x.shadowBanked>=60)).toBe(true);
 const crash=landed(2200,[event(2190,'corkscrew',1,100)],{quality:'crash',banked:0,bonus:0});
 const x=compare([...many,crash,flight(2300)]);
 expect(x.rows.at(-2).shadowBanked).toBe(0);
 expect(x.rows.at(-1).shadowBanked).toBe(100);
});

test('pending or crash-invalidated tricks never create a positive award/variety',()=>{
 const invalid=landed(100,[event(90,'corkscrew',1,100)],{quality:'crash',banked:0});
 const r=compare([invalid]);
 expect(r.totals.shadowBanked).toBe(0);
 expect(r.rows[0].varietyFamilies).toEqual([]);
 expect(r.rows[0].detail).toEqual([]);
});

test('arbitrary long time or high trick count cannot multiply beyond caps or overflow safe integers',()=>{
 const r=compare([landed(100000000,[event(99999999,'corkscrew',1024,100)])]);
 expect(r.rows[0].shadowBanked).toBe(100);
 expect(SHADOW_SCORING_CANDIDATE.maximumVarietyBonus).toBe(.45);
 expect(()=>compare([landed(100000000,[event(99999999,'corkscrew',1025,100)])])).toThrow();
});

test.each([
 [{tick:20,quality:'garbage',banked:10,bonus:0,tricks:[]}],
 [landed(200,[event(220,'backflip',1,100)])],
 [landed(200,[event(50,'backflip',1,-1)])],
 [landed(200,[event(50,'backflip',1,100),event(60,'backflip',1,100)])],
 [landed(200,[event(50,'helicopter',1,100)])],
 [landed(200,[event(90,'airBrake',1,100),event(80,'parachute',1,100)])],
])('hostile/inconsistent trick receipts reject rather than emit misleading shadow points',bad=>{
 expect(()=>normalizeLanding(bad)).toThrow();
});

test('never mutates the authoritative landing and marginal event receipt',()=>{
 const before=JSON.stringify(historical.expected.landings);
 compare(historical.expected.landings);
 expect(JSON.stringify(historical.expected.landings)).toBe(before);
});
