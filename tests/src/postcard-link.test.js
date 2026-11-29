/** #74 fragment-only clickable postcard link. No auto-execution or upload. */
import {makePostcardLink,consumePostcardLink,MAX_POSTCARD_LINK_CHARS,POSTCARD_LINK_HASH} from '../../src/systems/replay/PostcardLink.js';

const ORIGIN={href:'https://simulate.sledhead.ing/?utm_source=tracker#old'};
const CODE='BBPC1.a_99-Z';
const incoming=(url)=>{
  const loc=new URL(url),calls=[];
  const hist={state:{unrelated:true},replaceState:(state,title,to)=>calls.push({state,title,to})};
  const result=consumePostcardLink({location:loc,history:hist});
  return {result,calls};
};

test('outgoing link contains code ONLY in a fragment, removing old query and fragment',()=>{
  const result=makePostcardLink(CODE,ORIGIN);
  expect(result).toEqual({ok:true,url:'https://simulate.sledhead.ing/#bbpostcard=BBPC1.a_99-Z'});
  const url=new URL(result.url);
  expect(url.search).toBe('');
  expect(url.pathname).toBe('/');
  expect(url.hash).toBe(POSTCARD_LINK_HASH+CODE);
  expect(result.url).not.toContain('utm_');
});

test('safe fragment remains inert: Title consumes and clears it, never decoding or launching',()=>{
  const link=makePostcardLink(CODE,ORIGIN);
  const {result,calls}=incoming(link.url);
  expect(result).toEqual({ok:true,code:CODE});
  expect(calls).toEqual([{state:{unrelated:true},title:'',to:'/'}]);
  expect(result).not.toHaveProperty('descriptor');
  expect(result).not.toHaveProperty('run');
});

test('leave original #bbghost route, unrelated URLs and query fragments untouched',()=>{
  for(const hash of ['', '#bbghost=abc', '#autoplay=true', '#postcard=abc']){
    const {result,calls}=incoming('https://simulate.sledhead.ing/'+hash);
    expect(result).toBeNull();expect(calls).toEqual([]);
  }
});

test('incoming arbitrary hostile or oversize strings are rejected and removed from history',()=>{
  for(const part of ['javascript:alert(1)','BBPC1.<script>','BBPC1.hello%2fworld','BBPC1.abc&go=1',
    'BBPC1.'+'A'.repeat(MAX_POSTCARD_LINK_CHARS)]){
    const {result,calls}=incoming('https://simulate.sledhead.ing/'+POSTCARD_LINK_HASH+part);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/invalid-code|too-large/);
    expect(calls).toHaveLength(1);
    expect(calls[0].to).toBe('/');
  }
});

test('refuse nonsecure origin, username+password, invalid code, and excessive URL length',()=>{
  for(const href of ['http://simulate.sledhead.ing/','file:///tmp/game.html','javascript:alert(1)',
    'https://admin:password@simulate.sledhead.ing/','app://game/']){
    expect(makePostcardLink(CODE,{href}).ok).toBe(false);
  }
  for(const code of ['','hi','BBPC1.bad=','BBPC1.abc%2F','BBPC1.abc#bad'])
    expect(makePostcardLink(code,ORIGIN)).toEqual({ok:false,reason:'invalid-code'});
  expect(makePostcardLink('BBPC1.'+'A'.repeat(MAX_POSTCARD_LINK_CHARS),ORIGIN).reason).toBe('too-large');
  expect(makePostcardLink(CODE,{href:'https://simulate.sledhead.ing/'+'x'.repeat(MAX_POSTCARD_LINK_CHARS)}).reason).toBe('too-large');
});

test('unexpected browser objects do not throw or initiate a fetch',()=>{
  expect(makePostcardLink(CODE,null)).toEqual({ok:false,reason:'unavailable-origin'});
  const result=consumePostcardLink({location:{hash:POSTCARD_LINK_HASH+CODE,pathname:'/game'},history:{replaceState:()=>{throw Error('restricted');}}});
  expect(result).toEqual({ok:true,code:CODE});
  expect(consumePostcardLink({location:{hash:null}})).toBeNull();
});
