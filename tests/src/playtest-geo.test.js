/** #540: geolocation is retired; actual pre-alpha metrics continue without third-party IP disclosure. */
import { installPlaytestTelemetry } from '../../src/systems/PlaytestTelemetry.js';
import { createPlaytestUpload, QUEUE_KEY, PLAYER_KEY } from '../../src/systems/PlaytestUpload.js';
import { EVT } from '../../src/events.js';

const LEGACY_GEO_KEY = 'bb.playtest.geo.v1';
const disabledKey = 'bb.playtest.disabled.v1';
const uuid = '00000000-0000-4000-8000-000000000017';
const makeWin = ({hostname = 'simulate.sledhead.ing',search = '',storage = localStorage} = {}) => {
  const requests = [];
  const win = {
    location: {hostname,search},
    localStorage: storage,sessionStorage,
    crypto: {randomUUID:()=>uuid},
    fetch: async (url,opts) => {
      requests.push({url,opts});
      return {ok:true,json:async()=>({ok:true})};
    },
    document: {addEventListener(){},removeEventListener(){},hidden:false},
    addEventListener(){},removeEventListener(){},setInterval:()=>1,clearInterval(){},
  };
  const handlers = new Map();
  const game = {events:{on:(k,fn)=>handlers.set(k,fn),off(){},once(){}},loop:{actualFps:60}};
  return {win,requests,game,handlers};
};

beforeEach(()=>{localStorage.clear();sessionStorage.clear();});

test('production host keeps bounded event telemetry but never requests IP geography',async()=>{
  localStorage.setItem(LEGACY_GEO_KEY,JSON.stringify({at:1,geo:{country:'US',region:'VT'}}));
  const {win,requests,game,handlers}=makeWin();
  installPlaytestTelemetry(game,'2.25.35',win);
  expect(localStorage.getItem(LEGACY_GEO_KEY)).toBeNull();
  handlers.get(EVT.RUN_START)({dailyOfficial:false});
  handlers.get(EVT.RUN_END)({record:{score:12,distanceM:3}});
  await win.__bbPlaytest.flush();
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toContain('script.google.com');
  expect(requests[0].url).not.toContain('ipapi');
  const body=JSON.parse(requests[0].opts.body);
  expect(body).not.toHaveProperty('geo');
  expect(body.events.map(x=>x.type)).toEqual(['recording_start','runStart','run_end']);
});

test('two production-host reloads plus explicit playtest mode make zero geo requests',async()=>{
  const requests=[];
  for(const opts of [{},{},{hostname:'localhost',search:'?playtest=1'}]){
    const {win,game,handlers,requests:seen}=makeWin(opts);
    installPlaytestTelemetry(game,'test',win);
    handlers.get(EVT.RUN_START)({});
    await win.__bbPlaytest.flush();
    requests.push(...seen);
  }
  expect(requests).toHaveLength(3);
  expect(requests.every(x=>x.url.includes('script.google.com'))).toBe(true);
  expect(requests.every(x=>!Object.hasOwn(JSON.parse(x.opts.body),'geo'))).toBe(true);
});

test('persistent playtest opt-out removes cache and pending data with zero network requests',()=>{
  localStorage.setItem(LEGACY_GEO_KEY,JSON.stringify({at:1,geo:{country:'US'}}));
  localStorage.setItem(PLAYER_KEY,uuid);
  sessionStorage.setItem(QUEUE_KEY,'[]');
  const {win,game,requests}=makeWin({search:'?playtest=0'});
  installPlaytestTelemetry(game,'test',win);
  expect(localStorage.getItem(disabledKey)).toBe('1');
  expect(localStorage.getItem(LEGACY_GEO_KEY)).toBeNull();
  expect(localStorage.getItem(PLAYER_KEY)).toBeNull();
  expect(sessionStorage.getItem(QUEUE_KEY)).toBeNull();
  expect(win.__bbPlaytest).toBeUndefined();
  win.location.search='';
  installPlaytestTelemetry(game,'test',win);
  expect(requests).toHaveLength(0);
});

test('denied browser storage never emits geo and does not prevent telemetry boot',async()=>{
  const denied={getItem(){throw Error('denied');},setItem(){throw Error('denied');},removeItem(){throw Error('denied');}};
  const {win,requests,game,handlers}=makeWin({storage:denied});
  installPlaytestTelemetry(game,'test',win);
  handlers.get(EVT.RUN_START)({});
  await win.__bbPlaytest.flush();
  expect(requests).toHaveLength(1);
  const body=JSON.parse(requests[0].opts.body);
  expect(body).not.toHaveProperty('geo');
  expect(body).not.toHaveProperty('player');
});

test('previously queued geo is redacted without changing batch deduplication identity or events',async()=>{
  const old={schema:1,version:'2.25.17',session:'prior-session',player:uuid,
    geo:{country:'US',region:'VT'},batch:5,events:[{type:'runStart'}],dropped:0};
  sessionStorage.setItem(QUEUE_KEY,JSON.stringify([JSON.stringify(old)]));
  const {win,requests}=makeWin();
  const upload=createPlaytestUpload(win,'2.25.35');
  expect(upload.status().queued).toBe(1);
  expect(JSON.parse(JSON.parse(sessionStorage.getItem(QUEUE_KEY))[0])).not.toHaveProperty('geo');
  await upload.flush();
  expect(requests).toHaveLength(1);
  const resent=JSON.parse(requests[0].opts.body);
  expect(resent).not.toHaveProperty('geo');
  expect(resent.session).toBe(old.session);
  expect(resent.batch).toBe(old.batch);
  expect(resent.events).toEqual(old.events);
});

test('obsolete geoLookup option cannot reactivate geolocation',async()=>{
  const {win,requests}=makeWin();
  const upload=createPlaytestUpload(win,'test','https://example.test',{geoLookup:true});
  upload.add({type:'sample'});
  await upload.flush();
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe('https://example.test');
  expect(JSON.parse(requests[0].opts.body)).not.toHaveProperty('geo');
});
