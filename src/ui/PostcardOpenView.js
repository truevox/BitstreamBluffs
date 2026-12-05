/**
 * #67: open a postcard from the Title screen: paste its code, or open a `.bbpostcard` file from this device. Everything is local:
 * the file is read with FileReader in the page, nothing is fetched, uploaded or stored. Nothing is imported until the player
 * presses OPEN; a refused postcard says why and starts nothing. A good one goes decode -> same-build check -> takeover
 * (fingerprint-only) -> READY.
 */
import { View } from './View.js';
import { GamepadTextEntry } from './GamepadTextEntry.js';
import { NeonText } from './Neon.js';
import { Button } from './Button.js';
import { openPostcardText } from '../systems/replay/PostcardOpen.js';
import { currentPostcardIdentity, POSTCARD_EXT } from '../systems/replay/PostcardShare.js';
import { MAX_ENCODED_POSTCARD_CHARS } from '../systems/replay/Postcard.js';

/** The Title chip that opens this view (centre column, above HOW TO PLAY). Screen coordinates. */
export const POSTCARD_CHIP = Object.freeze({ x: 226, y: 222, w: 80, h: 14 });

export class PostcardOpenView extends View {
  /**
   * @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme
   * @param {{onClose:function():void, onOpen:function(object, object):void}} o onOpen(descriptor, postcard) starts the takeover
   */
  constructor(scene, theme, o) {
    super(scene, theme, { w: 420, h: 176, y: 40, title: 'OPEN POSTCARD', color: 'amber', onClose: o.onClose, compactBack: true,
      hints: [{ keys: ['CTRL+ENTER'], label: 'OPEN' }, { keys: ['ESC'], label: 'BACK' }], hintsAt: 'foot' });
    this.onOpen = o.onOpen;
    this.token = 0;
    const text = (x, y, value, color = 'text') => { const t = new NeonText(scene, theme, x, y, value, { color, outline: 'none' }); this.panel.add(t); return t; };
    text(12, 22, 'UNRANKED PRACTICE: NOT LEADERBOARD ELIGIBLE', 'amber');
    this.status = text(12, 33, 'PASTE A POSTCARD CODE OR OPEN A FILE. NOTHING LEAVES THIS DEVICE.', 'cyan');
    this.box = new GamepadTextEntry(scene, theme, {
      x: this.panel.x + 12, y: this.panel.y + 46, w: 396, h: 56, multiline: true, maxLength: MAX_ENCODED_POSTCARD_CHARS * 2, value: o.initialCode || '',
      placeholder: 'PASTE POSTCARD CODE HERE (CTRL+V)', color: 'amber', onSubmit: () => this.open(), onCancel: () => this.close(),
    });
    // Phone (compactBack): both buttons move onto BACK's 32 px footer row at scale 2.
    const fs = this.compact ? 2 : 1;
    this.openBtn = new Button(scene, theme, { ...this.compactFooter({ x: 12, y: 112, w: 120, h: 16 }, 156), label: 'OPEN POSTCARD', color: 'lime', fitScale: fs, onClick: () => this.open() });
    this.fileBtn = new Button(scene, theme, { ...this.compactFooter({ x: 138, y: 112, w: 110, h: 16 }, 104, 172), label: 'OPEN FILE', color: 'cyan', fitScale: fs, onClick: () => this.pickFile() });
    this.panel.add(this.openBtn); this.panel.add(this.fileBtn);
    text(12, 134, 'A POSTCARD ONLY WORKS ON THE SAME GAME BUILD IT WAS MADE ON', 'text');
    if (o.initialCode) this.say('LINK RECEIVED: PRESS OPEN TO VERIFY (UNRANKED)', 'amber');
    else if (o.linkError) this.say('COULD NOT OPEN LINK: ' + o.linkError.replace(/-/g, ' '), 'danger');
    scene.time.delayedCall(30, () => { if (this.alive && this.box) this.box.focus(); });
  }

  /** Read a chosen file as text (local) and open it. */
  pickFile() {
    if (typeof document === 'undefined') return;
    if (this.fileInput) return;
    const input = document.createElement('input');
    this.fileInput = input;
    input.type = 'file';
    input.accept = `${POSTCARD_EXT},.txt,text/plain`;
    input.style.display = 'none';
    input.setAttribute('data-bb-postcard-file', '1');
    const cleanup = () => {
      input.remove();
      if (this.fileInput === input) this.fileInput = null;
    };
    input.addEventListener('cancel', cleanup, { once: true });
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      cleanup();
      if (!this.alive || !f) return;
      if (f.size > MAX_ENCODED_POSTCARD_CHARS * 2) { this.say('THAT FILE IS TOO LARGE TO BE A POSTCARD', 'danger'); return; }
      const rd = new FileReader();
      rd.onload = () => { if (this.alive) { this.box.setValue(String(rd.result || '')); this.open(); } };
      rd.onerror = () => this.say('COULD NOT READ THAT FILE', 'danger');
      rd.readAsText(f);
    });
    document.body.appendChild(input);
    try { input.click(); } catch (e) { cleanup(); this.say('COULD NOT OPEN FILE PICKER', 'danger'); }
  }

  say(msg, color = 'cyan') {
    if (!this.alive) return;
    this.status.setText(String(msg).toUpperCase().slice(0, 68));
    this.status.setColorKey(color);
  }

  async open() {
    if (!this.alive) return;
    const token = ++this.token;
    this.say('OPENING...', 'cyan');
    const r = await openPostcardText(this.box.getValue(), { identity: currentPostcardIdentity(this.scene.registry) });
    if (!this.alive || token !== this.token) return;
    if (!r.ok) { this.say(`COULD NOT OPEN: ${r.message}`, 'danger'); return; }
    this.say('POSTCARD OK: LOADING REPLAY...', 'lime');
    this.onOpen(r.descriptor, r.postcard);
  }

  handleAction(action, source) {
    if (this.box?.handleAction(action, source)) return true;
    if (action === 'cancel') this.close();
    else if (action === 'confirm') this.open();
    return true;
  }

  destroy() {
    this.token++;
    this.fileInput?.remove();
    this.fileInput = null;
    try { if (this.box) this.box.destroy(); } catch (e) { /* already gone */ }
    this.box = null;
    super.destroy();
  }
}
