'use strict';
// The parent test expects SIGKILL after bytes are fsynced into a temporary
// file, but BEFORE the atomic rename of the cloud-bound primary.
const {createNativeSaveStore}=require('../../nativeSaveStore.cjs');
(async()=>{
 const app=createNativeSaveStore(process.argv[2]);
 await app.write('game','UNCOMMITTED-CONTENT',{
  expectedToken:process.argv[3],
  beforeRename:()=>{process.stdout.write('READY_TO_CRASH\n',()=>process.kill(process.pid,'SIGKILL'));return new Promise(()=>{});},
 });
})().catch(e=>{console.error(e);process.exit(3);});
