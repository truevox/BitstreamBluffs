#!/usr/bin/env node
/** #544 Follow-up: genuine nonteleported Ride frame crops for capsule key art.
 * Strict safe SOURCE ROIs exclude known HUD/score/seed/UI rectangles. This
 * changes marketing compositing only; nothing is a gameplay screenshot or
 * proof of a player action. NEVER grants Steam upload/rights authority.
 */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const store=join(repo,'docs/store/steam');
const folder=join(store,'capsules/clean-drafts');
const sha=b=>createHash('sha256').update(b).digest('hex');
const screenshotManifest=JSON.parse(await readFile(join(store,'natural-play-manifest.json'),'utf8'));
if(screenshotManifest.status!=='genuine-scripted-run-nonteleported-candidates-NOT-upload-approved'||
 screenshotManifest.humanPlayed!==false||screenshotManifest.syntheticGameplay!==false||
 !/^[a-f0-9]{40}$/.test(screenshotManifest.sourceGitHead||''))
 throw Error('CLEAN_CAPSULE_SOURCE_NOT_GENUINE_UNAPPROVED_PIECE');
const assets={
 first:{path:'public/assets/menu/logo-bitstream-fill.svg',mime:'image/svg+xml'},
 second:{path:'public/assets/menu/logo-bluffs-fill.svg',mime:'image/svg+xml'},
 opening:{path:'docs/store/steam/screenshots/natural-play-candidates/05-real-crystal-cavern.png',mime:'image/png',manifestIndex:4},
 pickup:{path:'docs/store/steam/screenshots/natural-play-candidates/03-real-sky-jellyfish.png',mime:'image/png',manifestIndex:2},
 late:{path:'docs/store/steam/screenshots/natural-play-candidates/02-real-candy-cane.png',mime:'image/png',manifestIndex:1},
};
const sourceFiles={};
for(const [key,asset] of Object.entries(assets)){
 const raw=await readFile(join(repo,asset.path));
 asset.hash=sha(raw);
 asset.dataUrl=`data:${asset.mime};base64,${raw.toString('base64')}`;
 sourceFiles[key]={path:asset.path,sha256:asset.hash};
 if(asset.manifestIndex!==undefined){
  const row=screenshotManifest.screenshots[asset.manifestIndex];
  if(row.file!==asset.path.split('/').at(-1)||row.sha256!==asset.hash||row.uploadApproved!==false||row.meta?.crashed!==false||
    row.meta?.sceneBiomeMask!==row.biomeMask||row.meta?.terrainBiomeMask!==row.biomeMask||
    typeof row.meta?.biomeLabel!=='string')throw Error('CLEAN_CAPSULE_GAMEPLAY_SOURCE_WITNESS_MISMATCH:'+key);
 }else if(!raw.toString('utf8').includes('<svg'))throw Error('CLEAN_CAPSULE_NOT_ORIGINAL_SVG_LOGO');
}
// Each known real-game screenshot has gameplay HUD at top left (score), top
// right (combo), bottom left (minimap), and bottom right (QA seed and rule).
// Source rectangles are EXCLUDED geometrically rather than painted over;
// without screenshot masks, accidental old HUD cannot leak into new output.
export const forbiddenSourceRegions=Object.freeze([
 {name:'score-top-left',x:0,y:0,width:230,height:260},
 {name:'combo-top-right',x:1660,y:0,width:260,height:220},
 {name:'minimap-lower-left',x:0,y:700,width:480,height:250},
 {name:'bottom-qa-seed-and-controls',x:0,y:950,width:1920,height:130},
]);
export const layouts=Object.freeze({
 header:{width:920,height:430,source:'late',roi:[230,70,1340,556],scene:[0,0,920,430],logo:[462,60,428]},
 small:{width:462,height:174,source:'pickup',roi:[230,100,1110,418],scene:[0,0,462,174],logo:[20,11,410]},
 main:{width:1232,height:706,source:'late',roi:[230,70,1190,612],scene:[0,0,1232,706],logo:[635,118,545]},
 vertical:{width:748,height:896,source:'opening',roi:[260,240,680,450],scene:[0,260,748,492],logo:[92,42,564]},
});
for(const [kind,spec] of Object.entries(layouts)){
 const [x,y,w,h]=spec.roi;
 if(x<0||y<0||x+w>1920||y+h>1080||!
   [x,y,w,h].every(Number.isInteger))throw Error('CLEAN_CAPSULE_OUT_OF_SOURCE_BOUNDS:'+kind);
 for(const bad of forbiddenSourceRegions){
  if(x<bad.x+bad.width&&x+w>bad.x&&y<bad.y+bad.height&&y+h>bad.y)
   throw Error('CLEAN_CAPSULE_HUD_REGION_OVERLAP:'+kind+':'+bad.name);
 }
 const [lx,ly,lw]=spec.logo,lh=lw*42/249+lw*.83*51/205+5;
 if(lx<0||ly<0||lx+lw>spec.width||ly+lh>spec.height)
  throw Error('CLEAN_CAPSULE_LOGO_OVERFLOW:'+kind);
}
const report={kind:'STEAM_GENUINE_RIDE_CLEAN_CROPPED_KEY_ART_DRAFT_V2',
 status:'PREVIEW_ONLY_ART_DIRECTOR_RIGHTS_AND_OWNER_APPROVAL_REQUIRED',
 uploadedToSteam:false,uploadApproved:false,subtitleApproved:false,
 title:'Bitstream Bluffs',
 sourceGitHead:screenshotManifest.sourceGitHead,
 inputStatus:screenshotManifest.status,
 noSyntheticGameplay:true,noNaturalHumanPlayClaim:true,
 notGameplayScreenshot:true,
 sourceImageDimensions:[1920,1080],
 excludedSourceRegions:forbiddenSourceRegions,
 composition:'Cropped original real RunScene frame pixel regions + color-gradient framing + original SVG title. No HUD removals performed by retouching, no game objects added; graphical marketing composite NOT a run screenshot.',
 sourceFiles,outputs:[],
 originalDraftsRemainUnchanged:true,
 requiredSteamSpecifications:'https://partner.steamgames.com/doc/store/assets/standard',
 designRules:'https://partner.steamgames.com/doc/store/assets/rules',
 generator:'tools/store/render-steam-capsule-clean-drafts.mjs'};
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
 args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [kind,spec] of Object.entries(layouts)){
  const page=await browser.newPage({viewport:{width:spec.width,height:spec.height},deviceScaleFactor:1,
   colorScheme:'dark',reducedMotion:'reduce'});
  const [lx,ly,lw]=spec.logo;
  const titleHeight=Math.round(lw*42/249),subtitleWidth=Math.round(lw*.83),subtitleHeight=Math.round(subtitleWidth*51/205);
  const html=`<!doctype html><html><head><meta charset="utf-8"><style>
   *{box-sizing:border-box}html,body{margin:0;overflow:hidden;width:${spec.width}px;height:${spec.height}px;background:#030a17;}
   canvas{position:absolute;inset:0;width:${spec.width}px;height:${spec.height}px;image-rendering:pixelated}
   .logo{position:absolute;top:${ly}px;left:${lx}px;width:${lw}px;line-height:0;
    filter:drop-shadow(2px 5px 0px rgba(0,0,0,.95)) drop-shadow(0 0 ${kind==='small'?4:11}px rgba(0,218,255,.66))}
   img{display:block;image-rendering:pixelated;object-fit:contain}
   .top{width:${lw}px;height:${titleHeight}px}
   .bottom{width:${subtitleWidth}px;height:${subtitleHeight}px;margin-left:${Math.round((lw-subtitleWidth)/2)}px;margin-top:${kind==='small'?-4:3}px}
   </style></head><body><canvas width="${spec.width}" height="${spec.height}"></canvas>
   <div class="logo"><img class="top" src="${assets.first.dataUrl}"><img class="bottom" src="${assets.second.dataUrl}"></div>
   </body></html>`;
  await page.setContent(html,{waitUntil:'load'});
  await page.evaluate(async()=>{await Promise.all([...document.images].map(el=>el.decode()));});
  await page.evaluate(async ({png,spec,kind})=>{
   const c=document.querySelector('canvas'),ctx=c.getContext('2d',{alpha:false});
   ctx.imageSmoothingEnabled=false;
   ctx.fillStyle='#060d21';ctx.fillRect(0,0,c.width,c.height);
   const photo=new Image();photo.src=png;await photo.decode();
   ctx.drawImage(photo,...spec.roi,...spec.scene);
   if(kind==='vertical'){
    // Art-only deep sky beneath title and an original terrain still, with no
    // spoofed gameplay: the matte visually separates official logo/key art.
    const top=ctx.createLinearGradient(0,0,0,320);
    top.addColorStop(0,'#030816');top.addColorStop(.8,'rgba(3,8,24,.94)');top.addColorStop(1,'rgba(3,8,24,.18)');
    ctx.fillStyle=top;ctx.fillRect(0,0,c.width,330);
    const low=ctx.createLinearGradient(0,650,0,c.height);
    low.addColorStop(0,'rgba(1,8,20,0)');low.addColorStop(1,'#02071a');
    ctx.fillStyle=low;ctx.fillRect(0,650,c.width,c.height-650);
   }else{
    const grad=ctx.createLinearGradient(kind==='small'?0:c.width*.4,0,c.width,0);
    grad.addColorStop(0,'rgba(3,8,24,.08)');grad.addColorStop(.55,'rgba(3,8,24,.42)');grad.addColorStop(1,'rgba(1,3,16,.91)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,c.width,c.height);
   }
   const edge=ctx.createLinearGradient(0,0,c.width,0);
   edge.addColorStop(0,'#13f0e4');edge.addColorStop(.5,'#4546b2');edge.addColorStop(1,'#e825be');
   ctx.fillStyle=edge;ctx.fillRect(0,0,c.width,Math.max(2,c.width/350));
   ctx.fillRect(0,c.height-Math.max(2,c.width/350),c.width,Math.max(2,c.width/350));
  },{png:assets[spec.source].dataUrl,spec,kind});
  const imageBounds=await page.locator('.logo').boundingBox();
  if(!imageBounds||imageBounds.x<0||imageBounds.y<0||imageBounds.x+imageBounds.width>spec.width||
   imageBounds.y+imageBounds.height>spec.height)throw Error('CLEAN_CAPSULE_LOGO_OVERFLOW_RENDERED:'+kind);
  const file=kind+'-CLEAN-DRAFT.png';
  const bytes=await page.screenshot({path:join(folder,file),type:'png',animations:'disabled'});
  report.outputs.push({kind,file,width:spec.width,height:spec.height,source:spec.source,
   roi:spec.roi,scene:spec.scene,logo:spec.logo,sha256:sha(bytes),bytes:bytes.length,
   uploadApproved:false});
  if(kind==='small'){
   const thumbnail=await browser.newPage({viewport:{width:120,height:45},deviceScaleFactor:1});
   await thumbnail.setContent(`<body style="margin:0;padding:0;background:#000"><img src="data:image/png;base64,${bytes.toString('base64')}" style="display:block;width:120px;height:45px;image-rendering:pixelated"></body>`);
   const b=await thumbnail.screenshot({path:join(folder,'small-120x45-CLEAN-PREVIEW.png'),type:'png'});
   report.thumbnail={file:'small-120x45-CLEAN-PREVIEW.png',width:120,height:45,sha256:sha(b),uploadApproved:false};
   await thumbnail.close();
  }
  console.log('CLEAN_CAPSULE_DRAFT',kind,spec.width,spec.height,sha(bytes));
  await page.close();
 }
}finally{await browser.close();}
await writeFile(join(store,'capsules/clean-manifest.json'),JSON.stringify(report,null,2)+'\n');
console.log('CLEAN_CAPSULES_RENDERED_NOT_APPROVED',JSON.stringify({images:report.outputs.length,manifest:'docs/store/steam/capsules/clean-manifest.json',approved:report.uploadApproved}));
