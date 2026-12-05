/** P1 #84: reproducible, bounded, read-only GENERATED-GEOMETRY search terms.
 * Exactly the current game TerrainGenerator + installed content; no headless
 * physics, human feasibility, save/persistence, or user-authored claim.
 * A trait is a geometry observation over [0, 2000m), NOT a fairness verdict.
 */
import { TerrainGenerator } from '../TerrainGenerator.js';
import { PIXELS_PER_METER } from '../../constants.js';
import { SIM_REVISION } from '../replay/ruleset.js';
import { courseKey } from './GhostTape.js';

export const TRAIT_WINDOW_M=2000;
export const TRAIT_MAX_CHUNKS=64;
export const TRAIT_BIG_GAP_PX=192;
export const TRAIT_HAZARD_BUSY_COUNT=14;
export const TRAIT_CLEAR_LINE_PX=6000;
export const TERRAIN_TRAIT_QUERIES=Object.freeze(['#gap','#biggap','#hazard','#busy','#clear','#launch','#trick']);
const targetX=TRAIT_WINDOW_M*PIXELS_PER_METER;
const familyId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s);

/** Recognized terrain terms; #fav/#favorites are *stored* role selectors,
 * not generator traits. A bad #foo should produce no matches, never fall
 * back to a deceptive seed substring. */
export function isTerrainTraitQuery(value){
 if(typeof value!=='string')return false;
 const q=value.trim().toLowerCase();
 return TERRAIN_TRAIT_QUERIES.includes(q)||
  /^#(?:hazard|biome):[a-z0-9][a-z0-9_-]{0,63}$/.test(q);
}

/** Strict canonical course identity first. No aliases, 32-bit mask wrapping,
 * imported fake course metadata or alternate revision allowed. */
export function generatedTerrainTraits(entry,content){
 if(!entry||typeof entry.seed!=='string'||!entry.seed||entry.seed.length>128||
  !Number.isSafeInteger(entry.biomeMask)||entry.biomeMask<0||entry.biomeMask>2047||
  entry.key!==courseKey(entry.seed,entry.biomeMask)||
  !content||!Array.isArray(content.chunks)||!content.chunks.length||
  !content.hazards||!content.powerups||!content.terrainMods||!content.biomes)
  return null;
 try{
  const gen=new TerrainGenerator({seed:entry.seed,biomeMask:entry.biomeMask,
   chunkDefs:content.chunks,hazardDefs:content.hazards,powerupDefs:content.powerups,
   modDefs:content.terrainMods,biomeDefs:Object.values(content.biomes)});
  const tags=new Set(),hazardIds=new Set(),biomeIds=new Set();
  let through=0,hazards=0,gaps=0,maxGapPx=0,launches=0,trickCandidateLaunches=0;
  const hazardPositions=[];
  for(let i=0;i<TRAIT_MAX_CHUNKS&&through<targetX;i++){
   const c=gen.getChunk(i);
   if(c.index!==i||!Number.isFinite(c.endX)||c.endX<=through)
    return null;
   through=c.endX;
   // A chunk is generated as a specific biome (or base/bridge), never
   // interpolated into unrecorded named biomes by looking at the biome mask.
   if(c.biome&&familyId(c.biome))biomeIds.add(c.biome.toLowerCase());
   for(const h of c.hazards){
    if(!Number.isFinite(h.x)||h.x<0||!familyId(h.defId))return null;
    if(h.x>=targetX)continue; // final chunk may extend past the sampled 2km
    hazards++;hazardPositions.push(h.x);hazardIds.add(h.defId.toLowerCase());
   }
   for(const g of c.gaps){
    if(!Number.isFinite(g.x0)||!Number.isFinite(g.x1)||g.x0<0||g.x1<=g.x0)
     return null;
    if(g.x0<targetX){gaps++;maxGapPx=Math.max(maxGapPx,Math.min(targetX,g.x1)-g.x0);}
   }
   for(const l of c.launches){
    if(!Number.isFinite(l.x)||!Number.isFinite(l.airS)||
     !(l.landX===null||Number.isFinite(l.landX)))return null;
    if(l.x>=0&&l.x<targetX){
     launches++;
     // A launch with no predicted landing is not a trick playground.
     if(l.airS>=0.9&&Number.isFinite(l.landX)&&l.landX>l.x)
      trickCandidateLaunches++;
    }
   }
  }
  if(through<targetX)return null; // never treat a partial scan as no hazards
  hazardPositions.sort((a,b)=>a-b);
  let prior=0,maxHazardFreePx=0;
  for(const x of [...hazardPositions,targetX]){
   maxHazardFreePx=Math.max(maxHazardFreePx,x-prior);prior=x;
  }
  if(gaps)tags.add('#gap');
  if(maxGapPx>=TRAIT_BIG_GAP_PX)tags.add('#biggap');
  if(hazards)tags.add('#hazard');
  if(hazards>=TRAIT_HAZARD_BUSY_COUNT)tags.add('#busy');
  if(maxHazardFreePx>=TRAIT_CLEAR_LINE_PX)tags.add('#clear');
  if(launches)tags.add('#launch');
  if(trickCandidateLaunches>=2)tags.add('#trick');
  for(const id of [...hazardIds].sort())tags.add('#hazard:'+id);
  for(const id of [...biomeIds].sort())tags.add('#biome:'+id);
  return Object.freeze({key:entry.key,simRevision:SIM_REVISION,windowM:TRAIT_WINDOW_M,
   source:'production-generated-geometry-only',
   tags:Object.freeze([...tags].sort()),
   evidence:Object.freeze({hazards,gaps,maxGapPx,launches,trickCandidateLaunches,
    maxHazardFreePx,biomes:Object.freeze([...biomeIds].sort()),
    hazardIds:Object.freeze([...hazardIds].sort())})});
 }catch{return null;}
}
