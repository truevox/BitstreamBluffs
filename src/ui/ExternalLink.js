/** Opens Maxi's soundtrack playlist in a separate browser tab. On the web this
 * is an ordinary popup; in the desktop shell the window-open handler refuses
 * the window and hands this exact URL to the system browser instead. Never
 * touches settings or playback; a blocked popup is a harmless no-op.
 * UI-only: deliberately NOT in src/constants.js (the simulation ruleset registry).
 */

/** Maxi's launch soundtrack playlist (owner's own YouTube channel). The ONLY
 * external URL the desktop shell will hand to the system browser; mirrored and
 * pinned equal in desktop/externalLinks.cjs. */
export const MAXI_SOUNDTRACK_URL = 'https://www.youtube.com/playlist?list=PLKp-4GRgvkqk';

export function openMaxiSoundtrack(win=typeof window!=='undefined'?window:undefined){
 try{
  if(typeof win?.open!=='function')return false;
  win.open(MAXI_SOUNDTRACK_URL,'_blank','noopener,noreferrer');
  return true;
 }catch{return false;}
}
