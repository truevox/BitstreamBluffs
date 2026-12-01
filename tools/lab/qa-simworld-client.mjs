import {runSimWorldRealQa} from './qa-simworld-real.mjs';
import {runPhysicsEpisode} from './qa-real-physics-runner.mjs';
import {runRealPhysicsQaBatch} from './qa-real-physics-batch.mjs';
const spawn=()=>new Worker(new URL('./qa-simworld-worker.mjs',import.meta.url),{type:'module'});
window.__simWorldQa={batch:opts=>runRealPhysicsQaBatch({...opts,workerFactory:spawn}),run:runSimWorldRealQa,legacy:runPhysicsEpisode,spawn};
