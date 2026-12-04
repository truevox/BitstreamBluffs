/**
 * Crash guard: the DOM safety net that is independent of Phaser, WebGL and the game's own UI.
 *
 * Everything here works before the game exists (boot failures, WebGL unavailable) and after the Phaser loop
 * has died (an exception thrown inside a scene update stops requestAnimationFrame for good). It draws a
 * plain DOM overlay in the game's palette (src/data/palettes.json) with a monospace pixel look, ALL CAPS and
 * ASCII only, with RELOAD and COPY REPORT, usable by keyboard (Enter = reload, C = copy), gamepad (A = reload,
 * X = copy) and pointer/touch.
 *
 * Policy (what counts as fatal) lives in createCrashGuard(); the pure helpers are exported for tests.
 */
import palettes from '../data/palettes.json';
import { trackError } from '../systems/analytics/Analytics.js';

const SETTINGS_KEY = 'bb.settings';
const OVERLAY_ID = 'bb-crash-overlay';
const TOAST_ID = 'bb-crash-toast';

/**
 * Palette (hex strings) for DOM screens: the player's palette choice when readable, else default.
 * @param {{localStorage?:Storage}} [win]
 * @returns {Object<string,string>}
 */
export function bootPalette(win) {
  let name = 'default';
  try {
    const raw = (win || globalThis).localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.palette === 'colorblind') name = 'colorblind';
  } catch (e) { /* storage blocked or corrupt: default palette */ }
  return palettes[name] || palettes.default;
}

/** Upper-case and strip everything but printable ASCII (the pixel look has no other glyphs). */
export function asciiCaps(text) {
  return String(text == null ? '' : text)
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-').replace(/…/g, '...')
    .toUpperCase()
    .replace(/[^\x20-\x7e\n]/g, '?');
}

/** @returns {string} a one-line summary of anything thrown (Error, string, event, object). */
export function describeError(err) {
  if (err == null) return 'UNKNOWN ERROR';
  if (typeof err === 'string') return err;
  if (err.message) return `${err.name && err.name !== 'Error' ? err.name + ': ' : ''}${err.message}`;
  try { return String(err); } catch (e) { return 'UNKNOWN ERROR'; }
}

/**
 * The plain-text report the COPY REPORT button puts on the clipboard.
 * @param {{version?:string, userAgent?:string, error?:*, scene?:string, kind?:string, extra?:string[], now?:Date}} o
 */
export function buildReport(o = {}) {
  const err = o.error;
  const lines = [
    'BITSTREAM BLUFFS CRASH REPORT',
    `KIND: ${o.kind || 'fatal'}`,
    `VERSION: ${o.version || 'unknown'}`,
    `TIME: ${(o.now || new Date()).toISOString()}`,
    `SCENE: ${o.scene || 'unknown'}`,
    `USER AGENT: ${o.userAgent || 'unknown'}`,
    `ERROR: ${describeError(err)}`,
  ];
  if (err && err.stack) lines.push('STACK:', String(err.stack).split('\n').slice(0, 12).join('\n'));
  if (o.extra && o.extra.length) lines.push(...o.extra);
  return lines.join('\n');
}

/**
 * Sliding-window counter used to decide whether a stream of survivable errors has become a failure.
 * @param {number} limit @param {number} windowMs
 */
export function createBurstCounter(limit, windowMs) {
  /** @type {number[]} */
  let stamps = [];
  return {
    /** @returns {boolean} true when this hit makes `limit` hits inside the window */
    hit(now) {
      stamps = stamps.filter((t) => now - t <= windowMs);
      stamps.push(now);
      return stamps.length >= limit;
    },
    get count() { return stamps.length; },
  };
}

function styleSheet(p) {
  return `
#${OVERLAY_ID}{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;
 background:${p.bg};color:${p.text};font:700 14px/1.5 "Courier New",Courier,monospace;letter-spacing:1px;
 text-transform:uppercase;image-rendering:pixelated;padding:16px;box-sizing:border-box;overflow:auto}
#${OVERLAY_ID} .bb-panel{width:100%;max-width:560px;background:${p.bgAlt};border:4px solid var(--bb-accent);
 box-shadow:8px 8px 0 #000;padding:20px 24px;box-sizing:border-box}
#${OVERLAY_ID} h1{margin:0 0 12px;font:inherit;font-size:22px;letter-spacing:3px;color:var(--bb-accent)}
#${OVERLAY_ID} p,#${OVERLAY_ID} li{margin:0 0 10px;font-size:14px}
#${OVERLAY_ID} ul{margin:0 0 14px;padding:0 0 0 18px}
#${OVERLAY_ID} .bb-detail{display:block;margin:0 0 14px;padding:8px 10px;border:2px solid ${p.cyan};
 color:${p.cyan};background:${p.bg};font-size:12px;word-break:break-word;max-height:84px;overflow:hidden}
#${OVERLAY_ID} .bb-row{display:flex;gap:12px;flex-wrap:wrap;margin-top:6px}
#${OVERLAY_ID} button{font:inherit;font-size:14px;letter-spacing:2px;text-transform:uppercase;cursor:pointer;
 color:${p.bg};background:var(--bb-accent);border:0;padding:10px 18px;min-height:44px;box-shadow:4px 4px 0 #000;
 touch-action:manipulation}
#${OVERLAY_ID} button.bb-alt{background:${p.bg};color:${p.cyan};border:2px solid ${p.cyan}}
#${OVERLAY_ID} button:focus-visible{outline:3px solid ${p.text};outline-offset:3px}
#${OVERLAY_ID} button:active{transform:translate(2px,2px);box-shadow:2px 2px 0 #000}
#${OVERLAY_ID} .bb-hint{margin:14px 0 0;font-size:11px;opacity:.75}
#${TOAST_ID}{position:fixed;z-index:2147483646;left:8px;bottom:8px;max-width:calc(100vw - 16px);padding:6px 10px;
 background:${p.bgAlt};color:${p.amber};border:2px solid ${p.amber};font:700 11px/1.4 "Courier New",monospace;
 letter-spacing:1px;text-transform:uppercase;pointer-events:none;box-shadow:3px 3px 0 #000}
`;
}

function copyText(win, text) {
  const doc = win.document;
  const fallback = () => {
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand && doc.execCommand('copy');
      ta.remove();
      return Promise.resolve(!!ok);
    } catch (e) { return Promise.resolve(false); }
  };
  try {
    if (win.navigator.clipboard && win.navigator.clipboard.writeText) {
      return win.navigator.clipboard.writeText(text).then(() => true, fallback);
    }
  } catch (e) { /* fall through */ }
  return fallback();
}

/**
 * Show a blocking, full-screen DOM panel. Replaces any panel already showing.
 * @param {{title:string, message:string, detail?:string, tips?:string[], accent?:'danger'|'amber'|'cyan',
 *   reloadLabel?:string, report?:string, canReload?:boolean, onReload?:function():void, hint?:string}} o
 * @param {Window} [win]
 * @returns {{close():void, el:HTMLElement}}
 */
export function showScreen(o, win = window) {
  const doc = win.document;
  const p = bootPalette(win);
  const old = doc.getElementById(OVERLAY_ID);
  if (old) old.remove();
  const splash = doc.getElementById('bb-splash');
  if (splash) splash.remove();
  const accent = p[o.accent || 'danger'];

  const el = doc.createElement('div');
  el.id = OVERLAY_ID;
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', `${OVERLAY_ID}-t`);
  el.style.setProperty('--bb-accent', accent);
  const style = doc.createElement('style');
  style.textContent = styleSheet(p);
  el.appendChild(style);

  const panel = doc.createElement('div');
  panel.className = 'bb-panel';
  const h1 = doc.createElement('h1');
  h1.id = `${OVERLAY_ID}-t`;
  h1.textContent = asciiCaps(o.title);
  panel.appendChild(h1);
  const msg = doc.createElement('p');
  msg.textContent = asciiCaps(o.message);
  panel.appendChild(msg);
  if (o.tips && o.tips.length) {
    const ul = doc.createElement('ul');
    for (const t of o.tips) { const li = doc.createElement('li'); li.textContent = asciiCaps(t); ul.appendChild(li); }
    panel.appendChild(ul);
  }
  if (o.detail) {
    const d = doc.createElement('code');
    d.className = 'bb-detail';
    d.textContent = asciiCaps(o.detail).slice(0, 220);
    panel.appendChild(d);
  }
  const row = doc.createElement('div');
  row.className = 'bb-row';
  const reload = () => { if (o.onReload) o.onReload(); else win.location.reload(); };
  let reloadBtn = null;
  let copyBtn = null;
  if (o.canReload !== false) {
    reloadBtn = doc.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.textContent = asciiCaps(o.reloadLabel || 'RELOAD');
    reloadBtn.addEventListener('click', reload);
    row.appendChild(reloadBtn);
  }
  let copyHandler = null;
  if (o.report) {
    copyBtn = doc.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'bb-alt';
    copyBtn.textContent = 'COPY REPORT';
    copyHandler = () => copyText(win, o.report).then((ok) => { copyBtn.textContent = ok ? 'COPIED' : 'COPY FAILED'; });
    copyBtn.addEventListener('click', copyHandler);
    row.appendChild(copyBtn);
  }
  panel.appendChild(row);
  if (o.hint !== '') {
    const hint = doc.createElement('p');
    hint.className = 'bb-hint';
    hint.textContent = asciiCaps(o.hint || `${reloadBtn ? 'ENTER OR A = RELOAD' : ''}${reloadBtn && copyBtn ? '  /  ' : ''}${copyBtn ? 'C OR X = COPY REPORT' : ''}`);
    panel.appendChild(hint);
  }
  el.appendChild(panel);

  // The overlay owns the keyboard: nothing may reach the (possibly dead) game underneath.
  const onKey = (e) => {
    if (!el.isConnected) return;
    if ((e.key === 'Enter' || e.key === ' ') && reloadBtn && e.target === doc.body) { e.preventDefault(); reload(); }
    else if ((e.key === 'c' || e.key === 'C') && copyHandler && !e.ctrlKey && !e.metaKey) { e.preventDefault(); copyHandler(); }
    e.stopPropagation();
  };
  doc.addEventListener('keydown', onKey, true);
  for (const t of ['keyup', 'pointerdown', 'pointerup', 'touchstart']) el.addEventListener(t, (e) => e.stopPropagation());

  // Gamepad: A (0) reload, X (2) copy. Edge-triggered poll; rAF may be dead, so use an interval.
  let prev = [false, false];
  const pad = win.setInterval(() => {
    let pads = [];
    try { pads = win.navigator.getGamepads ? Array.from(win.navigator.getGamepads()) : []; } catch (e) { return; }
    const gp = pads.find((g) => g && g.connected);
    const a = !!(gp && gp.buttons[0] && gp.buttons[0].pressed);
    const x = !!(gp && gp.buttons[2] && gp.buttons[2].pressed);
    if (a && !prev[0] && reloadBtn) reload();
    if (x && !prev[1] && copyHandler) copyHandler();
    prev = [a, x];
  }, 100);

  doc.body.appendChild(el);
  try { (reloadBtn || copyBtn || el).focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  return {
    el,
    close() {
      win.clearInterval(pad);
      doc.removeEventListener('keydown', onKey, true);
      el.remove();
    },
  };
}

/** Small non-blocking toast (bottom-left); replaces the previous one. */
export function showToast(text, win = window, ms = 4000) {
  const doc = win.document;
  const p = bootPalette(win);
  let t = doc.getElementById(TOAST_ID);
  if (!t) {
    t = doc.createElement('div');
    t.id = TOAST_ID;
    t.setAttribute('role', 'status');
    const style = doc.createElement('style');
    style.textContent = styleSheet(p);
    t.appendChild(style);
    t.appendChild(doc.createElement('span'));
    doc.body.appendChild(t);
  }
  t.lastChild.textContent = asciiCaps(text);
  win.clearTimeout(t._bbTimer);
  t._bbTimer = win.setTimeout(() => t.remove(), ms);
}

/**
 * Install the global handlers. Call BEFORE creating the Phaser game; call attachGame(game) after.
 * @param {{version?:string, win?:Window, loopCheckMs?:number}} [opts]
 */
export function createCrashGuard(opts = {}) {
  const win = opts.win || window;
  const loopCheckMs = opts.loopCheckMs || 700;
  let game = null;
  let screen = null;
  let fatalShown = false;
  const bursts = createBurstCounter(6, 10000);
  const stats = { errors: 0, rejections: 0 };
  const log = [];

  const currentScene = () => {
    try {
      const act = game && game.scene && game.scene.getScenes(true).map((s) => s.scene.key);
      return act && act.length ? act.join('+') : 'none';
    } catch (e) { return 'unknown'; }
  };
  const report = (error, kind) => buildReport({
    version: opts.version, userAgent: win.navigator && win.navigator.userAgent, error, scene: currentScene(), kind,
    extra: [`NON-FATAL ERRORS: ${stats.errors}`, `UNHANDLED REJECTIONS: ${stats.rejections}`, ...log.slice(-3)],
  });

  /** Show the crash screen (once). `error` may be anything thrown. */
  function fatal(error, o = {}) {
    if (fatalShown && !o.force) return;
    fatalShown = true;
    try { if (game && game.loop) game.loop.sleep(); } catch (e) { /* loop may already be dead */ }
    screen = showScreen({
      title: o.title || 'GAME CRASHED',
      message: o.message || 'SOMETHING WENT WRONG AND THE GAME STOPPED. YOUR SAVED PROGRESS IS SAFE. RELOAD TO KEEP PLAYING.',
      detail: describeError(error),
      report: report(error, o.kind || 'fatal'),
    }, win);
    try { console.error('[BitstreamBluffs] fatal', error); } catch (e) { /* ignore */ }
  }

  function loopAlive(frameBefore) {
    try { return !game || !game.loop || game.loop.frame !== frameBefore; } catch (e) { return true; }
  }

  function onError(ev) {
    const err = ev && (ev.error || ev.message);
    const msg = describeError(err);
    // Browser noise that is never ours to act on.
    if (/ResizeObserver loop/i.test(msg) || (ev && ev.target && ev.target !== win && ev.target.tagName)) return;
    // Cross-origin "Script error." carries no information and no stack: log only.
    if (!ev.error && /^script error/i.test(msg)) { stats.errors++; return; }
    stats.errors++;
    trackError(err);
    log.push(`ERR ${msg.slice(0, 160)}`);
    if (fatalShown) return;
    // Before the game object exists an uncaught error means the boot is dead.
    if (!game) { fatal(err, { title: 'BOOT FAILED', kind: 'boot' }); return; }
    if (bursts.hit(Date.now())) { fatal(err); return; }
    // A throw inside the rAF callback ends Phaser's loop. If the frame counter stops moving, it is fatal.
    let before;
    try { before = game.loop ? game.loop.frame : 0; } catch (e) { before = 0; }
    win.setTimeout(() => {
      if (fatalShown || (win.document && win.document.hidden)) return;
      if (!loopAlive(before)) fatal(err);
      else showToast('A SMALL ERROR WAS LOGGED. THE GAME IS STILL RUNNING.', win);
    }, loopCheckMs);
  }

  function onRejection(ev) {
    stats.rejections++;
    const msg = describeError(ev && ev.reason);
    log.push(`REJ ${msg.slice(0, 160)}`);
    trackError(ev && ev.reason);
    try { console.warn('[BitstreamBluffs] unhandled rejection', ev && ev.reason); } catch (e) { /* ignore */ }
    // Benign by default (network, audio autoplay, extensions). Only a burst is treated as a failure.
    if (bursts.hit(Date.now())) fatal(ev && ev.reason, { title: 'GAME STOPPED WORKING' });
    else if (stats.rejections <= 3) showToast('A BACKGROUND TASK FAILED. THE GAME IS STILL RUNNING.', win);
  }

  win.addEventListener('error', onError);
  win.addEventListener('unhandledrejection', onRejection);

  return {
    stats,
    fatal,
    report,
    /** Hook a created game: lets the guard sleep its loop and read the active scene. */
    attachGame(g) { game = g; },
    dismiss() { if (screen) screen.close(); screen = null; fatalShown = false; },
    dispose() {
      win.removeEventListener('error', onError);
      win.removeEventListener('unhandledrejection', onRejection);
      this.dismiss();
    },
  };
}

/**
 * Watch a canvas for WebGL context loss. On loss: pause the loop and show GRAPHICS RESET. On restore:
 * resume. If the context does not come back within `waitMs`, the panel offers RELOAD.
 * @param {HTMLCanvasElement} canvas
 * @param {{game?:*, win?:Window, waitMs?:number, report?:function(*):string}} [o]
 */
export function watchContextLoss(canvas, o = {}) {
  const win = o.win || window;
  const waitMs = o.waitMs || 5000;
  let screen = null;
  let timer = 0;
  const onLost = (e) => {
    try { e.preventDefault(); } catch (err) { /* ignore */ }
    try { o.game && o.game.loop && o.game.loop.sleep(); } catch (err) { /* ignore */ }
    screen = showScreen({
      title: 'GRAPHICS RESET - RECOVERING',
      message: 'THE GRAPHICS DEVICE WAS RESET. WAITING FOR IT TO COME BACK. YOUR PROGRESS IS SAFE.',
      accent: 'amber',
      canReload: false,
      hint: 'PLEASE WAIT',
    }, win);
    timer = win.setTimeout(() => {
      if (!screen) return;
      screen.close();
      screen = showScreen({
        title: 'GRAPHICS DID NOT RECOVER',
        message: 'THE GRAPHICS DEVICE DID NOT COME BACK. RELOAD TO CONTINUE. YOUR SAVED PROGRESS IS SAFE.',
        accent: 'danger',
        report: o.report ? o.report(new Error('WEBGL CONTEXT LOST')) : undefined,
      }, win);
    }, waitMs);
  };
  const onRestored = () => {
    win.clearTimeout(timer);
    if (screen) screen.close();
    screen = null;
    try { o.game && o.game.loop && o.game.loop.wake(); } catch (err) { /* ignore */ }
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  return () => {
    win.clearTimeout(timer);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    if (screen) screen.close();
  };
}
