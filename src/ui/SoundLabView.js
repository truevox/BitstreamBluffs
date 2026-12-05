/**
 * Music Lab (developer surface). Split out of Views.js so it is lazy-loaded with the Lab views behind dev mode.
 */
import { REG } from '../constants.js';
import { GAME_SONGS } from '../systems/music/MusicPlaylist.js';
import { NeonText, strokeRectPx } from './Neon.js';
import { Button } from './Button.js';
import { MenuList } from './MenuList.js';
import { ellipsize } from './PixelFont.js';
import { StemMusicDirector } from '../systems/music/StemMusicDirector.js';
import { ScoreInspectorView } from './ScoreInspectorView.js';
import { StemMixerView } from './StemMixerView.js';
import { freshLabLevels, applyLabStemLevels, LAB_STEMS } from '../systems/music/LabStemMix.js';
import { BIOME_IDS, HOME_BIOME } from '../systems/music/BiomeVoices.js';
import { resolveMusicAsset } from '../systems/music/MusicPack.js';
import { validateMusicReviewQueue } from '../systems/music/MusicReviewQueue.js';
import { validatePerformanceScore, validateExperimentalPerformanceScore, nearbyPerformanceEvents, makeIssueMarker, PERFORMANCE_ROLES } from '../systems/music/PerformanceScore.js';
import { View } from './View.js';
/**
 * Music Lab (developer surface). Split out of Views.js so it is lazy-loaded with the Lab views behind dev mode.
 */

/** True only in a Vite dev build, where /music-review/ is served. Production (and ?dev=1 on a shipped build) has no such page. */
export const PIANO_REVIEW_IN_BUILD = (() => {
  try { return import.meta.env?.DEV === true; } catch { return false; }
})();


/** Actual-engine research lab. The only trusted place to check note-event
 * transcription, exact media lengths and timing, sound swap alignment,
 * repeated attacks and synchronization. Standalone :8186 is ART DESIGN ONLY.
 *
 * An isolated director instance uses the identical StemMusicDirector,
 * StemFXMixer, pack manifests and audio context as gameplay; only its
 * sandbox output is audible while this view is open. No game state writes.
 */
export class SoundLabView extends View {
  constructor(scene,theme,o){
    super(scene,theme,{w:468,h:253,title:'MUSIC LAB  //  REAL GAME AUDIO',
      color:'lime',onClose:o.onClose,y:7,
      hints:[{keys:['M'],label:'MARK'},{keys:['N'],label:'NOTES'}]});
    this.audio=scene.registry.get(REG.AUDIO);
    this.biome='crystal-cavern';
    this.songIndex=0;
    this.dynamic=false;
    this.solo='ALL';
    this.mixLevels=freshLabLevels(); // per-lab-session only
    this.mixerView=null;
    this.airborne=false;
    this.speed=0;
    this.lab=null;
    this.request=0;
    this.scoreRequest=0;
    this.score=null;
    this.scoreStatus='WAITING FOR SCORE MANIFEST';
    this.experimentalScore=null;
    this.experimentalStatus='EXPERIMENTAL COMPARISON NOT LOADED';
    this.reviewQueue=null;
    this.reviewStatus='NO MACHINE REVIEW SHORTLIST LOADED';
    this.markers=[]; // lab session only, not localStorage or profile
    this.markerStatus='NO AUDIO OR GAME SAVES ARE CHANGED';
    this.inspector=null;
    this.drafts=new Map(); // per-source-revision, session only

    this.sourceBus=null;
    this.prevBusVolume=null;
    // The four readout lines sit in an inset "display": dark well, thin frame, an amber edge. Added before
    // the texts so it paints under them.
    this.readout=scene.add.graphics();
    this.panel.add(this.readout);
    this._unbindReadout=theme.bind(pal=>{
      const g=this.readout;
      g.clear();
      g.fillStyle(pal.bg,0.85);g.fillRect(8,184,this.w-16,46);
      strokeRectPx(g,8,184,this.w-16,46,pal.cyan,0.3);
      g.fillStyle(pal.amber,0.9);g.fillRect(8,184,2,46);
    });
    this.statusText=new NeonText(scene,theme,13,188,
      'LOADING THE GAME MUSIC ENGINE...',{color:'amber',outline:'none'});
    this.panel.add(this.statusText);
    this.clockText=new NeonText(scene,theme,13,199,
      'SAMPLE-FRAME CHECK: WAITING FOR A DECODE',
      {color:'cyan',outline:'none'});
    this.panel.add(this.clockText);
    this.scoreText=new NeonText(scene,theme,13,210,
      'SOURCE SCORE: WAITING FOR CAPTURED EVENTS',
      {color:'amber',outline:'none'});
    this.panel.add(this.scoreText);
    this.infoText=new NeonText(scene,theme,13,221,
      'SCORES ARE NOT GROUND TRUTH; MARKERS DO NOT CHANGE AUDIO',
      {color:'text',outline:'none'});
    this.infoText.setAlpha(.7);
    this.panel.add(this.infoText);
    // Touch/pointer buttons leave gamepad and the ten existing lab menu
    // rows untouched. The normal View BACK button already occupies x392.
    this.markButton=new Button(scene,theme,{
      x:13,y:235,w:62,h:14,label:'MARK (M)',color:'amber',
      onClick:()=>this._markIssue(),parent:this.panel,
    });
    this.inspectButton=new Button(scene,theme,{
      x:80,y:235,w:70,h:14,label:'NOTES (N)',color:'lime',
      onClick:()=>this._openInspector(),parent:this.panel,
    }).setDisabled(true);
    this.mixerButton=new Button(scene,theme,{
      x:155,y:235,w:70,h:14,label:'MIXER',color:'lime',
      onClick:()=>this._openMixer(),parent:this.panel,
    });
    this.exportButton=new Button(scene,theme,{
      x:230,y:235,w:58,h:14,label:'EXPORT',color:'cyan',
      onClick:()=>this._exportMarks(),parent:this.panel,
    }).setDisabled(true);
    this.clearButton=new Button(scene,theme,{
      x:293,y:235,w:42,h:14,label:'CLEAR',color:'magenta',
      onClick:()=>this._clearMarks(),parent:this.panel,
    }).setDisabled(true);
    // A separate, research-only A/B/C audio page. It does not swap any
    // game stem, modify the published score, change user settings or save.
    // public/music-review is stripped from production builds (vite.config.js),
    // so the button is offered only where the page is served (Vite dev).
    this.pianoButton=PIANO_REVIEW_IN_BUILD?new Button(scene,theme,{
      x:340,y:235,w:48,h:14,label:'PIANO',color:'amber',
      onClick:()=>this._openPianoReview(),parent:this.panel,
    }):null;
    this._markKey=event=>{
      if(!this.alive||this.inspector||this.mixerView||event?.repeat)return;
      if(this.lab?.pack)this._markIssue();
    };
    scene.input?.keyboard?.on('keydown-M',this._markKey);
    this._build();
    this._openSandbox();
    this.tickTimer=scene.time.addEvent({delay:220,loop:true,callback:()=>this._tick()});
  }
  _build(){
    const titles=this.lab?.catalog?.length ?
      this.lab.catalog.map(track=>track.title) : GAME_SONGS.map(track=>track.label);
    const options=(items)=>items.map(([value,label])=>({value,label}));
    const items=[
      {kind:'choice',label:'SONG',options:titles.map((title,i)=>({
        value:i,label:ellipsize(title.toUpperCase(),215)})),
        get:()=>this.songIndex,set:i=>this._song(i)},
      {kind:'choice',label:'BIOME',options:options([
        [HOME_BIOME,'HOME'],
        ...BIOME_IDS.filter(id=>id!==HOME_BIOME).map(id=>[
          id,id.replace(/-/g,' ').toUpperCase()]),
      ]),get:()=>this.biome,set:id=>this._biome(id)},
      {kind:'choice',label:'REPLACEMENTS',options:options([
        [false,'SOURCE + DSP'],[true,'NEW ORCHESTRA']]),
        get:()=>this.dynamic,set:value=>this._dynamic(value)},
      {kind:'choice',label:'ISOLATE',options:options([
        ['ALL','ALL'],['MELODY','MELODY'],['DRUMS','DRUMS'],
        ['BASS','BASS'],['GUITAR','GUITAR'],['PIANO','PIANO'],
        ['OTHER','OTHER']]),
        get:()=>this.solo,set:value=>this._solo(value)},
      {kind:'choice',label:'DRUM PHASE',options:options([
        [false,'GROUND'],[true,'AIRBORNE']]),
        get:()=>this.airborne,set:value=>this._air(value)},
      {kind:'choice',label:'SLED SPEED',options:options([
        [0,'STOPPED'],[350,'SLOW'],[850,'FAST'],[1500,'EXTREME']]),
        get:()=>this.speed,set:value=>this._speed(value)},
      {kind:'action',label:'BACK 10 SECONDS',color:'amber',
        onSelect:()=>this._jump(-10)},
      {kind:'action',label:'FORWARD 10 SECONDS',color:'amber',
        onSelect:()=>this._jump(10)},
      {kind:'action',label:'RESTART THIS SONG',color:'cyan',
        onSelect:()=>this._jump(-10000)},
      {kind:'action',label:'STOP / PLAY',color:'magenta',
        onSelect:()=>this._toggle()},
    ];
    this.menu?.destroy();
    this.menu=new MenuList(this.scene,this.theme,{
      x:10,y:23,w:446,rowH:16,items,parent:this.panel,color:'lime'});
  }
  async _openSandbox(){
    const generation=++this.request;
    const audio=this.audio;
    try {
      if(!audio)throw new Error('Game music engine missing');
      audio.unlock(); // user gesture opens this view, respecting autoplay.
      if(!audio._ensureCtx()||!audio.nodes)throw new Error('Audio unavailable');
      const main=audio._stemMusic;
      // Opening from pause/title/end must not advance the user's actual
      // music stream or change any persistent gameplay music setting.
      this.sourceBus=main?.bus||null;
      if(this.sourceBus){
        this.prevBusVolume=this.sourceBus.gain.value;
        this.sourceBus.gain.setTargetAtTime(0,audio.ctx.currentTime,.02);
      }
      const lab=new StemMusicDirector(audio);
      this.lab=lab;
      await lab.initPromise;
      if(!this.alive||generation!==this.request){lab.destroy();return;}
      if(!lab.ready)throw new Error('No valid song packs in this build');
      if(audio.ctx.state!=='running')await audio.ctx.resume();
      if(!this.alive||generation!==this.request){lab.destroy();return;}
      lab.attach(audio.ctx,audio.nodes.musicFilter);
      lab.applySettings({
        musicEnabledSongs:Object.fromEntries(
          GAME_SONGS.map(song=>[song.id,true])),
        dynamicOrchestra:this.dynamic,
        musicVocals:false,musicCaptions:false,
      });
      lab.setBiome(this.biome);
      lab.setAirborne(this.airborne);
      lab.setSpeed(this.speed);
      lab.trackIndex=this.songIndex;
      lab.onTrackStarted=track=>{
        this.songIndex=track.index;
        this._applySolo();
        this._loadPerformanceScore(track.id);
        this.menu?.refresh();
      };
      lab.start();
      this._build();
      this._tick();
    }catch(e){
      if(this.alive)this.statusText.setText(
        'LAB UNAVAILABLE: '+ellipsize(String(e?.message||e),340));
    }
  }
  async _loadPerformanceScore(id){
    const generation=++this.scoreRequest;
    this.score=null;
    this.experimentalScore=null;
    this.experimentalStatus='EXPERIMENTAL COMPARISON NOT LOADED';
    this.reviewQueue=null;
    this.reviewStatus='REVIEW SHORTLIST NOT LOADED';
    this.inspectButton.setDisabled(true);
    const lab=this.lab;
    const scoreAsset=lab?.pack?.performance;
    if(!scoreAsset){
      this.scoreStatus='NO VERSIONED SCORE IN THIS GAME PACK';
      this._tick();
      return;
    }
    this.scoreStatus='CAPTURED SCORE LOADING';
    try{
      const url=resolveMusicAsset(lab.packBase,scoreAsset.path);
      const response=await fetch(url,{cache:'default'});
      if(!response.ok)throw new Error('Score HTTP '+response.status);
      const raw=await response.json();
      // The score must be for this pack, hash-pinned in its actual
      // shipping manifest, not merely an unrelated file with notes.
      const score=validatePerformanceScore(raw,lab.pack);
      if(!this.alive||generation!==this.scoreRequest||this.lab!==lab||
        lab.track?.id!==id)return;
      this.score=score;
      this.inspectButton.setDisabled(false);
      this.scoreStatus='SOURCE SCORE LOADED (UNCALIBRATED)';
      // Optional candidate fetch never delays, edits, or gates music.
      void this._loadExperimentalScore(lab,id,generation,score);
    }catch(err){
      if(this.alive&&generation===this.scoreRequest){
        this.score=null;
        this.scoreStatus='SCORE REJECTED: '+String(err?.message||err);
      }
    }
    this._tick();
  }
  async _loadExperimentalScore(lab,id,generation,base){
    const asset=lab.pack?.experimentalPerformance;
    if(!asset){
      this.experimentalStatus='NO EXPERIMENTAL SCORE AVAILABLE';
      return;
    }
    this.experimentalStatus='EXPERIMENTAL SCORE LOADING';
    try{
      const response=await fetch(resolveMusicAsset(lab.packBase,asset.path),
        {cache:'default'});
      if(!response.ok)throw new Error('Candidate HTTP '+response.status);
      const raw=await response.json();
      const experimental=validateExperimentalPerformanceScore(raw,
        lab.pack,base);
      if(!this.alive||generation!==this.scoreRequest||this.lab!==lab||
        lab.track?.id!==id||this.score!==base)return;
      this.experimentalScore=experimental;
      this.experimentalStatus='V2 EXPERIMENTAL SCORE LOADED (NOT GOLD)';
      // Ranked disagreements remain optional and never touch playback.
      void this._loadReviewQueue(lab,id,generation,base,experimental);
    }catch(err){
      if(this.alive&&generation===this.scoreRequest){
        this.experimentalScore=null;
        this.experimentalStatus='V2 REJECTED: '+String(err?.message||err);
      }
    }
    this.inspector?.refresh();
  }
  async _loadReviewQueue(lab,id,generation,base,experimental){
    const asset=lab.pack?.diagnosticReviewQueue;
    if(!asset){
      this.reviewStatus='NO REVIEW SHORTLIST IN THIS PACK';
      return;
    }
    this.reviewStatus='MACHINE DISAGREEMENT SHORTLIST LOADING';
    try{
      const response=await fetch(resolveMusicAsset(lab.packBase,asset.path),
        {cache:'default'});
      if(!response.ok)throw new Error('Review HTTP '+response.status);
      const raw=await response.json();
      const queue=validateMusicReviewQueue(raw,lab.pack,base,experimental);
      if(!this.alive||generation!==this.scoreRequest||this.lab!==lab||
        lab.track?.id!==id||this.score!==base||
        this.experimentalScore!==experimental)return;
      this.reviewQueue=queue;
      this.reviewStatus='MACHINE DISAGREEMENTS (NOT VERIFIED ERRORS)';
    }catch(err){
      if(this.alive&&generation===this.scoreRequest&&this.lab===lab&&
        this.experimentalScore===experimental){
        this.reviewQueue=null;
        this.reviewStatus='REVIEW SHORTLIST REJECTED: '+String(err?.message||err);
      }
    }
    this.inspector?.refresh();
  }
  _clockFrame(){
    const lab=this.lab;
    if(!lab?.pack||lab.clockStart===null||!lab.ctx)return null;
    return Math.max(0,Math.min(lab.pack.frameCount-1,Math.round(
      (lab.ctx.currentTime-lab.clockStart)*lab.pack.sampleRate)));
  }
  _markIssue(){
    const lab=this.lab;
    const frame=this._clockFrame();
    if(!lab?.track||frame===null)return;
    const role=this.solo==='ALL'?'ALL':this.solo.toLowerCase();
    this.markers.push(makeIssueMarker(this.score,{
      songId:lab.track.id,role,frame,
      biome:this.biome,airborne:this.airborne,speed:this.speed,
      replacements:this.dynamic,
    }));
    this.markerStatus='MARKED '+this.markers.length+' SUSPECT MOMENT(S), NOT GOLD NOTES';
    this.exportButton.setDisabled(false);
    this.clearButton.setDisabled(false);
    this._tick();
  }
  _clearMarks(){
    this.markers=[];
    this.markerStatus='ALL SESSION MARKS CLEARED; NO GAME SAVE CHANGED';
    this.exportButton.setDisabled(true);
    this.clearButton.setDisabled(true);
    this._tick();
  }
  _exportMarks(){
    if(!this.markers.length||typeof document==='undefined')return;
    const payload={
      format:'bitstream-music-issue-markers-v1',
      status:'human-listening-suspicions-not-gold-annotations',
      sampleRate:48000,
      count:this.markers.length,
      markers:this.markers,
    };
    const data=JSON.stringify(payload,null,2)+'\n';
    const blob=new Blob([data],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    try{
      const link=document.createElement('a');
      link.href=url;
      link.download='bitstream-music-issues-'+Date.now()+'.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }finally{
      // A queued download owns the Blob by this point; defer revoke so
      // Firefox/Chrome can both consume the object URL.
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }
    this.markerStatus='EXPORTED '+this.markers.length+' ISSUE MARK(S), NO CHANGES SAVED';
    this._tick();
  }
  _openPianoReview(){
    if(!this.alive||this.inspector||this.mixerView)return;
    // This is deliberately a separate review tab, NOT a parallel game music
    // transport. Stop only the LAB audition so the review does not compete
    // with another song; the active gameplay song bus stays owned by the Lab.
    // A blocked popup must not change the player's persistent music settings.
    this.lab?.stop();
    this.markerStatus='OPTIONAL MAXI PIANO A/B/C OPENS IN SEPARATE TAB';
    this._tick();
    if(typeof window!=='undefined'&&typeof window.open==='function'){
      window.open('music-review/piano-friendly/index.html',
        '_blank','noopener,noreferrer');
    }
  }
  _openInspector(){
    if(this.inspector||this.mixerView||!this.score||!this.lab?.pack)return;
    const scoreHash=this.score.scoreHash;
    const draft=this.drafts.get(scoreHash);
    const inspector=new ScoreInspectorView(this.scene,this.theme,{
      lab:this,draft,
      onClose:()=>this._closeInspector(),
    });
    this.inspector=inspector;
    this.drafts.set(scoreHash,inspector.draft);
  }
  _closeInspector(){
    this.inspector?.destroy();
    this.inspector=null;
    this._tick();
  }
  _openMixer(){
    if(this.inspector||this.mixerView||!this.lab?.ready)return;
    this.mixerView=new StemMixerView(this.scene,this.theme,{
      lab:this,onClose:()=>this._closeMixer(),
    });
  }
  _closeMixer(){
    this.mixerView?.destroy();
    this.mixerView=null;
    this._tick();
  }
  _setStemLevel(role,level){
    if(!LAB_STEMS.includes(role)||![0,.35,1,1.35].includes(level))return;
    this.mixLevels[role]=level;
    this._applySolo();
  }
  _resetStemMix(){
    this.mixLevels=freshLabLevels();
    this._solo('ALL');
  }
  _song(index){
    this._closeInspector();
    this._closeMixer();
    ++this.scoreRequest;
    this.score=null;
    this.experimentalScore=null;
    this.reviewQueue=null;
    this.reviewStatus='SWITCHING REVIEW SHORTLIST';
    this.experimentalStatus='SWITCHING EXPERIMENTAL SCORE';
    this.scoreStatus='SWITCHING SOURCE SCORE';
    this.songIndex=index;
    const lab=this.lab;
    if(!lab?.ready)return;
    lab.stop();
    lab.trackIndex=index;
    lab.start();
  }
  _biome(id){
    this.biome=id;
    this.lab?.setBiome(id);
    this._applySolo();
  }
  _dynamic(value){
    this.dynamic=value===true;
    this.lab?.setDynamicOrchestra(this.dynamic);
    this._applySolo();
  }
  _air(value){
    this.airborne=value===true;
    this.lab?.setAirborne(this.airborne);
    this._applySolo();
  }
  _speed(value){
    this.speed=Number(value)||0;
    this.lab?.setSpeed(this.speed);
    this._applySolo();
  }
  _solo(value){
    this.solo=value;
    this._applySolo();
  }
  _applySolo(){
    const lab=this.lab;
    if(!lab?.mixer||!lab.pack)return;
    // Preserve motion/airborne automation on its separate WebAudio gain
    // nodes while applying 6 independent ephemeral user mix levels.
    lab.setSpeed(this.speed);
    lab.setAirborne(this.airborne);
    applyLabStemLevels(lab,this.mixLevels,this.solo);
  }
  _jump(delta){
    const lab=this.lab;
    if(!lab?.pack)return;
    const position=Math.max(0,Math.min(lab.pack.duration-1,
      (lab.ctx.currentTime-lab.clockStart)+delta));
    if(typeof lab.seekTo==='function')lab.seekTo(position);
  }
  _toggle(){
    const lab=this.lab;
    if(!lab)return;
    if(lab.started)lab.stop();
    else{
      lab.trackIndex=this.songIndex;
      lab.start();
    }
    this._tick();
  }
  _tick(){
    if(!this.alive)return;
    const lab=this.lab;
    if(!lab?.ready){
      this.statusText.setText('ENGINE: WAITING FOR THE SAME GAME CATALOG');
      return;
    }
    const name=lab.track?.title||lab.catalog[this.songIndex]?.title||'NO SONG';
    const elapsed=lab.pack&&lab.clockStart!==null ?
      Math.max(0,lab.ctx.currentTime-lab.clockStart) : 0;
    this.statusText.setText(ellipsize(
      name+'  '+(this.dynamic?'NEW INSTRUMENTS':'SOURCE + DSP'),436));
    const second=Math.floor(elapsed);
    const minutes=Math.floor(second/60);
    const stamp=minutes+':'+String(second%60).padStart(2,'0');
    let diagnostic='WAITING FOR AUDIO DECODE';
    if(lab.pack){
      const index=lab.pack.segments.findIndex(seg=>
        seg.startFrame<=elapsed*lab.pack.sampleRate &&
        seg.startFrame+seg.frames>elapsed*lab.pack.sampleRate);
      const segment=lab.pack.segments[Math.max(0,index)];
      const name=lab._activeVoiceFor(lab.pack)||'drums';
      const buffer=lab.cache.get(Math.max(0,index)+'/'+name);
      diagnostic=buffer?
        'DECODED '+buffer.length+' / EXPECTED '+segment.frames+
        ' FRAMES ['+(buffer.length-segment.frames)+']' :
        'BUFFER FETCH / DECODE PENDING';
    }
    this.clockText.setText('TIME '+stamp+'  '+diagnostic);
    const frame=this._clockFrame();
    if(this.score && frame!==null){
      const roles=this.solo==='ALL'?PERFORMANCE_ROLES:
        [this.solo.toLowerCase()];
      const near=nearbyPerformanceEvents(this.score,roles,frame,4800);
      const examples=near.slice(0,3).map(({role,event})=>
        role.toUpperCase().slice(0,2)+':'+(event.pitch??event.class)+
        '@'+Math.round((event.startFrame-frame)/48)+'MS').join(' ');
      this.scoreText.setText(ellipsize(
        'SCORE '+this.score.scoreHash.slice(0,8)+' '+
        near.length+' ATTACK(S) +-100MS  '+examples,436));
    }else{
      this.scoreText.setText(ellipsize('SCORE: '+this.scoreStatus,436));
    }
    this.infoText.setText(ellipsize(this.markerStatus,436));
    this.inspector?.refresh();
    this.mixerView?.refresh();
  }
  handleAction(action){
    if(this.mixerView)return this.mixerView.handleAction(action);
    if(this.inspector)return this.inspector.handleAction(action);
    if(action==='alt'){this._openInspector();return true;}
    if(action==='cancel'){this.close();return true;}
    return this.menu.handleAction(action);
  }
  destroy(){
    this._closeInspector();
    this._closeMixer();
    ++this.request;
    ++this.scoreRequest;
    this.scene.input?.keyboard?.off('keydown-M',this._markKey);
    this._markKey=null;
    this.score=null;
    this.experimentalScore=null;
    this.reviewQueue=null;
    this.tickTimer?.remove();
    this.lab?.destroy();
    this.lab=null;
    if(this.sourceBus&&this.audio?.ctx){
      this.sourceBus.gain.setTargetAtTime(
        this.prevBusVolume??1,this.audio.ctx.currentTime,.05);
    }
    this.sourceBus=null;
    this._unbindReadout?.();this._unbindReadout=null;
    super.destroy();
  }
}
