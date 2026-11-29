import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {makeLinearPadProvider} from './linear27-controller.mjs';
window.__labPhase0=(seed,weights,ticks)=>runPhysicsEpisode({seed,ticks,
 policy:'neutral',experimentalPad:makeLinearPadProvider(weights),dailyRuleUtcDate:'2026-11-29',stubRender:true});
window.__labBaseline=(seed,ticks)=>runPhysicsEpisode({seed,ticks,policy:'neutral',dailyRuleUtcDate:'2026-11-29',stubRender:true});
