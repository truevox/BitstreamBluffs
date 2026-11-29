'use strict';
/** Pure URL-to-packaged-asset admission. Never serve filesystem paths from a URL. */
const path = require('node:path');
const fs = require('node:fs');

const APP_ORIGIN='app://game';
function resolveAsset(root, requestUrl) {
  let url;
  try { url=new URL(requestUrl); } catch { return null; }
  if(url.protocol!=='app:' || url.hostname!=='game' || url.port || url.username || url.password) return null;
  if(url.search) return null;
  let decoded;
  try { decoded=decodeURIComponent(url.pathname); } catch { return null; }
  // A decoded URL can contain a second escaped path; reject rather than reparse.
  if(!decoded.startsWith('/') || /[\\\0%]/.test(decoded) || decoded.includes('//')) return null;
  const segments=decoded==='/' ? ['index.html'] : decoded.slice(1).split('/');
  if(segments.length>24 || segments.some(x=>!x || x==='.' || x==='..' || x.startsWith('.'))) return null;
  const basedir=path.resolve(root);
  let cursor=basedir;
  try {
    for (const part of segments) {
      cursor=path.join(cursor,part);
      if (!cursor.startsWith(basedir+path.sep)) return null;
      const info=fs.lstatSync(cursor);
      if(info.isSymbolicLink()) return null; // no indirection out of the build directory
    }
    if(!fs.statSync(cursor).isFile()) return null;
    return cursor;
  } catch { return null; }
}

const CSP=[
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: https://bsb-audio.bearcave.win",
  "connect-src 'self' https://bsb-audio.bearcave.win",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

/** Deliberately one named source for original owned music, no web navigation. */
function networkAllowed(requestUrl, method='GET') {
  let url;
  try { url=new URL(requestUrl); } catch { return false; }
  if(url.protocol==='app:' && url.hostname==='game') return method==='GET';
  return method==='GET' && url.protocol==='https:' &&
    url.hostname==='bsb-audio.bearcave.win' && !url.port &&
    url.pathname.startsWith('/releases/') && !url.username && !url.password &&
    !url.search && !url.hash;
}
module.exports={APP_ORIGIN,CSP,resolveAsset,networkAllowed};
