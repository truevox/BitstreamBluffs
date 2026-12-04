/**
 * OWNER: UI engineer.
 * SETTINGS: tabbed (GAME, VIDEO, AUDIO, CONTROLS, ACCESSIBILITY, DATA, and DEVELOPER in developer mode).
 * Hosts (TitleScene, PauseScene) feed it MenuInput actions through handleAction(); it calls onClose() on DONE / Esc.
 *
 * Geometry: SettingsLayout.settingsLayout (desktop 16 px rows, touch 26 px rows). Rows are MenuList items; the line under
 * the list explains the selected row (`desc`). Tabs: Q / E or LB / RB (actions tabPrev / tabNext), click or tap a tab, or
 * move up off the first row onto the tab bar and use left / right.
 * Dangerous actions (RESET SETTINGS, DELETE ALL DATA) go through SettingsDialog; DELETE needs a 2 second hold.
 * Hidden: seven taps / clicks on the version label unlock developer mode (DEVELOPER MODE ON toast, tab appears).
 */
import Phaser from 'phaser';
import { REG, SCENES } from '../constants.js';
import { updateSetting } from '../services.js';
import { View } from './View.js';
import { MenuList } from './MenuList.js';
import { Button } from './Button.js';
import { NeonText, strokeRectPx } from './Neon.js';
import { paintRule, paintFocusRing } from './ViewChrome.js';
import { uiSfx } from './Sound.js';
import { settingsLayout, settingsTabs } from './SettingsLayout.js';
import { fitMenuRow, MENU_SCROLLBAR_W } from './MenuGeometry.js';
import { useTouchLayout, useCompactLayout } from './TouchProfile.js';
import { parseExport, applyImport, IMPORT_MAX_BYTES } from '../systems/DataImport.js';
import { SettingsDialog, HOLD_MS } from './SettingsDialog.js';
import { RemapView } from './RemapView.js';
import { AboutView, PrivacyView } from './AboutView.js';
import { VERSION_TEXT, createUnlockCounter } from './AboutText.js';
import { showToast } from './Toast.js';
import { wrapText } from './PixelFont.js';
import { HowToPlayView } from './HowToPlayView.js';
import { AttemptHistoryView } from './AttemptHistoryView.js';
import { SoundManagerView } from './Views.js';
import { isReducedMotion, REDUCE_MOTION_QUERY } from './Motion.js';
import { softwareRenderer } from '../systems/EffectsLevel.js';
import { fullscreenSupport, isFullscreen, toggleFullscreen, applyScaleMode } from './DisplayMode.js';
import { isDevMode, unlockDevMode } from '../systems/DevMode.js';
import { defaultSettings } from '../systems/SaveStore.js';
import { hasOverrides } from '../systems/KeyBindings.js';
import { normalizeControlLayout } from '../systems/ControlLayouts.js';
import { downloadExport } from '../systems/DataExport.js';
import { deleteAllGameData } from '../systems/DataReset.js';
import { analyticsStatus } from '../systems/analytics/Analytics.js';
import { copyText } from './Clipboard.js';

const MUSEUM_PATH = 'tools/museum-of-bad-physics.html';
/** Settings that survive RESET SETTINGS TO DEFAULTS (a privacy choice and a typed convenience, not preferences). */
export const RESET_KEEPS = Object.freeze(['version', 'telemetry', 'lastInitials']);

const onOff = (a = 'ON', b = 'OFF') => [{ value: true, label: a }, { value: false, label: b }];

export class SettingsView extends View {
  constructor(scene, theme, o) {
    const compact = useCompactLayout(scene); // #496 phone landscape: 32 px targets, a scrolling scale-2 list
    const touch = useTouchLayout(scene) || compact;
    const dev = isDevMode();
    const tabs = settingsTabs(dev);
    const L = settingsLayout({ touch, compact, tabs });
    // keycap hints are keyboard / pad help: a phone (compact) shows none
    super(scene, theme, { w: L.panel.w, h: L.panel.h, y: L.panel.y, title: 'SETTINGS', color: 'amber', onClose: o.onClose,
      hints: compact ? [] : [{ keys: ['Q', 'E'], label: 'TAB' }, { keys: ['↑', '↓'], label: 'SELECT' }, { keys: ['←', '→'], label: 'CHANGE' }] });
    this.touch = touch;
    this.compact = compact;
    this.tabs = tabs;
    this.L = L;
    this.tabIdx = 0;
    this.focusTabs = false;
    this.sub = null; // an open sub-view
    this.dialog = null;
    this.menu = null;
    this.menuObjs = [];
    this.note = '';
    this.noteUntil = 0;
    // BACK becomes DONE at the layout rect
    this.back.destroy();
    this.back = new Button(scene, theme, { x: L.back.x, y: L.back.y, w: L.back.w, h: L.back.h, label: 'DONE', color: 'magenta', scale: compact ? 2 : 1, onClick: () => this.close() });
    this.panel.add(this.back);
    this.tabG = new Phaser.GameObjects.Graphics(scene);
    this.panel.add(this.tabG);
    this.tabObjs = [];
    this._buildTabBar();
    // description strip + rule
    this.ruleG = new Phaser.GameObjects.Graphics(scene);
    this.panel.add(this.ruleG);
    this.descText = new NeonText(scene, theme, L.desc.x + 2, L.desc.y + 1, '', { color: 'text', outline: 'none', alpha: 0.85 });
    this.panel.add(this.descText);
    this.unbindRule = theme.bind((pal) => {
      if (!this.ruleG.scene) return;
      this.ruleG.clear();
      paintRule(this.ruleG, L.rule.x, L.rule.x + L.rule.w, L.rule.y, pal.amber, 0.6);
    });
    // version label (small corner) with the hidden unlock
    this.versionText = new NeonText(scene, theme, L.version.x + 4, L.version.y + L.version.h / 2, VERSION_TEXT, { color: 'text', outline: 'none', alpha: 0.55, vAnchor: 0.5 });
    this.panel.add(this.versionText);
    const vz = new Phaser.GameObjects.Zone(scene, L.version.x, L.version.y, 56, L.version.h).setOrigin(0, 0).setInteractive();
    this.panel.add(vz);
    this.unlockCounter = createUnlockCounter({ onUnlock: () => this._unlockDev() });
    vz.on('pointerdown', () => this.unlockCounter.press());
    // fullscreen state changes from outside (Esc, F11) refresh the row
    const sm = scene.game.scale;
    this._fsRefresh = () => this.menu?.refresh();
    sm.on('enterfullscreen', this._fsRefresh);
    sm.on('leavefullscreen', this._fsRefresh);
    this._fsFail = () => this._flash('COULDN\'T GO FULLSCREEN - TRY A KEY OR CLICK');
    sm.on('fullscreenfailed', this._fsFail);
    sm.on('fullscreenunsupported', this._fsFail);
    // AUTO reduce-motion follows the OS live: repaint the PULP lock
    try {
      const media = typeof window !== 'undefined' && window.matchMedia?.(REDUCE_MOTION_QUERY);
      if (media) {
        const onChange = () => this.menu?.refresh();
        if (media.addEventListener) { media.addEventListener('change', onChange); this._rmOff = () => media.removeEventListener('change', onChange); }
        else if (media.addListener) { media.addListener(onChange); this._rmOff = () => media.removeListener(onChange); }
      }
    } catch { /* headless */ }
    this._showTab(0);
  }

  get game() { return this.scene.game; }
  _settings() { return this.game.registry.get(REG.SETTINGS) || {}; }
  _set(k, v) { updateSetting(this.game, k, v); }

  // ---------------------------------------------------------------- tab bar

  _buildTabBar() {
    const { scene, theme, L } = this;
    for (const o of this.tabObjs) o.destroy();
    this.tabObjs = [];
    const add = (o) => { this.panel.add(o); this.tabObjs.push(o); return o; };
    this.tabs.forEach((t, i) => {
      const r = L.tabs[i];
      add(new NeonText(scene, theme, r.x + r.w / 2, r.y + r.h / 2, t.label, { color: 'text', anchor: 'center', vAnchor: 0.5, outline: 'none' }));
      const z = add(new Phaser.GameObjects.Zone(scene, r.x, r.y, r.w, r.h).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
      z.on('pointerdown', () => this._gotoTab(i));
    });
    for (const [rect, label, dir] of [[L.prev, 'Q', -1], [L.next, 'E', 1]]) {
      if (!rect) continue; // compact: tabs span the bar, Q / E stay as keys
      add(new NeonText(scene, theme, rect.x + rect.w / 2, rect.y + rect.h / 2, label, { color: 'text', anchor: 'center', vAnchor: 0.5, outline: 'none', alpha: 0.7 }));
      const z = add(new Phaser.GameObjects.Zone(scene, rect.x, rect.y, rect.w, rect.h).setOrigin(0, 0).setInteractive({ useHandCursor: true }));
      z.on('pointerdown', () => this._gotoTab(this.tabIdx + dir));
    }
    this.unbindTabs?.();
    this.unbindTabs = theme.bind(() => this._paintTabs());
  }

  _paintTabs() {
    const g = this.tabG;
    if (!g || !g.scene) return;
    const pal = this.theme.pal, L = this.L;
    g.clear();
    this.tabs.forEach((t, i) => {
      const r = L.tabs[i];
      const on = i === this.tabIdx;
      g.fillStyle(pal.amber, on ? 0.22 : 0.06);
      g.fillRect(r.x, r.y, r.w, r.h);
      g.fillStyle(pal.amber, on ? 1 : 0.35);
      g.fillRect(r.x, r.y + r.h - (on ? 2 : 1), r.w, on ? 2 : 1);
      const label = this.tabObjs[i * 2];
      label.setAlpha(on ? 1 : 0.6);
      label.setColorKey(on ? 'amber' : 'text');
    });
    for (const r of [L.prev, L.next]) if (r) strokeRectPx(g, r.x, r.y + 1, r.w, r.h - 2, pal.amber, 0.35);
    if (this.focusTabs) paintFocusRing(g, pal, L.tabs[this.tabIdx], 'amber');
  }

  _gotoTab(i) {
    if (this.dialog || this.sub) return;
    const n = this.tabs.length;
    const next = (i + n) % n;
    if (next === this.tabIdx) return;
    this._showTab(next);
    uiSfx(this.scene, 'uiMove');
  }

  _unlockDev() {
    unlockDevMode();
    showToast(this.scene, this.theme, this.panel, 'DEVELOPER MODE ON', { x: this.L.panel.w / 2, y: this.L.list.y + 6 });
    if (this.tabs.some((t) => t.id === 'dev')) return;
    const cur = this.tabs[this.tabIdx].id;
    this.tabs = settingsTabs(true);
    this.L = settingsLayout({ touch: this.touch, compact: this.compact, tabs: this.tabs });
    this._buildTabBar();
    this._showTab(Math.max(0, this.tabs.findIndex((t) => t.id === cur)));
  }

  // ---------------------------------------------------------------- tabs and rows

  _flash(msg) {
    this.note = msg;
    this.noteUntil = (this.scene.time?.now || 0) + 4000;
    this._syncDesc();
  }

  _showTab(i) {
    this.tabIdx = i;
    this.focusTabs = false;
    this.menu?.destroy();
    this.menu = null;
    const id = this.tabs[i].id;
    const items = this._itemsFor(id);
    const L = this.L;
    if (items.length > L.capacity) throw new Error(`Settings tab ${id} has ${items.length} rows; capacity is ${L.capacity}`);
    // Compact (phone): each row reads at the largest scale its words fit (2 where they do); a sub-label that cannot
    // share the row with its label is dropped, never overlapped. The list scrolls a window of L.visibleRows.
    if (L.visibleRows) {
      for (const it of items) {
        const f = fitMenuRow(it, L.list.w, { gutter: MENU_SCROLLBAR_W + 2, max: L.scale });
        it.scale = f.scale; it.valueScale = f.valueScale; it.sub = f.sub;
      }
    }
    this.items = items;
    this.menu = new MenuList(this.scene, this.theme, { x: L.list.x, y: L.list.y, w: L.list.w, rowH: L.rowH, items, color: 'amber', parent: this.panel,
      ...(L.visibleRows ? { visibleRows: L.visibleRows } : {}) });
    const setSelected = this.menu.setSelected.bind(this.menu);
    this.menu.setSelected = (n, silent) => { this.note = ''; setSelected(n, silent); this._syncDesc(); };
    const refresh = this.menu.refresh.bind(this.menu);
    this.menu.refresh = () => { refresh(); this._syncDesc(); };
    this._paintTabs();
    this._syncDesc();
  }

  _syncDesc() {
    if (!this.menu || !this.descText?.scene) return;
    const item = this.items[this.menu.selected];
    let text = this.note && (this.scene.time?.now || 0) < this.noteUntil ? this.note : '';
    if (!text && item && !this.focusTabs) text = typeof item.desc === 'function' ? item.desc() : item.desc || '';
    this.descText.setText(wrapText(String(text || '').toUpperCase(), this.L.desc.w - 4, this.L.descLines));
  }

  _firstSelectable() { return this.items.findIndex((it) => !it.disabled); }

  _itemsFor(id) {
    const st = () => this._settings();
    const g = this.game;
    const reduced = () => isReducedMotion(this.scene);
    switch (id) {
      case 'game': return [
        { kind: 'choice', label: 'GHOSTS', options: [{ value: 'both', label: 'BEST+LATEST' }, { value: 'best', label: 'BEST' }, { value: 'latest', label: 'LATEST' }, { value: 'off', label: 'OFF' }],
          desc: 'WHICH OF YOUR OWN PAST RUNS RACE ALONGSIDE YOU ON A COURSE YOU HAVE RIDDEN BEFORE.',
          get: () => { const s = st(), b = s.ghostBest !== false, l = s.ghostLatest !== false; return b && l ? 'both' : b ? 'best' : l ? 'latest' : 'off'; },
          set: (v) => { this._set('ghostBest', v === 'both' || v === 'best'); this._set('ghostLatest', v === 'both' || v === 'latest'); } },
        { kind: 'action', label: 'PAST ATTEMPTS', color: 'lime', sub: 'CEMETERY MONTAGE', desc: 'HOW MANY OLD ATTEMPTS THE GAME OVER MONTAGE KEEPS, AND ITS STYLE.', onSelect: () => this._openHistory() },
        { kind: 'choice', label: 'WORLD DANCE', options: onOff(), desc: 'BILLBOARDS AND SCENERY MOVE TO THE MUSIC. TURN OFF FOR A CALMER MOUNTAIN.',
          get: () => st().worldDance !== false, set: (v) => this._set('worldDance', v) },
        { kind: 'choice', label: 'PULP',
          get options() { return reduced() ? [{ value: 'locked', label: 'LOCKED: LESS' }] : [{ value: 'less', label: '99% LESS' }, { value: 'original', label: 'ORIGINAL' }, { value: 'drone', label: '100% PULP' }]; },
          desc: () => (reduced() ? 'REDUCE MOTION IS ON, SO PULP STAYS AT 99% LESS.' : 'HOW WILD THE CAMERA FEELS. CAMERA ONLY - GAMEPLAY UNCHANGED.'),
          get: () => (reduced() ? 'locked' : (st().pulp || 'original')), set: (v) => { if (!reduced() && v !== 'locked') this._set('pulp', v); } },
        { kind: 'choice', label: 'PAUSE WHEN UNFOCUSED', options: onOff(), desc: 'PAUSE A RUN WHEN YOU SWITCH TO ANOTHER WINDOW OR TAB.',
          get: () => st().pauseOnBlur !== false, set: (v) => this._set('pauseOnBlur', v) },
        { kind: 'action', label: 'ABOUT / CREDITS', color: 'magenta', sub: VERSION_TEXT, desc: 'VERSION, CREDITS, PRIVACY AND LICENSE.', onSelect: () => this._openAbout() },
      ];
      case 'video': {
        const fs = fullscreenSupport(g);
        return [
          { kind: 'choice', label: 'FULLSCREEN', disabled: !fs.available,
            options: fs.available ? onOff() : [{ value: false, label: 'UNAVAILABLE' }],
            desc: () => (fs.available ? 'FILL THE WHOLE SCREEN. PRESS ESC TO LEAVE FULLSCREEN.' : `FULLSCREEN IS UNAVAILABLE: ${fs.reason}.`),
            get: () => isFullscreen(g), set: () => { toggleFullscreen(g); } },
          { kind: 'choice', label: 'SCALING', options: [{ value: 'fit', label: 'FIT WINDOW' }, { value: 'integer', label: 'PIXEL-PERFECT' }],
            desc: 'PIXEL-PERFECT USES WHOLE-NUMBER ZOOM SO EVERY PIXEL IS THE SAME SIZE, WITH BLACK BARS. FIT FILLS THE WINDOW.',
            get: () => st().scaleMode || 'fit', set: (v) => { this._set('scaleMode', v); applyScaleMode(g, v); } },
          // #636 screen effects: presentation only (EffectsLevel.js). Reduce Motion caps FULL to REDUCED.
          ...this._cosmeticSlot(),
        ];
      }
      case 'audio': return [
        { kind: 'slider', label: 'MASTER VOLUME', desc: 'OVERALL LOUDNESS OF EVERYTHING.', get: () => st().masterVolume, set: (v) => this._set('masterVolume', v) },
        { kind: 'slider', label: 'MUSIC VOLUME', desc: 'THE SOUNDTRACK BY MAXI.', get: () => st().musicVolume, set: (v) => this._set('musicVolume', v) },
        { kind: 'slider', label: 'SFX VOLUME', desc: 'JUMPS, TRICKS, CRASHES AND MENU CLICKS.', get: () => st().sfxVolume, set: (v) => this._set('sfxVolume', v) },
        { kind: 'slider', label: 'SLED WIND', desc: 'THE RUSHING WIND WHILE YOU RIDE. 0% TURNS IT OFF.', get: () => st().windVolume ?? 1, set: (v) => this._set('windVolume', v) },
        { kind: 'action', label: 'MANAGE MUSIC', color: 'cyan', sub: 'SONGS / VOCALS', desc: 'CHOOSE WHICH SONGS PLAY, SHUFFLE, CROSSFADE, VOCALS AND OFFLINE MUSIC.', onSelect: () => this._openSound() },
      ];
      case 'controls': {
        const l = normalizeControlLayout(st().controlLayout);
        const custom = hasOverrides(st().keyBindings, l);
        return [
          { kind: 'choice', label: 'CONTROLS', options: [{ value: 'tricksRight', label: 'TRICKS RIGHT' }, { value: 'tricksLeft', label: 'TRICKS LEFT' }, { value: 'classic', label: 'CLASSIC' }],
            desc: 'WHICH KEYS DO TRICKS AND WHICH STEER IN THE AIR. CLASSIC IS THE ORIGINAL SCHEME.',
            get: () => st().controlLayout || 'tricksRight', set: (v) => this._set('controlLayout', v) },
          { kind: 'action', label: 'KEYBOARD REMAP', color: 'cyan', sub: custom ? 'CUSTOM' : 'DEFAULT', subColor: custom ? 'amber' : 'text', subAlpha: 1,
            desc: 'REBIND THE KEYBOARD KEYS FOR THIS LAYOUT. REPLAYS AND GHOSTS ARE NOT AFFECTED.', onSelect: () => this._openRemap() },
          { kind: 'action', label: 'HOW TO PLAY', color: 'cyan', sub: 'CONTROLS / GAMEPAD / TOUCH', desc: 'THE CONTROLS FOR YOUR LAYOUT, WITH ANY REMAPPED KEYS.', onSelect: () => this._openHowTo() },
          { kind: 'choice', label: 'TOUCH BUTTONS', options: [{ value: 'auto', label: 'AUTO' }, { value: 'on', label: 'ON' }, { value: 'off', label: 'OFF' }],
            desc: 'ON-SCREEN BUTTONS. AUTO SHOWS THEM ON TOUCH DEVICES.', get: () => st().touchOverlay || 'auto', set: (v) => this._set('touchOverlay', v) },
          { kind: 'choice', label: 'TILT TO STEER', options: [{ value: false, label: 'OFF' }, { value: true, label: 'ON' }],
            desc: 'STEER BY TILTING YOUR PHONE LIKE A WHEEL. YOUR BROWSER MAY ASK FOR MOTION ACCESS.', get: () => !!st().touchRotate90, set: (v) => this._set('touchRotate90', v) },
        ];
      }
      case 'access': return [
        { kind: 'choice', label: 'COLOR PALETTE', options: [{ value: 'default', label: 'NEON' }, { value: 'colorblind', label: 'COLOR-BLIND' }],
          desc: 'COLOR-BLIND SWAPS THE NEON COLORS FOR ONES THAT STAY APART FOR MOST EYES.', get: () => st().palette, set: (v) => this._set('palette', v) },
        { kind: 'slider', label: 'SHAKE INTENSITY', step: 0.25, desc: 'HOW MUCH THE CAMERA SHAKES ON CRASHES AND LANDINGS. 0% TURNS IT OFF.',
          get: () => (st().shakeIntensity ?? 100) / 100, set: (v) => this._set('shakeIntensity', Math.round(v * 100)) },
        { kind: 'choice', label: 'REDUCE MOTION', options: [{ value: 'auto', label: 'AUTO' }, { value: 'on', label: 'ON' }, { value: 'off', label: 'OFF' }],
          desc: 'CALMS MENU AND CAMERA MOTION. AUTO FOLLOWS YOUR SYSTEM SETTING.', get: () => st().reduceMotion || 'auto', set: (v) => this._set('reduceMotion', v) },
      ];
      case 'data': return this._dataItems();
      case 'dev': return this._devItems();
      default: return [];
    }
  }

  /** #636: SCREEN FX and FLASHES (VIDEO tab). Both only change how the game looks, never how it plays. */
  _cosmeticSlot() {
    const st = () => this._settings();
    return [
      { kind: 'choice', label: 'SCREEN FX', options: [{ value: 'auto', label: 'AUTO' }, { value: 'full', label: 'FULL' }, { value: 'reduced', label: 'REDUCED' }, { value: 'off', label: 'OFF' }],
        desc: () => ((st().effects || 'auto') === 'auto'
          ? `AUTO: FULL WITH A GRAPHICS CARD, REDUCED WITHOUT ONE. THIS DEVICE: ${softwareRenderer() ? 'REDUCED' : 'FULL'}.`
          : 'THE OLD-TV GLOW, DANGER AND SPEED EFFECTS. REDUCE MOTION LIMITS THIS TO REDUCED.'),
        get: () => st().effects || 'auto', set: (v) => this._set('effects', v) },
      { kind: 'choice', label: 'FLASHES', options: [{ value: 'on', label: 'ON' }, { value: 'reduced', label: 'REDUCED' }],
        desc: 'FULL-SCREEN FLASHES ON CRASHES AND BIG MOMENTS. REDUCED MAKES THEM SOFTER.',
        get: () => (st().flashes === 'reduced' ? 'reduced' : 'on'), set: (v) => this._set('flashes', v) },
    ];
  }

  _dataItems() {
    const st = () => this._settings();
    const reg = this.game.registry;
    const mem = reg.get(REG.PROGRESSION)?.store?.persistent === false || reg.get(REG.SAVE_STORE)?.persistent === false;
    return [
      { kind: 'static', disabled: true, heading: true, color: mem ? 'amber' : 'lime', label: mem ? 'NOT SAVING - STORAGE BLOCKED' : 'SAVING TO THIS BROWSER',
        desc: mem ? 'THIS BROWSER IS BLOCKING STORAGE (PRIVATE WINDOW?). PROGRESS WILL BE LOST WHEN YOU CLOSE THE TAB.' : '' },
      { kind: 'choice', label: 'ANALYTICS',
        get options() {
          const r = analyticsStatus().reason;
          if (r === 'gpc') return [{ value: 'locked', label: 'OFF (BROWSER PRIVACY SIGNAL)' }];
          if (r === 'no-key') return [{ value: 'locked', label: 'OFF' }];
          return onOff();
        },
        desc: () => {
          const r = analyticsStatus().reason;
          if (r === 'gpc') return 'YOUR BROWSER SENDS A GLOBAL PRIVACY CONTROL SIGNAL, SO ANALYTICS STAYS OFF.';
          if (r === 'no-key') return 'NOT ACTIVE IN THIS BUILD. NOTHING IS SENT.';
          return 'ANONYMOUS GAMEPLAY STATS, USED ONLY TO IMPROVE THE GAME AND FIX CRASHES. OFF STOPS IT AT ONCE.';
        },
        get: () => { const r = analyticsStatus().reason; return r === 'gpc' || r === 'no-key' ? 'locked' : st().telemetry !== 'off'; },
        set: (v) => { const r = analyticsStatus().reason; if (r !== 'gpc' && r !== 'no-key' && typeof v === 'boolean') this._set('telemetry', v ? 'on' : 'off'); } },
      ...(analyticsStatus().anonymousId ? [{ kind: 'action', label: 'ANALYTICS ID', color: 'cyan', sub: analyticsStatus().anonymousId.slice(0, 8).toUpperCase(),
        desc: 'YOUR RANDOM ANONYMOUS ID. SELECT TO COPY IT. SEND IT WITH A DELETION REQUEST.',
        onSelect: () => { copyText(analyticsStatus().anonymousId).then((ok) => this._flash(ok ? 'ANALYTICS ID COPIED' : 'COULD NOT COPY')).catch(() => {}); } }] : []),
      { kind: 'action', label: 'PRIVACY', color: 'cyan', sub: 'WHAT IS STORED / SENT', desc: 'WHAT THE GAME STORES ON THIS DEVICE AND WHAT ANONYMOUS ANALYTICS CONTAIN.', onSelect: () => this._openPrivacy() },
      { kind: 'action', label: 'EXPORT SAVE', color: 'lime', sub: 'DOWNLOAD FILE', desc: 'DOWNLOAD YOUR SETTINGS, PROFILE AND RUN HISTORY AS A FILE. GHOSTS ARE NOT INCLUDED.', onSelect: () => this._export() },
      { kind: 'action', label: 'IMPORT SAVE', color: 'lime', sub: 'PICK A FILE', desc: 'RESTORE A SAVE FILE MADE WITH EXPORT SAVE. YOUR CURRENT SAVE IS KEPT AS A BACKUP FIRST. YOU WILL BE ASKED TO CONFIRM.', onSelect: () => this._pickImport() },
      { kind: 'action', label: 'RESET SETTINGS', color: 'amber', sub: 'KEEPS YOUR PROGRESS', desc: 'PUT EVERY SETTING BACK TO ITS DEFAULT. YOUR PROFILE, RUNS AND GHOSTS ARE NOT TOUCHED.', onSelect: () => this._confirmReset() },
      { kind: 'action', label: 'DELETE ALL DATA', color: 'danger', sub: 'CANNOT BE UNDONE', subColor: 'danger', subAlpha: 0.9,
        desc: 'ERASE EVERYTHING THIS GAME STORED IN THIS BROWSER. YOU WILL BE ASKED TO CONFIRM.', onSelect: () => this._confirmDelete() },
    ];
  }

  _devItems() {
    const st = () => this._settings();
    const onTitle = this.scene.scene?.key === SCENES.TITLE;
    return [
      { kind: 'action', label: 'MUSIC LAB', color: 'lime', sub: 'REAL GAME ENGINE', desc: 'DEVELOPER TOOL: AUDITION AND TUNE THE MUSIC ENGINE.', onSelect: () => this._openLab() },
      { kind: 'choice', label: 'KODIAK PACKS', options: [{ value: 'same', label: 'SAME TYPE' }, { value: 'mixed', label: 'MIXED' }],
        desc: 'DEVELOPER SWITCH: KODIAK RIVALS COME IN PACKS OF ONE TYPE OR MIXED TYPES.', get: () => (st().kodiakPacks === 'mixed' ? 'mixed' : 'same'), set: (v) => this._set('kodiakPacks', v) },
      { kind: 'action', label: 'MUSEUM', color: 'amber', sub: onTitle ? 'BAD PHYSICS GALLERY' : 'OPEN FROM TITLE', disabled: !onTitle,
        desc: onTitle ? 'DEVELOPER TOOL: LEAVE THE GAME FOR THE MUSEUM OF BAD PHYSICS.' : 'THE MUSEUM LEAVES THE GAME, SO IT OPENS FROM THE TITLE SCREEN ONLY.',
        onSelect: () => { if (typeof window !== 'undefined') window.location.assign(MUSEUM_PATH); } },
    ];
  }

  // ---------------------------------------------------------------- sub-views

  _openSub(make) {
    if (this.sub || this.dialog) return;
    this.panel.setVisible(false);
    this.sub = make(() => {
      this.sub?.destroy();
      this.sub = null;
      this.panel.setVisible(true);
      this._showTab(this.tabIdx); // values may have changed in there
    });
  }

  _openHistory() { this._openSub((onClose) => new AttemptHistoryView(this.scene, this.theme, { onClose })); }
  _openHowTo() { this._openSub((onClose) => new HowToPlayView(this.scene, this.theme, { onClose })); }
  _openSound() { this._openSub((onClose) => new SoundManagerView(this.scene, this.theme, { onClose })); }
  _openRemap() { this._openSub((onClose) => new RemapView(this.scene, this.theme, { onClose })); }
  _openAbout() { this._openSub((onClose) => new AboutView(this.scene, this.theme, { onClose })); }
  _openPrivacy() { this._openSub((onClose) => new PrivacyView(this.scene, this.theme, { onClose })); }

  async _openLab() {
    if (this.sub || this._labLoading) return;
    this._labLoading = true;
    try {
      const { SoundLabView } = await import('./SoundLabView.js');
      if (!this.alive) return;
      this._openSub((onClose) => new SoundLabView(this.scene, this.theme, { onClose }));
    } catch (e) {
      console.warn('[music-lab] failed to load: ' + (e?.message || e));
      this._flash('COULDN\'T OPEN THE MUSIC LAB');
    } finally { this._labLoading = false; }
  }

  // ---------------------------------------------------------------- data actions

  _export() {
    const runs = this.game.registry.get(REG.SAVE_STORE)?.runs || [];
    const r = downloadExport({ runs, version: VERSION_TEXT.slice(1) });
    this._flash(r.ok ? 'SAVE EXPORTED - CHECK YOUR DOWNLOADS' : 'DOWNLOAD BLOCKED - PRESS AGAIN TO RETRY');
    return r.ok;
  }

  /** IMPORT SAVE: hidden native file input (same approach as the postcard opener), read as text locally, then confirm. */
  _pickImport() {
    if (typeof document === 'undefined' || this._importInput) return;
    const input = document.createElement('input');
    this._importInput = input;
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.setAttribute('data-bb-import-save', '1');
    const cleanup = () => { input.remove(); if (this._importInput === input) this._importInput = null; };
    input.addEventListener('cancel', cleanup, { once: true });
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      cleanup();
      if (!this.alive || !f) return;
      if (f.size > IMPORT_MAX_BYTES) { this._flash('THAT FILE IS TOO LARGE TO BE A SAVE'); return; }
      const rd = new FileReader();
      rd.onload = () => { if (this.alive) this._confirmImport(String(rd.result || '')); };
      rd.onerror = () => this._flash('COULD NOT READ THAT FILE');
      rd.readAsText(f);
    });
    document.body.appendChild(input);
    try { input.click(); } catch (e) { cleanup(); this._flash('COULD NOT OPEN FILE PICKER'); }
  }

  _confirmImport(text) {
    const parsed = parseExport(text);
    if (!parsed.ok) { this._flash(parsed.reason); return; }
    const sm = parsed.summary;
    const what = parsed.profile ? `LEVEL ${sm.level}, ${sm.bank} SHARDS, ` : '';
    const dropped = sm.droppedRuns ? ` (${sm.droppedRuns} DAMAGED RUNS SKIPPED)` : '';
    this._openDialog({
      title: 'IMPORT SAVE?', color: 'amber', focus: 1,
      body: `FILE HAS ${what}${sm.runs} RUNS${dropped}. IT REPLACES YOUR PROFILE AND SETTINGS AND ADDS ITS RUNS. YOUR CURRENT SAVE IS KEPT AS A BACKUP.`,
      buttons: [
        { label: 'IMPORT', color: 'lime', onPress: () => this._applyImport(parsed) },
        { label: 'CANCEL', color: 'cyan', onPress: () => this.dialog?.close() },
      ],
    });
  }

  async _applyImport(parsed) {
    this.dialog?.bodyText.setText('IMPORTING..');
    const res = await applyImport(parsed, { localStorage: window.localStorage, saveStore: this.game.registry.get(REG.SAVE_STORE) });
    if (!res.ok) { this.dialog?.close(); this._flash(res.reason || 'IMPORT FAILED'); return; }
    window.location.reload();
  }

  _openDialog(opts) {
    if (this.dialog || this.sub) return;
    this.dialog = new SettingsDialog(this.scene, this.theme, this.panel, { touch: this.touch, compact: this.compact, ...opts, onClose: () => { this.dialog = null; } });
  }

  _confirmReset() {
    this._openDialog({
      title: 'RESET SETTINGS?', color: 'amber', focus: 1,
      body: 'EVERY SETTING GOES BACK TO ITS DEFAULT. YOUR PROFILE, RUNS AND GHOSTS ARE NOT TOUCHED.',
      buttons: [
        { label: 'RESET', color: 'danger', onPress: () => { this.dialog?.destroy(); this.dialog = null; this._resetSettings(); } },
        { label: 'CANCEL', color: 'cyan', onPress: () => this.dialog?.close() },
      ],
    });
  }

  _resetSettings() {
    const d = defaultSettings();
    const keep = new Set(RESET_KEEPS);
    for (const k of Object.keys(d)) if (!keep.has(k)) this._set(k, d[k]);
    applyScaleMode(this.game, d.scaleMode);
    this._showTab(this.tabIdx);
    this._flash('SETTINGS RESET TO DEFAULTS');
  }

  _confirmDelete() {
    this._openDialog({
      title: 'DELETE ALL DATA?', color: 'danger', focus: 1,
      body: 'THIS ERASES YOUR PROFILE, RUNS, GHOSTS AND SETTINGS FROM THIS BROWSER FOR GOOD. EXPORT A COPY FIRST IF YOU MIGHT WANT IT BACK. HOLD THE RED BUTTON FOR 2 SECONDS TO DELETE.',
      buttons: [
        { label: 'EXPORT FIRST', color: 'lime', onPress: () => { const ok = this._export(); this.dialog?.bodyText.setText(ok ? 'SAVE EXPORTED.\nHOLD THE RED BUTTON FOR 2 SECONDS TO DELETE.' : 'DOWNLOAD BLOCKED.\nTRY AGAIN, OR HOLD THE RED BUTTON TO DELETE.'); } },
        { label: 'CANCEL', color: 'cyan', onPress: () => this.dialog?.close() },
        { label: 'HOLD TO DELETE', color: 'danger', holdMs: HOLD_MS, onPress: () => this._deleteAll() },
      ],
    });
  }

  async _deleteAll() {
    this.dialog?.bodyText.setText('DELETING..');
    try { this.game.registry.get(REG.SAVE_STORE)?._db?.close?.(); } catch { /* best effort */ }
    try {
      await deleteAllGameData({ win: window });
    } catch {
      this.dialog?.bodyText.setText('DELETE FAILED - STORAGE BLOCKED.\nHOLD THE RED BUTTON TO TRY AGAIN.');
      return;
    }
    window.location.reload();
  }

  // ---------------------------------------------------------------- input

  handleAction(action) {
    if (this.sub) return this.sub.handleAction(action);
    if (this.dialog) return this.dialog.handleAction(action);
    if (action === 'tabPrev') { this._gotoTab(this.tabIdx - 1); return true; }
    if (action === 'tabNext') { this._gotoTab(this.tabIdx + 1); return true; }
    if (action === 'cancel') { if (this.focusTabs) { this.focusTabs = false; this._paintTabs(); this._syncDesc(); } else this.close(); return true; }
    if (this.focusTabs) {
      if (action === 'left') this._gotoTab(this.tabIdx - 1);
      else if (action === 'right') this._gotoTab(this.tabIdx + 1);
      else if (action === 'down' || action === 'confirm') { this.focusTabs = false; this._paintTabs(); this._syncDesc(); }
      return true;
    }
    if (action === 'up' && this.menu.selected === this._firstSelectable()) {
      this.focusTabs = true;
      this._paintTabs();
      this._syncDesc();
      return true;
    }
    return this.menu.handleAction(action);
  }

  destroy() {
    this._rmOff?.();
    this._rmOff = null;
    const sm = this.scene.game?.scale;
    if (sm) {
      sm.off('enterfullscreen', this._fsRefresh);
      sm.off('leavefullscreen', this._fsRefresh);
      sm.off('fullscreenfailed', this._fsFail);
      sm.off('fullscreenunsupported', this._fsFail);
    }
    this.sub?.destroy(); this.sub = null;
    this.dialog?.destroy(); this.dialog = null;
    this.unbindTabs?.(); this.unbindRule?.();
    super.destroy();
  }
}
