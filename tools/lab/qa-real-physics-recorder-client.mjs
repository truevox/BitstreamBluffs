import {
  runPhysicsEpisodeWithTerminalReceipt,
  replayPhysicsEpisodeFromTape,
} from './qa-real-physics-recorder-observer.mjs';

window.__realPhysicsRecorderQa = {
  run: runPhysicsEpisodeWithTerminalReceipt,
  replay: replayPhysicsEpisodeFromTape,
  spawn: () => new Worker(new URL('./qa-real-physics-recorder-worker.mjs', import.meta.url), { type: 'module' }),
};
