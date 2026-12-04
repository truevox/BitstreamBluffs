/**
 * OWNER: UI engineer.
 * Modal sub-screens shared by TitleScene and PauseScene: leaderboard, settings, seed entry, sharecode export/import.
 * A view is a Panel plus content; the host scene feeds it MenuInput actions via handleAction(). Each view calls
 * `onClose()` when the player backs out. destroy() removes everything it created (DOM boxes included).
 */
import Phaser from 'phaser';
import { REG, GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { updateSetting } from '../services.js';
import { SONGS_PER_PAGE, songPageCount, songsForPage, installedSongChoices } from '../systems/music/MusicPlaylist.js';
import { Panel } from './Panel.js';
import { NeonText, glowRectPx, strokeRectPx } from './Neon.js';
import { Keycaps, paintRule, paintGlowBar, paintFocusRing, paintStateChip, paintPattern, staggerMenuRows, staggerAlpha, SHARD_GLYPH, CHECK_GLYPH } from './ViewChrome.js';
import { Button } from './Button.js';
import { MenuList } from './MenuList.js';
import { LeaderboardTable } from './LeaderboardTable.js';
import { DomTextBox } from './DomTextBox.js';
import { GamepadTextEntry } from './GamepadTextEntry.js';
import { copyText } from './Clipboard.js';
import { openMaxiSoundtrack } from './ExternalLink.js';
import { shareableSeed } from './Format.js';
import { searchArchiveCourses, normalizeArchiveSearch } from '../systems/ghost/CourseArchiveSearch.js';
import { generatedTerrainTraits, isTerrainTraitQuery } from '../systems/ghost/CourseTerrainTraits.js';
import { uiSfx } from './Sound.js';
import { isReducedMotion, REDUCE_MOTION_QUERY } from './Motion.js';
import { ellipsize, measureText, wrapText } from './PixelFont.js';
import { profileLayout, toggleLabel, signatureListRows } from './ProfileLayout.js';
import { SignaturesView } from './SignaturesView.js';
import { useCompactLayout } from './TouchProfile.js';
import { fitMenuRow, MENU_SCROLLBAR_W } from './MenuGeometry.js';
import { achievementsLayout, achievementsListRows, ACH_COMPACT } from './AchievementsLayout.js';
import { visibleAchievements } from '../systems/Achievements.js';
import { archiveSearchLayout, compactShopFrame, shopLayout, upgradeShopLayout, upgradeLockText, courseArchiveManagerLayout, shopMenuItems, titlesLayout, titlesMenuItems, gymSetupLayout } from './ShopLayout.js';
import { toggleBiome, biomeToggleRows, purchase, equip, unequip, isOwned, shopItem } from '../systems/ProfileStore.js';
import { VOCALS_UNLOCK_SHARDS } from '../systems/ProfileStore.js';
import { HowToPlayView } from './HowToPlayView.js';
import { AttemptHistoryView } from './AttemptHistoryView.js';
import { GhostLinkView } from './GhostLinkView.js';
import { DRAFT_BUDGET, DRAFT_RULES_VERSION, DRAFT_UPGRADES, draftCost, changeDraftRank, sanitizeDraftRanks } from '../systems/DailyDraft.js';
import { upgradePrereqMet } from '../systems/PermanentUpgrades.js';
import { DRAFT_PANEL_Y, DRAFT_PANEL_H, DRAFT_ROW0_Y, DRAFT_ROW_GAP, DRAFT_FOOT_Y, DRAFT_CHIP_RIGHT } from './DraftLayout.js';
import { View } from './View.js';
import { isDevMode } from '../systems/DevMode.js';
import { revealVersionLabel } from './VersionReveal.js';
import { OfflineMusicView, OFFLINE_MUSIC_CONTROLLER } from './OfflineMusicView.js';
/**
 * OWNER: UI engineer.
 * Modal sub-screens shared by TitleScene and PauseScene: leaderboard, settings, seed entry, sharecode export/import.
 * A view is a Panel plus content; the host scene feeds it MenuInput actions via handleAction(). Each view calls
 * `onClose()` when the player backs out. destroy() removes everything it created (DOM boxes included).
 */

export { View, GhostLinkView };

/** Top-10 leaderboard from SaveStore. */
export class LeaderboardView extends View {
  /** @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme @param {{onClose:function():void}} o */
  constructor(scene, theme, o) {
    // 188, not 178: the board switch needs an on-screen key hint, and the only free line is between the
    // tenth table row (panel y ~146) and the button strip. At y 40 the panel still ends at 228 of 270.
    super(scene, theme, { w: 440, h: 188, title: 'LEDGER // TOP 10 ON THIS DEVICE', color: 'cyan', onClose: o.onClose, y: 40, compactBack: true,
      hints: [{ keys: ['← →', 'N', 'PAD X'], label: 'SWITCH BOARD' }] });
    // opt-in: a host that knows the player's latest run can pass its id to light that row up
    this.highlightId = o.highlightId;
    this.table = new LeaderboardTable(scene, theme, { x: 12, y: 24, w: 416, entries: null, parent: this.panel });
    // The footer used to be one 329px line on the button row, so it ran under MODDED and BACK. It is split:
    // the short half stays on the button row (it ends at x 129, MODDED starts at 292) and the rule-flag
    // note moves to the free line above, left of the key hint.
    // Names the board on screen (and what is allowed on it); updated by _loadBoard on every switch.
    // Phone (compactBack): the board note sits left of the 32 px PURE/BACK row, the rule note just above it.
    const F = this.viewFrame;
    this.boardNote = new NeonText(scene, theme, 12, this.compact ? F.footerY + 12 : this.h - 18, '', {
      color: 'text', outline: 'none',
    }).setAlpha(0.55);
    this.panel.add(this.boardNote);
    this.panel.add(new NeonText(scene, theme, 12, this.compact ? F.footerY - 14 : this.h - 38, 'MAGENTA RULE FLAG = DAILY PATCH ACTIVE.', {
      color: 'text', outline: 'none',
    }).setAlpha(0.55));
    // Two boards (2026-12-02): OPEN holds every run (upgrades, boosts and mods allowed); PURE holds only stock
    // runs, which also appear on OPEN. Both come from SaveStore, both decide through Ranking.js, so this view
    // never tests `modded` itself. It opens on OPEN: that is where most players' runs (upgrades on) are listed.
    this.store = scene.registry.get(REG.SAVE_STORE);
    this.showingPure = false;
    this.emptyText = null;
    this.loadToken = 0;
    this.tabBtn = new Button(scene, theme, {
      ...this.compactFooter({ x: this.w - 148, y: this.h - 24, w: 68, h: 16 }, 96, F.footerRight - 96), label: 'PURE', color: 'amber', fitScale: this.compact ? 2 : 1,
      onClick: () => this._toggleBoard(),
    });
    this.panel.add(this.tabBtn);
    // The switch was pointer-only: no key reached it. The keycap row in the title-tab line (see the super
    // call) names every key that now does.
    // Focus ring for the two buttons (PURE/OPEN, BACK). Starts on the tab so confirm switches boards.
    this.focusIdx = 0;
    this.focusG = new Phaser.GameObjects.Graphics(scene);
    this.panel.add(this.focusG);
    this._paintFocus();
    this._loadBoard();
  }

  _loadBoard() {
    const store = this.store;
    // The button names the board it SWITCHES TO; the note names the board on screen.
    this.tabBtn.setLabel(this.showingPure ? 'OPEN' : 'PURE');
    this.boardNote?.setText(this.showingPure ? 'PURE: STOCK SLED, NO UPGRADES/BOOSTS.' : 'OPEN: UPGRADES + BOOSTS ALLOWED.');
    if (!store) { this.table.setEntries([]); return; }
    // A request token: a slow read for the board the player has already left must not paint over the
    // board they switched to.
    this.loadToken += 1;
    const token = this.loadToken;
    const pure = this.showingPure;
    const p = Promise.resolve(store.getLeaderboard(10, { board: pure ? 'pure' : 'open' }));
    p.then((rows) => {
      if (!this.alive || token !== this.loadToken) return;
      // An empty board must say WHICH board is empty and why, or an empty PURE board reads as a bug
      // rather than as "no stock-sled runs yet". The table draws it in place of its generic message.
      const empty = !rows || rows.length === 0;
      this.emptyText = empty ? `NO ${pure ? 'PURE' : 'OPEN'} RUNS RECORDED YET` : null;
      this.table.setEntries(rows || [], this.highlightId, empty ? {
        title: this.emptyText,
        sub: pure ? 'RUNS WITHOUT UPGRADES OR BOOSTS LAND HERE' : 'FINISH A RUN TO CLAIM A SPOT',
      } : undefined);
    }).catch(() => {
      if (this.alive && token === this.loadToken) this.table.setEntries([]);
    });
  }

  /** @param {boolean} pure which board to show; a no-op when it is already showing. */
  _showBoard(pure) {
    if (this.showingPure === Boolean(pure)) return;
    this._toggleBoard();
  }

  _toggleBoard() {
    this.showingPure = !this.showingPure;
    uiSfx(this.scene, 'uiSelect');
    this._loadBoard();
  }

  _paintFocus() {
    const g = this.focusG;
    if (!g) return;
    g.clear();
    const b = this.focusIdx === 0 ? this.tabBtn : this.back;
    paintFocusRing(g, this.theme.pal, b, this.focusIdx === 0 ? 'amber' : 'magenta');
  }

  /**
   * Left shows OPEN and right shows PURE (directional, so a held key cannot flicker between boards);
   * N / pad X-Y ('alt') toggles from anywhere; up/down move focus between the tab and BACK; confirm
   * activates whichever holds focus.
   */
  handleAction(action) {
    if (action === 'cancel') { this.close(); return true; }
    if (action === 'left' || action === 'right') { this._showBoard(action === 'right'); return true; }
    if (action === 'alt') { this._toggleBoard(); return true; }
    if (action === 'up' || action === 'down') {
      const next = action === 'up' ? 0 : 1;
      if (next !== this.focusIdx) {
        this.focusIdx = next;
        this._paintFocus();
        uiSfx(this.scene, 'uiMove');
      }
      return true;
    }
    if (action === 'confirm') {
      if (this.focusIdx === 0) this._toggleBoard();
      else this.close();
      return true;
    }
    return true;
  }
}

/** Settings moved to SettingsView.js (tabbed, P6). Re-exported so every host keeps importing it from here. */
export { SettingsView } from './SettingsView.js';
export { AboutView } from './AboutView.js';

/** One level deeper than ordinary Settings. The live game music engine is
 * shared by the playlist, laboratory and game - never use a separate player.
 */
/** Paged source-song selector: 33 tracks cannot fit a single 238px panel.
 * Eight toggle rows/page, keyboard/gamepad/touch accessible. No implicit
 * playback or setting changes when merely opening/turning a page.
 */
export class SongLibraryView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:448,h:238,title:'MUSIC LIBRARY',
      color:'cyan',onClose:o.onClose,y:15,compactBack:true,
      hints:[{keys:['↑','↓'],label:'SELECT'},{keys:['←','→'],label:'ON/OFF'}]});
    const catalog=scene.game.registry.get('audioSynth')?._stemMusic?.catalog;
    this._catalogSignature=this._catalogKey(catalog);
    this.tracks=installedSongChoices(catalog);
    this.page=0;
    this._build();
    // A private 33-song catalog may arrive while this view is already open.
    // Do not freeze the four public fallback choices for the whole modal.
    this._onCatalogFrame=()=>this._refreshCatalog();
    scene.events?.on('update',this._onCatalogFrame);
  }
  _catalogKey(catalog){
    return Array.isArray(catalog)
      ? catalog.map(track=>track?.id||'').join('|') : 'unresolved';
  }
  _refreshCatalog(){
    const catalog=this.scene.game.registry.get('audioSynth')?._stemMusic?.catalog;
    const key=this._catalogKey(catalog);
    if(key===this._catalogSignature)return false;
    this._catalogSignature=key;
    this.tracks=installedSongChoices(catalog);
    this.page=Math.min(this.page,Math.max(0,songPageCount(this.tracks)-1));
    this._build(); // refresh rows and page count; do not change song settings
    return true;
  }
  _build(){
    const settings=()=>this.scene.game.registry.get(REG.SETTINGS)||{};
    // Phone (#496): every song in one scrolling list of 32 px rows (no pages), names cut to fit at scale 2.
    const C=this.compact;
    const count=C?1:songPageCount(this.tracks);
    const current=C?this.tracks:songsForPage(this.page,this.tracks);
    const start=C?0:this.page*SONGS_PER_PAGE;
    // (4 px of slack: a measured prefix plus a measured name can run a pixel or two past their sum)
    const nameW=C?Math.floor((432-MENU_SCROLLBAR_W-2-14-8-6-measureText('← OFF →')*2)/2)-measureText('00 ')-4:285;
    const items=[...current.map((song,i)=>({
      kind:'choice',label:String(start+i+1).padStart(2,'0')+' '+ellipsize(song.label.toUpperCase(),nameW),
      options:[{value:true,label:'ON'},{value:false,label:'OFF'}],
      get:()=>settings().musicEnabledSongs?.[song.id]!==false,
      set:value=>updateSetting(this.scene.game,'musicEnabledSongs',{
        ...(settings().musicEnabledSongs||{}),[song.id]:value,
      }),
    })),
    ...(C?[]:[{kind:'action',label:'PREVIOUS PAGE',color:'cyan',onSelect:()=>this._changePage(-1)},
    {kind:'action',label:'NEXT PAGE',color:'cyan',onSelect:()=>this._changePage(1)}]),
    // Credit Maxi (virtual artist) and link her launch soundtrack playlist.
    {kind:'action',label:'SOUNDTRACK BY MAXI - YOUTUBE',color:'magenta',onSelect:()=>openMaxiSoundtrack()}]
      .map(it=>{if(!C)return it;const f=fitMenuRow(it,432,{gutter:MENU_SCROLLBAR_W+2});return{...it,scale:f.scale,valueScale:f.valueScale,sub:f.sub};});
    if(!this.pageText){
      this.pageText=new NeonText(this.scene,this.theme,12,21,'',{color:'amber',outline:'none'});
      this.panel.add(this.pageText);
    }
    this.pageText.setText(C?this.tracks.length+' TRACKS':'TRACKS '+(start+1)+'-'+(start+current.length)+' OF '+this.tracks.length+
      '   PAGE '+(this.page+1)+'/'+count);
    const keep=C&&this.menu?{sel:this.menu.selected,top:this.menu.top}:null;
    this.menu?.destroy();
    this.menu=new MenuList(this.scene,this.theme,{x:8,y:C?32:33,w:432,
      rowH:C?32:16,items,parent:this.panel,color:'lime',...(C?{visibleRows:5,scale:2,valueScale:2}:{})});
    if(keep){this.menu.setSelected(Math.min(keep.sel,items.length-1),true);this.menu.scrollTo(keep.top);}
  }
  _changePage(delta){
    this.page=(this.page+delta+songPageCount(this.tracks))%songPageCount(this.tracks);
    this._build();
  }
  handleAction(action){
    this._refreshCatalog(); // also refresh if this scene's update was paused
    if(action==='cancel'){this.close();return true;}
    return this.menu.handleAction(action);
  }
  destroy(){
    if(this._onCatalogFrame)this.scene.events?.off('update',this._onCatalogFrame);
    this._onCatalogFrame=null;
    this.menu?.destroy();this.menu=null;
    super.destroy();
  }
}

export class SoundManagerView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:448,h:238,title:'MANAGE MUSIC',
      color:'cyan',onClose:o.onClose,y:15,compactBack:true,
      hints:[{keys:['↑','↓'],label:'SELECT'},{keys:['←','→'],label:'CHANGE'}]});
    this.labView=null;
    this.libraryView=null;
    this.offlineView=null;
    this._build();
  }
  _profile(){return this.scene.registry.get(REG.PROGRESSION)?.store?.profile||
    this.scene.registry.get(REG.PROFILE)||{};}
  _unlocked(){return this._profile()?.unlocked?.musicVocals===true;}
  _build(){
    const game=this.scene.game;
    const settings=()=>game.registry.get(REG.SETTINGS)||{};
    const unlocked=this._unlocked();
    const bank=Number(this._profile().bank)||0;
    const menuItems=[
      {kind:'action',label:'SELECT TRACKS ('+installedSongChoices(game.registry.get('audioSynth')?._stemMusic?.catalog).length+')',color:'cyan',
        sub:'ON / OFF PER SONG',onSelect:()=>this._openLibrary()},
      ...(game.registry.get(OFFLINE_MUSIC_CONTROLLER)?[{kind:'action',label:'OFFLINE MUSIC',color:'cyan',sub:'DOWNLOAD / REPAIR',onSelect:()=>this._openOfflineMusic()}]:
       game.registry.get('offlineMusicNeedsReopen')?[{kind:'static',label:'OFFLINE: REOPEN APP TO ENABLE',color:'amber'}]:[]),
      {kind:'choice',label:'SHUFFLE SONGS',options:[
          {value:false,label:'OFF'},{value:true,label:'ON'}],
        get:()=>settings().musicShuffle===true,
        set:v=>updateSetting(game,'musicShuffle',v)},
      {kind:'choice',label:'SONG CROSSFADE',options:[
          {value:false,label:'OFF'},{value:true,label:'ON'}],
        get:()=>settings().musicCrossfade!==false,
        set:v=>updateSetting(game,'musicCrossfade',v)},
      {kind:'choice',label:'MUSIC DURING PAUSE',options:[
          {value:false,label:'OFF'},{value:true,label:'ON'}],
        get:()=>settings().musicDuringPause===true,
        set:v=>updateSetting(game,'musicDuringPause',v)},
      ...(unlocked ? [
        {kind:'choice',label:'ORIGINAL VOCALS',options:[
          {value:false,label:'OFF'},{value:true,label:'ON'}],
          get:()=>settings().musicVocals===true,
          set:v=>this._changeVocals(v)},
        {kind:'slider',label:'VOCALS LEVEL',
          disabled:settings().musicVocals!==true,
          get:()=>settings().vocalGain??1,
          set:v=>updateSetting(game,'vocalGain',v)},
        {kind:'slider',label:'SYNTH MELODY WITH VOCALS',
          disabled:settings().musicVocals!==true,
          get:()=>settings().melodyWithVocalsGain??.18,
          set:v=>updateSetting(game,'melodyWithVocalsGain',v)},
      ] : [
        {kind:'action',label:'UNLOCK ORIGINAL VOCALS ('+
          VOCALS_UNLOCK_SHARDS+' SHARDS)',color:'amber',tint:'amber',
          sub:bank+' AVAILABLE',subColor:'amber',subAlpha:0.9,onSelect:()=>this._buyVocals()},
        {kind:'static',label:'VOCALS + MELODY MIX LOCKED'},
      ]),
      ...(isDevMode()?[{kind:'action',label:'MUSIC LAB',color:'lime',
        sub:'USE REAL GAME ENGINE',onSelect:()=>this._openLab()}]:[]),
    ];
    // Phone (#496): a scrolling window of five 32 px rows, each at the largest scale its words fit.
    const C=this.compact;
    const rows=C?menuItems.map(it=>{const f=fitMenuRow(it,428,{gutter:MENU_SCROLLBAR_W+2});return{...it,scale:f.scale,valueScale:f.valueScale,sub:f.sub};}):menuItems;
    const selected=this.menu?.selected||0;
    const top=this.menu?.top||0;
    this.menu?.destroy();
    this.menu=new MenuList(this.scene,this.theme,{x:10,y:C?22:24,w:428,
      rowH:C?32:17,items:rows,color:'cyan',parent:this.panel,...(C?{visibleRows:5,scale:2,valueScale:2}:{})});
    this.menu.setSelected(Math.min(selected,menuItems.length-1),true);
    if(C)this.menu.scrollTo(top);
    if(!this._revealed){this._revealed=true;staggerMenuRows(this.scene,this.menu);}
    if(!this.note){
      this.note=new NeonText(this.scene,this.theme,12,this.compact?this.viewFrame.footerY+12:this.h-39,
        'EACH SONG PLUS ITS BIOME MELODY, MIXED LIVE',{
          color:'text',outline:'none',
        });
      this.note.setAlpha(.6);
      this.panel.add(this.note);
    }
  }
  _openLibrary(){
    if(this.libraryView)return;
    this.panel.setVisible(false);
    this.libraryView=new SongLibraryView(this.scene,this.theme,{
      onClose:()=>{
        this.libraryView?.destroy();
        this.libraryView=null;
        this.panel.setVisible(true);
        this._build();
      },
    });
  }
  _openOfflineMusic(){
    const controller=this.scene.game.registry.get(OFFLINE_MUSIC_CONTROLLER);
    if(!controller||this.offlineView)return;
    this.panel.setVisible(false);
    this.offlineView=new OfflineMusicView(this.scene,this.theme,{controller,onClose:()=>{this.offlineView?.destroy();this.offlineView=null;this.panel.setVisible(true);this._build();}});
  }
  _changeVocals(enabled){
    updateSetting(this.scene.game,'musicVocals',enabled===true);
    // The menu object is still active during click/keypress dispatch:
    // update existing row availability in place instead of destroying
    // the menu from inside one of its own pointer callbacks.
    for(const item of this.menu.items){
      if(item.label==='VOCALS LEVEL'||
        item.label==='SYNTH MELODY WITH VOCALS'){
        item.disabled=enabled!==true;
      }
    }
    this.menu.refresh();
  }
  _buyVocals(){
    const progression=this.scene.registry.get(REG.PROGRESSION);
    const store=progression?.store;
    const tx=store?.buyMusicVocals();
    if(tx?.ok){
      this.scene.registry.set(REG.PROFILE,tx.profile);
      uiSfx(this.scene,'uiSelect',{pitch:1.4});
      updateSetting(this.scene.game,'musicVocals',false);
      this._build();
    }else{
      uiSfx(this.scene,'uiBack');
      this.note.setText(tx?.reason==='not-enough-shards'
        ? 'NOT ENOUGH SHARDS TO UNLOCK VOCALS'
        : 'VOCAL PURCHASE COULD NOT BE SAVED');
    }
  }
  async _openLab(){
    if(this.labView||this._labLoading)return;
    this._labLoading=true;
    this.panel.setVisible(false);
    const loading=new NeonText(this.scene,this.theme,GAME_WIDTH/2,GAME_HEIGHT/2,'LOADING..',{color:'cyan',outline:'none',anchor:'center'}).setDepth(1000);
    try{
      const {SoundLabView}=await import('./SoundLabView.js');
      loading.destroy();
      if(!this.alive)return;
      this.labView=new SoundLabView(this.scene,this.theme,{
        onClose:()=>{
          this.labView?.destroy();
          this.labView=null;
          this.panel.setVisible(true);
          this._build();
        },
      });
    }catch(e){
      loading.destroy();
      this.panel.setVisible(true);
      console.warn('[music-lab] failed to load: '+(e?.message||e));
    }finally{this._labLoading=false;}
  }
  handleAction(action){
    if(this.offlineView)return this.offlineView.handleAction(action);
    if(this.libraryView)return this.libraryView.handleAction(action);
    if(this.labView)return this.labView.handleAction(action);
    if(action==='cancel'){this.close();return true;}
    return this.menu.handleAction(action);
  }
  destroy(){
    this.offlineView?.destroy();this.offlineView=null;
    this.libraryView?.destroy();this.libraryView=null;
    this.labView?.destroy();this.labView=null;
    super.destroy();
  }
}


/** Free-text seed entry (DOM input so touch keyboards work). */
export class SeedView extends View {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Theme.js').Theme} theme
   * @param {{onClose:function():void, onSubmit:function(string):void, initial?:string}} o
   */
  constructor(scene, theme, o) {
    // Phone (#496): a wider panel so GO and OPEN GHOST LINK sit on BACK's 32 px row at scale 2, and a 32 px field.
    const C = useCompactLayout(scene);
    const W = C ? 400 : 340, BOX_H = C ? 32 : 20;
    super(scene, theme, { w: W, h: C ? 112 : 118, title: 'ENTER SEED', color: 'lime', onClose: o.onClose, y: 70, compactBack: true });
    this.onSubmit = o.onSubmit;
    this.onGhostLink = o.onGhostLink;
    const px = this.panel.x;
    const py = this.panel.y;
    // a lime halo around the DOM field (the field itself is an HTML element above the canvas)
    this.slot = scene.add.graphics();
    this.panel.add(this.slot);
    this._unbindSlot = theme.bind((pal) => {
      this.slot.clear();
      glowRectPx(this.slot, 12, 40, W - 24, BOX_H, pal.lime, 1.4);
      paintRule(this.slot, 12, this.w - 12, this.viewFrame.footerY - 8, pal.lime, 0.5);
    });
    this.panel.add(new NeonText(scene, theme, 12, 24, (typeof location!=='undefined'&&location.hash.startsWith('#bbghost=')?'GHOST LINK DETECTED - OPEN TO PREVIEW.':"SHARE A SEED, OR OPEN A FRIEND'S GHOST LINK."), { color: 'text', outline: 'none' }).setAlpha(0.7));
    this.box = new GamepadTextEntry(scene, theme, {
      x: px + 12, y: py + 40, w: W - 24, h: BOX_H, value: o.initial || '', maxLength: 32, placeholder: 'TYPE A SEED (EMPTY = RANDOM)',
      color: 'lime', onSubmit: () => this.submit(), onCancel: () => this.close(),
      onShortcut: (e) => {
        if (e.key === 'Enter' && e.shiftKey && this.onGhostLink) {
          this.onGhostLink();
          return true;
        }
        return false;
      },
    });
    if (!this.compact) {
      this.panel.add(new Keycaps(scene, theme, { x: 12, y: 66, color: 'lime',
        items: [{ keys: ['ENTER'], label: 'GO' }, { keys: ['SHIFT+ENTER'], label: 'GHOST' }, { keys: ['ESC'], label: 'BACK' }] }));
    }
    const fs = this.compact ? 2 : 1;
    this.go = new Button(scene, theme, { ...this.compactFooter({ x: 12, y: this.h - 22, w: 96, h: 16 }), label: 'GO!', color: 'lime', fitScale: fs, onClick: () => this.submit() });
    this.panel.add(this.go);
    if(this.onGhostLink){
      const gx = this.compact ? 114 : 125;
      this.ghostLinkBtn=new Button(scene,theme,{...this.compactFooter({x:125,y:this.h-22,w:132,h:16}, this.viewFrame.footerRight-gx, gx),
        label:'OPEN GHOST LINK',color:'magenta',fitScale:fs,onClick:()=>this.onGhostLink()});
      this.panel.add(this.ghostLinkBtn);
    }
    scene.time.delayedCall(30, () => this.alive && this.box.focus());
  }

  submit() {
    if (this.alive) this.onSubmit(this.box.getValue().trim());
  }

  handleAction(action, source) {
    if (this.box.handleAction(action, source)) return true;
    if (action === 'cancel') this.close();
    else if (action === 'confirm') this.submit();
    else if (action === 'alt' && this.onGhostLink) this.onGhostLink();
    return true;
  }

  destroy() {
    if (this.box) this.box.destroy();
    this.box = null;
    if (this._unbindSlot) this._unbindSlot();
    this._unbindSlot = null;
    super.destroy();
  }
}

/** Export (copy + visible fallback) or import (paste) of the leaderboard sharecode. */
export class SharecodeView extends View {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Theme.js').Theme} theme
   * @param {{mode:'export'|'import', onClose:function():void}} o
   */
  constructor(scene, theme, o) {
    const exp = o.mode === 'export';
    super(scene, theme, { w: 400, h: 168, title: exp ? 'EXPORT SHARECODE' : 'IMPORT SHARECODE', color: exp ? 'cyan' : 'lime', onClose: o.onClose, y: 50,
      hints: exp ? [{ keys: ['ENTER'], label: 'COPY' }] : [{ keys: ['CTRL+V'], label: 'PASTE' }, { keys: ['ENTER'], label: 'IMPORT' }] });
    this.exp = exp;
    this.store = scene.registry.get(REG.SAVE_STORE);
    const px = this.panel.x;
    const py = this.panel.y;
    this.hint = new NeonText(scene, theme, 12, 22, exp ? 'YOUR LEDGER AS TEXT. COPY IT, SEND IT, IMPORT IT ELSEWHERE.' : 'PASTE A SHARECODE BELOW (CTRL+V), THEN PRESS IMPORT.', {
      color: 'text', outline: 'none',
    });
    this.hint.setAlpha(0.7);
    this.panel.add(this.hint);
    // halo round the DOM text box, and a divider above the status line
    this.slot = scene.add.graphics();
    this.panel.add(this.slot);
    const accent = exp ? 'cyan' : 'lime';
    this._unbindSlot = theme.bind((pal) => {
      this.slot.clear();
      glowRectPx(this.slot, 12, 36, 376, 76, pal[accent], 1.2);
      paintRule(this.slot, 12, this.w - 12, this.h - 43, pal[accent], 0.5);
    });
    this.status = new NeonText(scene, theme, 12, this.h - 38, exp ? 'PREPARING...' : 'WAITING FOR PASTE', { color: 'amber', outline: 'none' });
    this.panel.add(this.status);
    this.box = new (exp ? DomTextBox : GamepadTextEntry)(scene, theme, {
      x: px + 12, y: py + 36, w: 376, h: 76, multiline: true, readOnly: exp, ...(exp?{}:{gamepadMaxLength:1048576}), value: '',
      placeholder: exp ? '' : 'PASTE SHARECODE HERE', color: exp ? 'cyan' : 'lime',
      onSubmit: () => this.act(), onCancel: () => this.close(),
    });
    this.actBtn = new Button(scene, theme, {
      x: 12, y: this.h - 22, w: 110, h: 16, label: exp ? 'COPY AGAIN' : 'IMPORT', color: exp ? 'cyan' : 'lime', onClick: () => this.act(),
    });
    this.panel.add(this.actBtn);
    scene.time.delayedCall(30, () => this.alive && this.box && this.box.focus());
    if (exp) this._load();
  }

  async _load() {
    let code = '';
    try {
      code = await this.store.exportSharecode();
    } catch (e) {
      code = '';
    }
    if (!this.alive) return;
    this.code = code || '';
    if (!this.code) {
      this.box.setValue('(LEDGER IS EMPTY - NOTHING TO EXPORT YET)');
      this.setStatus('NO ENTRIES TO EXPORT', 'amber');
      return;
    }
    this.box.setValue(this.code);
    this.box.selectAll();
    this.act();
  }

  setStatus(text, color) {
    if (!this.alive) return;
    this.status.setText(ellipsize(text, 380));
    this.status.setColorKey(color);
  }

  async act() {
    if (!this.alive) return;
    if (this.exp) {
      if (!this.code) return;
      const ok = await copyText(this.code);
      if (!this.alive) return;
      if (ok) this.setStatus('COPIED TO CLIPBOARD', 'lime');
      else {
        this.setStatus('CLIPBOARD BLOCKED - TEXT SELECTED: PRESS CTRL+C', 'amber');
        this.box.selectAll();
      }
    } else {
      const text = this.box.getValue().trim();
      if (!text) {
        this.setStatus('NOTHING TO IMPORT - PASTE A SHARECODE FIRST', 'amber');
        return;
      }
      let res = { imported: 0, skipped: 0 };
      try {
        res = (await this.store.importSharecode(text)) || res;
      } catch (e) {
        res = { imported: 0, skipped: 1 };
      }
      if (!this.alive) return;
      if (res.imported > 0) this.setStatus(`IMPORTED ${res.imported} RUN(S), SKIPPED ${res.skipped}`, 'lime');
      else this.setStatus(`NOTHING IMPORTED (SKIPPED ${res.skipped}) - NOT A VALID SHARECODE?`, 'danger');
    }
  }

  handleAction(action, source) {
    if (!this.exp && this.box?.handleAction?.(action, source)) return true;
    if (action === 'cancel') this.close();
    else if (action === 'confirm') this.act();
    return true;
  }

  destroy() {
    if (this._unbindSlot) this._unbindSlot();
    this._unbindSlot = null;
    if (this.box) this.box.destroy();
    this.box = null;
    super.destroy();
  }
}

/** Left edges of the two stat columns' zebra stripes (the layout's PAD and its second column, minus 2). */
/** Version label (VersionReveal): right-aligned in the Profile title-tab row, panel-local. */
const VERSION_LABEL_X = 404;
const VERSION_LABEL_Y = 4;
const PAD_STAT_L = 10;
const PAD_STAT_R = 206;

/**
 * W1: PROFILE view — lifetime stats, Sync Level, Resonance progress, and the list of biome
 * signatures the player has reached (locked ones read "SIGNATURE LOCKED - COMING ONLINE" until
 * W3/W6 ship the biomes themselves). Read-only; nothing here writes the profile.
 *
 * All geometry and text come from `ProfileLayout.profileLayout()` so the layout is unit-tested for
 * overlap and contrast without Phaser; this class only draws it and repaints on palette change.
 */
export class ProfileView extends View {
  /** @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme @param {{onClose:function():void}} o */
  constructor(scene, theme, o) {
    const content = scene.registry.get(REG.CONTENT) || {};
    const biomeDefs = Object.values(content.biomes || {});
    const layout = profileLayout({
      profile: scene.registry.get(REG.PROFILE),
      levels: content.progression,
      playableBiomeIds: biomeDefs.map((d) => d.id),
      achievementTotal: visibleAchievements(scene.registry.get(REG.PROFILE)).length,
      compact: useCompactLayout(scene),
    });
    super(scene, theme, { w: layout.w, h: layout.h, title: 'PILOT PROFILE', color: 'lime', onClose: o.onClose, y: 22, backLabel: 'BACK', compactBack: true });
    this._onShop = o.onShop;
    this._layout = layout;
    // Phone: the three footer buttons are 32 px tall on BACK's row, packed left of it (4 px gaps).
    const foot = (b, i) => this.compactFooter(b, 96, 12 + i * 100);

    // Decoration UNDER the text: zebra stripes behind the stat rows and a fading rule after each section
    // heading (LIFETIME, SIGNATURES), drawn from the layout's own boxes so they cannot drift from the text.
    const byKey = new Map(layout.items.map((it) => [it.key, it]));
    this.deco = scene.add.graphics();
    this.panel.add(this.deco);
    this.unbindDeco = theme.bind((pal) => {
      const g = this.deco;
      g.clear();
      for (let i = 0; i < 10; i++) {
        const k = byKey.get(`stat-k${i}`);
        if (!k || i % 5 % 2 === 1) continue;
        const left = i < 5 ? PAD_STAT_L : PAD_STAT_R;
        g.fillStyle(pal.text, 0.045);
        g.fillRect(left, k.y - 2, i < 5 ? 178 : 198, 12);
      }
      for (const [head, right, ck] of [['lifetime-head', 'bank', 'amber'], ['sig-head', 'sig-note', 'magenta']]) {
        const h = byKey.get(head);
        const r = byKey.get(right);
        if (h && r) paintRule(g, h.x + h.w + 6, r.x - 6, h.y + 4, pal[ck], 0.7);
      }
    });

    // Version label: only when Profile is opened in the first 15 s the page is open (once per page load).
    // Drawn here, in the empty right side of the title-tab row (Profile passes no hints), not in layout.items.
    this.versionReveal = revealVersionLabel(scene, theme, this.panel, VERSION_LABEL_X, VERSION_LABEL_Y);

    const texts = [];
    for (const it of layout.items) {
      // Layout boxes are always top-left, so draw left-anchored and never let Phaser re-apply an
      // origin: passing anchor:'right' with a left edge shifted right-aligned text a second time.
      const t = new NeonText(scene, theme, it.x, it.y, it.text, {
        color: it.color, outline: it.outline, alpha: it.alpha,
      });
      this.panel.add(t);
      texts.push([it.y, t]);
    }
    // reveal row by row (objects sharing a y fade together)
    const ys = [...new Set(texts.map((e) => e[0]))].sort((a, b) => a - b);
    staggerAlpha(scene, ys.map((y) => texts.filter((e) => e[0] === y).map((e) => e[1])), { start: 110, step: 20 });

    // Resonance bar: XP progress inside the current level. Same paint as Game Over, so a player who
    // just levelled sees the same fill they saw there.
    const b = layout.bar;
    const bar = scene.add.graphics();
    this.panel.add(bar);
    this.unbindBar = theme.bind((pal) => {
      bar.clear();
      paintGlowBar(bar, pal, b, b.ratio, b.color);
    });

    // W3: signature toggles. Only unlocked biomes get a row, and toggling one persists the profile so a
    // player's choice survives a reload. Toggling is cosmetic-adjacent but real: it changes which biome
    // sectors their next run can contain, which is why mask-scoped stats exist.
    // SHARD SHOP moved here from the Title menu: Title's band physically fits six 2x rows and the shop
    // was the seventh (it overran the DAILY PATCH strip). It sits on this screen because Profile is where
    // you already look at what you own and what it looks like.
    if (layout.shopButton) {
      const sb = foot(layout.shopButton, 1);
      this.shopButton = new Button(scene, theme, {
        x: sb.x, y: sb.y, w: sb.w, h: sb.h, label: 'SHARD SHOP', color: 'amber',
        onClick: () => this._openShop(),
      });
      this.panel.add(this.shopButton);
      // The button is pointer-only by design (Button's own doc says keyboard users reach the action
      // through scene-level keys). That was fine while the shop also had a Title row; it is now the ONLY
      // way in, so Profile has to provide the key path itself.
      this.shopFocus = new Phaser.GameObjects.Graphics(scene);
      this.panel.add(this.shopFocus);
    }

    this.biomeDefs = biomeDefs;
    const service = scene.registry.get(REG.PROGRESSION);
    this.profileStore = (service && service.store) || null;
    this.toggleRows = this._toggleRows();
    // Phone (#496): the signature names and toggles live on their own scrolling screen; one 32 px button opens it.
    if (layout.sigButton) {
      const sg = layout.sigButton;
      this.sigButton = new Button(scene, theme, {
        x: sg.x, y: sg.y, w: sg.w, h: sg.h, label: 'BIOME SIGNATURES', color: 'magenta', fitScale: 2,
        onClick: () => this._openSignatures(),
      });
      this.panel.add(this.sigButton);
    }
    if (this.toggleRows.length && layout.toggleMenu) {
      const items = this.toggleRows.map((r) => ({
        kind: 'choice',
        // Decision 3: NAME + NEW / SEEN / DONE (ProfileLayout.toggleLabel), coloured by state.
        label: toggleLabel(r).text,
        color: toggleLabel(r).color,
        options: [{ value: false, label: 'OFF' }, { value: true, label: 'ON' }],
        get: () => {
          const p = scene.registry.get(REG.PROFILE) || {};
          const row = biomeToggleRows(p, this.biomeDefs).find((x) => x.id === r.id);
          return Boolean(row && row.enabled);
        },
        set: (v) => this._setBiome(r.id, Boolean(v)),
      }));
      // Geometry from the layout, so the menu can never be drawn on top of the biome names again.
      const band = layout.toggleMenu;
      this.sigMenu = new MenuList(scene, theme, {
        x: band.x, y: band.y, w: band.w, rowH: band.rowH, items, color: 'magenta', parent: this.panel,
        // The layout balances the columns from its own count; never let a longer item list spill into a
        // third, off-panel column if the two counts ever disagree.
        columns: band.columns, rowsPerColumn: Math.max(band.rowsPerColumn, Math.ceil(items.length / band.columns)),
      });
      staggerMenuRows(scene, this.sigMenu, { start: 260, step: 14 });
    }

    // W5: the achievements grid opens from here, as the spec places it in the Profile view. The button
    // sits bottom-left because BACK owns bottom-right; the layout module owns both boxes so the two can
    // never be drawn on top of each other.
    if (layout.achButton) {
      const bb = foot(layout.achButton, 0);
      this.achButton = new Button(scene, theme, {
        x: bb.x, y: bb.y, w: bb.w, h: bb.h, label: 'ACHIEVEMENTS', color: 'amber',
        onClick: () => this._openAchievements(),
      });
      this.panel.add(this.achButton);
    }

    // SHOP-2: TITLES, third in the bottom strip. Opens the title picker, which replaces this view the way
    // the achievements grid does and returns here on BACK.
    if (layout.titlesButton) {
      const tb = foot(layout.titlesButton, 2);
      this.titlesButton = new Button(scene, theme, {
        x: tb.x, y: tb.y, w: tb.w, h: tb.h, label: 'TITLES', color: 'lime',
        onClick: () => this._openTitles(),
      });
      this.panel.add(this.titlesButton);
    }
  }

  /** Open the TITLES picker from inside the profile, replacing this view; BACK rebuilds the profile. */
  _openTitles() {
    uiSfx(this.scene, 'uiSelect');
    const scene = this.scene;
    const theme = this.theme;
    const onClose = this.onClose;
    const onShop = this._onShop;
    const next = new TitlesView(scene, theme, {
      onClose: () => {
        // Same order as the achievements grid: build the profile first, then destroy the picker, so the
        // picker's panel can never be left pinned over the Title menu.
        const back = new ProfileView(scene, theme, { onClose, onShop });
        next.destroy();
        scene.view = back;
      },
    });
    this.destroy();
    this.scene.view = next;
  }

  /** Open the achievements grid from inside the profile, replacing this view. */
  _openAchievements() {
    uiSfx(this.scene, 'uiSelect');
    const scene = this.scene;
    const theme = this.theme;
    const onClose = this.onClose;
    const onShop = this._onShop;
    const next = new AchievementsView(scene, theme, {
      onClose: () => {
        // Backing out of the grid returns to the PROFILE view the player came from, not to the Title
        // screen: ejecting them a screen further than they went in is a navigation bug the player feels.
        // The GRID is what gets destroyed here (this profile is already gone): destroying `this` instead
        // left the depth-500 grid pinned over the Title menu for good. The rebuilt profile keeps onShop,
        // or SHARD SHOP would silently just close it.
        const back = new ProfileView(scene, theme, { onClose, onShop });
        next.destroy();
        scene.view = back;
      },
      biomeDefs: this.biomeDefs,
    });
    this.destroy();
    this.scene.view = next;
  }

  /** Phone: open the SIGNATURES list in this view's place; BACK rebuilds the profile (same order as TITLES). */
  _openSignatures() {
    uiSfx(this.scene, 'uiSelect');
    const scene = this.scene;
    const theme = this.theme;
    const onClose = this.onClose;
    const onShop = this._onShop;
    const summary = (this._layout.items.find((it) => it.key === 'biome-progress') || {}).text;
    const next = new SignaturesView(scene, theme, {
      rows: signatureListRows({ toggles: this._toggleRows(), nameRows: this._layout.nameRows || [] }),
      get: (id) => {
        const row = biomeToggleRows(scene.registry.get(REG.PROFILE) || {}, this.biomeDefs).find((x) => x.id === id);
        return Boolean(row && row.enabled);
      },
      set: (id, on) => this._setBiome(id, on),
      summary,
      onClose: () => {
        const back = new ProfileView(scene, theme, { onClose, onShop });
        next.destroy();
        scene.view = back;
      },
    });
    this.destroy();
    scene.view = next;
  }

  /** Unlocked biomes as toggle rows (empty before any unlock). */
  _toggleRows() {
    try {
      return biomeToggleRows(this.scene.registry.get(REG.PROFILE) || {}, this.biomeDefs).filter((r) => r.unlocked);
    } catch (e) {
      return [];
    }
  }

  /**
   * Apply one toggle and persist it. `toggleBiome` flips, so it is called only when the desired state
   * differs from the current one - calling it unconditionally would invert an already-correct row.
   */
  _setBiome(id, on) {
    const prof = this.scene.registry.get(REG.PROFILE);
    if (!prof) return;
    const row = biomeToggleRows(prof, this.biomeDefs).find((x) => x.id === id);
    if (!row || row.enabled === on) return;
    const next = toggleBiome(prof, id, this.biomeDefs);
    const service = this.scene.registry.get(REG.PROGRESSION);
    const store = this.profileStore || (service && service.store) || null;
    try {
      if (store) {
        this.scene.registry.set(REG.PROFILE, store.save(next));
      } else {
        this.scene.registry.set(REG.PROFILE, next);
      }
    } catch (e) { /* a denied storage write must not break the menu */ }
  }

  /**
   * Open the shop from this screen.
   *
   * Kept as one method so the pointer button and the key path cannot diverge: the keyboard used to be
   * unable to reach the shop at all, which is only possible if the two entry points are separate code.
   */
  _openShop() {
    const go = this._onShop;
    // A hop, not a close: the host opens the shop in this view's place (TitleScene._openView destroys it) and keeps where
    // the profile was opened from. close() would run onClose first, back out to MORE, and lose that origin (#494).
    if (!go) { this.close(); return; }
    uiSfx(this.scene, 'uiSelect');
    go();
  }

  /**
   * Focus targets in visual order: the signature rows, then ACHIEVEMENTS, SHARD SHOP and BACK (the
   * bottom strip, left to right).
   *
   * ProfileView used to forward every action straight to `sigMenu`, which wraps inside its own five
   * rows — so keyboard and gamepad could never leave the toggles, and SHARD SHOP (the only route to the
   * shop) was unreachable without a mouse. A single ordered list is what makes it reachable: up/down walk
   * it, and confirm activates whichever entry holds focus.
   *
   * ACHIEVEMENTS was pointer-only (its button was never a target), so the grid could not be opened by
   * keyboard or pad. It sits before SHARD SHOP because it is left of it on screen; first focus still
   * lands on SHARD SHOP (`length - 2`) when there are no toggle rows.
   *
   * @returns {Array<{kind:'row'|'ach'|'buy'|'back', index?:number}>}
   */
  _focusTargets() {
    const out = [];
    const rows = this.sigMenu ? this.sigMenu.items.length : 0;
    if (this.sigButton) out.push({ kind: 'sig' });
    for (let i = 0; i < rows; i += 1) out.push({ kind: 'row', index: i });
    if (this.achButton) out.push({ kind: 'ach' });
    if (this.shopButton) out.push({ kind: 'buy' });
    if (this.titlesButton) out.push({ kind: 'titles' });
    out.push({ kind: 'back' });
    return out;
  }

  /** Paint the focus ring on whichever target holds focus (rows are highlighted by MenuList itself). */
  _paintFocus() {
    if (!this.shopFocus) return;
    const g = this.shopFocus;
    const pal = this.theme.pal;
    g.clear();
    const t = this._focusTargets()[this.focusIdx];
    if (!t) return;
    let r = null;
    if (t.kind === 'sig' && this.sigButton) r = { x: this.sigButton.x, y: this.sigButton.y, w: this.sigButton.w, h: this.sigButton.h };
    if (t.kind === 'ach' && this.achButton) r = { x: this.achButton.x, y: this.achButton.y, w: this.achButton.w, h: this.achButton.h };
    if (t.kind === 'buy' && this.shopButton) r = { x: this.shopButton.x, y: this.shopButton.y, w: this.shopButton.w, h: this.shopButton.h };
    if (t.kind === 'titles' && this.titlesButton) r = { x: this.titlesButton.x, y: this.titlesButton.y, w: this.titlesButton.w, h: this.titlesButton.h };
    if (t.kind === 'back' && this.back) r = { x: this.back.x, y: this.back.y, w: this.back.w, h: this.back.h };
    if (!r) return;
    paintFocusRing(g, pal, r, t.kind === 'back' ? 'magenta' : 'amber');
  }

  handleAction(action) {
    if (action === 'cancel') {
      this.close();
      return true;
    }

    const targets = this._focusTargets();
    // Focus lives here, not in MenuList: the menu's own selection wraps inside its rows, which is exactly
    // why the shop was unreachable. One ordered list means one place that decides where focus is, and the
    // menu's highlight is a mirror of it rather than a second, competing cursor.
    if (this.focusIdx === undefined || this.focusIdx === null || this.focusIdx >= targets.length) {
      // Land on the first row if there is one; otherwise on the first button. Never on BACK, so the
      // first press moves into the screen rather than leaving it.
      // With no rows, SHARD SHOP (found by kind: TITLES now sits between it and BACK).
      const buyIdx = targets.findIndex((x) => x.kind === 'buy');
      this.focusIdx = this.sigMenu || this.sigButton ? 0 : (buyIdx >= 0 ? buyIdx : Math.max(0, targets.length - 2));
      this._syncMenu();
      this._paintFocus();
      if (action !== 'confirm') return true;
    }

    const cur = targets[this.focusIdx];
    if (!cur) return true;

    if (action === 'up' || action === 'down') {
      const next = this.focusIdx + (action === 'up' ? -1 : 1);
      if (next < 0 || next >= targets.length) return true; // clamp: no wrap onto BACK by accident
      this.focusIdx = next;
      this._syncMenu();
      this._paintFocus();
      uiSfx(this.scene, 'uiMove');
      return true;
    }

    if (action === 'left' || action === 'right') {
      // Only a toggle row is horizontally adjustable; on the buttons this is a no-op, not an exit.
      if (cur.kind !== 'row' || !this.sigMenu) return true;
      this.sigMenu._adjust(cur.index, action === 'left' ? -1 : 1);
      return true;
    }

    if (action === 'confirm') {
      if (cur.kind === 'row' && this.sigMenu) {
        this.sigMenu.activate();
      } else if (cur.kind === 'buy') {
        uiSfx(this.scene, 'uiSelect');
        this._openShop();
      } else if (cur.kind === 'ach') {
        this._openAchievements();
      } else if (cur.kind === 'sig') {
        this._openSignatures();
      } else if (cur.kind === 'titles') {
        this._openTitles();
      } else {
        this.close();
      }
      return true;
    }
    return true;
  }

  /** Mirror this view's focus onto the menu's highlight. */
  _syncMenu() {
    if (!this.sigMenu) return;
    const t = this._focusTargets()[this.focusIdx];
    if (t && t.kind === 'row') this.sigMenu.setSelected(t.index, true);
  }

  destroy() {
    if (this.unbindBar) this.unbindBar();
    this.unbindBar = null;
    if (this.unbindDeco) this.unbindDeco();
    this.unbindDeco = null;
    if (this.versionReveal) this.versionReveal.destroy();
    this.versionReveal = null;
    super.destroy();
  }
}

/**
 * W5: ACHIEVEMENTS grid. Read-only; nothing here writes the profile.
 *
 * Paged because 29 rows will not fit above a BACK button, and paging is done by swapping this view's own
 * text objects rather than rebuilding the panel: rebuilding would re-run the constructor and lose the
 * player's page when the palette changes.
 *
 * LEFT/RIGHT (or 'prev'/'next') page; cancel closes, which the base class already does.
 */
export class AchievementsView extends View {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Theme.js').Theme} theme
   * @param {{onClose:function():void, page?:number, biomeCount?:number, biomeDefs?:Object[]}} o
   */
  constructor(scene, theme, o) {
    const profile = scene.registry.get(REG.PROFILE);
    const biomeDefs = o.biomeDefs || Object.values((scene.registry.get(REG.CONTENT) || {}).biomes || {});
    const layout = achievementsLayout({
      profile,
      page: o.page || 0,
      // ACH-6: no catalogue-size default. The grid reads the profile's ENCOUNTERED count (decision 3); only an
      // explicit caller figure is passed through.
      biomeCount: o.biomeCount,
    });
    super(scene, theme, { w: layout.w, h: layout.h, title: 'ACHIEVEMENTS', color: 'amber', onClose: o.onClose, y: 13, backLabel: 'BACK', compactBack: true });
    this.profile = profile;
    this.biomeDefs = biomeDefs;
    this.biomeCount = o.biomeCount;
    this.page = layout.page;
    this.rows = [];
    // Decoration under the rows (card washes, progress rails, section rules, pager) and the header summary:
    // how much of the catalogue is unlocked, as a count and a glowing bar in the title-tab line.
    this.deco = scene.add.graphics();
    this.panel.add(this.deco);
    const got = Object.keys((profile && profile.achievements) || {}).length;
    const total = Math.max(got, visibleAchievements(profile).length);
    this.summary = { ratio: total ? got / total : 0, x: this.w - 10 - 64, y: 4, w: 64, h: 7 };
    const txt = `${got}/${total}`;
    const sumText = new NeonText(scene, theme, this.summary.x - 6 - measureText(txt), 4, txt, { color: 'amber', outline: 'none' });
    this.panel.add(sumText);
    // Phone: no keys to name, and no pages: the whole catalogue is one scrolling list (_buildCompact).
    if (!this.compact) {
      const caps = new Keycaps(scene, theme, { x: sumText.x - 14, y: 2, align: 'right', color: 'amber',
        items: [{ keys: ['←', '→'], label: 'PAGE' }] });
      this.panel.add(caps);
    }
    this.unbindDeco = theme.bind((pal) => this._paintDeco(pal));
    if (this.compact) this._buildCompact();
    else this._paint();
  }

  /**
   * Phone (#496): every visible achievement in one windowed list of 32 px rows at scale 2 where the words fit, in
   * place of 13-row pages turned by keys. Rows are selectable so a tap (or up/down) shows that achievement's
   * description on the two lines under the list; nothing here writes the profile.
   */
  _buildCompact() {
    const C = ACH_COMPACT;
    const rows = achievementsListRows({ profile: this.scene.registry.get(REG.PROFILE) || this.profile, biomeCount: this.biomeCount });
    this.listRows = rows;
    const items = rows.map((r) => {
      const it = r.kind === 'header'
        ? { kind: 'static', label: r.label, color: r.color, heading: true, disabled: true }
        : { kind: 'action', label: r.label, sub: r.sub, color: r.color, tint: r.done ? 'lime' : undefined, subColor: r.subColor, subAlpha: 1,
          onSelect: () => this._showDesc() };
      const f = fitMenuRow(it, C.list.w, { gutter: MENU_SCROLLBAR_W + 2 });
      return { ...it, scale: f.scale, valueScale: f.valueScale, sub: f.sub };
    });
    this.menu = new MenuList(this.scene, this.theme, {
      x: C.list.x, y: C.list.y, w: C.list.w, rowH: C.rowH, items, color: 'amber', parent: this.panel, visibleRows: C.visibleRows,
    });
    const setSelected = this.menu.setSelected.bind(this.menu);
    this.menu.setSelected = (n, silent) => { setSelected(n, silent); this._showDesc(); };
    this.descText = new NeonText(this.scene, this.theme, C.desc.x, C.desc.y, '', { color: 'text', alpha: 0.85, outline: 'none' });
    this.panel.add(this.descText);
    this._showDesc();
  }

  /** The selected achievement's description, wrapped to the two lines under the phone list. */
  _showDesc() {
    if (!this.menu || !this.descText || !this.descText.scene) return;
    const r = this.listRows[this.menu.selected];
    const C = ACH_COMPACT;
    this.descText.setText(r && r.desc ? wrapText(String(r.desc).toUpperCase(), C.desc.w, C.desc.lines) : '');
  }

  /** Painted under the row texts; repainted on page turns and palette swaps. */
  _paintDeco(pal) {
    const g = this.deco;
    const L = this._layout;
    if (!g) return;
    g.clear();
    paintGlowBar(g, pal, this.summary, this.summary.ratio, 'amber', { segments: 0, glow: 0.6 });
    if (!L) return; // phone list: MenuList paints its own rows
    const left = 12;
    const right = this.w - 12;
    const byKey = new Map(L.items.map((it) => [it.key, it]));
    for (const r of L.rows) {
      if (r.kind === 'header') {
        paintRule(g, left + measureText(r.label) + 6, right, r.y + 4, pal.amber, 0.7);
        continue;
      }
      if (r.done) {
        // earned: lime wash, a bright edge and a tick beside the count
        g.fillStyle(pal.lime, 0.07);
        g.fillRect(8, r.y - 2, this.w - 16, 12);
        g.fillStyle(pal.lime, 0.9);
        g.fillRect(8, r.y - 2, 2, 12);
        const p = byKey.get(`p-${r.id}`);
        if (p) paintPattern(g, p.x - 9, r.y + 1, CHECK_GLYPH, pal.lime, 1);
      } else {
        // pending: a thin rail under the row with its progress filled in
        const rw = right - left;
        g.fillStyle(pal.cyan, 0.12);
        g.fillRect(left, r.y + 10, rw, 1);
        const fw = Math.round(rw * Math.min(1, Math.max(0, r.ratio || 0)));
        if (fw > 0) {
          g.fillStyle(pal.cyan, 0.75);
          g.fillRect(left, r.y + 10, fw, 1);
          g.fillStyle(pal.cyan, 0.2);
          g.fillRect(left, r.y + 11, fw, 1);
          g.fillStyle(pal.text, 0.9);
          g.fillRect(left + fw - 1, r.y + 10, 1, 1);
        }
      }
    }
    // pager: one square per page, the current one lit
    const pages = L.pages;
    const px = 12 + measureText(L.footer.text) + 10;
    for (let i = 0; i < pages; i++) {
      const on = i === L.page;
      const x = px + i * 8;
      const y = L.footer.y + 1;
      if (on) glowRectPx(g, x, y, 5, 5, pal.magenta, 1);
      g.fillStyle(pal.magenta, on ? 1 : 0.3);
      g.fillRect(x, y, 5, 5);
      if (!on) { g.fillStyle(pal.bg, 1); g.fillRect(x + 1, y + 1, 3, 3); }
    }
  }

  /** Draw the current page, replacing whatever was drawn for the previous one. */
  _paint() {
    for (const t of this.rows) t.destroy();
    this.rows = [];
    const layout = achievementsLayout({
      profile: this.scene.registry.get(REG.PROFILE) || this.profile,
      page: this.page,
      biomeCount: this.biomeCount,
    });
    this.page = layout.page;
    this.pages = layout.pages;
    this._layout = layout;
    const byY = new Map();
    for (const it of layout.items) {
      // Same rule as ProfileView: layout boxes are top-left, so never re-apply an origin.
      const t = new NeonText(this.scene, this.theme, it.x, it.y, it.text, {
        color: it.color, outline: it.outline, alpha: it.alpha,
      });
      this.panel.add(t);
      this.rows.push(t);
      if (!byY.has(it.y)) byY.set(it.y, []);
      byY.get(it.y).push(t);
    }
    if (this.deco) this._paintDeco(this.theme.pal);
    // each page deals its rows in, top to bottom
    staggerAlpha(this.scene, [...byY.keys()].sort((a, b) => a - b).map((y) => byY.get(y)), { start: this._dealt ? 0 : 120, step: 16 });
    this._dealt = true;
  }

  /** Move by `delta` pages, clamped, and repaint only when the page actually changes. */
  _turn(delta) {
    const next = Math.max(0,Math.min(this.pages - 1,this.page + delta));
    if (next === this.page) return false;
    this.page = next;
    this._paint();
    uiSfx(this.scene, 'uiMove');
    return true;
  }

  handleAction(action) {
    if (action === 'cancel') {
      this.close();
      return true;
    }
    if (this.compact && this.menu) {
      // phone list: up/down walk it, left/right jump a window's worth, confirm only shows the description
      if (action === 'left' || action === 'right') { this.menu.scrollBy((action === 'left' ? -1 : 1) * this.menu.visibleRows); return true; }
      if (action === 'up' || action === 'down') return this.menu.handleAction(action);
      return true;
    }
    if (action === 'left') return this._turn(-1);
    if (action === 'right') return this._turn(1);
    // Confirm is a no-op on a read-only grid rather than closing it: a player paging with confirm would
    // otherwise be ejected from the screen they were reading.
    if (action === 'confirm') return true;
    return true;
  }

  destroy() {
    if (this.unbindDeco) this.unbindDeco();
    this.unbindDeco = null;
    super.destroy();
  }
}

/**
 * Shop/Titles row state -> how it looks. Returns null for rows with no state chip. The wording of the state
 * stays in the layout (state is text, not only colour); this only chooses the dressing:
 *   EQUIPPED  solid lime chip, lime row wash          (clearly "on")
 *   EQUIP     outline lime chip, lime dot in the gutter  (owned)
 *   price     bright amber chip with a shard           (buy it now)
 *   too dear  dim amber chip                           (unlocked, cannot afford)
 *   LVL n     dim chip with a padlock                  (locked)
 */
function chipStyle(r) {
  switch (r.kind) {
    case 'item':
    case 'default':
      if (r.equipped) return { mode: 'solid', key: 'lime', text: 'lime', alpha: 1 };
      if (r.owned || r.kind === 'default') return { mode: 'outline', key: 'lime', text: 'lime', alpha: 1 };
      if (r.locked || r.state === 'ACHIEVEMENT') return { mode: 'dim', key: 'text', text: 'text', alpha: 0.55, glyph: 'lock' };
      if (r.disabled) return { mode: 'dim', key: 'amber', text: 'amber', alpha: 0.6, glyph: 'shard' };
      return { mode: 'bright', key: 'amber', text: 'amber', alpha: 1, glyph: 'shard' };
    case 'boost':
      return r.locked ? { mode: 'dim', key: 'text', text: 'text', alpha: 0.55, glyph: 'lock' } : null;
    case 'upgradeItem':
      if (!r.state) return null;
      // Locked until the parent track reaches its prerequisite rank: a dim padlock chip, never the shard price.
      if (r.locked) return { mode: 'dim', key: 'text', text: 'text', alpha: 0.55, glyph: 'lock' };
      return r.disabled ? { mode: 'dim', key: 'amber', text: 'amber', alpha: 0.6, glyph: 'shard' }
        : { mode: 'bright', key: 'amber', text: 'amber', alpha: 1, glyph: 'shard' };
    case 'gym':
      return r.disabled ? { mode: 'dim', key: 'text', text: 'text', alpha: 0.55, glyph: 'lock' }
        : String(r.state).startsWith('LOCKED') ? { mode: 'bright', key: 'amber', text: 'amber', alpha: 1, glyph: 'lock' }
          : { mode: 'outline', key: 'lime', text: 'lime', alpha: 1 };
    case 'archiveBuy':
      return r.disabled ? { mode: 'dim', key: 'amber', text: 'amber', alpha: 0.6, glyph: 'shard' }
        : { mode: 'bright', key: 'amber', text: 'amber', alpha: 1, glyph: 'shard' };
    case 'upgradeLink':
    case 'archiveLink':
    case 'gymSetupLink':
      return { mode: 'outline', key: 'lime', text: 'lime', alpha: 1 };
    default:
      return null;
  }
}

/**
 * Give MenuList items (aligned 1:1 with the layout rows) the colours their state chips need: the state word
 * wears the chip's colour, equipped labels wear lime, section headers become bright headings.
 * @param {object[]} items @param {object[]} rows
 * @returns {object[]} items
 */
function dressShopItems(items, rows) {
  items.forEach((it, i) => {
    const r = rows[i];
    if (!r) return;
    if (r.kind === 'header') { it.heading = true; it.color = 'magenta'; return; }
    const st = chipStyle(r);
    if (st && it.sub) { it.subColor = st.text; it.subAlpha = st.alpha; }
    if (st && it.note) { it.noteColor = st.text; it.noteAlpha = st.alpha; }
    if (r.equipped) it.tint = 'lime';
  });
  return items;
}

/**
 * Phone (#496) list for a Shop / Titles page: the same rows and items, minus the BANK head row (drawn beside the title
 * strip instead), each row at the largest scale its words fit (2 where they do), in a window of 32 px rows that
 * scrolls (ShopLayout.compactShopFrame). Milestone notes are dropped; the state chip's words stay as the row's sub.
 * Keeps the previous list's scroll so a purchase or a toggle does not jump the list.
 * @param {View} view a compact ShopView / TitlesView @param {object} layout @param {object[]} items @param {string} color
 * @returns {MenuList}
 */
function buildCompactShopMenu(view, layout, items, color) {
  const F = compactShopFrame({ w: view.w, footerY: view.viewFrame.footerY });
  const keep = layout.rows.map((r, i) => i).filter((i) => layout.rows[i].kind !== 'head');
  view._compactRows = keep.map((i) => layout.rows[i]);
  view._compactFrame = F;
  const its = keep.map((i) => {
    const it = { ...items[i], note: undefined, noteInset: undefined };
    const f = fitMenuRow(it, F.band.w, { gutter: MENU_SCROLLBAR_W + 2 });
    return { ...it, scale: f.scale, valueScale: f.valueScale, sub: f.sub };
  });
  const top = view._compactTop || 0;
  const menu = new MenuList(view.scene, view.theme, {
    x: F.band.x, y: F.band.y, w: F.band.w, rowH: F.rowH, items: its, color, parent: view.panel,
    visibleRows: F.visibleRows, scale: 2, valueScale: 2,
    onScroll: (t) => { view._compactTop = t; view._paintDeco(view.theme.pal); },
  });
  if (top) menu.scrollTo(top);
  return menu;
}

/** The BANK line of a compact Shop / Titles page, right of the title strip (it no longer scrolls with the rows). */
function compactBankTexts(view, layout) {
  const head = layout.head || layout.rows.find((r) => r.kind === 'head');
  const F = view._compactFrame;
  if (!head || !head.texts || !F) return [];
  return head.texts.map((t) => {
    const txt = new NeonText(view.scene, view.theme, F.bank.right - measureText(t.text), F.bank.y, t.text, { color: t.color });
    view.panel.add(txt);
    return txt;
  });
}

/**
 * Compact deco: the equipped wash and rail, the owned dot and the heading rules, on the rows inside the window only
 * (the state chips stay off: at scale 2 the state's own words are the chip). Repainted on every scroll.
 */
function paintShopDecoCompact(g, pal, view) {
  const menu = view.menu;
  const rows = view._compactRows;
  const F = view._compactFrame;
  if (!menu || !rows || !F) return;
  const { band, rowH } = F;
  rows.forEach((r, i) => {
    if (!menu.rowInWindow(i)) return;
    const y = band.y + menu._rowY(i);
    const w = band.w - MENU_SCROLLBAR_W - 2;
    if (r.kind === 'header') {
      const it = menu.items[i];
      paintRule(g, band.x + 14 + measureText(r.label) * (it.scale || 2) + 6, band.x + w - 8, y + Math.floor(rowH / 2), pal.magenta, 0.7);
      return;
    }
    if (r.equipped) {
      g.fillStyle(pal.lime, 0.09);
      g.fillRect(band.x, y, w, rowH - 1);
      g.fillStyle(pal.lime, 0.85);
      g.fillRect(band.x, y, 2, rowH - 1);
    } else if (r.owned) {
      g.fillStyle(pal.lime, 0.8);
      g.fillRect(band.x + 9, y + Math.floor(rowH / 2) - 1, 3, 3);
    }
  });
}

/** Number of catalogue pages the pager dots show (ShopLayout.SHOP_PAGES). */
const SHOP_PAGE_COUNT = 4;

/**
 * Paint the shop/titles decoration (under the MenuList text): state chips, equipped washes, owned dots,
 * section rules, the shard glyph by BANK and the page pips.
 * @param {Phaser.GameObjects.Graphics} g @param {Object<string,number>} pal
 * @param {{rows:object[], rowH:number, band:{x:number,y:number,w:number}}} layout
 */
function paintShopDeco(g, pal, layout) {
  const { band, rowH } = layout;
  const edge = band.x + band.w - 8; // where MenuList right-aligns sub text
  // The upgrade page keeps BANK out of its rows (it shares the BACK TO SHOP row), so it hands the head over separately.
  for (const r of layout.head ? [layout.head, ...layout.rows] : layout.rows) {
    if (r.kind === 'head') {
      const t = r.texts && r.texts[0];
      if (t) paintPattern(g, t.x - 9, r.y + 1, SHARD_GLYPH, pal.amber, 1);
      continue;
    }
    if (r.kind === 'header') {
      paintRule(g, band.x + 14 + measureText(r.label) + 6, edge, r.y + 5, pal.magenta, 0.7);
      continue;
    }
    if (r.equipped) {
      g.fillStyle(pal.lime, 0.09);
      g.fillRect(band.x, r.y, band.w, rowH - 1);
      g.fillStyle(pal.lime, 0.85);
      g.fillRect(band.x, r.y, 2, rowH - 1);
    } else if (r.owned) {
      g.fillStyle(pal.lime, 0.8);
      g.fillRect(band.x + 10, r.y + 4, 2, 2);
    }
    if (r.kind === 'page') {
      const w = SHOP_PAGE_COUNT * 7 - 2;
      const x0 = edge - measureText(r.state) - 8 - w;
      for (let i = 0; i < SHOP_PAGE_COUNT; i++) {
        const on = i === r.page;
        g.fillStyle(pal.magenta, on ? 1 : 0.3);
        g.fillRect(x0 + i * 7, r.y + 3, 5, 4);
      }
      continue;
    }
    const st = chipStyle(r);
    if (st && r.state) paintStateChip(g, pal, { right: edge + 3, y: r.y + 1, textW: measureText(String(r.state)), colorKey: st.key, mode: st.mode, glyph: st.glyph });
  }
}

/**
 * W4: SHARD SHOP — buy cosmetics and equip them, and set the pre-run boost loadout.
 *
 * One action per row ("get me this") rather than a BUY then EQUIP dance: if the player owns it, selecting
 * equips it; if they can afford it, selecting buys and equips in one atomic save. Both paths go through
 * ProfileStore's pure functions, so the cannot-go-negative / cannot-double-buy rules are enforced in the
 * tested layer and this view only chooses which rule to invoke.
 *
 * Boosts live here too because they are the same shape of decision (a spend, then a persistent choice) and
 * because the spec makes them "chosen on a pre-run loadout" — this is that loadout screen.
 */
export class ShopView extends View {
  /** @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme @param {{onClose:function():void}} o */
  constructor(scene, theme, o) {
    const layout = shopLayout({ profile: scene.registry.get(REG.PROFILE), levels: (scene.registry.get(REG.CONTENT) || {}).progression, page: 0 });
    super(scene, theme, {
      w: layout.w, h: layout.h, title: 'SHARD SHOP', color: 'amber', onClose: o.onClose, y: 22, backLabel: 'BACK', compactBack: true,
    });

    this.service = scene.registry.get(REG.PROGRESSION);
    this.store = (this.service && this.service.store) || null;

    // ONE MenuList for the whole panel: headers, item rows, boosts and the loadout line are items in the
    // same list, so they all share one row pitch and cannot be drawn over each other. Nothing else is
    // drawn into this panel except the frame and BACK.
    this.menu = null;
    // F4 fit: the catalogue is paged by slot (ShopLayout.SHOP_PAGES). The page row is the first selectable
    // row, so the shop opens with focus on "← TRAIL →" and left/right is the first thing a player tries.
    this.page = 0;
    this.upgradePage = false;
    this.gymSetupPage = false;
    this.archivePage = false;
    this.archivePageIndex = 0;
    this.archives = [];
    this.archiveSelected = null;
    this.archiveNotice = '';
    this.archiveBusy = false;
    this.archiveQuery = '';
    // Ephemeral original-generator geometry observations. Never saved to a
    // profile/IDB/ghost tape or computed until the player searches a trait.
    this.archiveTraits = null;
    this.archiveTraitEpoch = 0;
    this.archiveSearchBox = null;
    this.archiveSearchPanel = null;
    this.archiveSearchDim = null;
    // state chips, washes and rules live on one Graphics UNDER the list (added before any menu exists, so
    // every rebuilt menu lands above it); repainted from the current layout on every _build
    this.deco = scene.add.graphics();
    this.panel.add(this.deco);
    this._layout = null;
    this.unbindDeco = theme.bind((pal) => this._paintDeco(pal));
    // Keyboard help; a phone has no keys to name (and BACK's 32 px row needs the space).
    this.hintRow = this.compact ? null : new Keycaps(scene, theme, { x: 12, y: this.h - 19, color: 'amber',
      items: [{ keys: ['←', '→'], label: 'PAGE' }, { keys: ['ENTER'], label: 'BUY / EQUIP' }] });
    if (this.hintRow) this.panel.add(this.hintRow);
    this._build();
  }

  _paintDeco(pal) {
    if (!this.deco || !this._layout) return;
    this.deco.clear();
    if (this.compact) paintShopDecoCompact(this.deco, pal, this);
    else paintShopDeco(this.deco, pal, this._layout);
  }

  _profile() {
    return this.scene.registry.get(REG.PROFILE) || {};
  }

  /** The panel's single source of truth: layout rows + menu items, rebuilt together every time. */
  _menuItems(layout) {
    if (this.archivePage) return layout.rows.map((r) => {
      if(r.kind==='archiveBack')return {kind:'action',label:r.label,onSelect:()=>this._showShop()};
      if(r.kind==='archivePager')return {kind:'action',rowKind:'archivePager',label:r.label,sub:r.state,
        onSelect:()=>this._openArchiveSearch()};
      if(r.kind==='archiveEntry')return {kind:'action',id:r.archiveKey,label:r.label,sub:r.state,
        onSelect:()=>this._selectArchive(r.archiveKey)};
      if(r.kind==='archiveShare')return {kind:'action',id:r.archiveKey,label:r.label,sub:r.state,
        onSelect:()=>this._copySelectedArchive()};
      if(r.kind==='archiveConfirm')return {kind:'action',id:r.archiveKey,label:r.label,sub:r.state,
        onSelect:()=>this._deleteSelectedArchive()};
      return {kind:'static',label:r.label,disabled:true};
    });
    if (this.gymSetupPage) return layout.rows.map((r) => {
      if (r.kind === 'gymSetupBack') return {kind:'action',label:r.label,
        onSelect:()=>this._showUpgrades()};
      if (r.kind === 'gymSetupChoice') return {
        kind:'choice',id:r.id,label:r.label,
        options:r.choices.map(n=>({value:n,label:r.id==='launchRisePxS'
          ? 'UP '+Math.abs(n) : String(n)})),
        get:()=>this._gymSetup()[r.id],
        set:v=>this._setGymOption(r.id,v),
      };
      if (r.kind === 'gymSetupStart') return {kind:'action',label:r.label,
        onSelect:()=>this.scene.startRun('bsod-gym',0,{gym:true})};
      return {kind:'static',label:r.label,disabled:true};
    });
    if (this.upgradePage) return layout.rows.map((r) => {
      if (r.kind === 'upgradeBack') return { kind: 'action', label: r.label, onSelect: () => this._showShop() };
      if (r.kind === 'upgradeToggle') return {
        kind: 'choice', label: r.label,
        options: [{ value: false, label: 'OFF' }, { value: true, label: 'ON' }],
        get: () => this._profile().upgradesEnabled === true,
        set: v => this._setUpgradeMode(v === true),
      };
      if (r.kind === 'gym') return {
        kind: 'action', id: r.id, label: r.label, sub: r.state,
        disabled: r.disabled, onSelect: () => this._chooseBsodGym(),
      };
      if (r.kind === 'gymSetupLink') return {
        kind:'action',id:r.id,label:r.label,sub:r.state,
        onSelect:()=>this._showGymSetup(),
      };
      if (r.kind === 'upgradeItem') return {
        kind: 'action', id: r.id, label: r.label, sub: r.state,
        // Own text, right-aligned left of the chip (ShopLayout.noteInset), never part of the sub string.
        note: r.note || '', noteInset: r.noteInset || 0,
        disabled: r.disabled === true, onSelect: () => this._buyUpgrade(r.id),
      };
      return { kind: 'static', label: r.label, disabled: true };
    });
    return shopMenuItems(layout).map((m) => {
      if (m.rowKind === 'upgradeLink') return {
        kind: 'action', label: m.label, sub: m.sub, onSelect: () => this._showUpgrades(),
      };
      if (m.rowKind === 'archiveBuy') return {kind:'action',rowKind:'archiveBuy',label:m.label,sub:m.sub,
        disabled:m.disabled===true,onSelect:()=>this._buyArchiveSlot()};
      if (m.rowKind === 'archiveLink') return {kind:'action',rowKind:'archiveLink',label:m.label,sub:m.sub,
        onSelect:()=>this._openArchiveManager()};
      if (m.rowKind === 'page') {
        // Confirm or a click turns the page forward; left/right are handled in handleAction. An action
        // row, not a choice row: MenuList repaints a choice row after its setter runs, and the setter here
        // rebuilds the whole menu.
        return { kind: 'action', rowKind: 'page', label: m.label, sub: m.sub, disabled: false, onSelect: () => this._turnPage(1) };
      }
      if (m.rowKind === 'item') {
        return { kind: 'action', rowKind: 'item', id: m.id, label: m.label, sub: m.sub, disabled: m.disabled, onSelect: () => this._choose(m.id) };
      }
      if (m.rowKind === 'boost' && m.disabled) {
        // F3: not unlocked yet. Drawn with its unlock level, never focusable, never toggled.
        return { kind: 'action', label: m.label, boostId: m.boostId, sub: m.sub, disabled: true };
      }
      if (m.rowKind === 'boost') {
        return {
          kind: 'choice',
          label: m.label,
          // Carried so the built-game gate can find this row by id and read it back. Without it the row
          // is identified only by its label text, which makes the stale-toggle defect ungatable.
          boostId: m.boostId,
          options: [{ value: false, label: 'OFF' }, { value: true, label: 'ON' }],
          // Read the live profile: a `boosts` snapshot captured here goes stale the moment the toggle is set.
          get: () => (this._profile().boosts || {})[m.boostId] === true,
          set: (v) => this._setBoost(m.boostId, Boolean(v)),
        };
      }
      // Headings and the BANK/loadout lines: real rows in the list for geometry, never selectable.
      return { kind: 'static', label: m.label, disabled: true };
    });
  }

  _levels() {
    return (this.scene.registry.get(REG.CONTENT) || {}).progression;
  }

  _build() {
    const layout = this.archivePage ? courseArchiveManagerLayout({profile:this._profile(),
      archives:this._filteredArchives(),totalArchives:this.archives.length,
      query:this.archiveQuery,page:this.archivePageIndex,selected:this.archiveSelected,notice:this.archiveNotice})
      : this.gymSetupPage ? gymSetupLayout({profile:this._profile()})
      : this.upgradePage ? upgradeShopLayout({ profile: this._profile() })
      : shopLayout({ profile: this._profile(), levels: this._levels(), page: this.page });
    if(this.archivePage)this.archivePageIndex=layout.page;
    // Only the ordinary Shop layout has a page index. Nested Gym setup
    // must preserve the last selected catalogue category for BACK navigation.
    if (!this.upgradePage && !this.gymSetupPage && !this.archivePage) this.page = layout.page;
    // Phone: a page change starts at the top of the new page; a purchase or toggle on the same page keeps the scroll.
    const pageKey = `${this.archivePage}|${this.gymSetupPage}|${this.upgradePage}|${this.page}|${this.archivePageIndex}`;
    if (pageKey !== this._pageKey) this._compactTop = 0;
    this._pageKey = pageKey;
    if (this.menu) { this.menu.destroy(); this.menu = null; }
    // The bank value is drawn outside the list (the list right-aligns only row state), so it has to be
    // torn down with it or every rebuild would stack another "BANK n" on the same pixel.
    for (const t of (this.bankTexts || [])) t.destroy();
    this.bankTexts = [];
    const band = layout.band;
    this._layout = layout;
    this._paintDeco(this.theme.pal);
    const items = dressShopItems(this._menuItems(layout), layout.rows);
    this.menu = this.compact
      ? buildCompactShopMenu(this, layout, items, 'lime')
      : new MenuList(this.scene, this.theme, { x: band.x, y: band.y, w: band.w, rowH: layout.rowH, items, color: 'lime', parent: this.panel });
    if (this.compact) this._paintDeco(this.theme.pal);
    if (!this._revealed) { this._revealed = true; staggerMenuRows(this.scene, this.menu); }
    if (this.compact) { this.bankTexts = compactBankTexts(this, layout); return; }
    // The BANK line is a right-aligned value in the list, not a separate static string, so it refreshes
    // with everything else. MenuList would draw it as a label, so it is rendered beside the list at the
    // head row's own y.
    const head = layout.head || layout.rows.find((r) => r.kind === 'head');
    if (head && head.texts) {
      for (const t of head.texts) {
        const txt = new NeonText(this.scene, this.theme, t.x, t.y, t.text, { color: t.color });
        this.panel.add(txt);
        this.bankTexts.push(txt);
      }
    }
  }

  /** Change only this shop panel, keeping the title/profile ownership and Back semantics. */
  _showUpgrades() {
    ++this.archiveTraitEpoch; // in-flight terrain scan may not re-open a closed modal
    this.archivePage = false;
    this.gymSetupPage = false;
    this.upgradePage = true;
    this._build();
  }

  /** Invisible until five legitimate uninterrupted Bluffs IN THE GYM. */
  _showGymSetup() {
    if (this._profile().bsodGym?.advanced !== true) return;
    this.upgradePage = false;
    this.gymSetupPage = true;
    this._build();
  }

  _gymSetup() {
    return this._profile().bsodGym?.setup || {};
  }

  _setGymOption(key, value) {
    const result = this.store?.setGymSetup({...this._gymSetup(),[key]:value});
    if (result?.ok) this.scene.registry.set(REG.PROFILE,result.profile);
  }

  _showShop() {
    ++this.archiveTraitEpoch;
    this.archivePage = false;
    this.gymSetupPage = false;
    this.upgradePage = false;
    this._build();
  }

  _setUpgradeMode(on) {
    const prof = this._profile();
    // upgradesChosen: the player decided, so ProfileStore keeps an OFF across reloads instead of defaulting it ON.
    const next = { ...prof, upgradesEnabled: !!on, upgradesChosen: true };
    try {
      this.scene.registry.set(REG.PROFILE, this.store ? this.store.save(next) : next);
    } catch {
      this.scene.registry.set(REG.PROFILE, next);
    }
    // MenuList._adjust refreshes its own choice after the setter returns.
    // Do NOT destroy that same menu mid-setter: keyboard/gamepad controls keep
    // their focus and the display updates via the live get() callback.
  }

  _chooseBsodGym() {
    if (this._profile().bsodGym?.owned === true) {
      // The TitleScene owns this route. Gym sessions are never official or ranked.
      this.scene.startRun('bsod-gym', 0, { gym: true });
      return;
    }
    const tx = this.store?.buyBsodGym();
    if (tx?.ok) {
      this.scene.registry.set(REG.PROFILE, tx.profile);
      uiSfx(this.scene, 'uiSelect', { pitch: 1.3 });
    } else {
      uiSfx(this.scene, 'uiBack');
    }
    this._refresh();
  }

  _buyArchiveSlot() {
    const tx=this.store?.buyCourseArchiveSlot();
    if(tx?.ok){
      this.scene.registry.set(REG.PROFILE,tx.profile);
      this.scene.registry.get(REG.GHOSTS)?.setArchiveLimit(
        tx.profile.courseArchive.included+tx.profile.courseArchive.purchased);
      uiSfx(this.scene,'uiSelect',{pitch:1.3});
    }else uiSfx(this.scene,'uiBack');
    this._refresh();
  }

  _archiveLibrary(){return this.scene.registry.get(REG.GHOSTS);}

  /** A query over original generated traits only sees a COMPLETE successful
   * snapshot of all archived canonical courses; partial results fail closed. */
  _filteredArchives(){
    return searchArchiveCourses(this.archives,this.archiveQuery,{
      terrainTraits:this.archiveTraits,
    });
  }

  /** Explicit, bounded, cooperative scan; no background worker, persistent
   * index, network, user identity, or change to the terrain generator.
   * Every course yields one event-loop turn on low-end Chromebooks. When a
   * request is replaced/closed/deleted, the prior snapshot is discarded.
   */
  async _scanArchiveTraits(){
    const epoch=++this.archiveTraitEpoch;
    this.archiveTraits=null;
    if(!isTerrainTraitQuery(this.archiveQuery)||!this.archivePage||!this.alive)return;
    const content=this.scene.registry.get(REG.CONTENT);
    if(!content?.chunks?.length||!content.hazards||!content.powerups||
       !content.terrainMods||!content.biomes){
      this.archiveNotice='TERRAIN CONTENT UNAVAILABLE; NO TRAITS CLAIMED';
      this._build();return;
    }
    // Match the existing archive's canonical identity filter: a corrupt
    // legacy row is never a search candidate and must not poison otherwise
    // valid saved courses. Only genuine canonical rows are scanned.
    const entries=searchArchiveCourses(this.archives,'');
    const observed=new Map();
    this.archiveNotice=`SCANNING GENERATED FIRST 2KM 0/${entries.length}`;
    this._build();
    for(let i=0;i<entries.length;i++){
      // Yield before each computation so an immediate BACK/changed query
      // cancels cleanly. Do not process the next entry after disappearance.
      await new Promise(resolve=>setTimeout(resolve,0));
      if(epoch!==this.archiveTraitEpoch||!this.archivePage||!this.alive)return;
      const traits=generatedTerrainTraits(entries[i],content);
      if(!traits){
        this.archiveNotice='TERRAIN TAG SCAN UNAVAILABLE; NO FALSE MATCHES';
        this._build();return;
      }
      observed.set(traits.key,traits);
      if((i+1)%4===0&&i+1<entries.length){
        this.archiveNotice=`SCANNING GENERATED FIRST 2KM ${i+1}/${entries.length}`;
        this._build();
      }
    }
    if(epoch!==this.archiveTraitEpoch||!this.archivePage||!this.alive)return;
    this.archiveTraits=observed;
    this.archiveNotice='GENERATED GEOMETRY ONLY; NOT SAFE-RIDE PROOF';
    this.archiveSelected=null;this.archivePageIndex=0;
    this._build();
  }

  async _openArchiveManager(){
    this.gymSetupPage=false;this.upgradePage=false;this.archivePage=true;
    this.archivePageIndex=0;this.archiveSelected=null;this.archiveQuery='';
    this.archiveTraits=null;++this.archiveTraitEpoch;
    this.archiveNotice='READING LOCAL COURSES...';
    this._build();
    await this._loadArchiveCourses();
  }

  async _loadArchiveCourses(){
    const list=await this._archiveLibrary()?.listArchiveCourses();
    if(!this.archivePage||!this.alive)return;
    this.archives=Array.isArray(list)?list:[];
    this.archiveNotice=Array.isArray(list)
      ?(this.archiveNotice.startsWith('ARCHIVE DELETED')?this.archiveNotice:'SELECT COURSE, THEN CONFIRM DELETE')
      :'STORAGE UNAVAILABLE; NO DELETE';
    // Course list can change across tabs. Never keep old computed traits
    // over a new IDB snapshot or a successfully deleted canonical course.
    ++this.archiveTraitEpoch;this.archiveTraits=null;
    if(isTerrainTraitQuery(this.archiveQuery)){this._scanArchiveTraits();return;}
    const visible=this._filteredArchives();
    if(this.archiveSelected&&!visible.some(c=>c.key===this.archiveSelected))this.archiveSelected=null;
    this.archivePageIndex=Math.min(this.archivePageIndex,Math.max(0,Math.ceil(visible.length/7)-1));
    this._build();
  }

  _turnArchivePage(dir){
    const count=Math.max(1,Math.ceil(this._filteredArchives().length/7));
    this.archivePageIndex=(this.archivePageIndex+(dir<0?-1:1)+count)%count;
    this.archiveSelected=null;
    this._build();
  }

  _selectArchive(key){
    if(!this.archivePage||!this._filteredArchives().some(c=>c.key===key))return;
    this.archiveSelected=key;
    this.archiveNotice='TO DELETE, SELECT SEPARATE CONFIRM ROW';
    this._build();
    uiSfx(this.scene,'uiMove');
  }

  /** Search stays in the Shop scene: typed keys do not hit MenuInput or RunScene. */
  _openArchiveSearch() {
    if(!this.archivePage||this.archiveBusy||this.archiveSearchBox||!this.alive)return;
    this.archiveSearchDim=this.scene.add.rectangle(0,0,GAME_WIDTH,GAME_HEIGHT,0x000000,0.7)
      .setOrigin(0,0).setDepth(700).setInteractive();
    // Geometry: ShopLayout.archiveSearchLayout (phone: at the top, clear of the on-screen keyboard; 32 px targets).
    const S=archiveSearchLayout({compact:this.compact});
    this.archiveSearchPanel=new Panel(this.scene,this.theme,{
      ...S.panel,title:'FIND LOCAL COURSE SEEDS',color:'cyan',fillAlpha:1,
    }).setDepth(701);
    const text=(y,value,color='text')=>this.archiveSearchPanel.add(
      new NeonText(this.scene,this.theme,14,y,value,{color,outline:'none'}));
    text(S.hints[0],'SEED @MASK #FAV #GAP #HAZARD #LAUNCH','cyan');
    text(S.hints[1],'#BIGGAP #BUSY #CLEAR #TRICK #BIOME:ID');
    const control=(i,label,fn)=>{
      const r=S.buttons[i];
      const b=new Button(this.scene,this.theme,{...r,label,color:'lime',scale:S.scale,onClick:fn});
      this.archiveSearchPanel.add(b);
    };
    this.archiveSearchBox=new GamepadTextEntry(this.scene,this.theme,{
      ...S.entry,value:this.archiveQuery,maxLength:48,
      placeholder:'SEED / @MASK / #FAV',onSubmit:value=>this._applyArchiveSearch(value),
      onCancel:()=>this._closeArchiveSearch(),
    });
    control(0,'APPLY',()=>this._applyArchiveSearch(this.archiveSearchBox?.getValue()||''));
    control(1,'CLEAR',()=>this._applyArchiveSearch(''));
    control(2,'BACK',()=>this._closeArchiveSearch());
    this.archiveSearchBox.focus();
  }

  _applyArchiveSearch(value) {
    if(!this.archivePage||!this.alive)return;
    this.archiveQuery=normalizeArchiveSearch(value);
    this.archiveSelected=null;this.archivePageIndex=0;
    this._closeArchiveSearch();
    ++this.archiveTraitEpoch;this.archiveTraits=null;
    this.archiveNotice=this.archiveQuery?'FILTER ACTIVE; SELECT COURSE BEFORE DELETE':'SELECT COURSE, THEN CONFIRM DELETE';
    this._build();
    if(isTerrainTraitQuery(this.archiveQuery))this._scanArchiveTraits();
  }

  _closeArchiveSearch() {
    this.archiveSearchBox?.destroy();this.archiveSearchBox=null;
    this.archiveSearchPanel?.destroy();this.archiveSearchPanel=null;
    this.archiveSearchDim?.destroy();this.archiveSearchDim=null;
  }

  async _copySelectedArchive() {
    const key=this.archiveSelected;
    if(!this.archivePage||this.archiveBusy||!key||!this.alive)return;
    const entry=this._filteredArchives().find(c=>c.key===key);
    if(!entry)return;
    const code=shareableSeed({seed:entry.seed,biomeMask:entry.biomeMask});
    const ok=await copyText(code);
    if(!this.alive||!this.archivePage||this.archiveSelected!==key)return;
    this.archiveNotice=ok?'SEED+MASK COPIED. CAN BE SHARED OFFLINE.':'CLIPBOARD BLOCKED; LOCAL ARCHIVE UNCHANGED';
    this._build();
  }

  async _deleteSelectedArchive(){
    const key=this.archiveSelected;
    if(!this.archivePage||this.archiveBusy||!key||!this.archives.some(c=>c.key===key))return;
    this.archiveBusy=true;
    // The only delete action is the distinct confirm row. Repeated Enter on
    // a COURSE row can never delete, even after its first selection rebuild.
    const result=await this._archiveLibrary()?.deleteArchiveCourse(key);
    this.archiveBusy=false;this.archiveSelected=null;
    if(!this.archivePage||!this.alive)return;
    this.archiveNotice=result?'ARCHIVE DELETED; PROTECTED EVIDENCE UNTOUCHED':'DELETE FAILED; NOTHING REMOVED';
    await this._loadArchiveCourses();
  }

  _buyUpgrade(id) {
    const tx = this.store?.buyUpgrade(id);
    if (tx?.ok) {
      this.scene.registry.set(REG.PROFILE, tx.profile);
      uiSfx(this.scene, 'uiSelect', { pitch: 1.3 });
    } else {
      uiSfx(this.scene, 'uiBack');
    }
    this._refresh();
  }

  /**
   * Buy-or-equip, atomically. A refused purchase leaves the profile untouched: `purchase` returns the same
   * object by identity when it declines, which is how that is detected without duplicating its rules here.
   *
   * Selecting the row that is already EQUIPPED takes it off: the slot goes back to DEFAULT (SHOP-3). That
   * is the only way back to the default look, so it is the same one-action-per-row rule run in reverse.
   */
  _choose(id) {
    const prof = this._profile();
    let next = prof;
    try {
      const item = shopItem(id);
      const eq = (prof.equipped && typeof prof.equipped === 'object') ? prof.equipped : {};
      if (item && isOwned(prof, id) && (eq[item.slot] === item.value || eq[item.slot] === id)) {
        uiSfx(this.scene, 'uiBack');
        next = unequip(prof, item.slot);
        this.scene.registry.set(REG.PROFILE, this.store ? this.store.save(next) : next);
        this._refresh();
        return;
      }
      if (!isOwned(prof, id)) {
        const bought = purchase(prof, id);
        if (bought === prof) { uiSfx(this.scene, 'uiBack'); return; }
        next = bought;
        uiSfx(this.scene, 'uiSelect', { pitch: 1.4 });
      } else {
        uiSfx(this.scene, 'uiSelect');
      }
      next = equip(next, id);
      this.scene.registry.set(REG.PROFILE, this.store ? this.store.save(next) : next);
    } catch (e) {
      // A denied storage write must not break the shop; the in-memory choice still shows this session.
      this.scene.registry.set(REG.PROFILE, next);
    }
    this._refresh();
  }

  _setBoost(id, on) {
    const prof = this._profile();
    const next = { ...prof, boosts: { ...(prof.boosts || {}), [id]: on } };
    try {
      this.scene.registry.set(REG.PROFILE, this.store ? this.store.save(next) : next);
    } catch (e) {
      this.scene.registry.set(REG.PROFILE, next);
    }
  }

  /**
   * Rebuild the whole list after a purchase or a boost toggle.
   *
   * This used to patch only the menu's rows, which is why the bank line, the owned/equipped states and the
   * loadout summary went stale (CC Friday's defect 2). Rebuilding from the layout means every visible
   * string comes from the same profile read, so nothing can lag behind.
   */
  _refresh() {
    const keep = this.menu ? this.menu.selected : 0;
    // SHOP-5: an equipped (or removed) theme recolours the UI, so the scene's Theme re-reads the profile
    // and repaints every bound painter, the screen under the shop included.
    if (this.theme && typeof this.theme.refresh === 'function') this.theme.refresh();
    this._build();
    if (this.menu) this.menu.setSelected(Math.min(keep, this.menu.items.length - 1), true);
  }

  /**
   * Show the next (dir 1) or previous (dir -1) slot page, wrapping. Focus stays on the page row when it was
   * there; from an item row it stays on the same row index if the new page has an item there, else it goes
   * to the page row, so focus never lands on a heading.
   */
  _turnPage(dir) {
    const was = this.menu ? this.menu.items[this.menu.selected] : null;
    const keep = this.menu ? this.menu.selected : 0;
    this.page += dir < 0 ? -1 : 1;
    this._build();
    if (!this.menu) return;
    const pageIdx = this.menu.items.findIndex((i) => i.rowKind === 'page');
    const at = this.menu.items[keep];
    const target = (was && was.rowKind === 'item' && at && at.rowKind === 'item' && !at.disabled) ? keep : pageIdx;
    this.menu.setSelected(Math.max(0, target), true);
    uiSfx(this.scene, 'uiMove');
  }

  handleAction(action, source) {
    if(this.archiveSearchBox){
      if(this.archiveSearchBox.handleAction?.(action, source))return true;
      if(action==='cancel')this._closeArchiveSearch();
      else if(action==='confirm')this._applyArchiveSearch(this.archiveSearchBox.getValue());
      return true;
    }
    if (action === 'cancel') { this.close(); return true; }
    if (this.archivePage && (action === 'left' || action === 'right')){
      this._turnArchivePage(action==='left'?-1:1);return true;
    }
    if (action === 'left' || action === 'right') {
      // The slot IS the page, so left/right on the page row or on any catalogue row turns it. On a boost
      // row they still toggle the boost (MenuList's own choice handling).
      const cur = this.menu && this.menu.items[this.menu.selected];
      if (cur && (cur.rowKind === 'page' || cur.rowKind === 'item')) {
        this._turnPage(action === 'left' ? -1 : 1);
        return true;
      }
    }
    return this.menu.handleAction(action);
  }

  destroy() {
    ++this.archiveTraitEpoch;
    this.archiveTraits=null;
    this._closeArchiveSearch();
    if (this.unbindDeco) this.unbindDeco();
    this.unbindDeco = null;
    for (const t of this.bankTexts || []) t.destroy();
    this.bankTexts = [];
    super.destroy();
  }
}

/**
 * SHOP-2: TITLES — buy (Static Rider) and equip titles, or go back to the level title.
 *
 * Same one-action-per-row rule as the shop: an owned title equips, an affordable one buys and equips in one
 * atomic save, EQUIPPED (or the DEFAULT row) puts the slot back to DEFAULT. Achievement titles show
 * ACHIEVEMENT until earned and cannot be selected. Opened from the Profile view; BACK returns there.
 */
export class TitlesView extends View {
  /** @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme @param {{onClose:function():void}} o */
  constructor(scene, theme, o) {
    const layout = titlesLayout({ profile: scene.registry.get(REG.PROFILE), levels: (scene.registry.get(REG.CONTENT) || {}).progression });
    super(scene, theme, { w: layout.w, h: layout.h, title: 'TITLES', color: 'lime', onClose: o.onClose, y: 40, backLabel: 'BACK', compactBack: true });
    const service = scene.registry.get(REG.PROGRESSION);
    this.store = (service && service.store) || null;
    this.menu = null;
    this.bankTexts = [];
    this.deco = scene.add.graphics();
    this.panel.add(this.deco);
    this._layout = null;
    this.unbindDeco = theme.bind((pal) => this._paintDeco(pal));
    this.hintRow = this.compact ? null : new Keycaps(scene, theme, { x: 12, y: this.h - 19, color: 'lime',
      items: [{ keys: ['ENTER'], label: 'EQUIP' }] });
    if (this.hintRow) this.panel.add(this.hintRow);
    this._build();
  }

  _paintDeco(pal) {
    if (!this.deco || !this._layout) return;
    this.deco.clear();
    if (this.compact) paintShopDecoCompact(this.deco, pal, this);
    else paintShopDeco(this.deco, pal, this._layout);
  }

  _profile() {
    return this.scene.registry.get(REG.PROFILE) || {};
  }

  _build() {
    const layout = titlesLayout({ profile: this._profile(), levels: (this.scene.registry.get(REG.CONTENT) || {}).progression });
    if (this.menu) { this.menu.destroy(); this.menu = null; }
    for (const t of this.bankTexts) t.destroy();
    this.bankTexts = [];
    const items = dressShopItems(titlesMenuItems(layout).map((m) => (m.kind === 'action'
      ? { ...m, onSelect: () => this._choose(m.id) }
      : { kind: 'static', label: m.label, disabled: true })), layout.rows);
    const band = layout.band;
    this._layout = layout;
    this._paintDeco(this.theme.pal);
    this.menu = this.compact
      ? buildCompactShopMenu(this, layout, items, 'lime')
      : new MenuList(this.scene, this.theme, { x: band.x, y: band.y, w: band.w, rowH: layout.rowH, items, color: 'lime', parent: this.panel });
    if (this.compact) { this._paintDeco(this.theme.pal); this.bankTexts = compactBankTexts(this, layout); return; }
    const head = layout.rows.find((r) => r.kind === 'head');
    for (const t of (head && head.texts) || []) {
      const txt = new NeonText(this.scene, this.theme, t.x, t.y, t.text, { color: t.color });
      this.panel.add(txt);
      this.bankTexts.push(txt);
    }
  }

  _save(next) {
    try {
      this.scene.registry.set(REG.PROFILE, this.store ? this.store.save(next) : next);
    } catch (e) {
      this.scene.registry.set(REG.PROFILE, next);
    }
  }

  /** Buy-or-equip a title, or return the slot to DEFAULT. Atomic: a refused purchase changes nothing. */
  _choose(id) {
    const prof = this._profile();
    const eq = (prof.equipped && typeof prof.equipped === 'object') ? prof.equipped : {};
    if (id === 'default') {
      this._save(unequip(prof, 'title'));
      uiSfx(this.scene, 'uiBack');
      this._refresh();
      return;
    }
    const item = shopItem(id);
    if (!item || item.slot !== 'title') return;
    if (isOwned(prof, id) && (eq.title === item.value || eq.title === id)) {
      this._save(unequip(prof, 'title'));
      uiSfx(this.scene, 'uiBack');
      this._refresh();
      return;
    }
    let next = prof;
    if (!isOwned(prof, id)) {
      next = purchase(prof, id);
      if (next === prof) { uiSfx(this.scene, 'uiBack'); return; }
      uiSfx(this.scene, 'uiSelect', { pitch: 1.4 });
    }
    this._save(equip(next, id));
    this._refresh();
  }

  _refresh() {
    const keep = this.menu ? this.menu.selected : 0;
    this._build();
    if (this.menu) this.menu.setSelected(Math.min(keep, this.menu.items.length - 1), true);
  }

  handleAction(action) {
    if (action === 'cancel') { this.close(); return true; }
    return this.menu.handleAction(action);
  }

  destroy() {
    if (this.unbindDeco) this.unbindDeco();
    this.unbindDeco = null;
    for (const t of this.bankTexts || []) t.destroy();
    this.bankTexts = [];
    super.destroy();
  }
}

/** Two official Daily lanes, deliberately separate from ordinary purchased
 * upgrade mode. No extra entry is squeezed into the full six-row Title menu.
 */
export class DailyModesView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:432,h:242,title:'DAILY CHALLENGE // TWO LANES',color:'magenta',onClose:o.onClose,compactBack:true,
      hints:[{keys:['↑','↓'],label:'SELECT'},{keys:['ENTER'],label:'GO'}]});
    // Phone (#496): 32 px lanes from y 58, labels at scale 2 where the row fits (fitMenuRow); BACK on the 32 px footer.
    const C=this.compact,ROW=C?32:31,Y0=C?58:62;
    // A curated event adds a personal goal, not a new seed, physics mode,
    // shard reward or ranking. Both official Daily lanes remain unchanged.
    const event=o.event||null;
    this.panel.add(new NeonText(scene,theme,14,29,event
      ? `EVENT: ${event.name}  //  OPTIONAL GOAL`
      : 'SAME DAILY SEED + RULE. SEPARATE RANKINGS.',{
      color:'cyan',outline:'none'}));
    this.panel.add(new NeonText(scene,theme,14,43,event
      ? `GOAL: ${event.goal}`
      : `DRAFT: ${DRAFT_BUDGET} FREE CREDITS, REBUILD ANYTIME`,{
      color:'text',outline:'none'}));
    // Each lane is a card: a framed slot in its own colour behind the row, with a lane number tab. Painted
    // before the list so the cursor and labels sit on top.
    const LANES=[['lime','01'],['magenta','02'],['cyan','03'],['amber','04']];
    this.cards=scene.add.graphics();
    this.panel.add(this.cards);
    this.unbindCards=theme.bind(pal=>{
      const g=this.cards;
      g.clear();
      LANES.forEach(([k,n],i)=>{
        const y=Y0+i*ROW+2,w=408,h=ROW-5,x=12;
        g.fillStyle(pal[k],0.05);g.fillRect(x,y,w,h);
        strokeRectPx(g,x,y,w,h,pal[k],0.4);
        g.fillStyle(pal[k],0.8);g.fillRect(x+w-3,y+1,2,h-2);
        // corner notch: a bright pixel at each end of the top edge
        g.fillStyle(pal.text,0.8);g.fillRect(x,y,1,1);g.fillRect(x+w-1,y,1,1);
      });
    });
    const items=[
      {kind:'action',label:'DAILY CLASSIC',color:'lime',sub:'NO UPGRADES',tint:'lime',onSelect:o.onClassic},
      {kind:'action',label:'DAILY DRAFT',color:'magenta',sub:'EQUAL-BUDGET BUILDS',tint:'magenta',onSelect:o.onDraft},
      {kind:'action',label:'BUILD / REBUILD DRAFT',color:'cyan',sub:'FREE - NO SHARDS',tint:'cyan',onSelect:o.onEdit},
      {kind:'action',label:'DAILY DRAFT BOARD',color:'amber',sub:'TODAY ONLY',tint:'amber',onSelect:o.onBoard},
    ].map(it=>{if(!C)return it;const f=fitMenuRow(it,408,{gutter:6});return{...it,scale:f.scale,valueScale:f.valueScale,sub:f.sub};});
    this.menu=new MenuList(scene,theme,{x:12,y:Y0,w:408,rowH:ROW,parent:this.panel,items,...(C?{scale:2,valueScale:2}:{})});
    this.menu.refresh();
    staggerMenuRows(scene,this.menu);
  }
  destroy(){
    this.unbindCards?.();this.unbindCards=null;
    super.destroy();
  }
  handleAction(action){
    if(action==='cancel'){this.close();return true;}
    return this.menu.handleAction(action);
  }
}

/** Every actual game upgrade (twelve in rules v3, the same tree as the shop), priced by the same cumulative curve but
 * purchased only in non-transferable Draft credits, never profile BANK.
 * Keyboard/gamepad: Up/Down choose, Left/Right remove/add, Enter add.
 * Pointer: independent -/+ buttons on each row.
 */
export class DailyDraftEditorView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:440,h:DRAFT_PANEL_H,title:'DAILY DRAFT // BUILD A SLED',color:'cyan',onClose:o.onClose,y:DRAFT_PANEL_Y,compactBack:true});
    this.store=scene.registry.get(REG.PROGRESSION)?.store;
    this.onPlay=o.onPlay;
    this.selected=0;
    this.itemRows=[];
    this.lockedIds=new Set();
    // Under everything else: the budget gauge, the selected row's band and each row's rank pips.
    this.deco=scene.add.graphics();
    this.panel.add(this.deco);
    this.unbindDeco=theme.bind(()=>this._paintDeco());
    this.remaining=new NeonText(scene,theme,13,25,'',{color:'lime'});
    this.panel.add(this.remaining);
    this.errorText=new NeonText(scene,theme,13,36,this.compact?'PICK AN UPGRADE, THEN - / + - NO SHARDS SPENT':'LEFT/RIGHT ADJUST RANKS - NO SHARDS SPENT',{
      color:'text',outline:'none'});
    this.panel.add(this.errorText);
    if(this.compact){this._buildCompact();this._paint();return;}
    DRAFT_UPGRADES.forEach((spec,i)=>{
      const y=this._rowY(i);
      const name=new NeonText(scene,theme,14,y,spec.label,{color:'text'});
      const value=new NeonText(scene,theme,290,y,'',{anchor:'right',color:'cyan'});
      const minus=new Button(scene,theme,{x:300,y:y-4,w:26,h:15,label:'-',color:'magenta',
        onClick:()=>this._adjust(i,-1)});
      const plus=new Button(scene,theme,{x:336,y:y-4,w:26,h:15,label:'+',color:'lime',
        onClick:()=>this._adjust(i,1)});
      // Locked rows swap the rank controls for the shop's `NEEDS <PARENT> R3` chip (text painted here, chip in deco).
      const lockText=upgradeLockText(spec.id);
      const need=new NeonText(scene,theme,DRAFT_CHIP_RIGHT-3,y+1,lockText,{anchor:'right',color:'text',outline:'none'});
      this.panel.add(name);this.panel.add(value);this.panel.add(minus);this.panel.add(plus);this.panel.add(need);
      this.itemRows.push({name,value,minus,plus,need,id:spec.id,lockText});
    });
    this.resetBtn=new Button(scene,theme,{x:14,y:DRAFT_FOOT_Y,w:96,h:16,label:'RESET DRAFT',color:'amber',
      onClick:()=>this._reset()});
    this.playBtn=new Button(scene,theme,{x:134,y:DRAFT_FOOT_Y,w:108,h:16,label:'PLAY DRAFT',color:'lime',
      onClick:()=>this.onPlay()});
    this.panel.add(this.resetBtn);this.panel.add(this.playBtn);
    this._paint();
  }
  /**
   * Phone (#496): the twelve upgrades are one scrolling list of 32 px rows (rank or lock in the sub-label), and one
   * pair of 44x32 - / + keys on the footer row changes the selected upgrade. A tap on a row selects it and adds a rank,
   * like a click on any choice row. RESET and PLAY share the footer with BACK.
   */
  _buildCompact(){
    const scene=this.scene,theme=this.theme,F=this.viewFrame;
    // Each row's scales are fitted to its longest sub-label (the lock note), so a lock never overlaps the name.
    const items=DRAFT_UPGRADES.map((spec,i)=>{
      const f=fitMenuRow({kind:'action',label:spec.label,sub:upgradeLockText(spec.id)||'R8'},420,{gutter:MENU_SCROLLBAR_W+2});
      return {kind:'action',label:spec.label,color:'lime',sub:'R0',subColor:'cyan',scale:f.scale,valueScale:f.valueScale,onSelect:()=>this._adjust(i,1)};
    });
    this.cmenu=new MenuList(scene,theme,{x:10,y:48,w:420,rowH:32,items,parent:this.panel,color:'lime',visibleRows:5,scale:2,valueScale:2});
    const key=(x,w,label,color,fn)=>{const b=new Button(scene,theme,{x,y:F.footerY,w,h:32,label,color,fitScale:2,onClick:fn});this.panel.add(b);return b;};
    this.minusBtn=key(12,44,'-','magenta',()=>this._adjust(this.cmenu.selected,-1));
    this.plusBtn=key(60,44,'+','lime',()=>this._adjust(this.cmenu.selected,1));
    this.resetBtn=key(116,96,'RESET','amber',()=>this._reset());
    this.playBtn=key(216,F.footerRight-216,'PLAY','lime',()=>this.onPlay());
  }
  /** Row baseline: DRAFT_ROW_GAP px apart from DRAFT_ROW0_Y; see draftEditorLayout() for the fit proof. */
  _rowY(i){return DRAFT_ROW0_Y+i*DRAFT_ROW_GAP;}
  _locked(id){return !upgradePrereqMet(id,this._ranks());}
  _ranks(){return this.store?.profile?.dailyDraft?.ranks||{};}
  _adjust(i,delta){
    const id=this.cmenu?DRAFT_UPGRADES[i]?.id:this.itemRows[i]?.id;
    if(!id)return;
    const changed=changeDraftRank(this._ranks(),id,delta);
    if(!changed.ok){
      this.errorText.setText(changed.reason==='over-budget'?'DRAFT LIMIT REACHED - REMOVE A RANK FIRST'
        :changed.reason==='locked'?upgradeLockText(id):'MINIMUM RANK 0');
      this.errorText.setColorKey('amber');return;
    }
    const stored=this.store?.setDailyDraftRanks(changed.ranks);
    if(!stored?.ok){this.errorText.setText('COULD NOT SAVE DRAFT');this.errorText.setColorKey('magenta');return;}
    this.scene.registry.set(REG.PROFILE,stored.profile);
    const cleared=changed.cleared||[];
    this.errorText.setText(cleared.length
      ?'CLEARED '+cleared.map(k=>DRAFT_UPGRADES.find(u=>u.id===k)?.label||k).join(', ')
      :'DRAFT SAVED - YOU MAY REBUILD AT ANY TIME');
    this.errorText.setColorKey(cleared.length?'amber':'cyan');
    uiSfx(this.scene,'uiSelect');
    this._paint();
  }
  _reset(){
    const result=this.store?.setDailyDraftRanks(sanitizeDraftRanks({}));
    if(!result?.ok){this.errorText.setText('COULD NOT RESET DRAFT');return;}
    this.scene.registry.set(REG.PROFILE,result.profile);
    this.errorText.setText('DRAFT RESET - ALL CREDITS RETURNED');
    this._paint();
  }
  _paint(){
    const ranks=this._ranks();
    this.remaining.setText(`DRAFT ${DRAFT_BUDGET}  SPENT ${draftCost(ranks)}  LEFT ${DRAFT_BUDGET-draftCost(ranks)}`);
    if(this.cmenu){
      this.cmenu.items.forEach((it,i)=>{
        const id=DRAFT_UPGRADES[i].id,locked=this._locked(id);
        it.sub=locked?upgradeLockText(id):`R${ranks[id]||0}`;it.subColor=locked?'text':'cyan';it.tint=locked?undefined:'text';
        const row=this.cmenu.rows?.[i];row?.sub?.setText?.(it.sub);row?.sub?.setColorKey?.(it.subColor);
      });
      this.cmenu.refresh();
      this._paintDeco();
      return;
    }
    this.itemRows.forEach((row,i)=>{
      const locked=this._locked(row.id);
      row.name.setColorKey(i===this.selected?'lime':'text');
      row.name.setAlpha(locked?0.55:1);
      row.value.setText(`R${ranks[row.id]||0}`);
      row.value.setVisible(!locked);row.minus.setVisible(!locked);row.plus.setVisible(!locked);
      row.need.setVisible(locked);
    });
    // Mouse and keyboard/gamepad deserve the same visible selection cue.
    const n=this.itemRows.length;
    this.resetBtn.setHover(this.selected===n);
    this.playBtn.setHover(this.selected===n+1);
    this.back.setHover(this.selected===n+2);
    this._paintDeco();
  }
  _paintDeco(){
    const g=this.deco;
    if(!g||(!this.itemRows.length&&!this.cmenu))return;
    const pal=this.theme.pal;
    const ranks=this._ranks();
    g.clear();
    const spent=draftCost(ranks);
    paintGlowBar(g,pal,{x:230,y:26,w:196,h:7},DRAFT_BUDGET>0?spent/DRAFT_BUDGET:0,spent>=DRAFT_BUDGET?'amber':'lime',{segments:10,glow:0.6});
    this.itemRows.forEach((row,i)=>{
      const y=this._rowY(i);
      if(i===this.selected){
        g.fillStyle(pal.lime,0.1);g.fillRect(10,y-4,356,15);
        g.fillStyle(pal.lime,1);g.fillRect(10,y-4,2,15);
      }
      if(this._locked(row.id)){
        // Same dim padlock chip as a locked shop row (chipStyle), not a rank gauge.
        const st=chipStyle({kind:'upgradeItem',state:row.lockText,locked:true});
        paintStateChip(g,pal,{right:DRAFT_CHIP_RIGHT,y:y,textW:measureText(row.lockText),colorKey:st.key,mode:st.mode,glyph:st.glyph});
        return;
      }
      const r=Math.min(8,ranks[row.id]||0);
      for(let k=0;k<8;k++){
        const on=k<r;
        const x=176+k*9;
        if(on){glowRectPx(g,x,y+1,6,6,pal.cyan,0.8);}
        g.fillStyle(pal.cyan,on?1:0.16);g.fillRect(x,y+1,6,6);
        if(!on){g.fillStyle(pal.bg,1);g.fillRect(x+1,y+2,4,4);}
      }
    });
  }
  destroy(){
    this.unbindDeco?.();this.unbindDeco=null;
    super.destroy();
  }
  handleAction(action){
    if(action==='cancel'){this.close();return true;}
    if(this.cmenu){
      if(action==='left'||action==='right'){this._adjust(this.cmenu.selected,action==='left'?-1:1);return true;}
      return this.cmenu.handleAction(action);
    }
    if(action==='up'||action==='down'){
      const slots=this.itemRows.length+3;
      this.selected=(this.selected+(action==='up'?-1:1)+slots)%slots;
      this._paint();uiSfx(this.scene,'uiMove');return true;
    }
    const n=this.itemRows.length;
    if(this.selected<n && (action==='left'||action==='right'||action==='confirm')){
      this._adjust(this.selected,action==='left'?-1:1);return true;
    }
    if(action==='confirm'){
      if(this.selected===n)this._reset();
      else if(this.selected===n+1)this.onPlay();
      else this.close();
      return true;
    }
    return true;
  }
}


/** Today's separate Daily Draft top ten. Classic and normal modded entries
 * are explicitly excluded by the central Ranking.isOfficialDaily predicate.
 * Players can change their Draft allocation without touching past entries.
 */
export class DailyDraftLeaderboardView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:440,h:202,title:"DAILY DRAFT // TODAY'S TOP 10",color:'amber',onClose:o.onClose,compactBack:true});
    this.highlightId=o.highlightId;
    this.board=new LeaderboardTable(scene,theme,{x:12,y:25,w:416,entries:null,parent:this.panel});
    this.panel.add(new NeonText(scene,theme,12,this.compact?this.viewFrame.footerY+12:180,`RULES V${DRAFT_RULES_VERSION}  BUDGET ${DRAFT_BUDGET}  CLASSIC EXCLUDED`,{
      color:'cyan',outline:'none'}));
    this.loadToken=0;
    this._load();
  }
  _load(){
    const token=++this.loadToken;
    const store=this.scene.registry.get(REG.SAVE_STORE);
    Promise.resolve(store?.getDailyDraftLeaderboard?.(10,new Date())||[])
      .then(rows=>{
        if(!this.alive||token!==this.loadToken)return;
        this.board.setEntries(rows||[],this.highlightId,{
          title:'NO DRAFT RUNS TODAY',sub:'PLAY DAILY DRAFT, THEN ENTER INITIALS',
        });
      }).catch(()=>{
        if(this.alive&&token===this.loadToken)this.board.setEntries([]);
      });
  }
}
