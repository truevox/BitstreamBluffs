/** #75 test-only observer, hooks the existing RunScene update entrypoint.
 * Deliberately separate from qa-real-physics-runner.mjs: that file's precise
 * historical source hash is part of the frozen #516 training evidence.
 * No alternative physics, no gameplay imports or production monkey-patching.
 */
import {runPhysicsEpisode} from '../lab/qa-real-physics-runner.mjs';
import {RunScene} from '../../src/scenes/RunScene.js';

export function captureTitlePhysicsReel(spec){
 const original=RunScene.prototype.update;
 const frames=[];
 let scene=null;
 try{
  RunScene.prototype.update=function(...args){
   const before=this.simClock?.tick??-1;
   const result=original.apply(this,args);
   scene=this;
   const tick=this.simClock?.tick;
   if(Number.isSafeInteger(tick)&&tick>before&&tick>0&&tick%4===0){
    const b=this.sled.body;
    const ground=this.terrain.heightAt(b.position.x);
    if(![ground,b.position.y,b.angle].every(Number.isFinite))
     throw Error('Invalid physics-attract trace');
    const q=x=>Math.round(x*1000)/1000;
    frames.push([tick,q(ground-b.position.y),q(b.angle)]);
   }
   return result;
  };
  const report=runPhysicsEpisode(spec);
  if(!scene?.ghostRecorder)throw Error('No genuine RunScene GhostRecorder');
  return {...report,attract:{frames,
   inputs:scene.ghostRecorder.inputs.map(x=>[...x]),
   recorderCheckpoints:scene.ghostRecorder.checkpoints.map(x=>[...x])}};
 }finally{
  RunScene.prototype.update=original;
 }
}
window.__titlePhysicsQa={capture:captureTitlePhysicsReel};
