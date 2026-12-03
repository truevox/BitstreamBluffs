/** Browser proof: actual native Shop and DOM search, local sharing, no deletion. */
import assert from 'node:assert/strict';
import {createServer,preview} from 'vite';
import {chromium} from 'playwright';
import {openTitleRow} from '../lib/title-nav.mjs';

const compiled=process.env.BSB84_PRODUCTION==='1';
const vite=compiled?await preview({preview:{host:'127.0.0.1',port:0,strictPort:true},logLevel:'error'})
 :await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
let browser;
try {
  if(!compiled)await vite.listen();
  const origin=`http://127.0.0.1:${vite.httpServer.address().port}`;
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
  const ctx=await browser.newContext({viewport:{width:1100,height:720},permissions:['clipboard-read','clipboard-write']});
  const page=await ctx.newPage();
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('request',r=>{if(['POST','PUT','DELETE'].includes(r.method()))writes.push([r.method(),r.url()]);});
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:25000});
  // #494: PROFILE lives under MORE. Walk it as a player does (MORE, then PROFILE).
  await openTitleRow(page,'PROFILE',{viaMore:true,settleMs:400});
  await page.evaluate(async()=>{
    const g=window.__bbGame,s=g.scene.getScene('TitleScene');
    // Use the shipped Title->MORE->PROFILE->SHARD SHOP construction path,
    // which exists inside the actual minified production bundle; no Vite
    // source-only dynamic import or mock Shop class can prove this UI.
    if(!s.view?._openShop)throw Error('Real Profile has no Shop entry');
    s.view._openShop();
    if(!s.view?._openArchiveManager)throw Error('Real Shop has no archive manager');
    const courseKey=(seed,mask)=>seed+'|'+(mask>>>0).toString(16).padStart(8,'0');
    const courses=[['GAP-BASE',2047],['safe-RUN',2047],['GAMMA-GAP',2047]];
    // The normal archive read API remains wired, but this test supplies a
    // detached read-only fixture without changing the user's saved archives.
    const records=courses.map(([seed,biomeMask])=>({key:courseKey(seed,biomeMask),seed,biomeMask,
      favorites:seed==='safe-RUN'?['owned-favorite',null,null]:[null,null,null],lastPlayedAt:1}));
    const view=s.view;
    view._archiveLibrary=()=>({listArchiveCourses:async()=>records,deleteArchiveCourse:()=>{throw new Error('Unexpected deletion');}});
    await view._openArchiveManager();
  });
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene')?.view?.archivePage===true);
  const starting=await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return {length:v.archives.length,label:v._layout.rows.find(r=>r.key==='archiveHeader')?.label,
      pager:v._layout.rows.find(r=>r.key==='archivePager')?.label};
  });
  const clickRow=async(kind, labelPart='')=>{
    await page.waitForFunction(()=>{
      const v=window.__bbGame.scene.getScene('TitleScene')?.view;
      return v?.alive&&v.panel?.alpha>=0.995&&v.panel?.scaleX>=0.995 &&
        Math.abs(v.panel?.x-32)<0.01&&Math.abs(v.panel?.y-22)<0.01;
    },null,{timeout:8000});
    // Shop rebuilds replace interactive row objects. Let the input hit list
    // settle for two rendered frames before a distinct human click. Count real game
    // frames, not wall-clock: a software-GL runner can render fewer than 10 frames/s,
    // and a click inside the frame that created the zones is never delivered to them.
    const frame0=await page.evaluate(()=>window.__bbGame.loop.frame);
    await page.waitForFunction(f=>window.__bbGame.loop.frame>=f+3,frame0,{timeout:20000});
    const coords=await page.evaluate(({kind,labelPart})=>{
      const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
      const i=v._layout.rows.findIndex(r=>r.kind===kind||r.key===kind);
      if(i<0)throw new Error('No row '+kind);
      if(labelPart&&!v._layout.rows[i].label?.includes(labelPart))throw new Error('Wrong row');
      const z=v.menu.rows[i].zone;
      if(!z)throw new Error('Row not interactive: '+kind);
      const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
      const rect=g.canvas.getBoundingClientRect();
      return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
        y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
    },{kind,labelPart});
    await page.mouse.click(coords.x,coords.y);
  };
  assert.equal(starting.length,3);
  assert.match(starting.pager,/FIND SEED/);
  await clickRow('archivePager');
  await page.waitForSelector('input[aria-label="SEED / @MASK / #FAV"]',{timeout:5000});
  await page.locator('input[aria-label="SEED / @MASK / #FAV"]').fill('gap');
  await page.locator('input[aria-label="SEED / @MASK / #FAV"]').press('Enter');
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return v.archiveQuery==='gap' && !v.archiveSearchBox;
  });
  const filtered=await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return {rows:v._layout.rows.filter(r=>r.kind==='archiveEntry').map(r=>r.label),
      header:v._layout.rows.find(r=>r.key==='archiveHeader')?.label};
  });
  assert.equal(filtered.rows.length,2);
  assert.ok(filtered.rows.some(r=>r.includes('GAP-BASE')));
  assert.ok(filtered.rows.some(r=>r.includes('GAMMA-GAP')));
  assert.match(filtered.header,/2\/3/);
  await clickRow('archiveEntry','GAP-BASE');
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return !!v._layout.rows.find(r=>r.kind==='archiveShare');
  });
  const selected=await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return {share:v._layout.rows.find(r=>r.kind==='archiveShare')?.label,
      confirm:v._layout.rows.find(r=>r.kind==='archiveConfirm')?.label};
  });
  assert.equal(selected.share,'COPY SELECTED SEED + MASK');
  assert.match(selected.confirm,/CONFIRM DELETE/);
  await clickRow('archiveShare');
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').view.archiveNotice.includes('COPIED'),null,{timeout:5000});
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'GAP-BASE@2047');
  await clickRow('archivePager');
  await page.locator('input[aria-label="SEED / @MASK / #FAV"]').fill('#fav');
  await page.locator('input[aria-label="SEED / @MASK / #FAV"]').press('Enter');
  const fav=await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return {query:v.archiveQuery,rows:v._layout.rows.filter(r=>r.kind==='archiveEntry').map(r=>r.label),
      confirm:v._layout.rows.some(r=>r.kind==='archiveConfirm')};
  });
  assert.equal(fav.rows.length,1);
  assert.match(fav.rows[0],/safe-RUN/);
  assert.equal(fav.confirm,false);

  // #84 final acceptance: original generated first-2km geometry from the
  // actual installed content, matching exact canonical existing archives.
  // The on-demand index must be COMPLETE, no fabricated safety judgments.
  const filterTrait=async(text)=>{
    await clickRow('archivePager');
    const field=page.locator('input[aria-label="SEED / @MASK / #FAV"]');
    await field.fill(text);
    await field.press('Enter');
    await page.waitForFunction(text=>{
      const v=window.__bbGame.scene.getScene('TitleScene')?.view;
      return v?.archiveQuery===text&&v.archiveTraits instanceof Map&&
       v.archiveTraits.size===v.archives.length&&
       v.archiveNotice.includes('GENERATED GEOMETRY');
    },text,{timeout:12000});
    return page.evaluate(()=>{
      const v=window.__bbGame.scene.getScene('TitleScene').view;
      return {query:v.archiveQuery,rows:v._layout.rows.filter(r=>r.kind==='archiveEntry').map(r=>r.label),
        notice:v.archiveNotice,traits:[...v.archiveTraits].map(([key,row])=>({key,tags:row.tags,windowM:row.windowM})),
        saved:v.archives.length,selected:v.archiveSelected};
    });
  };
  const gap=await filterTrait('#gap');
  assert.deepEqual(gap.rows,['GAP-BASE']);
  assert.equal(gap.traits.length,3);
  assert.ok(gap.traits.every(t=>t.windowM===2000));
  assert.equal(gap.selected,null);
  await clickRow('archiveEntry','GAP-BASE');
  await clickRow('archiveShare');
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').view.archiveNotice.includes('COPIED'),null,{timeout:5000});
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'GAP-BASE@2047');
  const pyramid=await filterTrait('#biome:pyramid-peak');
  assert.deepEqual(pyramid.rows,['GAP-BASE']);
  // SIM12 (2026-12-01, 1500 m biome regions): first-2km biomes moved. Sky Jellyfish is now GAMMA-GAP's, safe-RUN
  // reaches Candy Cane Canyon, and no seed meets a Shatter Wall inside 2 km; roguePacket is safe-RUN's alone.
  const air=await filterTrait('#biome:sky-jellyfish-mountain');
  assert.deepEqual(air.rows,['GAMMA-GAP']);
  const candy=await filterTrait('#biome:candy-cane-canyon');
  assert.deepEqual(candy.rows,['safe-RUN']);
  const rogue=await filterTrait('#hazard:roguepacket');
  assert.deepEqual(rogue.rows,['safe-RUN']);
  const noBigGap=await filterTrait('#biggap');
  assert.deepEqual(noBigGap.rows,[]);
  // By design, zero computed matches cannot leave a prior selection armed
  // for deletion or copying (even if a previous query matched that course).
  assert.equal(await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').view._layout.rows.some(r=>r.kind==='archiveConfirm')),false);
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
  console.log('REAL_COURSE_ARCHIVE_TRAITS_FIRST_2KM_AND_SHARE_PASS',JSON.stringify({compiled,starting,filtered,selected,fav,gap,pyramid,air,candy,rogue,noBigGap}));
} finally {await browser?.close();if(compiled)await new Promise(resolve=>vite.httpServer.close(resolve));else await vite.close();}
