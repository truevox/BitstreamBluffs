/**
 * OWNER: UI engineer.
 * KEYBOARD REMAP (Settings > CONTROLS): pick an action, press a key. Remaps only change which pad button a key presses
 * in a run (InputRouter -> KeyBindings); tapes record the pad, so they never affect replays or scores.
 *
 * Flow: confirm on a row -> "PRESS A KEY" capture (6 s timeout, Esc or B cancels) -> a key already in use opens a SWAP / CANCEL dialog.
 * N / pad X resets the selected action; the RESET ALL row (asks twice) resets the layout. Reserved keys (Esc, Enter, Backspace,
 * Tab, F-keys, modifiers) are refused with a message. All four inputs: keyboard and pad drive the list, mouse and touch click it.
 */
import { REG } from '../constants.js';
import { updateSetting } from '../services.js';
import { View } from './View.js';
import { MenuList } from './MenuList.js';
import { Button } from './Button.js';
import { NeonText } from './Neon.js';
import { uiSfx } from './Sound.js';
import { SettingsDialog } from './SettingsDialog.js';
import { remapLayout } from './SettingsLayout.js';
import { useTouchLayout, useCompactLayout } from './TouchProfile.js';
import { ACTION_LABELS, layoutActions, planRebind, resetAction, resetLayout, hasOverrides, actionKeyLabel, keyLabel } from '../systems/KeyBindings.js';
import { normalizeControlLayout } from '../systems/ControlLayouts.js';

export const CAPTURE_MS = 6000;
const LAYOUT_NAMES = { tricksRight: 'TRICKS RIGHT', tricksLeft: 'TRICKS LEFT', classic: 'CLASSIC' };

export class RemapView extends View {
  constructor(scene, theme, o) {
    const compact = useCompactLayout(scene);
    const touch = useTouchLayout(scene) || compact;
    const L = remapLayout({ touch, compact });
    super(scene, theme, { w: L.panel.w, h: L.panel.h, y: L.panel.y, title: 'KEYBOARD REMAP', color: 'cyan', onClose: o.onClose,
      hints: [{ keys: ['ENTER'], label: 'REBIND' }, { keys: ['N'], label: 'RESET KEY' }] });
    this.L = L;
    this.touch = touch;
    this.compact = compact;
    this.capturing = null;
    this.dialog = null;
    this.confirmAll = false;
    this._lastEnd = 0;
    // reposition BACK to the layout rect
    this.back.destroy();
    this.back = new Button(scene, theme, { x: L.back.x, y: L.back.y, w: L.back.w, h: L.back.h, label: 'DONE', color: 'magenta', scale: compact ? 2 : 1, onClick: () => this.close() });
    this.panel.add(this.back);
    this.resetBtn = new Button(scene, theme, { x: L.reset.x, y: L.reset.y, w: L.reset.w, h: L.reset.h, label: 'N RESET KEY', color: 'amber', onClick: () => this._resetSelected() });
    this.panel.add(this.resetBtn);
    this.status = new NeonText(scene, theme, L.status.x + 2, L.status.y + 2, '', { color: 'text', outline: 'none' });
    this.panel.add(this.status);
    this._buildList();
    this._setStatus();
  }

  get game() { return this.scene.game; }
  _settings() { return this.game.registry.get(REG.SETTINGS) || {}; }
  _layoutId() { return normalizeControlLayout(this._settings().controlLayout); }
  _router() { return this.game.registry.get(REG.INPUT) || null; }

  _items() {
    const l = this._layoutId();
    const kb = this._settings().keyBindings;
    const items = layoutActions(l).map((a) => ({
      kind: 'action', label: ACTION_LABELS[a], action: a, color: 'cyan',
      sub: actionKeyLabel(l, kb, a), subColor: this._isCustom(a) ? 'amber' : 'text', subAlpha: 1,
      onSelect: () => this._startCapture(a),
    }));
    items.push({ kind: 'action', label: 'RESET ALL', color: 'amber', sub: this.confirmAll ? 'PRESS AGAIN' : (hasOverrides(kb, l) ? 'CUSTOM' : 'DEFAULT'),
      subColor: 'amber', subAlpha: 1, onSelect: () => this._resetAll() });
    return items;
  }

  _isCustom(a) {
    const o = this._settings().keyBindings?.[this._layoutId()];
    return !!o && Object.prototype.hasOwnProperty.call(o, a);
  }

  _buildList() {
    const L = this.L;
    this.items = this._items();
    this.menu = new MenuList(this.scene, this.theme, { x: L.list.x, y: L.list.y, w: L.list.w, rowH: L.rowH, items: this.items,
      color: 'cyan', parent: this.panel, columns: L.columns || 2, rowsPerColumn: L.rowsPerColumn });
  }

  _refreshRows() {
    const fresh = this._items();
    fresh.forEach((it, i) => {
      const item = this.items[i];
      item.sub = it.sub; item.subColor = it.subColor;
      this.menu.rows[i].sub.setText(it.sub);
    });
    this.menu.refresh();
  }

  _setStatus(msg) {
    const l = LAYOUT_NAMES[this._layoutId()];
    this.status.setText(msg || `LAYOUT: ${l}  (CHANGE IT IN CONTROLS)\nSELECT AN ACTION, THEN PRESS THE KEY YOU WANT`);
  }

  _startCapture(action) {
    if (this.capturing || this.dialog) return;
    const router = this._router();
    if (!router || !router.setKeyCapture) { this._setStatus('KEY CAPTURE IS NOT AVAILABLE HERE'); return; }
    this.capturing = { action, ms: 0 };
    this.confirmAll = false;
    router.setKeyCapture((e) => this._onCaptureKey(e));
    this._tick = (t, dt) => this._captureTick(dt);
    this.scene.events.on('update', this._tick);
    this._captureStatus();
  }

  _captureStatus() {
    const c = this.capturing;
    const left = Math.max(0, Math.ceil((CAPTURE_MS - c.ms) / 1000));
    this._setStatus(`PRESS A KEY FOR ${ACTION_LABELS[c.action]}  (${left})\nESC CANCELS`);
  }

  _captureTick(dt) {
    const c = this.capturing;
    if (!c) return;
    const before = Math.ceil((CAPTURE_MS - c.ms) / 1000);
    c.ms += dt;
    if (c.ms >= CAPTURE_MS) { this._endCapture('NO KEY PRESSED - LEFT AS IT WAS'); return; }
    if (Math.ceil((CAPTURE_MS - c.ms) / 1000) !== before) this._captureStatus();
  }

  _endCapture(msg) {
    if (!this.capturing) return;
    this.capturing = null;
    this._lastEnd = performance.now();
    this._router()?.setKeyCapture(null);
    if (this._tick) this.scene.events.off('update', this._tick);
    this._tick = null;
    this._setStatus(msg);
  }

  _onCaptureKey(e) {
    const c = this.capturing;
    if (!c) return;
    if (e.code === 'Escape') { this._endCapture('CANCELLED - LEFT AS IT WAS'); return; }
    const l = this._layoutId();
    const r = planRebind(l, this._settings().keyBindings, c.action, e.code);
    if (r.ok) { this._apply(r.next, `${ACTION_LABELS[c.action]} IS NOW ${keyLabel(e.code)}`); this._endCapture(this.status.main.text); return; }
    if (r.reason === 'reserved') { this._setStatus(`${keyLabel(e.code)} CAN'T BE USED - TRY ANOTHER KEY\nESC CANCELS`); uiSfx(this.scene, 'uiBack'); return; }
    if (r.reason === 'same') { this._endCapture(`${ACTION_LABELS[c.action]} IS ALREADY ${keyLabel(e.code)}`); return; }
    if (r.reason === 'conflict') {
      const action = c.action;
      this._endCapture('');
      this._openConflict(action, e.code, r.conflict);
      return;
    }
    this._endCapture('THAT KEY CAN\'T BE USED');
  }

  _openConflict(action, code, other) {
    const l = this._layoutId();
    const close = () => { this.dialog = null; };
    this.dialog = new SettingsDialog(this.scene, this.theme, this.panel, {
      title: 'KEY ALREADY IN USE', color: 'amber', touch: this.touch, compact: this.compact, onClose: close,
      body: `${keyLabel(code)} IS USED BY ${ACTION_LABELS[other]}. SWAP THEM, OR KEEP THINGS AS THEY ARE?`,
      buttons: [
        { label: 'SWAP KEYS', color: 'lime', onPress: () => {
          const r = planRebind(l, this._settings().keyBindings, action, code, 'swap');
          this.dialog.destroy(); this.dialog = null;
          if (r.ok) this._apply(r.next, `${ACTION_LABELS[action]} IS NOW ${keyLabel(code)}  (${ACTION_LABELS[other]} SWAPPED)`);
        } },
        { label: 'CANCEL', color: 'cyan', onPress: () => { this.dialog.destroy(); this.dialog = null; this._setStatus('CANCELLED - LEFT AS IT WAS'); } },
      ],
    });
  }

  _apply(next, msg) {
    updateSetting(this.game, 'keyBindings', next);
    this._refreshRows();
    this._setStatus(msg);
    uiSfx(this.scene, 'uiSelect');
  }

  _resetSelected() {
    const it = this.items[this.menu.selected];
    if (!it || !it.action) return;
    const l = this._layoutId();
    if (!this._isCustom(it.action)) { this._setStatus(`${ACTION_LABELS[it.action]} IS ALREADY THE DEFAULT`); return; }
    this._apply(resetAction(l, this._settings().keyBindings, it.action), `${ACTION_LABELS[it.action]} RESET TO ${actionKeyLabel(l, resetAction(l, this._settings().keyBindings, it.action), it.action)}`);
  }

  _resetAll() {
    const l = this._layoutId();
    if (!hasOverrides(this._settings().keyBindings, l)) { this._setStatus('ALL KEYS ARE ALREADY THE DEFAULTS'); return; }
    if (!this.confirmAll) { this.confirmAll = true; this._refreshRows(); this._setStatus('PRESS AGAIN TO RESET EVERY KEY IN THIS LAYOUT'); return; }
    this.confirmAll = false;
    this._apply(resetLayout(l, this._settings().keyBindings), 'ALL KEYS RESET TO DEFAULTS');
  }

  handleAction(action) {
    if (this.dialog) return this.dialog.handleAction(action);
    if (this.capturing) { if (action === 'cancel') this._endCapture('CANCELLED - LEFT AS IT WAS'); return true; }
    if (action === 'cancel') {
      if (performance.now() - this._lastEnd < 250) return true; // the Esc that ended a capture must not also close the view
      this.close();
      return true;
    }
    if (action === 'alt') { this._resetSelected(); return true; }
    if (action !== 'confirm') this.confirmAll = false;
    return this.menu.handleAction(action);
  }

  destroy() {
    if (this.capturing) this._endCapture('');
    this.dialog?.destroy(); this.dialog = null;
    super.destroy();
  }
}
