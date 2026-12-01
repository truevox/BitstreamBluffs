'use strict';
/** The ONLY external URL the desktop shell will ever hand to the system
 * browser: Maxi's launch soundtrack playlist on the owner's YouTube channel.
 * Mirrored from src/ui/ExternalLink.js MAXI_SOUNDTRACK_URL (pinned equal by
 * desktop/tests/externalLinks.test.cjs). No Electron window is ever opened:
 * every request is denied, and only an exact allow-listed URL is passed to
 * shell.openExternal. Navigation of the game window stays blocked elsewhere.
 */
const MAXI_SOUNDTRACK_URL='https://www.youtube.com/playlist?list=PLKp-4GRgvkqk';
const ALLOWED=Object.freeze([MAXI_SOUNDTRACK_URL]);

function allowedExternal(url){
  if(typeof url!=='string'||url.length>256)return null;
  let parsed;
  try{parsed=new URL(url);}catch{return null;}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.port||parsed.hash)return null;
  // Exact match on the normalised form AND the raw input: no case, encoding or extra-parameter tricks.
  return ALLOWED.includes(parsed.href)&&parsed.href===url?parsed.href:null;
}
function createWindowOpenHandler(openExternal){
  return ({url}={})=>{
    const target=allowedExternal(url);
    if(target){try{Promise.resolve(openExternal(target)).catch(()=>{});}catch{}}
    return {action:'deny'};
  };
}
module.exports={MAXI_SOUNDTRACK_URL,ALLOWED,allowedExternal,createWindowOpenHandler};
