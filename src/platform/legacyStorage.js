/** #441: one-way, non-destructive bridge from a pre-adapter raw localStorage key to the
 * platform adapter's namespaced storage. Cosmetic/advisory data only: never feed the result
 * into simulation. The legacy key is NEVER deleted here, so a failed adapter write or a
 * rollback to an older build cannot lose player data.
 */
/** @returns {Promise<{ok:true,found:boolean,value:string|null,migrated?:boolean}|{ok:false,code:string}>} */
export async function readWithLegacy(platform,key,legacyStore){
 let r;
 try{r=await platform.storage.read(key);}catch{return {ok:false,code:'unavailable'};}
 if(!r.ok||r.found)return r;
 let legacy=null;
 try{legacy=legacyStore?.getItem(key);}catch{legacy=null;}
 if(typeof legacy!=='string')return r;
 let migrated=false;
 try{migrated=(await platform.storage.write(key,legacy)).ok===true;}catch{migrated=false;}
 return {ok:true,found:true,value:legacy,migrated};
}
/** Write through the adapter only; failures are returned as codes, never thrown. */
export async function writeSafe(platform,key,value){
 try{return await platform.storage.write(key,value);}catch{return {ok:false,code:'unavailable'};}
}
