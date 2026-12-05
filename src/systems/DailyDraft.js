/**
 * Bitstream Bluffs — OFFICIAL DAILY DRAFT (equal-budget arcade competition).
 *
 * Versioned, independent from the permanent upgrade shop and Data Shard bank.
 * Every pilot may distribute the same 1,200 DRAFT CREDITS among the exact
 * ordinary permanent-upgrade curves, edit the build at will, and retain it
 * between visits. The budget applies to *all ranks combined*; it is not a
 * per-category allowance. Classic Daily remains a zero-upgrade contest.
 *
 * All values are source-defined and deterministic. Raising the budget or
 * revising costs MUST increment DRAFT_RULES_VERSION and change the board's
 * competitive identity, never reinterpret old ranked records.
 */
import {UPGRADE_CATALOG,ECONOMY_UPGRADE_IDS, UPGRADE_PREREQ_RANK,
  nextUpgradePrice, activeUpgradeRanks, treeRanks, upgradePrereq, upgradePrereqMet} from './PermanentUpgrades.js';

// v2 (2026-11-20): the three Shard Magnet upgrades joined the catalogue. A new version is a new board.
// v3 (2026-12-01): AFTERBURNER + FLOW KEEPER join; Draft obeys the base upgrade tree.
export const DRAFT_RULES_VERSION=3;
/**
 * Draft catalogue: every SLED upgrade (rules v3: the twelve sled tracks). Economy tracks (STYLE DIVIDEND) are excluded:
 * Draft builds a sled from free credits, so a free-credit economy rank would mint real shards - an exploit.
 */
export const DRAFT_UPGRADES=UPGRADE_CATALOG.filter(u=>!ECONOMY_UPGRADE_IDS.includes(u.id));
const DRAFT_IDS=DRAFT_UPGRADES.map(u=>u.id);
// Ancestors-first walk of the prerequisite tree (ties keep catalogue order). Catalogue order is display/ruleset
// identity and need not put every parent before its children, so sanitizing walks this order instead.
const DRAFT_TREE_ORDER=(()=>{
  const out=[];const seen=new Set();
  const visit=(id,depth)=>{
    if(seen.has(id)||depth>DRAFT_IDS.length)return;
    const parent=upgradePrereq(id);
    if(parent)visit(parent.id,depth+1);
    seen.add(id);out.push(id);
  };
  for(const id of DRAFT_IDS)visit(id,0);
  return out;
})();
export const DRAFT_BUDGET=1200;

/** Sum every rank's canonical shop price (no free ranks, no shard spending). */
export function draftCost(input){
  const raw=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  let spend=0;
  for(const id of DRAFT_IDS){
    const n=raw[id]??0;
    if(!Number.isSafeInteger(n)||n<0||n>DRAFT_BUDGET)return Infinity;
    for(let rank=0;rank<n;rank++){
      const price=nextUpgradePrice(id,rank);
      if(price===null)return Infinity;
      spend+=price;
      if(spend>DRAFT_BUDGET)return spend;
    }
  }
  return spend;
}

/** Only exact known integer ranks, under the published budget, that obey the base upgrade prerequisite tree. */
export function validDraftRanks(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return false;
  // An economy id is tolerated only at rank 0 (a profile-shaped zero sheet); any positive economy rank is rejected, like any unknown id.
  if(Object.keys(input).some(k=>!DRAFT_IDS.includes(k)&&!(ECONOMY_UPGRADE_IDS.includes(k)&&(input[k]===0||input[k]===undefined))))return false;
  return DRAFT_IDS.every(id=>input[id]===undefined||
    (Number.isSafeInteger(input[id])&&input[id]>=0))&&draftCost(input)<=DRAFT_BUDGET&&
    DRAFT_IDS.every(id=>!(input[id]>0)||upgradePrereqMet(id,input));
}

/** Normalize persisted settings safely without silently spending the player's bank. */
export function sanitizeDraftRanks(input){
  // Every known id keeps its key (profile shape is stable).
  // Draft ids only: an economy id (or any unknown id) never appears in, or survives into, a Draft sheet.
  const out=Object.fromEntries(DRAFT_IDS.map(id=>[id,0]));
  if(!input||typeof input!=='object'||Array.isArray(input))return out;
  // Clamp rather than trust a wildly over-budget saved blob. The catalogue
  // order is stable, making the result deterministic and restart-safe.
  // Ancestors-first (DRAFT_TREE_ORDER), so a child whose parent was clamped below the prerequisite stays at 0.
  for(const id of DRAFT_TREE_ORDER){
    if(!upgradePrereqMet(id,out))continue;
    const target=Number.isSafeInteger(input[id])&&input[id]>0?input[id]:0;
    for(let rank=0;rank<Math.min(target,DRAFT_BUDGET);rank++){
      const price=nextUpgradePrice(id,rank);
      if(price===null||draftCost({...out,[id]:rank+1})>DRAFT_BUDGET)break;
      out[id]=rank+1;
    }
  }
  return out;
}

/**
 * Atomic draft edit calculation; never mutates input, no player currency.
 * +1 on a locked child is refused (`reason:'locked'`, `needs` names the parent). -1 that drops a parent below
 * UPGRADE_PREREQ_RANK zeroes its dependants (cascading); their ids come back in `cleared`.
 */
export function changeDraftRank(current,id,delta){
  if(!DRAFT_IDS.includes(id)||!Number.isSafeInteger(delta)||Math.abs(delta)!==1)
    return {ok:false,ranks:sanitizeDraftRanks(current),reason:'invalid-change'};
  const old=sanitizeDraftRanks(current);
  const next=Math.max(0,old[id]+delta);
  if(next===old[id])return {ok:false,ranks:old,reason:'at-zero'};
  if(delta>0&&!upgradePrereqMet(id,old))
    return {ok:false,ranks:old,reason:'locked',needs:{id:upgradePrereq(id).id,rank:UPGRADE_PREREQ_RANK}};
  const edited={...old,[id]:next};
  const full=treeRanks(edited);
  const ranks=Object.fromEntries(DRAFT_IDS.map(k=>[k,full[k]]));
  const cleared=DRAFT_IDS.filter(k=>k!==id&&edited[k]>0&&ranks[k]===0);
  if(!validDraftRanks(ranks))return {ok:false,ranks:old,reason:'over-budget'};
  return {ok:true,ranks,cleared,cost:draftCost(ranks),remaining:DRAFT_BUDGET-draftCost(ranks)};
}

/** The exact applied snapshot: no unknown names or unspent/purchased upgrades. */
export const draftActiveRanks=input=>activeUpgradeRanks(sanitizeDraftRanks(input));

