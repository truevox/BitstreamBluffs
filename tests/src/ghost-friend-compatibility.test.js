/** #81: friend/local comparisons require equal real physics loadout, not just
 * identical seed/version. This display policy never authenticates a player,
 * grants ranking, or stores an imported GhostTape. */
import { sameGuestCourse, sameGuestLoadout, guestLocalComparison,
  comparableLocalGhost } from '../../src/ui/GhostLinkView.js';

const guest=()=>({seed:'friend@7',biomeMask:7,simRevision:9,
 mode:'normal',dailyRuleId:null,dailyRuleSource:'seed-date',
 syncLevel:5,boosts:['shield','headStart'],upgradeRanks:{speed:2,airBrake:1},
 magnetsDrop:true,kodiaksOn:true,kodiakPackMode:'mixed',kodiakVersion:3,runId:'guest-id'});
const row=(t,role)=>({roles:[role],tape:t});

const clear=()=>guest();

describe('#81 friend-vs-local comparison (not gameplay or score authority)',()=>{
 test('identical course and exact loadout matches; order of boost list/object fields does not change physics identity',()=>{
  const g=guest(),l={...g,boosts:['headStart','shield'],upgradeRanks:{airBrake:1,speed:2}};
  expect(sameGuestCourse(g,l)).toBe(true);
  expect(sameGuestLoadout(g,l)).toBe(true);
  expect(guestLocalComparison(g,[row(l,'best')])).toEqual({compatible:true,reason:null});
  expect(comparableLocalGhost(g,[row(l,'best')])).toMatchObject({role:'BEST'});
 });
 test.each([
  ['sync level',{syncLevel:6}],
  ['boost choice',{boosts:['shield']}],
  ['upgrade ranks',{upgradeRanks:{speed:3,airBrake:1}}],
  ['magnets',{magnetsDrop:false}],
  ['Kodiaks disabled',{kodiaksOn:false}],
  ['Kodiak pack mode',{kodiakPackMode:'same'}],
  ['Kodiak rules version',{kodiakVersion:2}],
  ['missing sync',{syncLevel:undefined}],
  ['missing boosts',{boosts:undefined}],
  ['missing ranks',{upgradeRanks:undefined}],
  ['invalid rank',{upgradeRanks:{speed:'2'}}],
  ['malicious rank shape',{upgradeRanks:[]}],
  ['missing magnets',{magnetsDrop:undefined}],
  ['missing Kodiaks',{kodiaksOn:undefined}],
 ])('same course but different or unsupported %s refuses false visual gap, not entire guest practice',(_why,change)=>{
  const g=guest(),l={...g,...change};
  expect(sameGuestCourse(g,l)).toBe(true);
  expect(sameGuestLoadout(g,l)).toBe(false);
  expect(guestLocalComparison(g,[row(l,'best')])).toEqual({compatible:false,reason:'loadout'});
  expect(comparableLocalGhost(g,[row(l,'best')])).toBeNull();
 });
 test('mismatched seed, mask, simRevision, Daily/normal or source rules refuses direct friend gap',()=>{
  const g=guest();
  for(const change of [{seed:'other'}, {biomeMask:3}, {simRevision:8},
   {mode:'daily'},{dailyRuleId:'other'}, {dailyRuleSource:'rotation'}]){
   const l={...g,...change};
   expect(sameGuestCourse(g,l)).toBe(false);
   expect(guestLocalComparison(g,[row(l,'best')])).toEqual({compatible:false,reason:'course-or-rules'});
   expect(comparableLocalGhost(g,[row(l,'best')])).toBeNull();
  }
 });
 test('BEST/LATEST/FAVORITE choice never silently substitutes an incompatible best; no ghost chosen if no equal loadout',()=>{
  const g=guest(),wrong={...g,syncLevel:8},good={...g,runId:'fav-local'};
  expect(comparableLocalGhost(g,[row(wrong,'best'),row(wrong,'latest'),row(good,'fav2')]))
   .toMatchObject({role:'FAVORITE',tape:{runId:'fav-local'}});
  expect(comparableLocalGhost(g,[row(wrong,'best'),row(wrong,'latest')])).toBeNull();
  expect(guestLocalComparison(g,[])).toEqual({compatible:false,reason:'no-local'});
 });
 test('Kodiak pack mode is irrelevant when Kodiaks disabled in both tapes',()=>{
  const g={...guest(),kodiaksOn:false};
  const l={...g,kodiakPackMode:'same',kodiakVersion:undefined};
  expect(sameGuestLoadout(g,l)).toBe(true);
 });
 test('no mutation of imported source or caller local data',()=>{
  const g=guest(),local=clear(),b=JSON.stringify([g,local]);
  sameGuestLoadout(g,local);
  comparableLocalGhost(g,[row(local,'best')]);
  expect(JSON.stringify([g,local])).toBe(b);
 });
});
