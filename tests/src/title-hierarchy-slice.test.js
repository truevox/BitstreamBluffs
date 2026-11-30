/** #494 first slice: actual native-pixel geometry, not manual pixel guesses. */
import { ellipsize } from '../../src/ui/PixelFont.js';
import { DailyPatch } from '../../src/systems/DailyPatch.js';
import { TITLE_BANDS, TITLE_SAVE_ACTIONS, SCREEN, titleMenuLayout, titleMenuTextLayout,
  insideScreen, overlaps } from '../../src/ui/MissionsLayout.js';

const titleRows=(rule='FEATHERWEIGHT')=>[
  {label:'START RUN', primary:true},
  {label:'DAILY RUN', sub:rule},
  {label:'ENTER SEED', sub:'GHOST LINK'},
  {label:'PROFILE'},
  {label:'LEADERBOARD'},
  {label:'SETTINGS'},
];

test('all six real Title labels and worst-case Daily subtitles are disjoint at native 480x270',()=>{
  const g=titleMenuLayout(6);
  expect(g.fits).toBe(true);
  expect(g.scale).toBe(2);
  // Check every shipped Daily rule, not a handpicked sample. TitleScene
  // uses exactly the same 76-pixel font-aware clipping before construction.
  for(const rule of DailyPatch.RULES){
    const clipped = ellipsize(rule.name.toUpperCase(),76);
    for(const {row,label,sub} of titleMenuTextLayout(titleRows(clipped))){
      expect(insideScreen(row,SCREEN)).toBe(true);
      expect(insideScreen(label,SCREEN)).toBe(true);
      expect(overlaps(label,row)).toBe(true);
      if(sub){
        expect(insideScreen(sub,SCREEN)).toBe(true);
        expect(overlaps(label,sub,5)).toBe(false);
      }
    }
  }
});

test('regression: full SEED / GHOST LINK copy overlaps the 2x ENTER SEED glyphs',()=>{
  const current=titleMenuTextLayout(titleRows())[2];
  const old=titleMenuTextLayout(titleRows().map(x=>x.label==='ENTER SEED'
    ?{...x,sub:'SEED / GHOST LINK'}:x))[2];
  expect(overlaps(current.label,current.sub,5)).toBe(false);
  expect(overlaps(old.label,old.sub,5)).toBe(true);
});

test('save resume / old-save backup are directly above START, disjoint, and out of the rider centre',()=>{
  const {resume,backup}=TITLE_SAVE_ACTIONS;
  const menu=titleMenuLayout(6);
  for(const [id,b] of Object.entries(TITLE_SAVE_ACTIONS)){
    expect(insideScreen(b)).toBe(true);
    expect(b.x).toBe(menu.x);
    expect(b.w).toBe(menu.w);
    expect(b.x+b.w).toBeLessThanOrEqual(TITLE_BANDS.card.x-90);
    for(const k of ['logo','tagline','card','menu','jukebox','help','hint']){
      expect([id,k,overlaps(b,TITLE_BANDS[k])]).toEqual([id,k,false]);
    }
  }
  expect(overlaps(resume,backup)).toBe(false);
  expect(resume.y+resume.h).toBeLessThanOrEqual(menu.y);
  expect(menu.y-(resume.y+resume.h)).toBeLessThanOrEqual(4);
  expect(backup.y+backup.h).toBeLessThanOrEqual(resume.y);
});
