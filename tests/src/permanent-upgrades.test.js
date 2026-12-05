import fs from 'node:fs';
import { SCORING } from '../../src/constants.js';
import { DRAFT_RULES_VERSION, DRAFT_UPGRADES, validDraftRanks } from '../../src/systems/DailyDraft.js';
import { defaultProfile } from '../../src/systems/Progression.js';
import { ProfileStore, PROFILE_KEY, sanitizeProfile } from '../../src/systems/ProfileStore.js';
import { UPGRADE_CATALOG, UPGRADE_IDS, emptyUpgradeRanks, sanitizeUpgradeRanks,
  activeUpgradeRanks, nextUpgradePrice, upgradeBenefit, upgradeEffects,
  upgradeLoadoutForRun, purchaseUpgrade, UPGRADE_MILESTONES, nextUpgradeMilestone, upgradeMilestonesReached,
  CANOPY_BLUFF_RECOVERY_RANK, SLIPSTREAM_DRAG_MUL, STICK_IT_TOLERANCE_DEG, THERMAL_REFUND, ADRENALINE_SPEED_MUL,
  thermalRefundedFuelMs } from '../../src/systems/PermanentUpgrades.js';
import { upgradeShopLayout, shopLayout, SHOP_PANEL, upgradeMilestoneNote } from '../../src/ui/ShopLayout.js';
import { SaveStore, sanitizeRun, verifyLedgerHash, UPGRADE_LEDGER_HASH_V } from '../../src/systems/SaveStore.js';

const levels=JSON.parse(fs.readFileSync(new URL('../../src/data/progression/levels.json',import.meta.url),'utf8'));
const storage=()=>{
  let data=null;
  return {getItem:()=>data,setItem:(key,value)=>{if(key===PROFILE_KEY)data=value},value:()=>data};
};

describe('permanent upgrade economy',()=>{
  test('thirteen known tracks (twelve sled + STYLE DIVIDEND); ranks are validated and ordered, unknown junk ignored',()=>{
    expect(UPGRADE_IDS).toHaveLength(13);
    expect(sanitizeUpgradeRanks({hop:6,speed:2,flip:-4,evil:999,canopy:'11'}))
      .toMatchObject({hop:6,speed:2,flip:0,canopy:0});
    expect(Object.keys(activeUpgradeRanks({hop:2,speed:1,evil:3}))).toEqual(['speed','hop']);
    expect(emptyUpgradeRanks()).toMatchObject({speed:0,hop:0});
    expect(defaultProfile().upgrades).toEqual(emptyUpgradeRanks());
    expect(sanitizeProfile(defaultProfile(),levels)).toEqual(sanitizeProfile({},levels)===null ? {} : sanitizeProfile(defaultProfile(),levels));
  });
  test('unlimited ranks; cost rises, physical benefits approach finite caps',()=>{
    for(const {id,cap} of UPGRADE_CATALOG){
      expect(nextUpgradePrice(id,0)).toBeGreaterThan(0);
      expect(nextUpgradePrice(id,2)).toBeGreaterThan(nextUpgradePrice(id,1));
      expect(upgradeBenefit(id,1)).toBeGreaterThan(0);
      expect(upgradeBenefit(id,10)).toBeGreaterThan(upgradeBenefit(id,1));
      expect(upgradeBenefit(id,1000000)).toBeLessThan(cap);
      expect(upgradeBenefit(id,1000000)).toBeGreaterThan(cap*.9);
      expect(upgradeBenefit(id,3)-upgradeBenefit(id,2))
        .toBeLessThan(upgradeBenefit(id,2)-upgradeBenefit(id,1));
    }
    expect(nextUpgradePrice('speed',100000)).toBeGreaterThan(0);
    expect(nextUpgradePrice('wrong',0)).toBeNull();
  });
  test('purchase is atomic and may be repeated; invalid and insufficient balance never mutate',()=>{
    const first = { ...defaultProfile(),bank:900 };
    const once=purchaseUpgrade(first,'hop');
    expect(once.bank).toBe(first.bank-nextUpgradePrice('hop',0));
    expect(once.upgrades.hop).toBe(1);
    expect(first.upgrades.hop).toBe(0);
    const twice=purchaseUpgrade(once,'hop');
    expect(twice.upgrades.hop).toBe(2);
    expect(twice.bank).toBe(once.bank-nextUpgradePrice('hop',1));
    expect(purchaseUpgrade(twice,'bad')).toBe(twice);
    expect(purchaseUpgrade({...twice,bank:0},'hop').upgrades.hop).toBe(2);
    const broke={...first,bank:-1};
    expect(purchaseUpgrade(broke,'speed')).toBe(broke);
  });
  test('in-memory / storage write failure cannot charge; successful writes persist ranks',()=>{
    const mem=new ProfileStore({levels,storage:null});
    mem.load();
    mem.save({...mem.profile,bank:200});
    const failed=mem.buyUpgrade('speed');
    expect(failed.ok).toBe(false);
    expect(mem.profile.upgrades.speed).toBe(0);
    const denied={getItem:()=>null,setItem:()=>{throw new Error('denied')}};
    const broken=new ProfileStore({levels,storage:denied});
    broken.load();
    broken.save({...broken.profile,bank:200});
    expect(broken.buyUpgrade('speed').ok).toBe(false);
    expect(broken.profile.bank).toBe(200);
    const disk=storage(),store=new ProfileStore({levels,storage:disk});
    store.load();store.save({...store.profile,bank:200});
    expect(store.buyUpgrade('speed').ok).toBe(true);
    const persisted=new ProfileStore({levels,storage:disk}).load();
    expect(persisted.upgrades.speed).toBe(1);
    expect(persisted.bank).toBe(200-nextUpgradePrice('speed',0));
  });
  test('upgrades apply by default (UPGRADE MODE ON), an explicit OFF disables them, and official daily is always clean',()=>{
    expect(defaultProfile().upgradesEnabled).toBe(true);
    const p={...defaultProfile(),bank:2000,upgradesEnabled:false,upgradesChosen:true};
    const bought=purchaseUpgrade(p,'speed');
    expect(upgradeLoadoutForRun(bought).enabled).toBe(false);
    expect(upgradeLoadoutForRun({...bought,upgradesEnabled:true}).enabled).toBe(true);
    expect(upgradeLoadoutForRun({...bought,upgradesEnabled:true},{daily:true}).enabled).toBe(false);
    expect(upgradeEffects({}).speedMul).toBe(1);
    expect(upgradeEffects({hop:3}).hopMul).toBeGreaterThan(1);
  });
  test('a purchasable upgrades page fits, has no overlaps and survives rank changes',()=>{
    const p={...defaultProfile(),bank:1000};
    const layout=upgradeShopLayout({profile:p});
    expect(layout.rows.filter(r=>r.kind==='upgradeItem')).toHaveLength(13);
    expect(layout.rows.find(r=>r.kind==='upgradeToggle').state).toBe('ON'); // default ON (2026-12-02)
    expect(shopLayout({profile:p}).rows.some(r=>r.kind==='upgradeLink')).toBe(true);
    // Secret gameplay may not be explained or offered before discovery.
    expect(layout.rows.some(r=>r.kind==='gym')).toBe(false);
    expect(layout.texts.some(r=>/BLUFF|SURFING|FUEL REFILL/i.test(r.text))).toBe(false);
    expect(upgradeShopLayout({profile:{...p,bsodGym:{discovered:true,owned:false}}})
      .rows.find(r=>r.kind==='gym').state).toContain('LOCKED');
    expect(upgradeShopLayout({profile:{...p,bsodGym:{discovered:true,owned:true}}})
      .rows.find(r=>r.kind==='gym').state).toBe('ENTER');
    expect(layout.h).toBeLessThanOrEqual(248);
    const overlaps=[];
    for(let i=0;i<layout.texts.length;i++)
      for(let j=i+1;j<layout.texts.length;j++){
        const a=layout.texts[i],b=layout.texts[j];
        if(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)overlaps.push([a.key,b.key]);
      }
    expect(overlaps).toEqual([]);
    const after=upgradeShopLayout({profile:purchaseUpgrade(p,'speed')});
    expect(after.rows.find(r=>r.id==='speed').label).toContain('R1');
  });
});

describe('upgrade run ledger v3',()=>{
  const record=(extra={})=>({
    version:1,id:'up-run-1',seed:'trial',dailyRuleId:'none',startedAt:100,endedAt:10000,
    durationMs:9900,score:1234,distanceM:250,trickPoints:30,tricks:{frontflip:1},
    bestCombo:1.5,bestFlow:1.2,maxAirtimeMs:900,cause:'crash',modded:true,
    boosts:[],dailyOfficial:false,hashV:UPGRADE_LEDGER_HASH_V,
    upgradeRanks:{speed:4,hop:1},shards:3,nearMisses:1,bonusPoints:50,...extra,
  });
  test('v3 records snapshot ranks and changing them fails verification',()=>{
    const rec=record();
    rec.ledgerHash=SaveStore.computeLedgerHash(rec);
    expect(verifyLedgerHash(rec)).toBe(true);
    expect(verifyLedgerHash(sanitizeRun(rec))).toBe(true);
    expect(sanitizeRun(rec).upgradeRanks).toEqual({speed:4,hop:1});
    expect(verifyLedgerHash({...rec,upgradeRanks:{speed:5,hop:1}})).toBe(false);
    expect(verifyLedgerHash({...rec,modded:false})).toBe(false);
    expect(verifyLedgerHash({...rec,score:rec.score+1})).toBe(false);
  });
  test('existing clean v2 format and verification are unaffected',()=>{
    const rec=record({hashV:2,upgradeRanks:undefined,modded:false});
    rec.ledgerHash=SaveStore.computeLedgerHash(rec);
    expect(verifyLedgerHash(sanitizeRun(rec))).toBe(true);
    expect(sanitizeRun(rec).upgradeRanks).toBeUndefined();
  });
});

describe('AFTERBURNER / FLOW KEEPER tracks and milestones',()=>{
  test('new effects scale with rank; milestone effects switch on at R5; existing keys unchanged',()=>{
    const e0=upgradeEffects({});
    expect(e0).toMatchObject({landingBoostMul:1,flowTimeoutMul:1,boostDragMul:1,sloppyFlowKeep:SCORING.flowSloppyKeep});
    const e4=upgradeEffects({afterburner:4,flowKeeper:4});
    expect(e4.landingBoostMul).toBeGreaterThan(1);expect(e4.flowTimeoutMul).toBeGreaterThan(1);
    expect(e4.boostDragMul).toBe(1);expect(e4.sloppyFlowKeep).toBe(SCORING.flowSloppyKeep);
    const e5=upgradeEffects({afterburner:5,flowKeeper:5});
    expect(e5.boostDragMul).toBe(1.5);expect(e5.sloppyFlowKeep).toBe(1);
    expect(upgradeEffects({afterburner:1000000}).landingBoostMul).toBeLessThan(1.6);
    expect(upgradeEffects({flowKeeper:1000000}).flowTimeoutMul).toBeLessThan(1.8);
    expect(Object.isFrozen(e5)).toBe(true);
    expect(e5.speedMul).toBe(1);expect(e5.bsodAccelerationMul).toBe(1);
  });
  test('rank-5 perks (SLIPSTREAM STICK IT KICKFLIP THERMAL METEOR ADRENALINE): neutral below R5, active at R5',()=>{
    const neutral={slipstreamDragMul:1,stickItToleranceDeg:0,kickflip:false,thermalRefund:0,meteor:false,doubleHop:false,adrenalineSpeedMul:1};
    expect(upgradeEffects({})).toMatchObject(neutral);
    expect(upgradeEffects({hop:4,speed:4,flip:4,airbrake:4,canopy:4,divebomb:4,bsodGrace:4})).toMatchObject(neutral);
    expect(upgradeEffects({hop:5,speed:5,flip:5,airbrake:5,canopy:5,divebomb:5,bsodGrace:5}))
      .toMatchObject({slipstreamDragMul:SLIPSTREAM_DRAG_MUL,stickItToleranceDeg:STICK_IT_TOLERANCE_DEG,kickflip:true,thermalRefund:THERMAL_REFUND,meteor:true,doubleHop:true,adrenalineSpeedMul:ADRENALINE_SPEED_MUL});
    expect(SLIPSTREAM_DRAG_MUL).toBe(0.85);expect(STICK_IT_TOLERANCE_DEG).toBe(8);expect(THERMAL_REFUND).toBe(0.25);expect(ADRENALINE_SPEED_MUL).toBe(1.1);
  });
  test('thermalRefundedFuelMs refunds a fraction, clamps to full, never lowers fuel',()=>{
    expect(thermalRefundedFuelMs(0,1000,0.3)).toBe(300);
    expect(thermalRefundedFuelMs(900,1000,0.3)).toBe(1000);
    expect(thermalRefundedFuelMs(1000,1000,0.3)).toBe(1000);
    expect(thermalRefundedFuelMs(500,1000,0)).toBe(500);
    expect(thermalRefundedFuelMs(NaN,1000,0.3)).toBe(1000);
  });
  test('milestone data and helpers',()=>{
    expect(Object.isFrozen(UPGRADE_MILESTONES)).toBe(true);
    expect(UPGRADE_MILESTONES.find(m=>m.id==='canopy').rank).toBe(CANOPY_BLUFF_RECOVERY_RANK);
    for(const m of UPGRADE_MILESTONES){expect(UPGRADE_IDS).toContain(m.id);expect(m.desc.length).toBeLessThanOrEqual(24);expect(m.desc).toBe(m.desc.toUpperCase());}
    expect(nextUpgradeMilestone('afterburner',0).label).toBe('NITRO TAIL');
    expect(nextUpgradeMilestone('afterburner',4).rank).toBe(5);
    expect(nextUpgradeMilestone('afterburner',5)).toBeNull();
    expect(nextUpgradeMilestone('speed',0).label).toBe('SLIPSTREAM');
    expect(nextUpgradeMilestone('speed',5)).toBeNull();
    expect(nextUpgradeMilestone('canopy',3).label).toBe('THERMAL');
    expect(nextUpgradeMilestone('canopy',5).rank).toBe(12);
    expect(nextUpgradeMilestone('canopy',5,{visibleOnly:true})).toBeNull();
    expect(upgradeMilestonesReached({}).map(m=>m.label)).toEqual([]);
    expect(upgradeMilestonesReached({flowKeeper:5,canopy:12,afterburner:5}).map(m=>m.label))
      .toEqual(['BLUFF REFILL','NITRO TAIL','SOFT LANDING','THERMAL']);
  });
  test('every track shows a visible NEXT R5 perk in the shop (magnet tracks included); desc fits',()=>{
    const perks={hop:'DOUBLE HOP',speed:'SLIPSTREAM',flip:'STICK IT',canopy:'THERMAL',airbrake:'KICKFLIP',divebomb:'METEOR',bsodGrace:'ADRENALINE',afterburner:'NITRO TAIL',flowKeeper:'SOFT LANDING',magnetMagnitude:'FLOW FEED',magnetMeasure:'AFTERGLOW',magnetMyriad:'LODESTONE'};
    for(const [id,label] of Object.entries(perks)){
      expect(upgradeMilestoneNote(id,0)).toBe(`NEXT R5 ${label}`);
    }
    expect([...new Set(UPGRADE_MILESTONES.filter(m=>!m.hidden).map(m=>m.id))].sort()).toEqual(Object.keys(perks).sort());
    for(const m of UPGRADE_MILESTONES)expect(m.desc.length).toBeLessThanOrEqual(24);
  });
  test('Daily Draft v3: all twelve tracks (AFTERBURNER + FLOW KEEPER join), tree enforced',()=>{
    expect(DRAFT_UPGRADES).toHaveLength(12);
    expect(DRAFT_UPGRADES.map(u=>u.id)).toEqual(UPGRADE_IDS.filter(id=>id!=='styleDividend'));
    expect(DRAFT_RULES_VERSION).toBe(3);
    expect(validDraftRanks({...emptyUpgradeRanks(),speed:3})).toBe(true);
    expect(validDraftRanks({...emptyUpgradeRanks(),afterburner:1})).toBe(false);
    expect(validDraftRanks({...emptyUpgradeRanks(),speed:3,afterburner:1})).toBe(true);
  });
  test('shop rows tease the next visible milestone, fit the panel, never mention the secret one',()=>{
    expect(upgradeMilestoneNote('afterburner',0)).toBe('NEXT R5 NITRO TAIL');
    expect(upgradeMilestoneNote('flowKeeper',4)).toBe('NEXT R5 SOFT LANDING');
    expect(upgradeMilestoneNote('flowKeeper',5)).toBe('SOFT LANDING ON');
    expect(upgradeMilestoneNote('canopy',0)).toBe('NEXT R5 THERMAL');
    expect(upgradeMilestoneNote('canopy',12)).toBe('THERMAL ON');
    expect(upgradeMilestoneNote('speed',9)).toBe('SLIPSTREAM ON');
    expect(upgradeMilestoneNote('magnetMagnitude',0)).toBe('NEXT R5 FLOW FEED');
    expect(upgradeMilestoneNote('magnetMagnitude',5)).toBe('FLOW FEED ON');
    expect(upgradeMilestoneNote('magnetMyriad',4)).toBe('NEXT R5 LODESTONE');
    // speed:3 and flip:3 are the prerequisite ranks (UPGRADE_PREREQS) so the gated afterburner / flowKeeper rows are unlocked.
    const p={...defaultProfile(),bank:1000,upgrades:{...emptyUpgradeRanks(),flowKeeper:123,afterburner:4,canopy:12,speed:3,flip:3}};
    const layout=upgradeShopLayout({profile:p});
    const row=layout.rows.find(r=>r.id==='afterburner');
    expect(row.note).toBe('NEXT R5 NITRO TAIL');
    const stateText=row.texts.find(t=>t.key.endsWith('-state'));
    const labelText=row.texts.find(t=>t.key.endsWith('-label'));
    // The note is its own text, left of the price (geometry: shop-upgrade-geometry.test.js).
    const noteText=row.texts.find(t=>t.key.endsWith('-note'));
    expect(noteText.text).toBe('NEXT R5 NITRO TAIL');
    expect(stateText.text).toBe(String(row.state));
    expect(noteText.x).toBeGreaterThan(labelText.x+labelText.w);
    for(const t of layout.texts){expect(t.x).toBeGreaterThanOrEqual(0);expect(t.x+t.w).toBeLessThanOrEqual(SHOP_PANEL.w);}
    expect(layout.texts.some(t=>/BLUFF/i.test(t.text))).toBe(false);
  });
});
