/** #79: player browsing/access to saved tapes and strictly recorded input cues. */
import { TextEncoder, TextDecoder } from 'node:util';
import { jest } from '@jest/globals';
import { encodePad } from '../../src/systems/ghost/GhostTape.js';
import { MAX_STRIP_CUES, openDownhillRunTrace, readDownhillInputCues } from '../../src/systems/downhill-run-strip.js';
import { listLocalRunStrips, openLocalRunStrip } from '../../src/systems/downhill-run-strip-local.js';

globalThis.TextEncoder ??= TextEncoder;
globalThis.TextDecoder ??= TextDecoder;
const poses=[[100,300,0],[180,330,0],[260,320,0],[370,380,0]];
const edge = name => encodePad({pressed:{[name]:true}})[0];
const tape = (extras={}) => ({format:'bb-ghost-tape',version:1,simTickHz:120,
  trace:Buffer.from(new Float32Array(poses.flat()).buffer).toString('base64'),
  ...extras});
const course = (key,runId)=>({key,latest:runId,best:runId,favorites:[null,null,null]});

describe('Run Strip player-access input events (not inferred world events)',()=>{
 test('exact recorded hop, parachute and airbrake presses annotate the nearest pose, never assert successful tricks',()=>{
  const opened=openDownhillRunTrace(JSON.stringify(tape({
   inputs:[[4,edge('hop'),0],[5,edge('parachute'),0],[4,edge('airBrake'),0]],
   endTick:17,cause:'hazard',seed:'private-seed',score:937788,runId:'secret',
  })));
  expect(opened.cuesAvailable).toBe(true);
  expect(opened.inputCues()).toEqual([
   {tick:4,sample:0,type:'HOP INPUT'},
   {tick:9,sample:1,type:'PARACHUTE INPUT'},
   {tick:13,sample:2,type:'AIRBRAKE INPUT'},
   {tick:17,sample:3,type:'TAPE END (REPORTED)'},
  ]);
  const svg=opened.render();
  expect(svg).toContain('4 recorded input cue(s)');
  expect(svg).toContain('HOP INPUT at tick 4');
  expect(svg).toContain('PARACHUTE INPUT at tick 9');
  expect(svg).toContain('AIRBRAKE INPUT at tick 13');
  expect(svg).toContain('TAPE END (REPORTED) at tick 17');
  expect(svg).not.toMatch(/private-seed|937788|secret|<script|<foreignObject|onload=|<a |href=/);
  expect(opened.render({start:1,end:2})).not.toContain('HOP INPUT at tick 4');
  expect(opened.render({start:1,end:2})).toContain('PARACHUTE INPUT at tick 9');
 });
 test('ignores invalid input ledgers completely without changing valid geometry',()=>{
  for(const inputs of [[[0,edge('hop'),0]],[[3,-1,0]],[[3,edge('hop'),128]],
    [[4,edge('hop'),0],[500,edge('hop'),0]],Array(65537).fill([1,0,0])]){
   const trace=openDownhillRunTrace(JSON.stringify(tape({inputs})));
   expect(trace.count).toBe(poses.length);
   expect(trace.cuesAvailable).toBe(false);
   expect(trace.inputCues()).toEqual([]);
   expect(trace.render()).not.toContain('HOP INPUT at tick');
  }
 });
 test('limits accepted cues and caps overview markers while permitting section zoom',()=>{
  const inputs=Array.from({length:9000},(_,i)=>[1,edge('hop'),0]);
  expect(readDownhillInputCues({inputs},3000)).toBeNull();
  const long=Array.from({length:700},(_,i)=>[i,Math.sin(i/17)*100,0]);
  const events=Array.from({length:200},(_,i)=>[14,edge('hop'),0]);
  const trace=openDownhillRunTrace(JSON.stringify({format:'bb-ghost-tape',version:1,simTickHz:120,
   trace:Buffer.from(new Float32Array(long.flat()).buffer).toString('base64'),inputs:events}));
  expect(trace.inputCues()).toHaveLength(200);
  const svg=trace.render();
  expect(svg).toContain('200 recorded input cue(s); 24 approximate markers shown');
  expect((svg.match(/marker at nearest recorded pose/g)||[])).toHaveLength(24);
  expect(svg.length).toBeLessThan(48*1024);
  expect(MAX_STRIP_CUES).toBeGreaterThan(200);
 });
 test('enumerates one role handle per saved tape, no private metadata or writes',async()=>{
  const c1=course('PRIVATE-SEED|00000000','t1');
  c1.favorites[0]='t2';
  const c2=course('PRIVATE-OTHER|00000000','t3');
  const library={
   listArchiveCourses:jest.fn().mockResolvedValue([c1,c2]),
   getTape:jest.fn().mockResolvedValue(null),
  };
  const list=await listLocalRunStrips(library);
  expect(list).toEqual([
   {runId:'t1',label:'Saved course 1 · BEST + LATEST'},
   {runId:'t2',label:'Saved course 1 · FAVORITE A'},
   {runId:'t3',label:'Saved course 2 · BEST + LATEST'},
  ]);
  expect(JSON.stringify(list.map(x=>x.label))).not.toMatch(/PRIVATE-SEED|PRIVATE-OTHER/);
  expect(library.getTape).not.toHaveBeenCalled();
 });
 test('reloads membership to prevent displaying a deleted/stale tape',async()=>{
  let courses=[course('test|00000000','r1')];
  const stored=tape({runId:'r1',seed:'hidden-seed',inputs:[[4,edge('hop'),0]],score:8888});
  const library={listArchiveCourses:jest.fn(async()=>courses),
   getTape:jest.fn(async()=>stored)};
  const choice=(await listLocalRunStrips(library))[0];
  courses=[];
  await expect(openLocalRunStrip(library,choice)).rejects.toThrow(/no longer/);
  expect(library.getTape).not.toHaveBeenCalled();
  courses=[course('test|00000000','r1')];
  const opened=await openLocalRunStrip(library,choice);
  expect(opened.count).toBe(4);
  expect(opened.render()).toContain('HOP INPUT');
  expect(opened.render()).not.toMatch(/hidden-seed|8888|r1/);
  expect(library.getTape).toHaveBeenCalledTimes(1);
 });
});
