import {
  runPhysicsEpisodeWithTerminalReceipt,
  replayPhysicsEpisodeFromTape,
} from './qa-real-physics-recorder-observer.mjs';

self.onmessage = (event) => {
  const data = event.data;
  if (!data || !Number.isSafeInteger(data.id)) return;
  try {
    if (data.kind === 'run-terminal-physics-qa') {
      self.postMessage({
        kind: 'terminal-physics-qa-result',
        id: data.id,
        result: runPhysicsEpisodeWithTerminalReceipt(data.spec),
      });
    } else if (data.kind === 'replay-terminal-physics-qa') {
      self.postMessage({
        kind: 'terminal-physics-qa-result',
        id: data.id,
        result: replayPhysicsEpisodeFromTape(data.spec, data.tape),
      });
    }
  } catch (error) {
    self.postMessage({ kind: 'terminal-physics-qa-error', id: data.id, error: String(error?.stack || error) });
  }
};
