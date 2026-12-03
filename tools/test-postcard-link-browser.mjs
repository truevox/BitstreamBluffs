/** #74: compiled browser proof: actual postcard -> shared URL -> inert preview -> real click -> unranked takeover. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {boot,closeHarness,freshPage,recordRun,launchTakeoverInPage,seekToReady} from './test-takeover-browser.mjs';
import {buildTakeoverDescriptor} from '../src/systems/replay/Takeover.js';
import {makePostcardLink,POSTCARD_LINK_HASH} from '../src/systems/replay/PostcardLink.js';

const key=async(page,code,letter)=>page.evaluate(({code,letter})=>{
  for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{
    code,key:letter,keyCode:letter.toUpperCase().charCodeAt(0),
    which:letter.toUpperCase().charCodeAt(0),bubbles:true,cancelable:true,
  }));
},{code,letter});
const pass=(message,condition)=>{assert.ok(condition,message);console.log('PASS '+message);};
if (process.env.CI && process.env.BSB_LINK_QA_REUSE==='1')
  throw new Error('CI must always record an actual RunScene postcard');
let browser=null;
await boot();
try {
  let code;
  if(process.env.BSB_LINK_QA_REUSE==='1'&&existsSync('/tmp/bsb74-captured-postcard.txt')){
    code=readFileSync('/tmp/bsb74-captured-postcard.txt','utf8').trim();
  }else{
    // The sender is the existing audited real-RunScene browser harness.
    const {P:sender,info}=await recordRun();
    if(process.env.BSB_HIGHLIGHT_AUTOSHARE==='1'){
      // The first Game Over frame can precede the asynchronous original
      // leaderboard/initials qualification. Do NOT fake an instantaneous
      // decision in this positive path: wait for the actual awaited answer.
      await sender.page.waitForFunction(()=>{
        const g=window.__tk?.g;
        return !!g&&g.scene.isActive('GameOverScene')&&
          g.scene.getScene('GameOverScene')._reportBoardPending===false;
      },null,{timeout:20000});
      const state=await sender.page.evaluate(()=>{
        const g=window.__tk.g,go=g.scene.getScene('GameOverScene');
        go.skipReveal();if(go.entry)go.skipEntry();
        window.__tk.step(2);
        return {button:!!go.highlightBtn,enabled:!go.highlightBtn?.disabled,
          hasTape:!!g.registry.get('lastGhostTape'),entry:!!go.entry,active:g.scene.isActive('GameOverScene')};
      });
      pass('Game Over exposes a one-action H POSTCARD for this finished run',
        state.button&&state.enabled&&state.hasTape&&!state.entry&&state.active);
      // NEGATIVE CONTROL: emulate a slow asynchronous leaderboard resolution.
      // H must not set scene.leaving before _loadBoard has decided whether to
      // offer earned ranked initials. This is an actual physical/keyboard
      // refusal gate, not a test of faked score entitlement.
      const pending=await sender.page.evaluate(()=>{
        const tk=window.__tk,go=tk.g.scene.getScene('GameOverScene');
        go._reportBoardPending=true;
        tk.step(2); // force the real button's update sync
        return {disabled:go.highlightBtn.disabled,leaving:go.leaving,entry:!!go.entry};
      });
      pass('H SHARE starts disabled while ranked initials decision is pending',
        pending.disabled&&!pending.leaving&&!pending.entry);
      await key(sender.page,'KeyH','h');
      await sender.page.evaluate(()=>window.__tk.step(2));
      const noEarly=await sender.page.evaluate(()=>{
        const tk=window.__tk,g=tk.g,go=g.scene.getScene('GameOverScene');
        return {leaving:go.leaving,pending:go._reportBoardPending,
          active:g.scene.isActive('GameOverScene'),
          intent:g.registry.get('postcardAutoShareIntent')||null};
      });
      pass('keyboard H cannot preempt delayed ranked initials or create takeover intent',
        !noEarly.leaving&&noEarly.pending&&noEarly.active&&noEarly.intent===null,noEarly);
      const deniedCoord=await sender.page.evaluate(()=>{
        const g=window.__tk.g,z=g.scene.getScene('GameOverScene').highlightBtn.zone;
        const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
        const rect=g.canvas.getBoundingClientRect();
        return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
          y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
      });
      await sender.page.mouse.click(deniedCoord.x,deniedCoord.y);
      await sender.page.evaluate(()=>window.__tk.step(2));
      const noPointer=await sender.page.evaluate(()=>{
        const tk=window.__tk,g=tk.g,go=g.scene.getScene('GameOverScene');
        return {leaving:go.leaving,pending:go._reportBoardPending,
          disabled:go.highlightBtn.disabled,active:g.scene.isActive('GameOverScene'),
          intent:g.registry.get('postcardAutoShareIntent')||null};
      });
      pass('physical H tap is equally inert while a ranked initials decision is pending',
        !noPointer.leaving&&noPointer.pending&&noPointer.disabled&&
        noPointer.active&&noPointer.intent===null,noPointer);
      await sender.page.evaluate(()=>{
        const tk=window.__tk,go=tk.g.scene.getScene('GameOverScene');
        go._reportBoardPending=false;tk.step(2);
      });
      // Physical pointer hit on the rendered button, not direct method invocation.
      const click=await sender.page.evaluate(()=>{
        const g=window.__tk.g,z=g.scene.getScene('GameOverScene').highlightBtn.zone;
        const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
        const rect=g.canvas.getBoundingClientRect();
        return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
          y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
      });
      await sender.page.mouse.click(click.x,click.y);
      // This real-Matter harness deliberately sleeps Phaser's browser RAF so
      // that headlessStep owns fixed ticks. Process the real pointer event in
      // the next Phaser frame; production RAF processes it automatically.
      await sender.page.evaluate(()=>window.__tk.step(3));
      await sender.page.waitForFunction(()=>{
        const g=window.__tk.g,r=g.scene.getScene('RunScene');
        return g.scene.isActive('RunScene')&&r?.takeover?.phase==='seeking';
      },null,{timeout:10000});
      pass('one physical Game Over click launches only original-tape unranked prefix verification',
        await sender.page.evaluate(()=>{
          const r=window.__tk.g.scene.getScene('RunScene');
          return r.unrankedPractice===true&&!!window.__tk.g.registry.get('postcardAutoShareIntent');
        }));
      assert.equal(await seekToReady(sender.page),'ready');
    }else{
      const tick=info.tape.endTick-1100;
      await launchTakeoverInPage(sender.page,buildTakeoverDescriptor({tape:info.tape,tick,source:'last-run'}));
      assert.equal(await seekToReady(sender.page),'ready');
      await key(sender.page,'KeyP','p');
    }
    await sender.page.waitForFunction(()=>!!window.__tk.g.scene.getScene('UIScene').postcardReady?.view?.share?.code,
      null,{timeout:15000});
    code=await sender.page.evaluate(()=>window.__tk.g.scene.getScene('UIScene').postcardReady.view.share.code);
    if(process.env.BSB_HIGHLIGHT_AUTOSHARE==='1'){
      const result=await sender.page.evaluate(()=>{
        const g=window.__tk.g,r=g.scene.getScene('RunScene'),v=g.scene.getScene('UIScene').postcardReady.view;
        return {phase:r.takeover.phase,practice:r.unrankedPractice,autoShare:g.registry.get('postcardAutoShareIntent')||null,
          controls:!!v.linkBtn,source:r.takeover.descriptor.source,runEnd:window.__tk.events.filter(e=>e.name==='runEnd').length,
          linkUrl:v.link?.url||null,viewOpen:!!v.share,storeRunCount:g.registry.get('saveStore')?.runs?.length};
      });
      pass('one action prepares exact-state playable postcard; no GO, auto-copy, upload or ranked run',
        result.phase==='ready'&&result.practice===true&&result.autoShare===null&&
        result.source==='last-run'&&result.controls&&result.viewOpen&&result.runEnd===1&&result.storeRunCount>=1);
      console.log('ONE_ACTION_SENDER_PASS',JSON.stringify(result));
    }
    writeFileSync('/tmp/bsb74-captured-postcard.txt',code);
    await sender.close();
  }
  const link=makePostcardLink(code,{href:'https://simulate.sledhead.ing/?utm_source=qa'});
  pass('actual recorded postcard fits client-only HTTPS link',link.ok&&link.url.length<8192&&
    !link.url.includes('utm_source'));
  console.log('SENDER_CODE_LENGTH',code.length);
  // The standard takeover harness freezes the visible UI's CRT animation;
  // recipients MUST be created in untouched Chromium pages with live RAF.
  const locator=await freshPage();
  const root=locator.page.url().split('?')[0].split('#')[0];
  await locator.close();
  browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl'],
  });
  const newRecipient=async(fragment='')=>{
    const ctx=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(String(e.message||e)));
    await page.goto(root+fragment,{waitUntil:'domcontentloaded'});
    return {page,ctx,errors,close:()=>ctx.close()};
  };
  const R=await newRecipient(POSTCARD_LINK_HASH+code);
  const requests=[];
  R.page.on('request',r=>{if(['POST','PUT','PATCH','DELETE'].includes(r.method()))requests.push(r.method()+' '+r.url());});
  await R.page.waitForFunction(code=>{
    const g=window.__bbGame,v=g?.scene?.getScene('TitleScene')?.view;
    return !!v?.box&&v.box.getValue()===code;
  },code,{timeout:20000});
  await R.page.waitForFunction(()=>{
    const v=window.__bbGame?.scene?.getScene('TitleScene')?.view;
    return v?.panel?.alpha>=0.995&&v.panel.scaleX>=0.995&&v.panel.scaleY>=0.995;
  },null,{timeout:10000});
  const preview=await R.page.evaluate(()=>{
    const g=window.__bbGame,t=g.scene.getScene('TitleScene');
    return {url:location.href,hash:location.hash,code:t.view.box.getValue().slice(0,6),
      notice:t.view.status.main.text,starting:t.starting,run:g.scene.isActive('RunScene'),
      panelAlpha:t.view.panel.alpha};
  });
  pass('cold received link is scrubbed, visible and NOT started',preview.hash===''&&
    preview.code==='BBPC1.'&&preview.notice.includes('PRESS OPEN')&&
    preview.starting===false&&preview.run===false&&preview.panelAlpha>=0.995&&
    !preview.url.includes(code));
  const coord=await R.page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view,z=v.openBtn.zone;
    const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
    const rect=g.canvas.getBoundingClientRect();
    return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
      y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
  });
  await R.page.mouse.click(coord.x,coord.y);
  await R.page.waitForFunction(()=>window.__bbGame?.scene?.isActive('RunScene'),null,{timeout:25000});
  const run=await R.page.evaluate(()=>{
    const g=window.__bbGame,r=g.scene.getScene('RunScene');
    return {active:g.scene.isActive('RunScene'),practice:r?.unrankedPractice,
      source:r?.takeover?.descriptor?.source,windowTicks:r?.takeover?.descriptor?.postcard?.windowTicks};
  });
  pass('physical OPEN launches only an unranked postcard takeover',run.active&&
    run.practice===true&&run.source==='postcard'&&run.windowTicks>=600);
  assert.deepEqual(requests,[]);assert.deepEqual(R.errors,[]);
  await R.close();
  console.log('COLD_LINK_PASS',JSON.stringify({preview,run,coord}));

  const S=await newRecipient();
  await S.page.goto(root+POSTCARD_LINK_HASH+code,{waitUntil:'domcontentloaded'});
  await S.page.waitForFunction(code=>{
    const g=window.__bbGame,v=g?.scene?.getScene('TitleScene')?.view;
    return !!v?.box&&v.box.getValue()===code&&location.hash==='';
  },code,{timeout:12000});
  pass('same-tab hashchange also opens inert preview',!(await S.page.evaluate(()=>window.__bbGame.scene.isActive('RunScene'))));
  assert.deepEqual(S.errors,[]);await S.close();

  const B=await newRecipient(POSTCARD_LINK_HASH+'BBPC1.%3Cscript%3E');
  await B.page.waitForFunction(()=>window.__bbGame?.scene?.getScene('TitleScene')?.view?.status?.main?.text?.includes('COULD NOT OPEN LINK'),
    null,{timeout:12000});
  const bad=await B.page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
    return {hash:location.hash,code:v.box.getValue(),run:g.scene.isActive('RunScene')};
  });
  pass('tampered link never starts or retains malicious fragment',bad.hash===''&&bad.code===''&&!bad.run);
  await B.close();
  console.log('POSTCARD_LINK_REAL_BROWSER_PASS',JSON.stringify({codeLength:code.length,unranked:true}));
}finally{await browser?.close();await closeHarness();}
