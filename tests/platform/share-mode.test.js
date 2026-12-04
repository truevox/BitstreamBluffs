import {ReadableStream,CompressionStream,DecompressionStream} from 'node:stream/web';
import {webcrypto} from 'node:crypto';
import {TextEncoder,TextDecoder} from 'node:util';
Object.defineProperty(globalThis,'ReadableStream',{value:ReadableStream,configurable:true});
Object.defineProperty(globalThis,'CompressionStream',{value:CompressionStream,configurable:true});
Object.defineProperty(globalThis,'DecompressionStream',{value:DecompressionStream,configurable:true});
Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
Object.defineProperty(globalThis,'TextEncoder',{value:TextEncoder,configurable:true});
Object.defineProperty(globalThis,'TextDecoder',{value:TextDecoder,configurable:true});
import {GHOST_TAPE_FORMAT,GHOST_TAPE_VERSION,GHOST_PHYSICS_VERSION} from '../../src/systems/ghost/GhostTape.js';
import {RUN_RANDOM_VERSION} from '../../src/systems/RunRandom.js';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {SIM_TICK_HZ} from '../../src/systems/SimClock.js';
import {createGhostLink,parseGhostLink,GhostLinkError} from '../../src/systems/ghost/GhostLink.js';
import {shareMode,itchPageUrl,shareText} from '../../src/platform/shareMode.js';
import {makePostcardLink,consumePostcardLink} from '../../src/systems/replay/PostcardLink.js';
import {openPostcardText} from '../../src/systems/replay/PostcardOpen.js';

const floatTrace=(triples=[[42,170,0],[55,180,.1]])=>Buffer.from(new Float32Array(triples.flat()).buffer).toString('base64');
const tape=()=>({
 format:GHOST_TAPE_FORMAT,version:GHOST_TAPE_VERSION,physicsVersion:GHOST_PHYSICS_VERSION,
 simTickHz:SIM_TICK_HZ,runRandomVersion:RUN_RANDOM_VERSION,edgeRows:'every-tick',
 seed:'abc-123',biomeMask:17,simRevision:SIM_REVISION,mode:'normal',dailyRuleId:null,dailyRuleSource:'seed-date',
 syncLevel:1,bsod:{leftEdgeX:30,initial:{wallX:-4500,wallSpeedPxS:300,accelerationPxS2:4}},
 controlLayout:'tricksRight',boosts:[],upgradeRanks:null,magnetsDrop:false,kodiaksOn:false,kodiakPackMode:'same',kodiakVersion:3,
 startPose:[42,170,0,0,0,0],random:{version:RUN_RANDOM_VERSION,physicsScramble:1,visualSled:2,visualFx:3,visualCamera:4},distanceM:12,score:24,cause:'crash',
 endTick:240,inputs:[[1,0,0],[100,2,0],[39,0,0]],checkpoints:[[120,42,170,0,0,0,0,0],[240,55,180,.1,1,2,0,24]],
 trace:floatTrace(),runId:'private:X',startedAt:1,endedAt:2,
});
afterEach(()=>{delete globalThis.__BB_SHARE_MODE__;delete globalThis.__BB_ITCH_PAGE_URL__;});

describe('share mode',()=>{
 test('defaults to url mode when defines are absent (Jest / unbundled dev)',()=>{
  expect(shareMode()).toBe('url');expect(itchPageUrl()).toBe('');
 });
 test('code mode and page url come from the build defines',()=>{
  globalThis.__BB_SHARE_MODE__='code';globalThis.__BB_ITCH_PAGE_URL__='https://x.itch.io/bb';
  expect(shareMode()).toBe('code');expect(itchPageUrl()).toBe('https://x.itch.io/bb');
  globalThis.__BB_SHARE_MODE__='url';expect(shareMode()).toBe('url');
 });
 test('share text layout, with and without a page url',()=>{
  expect(shareText('ghost','bbghost=1.a.b','https://x.itch.io/bb')).toBe(
   'Ride my ghost in Bitstream Bluffs! https://x.itch.io/bb\nIn the game: MORE → ENTER SEED → OPEN GHOST LINK, then paste:\nbbghost=1.a.b');
  expect(shareText('ghost','C','')).toBe('Ride my ghost in Bitstream Bluffs!\nIn the game: MORE → ENTER SEED → OPEN GHOST LINK, then paste:\nC');
  expect(shareText('postcard','BBPC1.x','').split('\n').pop()).toBe('BBPC1.x');
 });
});

describe('ghost code round-trips through the real parser',()=>{
 const code=async()=>new URL(await createGhostLink(tape(),'https://bitstream-bluffs.invalid/')).hash.slice(1);
 test.each([['bare',''],['hash','#']])('%s fragment is accepted',async(_n,pre)=>{
  const c=await code();expect(c).toMatch(/^bbghost=1\./);
  const got=await parseGhostLink(pre+c);
  expect(got.tape.seed).toBe('abc-123');expect(got.canCreditScore).toBe(false);
 });
 test('the last line of the copied text parses',async()=>{
  const c=await code();
  const got=await parseGhostLink(shareText('ghost',c,'https://x.itch.io/bb').split('\n').pop());
  expect(got.tape.seed).toBe('abc-123');
 });
 test('url-mode link still parses unchanged',async()=>{
  const got=await parseGhostLink(await createGhostLink(tape(),'https://simulate.sledhead.ing/'));
  expect(got.tape.seed).toBe('abc-123');
 });
 test('tampered or future-version bare code is rejected',async()=>{
  const c=await code();
  await expect(parseGhostLink(c.slice(0,-6)+'AAAAAA')).rejects.toBeInstanceOf(GhostLinkError);
  await expect(parseGhostLink('bbghost=2.zz')).rejects.toBeInstanceOf(GhostLinkError);
 });
});

describe('postcard share paths',()=>{
 test('url mode link unchanged; code mode copies the code on its own last line',()=>{
  expect(makePostcardLink('BBPC1.abc',{href:'https://simulate.sledhead.ing/?q=1'}).url).toBe('https://simulate.sledhead.ing/#bbpostcard=BBPC1.abc');
  expect(shareText('postcard','BBPC1.abc','').split('\n').pop()).toBe('BBPC1.abc');
 });
 test('the code line reaches the real open flow as a postcard attempt',async()=>{
  const r=await openPostcardText('BBPC1.abc',{identity:{rulesetId:'x'}});
  expect(r.ok).toBe(false);
  expect(r.reason).not.toBe('empty');
  const c=consumePostcardLink({location:new URL('https://a.b/#bbpostcard=BBPC1.abc'),history:{replaceState(){}}});
  expect(c.code).toBe('BBPC1.abc');
 });
});

describe('extractPastedCode (whole share message pasted)', () => {
  test('single-line input is returned unchanged', async () => {
    const { extractPastedCode } = await import('../../src/platform/shareMode.js');
    expect(extractPastedCode('  https://x.test/#bbghost=1.abc ', 'bbghost=')).toBe('  https://x.test/#bbghost=1.abc ');
    expect(extractPastedCode('BBPC1.abc', 'BBPC1.')).toBe('BBPC1.abc');
  });
  test('the full ghost and postcard messages yield their codes', async () => {
    const { extractPastedCode, shareText } = await import('../../src/platform/shareMode.js');
    expect(extractPastedCode(shareText('ghost', 'bbghost=1.ab.cd', 'https://x.itch.io/bsb'), 'bbghost=')).toBe('bbghost=1.ab.cd');
    expect(extractPastedCode(shareText('postcard', 'BBPC1.xyz', ''), 'BBPC1.').replace(/\s+/g, '')).toBe('BBPC1.xyz');
  });
  test('a wrapped code keeps its continuation lines', async () => {
    const { extractPastedCode } = await import('../../src/platform/shareMode.js');
    expect(extractPastedCode('BBPC1.abc\ndef\nghi', 'BBPC1.').replace(/\s+/g, '')).toBe('BBPC1.abcdefghi');
  });
});
