/**
 * OWNER: UI engineer.
 * "Pascal's Ledger". Launched ON TOP of the paused RunScene by RunScene (scene.pause(RUN) + scene.launch(PAUSE, {runTimeMs})).
 * Resume: `scene.stop()`, `scene.resume(SCENES.RUN)`, emit EVT.GAME_RESUME {runTimeMs,runId,reason,pauseToken,gym}. Restart (same seed) and Quit to
 * title emit EVT.RUN_ABORT {runId,reason,pauseToken} first (nothing is saved for an aborted run). Also contains the leaderboard,
 * settings (palette, screen shake, volumes, tilt controls - only through updateSetting()) and sharecode export / import.
 * Optional launch data `runId` is used for RUN_ABORT; otherwise it is read from UIScene.runId.
 */
import Phaser from 'phaser';
import { SCENES, REG, GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { EVT } from '../events.js';
import { DailyPatch } from '../systems/DailyPatch.js';
import { Theme } from '../ui/Theme.js';
import { NeonText } from '../ui/Neon.js';
import { ellipsize, wrapText } from '../ui/PixelFont.js';
import { columnRows } from '../ui/MissionsLayout.js';
import { Panel } from '../ui/Panel.js';
import { MenuList } from '../ui/MenuList.js';
import { MenuInput } from '../ui/MenuInput.js';
import { LeaderboardView, SettingsView, SharecodeView } from '../ui/Views.js';
import { openDim, closeDim, transitionIn, fadeTo, tweenProgress, sceneTransition, isReducedMotion, motionMs, Ease } from '../ui/Motion.js';
import { mixColor } from '../ui/MenuArt.js';
import { addScanlines } from '../ui/Scanlines.js';
import { fmtClock } from '../ui/Format.js';
import { uiSfx } from '../ui/Sound.js';
import { JukeboxHUD } from '../ui/JukeboxHUD.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { guestPracticeEligible } from '../systems/ghost/GuestPractice.js';
import { pauseRestartTakeover, pauseQuitTakeover } from '../ui/TakeoverLauncher.js';
import { rollbackPatchAvailable, prepareRollbackPatch } from '../systems/replay/RollbackPatch.js';
import { commitRollbackPatch } from '../ui/RollbackPatchLauncher.js';
import { pauseLayout, compactPauseLayout, confirmLayout, COMPACT_PAUSE_JUKEBOX, COMPACT_PAUSE_JUKEBOX_PANEL_AT } from '../ui/PauseLayout.js';
import { pauseConfirmCopy, PAUSE_HINT, PAUSE_HINT_COMPACT, PAUSE_CONFIRM_HINT } from '../ui/PauseConfirm.js';
import { SettingsDialog } from '../ui/SettingsDialog.js';
import { useTouchLayout, useCompactLayout } from '../ui/TouchProfile.js';
import {suspendUnavailableText,suspendFailureText} from '../systems/savestate/suspendText.js';
// Savestate tooling is lazy (kept out of the boot chunk). Warmed when this module loads so it is ready long before a run can be paused.
let pausedCandidateModule=null;
const loadPausedCandidate=()=>import('../systems/savestate/pausedCandidate.js').then((m)=>(pausedCandidateModule=m),()=>null);
void loadPausedCandidate();

export class PauseScene extends Phaser.Scene {
  constructor() {
    super(SCENES.PAUSE);
  }

  /** @param {{runTimeMs:number, runId?:string}} data */
  init(data) {
    this.runTimeMs = (data && data.runTimeMs) || 0;
    this.runIdFromData = (data && data.runId) || '';
    this.manualPauseToken = (data && data.pauseToken) || '';
    this.manualPauseGym = data?.gym === true;
    this.manualPauseGuest = data?.practice === true;
    this.manualPauseTakeover = data?.takeover === true;
  }

  create() {
    this.leaving = false;
    this.guestPractice = this.manualPauseGuest || this.scene?.get?.(SCENES.RUN)?.guestPractice === true;
    // #72: a takeover is UNRANKED PRACTICE / TAS: no ranked items, RESTART = retry from the same tick, QUIT = the takeover end screen.
    this.takeoverRun = this.manualPauseTakeover || !!this.scene?.get?.(SCENES.RUN)?.takeover;
    this.gymPractice = this.registry.get(REG.BSOD_GYM) === true || this.guestPractice || this.takeoverRun;
    this.view = null;
    this.dialog = null;
    this.dim = null;
    const theme = (this.theme = new Theme(this));
    this.reduced = isReducedMotion(this);
    // Freeze-frame: the run stays visible behind a dark, magenta-tinted shade (palette-bound, so the
    // colour-blind palette and UI themes apply), with a faint CRT glitch layer on top of it.
    this.shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.74).setOrigin(0, 0).setInteractive();
    theme.bind((pal) => { if (this.shade && this.shade.scene) this.shade.setFillStyle(mixColor(0x000000, pal.magenta, 0.16), 0.74); });
    this.glitchG = this.add.graphics().setDepth(1);
    this.glitchT = 1400;
    this.glitchLeft = 0;
    this._buildHeader(theme);
    const run = this.scene.get(SCENES.RUN);
    // #100: a Pause-only, one-use source-verified rollback. A rewritten
    // timeline is FOREVER unranked, never a save-state or score shortcut.
    this.canRollback = rollbackPatchAvailable(run).ok;
    this.rollbackArmed = false;
    this.suspendUnavailableReason=pausedCandidateModule?pausedCandidateModule.manualSuspendUnavailableReason(run):'tools-loading';
    this.canSuspend=this.suspendUnavailableReason===null;
    // All Pause geometry comes from PauseLayout (disjoint-band tested for every Gym / Suspend / Rollback variant).
    // Phone landscape (#496): two columns of 32 px cells and no run-info column; everything else is the same menu.
    const compact = (this.compact = useCompactLayout(this));
    const L = (this.layout = (compact ? compactPauseLayout : pauseLayout)({ gym: this.gymPractice, canSuspend: this.canSuspend, canRollback: this.canRollback }));
    const panelH = L.panel.h;
    const panel = (this.panel = new Panel(this, theme, { x: L.panel.x, y: L.panel.y, w: L.panel.w, h: panelH, color: 'magenta', title: this.takeoverRun ? 'TAKEOVER // UNRANKED' : this.guestPractice ? 'GUEST GHOST // UNRANKED' : this.gymPractice ? 'BSOD GYM // PRACTICE' : "RUN MENU", fillAlpha: 0.96 }));

    const items = [
      { kind: 'action', label: 'RESUME', color: 'lime', onSelect: () => this.resume() },
      { kind: 'action', label: 'RESTART', color: 'amber', onSelect: () => this.askRestart() },
      ...(!this.gymPractice ? [{ kind: 'action', label: 'LEADERBOARD', color: 'cyan', onSelect: () => this._open(new LeaderboardView(this, theme, { onClose: () => this._close() })) }] : []),
      { kind: 'action', label: 'SETTINGS', color: 'cyan', onSelect: () => this._open(new SettingsView(this, theme, { onClose: () => this._close() })) },
      ...(!this.gymPractice ? [
        { kind: 'action', label: 'EXPORT CODE', color: 'cyan', onSelect: () => this._open(new SharecodeView(this, theme, { mode: 'export', onClose: () => this._close() })) },
        { kind: 'action', label: 'IMPORT CODE', color: 'cyan', onSelect: () => this._open(new SharecodeView(this, theme, { mode: 'import', onClose: () => this._close() })) },
      ] : []),
      ...(this.canSuspend?[{kind:'action',label:'SUSPEND RUN',color:'lime',onSelect:()=>this.suspend()}]:[]),
      ...(this.canRollback?[{kind:'action',label:'ROLLBACK PATCH',color:'amber',onSelect:()=>this.rollbackPatch()}]:[]),
      { kind: 'action', label: 'QUIT TO TITLE', color: 'magenta', onSelect: () => this.askQuit() },
    ];
    this.menu = new MenuList(this, theme, { x: L.menu.x, y: L.menu.y, w: L.menu.w, rowH: L.menu.rowH, items, scale: 2, parent: panel,
      ...(compact ? { columns: L.columns, rowsPerColumn: L.rowsPerColumn } : {}) });
    this.rollbackIndex = items.findIndex(i => i.label === 'ROLLBACK PATCH');

    // run info column (hidden in the compact phone profile: it cannot share the width with 32 px targets)
    if (!compact) {
    const info = DailyPatch.getDailyInfo();
    const rule = info.rule || { name: '-', description: '' };
    const seed = String(this.registry.get(REG.SEED) || '-').toUpperCase();
    const col = (y, label, value, color, scale = 1) => {
      panel.add(new NeonText(this, theme, 236, y, label, { color: 'text', outline: 'none' }).setAlpha(0.55));
      panel.add(new NeonText(this, theme, 236, y + 10, value, { color, scale, outline: 'dark' }));
    };
    if (this.gymPractice) {
      // No seed-sharing, Daily-rule or progression promises inside a sandbox.
      col(24, 'MODE', this.takeoverRun ? 'TAKEOVER' : 'PRACTICE', 'lime', 2);
      col(54, 'RETRIES', 'UNLIMITED', 'cyan');
      col(80, 'XP / SHARDS', 'NONE', 'amber');
      panel.add(new NeonText(this, theme, 236, 110, 'NOT RANKED', {
        color: 'magenta', outline: 'none',
      }).setAlpha(0.9));
    } else {
      col(24, 'RUN TIME', fmtClock(this.runTimeMs), 'lime', 2);
      col(54, 'SEED', ellipsize(seed, 172), 'cyan');
      col(80, 'DAILY RULE', ellipsize(rule.name.toUpperCase(), 172), 'amber');
      panel.add(new NeonText(this, theme, 236, 102, wrapText(String(rule.description || '').toUpperCase(), 176, 3), { color: 'text', outline: 'none' }).setAlpha(0.7));
    }
    // W2: the three active missions. Keep the full three-line rule description clear; the panel is
    // extended so the mission bars and ledger line fit without colliding with the hint below.
    const mview = this.registry.get(REG.MISSIONS);
    const mrows = this.gymPractice ? [] : (mview && mview.active) || [];
    if (mrows.length) {
      const geom = columnRows({ x: 236, y: 138, w: 172, count: Math.min(3, mrows.length), rowH: 11, barH: 2 });
      panel.add(new NeonText(this, theme, 236, 128, 'MISSIONS', { color: 'cyan', outline: 'none' }).setAlpha(0.8));
      mrows.slice(0, 3).forEach((row, i) => {
        const r = geom.rows[i];
        const b = geom.bars[i];
        if (!r || !b) return;
        // Ellipsized to the row's own text box (which already excludes the inline bar), not to the
        // whole panel width: a title that ran under its bar would be the same class of defect as a bar
        // drawn over a title.
        const label = new NeonText(this, theme, r.x, r.y, ellipsize(String(row.title || '').toUpperCase(), geom.textW), {
          color: row.done ? 'lime' : 'text', outline: 'none',
        });
        label.setAlpha(0.9);
        panel.add(label);
        const g = this.add.graphics();
        g.fillStyle(0x1a2b3a, 1);
        g.fillRect(b.x, b.y, b.w, b.h);
        const frac = Math.max(0, Math.min(1, row.fraction || 0));
        if (frac > 0) {
          g.fillStyle(row.done ? 0x9cff57 : theme.color('cyan'), 1);
          g.fillRect(b.x, b.y, Math.max(1, Math.round(b.w * frac)), b.h);
        }
        panel.add(g);
      });
    }
    }
    // Under the menu column, clear of the panel's inner border hairline (panel floor 180, hairline at 176).
    // If a run cannot Suspend, hiding the action without a reason is
    // indistinguishable from a broken save feature. Explain it without
    // granting a new action, writing storage, or obstructing Quit/Resume.
    this.suspendNotice=new NeonText(this,theme,L.notice.x,L.notice.y,
      ellipsize(this.canSuspend?'SUSPEND KEEPS YOUR PLACE.':
        suspendUnavailableText(this.suspendUnavailableReason),214),{
        color:this.canSuspend?'magenta':'amber',outline:'none'
      }).setAlpha(this.canSuspend?0.6:0.95);
    panel.add(this.suspendNotice);
    this.suspendStatus=this.canSuspend?new NeonText(this,theme,L.suspendStatus.x,L.suspendStatus.y,'',{
      color:'amber',outline:'none'
    }):null;
    if(this.suspendStatus)panel.add(this.suspendStatus);
    this.rollbackStatus=this.canRollback?new NeonText(this,theme,L.rollbackStatus.x,L.rollbackStatus.y,
      'ROLLBACK FORFEITS RANK', {color:'amber',outline:'none'}):null;
    if(this.rollbackStatus)panel.add(this.rollbackStatus);

    this.hint = new NeonText(this, theme, L.hint.cx, L.hint.y, this.compact ? PAUSE_HINT_COMPACT : PAUSE_HINT, {
      color: 'text', anchor: 'center', vAnchor: 0.5,
    });
    this.hint.setAlpha(0.7);

    addScanlines(this, 1, { roll: true });
    this._playIntro();

    this.input_ = new MenuInput(this, (a, source) => this._onAction(a, source), { graceMs: 250 });
    // The same shared soundtrack; pause scene does not own a music player.
    // Phone (#496): one 32 px strip that opens the player panel (52x32 keys), as on Game Over and the Title.
    this.jukebox=this.compact
      ?new JukeboxHUD(this,theme,{x:COMPACT_PAUSE_JUKEBOX.x,y:COMPACT_PAUSE_JUKEBOX.y,marquee:true,touch:true,queueAt:COMPACT_PAUSE_JUKEBOX_PANEL_AT})
      :new JukeboxHUD(this,theme,{x:335,y:4});
    this.events.once('shutdown',()=>{
      this.jukebox?.destroy();this.jukebox=null;
      if (this.dialog) { this.dialog.destroy(); this.dialog = null; }
      this._close();
    });
  }

  /** Neon PAUSED header with a chromatic split (cyan left, magenta right, `danger` never used). */
  _buildHeader(theme) {
    const x = GAME_WIDTH / 2;
    const y = 10;
    const mk = (dx, color, alpha, outline) => new NeonText(this, theme, x + dx, y, 'PAUSED', { color, scale: 2, outline, anchor: 'center' }).setAlpha(alpha);
    this.hdrA = mk(-1, 'cyan', 0.5, 'none');
    this.hdrB = mk(1, 'magenta', 0.5, 'none');
    this.hdr = mk(0, 'text', 1, 'dark');
    this.hdrX = x;
    this.hdrParts = [this.hdrA, this.hdrB, this.hdr];
    this.hdrBar = this.add.graphics();
    theme.bind((pal) => {
      const g = this.hdrBar;
      if (!g || !g.scene) return;
      g.clear();
      g.fillStyle(pal.magenta, 0.35);
      g.fillRect(x - 70, 28, 140, 1);
      g.fillStyle(pal.magenta, 0.95);
      g.fillRect(x - 30, 28, 60, 1);
      g.fillStyle(pal.cyan, 0.7);
      g.fillRect(x - 12, 30, 24, 1);
    });
  }

  /** Open: shade fades in, header glitches in, the panel CRT-zips open. Reduced motion: short fades only. */
  _playIntro() {
    // The CRT panel's geometry is animated during the opening transition.
    // Interactive rows can physically move under a mouse click and select a
    // NEIGHBORING destructive command (notably Quit instead of Suspend).
    // Disable all action zones AND keyboard confirmation until layout settles.
    this._menuOpening=true;
    this.menu?.rows?.forEach(({zone})=>zone.disableInteractive());
    this.time.delayedCall(motionMs(340,this.reduced),()=>{
      if(!this.sys?.isActive?.())return;
      this.menu?.rows?.forEach(({zone})=>{if(zone?.scene)zone.setInteractive();});
      this._menuOpening=false;
    });
    const panel = this.panel;
    const parts = [...this.hdrParts, this.hdrBar, this.hint];
    const targetA = parts.map((o) => o.alpha);
    this.shade.setAlpha(0);
    fadeTo(this, this.shade, 1, motionMs(180, this.reduced));
    parts.forEach((o) => o.setAlpha(0));
    tweenProgress(this, {
      duration: motionMs(260, this.reduced),
      delay: this.reduced ? 0 : 60,
      ease: Ease.outQuad,
      onUpdate: (p) => {
        parts.forEach((o, i) => { if (o.scene) o.setAlpha(targetA[i] * p); });
        if (this.reduced) return;
        // split opens wide and snaps shut
        const d = Math.round(7 * (1 - p));
        if (this.hdrA.scene) { this.hdrA.setX(this.hdrX - 1 - d); this.hdrB.setX(this.hdrX + 1 + d); }
      },
      onComplete: () => { this.hdrA.setX(this.hdrX - 1); this.hdrB.setX(this.hdrX + 1); },
    });
    transitionIn(this, panel, { w: panel.frameWidth, h: panel.h, color: this.theme.color('magenta'), duration: 240 });
  }

  /** Close: everything fades quickly, then `done` runs the real action. */
  _playOutro(done) {
    const objs = [this.shade, this.panel, this.hint, this.hdrBar, ...this.hdrParts];
    const from = objs.map((o) => o.alpha);
    tweenProgress(this, {
      duration: motionMs(110, this.reduced),
      ease: Ease.inQuad,
      onUpdate: (p) => objs.forEach((o, i) => { if (o.scene) o.setAlpha(from[i] * (1 - p)); }),
      onComplete: done,
    });
  }

  _onAction(action, source) {
    if (this.leaving||this._menuOpening) return;
    if (this.dialog) { this.dialog.handleAction(action); return; } // the RESTART / QUIT confirm owns input while open
    if (this.view) {
      this.view.handleAction(action, source);
      return;
    }
    if (action === 'cancel') {
      this.resume();
      return;
    }
    this.menu.handleAction(action);
  }

  _open(view) {
    // As on the Title: the dim is kept across a view-to-view hop and faded in/out by Motion otherwise.
    const keepDim = this.dim;
    this.dim = null;
    this._close();
    this.dim = openDim(this, keepDim, 0.7);
    this.view = view;
  }

  _close() {
    if (this.view) this.view.destroy();
    this.view = null;
    closeDim(this, this.dim);
    this.dim = null;
  }

  /**
   * RESTART / QUIT TO TITLE end the run for good, so each asks first (#635 P3). The dialog is the Settings confirm
   * (SettingsDialog) centred in this panel: CANCEL is the initial focus, Esc / pad B cancels, mouse and touch press the
   * buttons directly. An Official Daily gets stronger wording (that attempt is lost).
   * @param {'restart'|'quit'} kind @param {function():void} go the real action, run only after the confirm
   */
  _askConfirm(kind, go) {
    if (this.leaving || this._menuOpening || this.dialog || this.view) return;
    const run = this.scene.get(SCENES.RUN);
    const official = !this.gymPractice && run?.dailyOfficial === true;
    const copy = pauseConfirmCopy({ kind, official, practice: this.gymPractice });
    const compact = this.compact === true;
    const touch = useTouchLayout(this) || compact;
    const panel = this.panel;
    const layout = confirmLayout({ panelW: panel.frameWidth, panelH: panel.h, touch, compact });
    this.dialog = new SettingsDialog(this, this.theme, panel, {
      layout, touch, compact, title: copy.title, body: copy.body, color: copy.color, focus: 1,
      dim: { w: panel.frameWidth, h: panel.h },
      buttons: [
        { label: copy.confirmLabel, color: copy.confirmColor, onPress: () => { this._dropConfirm(); go(); } },
        { label: copy.cancelLabel, color: 'cyan', onPress: () => this.dialog?.close() },
      ],
      onClose: () => { this.dialog = null; this.hint?.setText(this.compact ? PAUSE_HINT_COMPACT : PAUSE_HINT); uiSfx(this, 'uiBack'); },
    });
    this.hint.setText(PAUSE_CONFIRM_HINT);
  }

  /** Remove the confirm without the cancel feedback (the action it guarded is about to run). */
  _dropConfirm() {
    if (this.dialog) this.dialog.destroy();
    this.dialog = null;
    this.hint?.setText(this.compact ? PAUSE_HINT_COMPACT : PAUSE_HINT);
  }

  /** Menu entry for RESTART: confirm first. @returns {void} */
  askRestart() { this._askConfirm('restart', () => this.restart()); }

  /** Menu entry for QUIT TO TITLE: confirm first. @returns {void} */
  askQuit() { this._askConfirm('quit', () => this.quit()); }

  /** Leave through the scanline wipe (a short fade under reduce motion); `go` runs exactly once. */
  _leaveWith(go) {
    sceneTransition(this, go, { duration: 300, accent: this.theme?.color?.('magenta') });
  }

  _runId() {
    if (this.runIdFromData) return this.runIdFromData;
    const ui = this.scene.get(SCENES.UI);
    return (ui && ui.runId) || '';
  }

  /** Resume the run exactly as the contract describes. @returns {void} */
  resume() {
    if (this.leaving) return;
    this.leaving = true;
    uiSfx(this, 'uiBack');
    this._playOutro(() => this._doResume());
  }

  _doResume() {
    this.scene.stop();
    this.scene.resume(SCENES.RUN);
    try {
      this.game.events.emit(EVT.GAME_RESUME, {
        runTimeMs: this.runTimeMs, runId: this._runId(),
        reason: 'manual', pauseToken: this.manualPauseToken,
        gym: this.manualPauseGym,
      });
    } catch (e) { console.warn('Manual resume observer failed; continuing', e); }
    this._flushPadEdges();
  }

  /**
   * The key that resumed the game (Esc / Start) also sets the pad's one-shot `pressed.pause` edge; RunScene would
   * read it on its first frame and pause again. Consume pending edges right after the current input dispatch.
   */
  _flushPadEdges() {
    const input = this.registry.get(REG.INPUT);
    if (!input || !input.poll) return;
    const flush = () => {
      try {
        input.poll();
      } catch (e) {
        /* ignore */
      }
    };
    flush();
    setTimeout(flush, 0);
    setTimeout(flush, 30);
  }

  /** One-use local-only Suspend: retain ORIGINAL GhostTape and tick; never
   * navigate away until the entire exact-build native candidate is persisted.
   */
  async suspend(){
    if(this.leaving||!this.canSuspend)return;
    this.leaving=true;
    this.suspendStatus?.setText('SAVING...');
    const saved=await (await import('../systems/savestate/manualSuspendController.js')).suspendManualRun(this,Phaser);
    if(!saved.ok){
      this.leaving=false;
      this.suspendStatus?.setText(suspendFailureText(saved.code,'suspend'));
      return;
    }
    uiSfx(this,'uiSelect');
    // Do not generate RUN_ABORT: the complete causal run was saved and its
    // original recorder will continue in a fresh scene. The old scene cannot
    // be continued once the one-use snapshot has successfully been stored.
    this._leaveWith(()=>{
      this.scene.stop(SCENES.RUN);
      this.scene.stop(SCENES.UI);
      this.scene.start(SCENES.TITLE);
    });
  }

  /** #100: Pause action grants a ONE-USE arcade Rollback Patch.
   * First press warns and arms; second press builds and verifies the current
   * source tape BEFORE abandoning the original ranked run. The branch is
   * real Matter replay + unranked live takeover, never an arbitrary state.
   */
  rollbackPatch() {
    if (this.leaving || !this.canRollback || this.rollbackIndex < 0) return;
    const row = this.menu?.rows?.[this.rollbackIndex];
    const reset = () => {
      this.rollbackArmed=false;
      this.menu.items[this.rollbackIndex].label='ROLLBACK PATCH';
      row?.label?.setText('ROLLBACK PATCH');
    };
    if (!this.rollbackArmed) {
      this.rollbackArmed = true;
      this.menu.items[this.rollbackIndex].label = 'CONFIRM PATCH';
      row?.label?.setText('CONFIRM PATCH');
      this.rollbackStatus?.setText('UNRANKED / NO SAVE');
      return;
    }
    // The source can change or become ineligible between the two selections.
    // A refusal keeps the original paused RUN intact and resumable.
    const original = this.scene.get(SCENES.RUN);
    const prepared = prepareRollbackPatch(original);
    if (!prepared.ok) {
      reset();
      this.rollbackStatus?.setText('PATCH NOT ALLOWED / RESUME');
      return;
    }
    const result = commitRollbackPatch(this,prepared);
    if (!result.ok) {
      reset();
      this.rollbackStatus?.setText('PATCH NOT ALLOWED / RESUME');
      return;
    }
    // Commit ends this Pause scene by starting a fresh RunScene via the
    // existing strict Replay Takeover handoff. Do not resume parent.
  }

  /** Abort this run and start a new one with the same seed. @returns {void} */
  restart() {
    if (this.leaving) return;
    if (this.takeoverRun) { this.leaving = true; uiSfx(this, 'uiSelect'); pauseRestartTakeover(this); return; }
    if(this.guestPractice){
      const guest=this.scene.get(SCENES.RUN)?.guestPracticeTape;
      // A missing/stale guest cannot silently become a ranked restart.
      if(!guestPracticeEligible(guest)){this.quit();return;}
      this.registry.set(REG.GUEST_PRACTICE,guest);
      this.registry.set(REG.DAILY_OFFICIAL,false);
      this.registry.set(REG.BSOD_GYM,false);
    }
    this.leaving = true;
    uiSfx(this, 'uiSelect');
    this._leaveWith(() => {
      try {
        this.game.events.emit(EVT.RUN_ABORT, {
          runId: this._runId(), reason: 'restart', pauseToken: this.manualPauseToken,
        });
      } catch (e) { console.warn('Restart observer failed; continuing', e); }
      // RESTART replays the same run, so it keeps the run's Glitch Mod pick (RunScene re-checks eligibility and clears the key).
      const mod = this.scene.get(SCENES.RUN)?.glitchModId;
      if (mod && !this.takeoverRun && !this.guestPractice) this.registry.set(REG.GLITCH_MOD, mod);
      this.scene.stop(SCENES.RUN);
      this.scene.stop(SCENES.UI);
      this.scene.start(SCENES.RUN);
    });
  }

  /** Abort the run and go back to the title screen. @returns {void} */
  quit() {
    if (this.leaving) return;
    this.leaving = true;
    uiSfx(this, 'uiBack');
    if (this.takeoverRun && pauseQuitTakeover(this)) return;
    this._leaveWith(() => {
      try {
        this.game.events.emit(EVT.RUN_ABORT, {
          runId: this._runId(), reason: 'quit', pauseToken: this.manualPauseToken,
        });
      } catch (e) { console.warn('Quit observer failed; continuing', e); }
      // Clear the practice flag before showing the normal title/menu.
      this.registry.set(REG.BSOD_GYM, false);
      this.registry.remove(REG.GUEST_PRACTICE);
      this.scene.stop(SCENES.RUN);
      this.scene.stop(SCENES.UI);
      this.scene.start(SCENES.TITLE);
    });
  }

  update(time, delta) {
    if (this.view && this.view.table) this.view.table.tick(delta);
    this._tickGlitch(delta);
  }

  /**
   * Freeze-frame glitch: every couple of seconds the paused picture tears for ~100 ms (a few displaced
   * tinted strips, the header split jitters). Still under reduced motion.
   */
  _tickGlitch(delta) {
    const g = this.glitchG;
    if (!g || !g.scene || this.leaving) return;
    if (isReducedMotion(this)) { if (this.glitchLeft !== -1) { g.clear(); this.glitchLeft = -1; } return; }
    this.glitchT -= delta;
    if (this.glitchLeft > 0) {
      this.glitchLeft -= delta;
      if (this.glitchLeft <= 0) {
        g.clear();
        this.hdrA.setX(this.hdrX - 1);
        this.hdrB.setX(this.hdrX + 1);
        this.hdr.setX(this.hdrX);
      }
    }
    if (this.glitchT > 0) return;
    this.glitchT = cosmeticRandom('pause/glitch').int(1800, 3600);
    this.glitchLeft = 110;
    const pal = this.theme.pal;
    g.clear();
    const n = cosmeticRandom('pause/glitch').int(2, 4);
    for (let i = 0; i < n; i++) {
      const y = cosmeticRandom('pause/glitch').int(0, GAME_HEIGHT - 12);
      const h = cosmeticRandom('pause/glitch').int(2, 9);
      g.fillStyle(i % 2 ? pal.cyan : pal.magenta, 0.1);
      g.fillRect(0, y, GAME_WIDTH, h);
      g.fillStyle(pal.text, 0.12);
      g.fillRect(0, y, GAME_WIDTH, 1);
    }
    const j = cosmeticRandom('pause/glitch').int(2, 4);
    this.hdrA.setX(this.hdrX - j);
    this.hdrB.setX(this.hdrX + j);
    this.hdr.setX(this.hdrX + cosmeticRandom('pause/glitch').int(-1, 1));
  }
}
