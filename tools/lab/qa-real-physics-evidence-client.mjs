import {runPhysicsEpisodeWithRecorderEvidence} from './qa-real-physics-evidence-runner.mjs';
window.__realPhysicsEvidenceQa={
 run:runPhysicsEpisodeWithRecorderEvidence,
 spawn:()=>new Worker(new URL('./qa-real-physics-evidence-worker.mjs',import.meta.url),{type:'module'}),
};
