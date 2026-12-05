/** Full P1 #84 source geometry acceptance: current TerrainGenerator first 2km,
 * canonical original course IDs, on-demand trait filters. NOT human fairness.
 */
import { jest } from '@jest/globals';
jest.unstable_mockModule('phaser',()=>({default:{Scene:class{},GameObjects:new Proxy({},{get:()=>class{}})}}));
jest.unstable_mockModule('../../src/data/index.js',()=>({content:{},loadContent:()=>({})}));
import { loadContent } from './_helpers.js';
import { courseKey } from '../../src/systems/ghost/GhostTape.js';
import { searchArchiveCourses } from '../../src/systems/ghost/CourseArchiveSearch.js';
import { generatedTerrainTraits, isTerrainTraitQuery,
 TRAIT_WINDOW_M,TRAIT_BIG_GAP_PX,TRAIT_HAZARD_BUSY_COUNT } from '../../src/systems/ghost/CourseTerrainTraits.js';
import { SIM_REVISION } from '../../src/systems/replay/ruleset.js';

const content=loadContent();
const e=(seed,biomeMask=2047,favorites=[])=>({seed,biomeMask,key:courseKey(seed,biomeMask),favorites});
const source=['GAP-BASE','safe-RUN','sim-05','seed-1','archive-one'].map(s=>e(s));

test('only current original generation, repeatably and byte-identically per seed+mask (no player model or stored tags)',()=>{
 const pre=JSON.stringify(source),contents=JSON.stringify(content);
 const a=source.map(x=>generatedTerrainTraits(x,content));
 const b=source.map(x=>generatedTerrainTraits(x,content));
 expect(a).toEqual(b);
 for(let i=0;i<a.length;i++){
  expect(a[i]).toMatchObject({key:source[i].key,simRevision:SIM_REVISION,
   windowM:TRAIT_WINDOW_M,source:'production-generated-geometry-only'});
  expect(a[i].tags).toEqual([...a[i].tags].sort());
  expect(new Set(a[i].tags).size).toBe(a[i].tags.length);
  expect(a[i].evidence.hazards).toBeGreaterThan(0);
  expect(a[i].evidence.launches).toBeGreaterThan(0);
 }
 expect(JSON.stringify(source)).toBe(pre);
 expect(JSON.stringify(content)).toBe(contents);
});

test('actual original source geometry reports measured gap, hazard count/family and biome differences (not claimed human feasibility)',()=>{
 const gap=generatedTerrainTraits(source[0],content);
 const noGap=generatedTerrainTraits(source[1],content);
 expect(gap.evidence.gaps).toBeGreaterThan(0);
 expect(gap.evidence.maxGapPx).toBe(176);
 expect(gap.tags).toContain('#gap');
 expect(gap.tags).toContain('#biome:pyramid-peak');
 expect(noGap.evidence.gaps).toBe(0);
 expect(noGap.tags).not.toContain('#gap');
 // package 4b: biomes are 1500 m regions with a 300+ m bridge, so the first 2 km hold the home biome plus ONE other biome
 // (was space-mountain + sky-jellyfish-mountain across two 500 m sectors); safe-RUN now reaches candy-cane-canyon
 expect(noGap.tags).toContain('#biome:debutmont');
 expect(noGap.tags).toContain('#biome:candy-cane-canyon');
 expect(noGap.tags).not.toContain('#biome:pyramid-peak');
 expect(noGap.evidence.hazards).toBeGreaterThanOrEqual(TRAIT_HAZARD_BUSY_COUNT);
 expect(noGap.tags).toContain('#busy');
 expect(noGap.tags).toContain('#hazard:packetspike');
 expect(noGap.tags).toContain('#clear');
 expect(noGap.evidence.maxHazardFreePx).toBeGreaterThanOrEqual(6000);
 expect(gap.evidence.maxGapPx).toBeLessThan(TRAIT_BIG_GAP_PX);
 expect(gap.tags).not.toContain('#biggap');
 expect(noGap.evidence.trickCandidateLaunches).toBeGreaterThanOrEqual(2);
 expect(noGap.tags).toContain('#trick');
});

test('independent generator definition input ordering cannot alter source-derived tags',()=>{
 const shuffled={...content,chunks:[...content.chunks].reverse(),
  hazards:Object.fromEntries(Object.entries(content.hazards).reverse()),
  powerups:Object.fromEntries(Object.entries(content.powerups).reverse()),
  biomes:Object.fromEntries(Object.entries(content.biomes).reverse())};
 for(const c of source){
  expect(generatedTerrainTraits(c,shuffled)).toEqual(generatedTerrainTraits(c,content));
 }
});

test('real computed trait filters preserve original sort order and canonical no-duplicate identity; share remains exact original seed',()=>{
 const index=new Map(source.map(x=>[x.key,generatedTerrainTraits(x,content)]));
 const archives=[...source,source[0],{...source[1],key:'other'}];
 expect(searchArchiveCourses(archives,'#gap',{terrainTraits:index}).map(x=>x.seed))
  .toEqual(['GAP-BASE','seed-1','archive-one']);
 expect(searchArchiveCourses(archives,'#biome:pyramid-peak',{terrainTraits:index}).map(x=>x.seed))
  .toEqual(['GAP-BASE','sim-05']); // sim-05 now also reaches pyramid-peak inside the 2 km window (region layout, package 4b)
 expect(searchArchiveCourses(archives,'#hazard:packetspike',{terrainTraits:index}).length).toBeGreaterThan(0);
 expect(searchArchiveCourses(archives,'#trick',{terrainTraits:index}).length).toBeGreaterThan(0);
 expect(searchArchiveCourses(archives,'#biggap',{terrainTraits:index})).toEqual([]);
 expect(searchArchiveCourses(archives,'#gap')).toEqual([]); // never partial/unguarded index
 expect(searchArchiveCourses(archives,'#unknown',{terrainTraits:index})).toEqual([]);
 expect(searchArchiveCourses(archives,'GAP')).toEqual([source[0]]);
 expect(searchArchiveCourses(archives,'#fav')).toEqual([]);
 expect(source[0].key).toBe(courseKey(source[0].seed,source[0].biomeMask));
});

test('source scan rejects malformed or future unsupported seed/mask/def source without invented empty observations',()=>{
 const original=e('source');
 const failures=[{...original,key:'forged'},{...original,biomeMask:-1},
  {...original,biomeMask:2048},{...original,biomeMask:4294967295},
  {...original,seed:''},{...original,seed:'x'.repeat(129)}];
 for(const row of failures)expect(generatedTerrainTraits(row,content)).toBeNull();
 expect(generatedTerrainTraits(original,{...content,chunks:[]})).toBeNull();
 expect(generatedTerrainTraits(original,null)).toBeNull();
});

test('invalid archived IDs cannot poison correct canonical first-2km lookup or become search hits',async()=>{
 const {ShopView}=await import('../../src/ui/Views.js');
 const proto=ShopView.prototype,correct=e('GAP-BASE');
 const bad={...correct,key:'FRAUD:NOT_CANONICAL'};
 const ui={alive:true,archivePage:true,archiveQuery:'#gap',archiveTraitEpoch:0,
  archiveTraits:null,archiveSelected:null,archivePageIndex:0,
  archives:[bad,correct,{...correct}],archiveNotice:'',
  scene:{registry:{get:()=>content}},_build:jest.fn()};
 await proto._scanArchiveTraits.call(ui);
 expect([...ui.archiveTraits.keys()]).toEqual([correct.key]);
 expect(searchArchiveCourses(ui.archives,'#gap',{terrainTraits:ui.archiveTraits})).toEqual([correct]);
 expect(ui.archiveNotice).toContain('GENERATED GEOMETRY');
});

test('input queries are explicit case-insensitive read-only modes, not inferred gameplay from a seed substring',()=>{
 for(const q of ['#gap','#biggap','#hazard','#busy','#clear','#launch','#trick',
  '#biome:space-mountain','#hazard:packetspike'])expect(isTerrainTraitQuery(q)).toBe(true);
 for(const q of ['#fav','#favorites','#foo','#hazard:','gap','@7',null])
  expect(isTerrainTraitQuery(q)).toBe(false);
 expect(searchArchiveCourses([e('hazard')],'hazard').length).toBe(1);
 expect(searchArchiveCourses([e('hazard')],'#hazard')).toEqual([]);
});

test('the UI may NOT retain pending scan after query switch, navigation, or replacement (no stale share/delete)',async()=>{
 const {ShopView}=await import('../../src/ui/Views.js');
 const proto=ShopView.prototype;
 const entry=e('GAP-BASE');
 const ui={alive:true,archivePage:true,archiveBusy:false,archiveQuery:'#gap',
  archiveTraitEpoch:0,archiveTraits:null,archiveSelected:null,archivePageIndex:0,
  archives:[entry],archiveNotice:'',scene:{registry:{get:()=>content}},_build:jest.fn()};
 const promise=proto._scanArchiveTraits.call(ui);
 // Invalidate prior epoch before the awaited per-course event-loop yield.
 ui.archiveTraitEpoch++;
 await promise;
 expect(ui.archiveTraits).toBeNull();
 expect(ui.archiveSelected).toBeNull();
 expect(ui._build).toHaveBeenCalledTimes(1);
 ui.archiveQuery='#gap';
 await proto._scanArchiveTraits.call(ui);
 expect(ui.archiveTraits.get(entry.key).tags).toContain('#gap');
 expect(ui.archiveNotice).toContain('GENERATED GEOMETRY');
 expect(ui._build).toHaveBeenCalledTimes(3);
 const old=ui.archiveTraits;ui.archivePage=false;ui.archiveTraitEpoch++;
 expect(old.get(entry.key).windowM).toBe(2000);
});
