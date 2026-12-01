import {readFileSync} from 'node:fs';
import {GamepadTextEntryModel} from '../../src/ui/GamepadTextEntry.js';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const section=(s,start,end)=>s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)+start.length));

describe('#501 completion: existing editable text-entry routes',()=>{
 test('sharecode import has gamepad editor, while full-length read-only export remains plain selectable DOM',()=>{
  const s=section(read('src/ui/Views.js'),'export class SharecodeView','export class ProfileView');
  expect(s).toContain('new (exp ? DomTextBox : GamepadTextEntry)');
  expect(s).toContain('...(exp?{}:{gamepadMaxLength:1048576})');
  expect(s).toMatch(/handleAction\(action, source\)/);
  expect(s).toMatch(/!this\.exp && this\.box\?\.handleAction\?\.\(action, source\)/);
  expect(s).toContain('this.store.importSharecode(text)');
 });
 test('postcard import stays gated by the original verified openPostcardText path',()=>{
  const s=read('src/ui/PostcardOpenView.js');
  expect(s).toContain('new GamepadTextEntry(scene, theme');
  expect(s).toContain('this.box?.handleAction(action, source)');
  expect(s).toContain('openPostcardText(this.box.getValue()');
  expect(s).toContain('MAX_ENCODED_POSTCARD_CHARS * 2');
 });
 test('Shop archive search goes through gamepad editor but same safe archive filter',()=>{
  const s=section(read('src/ui/Views.js'),'export class ShopView','export class TitlesView');
  expect(s).toContain('archiveSearchBox=new GamepadTextEntry');
  expect(s).toContain('archiveSearchBox.handleAction?.(action, source)');
  expect(s).toContain('normalizeArchiveSearch(value)');
  expect(s).toContain('this._applyArchiveSearch');
 });
 test('read-only postcard share remains selectable DOM, not an editable gamepad source',()=>{
  const s=read('src/ui/PostcardView.js');
  expect(s).toContain('new DomTextBox');
  expect(s).toContain('readOnly: true');
 });
 test('large real postcard code is preserved on controller model, not silently truncated to 8192',()=>{
  const code='BBCARD:'+('a'.repeat(524288-7));
  const m=new GamepadTextEntryModel({maxLength:524288,value:code});
  expect(m.getValue()).toBe(code);
  m.handleAction('confirm');
  expect(m.getValue()).toBe(code);
  m.handleAction('right');
  m.handleAction('confirm');
  expect(m.getValue()).toBe(code); // at hard cap, no unintended loss
  expect(new GamepadTextEntryModel({maxLength:32,value:'x'.repeat(80)}).getValue()).toHaveLength(32);
 });
 test('controller navigation preserves oversized existing sharecode verbatim; only explicit CLEAR discards it',()=>{
  const huge='BB1:'+('R'.repeat(1048576));
  let submitted=null;
  const m=new GamepadTextEntryModel({maxLength:1048576,onSubmit:v=>submitted=v});
  m.setValue(huge,{preserveOversize:true});
  expect(m.getValue()).toBe(huge);
  m.handleAction('right');m.handleAction('confirm'); // attempt to add B must fail closed
  expect(m.getValue()).toBe(huge);
  const grid=m.getLayout(),row=grid.findIndex(keys=>keys.includes('DONE'));
  while(m.getSelection().row!==row)m.handleAction('down');
  while(m.getSelectedKey()!=='DONE')m.handleAction('right');
  m.handleAction('confirm');
  expect(submitted).toBe(huge);
  while(m.getSelectedKey()!=='CLEAR')m.handleAction('left');
  m.handleAction('confirm');
  expect(m.getValue()).toBe('');
 });
});
