'use strict';
/** Electron custom scheme: stream only admitted assets from bundled dist. */
const {createReadStream,statSync}=require('node:fs');
const {Readable}=require('node:stream');
const {extname}=require('node:path');
const {CSP,resolveAsset}=require('./secureAssets.cjs');
const MIME=Object.freeze({
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8',
  '.webmanifest':'application/manifest+json','.svg':'image/svg+xml',
  '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp',
  '.gif':'image/gif','.ico':'image/x-icon','.ogg':'audio/ogg','.mp3':'audio/mpeg',
  '.wav':'audio/wav','.woff':'font/woff','.woff2':'font/woff2',
  '.wasm':'application/wasm','.map':'application/json',
});
function assetResponse(root,request) {
  if(request.method!=='GET' && request.method!=='HEAD')return new Response('Method not allowed',{status:405});
  const file=resolveAsset(root,request.url);
  if(!file)return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  const st=statSync(file);
  const headers=new Headers({
    'Content-Type':MIME[extname(file).toLowerCase()]||'application/octet-stream',
    'X-Content-Type-Options':'nosniff',
    'Accept-Ranges':'bytes',
  });
  if(file.endsWith('.html'))headers.set('Content-Security-Policy',CSP);
  let start=0,end=st.size?st.size-1:0,status=200;
  const range=request.headers.get('range');
  if(range){
    const match=/^bytes=(\d+)-(\d*)$/.exec(range);
    if(!match)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${st.size}`}});
    start=Number(match[1]);end=match[2]!==''?Number(match[2]):st.size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=st.size)
      return new Response(null,{status:416,headers:{'Content-Range':`bytes */${st.size}`}});
    end=Math.min(end,st.size-1);status=206;
    headers.set('Content-Range',`bytes ${start}-${end}/${st.size}`);
  }
  headers.set('Content-Length',String(st.size===0?0:end-start+1));
  if(request.method==='HEAD'||st.size===0)return new Response(null,{status,headers});
  return new Response(Readable.toWeb(createReadStream(file,{start,end})),{status,headers});
}
module.exports={MIME,assetResponse};
