#!/usr/bin/env node
/** #544 Commercial Coming Soon capsule DRAFTS ONLY. No invented gameplay.
 * Exact Valve 2026 dimensions, game-owned SVG logos + immutable source-pinned
 * authentic Phaser screenshot candidates. Absolutely NO Steam account/API.
 * Generate: node tools/store/render-steam-capsule-drafts.mjs
 * Verify  : node tools/store/check-steam-capsule-drafts.mjs
 */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const store=join(repo,'docs/store/steam');
const folder=join(store,'capsules/drafts');
const files={
  logo1:'public/assets/menu/logo-bitstream-fill.svg',
  logo2:'public/assets/menu/logo-bluffs-fill.svg',
  snow:'docs/store/steam/screenshots/candidates/01-opening-downhill.png',
  arcade:'docs/store/steam/screenshots/candidates/02-arcade-bridge.png',
  garbage:'docs/store/steam/screenshots/candidates/03-garbage-dump-glacier.png',
};
const dimensions=Object.freeze({
 header:{width:920,height:430,background:'snow',position:'32% 48%',logo:[460,68,425],titleMargin:0},
 small:{width:462,height:174,background:'arcade',position:'50% 48%',logo:[35,12,392],titleMargin:0},
 main:{width:1232,height:706,background:'snow',position:'35% 47%',logo:[652,105,525],titleMargin:0},
 vertical:{width:748,height:896,background:'garbage',position:'32% 50%',logo:[94,70,560],titleMargin:0},
});
const mime={logo1:'image/svg+xml',logo2:'image/svg+xml',snow:'image/png',arcade:'image/png',garbage:'image/png'};
const sha=b=>createHash('sha256').update(b).digest('hex');
const source={};
for(const [key,path] of Object.entries(files)){
 const bytes=await readFile(join(repo,path));
 source[key]={path,sha256:sha(bytes),dataUrl:`data:${mime[key]};base64,${bytes.toString('base64')}`};
}
const screenshotManifest=JSON.parse(await readFile(join(store,'candidate-manifest.json'),'utf8'));
for(const [k,item] of [['snow',0],['arcade',1],['garbage',2]]){
 if(screenshotManifest.status!=='illustrative-unapproved-candidates'||
 screenshotManifest.screenshots[item].sha256!==source[k].sha256)
  throw Error('CAPSULE_SOURCE_SCREENSHOT_CHANGED_OR_FALSELY_APPROVED:'+k);
}
for(const k of ['logo1','logo2'])if(!source[k].sha256||!source[k].dataUrl.includes('svg+xml'))
 throw Error('CAPSULE_MISSING_ORIGINAL_GAME_LOGO');
const all={kind:'SOURCE_AUTHENTIC_BITSTREAM_STEAM_CAPSULE_DRAFT_V1',
 status:'designer-and-owner-approval-required',uploadApproved:false,
 sourceBuild:screenshotManifest.sourceGitHead,
 sourceScreenshotStatus:'illustrative-staged-real-gameplay-candidates-not-natural-final-play',
 title:'Bitstream Bluffs',subtitleApproved:false,
 steamworksStatus:'not-checked-no-access-or-appid',
 generatedBy:'tools/store/render-steam-capsule-drafts.mjs',
 noStandaloneAIGeneratedGameplay:true,
 noScreenshotAlterationClaim:'Capsule key art composites and crops original source screenshots; NEVER use these as Steam gameplay screenshots',
 specs:'https://partner.steamgames.com/doc/store/assets/standard',
 rules:'https://partner.steamgames.com/doc/store/assets/rules',
 sourceFiles:Object.fromEntries(Object.entries(source).map(([k,s])=>[k,{path:s.path,sha256:s.sha256}])),
 images:[]};
await mkdir(folder,{recursive:true});
const browser=await chromium.launch({headless:true,
 executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
 args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [kind,d] of Object.entries(dimensions)){
  const page=await browser.newPage({viewport:{width:d.width,height:d.height},deviceScaleFactor:1,
   colorScheme:'dark',reducedMotion:'reduce'});
  const [lx,ly,lw]=d.logo;
  const vertical=kind==='vertical',small=kind==='small';
  const textWidth=lw, topHeight=Math.round(textWidth*42/249);
  const bottomWidth=Math.round(textWidth*.83),bottomHeight=Math.round(bottomWidth*51/205);
  // Source SVG images appear as artwork, never as browser-typed substitute text.
  // All other shapes are decorative capsule composition, not fictitious gameplay.
  const html=`<!doctype html><html><head><meta charset="utf-8"><style>
   *{box-sizing:border-box}html,body{margin:0;padding:0;background:#070d20;overflow:hidden}
   .stage{position:absolute;inset:0;background:#070d20;overflow:hidden}
   .scene{position:absolute;inset:0;background-image:url("${source[d.background].dataUrl}");
     background-repeat:no-repeat;background-position:${d.position};background-size:cover;
     image-rendering:pixelated;filter:saturate(1.30) contrast(1.12)}
   .shade{position:absolute;inset:0;background:${small?
      'linear-gradient(90deg,rgba(0,4,14,.82),rgba(0,4,14,.45) 55%,rgba(0,4,14,.80))':
      vertical?
      'linear-gradient(180deg,rgba(0,1,12,.95) 0%,rgba(0,5,18,.55) 28%,transparent 52%,rgba(0,5,18,.58) 100%)':
      'linear-gradient(90deg,rgba(0,4,16,.22) 0%,transparent 35%,rgba(0,3,15,.68) 61%,rgba(0,2,14,.93) 100%)'};
    }
   .hudMask{position:absolute;inset:0;background:radial-gradient(ellipse 44% 30% at 0% 0%,rgba(2,6,19,.98) 1%,rgba(2,6,19,.82) 36%,transparent 100%),radial-gradient(ellipse 35% 27% at 100% 100%,rgba(2,6,19,.98) 12%,transparent 100%),radial-gradient(ellipse 32% 24% at 100% 0%,rgba(2,6,19,.78) 12%,transparent 100%)}
   .glow{position:absolute;left:-15%;bottom:-8%;width:110%;height:18%;filter:blur(${small?8:24}px);
    transform:rotate(-12deg);background:linear-gradient(90deg,transparent,rgba(0,255,248,.20),rgba(243,0,220,.10),transparent);}
   .beam{position:absolute;left:0;right:0;bottom:${small?6:vertical?18:15}px;height:${small?3:5}px;
    background:linear-gradient(90deg,#00f6ff,#a600e8,#ff12b9);box-shadow:0 0 ${small?7:18}px #06bde0;opacity:.9}
   .logo{position:absolute;left:${lx}px;top:${ly}px;width:${textWidth}px;line-height:0;
    filter:drop-shadow(0px 5px 0px rgba(0,0,0,.95)) drop-shadow(0px 0px ${small?5:12}px rgba(0,244,255,.7));}
   .logo img{display:block;image-rendering:pixelated;object-fit:contain;}
   .first{width:${textWidth}px;height:${topHeight}px;}
   .second{width:${bottomWidth}px;height:${bottomHeight}px;margin-left:${Math.round((textWidth-bottomWidth)/2)}px;margin-top:${small?-3:vertical?5:0}px;}
   .bar{position:absolute;top:0;left:0;width:100%;height:${small?2:5}px;background:linear-gradient(90deg,#00c9d3,#19113c 55%,#ef00d8)}
   .edge{position:absolute;inset:0;border:${small?2:3}px solid rgba(17,245,247,.45);pointer-events:none}
   </style></head><body><div class="stage" data-capsule="${kind}">
    <div class="scene"></div><div class="hudMask"></div><div class="shade"></div><div class="glow"></div><div class="beam"></div>
    <div class="bar"></div><div class="logo" data-bounds="logo"><img class="first" src="${source.logo1.dataUrl}" alt="BITSTREAM"><img class="second" src="${source.logo2.dataUrl}" alt="BLUFFS"></div><div class="edge"></div>
    </div></body></html>`;
  await page.setContent(html,{waitUntil:'load'});
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
  const bounds=await page.locator('.logo').boundingBox();
  if(!bounds||bounds.x<0||bounds.y<0||bounds.x+bounds.width>d.width||
   bounds.y+bounds.height>d.height)
   throw Error('CAPSULE_LOGO_OUTSIDE_FRAME:'+kind);
  const target=join(folder,kind+'-DRAFT.png');
  const png=await page.screenshot({path:target,type:'png',animations:'disabled'});
  all.images.push({kind,file:`${kind}-DRAFT.png`,width:d.width,height:d.height,
   backgroundSource:d.background,logoBounds:{x:lx,y:ly,width:lw,height:topHeight+bottomHeight},
   sha256:sha(png),uploadApproved:false,bytes:png.length});
  if(kind==='small'){
   const preview=await browser.newPage({viewport:{width:120,height:45},deviceScaleFactor:1});
   await preview.setContent(`<html><body style="padding:0;margin:0"><img style="width:120px;height:45px;image-rendering:pixelated" src="data:image/png;base64,${png.toString('base64')}"></body></html>`);
   const thumb=await preview.screenshot({path:join(folder,'small-120x45-PREVIEW-ONLY.png')});
   all.thumbnail={file:'small-120x45-PREVIEW-ONLY.png',width:120,height:45,sha256:sha(thumb),approval:false};
   await preview.close();
  }
  console.log('CAPSULE_DRAFT_RENDERED',kind,d.width,d.height,sha(png));
  await page.close();
 }
}finally{await browser.close();}
await writeFile(join(store,'capsules/draft-manifest.json'),JSON.stringify(all,null,2)+'\n');
console.log('CAPSULES_SOURCE_BOUND_UNAPPROVED_DRAFT',JSON.stringify({count:all.images.length,manifest:'docs/store/steam/capsules/draft-manifest.json',uploadApproved:false}));
