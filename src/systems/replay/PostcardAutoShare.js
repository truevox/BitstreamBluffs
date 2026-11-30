/** #74: a single local UI intent to PREPARE, not publish, a playable postcard.
 * Only the independently validated original takeover descriptor may consume it.
 * Never retained in saves/tapes/URLs and never confers score or ranked authority.
 */
export const POSTCARD_AUTO_SHARE_KEY='postcardAutoShareIntent';

/** Arm only from a deliberately chosen, valid original last-run descriptor. */
export function armPostcardOnReady(registry,descriptor){
  if(!descriptor||descriptor.kind!=='bb-takeover'||descriptor.source!=='last-run'||
    !Number.isSafeInteger(descriptor.tick)||descriptor.tick<1||
    typeof descriptor.parentDigest!=='string'||typeof descriptor.tape?.runId!=='string')return false;
  registry.set(POSTCARD_AUTO_SHARE_KEY,Object.freeze({
    runId:descriptor.tape.runId,tick:descriptor.tick,parentDigest:descriptor.parentDigest,
  }));
  return true;
}

/** RunScene consumes the key on every start, *before* constructing a sim.
 * A stale intent cannot make a different/guest/postcard/retry run open a view.
 */
export function consumePostcardOnReady(registry,descriptor){
  let intent;
  try{intent=registry.get(POSTCARD_AUTO_SHARE_KEY);}finally{registry.remove(POSTCARD_AUTO_SHARE_KEY);}
  return !!(intent&&descriptor&&descriptor.kind==='bb-takeover'&&
    descriptor.source==='last-run'&&typeof intent.runId==='string'&&
    descriptor.tape?.runId===intent.runId&&
    Number.isSafeInteger(intent.tick)&&intent.tick===descriptor.tick&&
    typeof intent.parentDigest==='string'&&intent.parentDigest===descriptor.parentDigest);
}
