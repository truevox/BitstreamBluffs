/**
 * One compact jukebox strip for Title, Pause and Game Over.
 * Read-only playlist state comes from the game's ONE StemMusicDirector.
 * Playback buttons invoke AudioSynth's canonical transport, not a second
 * audio context. Optional queue expands on click, leaving the game UI
 * unobstructed unless the user specifically asks for history/upcoming.
 */
import Phaser from 'phaser';
import {REG} from '../constants.js';
import {Panel} from './Panel.js';
import {Button} from './Button.js';
import {NeonText} from './Neon.js';
import {ellipsize,measureText} from './PixelFont.js';
import {isReducedMotion} from './Motion.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { JUKEBOX_TOUCH_H, jukeboxTouchPanelLayout } from './JukeboxLayout.js';

export { JUKEBOX_TOUCH_H, jukeboxTouchPanelLayout };

/**
 * Compact cabinet variant (Title): 102x30, an animated level meter beside the song name, and four glyph
 * keys (<<, play/pause, >>, queue) instead of the word buttons. Same transport, same queue, same bounds
 * contract; Pause and Game Over keep the default 141x31 strip.
 */
export const JUKEBOX_COMPACT=Object.freeze({w:102,h:30,keyW:23,keyH:13,keyGap:2});

export class JukeboxHUD {
	/** @param {Phaser.Scene} scene @param {Theme} theme
	 * @param {{x?:number,y?:number,variant?:'default'|'compact',queueAt?:{x:number,y:number},depth?:number}} opts
	 *   queueAt: top-left of the expanded queue panel (default 245,94).
	 *   marquee: a title wider than the strip scrolls by whole characters (held still under reduced motion, where it
	 *   is ellipsized) instead of being cut; Game Over opts in (#495), Title / Pause keep the ellipsis.
	 *   touch: the phone layout (useCompactLayout): the strip is one 32 px tall tap target showing the song, and tapping
	 *   it opens the player panel (at queueAt) with 52x32 transport keys, the queue and BACK.
	 */
	constructor(scene,theme,{x=335,y=61,variant='default',queueAt=null,depth=320,marquee=false,touch=false}={}){
		this.scene=scene;
		this.theme=theme;
		this.audio=scene.registry.get(REG.AUDIO);
		this.compact=variant==='compact';
		this.touch=touch===true;
		const w=this.compact?JUKEBOX_COMPACT.w:141;
		const h=this.touch?JUKEBOX_TOUCH_H:this.compact?JUKEBOX_COMPACT.h:31;
		// Scene-level tap-to-retry cannot rely solely on Phaser's
		// pointerover array: overlapping UI/backdrops can briefly report
		// zero interactive objects during a real queue click.
		this.bounds={x,y,w,h};
		this.queueBounds={x:queueAt?queueAt.x:245,y:queueAt?queueAt.y:94,w:230,h:93};
		this.depth=depth;
		this.panel=new Panel(scene,theme,{
			x,y,w,h,fillAlpha:this.compact?.66:.88,color:'cyan',
		}).setDepth(depth);
		// touch: the text sits on the strip's middle line; a ▼ at the right edge says the strip opens something
		this._textY=this.touch?Math.floor((h-7)/2):2;
		this._meterBase=this.touch?this._textY+8:10;
		this._roomTrim=this.touch?9:0;
		this.now=new NeonText(scene,theme,this.compact?15:4,this._textY,'MUSIC / READY',{
			color:'cyan',outline:'none',
		});
		this.panel.add(this.now);
		// glyph keys for the compact strip and for the phone panel's 52 px keys (PAUSE at scale 2 would not fit)
		this.labels=this.compact||this.touch?
			{prev:'<<',play:'▶',pause:'II',next:'>>',list:'▼'}:
			{prev:'PREV',play:'PLAY',pause:'PAUSE',next:'NEXT',list:'LIST'};
		const defs=[
			{label:this.labels.prev,fn:()=>this._action('previous')},
			{label:this.labels.play,fn:()=>this._action('toggle')},
			{label:this.labels.next,fn:()=>this._action('next')},
			{label:this.labels.list,fn:()=>this._toggleQueue()},
		];
		const K=JUKEBOX_COMPACT;
		this.stripZone=null;
		if(this.touch){
			this.openMark=new NeonText(scene,theme,w-4,this._textY,'▼',{color:'magenta',outline:'none',anchor:'right'});
			this.panel.add(this.openMark);
			this.stripZone=new Phaser.GameObjects.Zone(scene,0,0,w,h).setOrigin(0,0).setInteractive({useHandCursor:true});
			this.stripZone.on('pointerup',()=>this._toggleQueue());
			this.panel.add(this.stripZone);
		}
		// touch: the transport keys are built inside the player panel when it opens (see _toggleQueue)
		this.buttons=this.touch?[]:defs.map((item,i)=>new Button(scene,theme,this.compact?{
			x:3+i*(K.keyW+K.keyGap),y:h-K.keyH-3,w:K.keyW,h:K.keyH,label:item.label,
			color:i===1?'lime':i===3?'magenta':'cyan',onClick:item.fn,parent:this.panel,
		}:{
			x:2+i*35,y:14,w:33,h:14,label:item.label,
			color:i===1?'lime':'cyan',onClick:item.fn,parent:this.panel,
		}));
		// compact: a five-bar level meter left of the song name, bouncing while music plays
		this.meter=null;
		this.playing=false;
		if(this.compact){
			this.meter=new Phaser.GameObjects.Graphics(scene);
			this.panel.add(this.meter);
			this._meterTimer=scene.time.addEvent({
				delay:110,loop:true,callback:()=>this._paintMeter(),
			});
		}
		this.marquee=marquee&&!this.compact;
		this._tick=0;
		this._marqueeTimer=this.marquee?scene.time.addEvent({
			delay:240,loop:true,callback:()=>{this._tick++;this.refresh();},
		}):null;
		this.queue=null;
		this._last='';
		this._closed=false;
		this._timer=scene.time.addEvent({
			delay:300,loop:true,callback:()=>this.refresh(),
		});
		this.refresh();
	}

	_action(command){
		if(this._closed||!this.audio)return;
		try {
			const state=this.audio.jukeboxSnapshot().state;
			if(command==='toggle'){
				if(state==='playing'||state==='loading')this.audio.jukeboxPause();
				else this.audio.jukeboxPlay();
			}else this.audio.jukeboxStep(command==='previous'?-1:1);
		}catch(e){/* unavailable audio stays silent; never breaks menu */}
		this.refresh();
	}

	/** Conservative ownership of a tap on jukebox or its open queue.
	 * Coordinates are Phaser GAME coordinates, never CSS pixel offsets.
	 * Only Game Over's background-tap retry uses this explicit guard.
	 */
	ownsPointer(pointer){
		if(this._closed||!pointer)return false;
		const x=Number(pointer.x),y=Number(pointer.y);
		if(!Number.isFinite(x)||!Number.isFinite(y))return false;
		const inside=rect=>x>=rect.x&&x<=rect.x+rect.w&&
			y>=rect.y&&y<=rect.y+rect.h;
		return inside(this.bounds)||(!!this.queue&&inside(this.queueBounds));
	}

	_toggleQueue(){
		if(this.queue){
			this.queue.destroy();
			this.queue=null;
			if(this.touch){this.buttons=[];this.backKey=null;}
			return;
		}
		const scene=this.scene,theme=this.theme;
		const Q=this.queueBounds;
		const expanded=new Panel(scene,theme,{
			x:Q.x,y:Q.y,w:230,h:93,title:this.touch?'JUKEBOX':'JUKEBOX / QUEUE',
			color:'cyan',fillAlpha:.96,
		}).setDepth(this.depth+15);
		// Block Game-Over's background tap-to-retry while queue is open.
		const backdrop=new Phaser.GameObjects.Zone(scene,0,0,230,93)
			.setOrigin(0,0).setInteractive();
		expanded.add(backdrop);
		if(this.touch){
			this._buildTouchPanel(expanded);
			this.queue=expanded;
			this.refresh();
			return;
		}
		const names=[
			['last',20,'LAST:'],
			['now',34,'NOW:'],
			['next',48,'NEXT:'],
			['after',62,'THEN:'],
			['hint',77,'PLAY / PAUSE / BACK / SKIP ABOVE'],
		];
		this.queueTexts={};
		for(const [key,y,label] of names){
			const line=new NeonText(scene,theme,8,y,label,{
				color:key==='now'?'lime':key==='hint'?'text':'cyan',
				outline:'none',
			});
			if(key==='hint')line.setAlpha(.55);
			expanded.add(line);
			this.queueTexts[key]=line;
		}
		this.queue=expanded;
		this.refresh();
	}

	/** Phone player panel: NOW / NEXT lines and four 52x32 keys (<<, play / pause, >>, BACK). */
	_buildTouchPanel(expanded){
		const scene=this.scene,theme=this.theme;
		const L=jukeboxTouchPanelLayout();
		this.queueTexts={};
		for(const key of ['now','next']){
			const line=new NeonText(scene,theme,L[key].x,L[key].y,'',{color:key==='now'?'lime':'cyan',outline:'none'});
			expanded.add(line);
			this.queueTexts[key]=line;
		}
		const spec={
			prev:{label:this.labels.prev,color:'cyan',fn:()=>this._action('previous')},
			play:{label:this.labels.play,color:'lime',fn:()=>this._action('toggle')},
			next:{label:this.labels.next,color:'cyan',fn:()=>this._action('next')},
			back:{label:'BACK',color:'magenta',fn:()=>this._toggleQueue()},
		};
		const keys=L.keys.map((k)=>new Button(scene,theme,{
			x:k.x,y:k.y,w:k.w,h:k.h,label:spec[k.id].label,color:spec[k.id].color,scale:2,onClick:spec[k.id].fn,parent:expanded,
		}));
		this.buttons=keys.slice(0,3);
		this.backKey=keys[3];
	}

	refresh(){
		if(this._closed)return;
		const state=this.audio?.jukeboxSnapshot?.()||{
			state:'stopped',current:null,previous:null,upcoming:[],
		};
		const name=state.current?.title||'NO MUSIC';
		const mode=state.state==='playing'?'ON ':state.state==='loading'?'... ':
			state.state==='paused'?'II ':'> ';
		this.playing=state.state==='playing';
		const label=this.compact?ellipsize(name.toUpperCase(),JUKEBOX_COMPACT.w-19-this._roomTrim):
			mode+this._fitTitle(name.toUpperCase(),mode);
		if(label!==this._last){
			this._last=label;
			this.now.setText(label);
		}
		const available=state.current!==null;
		if(this.buttons.length>=3){
			this.buttons[0].setDisabled(!available);
			this.buttons[1].setDisabled(!available);
			this.buttons[2].setDisabled(!available);
			this.buttons[1].setLabel(state.state==='playing'||state.state==='loading'?
				this.labels.pause:this.labels.play);
		}
		if(!this.queue)return;
		if(this.touch){
			this.queueTexts.now.setText(ellipsize(('NOW: '+(state.current?.title||'SILENCE')).toUpperCase(),214));
			this.queueTexts.next.setText(ellipsize(('NEXT: '+(state.upcoming?.[0]?.title||'--')).toUpperCase(),214));
			return;
		}
		const entries={
			last:'LAST: '+(state.previous?.title||'--'),
			now:'NOW: '+(state.current?.title||'SILENCE')+
				' ['+state.state.toUpperCase()+']',
			next:'NEXT: '+(state.upcoming?.[0]?.title||'--'),
			after:'THEN: '+(state.upcoming?.[1]?.title||'--'),
		};
		for(const [key,value] of Object.entries(entries))
			this.queueTexts[key].setText(ellipsize(value.toUpperCase(),211));
	}

	/**
	 * The title part of the default strip's line, inside the strip's 133 px text width (4 px margins) once the mode
	 * prefix is counted. With `marquee` an over-long title scrolls like a cabinet ticker: hold on the start, scroll one
	 * character per tick until the tail is in view, hold on the tail, then snap back to the start. It never shows a
	 * wrap-around seam (the old loop could read "ON N (THE BALLAD OF BITST" when it froze mid-wrap).
	 */
	_fitTitle(name,mode){
		const room=this.bounds.w-8-measureText(mode)-1-(this._roomTrim||0);
		if(measureText(name)<=room)return name;
		if(!this.marquee||isReducedMotion(this.scene))return ellipsize(name,room);
		const slice=(start)=>{
			let out='';
			for(let i=start;i<name.length;i++){
				if(measureText(out+name[i])>room)break;
				out+=name[i];
			}
			return out;
		};
		// the first start index from which the rest of the title fits
		let last=0;
		while(last<name.length&&measureText(name.slice(last))>room)last++;
		const HOLD_START=8,HOLD_END=8;
		const period=HOLD_START+last+HOLD_END;
		const t=((this._tick%period)+period)%period;
		const step=t<HOLD_START?0:Math.min(last,t-HOLD_START);
		return slice(step);
	}

	/** Compact level meter: five 2px bars, random heights while playing, a flat line otherwise. */
	_paintMeter(){
		const g=this.meter;
		if(this._closed||!g||!g.scene)return;
		const pal=this.theme.pal;
		g.clear();
		const still=!this.playing||isReducedMotion(this.scene);
		for(let i=0;i<5;i++){
			const hgt=still?(this.playing?[3,5,4,6,3][i]:1):1+Math.floor(cosmeticRandom('ui/jukebox').next()*7);
			g.fillStyle(i<2?pal.lime:i<4?pal.cyan:pal.magenta,this.playing?.95:.45);
			g.fillRect(3+i*2,(this._meterBase||10)-hgt,1,hgt);
		}
	}

	destroy(){
		if(this._closed)return;
		this._closed=true;
		this._timer?.remove();
		this._meterTimer?.remove();
		this._marqueeTimer?.remove();
		this.queue?.destroy();this.queue=null;
		this.panel?.destroy();this.panel=null;
	}
}
