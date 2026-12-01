'use strict';
/** P0 #442: secure local-only Electron shell, NOT a Steamworks/Cloud build. */
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {app,BrowserWindow,ipcMain,protocol,session,shell}=require('electron');
const {APP_ORIGIN,networkAllowed}=require('./secureAssets.cjs');
const QA=process.argv.includes('--bsb-desktop-qa');
const OFFLINE_QA=QA&&process.argv.includes('--bsb-offline-qa');
// QA must never touch a real desktop user's saved game, including IndexedDB.
const qaProfile=QA?fs.mkdtempSync(path.join(os.tmpdir(),'bsb-desktop-qa-')):null;
if(qaProfile){
  app.setPath('userData',qaProfile);
  app.on('will-quit',()=>{try{fs.rmSync(qaProfile,{recursive:true,force:true});}catch{}});
}
const {assetResponse}=require('./assetResponse.cjs');
const {createNativeSaveStore}=require('./nativeSaveStore.cjs');
const {registerSaveBridge}=require('./saveBridge.cjs');
const {createWindowOpenHandler,MAXI_SOUNDTRACK_URL}=require('./externalLinks.cjs');
// The one allow-listed external link opens in the system browser. QA never launches a browser.
const externalOpens=[];
const windowOpenHandler=createWindowOpenHandler(QA?url=>{externalOpens.push(url);}:url=>shell.openExternal(url));

// Register BEFORE ready. Crucial: corsEnabled avoids the 2026 custom-protocol
// cross-origin read advisory; bypassCSP remains false.
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{
  standard:true,secure:true,corsEnabled:true,supportFetchAPI:true,
  allowServiceWorkers:true,stream:true,
}}]);
app.enableSandbox();

function createWindow(){
  const window=new BrowserWindow({
    width:1280,height:720,minWidth:720,minHeight:405,backgroundColor:'#05060f',
    title:'Bitstream Bluffs',autoHideMenuBar:true,show:false,
    webPreferences:{
      nodeIntegration:false,contextIsolation:true,sandbox:true,
      preload:path.join(__dirname,'preload.cjs'),
      webSecurity:true,allowRunningInsecureContent:false,
      webviewTag:false,experimentalFeatures:false,
    },
  });
  window.webContents.setWindowOpenHandler(windowOpenHandler);
  window.webContents.on('will-navigate',(event)=>event.preventDefault());
  window.webContents.on('will-attach-webview',(event)=>event.preventDefault());
  window.once('ready-to-show',()=>window.show());
  return window;
}

app.whenReady().then(async()=>{
  const dist=app.isPackaged?path.join(app.getAppPath(),'dist'):path.resolve(__dirname,'../dist');
  const ses=session.defaultSession;
  if(OFFLINE_QA)ses.enableNetworkEmulation({offline:true});
  ses.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  ses.setPermissionCheckHandler(()=>false);
  ses.webRequest.onBeforeRequest(({url,method},callback)=>{
    callback({cancel:!networkAllowed(url,method)});
  });
  // Stream directly from the admitted build path. No file:// network exception.
  protocol.handle('app',(request)=>assetResponse(dist,request));
  // P0 #443: the ONLY IPC surface (3 fixed channels, sender-origin checked).
  registerSaveBridge(ipcMain,{store:createNativeSaveStore(app.getPath('userData'))});
  const win=createWindow();
  await win.loadURL(APP_ORIGIN+'/');
  if(QA) {
    // QA runs a real sandboxed renderer and exits with a nonzero result on failure.
    try {
      const outcome=await win.webContents.executeJavaScript(`(async()=>{
        const until=async(test)=>{for(let i=0;i<300;i++){if(test())return true;await new Promise(r=>setTimeout(r,50));}return false;};
        const booted=await until(()=>window.__bbGame?.scene?.isActive('TitleScene'));
        if(!booted)return {ok:false,reason:'title-boot-timeout'};
        const state={origin:location.origin,node:typeof process,require:typeof require,
          nativeFile:typeof window.require,secure:window.isSecureContext,
          title:window.__bbGame.scene.isActive('TitleScene'),
          bridgeKeys:Object.keys(window.bbNativeSave||{}).sort().join(','),ipcRenderer:typeof window.ipcRenderer};
        // Real sandboxed preload round trip into the disposable QA profile.
        const b=window.bbNativeSave;
        state.bridgeRoundtrip=!!b&&JSON.stringify([await b.write('qa/smoke','v\u96ea'),await b.read('qa/smoke'),
          await b.read('../escape'),await b.remove('qa/smoke'),await b.read('qa/smoke')])===JSON.stringify([
          {ok:true},{ok:true,found:true,value:'v\u96ea'},{ok:false,code:'invalid-key'},{ok:true},{ok:true,found:false,value:null}]);
        window.__bbGame.scene.getScene('TitleScene').startRun('desktop-security-smoke');
        state.run=await until(()=>window.__bbGame.scene.isActive('RunScene')&&
          window.__bbGame.scene.getScene('RunScene')?.sled?.body);
        state.leakStatus=(await fetch('app://game/.env')).status;
        state.noWindow=window.open('https://invalid.example/')===null;
        // The allow-listed soundtrack link must still open NO Electron window.
        state.noSoundtrackWindow=window.open(${JSON.stringify(MAXI_SOUNDTRACK_URL)},'_blank','noopener,noreferrer')===null;
        return {ok:state.leakStatus===404&&state.noWindow===true&&state.noSoundtrackWindow===true&&state.origin==='app://game'&&state.node==='undefined'&&
          state.require==='undefined'&&state.nativeFile==='undefined'&&state.ipcRenderer==='undefined'&&
          state.bridgeKeys==='read,remove,write'&&state.bridgeRoundtrip===true&&
          state.secure===true&&state.title===true&&state.run===true,state};
      })()`);
      // Only the exact allow-listed URL reached the (stubbed) system-browser opener.
      await new Promise(r=>setTimeout(r,100));
      if(outcome.state)outcome.state.externalOpens=externalOpens.slice();
      outcome.ok=outcome.ok&&externalOpens.length===1&&externalOpens[0]===MAXI_SOUNDTRACK_URL;
      console.log('BSB_DESKTOP_SECURITY_SMOKE',JSON.stringify(outcome));
      app.exit(outcome.ok?0:2);
    } catch(err) {console.error('BSB_DESKTOP_SECURITY_SMOKE_FAIL',err);app.exit(3);}
  }
}).catch(err=>{console.error('BSB_DESKTOP_BOOT_FAIL',err);app.exit(4);});

app.on('web-contents-created',(_evt,contents)=>{
  contents.setWindowOpenHandler(windowOpenHandler);
  contents.on('will-attach-webview',(event)=>event.preventDefault());
});
app.on('window-all-closed',()=>app.quit());
