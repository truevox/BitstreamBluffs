/** #501: shared gamepad-only text entry without replacing real DOM keyboard/touch editing.
 * The model is deterministic and has no dependency on Phaser, game state or clock.
 */
import { DomTextBox } from './DomTextBox.js';

const ALPHANUM='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const ROWS=Object.freeze(Array.from({length:6},(_,i)=>Object.freeze([...ALPHANUM.slice(i*6,i*6+6)])));
export class GamepadTextEntryModel {
 constructor({value='',maxLength=32,onSubmit=null,onCancel=null,onChange=null,onRandomName=null}={}){
  this.maxLength=Number.isSafeInteger(maxLength)&&maxLength>=1?Math.min(maxLength,1048576):32;
  this.onSubmit=onSubmit;this.onCancel=onCancel;this.onChange=onChange;this.onRandomName=onRandomName;
  this.layout=[...ROWS,['-','_','.',':','/','#'],['?','=','+','%','&','@'],
   ['SPACE','BACKSPACE','CLEAR','SHIFT','DONE',...(onRandomName?['RANDOM']:[])]];
  this.lowercase=false;
  this.row=0;this.column=0;this.value=String(value??'').slice(0,this.maxLength);
 }
 getLayout(){return this.layout.map(r=>[...r]);}
 getSelection(){return {row:this.row,column:this.column};}
 getSelectedKey(){return this.layout[this.row][this.column];}
 getValue(){return this.value;}
 setValue(v,{preserveOversize=false}={}){const text=String(v??'');const next=preserveOversize?text:text.slice(0,this.maxLength);if(next!==this.value){this.value=next;this.onChange?.(next);}return this.value;}
 handleAction(action){
  if(action==='cancel'){this.onCancel?.();return true;}
  if(action==='left'||action==='right'){const row=this.layout[this.row];this.column=(this.column+(action==='right'?1:-1)+row.length)%row.length;return true;}
  if(action==='up'||action==='down'){this.row=(this.row+(action==='down'?1:-1)+this.layout.length)%this.layout.length;this.column=Math.min(this.column,this.layout[this.row].length-1);return true;}
  if(action!=='confirm')return false;
  const key=this.getSelectedKey();
  if(key==='DONE')this.onSubmit?.(this.value);
  else if(key==='CLEAR')this.setValue('');
  else if(this.value.length>this.maxLength)return true; // Never truncate pasted bytes on a pad edit.
  else if(key==='SHIFT')this.lowercase=!this.lowercase;
  else if(key==='BACKSPACE')this.setValue(this.value.slice(0,-1));
  else if(key==='RANDOM'&&this.onRandomName)this.setValue(this.onRandomName());
  else if(key==='SPACE')this.setValue(this.value+' ');
  else this.setValue(this.value+(this.lowercase&&/^[A-Z]$/.test(key)?key.toLowerCase():key));
  return true;
 }
}

/** Canvas keyboard only appears when actual gamepad input is received. DOM stays live for touch/typing/paste. */
export class GamepadTextEntry {
 constructor(scene,theme,o={}){
  this.scene=scene;this.theme=theme;this.o=o;this.visible=false;
  this.box=o.dom===false?null:new DomTextBox(scene,theme,{...o,onSubmit:()=>o.onSubmit?.(this.getValue()),onCancel:o.onCancel,
   onChange:value=>{this.model.setValue(value,{preserveOversize:true});}});
  this.model=new GamepadTextEntryModel({value:o.value,maxLength:o.gamepadMaxLength??o.maxLength,onSubmit:v=>o.onSubmit?.(v),
   onCancel:()=>this.hide(),onRandomName:o.onRandomName,
   onChange:v=>{this.box?.setValue(v);o.onChange?.(v);this.paint();}});
  this.root=null;
 }
 getValue(){return this.box?.getValue()??this.model.getValue();}
 setValue(v){this.model.setValue(v,{preserveOversize:true});this.box?.setValue(this.model.getValue());}
 focus(){this.box?.focus();}
 selectAll(){this.box?.selectAll();}
 show(){
  if(this.visible)return;
  this.visible=true;this.model.setValue(this.getValue(),{preserveOversize:true});
  // Native DOM controls sit ABOVE the Phaser canvas. Hide only their pixels
  // while the controller overlay is visible, preserving value and touch editing.
  if(this.box?.el){this.box.el.blur();this.box.el.style.visibility='hidden';}
  const s=this.scene;
  this.root=s.add.container(28,31).setDepth(2000);
  const bg=s.add.rectangle(0,0,424,207,0x070c19,0.97).setOrigin(0);
  bg.setStrokeStyle(2,this.theme.color('cyan'));bg.setInteractive();this.root.add(bg);
  this.title=s.add.text(12,8,'GAMEPAD TEXT  [A SELECT / B CLOSE]',{fontFamily:'monospace',fontSize:'10px',color:'#ffffff'});
  this.root.add(this.title);
  this.valueText=s.add.text(12,25,'',{fontFamily:'monospace',fontSize:'11px',color:'#baff7b'});this.root.add(this.valueText);
  this.keyText=[];
  this.model.layout.forEach((row,ri)=>row.forEach((key,ci)=>{
   const isSpecial=ri===this.model.layout.length-1;
   const x=isSpecial?8+ci*68:18+ci*62;
   const y=48+ri*17;
   const node=s.add.text(x,y,key,{fontFamily:'monospace',fontSize:isSpecial?'9px':'14px',color:'#ffffff'});
   node.setInteractive({useHandCursor:true});node.on('pointerdown',()=>{
    this.model.row=ri;this.model.column=ci;this.model.handleAction('confirm');this.paint();
   });this.root.add(node);this.keyText.push({node,ri,ci});
  }));
  this.paint();
 }
 paint(){
  if(!this.visible||!this.root)return;
  const over=this.model.getValue().length>this.model.maxLength;
  this.title.setText(over?'OVER PAD EDIT LIMIT: DONE / CLEAR / B':'GAMEPAD TEXT  [A SELECT / B CLOSE]');
  this.valueText.setText('TEXT: '+this.model.getValue().slice(-47)+'  ['+(this.model.lowercase?'a-z':'A-Z')+']');
  const {row,column}=this.model.getSelection();
  for(const item of this.keyText){const sel=item.ri===row&&item.ci===column;
   item.node.setColor(sel?'#baff7b':'#e6e6ed');item.node.setBackgroundColor(sel?'#244823':'#070c19');}
 }
 hide(){
  this.visible=false;this.root?.destroy();this.root=null;this.keyText=[];
  if(this.box?.el)this.box.el.style.visibility='visible';
 }
 handleAction(action,source){
  if(source!=='gamepad')return false;
  // Special menu actions still belong to the host until editing is active.
  if(!this.visible){
   if(!['up','down','left','right','confirm'].includes(action))return false;
   this.show();if(action==='confirm')return true;
  }
  if(action==='cancel'){this.hide();return true;}
  const consumed=this.model.handleAction(action);this.paint();return consumed||this.visible;
 }
 destroy(){this.hide();this.box?.destroy();this.box=null;}
}
