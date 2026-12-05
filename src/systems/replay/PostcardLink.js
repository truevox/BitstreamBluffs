/**
 * #74: opt-in client-only Playable Postcard links. Entire code lives in the
 * URL FRAGMENT (not the HTTP request). No fetch, storage, accounts or scripts.
 * Long postcards fall back to the existing copy-code / local-file path.
 * A link never starts gameplay: the Title view must still require OPEN.
 */
import {POSTCARD_PREFIX} from './Postcard.js';

export const POSTCARD_LINK_HASH='#bbpostcard=';
export const MAX_POSTCARD_LINK_CHARS=8192;
const CODE=/^BBPC1\.[A-Za-z0-9_-]+$/;
const fail=reason=>Object.freeze({ok:false,reason});

/** The generated URL intentionally excludes existing query strings, hashes,
 * credentials and tracking params. Only HTTPS production pages are shareable.
 */
export function makePostcardLink(code,locationLike){
  if(typeof code!=='string'||!code.startsWith(POSTCARD_PREFIX)||!CODE.test(code))return fail('invalid-code');
  if(code.length>MAX_POSTCARD_LINK_CHARS)return fail('too-large');
  let url;
  try {url=new URL(locationLike?.href);} catch{return fail('unavailable-origin');}
  if(url.protocol!=='https:'||url.username||url.password)return fail('https-required');
  url.search='';url.hash=POSTCARD_LINK_HASH+code;
  const link=url.toString();
  if(link.length>MAX_POSTCARD_LINK_CHARS)return fail('too-large');
  return Object.freeze({ok:true,url:link});
}

/**
 * Consume ONLY our own fragment once on Title entry; leave other hash routes
 * such as #bbghost= untouched. Fragment is removed from browser history
 * before any decoding, DOM/policy decision, or user gesture.
 * The CODE is still inert until existing PostcardOpenView explicitly opens it.
 */
export function consumePostcardLink({location:loc,history:hist}={}){
  const hash=loc?.hash;
  if(typeof hash!=='string'||!hash.startsWith(POSTCARD_LINK_HASH))return null;
  let result;
  const code=hash.slice(POSTCARD_LINK_HASH.length);
  if(code.length>MAX_POSTCARD_LINK_CHARS)result=fail('too-large');
  else if(!CODE.test(code))result=fail('invalid-code');
  else result=Object.freeze({ok:true,code});
  try{
    if(typeof hist?.replaceState==='function'&&typeof loc?.pathname==='string'){
      // No other query params or fragment from the received share survive.
      hist.replaceState(hist.state??null,'',loc.pathname);
    }
  }catch{/* In a restricted embed the preview still requires manual OPEN. */}
  return result;
}
