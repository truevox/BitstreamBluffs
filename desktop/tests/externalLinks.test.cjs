'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {MAXI_SOUNDTRACK_URL,ALLOWED,allowedExternal,createWindowOpenHandler}=require('../externalLinks.cjs');

test('allow-list is exactly the one soundtrack URL, mirrored from src/ui/ExternalLink.js',()=>{
  assert.deepEqual([...ALLOWED],[MAXI_SOUNDTRACK_URL]);
  assert.equal(Object.isFrozen(ALLOWED),true);
  const src=fs.readFileSync(path.join(__dirname,'..','..','src','ui','ExternalLink.js'),'utf8');
  const m=/export const MAXI_SOUNDTRACK_URL = '([^']+)';/.exec(src);
  assert.ok(m,'constant present in src/ui/ExternalLink.js');
  assert.equal(m[1],MAXI_SOUNDTRACK_URL);
});
test('exact URL goes to the system browser once and still opens no Electron window',()=>{
  const opened=[];const handler=createWindowOpenHandler(u=>{opened.push(u);});
  assert.deepEqual(handler({url:MAXI_SOUNDTRACK_URL}),{action:'deny'});
  assert.deepEqual(opened,[MAXI_SOUNDTRACK_URL]);
});
test('lookalikes, other schemes and malformed input are refused without calling the opener',()=>{
  const opened=[];const handler=createWindowOpenHandler(u=>{opened.push(u);});
  for(const url of [
    'http://www.youtube.com/playlist?list=PLKp-4GRgvkqk',
    'https://youtube.com/playlist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com.evil.example/playlist?list=PLKp-4GRgvkqk',
    'https://evil.example/?u=https://www.youtube.com/playlist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com@evil.example/playlist?list=PLKp-4GRgvkqk',
    'https://user@www.youtube.com/playlist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com:444/playlist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com/playlist?list=PLKp-4GRgvkqk&x=1',
    'https://www.youtube.com/playlist?list=PLKp-4GRgvkqk#t',
    'https://www.youtube.com/playlist?list=OTHERLIST',
    'https://www.youtube.com/PLAYLIST?list=PLKp-4GRgvkqk',
    'https://WWW.YOUTUBE.COM/playlist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com/%70laylist?list=PLKp-4GRgvkqk',
    'https://www.youtube.com/playlist?list=PLKp-4GRgvkqk ',
    'javascript:alert(1)','file:///etc/passwd','app://game/index.html','',null,undefined,42,
    'https://www.youtube.com/playlist?list='+'x'.repeat(300),
  ]){
    assert.deepEqual(handler({url}),{action:'deny'},String(url));
    assert.equal(allowedExternal(url),null,String(url));
  }
  assert.deepEqual(handler(),{action:'deny'});
  assert.deepEqual(opened,[]);
});
test('a throwing or rejecting opener never escapes the handler',async()=>{
  assert.deepEqual(createWindowOpenHandler(()=>{throw Error('x');})({url:MAXI_SOUNDTRACK_URL}),{action:'deny'});
  assert.deepEqual(createWindowOpenHandler(()=>Promise.reject(Error('x')))({url:MAXI_SOUNDTRACK_URL}),{action:'deny'});
  await new Promise(r=>setImmediate(r));
});
test('main.cjs: shell is used only for openExternal via the allow-list handler; every window-open handler is it',()=>{
  const main=fs.readFileSync(path.join(__dirname,'..','main.cjs'),'utf8');
  const shellUses=main.match(/\bshell\.[A-Za-z]+/g)||[];
  assert.deepEqual([...new Set(shellUses)],['shell.openExternal']);
  assert.equal(shellUses.length,1);
  assert.match(main,/createWindowOpenHandler\(QA\?url=>\{externalOpens\.push\(url\);\}:url=>shell\.openExternal\(url\)\)/);
  const handlers=main.match(/setWindowOpenHandler\(([^)]*)\)/g)||[];
  assert.equal(handlers.length,2);
  for(const h of handlers)assert.equal(h,'setWindowOpenHandler(windowOpenHandler)');
  assert.match(main,/on\('will-navigate',\(event\)=>event\.preventDefault\(\)\)/);
  assert.doesNotMatch(main,/action:'allow'/);
});
