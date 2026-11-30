import {COURSE_USER_TRAITS,COURSE_TAG_PREFIX,validCourseTraitKey,
  readCourseUserTrait,writeCourseUserTrait,nextCourseUserTrait,
  biomeMaskBitCount} from '../../src/systems/ghost/CourseUserTraits.js';
import {courseKey} from '../../src/systems/ghost/GhostTape.js';
import {searchArchiveCourses} from '../../src/systems/ghost/CourseArchiveSearch.js';

const storage=()=>{
  const m=new Map();return {
    getItem:k=>m.has(k)?m.get(k):null,
    setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),
    keys:()=>[...m.keys()], values:()=>[...m.values()],
  };
};
const entry=(seed,biomeMask=0,favorites=[])=>({seed,biomeMask,key:courseKey(seed,biomeMask),favorites});

test('strict canonical courseKey encodes seed+mask; no malformed alias or duplicate tag identity',()=>{
  for(const [seed,mask] of [['alpha',0],['alpha',1],['a|b',0xffffffff],['ALPHA|0000000a',1],['a:b',1],['🎿',31]])
    expect(validCourseTraitKey(courseKey(seed,mask))).toBe(true);
  for(const key of ['','|00000000','ALPHA|0','ALPHA|FFFFFFFF',
    'ALPHA|00000001\n','ALPHA|000000000','ALPHA|not-hex'])
    expect(validCourseTraitKey(key)).toBe(false);
});

test('the entire curated trait cycle is bounded, explicit and removable',()=>{
  let current=null;const seen=[];
  for(let i=0;i<COURSE_USER_TRAITS.length;i++){
    current=nextCourseUserTrait(current);seen.push(current);
  }
  expect(seen).toEqual(COURSE_USER_TRAITS);
  expect(nextCourseUserTrait(current)).toBeNull();
  expect(nextCourseUserTrait('untrusted')).toBe('jumps');
});

test('user authored tags are device local, survive reload, isolate mask and clear on exact key',()=>{
  const st=storage(),a=courseKey('RUN',7),b=courseKey('RUN',8);
  expect(writeCourseUserTrait(st,a,'danger')).toBe(true);
  expect(readCourseUserTrait(st,a)).toBe('danger');
  expect(readCourseUserTrait(st,b)).toBeNull();
  expect(st.keys()).toEqual([COURSE_TAG_PREFIX+encodeURIComponent(a)]);
  expect(writeCourseUserTrait(st,a,null)).toBe(true);
  expect(readCourseUserTrait(st,a)).toBeNull();
  expect(st.keys()).toEqual([]);
  expect(writeCourseUserTrait(st,'bad','jumps')).toBe(false);
  expect(writeCourseUserTrait(st,a,'FAKE VERIFIED WIN')).toBe(false);
});

test('refused persistence and poisoned values never masquerade as saved user consent',()=>{
  const key=courseKey('a',1),st=storage();
  expect(readCourseUserTrait(null,key)).toBeNull();
  expect(writeCourseUserTrait(null,key,'danger')).toBe(false);
  st.setItem(COURSE_TAG_PREFIX+encodeURIComponent(key),'BAD');
  expect(readCourseUserTrait(st,key)).toBeNull();
  const blocked={getItem:()=>{throw Error('SecurityError');},setItem:()=>{throw Error('QuotaExceeded');},
    removeItem:()=>{throw Error('Denied');}};
  expect(readCourseUserTrait(blocked,key)).toBeNull();
  expect(writeCourseUserTrait(blocked,key,'safe')).toBe(false);
  expect(writeCourseUserTrait(blocked,key,null)).toBe(false);
});

test('mask variety is an exact 32-bit deterministic POPCOUNT, not terrain-visited evidence',()=>{
  for(const [mask,bits] of [[0,0],[1,1],[3,2],[7,3],[15,4],
    [0x80000000,1],[0xffffffff,32]])expect(biomeMaskBitCount(mask)).toBe(bits);
  for(const bad of [-1,0xffffffff+1,NaN,Infinity,1.5,null,'1'])
    expect(biomeMaskBitCount(bad)).toBeNull();
});

test('explicit tag filters and computed #bN/#mix/#base/#solo never invent gameplay measurements',()=>{
  const st=storage(),a=entry('ALPHA',7),b=entry('ALPHA',0),c=entry('BETA',1),d=entry('DELTA',0xffffffff);
  expect(writeCourseUserTrait(st,a.key,'danger')).toBe(true);
  expect(writeCourseUserTrait(st,c.key,'safe')).toBe(true);
  const rows=[a,b,c,d];
  const q=x=>searchArchiveCourses(rows,x,{storage:st});
  expect(q('#tag:danger')).toEqual([a]);
  expect(q('#tag:safe')).toEqual([c]);
  expect(q('#tag:tricks')).toEqual([]);
  expect(q('#b3')).toEqual([a]);
  expect(q('#b0')).toEqual([b]);
  expect(q('#b32')).toEqual([d]);
  expect(q('#mix')).toEqual([a,d]);
  expect(q('#base')).toEqual([b]);
  expect(q('#solo')).toEqual([c]);
  expect(q('#tag:not-real')).toEqual([]);
  expect(q('#hazards')).toEqual([]);
  expect(q('#b33')).toEqual([]);
  expect(q('#tag:dangerous')).toEqual([]);
  expect(q('alpha')).toEqual([a,b]);
});

test('duplicate canonical seed identity is excluded before reading tags or matching filters',()=>{
  const st=storage(),a=entry('A',7),b={...a},bad={...a,key:courseKey('A',8)};
  writeCourseUserTrait(st,a.key,'gates');
  expect(searchArchiveCourses([bad,a,b],'#tag:gates',{storage:st})).toEqual([a]);
  expect(searchArchiveCourses([a,b],'#b3',{storage:st})).toEqual([a]);
  expect(searchArchiveCourses([a,b],'#tag:danger',{storage:st})).toEqual([]);
});

test('maximally mixed enabled bits and real user tag are nonoverlapping archive layout text',async()=>{
  const {courseArchiveManagerLayout}=await import('../../src/ui/ShopLayout.js');
  const st=storage(),course=entry('VERY-LONG-CANONICAL-COURSE-SEED-ABC',0xffffffff);
  expect(writeCourseUserTrait(st,course.key,'danger')).toBe(true);
  const archives=[course,...Array.from({length:6},(_,i)=>entry(`OTHER-SEED-${i}`,i))];
  const l=courseArchiveManagerLayout({archives,selected:course.key,traitStorage:st});
  expect(l.rows.find(r=>r.kind==='archiveEntry'&&r.archiveKey===course.key).state)
    .toContain('B32');
  expect(l.rows.find(r=>r.kind==='archiveTag').state).toBe('DANGER');
  expect(l.rows.at(-1).y+8).toBeLessThanOrEqual(l.h-22);
  for(let i=0;i<l.texts.length;i++)for(let j=i+1;j<l.texts.length;j++){
    const a=l.texts[i],b=l.texts[j];
    expect(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h).toBe(false);
  }
});
