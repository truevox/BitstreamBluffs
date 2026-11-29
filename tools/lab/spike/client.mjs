/** Developer-only real RunScene, never imported by actual game/PWA. */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {checkSpikePlan,createRealSpikeRunner,trainLinearSpike} from './train-linear.mjs';
window.__bsbDisposablePhaseZeroSpike={async train(plan){
 return trainLinearSpike(checkSpikePlan(plan),createRealSpikeRunner(runPhysicsEpisode));
}};
import {createSpikeController} from './observe-linear.mjs';
window.__bsbDisposablePhaseZeroSpike.compareRenderParity=({seed,policy,ticks=1200})=>{
 const make=stubRender=>runPhysicsEpisode({seed,policy:'spike',ticks,stubRender,
  experimentalPad:createSpikeController(policy,{cadenceTicks:8})});
 return {rendered:make(false),renderless:make(true)};
};
