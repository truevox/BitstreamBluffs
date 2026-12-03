/** P0 #454 disposable developer-only visual champion inspection.
 * Two LIVE Phaser-rendered RunScene instances on a disposable loopback origin.
 * Absolutely no game-source changes, player saves, reward or Verified authority.
 * The independent heldout measurements are immutable witnesses, never fitness.
 */
import {REG,PIXELS_PER_METER} from '../../../src/constants.js';
import {EVT} from '../../../src/events.js';
import {withQaDailyRule} from '../qa-real-physics-clock.mjs';
import {makeLinearPadProvider,checkedWeights} from './linear27-controller.mjs';
import evidence from '../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json';

const el=id=>document.getElementById(id);
const UNIT='m',DT=1000/120,MAX_TICKS=1200;
const heldout=evidence.holdoutSeeds;
const expectedSeed=seed=>{
 const idx=heldout.indexOf(seed);
 if(idx<0)throw TypeError('Unrecognized evaluated course');
 return [evidence.heldoutBaseline.runs[idx],evidence.heldoutChampion.runs[idx]];
};
if(!Array.isArray(heldout)||heldout.length!==30||evidence.simRevision!==9||
 evidence.qaRuleDateUTC!=='2026-11-29'||evidence.options.ticks!==MAX_TICKS||
 evidence.evaluation.verdict!=='heldout-gain-observed')
 throw Error('Phase 0 evidence is missing, wrong revision or not this viewer contract');
const immutableChampion=checkedWeights(evidence.frozenChampion);
const firstGen=evidence.history[0];
const immutableGen1=checkedWeights(firstGen.candidates[firstGen.winnerIndex].weights);
const observed={baseline:null,champion:null};
const lanes=['baseline','champion'].map((id,index)=>({id,index,frame:el(id),scene:null,game:null,provider:null,
 pad:null,done:false,inputs:{push:0,hop:0,tilt:0},expected:null,tick:0,failed:null}));
let active=false,ready=false,token=0,seed=heldout[2],compareMode='baseline';

function inputLabel(p){return [p?.push?'PUSH':'COAST',p?.pressed?.hop?'HOP':'—',
 p?.tilt>0?'TILT RIGHT':p?.tilt<0?'TILT LEFT':'LEVEL'];}
function renderStatus(lane){
 const s=lane.scene;
 if(!s){el('status-'+lane.id).textContent=lane.failed??'RunScene loading';return;}
 const observedDistance=Number(s.score?.distanceM??0),e=lane.expected;
 const finished=lane.done||s.crashed||s.simClock.tick>=MAX_TICKS;
 let integrity='LIVE — no final verification';
 if(finished){
  if(e){
   const err=Math.abs(observedDistance-e.distance),sameCrash=!!s.crashed===!!e.crashed;
   // Unchanged archived experiment witness: a mismatch is never hidden.
   integrity=err<=1&&sameCrash?'MATCH (distance/crash)':'MISMATCH — NOT experiment-equivalent';
  }else integrity='UNBENCHMARKED GEN 1 — no original independent held-out witness';
 }
 const inputs=inputLabel(lane.pad);
 el('input-'+lane.id).textContent='Inputs: '+inputs.join('   ·   ');
 const expectedLabel=e?`Expected ${e.distance.toFixed(2)} m`:'No archived Gen 1 held-out distance';
 el('status-'+lane.id).textContent=`Tick ${s.simClock.tick}/${MAX_TICKS} · Distance ${observedDistance.toFixed(2)} ${UNIT} · ${expectedLabel} · ${s.crashed?'CRASHED':'riding'}\n${integrity}`;
 el('status-'+lane.id).className='status '+(integrity.startsWith('MISMATCH')?'danger':finished?'active':'');
 lane.tick=s.simClock.tick;
 return {tick:lane.tick,distance:observedDistance,crashed:!!s.crashed,integrity,
  practice:s.unrankedPractice===true,hasRecorder:!!s.ghostRecorder,
  hasRecord:!!lane.game.registry.get(REG.LAST_RECORD),actualWebGL:!!lane.game.renderer?.gl};
}
function summary(){
 const reports=lanes.map(renderStatus);
 const allFinished=lanes.every(l=>l.done||l.scene?.crashed||l.scene?.simClock.tick>=MAX_TICKS);
 const difference=reports.every(r=>r)?(reports[1].distance-reports[0].distance):null;
 const integrity=reports.every(r=>r&&r.integrity.startsWith('MATCH'))?'both verified':
  reports.some(r=>r&&r.integrity.startsWith('MISMATCH'))?'replay mismatch':
  reports.some(r=>r&&r.integrity.startsWith('UNBENCHMARKED'))?'first-generation comparison; not independently witnessed':'unverified';
 el('summary').textContent=difference===null?'Preparing real RunScene…':
  `Observed delta ${difference>=0?'+':''}${difference.toFixed(2)} m · ${integrity}`;
 if(allFinished){active=false;el('play').textContent='Play';}
 return {ready,allFinished,active,seed,compareMode,lanes:reports,integrity};
}
async function until(promiseCondition,timeoutMs=30000){
 const begin=performance.now();
 while(!promiseCondition()){
  if(performance.now()-begin>timeoutMs)throw Error('Renderable Phaser game did not boot');
  await new Promise(res=>setTimeout(res,70));
 }
}
function neutralPad(tick){return {push:tick<300,tilt:0,variableHop:true,noAutoNudge:true,
 pressed:{hop:tick===101||tick===301}};}
function setup(lane){
 const w=lane.frame.contentWindow,game=w.__bbGame;
 // Initial boot waits for TitleScene; a restart must NOT require TitleScene
 // to remain active after the first actual RunScene is launched.
 if(!game?.scene?.getScene?.('RunScene'))throw Error('Game not ready');
 game.loop.stop();
 for(const id of ['RunScene','UIScene','PauseScene','GameOverScene','TitleScene']){
  try{game.scene.stop(id);}catch{}
 }
 // Isolated ephemeral browser context is mandatory for this tool: never use
 // this route on a real logged-in / player browser session.
 const audio=game.registry.get(REG.AUDIO);
 if(audio)for(const key of ['playSfx','glitch','setSpeed','setIntensity','startMusic',
  'stopMusic','duckMusic','unlock','_updateIntensity','_sfx']){
  try{audio[key]=()=>{};}catch{}
 }
 game.registry.set(REG.AUDIO,null);
 game.registry.set(REG.SEED,seed);
 game.registry.set(REG.BIOME_MASK,0);
 game.registry.set(REG.PROFILE,{level:1,boosts:{},unlocked:{boosts:{}},upgrades:{}});
 // pauseOnBlur:false (#635 P3 auto-pause): this viewer steps the games itself, and the two frames cannot both hold focus, so
 // a blur auto-pause (a presentation pause through the normal PauseScene) would freeze one lane at tick 0 mid-comparison.
 game.registry.set(REG.SETTINGS,{controlLayout:'tricksRight',pauseOnBlur:false});
 game.registry.set(REG.DAILY_OFFICIAL,false);
 // Existing production untrusted-guest fail-closed path. It consumes the
 // marker at create() and makes this run UNRANKED before ANY physics tick,
 // with no guest tape to accept as playback or ranked evidence.
 game.registry.set(REG.GUEST_PRACTICE,{kind:'lab-dev-only-no-tape-no-authority'});
 game.registry.remove(REG.GHOST_REPLAY);
 game.registry.remove(REG.TAKEOVER);
 game.registry.set(REG.LAST_RECORD,null);
 game.events.once(EVT.RUN_START,()=>{
  lane.scene=game.scene.getScene('RunScene');
  if(!lane.scene.unrankedPractice||!lane.scene.guestPractice||
   lane.scene.ghostRecorder||lane.scene.tapePlayer)
   throw Error('Dev viewer must be unranked, nonrecording, nonreplay before tick zero');
  if(lane.scene.dailyRuleId!=='featherweight')
   throw Error('Viewer pinned Daily rule did not apply during real scene creation');
  lane.scene.inputRouter={poll:()=>lane.pad,setEnabled(){}};
  game.scene.stop('UIScene');
 });
 lane.scene=null;lane.done=false;lane.failed=null;lane.tick=0;lane.pad=neutralPad(1);
 lane.game=game;
 lane.provider=lane.index===0?(compareMode==='gen1'?makeLinearPadProvider(immutableGen1):
  (_s,tick)=>neutralPad(tick)):makeLinearPadProvider(immutableChampion);
 lane.expected=lane.index===0&&compareMode==='gen1'?null:expectedSeed(seed)[lane.index];
 withQaDailyRule(evidence.qaRuleDateUTC,()=>{
  game.scene.start('RunScene');
  // Some Phaser boot paths queue the scene. Pin only the creation boundary,
  // process it at ZERO elapsed physics ms, restore original Daily afterwards.
  for(let i=0;i<6&&!lane.scene;i++)game.headlessStep(i*DT,0);
 });
 if(!lane.scene||!lane.scene.unrankedPractice)throw Error('No safe unranked RunScene after launch');
}
async function reset(nextSeed=seed){
 active=false;ready=false;token++;
 if(!heldout.includes(nextSeed))throw Error('Unknown seed');
 const desired=el('compare').value;
 if(!['baseline','gen1'].includes(desired))throw Error('Unknown comparison policy');
 seed=nextSeed;compareMode=desired;
 el('reference-title').textContent=compareMode==='gen1'?'Generation 1 — selected first policy':
  'Baseline — fixed scripted controls';
 el('reference-description').textContent=compareMode==='gen1'?
  'First population winner, then frozen — never trained on this course':
  'Not learned; fixed Push/Hop QA script, NOT hands-off';
 for(const lane of lanes)setup(lane);
 ready=true;summary();
 for(const id of ['restart','play','step'])el(id).disabled=false;
 el('play').textContent='Play';
}
/** Source-framebuffer digest in the active Chromium WebGL renderer.
 * Only a visual QA diagnostic. This does not alter simulation state.
 */
function framebufferWitness(id){
 const lane=lanes.find(l=>l.id===id);
 if(!lane?.game?.renderer?.gl)throw Error('Real Phaser WebGL unavailable');
 const gl=lane.game.renderer.gl,c=lane.game.canvas;
 const pixels=new Uint8Array(c.width*c.height*4);
 gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
 let hash=2166136261,nonzero=0;const colors=new Set();
 for(let i=0;i<pixels.length;i+=4){
  if(pixels[i]||pixels[i+1]||pixels[i+2])nonzero++;
  if(i%160===0)colors.add(`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`);
  for(let k=0;k<4;k++){hash^=pixels[i+k];hash=Math.imul(hash,16777619);}
 }
 return {hash:(hash>>>0).toString(16),nonzero,distinctSampledColors:colors.size};
}
function tickOnce(){
 for(const lane of lanes){
  const scene=lane.scene;
  if(!scene||lane.done||scene.crashed||scene.simClock.tick>=MAX_TICKS){lane.done=true;continue;}
  const before=scene.simClock.tick;
  lane.pad=lane.provider(scene,before+1);
  // Source physics tick and renderer both Phaser-native; no second engine.
  lane.game.step((before+1)*DT,DT);
  if(scene.simClock.tick<=before){lane.failed='Simulation failed to advance';lane.done=true;}
  if(scene.crashed||scene.simClock.tick>=MAX_TICKS)lane.done=true;
 }
 return summary();
}
function tickBatch(count=4){
 if(!ready)throw Error('Viewer not ready');
 if(!Number.isInteger(count)||count<1||count>16)throw Error('Invalid bounded replay tick count');
 let result;
 for(let i=0;i<count&&!lanes.every(l=>l.done);i++)result=tickOnce();
 return result??summary();
}
function loop(myToken){
 if(!active||myToken!==token)return;
 try{
  tickBatch(2); // 120 Hz source, up to 120 Hz wall-clock if rAF is 60 Hz
  if(!lanes.every(l=>l.done))requestAnimationFrame(()=>loop(myToken));
  else active=false;
 }catch(error){active=false;el('summary').textContent='VIEWER ERROR: '+error.message;}
}
el('play').onclick=()=>{
 if(!ready)return;
 if(active){active=false;token++;el('play').textContent='Play';return;}
 if(lanes.every(l=>l.done))return;
 active=true;const next=++token;el('play').textContent='Pause';requestAnimationFrame(()=>loop(next));
};
el('step').onclick=()=>{active=false;token++;el('play').textContent='Play';tickBatch(4);};
el('restart').onclick=()=>reset(el('seed').value).catch(e=>{el('summary').textContent=e.message;});
for(const s of heldout){
 const option=document.createElement('option');option.value=s;option.textContent=s.slice(-10);
 el('seed').append(option);
}
el('seed').value=seed;
// Browser automation can trigger bounded inspection frames and query evidence.
// Not a public API, no model/training/save/Verified operations.
window.__devChampionViewer=Object.freeze({step:tickBatch,reset,state:summary,
 seedList:()=>[...heldout],expected:expectedSeed,framebufferWitness});
try{
 await Promise.all(lanes.map(async lane=>until(()=>lane.frame.contentWindow?.__bbGame?.scene?.isActive?.('TitleScene'))));
 await reset(seed);
}catch(error){el('summary').textContent='VIEWER BOOT FAILURE: '+error.message;}
