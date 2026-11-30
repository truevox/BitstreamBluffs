/**
 * #84: explicitly USER-ASSIGNED seed descriptions. These are NOT readings of
 * hazards, jumps, tricks or fairness; nobody may treat them as verified data.
 * Separate localStorage from GhostLibrary, RunRecord and canonical GhostTape.
 * One value per exact courseKey(seed, biomeMask); no alternate seed identity.
 */
import {courseKey} from './GhostTape.js';

export const COURSE_USER_TRAITS=Object.freeze(['jumps','danger','safe','tricks','gates']);
export const COURSE_TAG_PREFIX='bb-course-user-tag-v1/';
const accepted=new Set(COURSE_USER_TRAITS);

/** No generated/ambiguous course identifiers: require exact canonical encoding. */
export function validCourseTraitKey(key){
  if(typeof key!=='string'||key.length<10||key.length>512)return false;
  const at=key.lastIndexOf('|');
  if(at<=0||!/^[0-9a-f]{8}$/.test(key.slice(at+1)))return false;
  const seed=key.slice(0,at);
  return courseKey(seed,parseInt(key.slice(at+1),16))===key;
}
const nameFor=key=>COURSE_TAG_PREFIX+encodeURIComponent(key);

export function readCourseUserTrait(storage,key){
  if(!validCourseTraitKey(key))return null;
  try{
    const v=storage?.getItem?.(nameFor(key));
    return accepted.has(v)?v:null;
  }catch{return null;}
}

/** An explicit user choice, never a game inference. Returns false on denied/failed persistence. */
export function writeCourseUserTrait(storage,key,value){
  if(!validCourseTraitKey(key)||value!==null&&!accepted.has(value))return false;
  try{
    if(!storage||typeof storage.getItem!=='function')return false;
    if(value===null){storage.removeItem(nameFor(key));return storage.getItem(nameFor(key))===null;}
    storage.setItem(nameFor(key),value);
    return storage.getItem(nameFor(key))===value;
  }catch{return false;}
}

/** One deliberate menu action rotates the current label; after last, remove it. */
export function nextCourseUserTrait(value){
  const at=COURSE_USER_TRAITS.indexOf(value);
  return at===COURSE_USER_TRAITS.length-1?null:COURSE_USER_TRAITS[at+1];
}

/** Source-derived BIOME MASK VARIETY, not proof which terrain was visited. */
export function biomeMaskBitCount(mask){
  if(!Number.isSafeInteger(mask)||mask<0||mask>0xffffffff)return null;
  let bits=mask>>>0,n=0;
  while(bits){bits&=bits-1;n++;}
  return n;
}
