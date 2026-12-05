/**
 * OWNER: input/audio/glitch engineer. DOM only (no Phaser import). Helper of VirtualPad.
 *
 * Classic touch uses document.elementFromPoint button hit tests. Trick Deck uses two large
 * floating-origin drag surfaces: left = aerodynamics; right = Hop on touch plus directional tricks.
 * Pointer capture, independent held actions, neutral return, diagonals and hysteresis avoid lost inputs. Pause/reset
 * top-centre (HUD owns the top corners); the rider sits in the upper-left/middle of the screen so thumbs never cover it.
 */
import { eventTimeOnClock, perfNow } from './PadDerive.js';

/** @typedef {{name:string, label:string, icon:string, color:string, grid:string, big?:boolean}} OverlayButton */

const SVG = (body) =>
  `<svg viewBox="0 0 24 24" width="62%" height="62%" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

/** @type {Object<string,string>} */
const ICONS = {
  back: SVG('<polygon points="16,5 6,12 16,19"/>'),
  fwd: SVG('<polygon points="8,5 18,12 8,19"/>'),
  up: SVG('<polyline points="5,15 12,8 19,15"/>'),
  down: SVG('<polyline points="5,9 12,16 19,9"/>'),
  tuck: SVG('<polygon points="4,8 12,17 20,8"/><line x1="6" y1="20" x2="18" y2="20"/>'),
  brake: SVG('<rect x="6" y="6" width="12" height="12"/>'),
  push: SVG('<polyline points="5,6 12,12 5,18"/><polyline points="12,6 19,12 12,18"/>'),
  hop: SVG('<polygon points="12,3 20,13 4,13"/><line x1="4" y1="19" x2="20" y2="19"/>'),
  heliL: SVG('<path d="M5 12a7 7 0 1 0 3-5.7"/><polyline points="4,3 8,7 3,8"/>'),
  heliR: SVG('<path d="M19 12a7 7 0 1 1-3-5.7"/><polyline points="20,3 16,7 21,8"/>'),
  air: SVG('<polyline points="5,15 12,7 19,15"/><line x1="5" y1="19" x2="19" y2="19"/>'),
  chute: SVG('<path d="M4 11a8 7 0 0 1 16 0z"/><line x1="4" y1="11" x2="12" y2="20"/><line x1="20" y1="11" x2="12" y2="20"/>'),
  corkscrew: SVG('<path d="M12 3 C22 3 23 19 12 20 C2 20 2 8 11 8 C17 8 16 16 12 16"/>'),
  divebomb: SVG('<path d="M12 3v16m-7-7 7 8 7-8"/>'),
  pause: SVG('<line x1="9" y1="6" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="18"/>'),
  reset: SVG('<path d="M5 12a7 7 0 1 0 2.2-5"/><polyline points="4,4 5,9 10,8"/>'),
};

/** Button layout. grid = "gridColumn / gridRow" within the cluster. */
const LEFT = [
  { name: 'brake', label: 'BRAKE', icon: 'brake', color: 'amber', grid: '1/1' },
  { name: 'tuck', label: 'TUCK', icon: 'tuck', color: 'lime', grid: '2/1' },
  { name: 'tiltBack', label: 'TILT BACK', icon: 'back', color: 'cyan', grid: '1/2', big: true },
  { name: 'tiltForward', label: 'TILT FWD', icon: 'fwd', color: 'cyan', grid: '2/2', big: true },
];
const RIGHT = [
  { name: 'heliLeft', label: 'SPIN CCW', icon: 'heliL', color: 'lime', grid: '1/1' },
  { name: 'airBrake', label: 'AIR BRAKE', icon: 'air', color: 'amber', grid: '2/1' },
  { name: 'heliRight', label: 'SPIN CW', icon: 'heliR', color: 'lime', grid: '3/1' },
  { name: 'push', label: 'PUSH', icon: 'push', color: 'cyan', grid: '1/2' },
  { name: 'hop', label: 'HOP', icon: 'hop', color: 'magenta', grid: '2/2', big: true },
  { name: 'parachute', label: 'CHUTE', icon: 'chute', color: 'amber', grid: '3/2' },
];
const TOP = [
  { name: 'reset', label: 'RESET', icon: 'reset', color: 'amber', grid: '1/1' },
  { name: 'pause', label: 'PAUSE', icon: 'pause', color: 'cyan', grid: '2/1' },
];

/** Classic remains intact. Trick Deck mirrors the keyboard's physical left/right split.
 * Left thumb: WASD aerodynamics. Right thumb: arrow-key tricks, with Hop centered. */
const TRICK_LEFT = [
  { name: 'parachute', label: 'CHUTE', icon: 'chute', color: 'amber', grid: '2/1' },
  { name: 'airBrake', label: 'AIR/GND BRAKE', icon: 'air', color: 'amber', grid: '1/2' },
  { name: 'divebomb', label: 'DIVEBOMB', icon: 'divebomb', color: 'magenta', grid: '2/3' },
  { name: 'tuck', label: 'TUCK', icon: 'tuck', color: 'lime', grid: '3/2' },
];
const TRICK_RIGHT = [
  { name: 'tiltForward', label: 'TILT FWD', icon: 'up', color: 'cyan', grid: '2/1' },
  { name: 'corkscrew', label: 'CORKSCREW', icon: 'corkscrew', color: 'lime', grid: '1/2' },
  { name: 'tiltBack', label: 'TILT BACK', icon: 'down', color: 'cyan', grid: '2/3' },
  { name: 'heliRight', label: 'SPIN', icon: 'heliR', color: 'lime', grid: '3/2' },
  { name: 'hop', label: 'HOP', icon: 'hop', color: 'magenta', grid: '2/2', big: true },
];
export const TOUCH_CLUSTERS = Object.freeze({ LEFT, RIGHT, TOP });
export const TOUCH_TRICK_CLUSTERS = Object.freeze({ LEFT: TRICK_LEFT, RIGHT: TRICK_RIGHT, TOP });
export const touchClustersFor = (layout) => layout === 'classic' ? TOUCH_CLUSTERS : TOUCH_TRICK_CLUSTERS;

const DEFAULT_COLORS = { cyan: '#00f0ff', magenta: '#ff2bd6', lime: '#9dff3a', amber: '#ffb000' };
const THUMB_DIRECTIONS = Object.freeze({
  left: Object.freeze({ up: 'parachute', down: 'divebomb', left: 'airBrake', right: 'tuck' }),
  right: Object.freeze({ up: 'tiltForward', down: 'tiltBack', left: 'corkscrew', right: 'heliRight' }),
});
// A floating origin starts at the actual contact, not a fixed corner button.
// Axis hysteresis keeps an aim near the neutral threshold from flickering.
const thumbAxis = (delta, old, enter) => {
  const exit = enter * 0.6;
  if (old === 1 && delta > exit) return 1;
  if (old === -1 && delta < -exit) return -1;
  return delta > enter ? 1 : delta < -enter ? -1 : 0;
};


export class TouchOverlay {
  /**
   * @param {{setButton:(name:string, down:boolean, source:string, timeStamp?:number|null)=>void}} pad
   */
  constructor(pad) {
    this.pad = pad;
    /** Clock shared by PointerEvent.timeStamp and Phaser's rAF time (issue #115; overridable in tests). */
    this.now = perfNow;
    this.controlLayout = 'classic';
    /** @type {HTMLElement|null} */
    this.root = null;
    this.colors = { ...DEFAULT_COLORS };
    /** pointerId -> button name currently held by that finger. @type {Map<number,string>} */
    this.pointers = new Map();
    /** PointerId -> floating thumb contact, separate from Classic button assignments. */
    this.thumbPointers = new Map();
    /** @type {Map<string,number>} button name -> number of fingers on it */
    this.counts = new Map();
    this.mode = 'auto';
    this.contextVisible = false;
    this.touchSeen = false;
    this._handlers = [];
  }

  /** @returns {boolean} true on devices that look touch-capable. */
  static detectTouch() {
    if (typeof window === 'undefined') return false;
    try {
      if ('ontouchstart' in window) return true;
      if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
    } catch (e) { /* ignore */ }
    return false;
  }

  /** Release old pointers before rebuilding the physical left/right thumb clusters. */
  setControlLayout(layout) {
    const mode = layout === 'classic' ? 'classic' : 'trickDeck';
    if (this.controlLayout === mode) return;
    this.releaseAll();
    this.controlLayout = mode;
    if (!this.root) return;
    for (const el of this.root.querySelectorAll('.bb-cl, .bb-thumb')) el.remove();
    this._buildClusters(this.root);
  }

  /** @param {Object<string,string>} colors css colours keyed cyan/magenta/lime/amber. */
  setColors(colors) {
    this.colors = { ...DEFAULT_COLORS, ...(colors || {}) };
    if (this.root) {
      for (const k of Object.keys(DEFAULT_COLORS)) this.root.style.setProperty(`--bb-${k}`, this.colors[k]);
    }
  }

  /**
   * @param {HTMLElement} parent
   * @param {'auto'|'on'|'off'} mode
   */
  mount(parent, mode) {
    this.mode = mode || 'auto';
    if (typeof document === 'undefined') return;
    if (!this.root) this._build(parent || document.body);
    else if (parent && this.root.parentElement !== parent) parent.appendChild(this.root);
    this._listenFirstTouch();
    this._refresh();
  }

  /** @param {boolean} visible shown only while a run is in progress (set by InputRouter). */
  setContextVisible(visible) {
    this.contextVisible = !!visible;
    this._refresh();
  }

  /** @returns {boolean} */
  isVisible() {
    return !!this.root && this.root.style.display !== 'none';
  }

  _wantVisible() {
    if (this.mode === 'off') return false;
    if (!this.contextVisible) return false;
    if (this.mode === 'on') return true;
    return this.touchSeen || TouchOverlay.detectTouch();
  }

  _refresh() {
    if (!this.root) return;
    const show = this._wantVisible();
    this.root.style.display = show ? 'block' : 'none';
    if (!show) this.releaseAll();
  }

  _listenFirstTouch() {
    if (this._firstTouchBound || typeof window === 'undefined') return;
    this._firstTouchBound = true;
    const onTouch = (e) => {
      if (e.pointerType && e.pointerType !== 'touch') return;
      this.touchSeen = true;
      this._refresh();
    };
    window.addEventListener('pointerdown', onTouch, true);
    this._handlers.push([window, 'pointerdown', onTouch, true]);
  }

  /** Build the active physical cluster from the same action inventory the legend reads. */
  _buildClusters(root) {
    const clusters = touchClustersFor(this.controlLayout);
    const colsLeft = this.controlLayout === 'classic' ? 2 : 3;
    const mkCluster = (pos, cols, items) => {
      const c = document.createElement('div');
      c.className = 'bb-cl';
      c.style.cssText = `${pos};grid-template-columns:repeat(${cols},auto);align-items:end;justify-items:center`;
      for (const b of items) {
        const el = document.createElement('div');
        el.className = 'bb-btn' + (b.big ? ' bb-big' : '');
        el.dataset.btn = b.name;
        el.dataset.baseBtn = b.name;
        el.dataset.baseLabel = b.label;
        el.dataset.baseIcon = b.icon;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', b.label);
        el.style.color = `var(--bb-${b.color})`;
        const [col, row] = b.grid.split('/');
        el.style.gridColumn = col;
        el.style.gridRow = row;
        el.innerHTML = ICONS[b.icon];
        c.appendChild(el);
      }
      root.appendChild(c);
    };
    if (this.controlLayout === 'classic') {
      mkCluster('left:max(2vmin,env(safe-area-inset-left));bottom:max(2vmin,env(safe-area-inset-bottom))', colsLeft, clusters.LEFT);
      mkCluster('right:max(2vmin,env(safe-area-inset-right));bottom:max(2vmin,env(safe-area-inset-bottom))', 3, clusters.RIGHT);
    } else {
      // Hit areas are deliberately much larger than any individual trick/action button.
      // The center visual floats to the actual landing point of the corresponding thumb.
      for (const side of ['left', 'right']) {
        const el = document.createElement('div');
        el.className = 'bb-thumb bb-thumb-' + side;
        el.dataset.zone = side;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', side === 'left' ? 'Aerodynamics: drag for chute, brake, divebomb or tuck'
          : 'Hop: touch and hold; drag for frontflip, backflip, corkscrew or helicopter');
        el.style.cssText = `${side}:max(2vmin,env(safe-area-inset-${side}));bottom:max(2vmin,env(safe-area-inset-bottom))`;
        const keys = side === 'left' ? ['CHUTE', 'BRAKE', 'DIVE', 'TUCK'] : ['FRONT', 'CORK', 'BACK', 'HELI'];
        el.innerHTML = `<span class="bb-thumb-guide bb-guide-up">${keys[0]}</span>
          <span class="bb-thumb-guide bb-guide-left">${keys[1]}</span>
          <span class="bb-thumb-guide bb-guide-down">${keys[2]}</span>
          <span class="bb-thumb-guide bb-guide-right">${keys[3]}</span>
          <span class="bb-thumb-label">${side === 'right' ? 'TOUCH<br>TO HOP' : 'AERO'}</span>
          <span class="bb-thumb-origin"><span class="bb-thumb-nub"></span></span>`;
        root.appendChild(el);
      }
    }
    mkCluster('left:50%;transform:translateX(-50%);top:max(1.5vmin,env(safe-area-inset-top))', 2, clusters.TOP); // centre: HUD owns both top corners
  }

  /** @param {HTMLElement} parent */
  _build(parent) {
    const root = document.createElement('div');
    root.className = 'bb-touch-overlay';
    root.setAttribute('aria-hidden', 'true');
    root.style.cssText =
      'position:fixed;inset:0;z-index:20;display:none;pointer-events:none;touch-action:none;' +
      'user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;--u:clamp(40px,13vmin,76px);';
    for (const k of Object.keys(DEFAULT_COLORS)) root.style.setProperty(`--bb-${k}`, this.colors[k]);
    const style = document.createElement('style');
    style.textContent = `
      .bb-touch-overlay .bb-cl{position:absolute;display:grid;gap:calc(var(--u)*0.12);pointer-events:none}
      .bb-touch-overlay .bb-btn{pointer-events:auto;touch-action:none;box-sizing:border-box;display:flex;
        align-items:center;justify-content:center;width:calc(var(--u)*1.1);height:calc(var(--u)*1.1);
        border:2px solid currentColor;border-radius:22%;background:rgba(5,6,15,0.28);opacity:0.5;
        filter:drop-shadow(0 0 4px currentColor);font:700 9px monospace;transition:opacity 60ms,background 60ms}
      .bb-touch-overlay .bb-btn.bb-big{width:calc(var(--u)*1.45);height:calc(var(--u)*1.45)}
      .bb-touch-overlay .bb-btn.bb-on{opacity:1;background:rgba(255,255,255,0.22)}
      .bb-touch-overlay .bb-btn svg{pointer-events:none}
      .bb-touch-overlay .bb-thumb{position:absolute;box-sizing:border-box;width:clamp(112px,32vmin,196px);
        height:clamp(112px,32vmin,196px);border-radius:50%;border:2px solid var(--bb-cyan);
        background:rgba(8,32,42,0.28);opacity:0.73;pointer-events:auto;touch-action:none}
      .bb-touch-overlay .bb-thumb-right{border-color:var(--bb-magenta);background:rgba(45,10,44,0.27)}
      .bb-touch-overlay .bb-thumb-guide,.bb-touch-overlay .bb-thumb-label{position:absolute;pointer-events:none;
        font:700 clamp(8px,2.3vmin,12px) monospace;color:var(--bb-cyan);text-shadow:0 0 5px #001}
      .bb-touch-overlay .bb-thumb-right .bb-thumb-guide,.bb-touch-overlay .bb-thumb-right .bb-thumb-label{color:var(--bb-magenta)}
      .bb-touch-overlay .bb-guide-up{top:7%;left:50%;transform:translateX(-50%)}
      .bb-touch-overlay .bb-guide-down{bottom:7%;left:50%;transform:translateX(-50%)}
      .bb-touch-overlay .bb-guide-left{left:4%;top:50%;transform:translateY(-50%)}
      .bb-touch-overlay .bb-guide-right{right:4%;top:50%;transform:translateY(-50%)}
      .bb-touch-overlay .bb-thumb-label{top:50%;left:50%;transform:translate(-50%,-50%);
        font-size:clamp(7px,1.9vmin,10px);white-space:nowrap;text-align:center;line-height:1.15;opacity:0.8}
      .bb-touch-overlay .bb-thumb-origin{position:absolute;display:none;pointer-events:none;
        width:38px;height:38px;border-radius:50%;border:2px solid currentColor;
        left:50%;top:50%;transform:translate(-50%,-50%);color:var(--bb-cyan)}
      .bb-touch-overlay .bb-thumb-right .bb-thumb-origin{color:var(--bb-magenta)}
      .bb-touch-overlay .bb-thumb-active{opacity:1}
      .bb-touch-overlay .bb-thumb-active .bb-thumb-origin{display:block}
      .bb-touch-overlay .bb-thumb-nub{position:absolute;left:50%;top:50%;width:12px;height:12px;
        transform:translate(-50%,-50%);border-radius:50%;background:currentColor}
      `;
    root.appendChild(style);
    this._buildClusters(root);

    const on = (type, fn) => {
      root.addEventListener(type, fn, { passive: false });
      this._handlers.push([root, type, fn, { passive: false }]);
    };
    on('pointerdown', (e) => this._onDown(e));
    on('pointermove', (e) => this._onMove(e));
    on('pointerup', (e) => this._onUp(e));
    on('pointercancel', (e) => this._onUp(e));
    // capture lost without a pointerup (element hidden/removed, OS gesture): release that finger
    on('lostpointercapture', (e) => this._onUp(e));
    on('contextmenu', (e) => e.preventDefault());
    this.root = root;
    parent.appendChild(root);
  }

  /** @param {PointerEvent} e @returns {string|null} */
  _hit(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const b = el && el.closest ? el.closest('[data-btn]') : null;
    return b ? b.dataset.btn : null;
  }

  /** @param {Event} e @returns {number|null} event time on the rAF clock, or null (issue #115). */
  _time(e) {
    return eventTimeOnClock(e && e.timeStamp, this.now());
  }

  _press(name, t = null) {
    const n = (this.counts.get(name) || 0) + 1;
    this.counts.set(name, n);
    if (n === 1) {
      this.pad.setButton(name, true, 'touch', t);
      this._paint(name, true);
    }
  }

  _release(name, t = null) {
    const n = (this.counts.get(name) || 0) - 1;
    if (n <= 0) {
      this.counts.delete(name);
      this.pad.setButton(name, false, 'touch', t);
      this._paint(name, false);
    } else this.counts.set(name, n);
  }

  _paint(name, on) {
    if (!this.root) return;
    const el = this.root.querySelector(`[data-btn="${name}"]`);
    if (el) el.classList.toggle('bb-on', on);
  }

  _assign(id, name, t = null) {
    const prev = this.pointers.get(id);
    if (prev === name) return;
    if (prev) this._release(prev, t);
    if (name) {
      this.pointers.set(id, name);
      this._press(name, t);
    } else this.pointers.delete(id);
  }

  _thumbDirections(pointer) {
    const directions = THUMB_DIRECTIONS[pointer.side];
    return [
      pointer.yAxis < 0 && directions.up,
      pointer.yAxis > 0 && directions.down,
      pointer.xAxis < 0 && directions.left,
      pointer.xAxis > 0 && directions.right,
    ].filter(Boolean);
  }

  _thumbVisual(pointer, e) {
    const zone = pointer.element;
    const origin = zone.querySelector('.bb-thumb-origin');
    const nub = zone.querySelector('.bb-thumb-nub');
    if (!origin || !nub) return;
    const r = zone.getBoundingClientRect();
    origin.style.left = (pointer.x - r.left) + 'px';
    origin.style.top = (pointer.y - r.top) + 'px';
    const limit = Math.min(29, r.width * 0.24);
    const dx = Math.max(-limit, Math.min(limit, e.clientX - pointer.x));
    const dy = Math.max(-limit, Math.min(limit, e.clientY - pointer.y));
    nub.style.left = (19 + dx) + 'px';
    nub.style.top = (19 + dy) + 'px';
  }

  _thumbMove(e) {
    const pointer = this.thumbPointers.get(e.pointerId);
    if (!pointer) return;
    const enter = Math.max(16, Math.min(28, pointer.element.getBoundingClientRect().width * 0.15));
    const before = this._thumbDirections(pointer);
    pointer.xAxis = thumbAxis(e.clientX - pointer.x, pointer.xAxis, enter);
    pointer.yAxis = thumbAxis(e.clientY - pointer.y, pointer.yAxis, enter);
    const after = this._thumbDirections(pointer);
    const t = this._time(e);
    for (const name of before) if (!after.includes(name)) this._release(name, t);
    for (const name of after) if (!before.includes(name)) this._press(name, t);
    this._thumbVisual(pointer, e);
  }

  _thumbRelease(id, time = null) {
    const pointer = this.thumbPointers.get(id);
    if (!pointer) return;
    for (const name of this._thumbDirections(pointer)) this._release(name, time);
    if (pointer.side === 'right') this._release('hop', time);
    pointer.element.classList.remove('bb-thumb-active');
    this.thumbPointers.delete(id);
  }

  _onDown(e) {
    e.preventDefault();
    if (this.onGesture) this.onGesture(e);
    if (this.controlLayout !== 'classic') {
      const el = e.target.closest && e.target.closest('[data-zone]');
      if (!el) {
        // System controls (Pause/Reset) remain real buttons while Trick Deck zones are active.
        this._assign(e.pointerId, this._hit(e), this._time(e));
        try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        return;
      }
      if (!this.isVisible() || !Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
      // One contact per side: a stray second finger must not generate a second Hop.
      if ([...this.thumbPointers.values()].some(x => x.side === el.dataset.zone)) return;
      const pointer = { side: el.dataset.zone, element: el, x: e.clientX, y: e.clientY, xAxis: 0, yAxis: 0 };
      this.thumbPointers.set(e.pointerId, pointer);
      try { el.setPointerCapture && el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      el.classList.add('bb-thumb-active');
      if (pointer.side === 'right') this._press('hop', this._time(e));
      this._thumbVisual(pointer, e);
      return;
    }
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this._assign(e.pointerId, this._hit(e), this._time(e));
  }

  _onMove(e) {
    if (this.thumbPointers.has(e.pointerId)) {
      e.preventDefault();
      this._thumbMove(e);
      return;
    }
    if (!this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    this._assign(e.pointerId, this._hit(e), this._time(e));
  }

  _onUp(e) {
    e.preventDefault();
    this._thumbRelease(e.pointerId, this._time(e));
    this._assign(e.pointerId, null, this._time(e));
  }

  /** Release every held button (hidden, blur, destroy). */
  releaseAll() {
    for (const id of [...this.thumbPointers.keys()]) this._thumbRelease(id);
    for (const id of [...this.pointers.keys()]) this._assign(id, null);
  }

  destroy() {
    this.releaseAll();
    for (const [t, type, fn, opt] of this._handlers) t.removeEventListener(type, fn, opt);
    this._handlers = [];
    this._firstTouchBound = false;
    if (this.root && this.root.parentElement) this.root.parentElement.removeChild(this.root);
    this.root = null;
  }
}
