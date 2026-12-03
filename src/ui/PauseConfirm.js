/**
 * OWNER: UI engineer.
 * Player-facing copy for the Pause RESTART / QUIT TO TITLE confirm (#635 P3). Pure strings, no Phaser. The safe choice
 * (CANCEL) is always the second button and the initial focus; the first button names the action. An Official Daily gets
 * stronger wording and the destructive colour: that attempt cannot be taken back.
 */
import { hintRow } from './HintGrammar.js';

/** The Pause menu hint row (also restored when the confirm closes). */
export const PAUSE_HINT = hintRow([{ keys: ['ESC', 'B'], label: 'RESUME' }, { keys: ['↑↓'], label: 'SELECT' }, { keys: ['ENTER', 'SPACE', 'A'], label: 'CONFIRM' }]);
/** The compact phone Pause has two columns, so left / right move too. */
export const PAUSE_HINT_COMPACT = hintRow([{ keys: ['ESC', 'B'], label: 'RESUME' }, { keys: ['↑↓←→'], label: 'SELECT' }, { keys: ['ENTER', 'SPACE', 'A'], label: 'CONFIRM' }]);
/** The hint row while the confirm is open: Esc / pad B cancels, left and right choose. */
export const PAUSE_CONFIRM_HINT = hintRow([{ keys: ['ESC', 'B'], label: 'CANCEL' }, { keys: ['←→'], label: 'CHOOSE' }, { keys: ['ENTER', 'SPACE', 'A'], label: 'CONFIRM' }]);

/**
 * @param {{kind:'restart'|'quit', official?:boolean, practice?:boolean}} o
 *   official = this run is the Official Daily; practice = Gym / guest ghost / takeover (never ranked, never saved)
 * @returns {{title:string, body:string, confirmLabel:string, confirmColor:string, color:string, cancelLabel:string}}
 */
export function pauseConfirmCopy({ kind, official = false, practice = false } = {}) {
  const restart = kind === 'restart';
  const confirmLabel = restart ? 'RESTART' : 'QUIT';
  const cancelLabel = 'CANCEL';
  if (official) {
    return {
      title: 'GIVE UP DAILY ATTEMPT?',
      body: `THIS IS AN OFFICIAL DAILY RUN. ${restart ? 'RESTARTING' : 'QUITTING'} LOSES THIS ATTEMPT AND ITS SCORE FOR GOOD.`,
      confirmLabel, confirmColor: 'danger', color: 'danger', cancelLabel,
    };
  }
  if (practice) {
    return {
      title: restart ? 'RESTART PRACTICE?' : 'END PRACTICE?',
      body: restart ? 'THIS ATTEMPT ENDS NOW AND A NEW ONE STARTS. PRACTICE IS NEVER RANKED.' : 'THIS ATTEMPT ENDS NOW. PRACTICE IS NEVER RANKED.',
      confirmLabel, confirmColor: restart ? 'amber' : 'magenta', color: restart ? 'amber' : 'magenta', cancelLabel,
    };
  }
  return {
    title: restart ? 'RESTART RUN?' : 'QUIT TO TITLE?',
    body: restart ? 'THIS RUN ENDS NOW AND IS NOT SAVED. A NEW RUN STARTS ON THE SAME SEED.' : 'THIS RUN ENDS NOW AND IS NOT SAVED. YOU GO BACK TO THE TITLE SCREEN.',
    confirmLabel, confirmColor: restart ? 'amber' : 'magenta', color: restart ? 'amber' : 'magenta', cancelLabel,
  };
}
