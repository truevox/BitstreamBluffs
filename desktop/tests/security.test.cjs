'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {APP_ORIGIN,CSP,resolveAsset,networkAllowed}=require('../secureAssets.cjs');

async function withRoot(cb){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-electron-gate-'));
  try{
    fs.mkdirSync(path.join(temp,'assets'));
    fs.writeFileSync(path.join(temp,'index.html'),'HTML');
    fs.writeFileSync(path.join(temp,'assets','main-X.js'),'JS');
    fs.writeFileSync(path.join(temp,'.env'),'secret');
    fs.symlinkSync('/etc/passwd',path.join(temp,'leak'));
    return await cb(temp);
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
}
test('only app://game packaged files and clean directory-relative assets are served',()=>withRoot(root=>{
  assert.equal(APP_ORIGIN,'app://game');
  assert.equal(resolveAsset(root,'app://game/'),path.join(root,'index.html'));
  assert.equal(resolveAsset(root,'app://game/index.html'),path.join(root,'index.html'));
  assert.equal(resolveAsset(root,'app://game/assets/main-X.js'),path.join(root,'assets','main-X.js'));
  for(const url of [
    'file:///etc/passwd','http://game/index.html','app://other/index.html','app://game.evil.com/index.html',
    'app://user:pw@game/index.html','app://game:123/index.html','app://game/.env',
    'app://game/leak','app://game/assets','app://game/missing.html','app://game/%2eenv',
    'app://game/assets/%2e%2e/%2eenv','app://game/%2fetc/passwd','app://game/a%5cb',
    'app://game/index.html?x=1','app://game//index.html','app://game/%00foo',
    'app://game/%252e%252e/something',
  ])assert.equal(resolveAsset(root,url),null,url);
}));
test('symlinks in intermediate directories are rejected, even if target is under dist',()=>withRoot(root=>{
  fs.symlinkSync(path.join(root,'assets'),path.join(root,'alias'));
  assert.equal(resolveAsset(root,'app://game/alias/main-X.js'),null);
}));
test('external network is narrowly restricted to owned original-music GETs',()=>{
  assert.equal(networkAllowed('app://game/index.html','GET'),true);
  assert.equal(networkAllowed('app://game/index.html','POST'),false);
  assert.equal(networkAllowed('https://bsb-audio.bearcave.win/releases/20261124/packs/music.ogg','GET'),true);
  for(const url of [
    'https://bsb-audio.bearcave.win.evil.net/releases/a.ogg',
    'http://bsb-audio.bearcave.win/releases/a.ogg',
    'https://bsb-audio.bearcave.win/other/secret',
    'https://bsb-audio.bearcave.win/releases/a.ogg?uid=123',
    'https://openai.com','file:///etc/passwd', 'https://google.com',
  ])assert.equal(networkAllowed(url,'GET'),false,url);
  assert.equal(networkAllowed('https://bsb-audio.bearcave.win/releases/song.ogg','POST'),false);
});
test('CSP forbids eval, remote scripts, web embeds and object execution',()=>{
  assert.match(CSP,/script-src 'self'/);
  assert.match(CSP,/object-src 'none'/);
  assert.match(CSP,/frame-src 'none'/);
  assert.match(CSP,/form-action 'none'/);
  assert.ok(!CSP.includes('unsafe-eval'));
  assert.ok(!CSP.includes('unsafe-inline; script'));
  assert.ok(!CSP.includes('https:\/\/\*'));
});
const {assetResponse}=require('../assetResponse.cjs');
test('streamed file responses have correct module MIME and restrictive HTML CSP',async()=>withRoot(async root=>{
  const html=assetResponse(root,new Request('app://game/'));
  assert.equal(html.status,200);
  assert.match(html.headers.get('content-type'),/text\/html/);
  assert.equal(html.headers.get('content-security-policy'),CSP);
  assert.equal(await html.text(),'HTML');
  const module=assetResponse(root,new Request('app://game/assets/main-X.js'));
  assert.match(module.headers.get('content-type'),/text\/javascript/);
  assert.equal(await module.text(),'JS');
  const traversal=assetResponse(root,new Request('app://game/leak'));
  assert.equal(traversal.status,404);
}));
test('range responses do not leak bytes outside the admitted file',async()=>withRoot(async root=>{
  const req=new Request('app://game/index.html',{headers:{Range:'bytes=1-2'}});
  const response=assetResponse(root,req);
  assert.equal(response.status,206);
  assert.equal(response.headers.get('content-range'),'bytes 1-2/4');
  assert.equal(await response.text(),'TM');
  const bad=assetResponse(root,new Request('app://game/index.html',{headers:{Range:'bytes=200-300'}}));
  assert.equal(bad.status,416);
}));

// ---- P0 #443: the renderer privilege surface is now EXACTLY one reviewed bridge ----
const main=fs.readFileSync(path.join(__dirname,'../main.cjs'),'utf8');
const strip=src=>src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
test('BrowserWindow privilege flags are unchanged and the preload is the one reviewed file',()=>{
  const code=strip(main);
  assert.equal((code.match(/new BrowserWindow\(/g)||[]).length,1);
  for(const flag of ['nodeIntegration:false','contextIsolation:true','sandbox:true','webSecurity:true',
    'allowRunningInsecureContent:false','webviewTag:false','experimentalFeatures:false'])
    assert.equal(code.split(flag).length-1,1,flag);
  for(const bad of [/nodeIntegration:\s*true/,/contextIsolation:\s*false/,/sandbox:\s*false/,/webSecurity:\s*false/,
    /nodeIntegrationInWorker/,/nodeIntegrationInSubFrames/,/enableRemoteModule/,/webviewTag:\s*true/,/--no-sandbox/,
    /disable-web-security/,/bypassCSP:\s*true/,/additionalArguments/,/sessionStorage|partition/])
    assert.doesNotMatch(code,bad,String(bad));
  assert.equal((code.match(/preload\s*:/g)||[]).length,1);
  assert.match(code,/preload:path\.join\(__dirname,'preload\.cjs'\)/);
  assert.deepEqual(fs.readdirSync(path.join(__dirname,'..')).filter(f=>/preload/i.test(f)),['preload.cjs']);
  // Navigation, popup, webview and permission locks remain.
  // Window opens go through the single allow-list handler, which always returns deny (externalLinks.test.cjs).
  assert.equal((code.match(/setWindowOpenHandler\(/g)||[]).length,2);
  assert.equal((code.match(/setWindowOpenHandler\(windowOpenHandler\)/g)||[]).length,2);
  for(const lock of ["require('./externalLinks.cjs')","event.preventDefault()","will-attach-webview",
    'setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false))','setPermissionCheckHandler(()=>false)'])
    assert.ok(code.includes(lock),lock);
  assert.ok(code.includes("will-navigate"));
});
test('main registers IPC only through registerSaveBridge, with exactly three channels',()=>{
  const code=strip(main);
  assert.doesNotMatch(code,/ipcMain\.(on|once|handleOnce|addListener|removeHandler)/);
  assert.doesNotMatch(code,/ipcMain\.handle\(/);
  assert.equal((code.match(/ipcMain/g)||[]).length,2); // require + one registerSaveBridge call
  assert.equal((code.match(/registerSaveBridge\(ipcMain,/g)||[]).length,1);
  // The ONLY shell use is the reviewed system-browser hand-off for the allow-listed soundtrack URL.
  const allowedShell='url=>shell.openExternal(url)';
  assert.equal(code.split(allowedShell).length-1,1);
  assert.doesNotMatch(code.split(allowedShell).join(''),/remote|shell\.|dialog\.|child_process|webContents\.send|postMessage|MessageChannelMain|utilityProcess/);
  const bridge=require('../saveBridge.cjs');
  assert.deepEqual(Object.values(bridge.CHANNELS).sort(),['bb-native-save:read','bb-native-save:remove','bb-native-save:write']);
  const registered=[];
  bridge.registerSaveBridge({handle:(c)=>registered.push(c)},{store:{}});
  assert.deepEqual(registered.sort(),Object.values(bridge.CHANNELS).sort());
  assert.equal(bridge.trustedSender({senderFrame:{url:APP_ORIGIN+'/',parent:null}}),true);
});
test('preload exposes only the allow-listed API and no raw Electron/Node primitives',()=>{
  const src=strip(fs.readFileSync(path.join(__dirname,'../preload.cjs'),'utf8'));
  assert.deepEqual([...src.matchAll(/require\(([^)]*)\)/g)].map(m=>m[1]),["'electron'"]);
  assert.deepEqual([...src.matchAll(/exposeInMainWorld\(([^,]*),/g)].map(m=>m[1]),["'bbNativeSave'"]);
  assert.equal((src.match(/ipcRenderer\./g)||[]).length,1);
  assert.match(src,/ipcRenderer\.invoke\(channel,\.\.\.args\)/);
  assert.doesNotMatch(src,/ipcRenderer\.(send|sendSync|on|once|postMessage|sendTo|sendToHost)|exposeInMainWorld\([^)]*ipcRenderer|process\.|require\(['"](fs|path|os|child_process)|eval\(|new Function|window\.|globalThis/);
});
