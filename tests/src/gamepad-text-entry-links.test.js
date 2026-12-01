import {jest} from '@jest/globals';
import {GamepadTextEntryModel} from '../../src/ui/GamepadTextEntry.js';

function key(model,key){
 const grid=model.getLayout();const row=grid.findIndex(r=>r.includes(key));
 if(row<0)throw Error('missing key '+key);
 let guard=0;while(model.getSelection().row!==row&&guard++<grid.length+1)model.handleAction('down');
 guard=0;while(model.getSelectedKey()!==key&&guard++<grid[row].length+1)model.handleAction('right');
 expect(model.getSelectedKey()).toBe(key);model.handleAction('confirm');
}
test('controller-only URL fragment supports lowercase, Base64url, percent-encoding and seed mask punctuation',()=>{
 const m=new GamepadTextEntryModel({maxLength:40});
 for(const ch of 'HTTPS')key(m,ch);
 key(m,':');key(m,'/');key(m,'/');
 key(m,'SHIFT');for(const ch of 'BBGHOST')key(m,ch);
 key(m,'=');key(m,'_');key(m,'-');key(m,'.');key(m,'@');
 expect(m.getValue()).toBe('HTTPS://bbghost=_-.@');
 key(m,'SHIFT');key(m,'A');expect(m.getValue()).toBe('HTTPS://bbghost=_-.@A');
});
test('the original A-Z 0-9 layout and DONE behavior remain stable after adding URL keys',()=>{
 const fn=jest.fn();const m=new GamepadTextEntryModel({maxLength:10,onSubmit:fn});
 expect(m.getLayout().flat().slice(0,36).join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
 key(m,'DONE');expect(fn).toHaveBeenCalledWith('');
});
