/**
 * OWNER: UI engineer.
 * Started by RunScene (`scene.start(SCENES.GAME_OVER)`) after RUN_END. Reads the RunRecord from registry REG.LAST_RECORD
 * (RunScene already called saveStore.saveRun). Layout (#495, every rectangle in ui/GameOverLayout.js, spec in
 * docs/ui/issue-495-gameover-hierarchy.md): headline + promoted crash cause; RUN REPORT with a SUMMARY tab (score + 5 key
 * stats) and a DETAILS tab (full stats, RUN ID, share seed + COPY, R REPORT); LEDGER (5 rows + missions); the MORE strip of
 * secondary tools; a dominant RETRY; ONE offer slot; the XP / Sync band; ONE control-hint line. If the run qualifies for the Top-10 (and scored > 0) an initials entry (INITIALS_LENGTH slots, configurable)
 * saves via saveStore.setInitials + updateSetting('lastInitials'); then the leaderboard is shown with the new entry
 * highlighted.
 *
 * INSTANT RETRY: Space / Enter / gamepad A / RB / tap restarts with the SAME seed immediately - input is live from the
 * very first frame and never waits for animations or for the (async) leaderboard queries. While the initials entry is
 * open: Enter saves, Space (or pad RB) saves and retries at once, Esc skips. N / X = new seed. Esc and pad B (both
 * MenuInput 'cancel') = title. Keyboard B and pad LB / LT (MenuInput 'shop') = Shard Shop, when anything is affordable.
 * In the open shop (Marvin decision 7): Enter / pad A buy or equip the highlighted row once the shop is armed, Space /
 * pad RB (MenuInput 'retry') retry, Esc / pad B / B / LB close it, N / X / Y start a new seed.
 */
import Phaser from 'phaser';
import { SCENES, REG, GAME_WIDTH, GAME_HEIGHT, SCORING } from '../constants.js';
import { updateSetting } from '../services.js';
import { hintRow } from '../ui/HintGrammar.js';
import { DailyPatch } from '../systems/DailyPatch.js';
import {dailyEventResult} from '../systems/DailyEvents.js';
import { Theme } from '../ui/Theme.js';
import { NeonText } from '../ui/Neon.js';
import * as GL from '../ui/GameOverLayout.js';
import { useCompactLayout } from '../ui/TouchProfile.js';
import { ellipsize, measureText } from '../ui/PixelFont.js';
// Whether a boosted run may rank is Ranking.js's decision alone (W4's single-helper rule), so this scene
// asks it instead of testing rec.modded itself.
import { boardsModded, competingBoard, sameBoardAs, isOfficialDaily, BOARD_OPEN, BOARD_PURE } from '../systems/Ranking.js';
import { upgradeNudge } from '../systems/UpgradeNudge.js';
import { Panel } from '../ui/Panel.js';
import { Button } from '../ui/Button.js';
import { MenuInput } from '../ui/MenuInput.js';
import { Backdrop } from '../ui/Backdrop.js';
import { isReducedMotion, tweenProgress, transitionIn, sceneTransition, Ease, lerp, motionMs } from '../ui/Motion.js';
import { glowRectPx } from '../ui/Neon.js';
import { GlitchPipeline } from '../shaders/GlitchPipeline.js';
import { addScanlines } from '../ui/Scanlines.js';
import { installCrashBackdrop } from '../ui/CrashSnapshot.js';
import { InitialsEntry } from '../ui/InitialsEntry.js';
import { LeaderboardTable, ruleLabel } from '../ui/LeaderboardTable.js';
import { copyText } from '../ui/Clipboard.js';
import { fmtInt, fmtClock, fmtMult, fmtSec, randomSeed, INITIALS_LENGTH, shareableSeed } from '../ui/Format.js';
import { toastLayout } from '../ui/AchievementsLayout.js';
import { enabledBiomeMask, shopItem } from '../systems/ProfileStore.js';
import { nextUnlockLine, nextLevelRow } from '../systems/NextUnlock.js';
import { BOOST_DEFS } from '../systems/Boosts.js';
import { canAffordAnything, shopState } from '../systems/ShopPrompt.js';
import { ShopView } from '../ui/Views.js';
import { GhostFavoritesView } from '../ui/GhostFavoritesView.js';
import { installTakeoverHook, highlightShareAllowed } from '../ui/TakeoverHook.js';
import { ReplayEvidenceView } from '../ui/ReplayEvidenceView.js';
import { LocalRankingsView } from '../ui/LocalRankingsView.js';
import { CemeteryMontageView } from '../ui/CemeteryMontageView.js';
import { sanitizeMontageStyle } from '../systems/ghost/montageSettings.js';
import { ATTEMPT_HISTORY_KEY } from '../systems/ghost/attemptHistoryService.js';
import { uiSfx } from '../ui/Sound.js';
import { startRunOrDraft } from '../ui/ModDraftLayout.js';
import { glitchMod } from '../systems/GlitchMods.js';
import { JukeboxHUD } from '../ui/JukeboxHUD.js';
import { gameOverLine } from '../systems/CrashReport.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';

/** Key stats on the default RUN REPORT tab (the rest, with RUN ID and the share seed, are one tab deeper). */
const SUMMARY_ROWS = GL.REPORT.maxRows;
const SUMMARY_ORDER = ['DISTANCE', 'TRICKS', 'GLITCH MOD', 'BEST COMBO', 'SHARDS', 'BEST AIR', 'RUN TIME'];
// DETAILS lists only what the summary tab did not show (see _buildStats), except SHARDS, which repeats beside a
// STYLE DIVIDEND so the dividend reads against the shards it paid on.
const DETAILS_ORDER = ['BONUSES', 'RESET PENALTY', 'GLITCH MOD', 'BEST COMBO', 'BEST FLOW', 'SHARDS', 'STYLE DIVIDEND',
  'BEST AIR', 'RUN TIME', 'NEAR MISSES', 'DAILY STREAK'];
/**
 * W4.1: how long Game Over waits before deciding to open the shop by itself.
 *
 * Long enough for the score count-up and the awards line to settle so the popup does not interrupt the
 * number the player is watching, short enough that it does not feel like a separate event. Any input at
 * all before it fires cancels it — see `_cancelShopAutoprompt`.
 */
const SHOP_PROMPT_MS = 1200;
// After initials entry closes: a beat so the board appearing and the shop appearing are not one frame.
const SHOP_AFTER_ENTRY_MS = 500;
/**
 * The keys the footer hint advertises. Both must match MenuInput's `shop` action: keyboard B, and pad LB
 * (LT works too). Naming only "B" misled pad players, for whom B is cancel = Title (audit U6b).
 */
const SHOP_HINT = hintRow([{ keys: ['B', 'LB'], label: 'SHOP' }]);
/**
 * Marvin decision 7: how long an UNREQUESTED (autoprompt) shop waits before Enter / pad A buy in it.
 *
 * The popup appears only after SHOP_PROMPT_MS with no input at all, so the risky press is one the player
 * started before they saw the panel: a retry already on its way. Simple visual reaction time is about
 * 200-300 ms and a choice reaction (see a new panel, decide to act on it) about 400-500 ms, so any confirm
 * inside 500 ms of the popup was aimed at Game Over, not at the shop, and keeps today's close-and-retry.
 * Moving the cursor arms the shop at once (the player chose that row), and a shop opened with B / LB is
 * armed from its first frame, so a deliberate buyer never waits for this.
 */
export const SHOP_ARM_MS = 500;
/**
 * The ONE control-hint line (#495). It replaces the old retry footer, the per-button key hints and the corner hints.
 * Secondary tools carry their own key in their MORE-strip label, the offer slot carries its own key.
 */
export const RETRY_FOOTER = hintRow([
  { keys: ['SPACE', 'ENTER', 'A', 'TAP'], label: 'RETRY' },
  { keys: ['N', 'X'], label: 'NEW SEED' },
  { keys: ['ESC'], label: 'TITLE' },
]);
/** The same line while the initials entry is open (Space still saves AND retries). */
export const ENTRY_FOOTER = hintRow([
  { keys: ['TYPE', 'ARROWS', 'TAP'], label: 'EDIT' }, { keys: ['ENTER'], label: 'SAVE' },
  { keys: ['SPACE'], label: 'SAVE + RETRY' }, { keys: ['ESC'], label: 'SKIP' },
]);
/** Tab toggle labels (RUN REPORT <-> DETAILS); Up / Down also switch, Left / Right switch the ledger board. */
const TAB_TO_DETAILS = '\u2193 DETAILS';
const TAB_TO_SUMMARY = '\u2191 SUMMARY';
/** The footer while an armed shop is open; replaces the retry line, which is no longer true for Enter. */
export const SHOP_FOOTER = hintRow([{ keys: ['ENTER', 'A'], label: 'BUY' }, { keys: ['SPACE', 'RB'], label: 'RETRY' }, { keys: ['ESC', 'B'], label: 'BACK' }]);

/** Display name of a biome, upper-cased: from the loaded content when a registry is given, else from the id. */
function biomeLabel(id, registry) {
  let name = '';
  try {
    const biomes = (registry && typeof registry.get === 'function' && (registry.get(REG.CONTENT) || {}).biomes) || {};
    const def = biomes[id] || Object.values(biomes).find((b) => b && b.id === id);
    name = def && def.name ? String(def.name) : '';
  } catch (e) { /* fall back to the id */ }
  if (!name) name = String(id || '').replace(/[-_]/g, ' ');
  return name.toUpperCase();
}

/**
 * What a level-up unlocked in biomes: "SIGNATURE ONLINE: <BIOME>", or "SIGNATURES ONLINE: A, B" for a
 * multi-level jump. All 11 biomes ship, so the old "SIGNATURE LOCKED - COMING ONLINE" was false (audit GO-1 /
 * U6a). When several names cannot fit `maxPx`, it says how many came online instead of cutting a name.
 * @param {string[]} ids biome ids
 * @param {{get:function(string):*}} [registry]
 * @param {number} [maxPx]
 * @returns {string} '' when there are none
 */
function biomeOnlineLine(ids, registry, maxPx = 280) {
  const names = ids.map((id) => biomeLabel(id, registry));
  if (!names.length) return '';
  if (names.length === 1) return `SIGNATURE ONLINE: ${names[0]}`;
  const all = `SIGNATURES ONLINE: ${names.join(', ')}`;
  return measureText(all) <= maxPx ? all : `${names.length} SIGNATURES ONLINE`;
}

/**
 * `head / tail` within maxPx, cutting only the tail (and dropping it when too little room is left for a
 * readable piece). The head is the part that must never lose its words.
 * @param {string} head @param {string} tail @param {number} maxPx
 * @returns {string}
 */
function withTail(head, tail, maxPx) {
  if (!tail) return ellipsize(head, maxPx);
  const full = `${head} / ${tail}`;
  if (measureText(full) <= maxPx) return full;
  // measureText drops the trailing 1px gap of each string, so the joined line is 1px wider than the parts' sum.
  const room = maxPx - measureText(`${head} / `) - 1;
  return room >= 40 ? `${head} / ${ellipsize(tail, room)}` : ellipsize(head, maxPx);
}

export class GameOverScene extends Phaser.Scene {
  constructor() {
    super(SCENES.GAME_OVER);
  }

  /** The layout object every position is read from: the default constants, or (this.compact) the phone variant (#496). */
  get GO() {
    if (!this._go) this._go = GL.gameOverLayoutFor(this.compact === true);
    return this._go;
  }

  set GO(v) { this._go = v; }

  create() {
    // Phaser reuses the same Scene instance on a later death. Never let a
    // cosmetic camera shake from the previous life touch this new reveal.
    this._clearSeededShake(false);
    this.leaving = false;
    this.alive = true;
    // #496: phone landscape gets the compact layout (32 px targets, TOOLS grid); this.GO is the one object positions come from.
    this.compact = useCompactLayout(this);
    this.GO = GL.gameOverLayoutFor(this.compact);
    this.toolsOpen = false;
    this.toolBtns = [];
    this.toolLayer = null;
    this.toolsBtn = null;
    this.entry = null;
    this.saved = false;
    this.rows = [];
    this.reportBtn=null; // scene reuse must not retain a previous run's evidence entry
    this._reportBoardPending=true; // leaderboard qualifier owns keyboard until resolved
    this.rec = this.registry.get(REG.LAST_RECORD) || this._emptyRecord();
    const rec = this.rec;
    const theme = (this.theme = new Theme(this));
    theme.bind((pal) => this.cameras.main.setBackgroundColor(pal.bg));
    this.backdrop = new Backdrop(this, theme, { horizon: 232, alpha: 0.6 });
    this.ghostT = 0;
    this.crashBackdrop = installCrashBackdrop(this, rec); // C12: the dimmed crash frame behind the panels (null = plain)
    if (this.compact) this._initToolsLayer();

    this._buildHeader();
    this._buildStats();
    this.right = new Panel(this, theme, { x: this.GO.RIGHT_PANEL.x, y: this.GO.RIGHT_PANEL.y, w: this.GO.RIGHT_PANEL.w, h: this.GO.RIGHT_PANEL.h, color: 'cyan', title: 'LEDGER', fillAlpha: 0.9 });
    // The ledger shows a window of GL.LEDGER.boardRows rows (no column heading row: the panel also holds the missions).
    this.board = new LeaderboardTable(this, theme, {
      x: GL.LEDGER.board.x, y: GL.LEDGER.board.y - 2, w: GL.LEDGER.board.w, entries: null, rows: GL.LEDGER.boardRows,
      rowH: GL.LEDGER.boardRowH, header: false, parent: this.right,
    });
    // OPEN / PURE switch for the ledger (hidden for Daily Draft, which has its own board and no tabs). Keys: left =
    // OPEN, right = PURE (pad d-pad too), as in the Title LEADERBOARD view; tapping the button toggles.
    const bb = this.compact ? this.GO.toggles.board : GL.LEDGER.boardBtn;
    this.boardBtn = new Button(this, theme, { x: bb.x, y: bb.y, w: bb.w, h: bb.h, label: 'PURE', color: 'amber', scale: this.compact ? 2 : 1, onClick: () => this._toggleBoardView() });
    this.boardBtn.setVisible(false);
    if (!this.compact) this.right.add(this.boardBtn); // compact: a 32 px button under the panels, not in the 12 px title band
    this.viewBoard = competingBoard(rec);
    // Must come after this.right exists: the mission block lives in the LEDGER panel.
    this._buildMissions();
    this._buildButtons();
    // Secondary tools (postcard, montage, ghosts, ranks, coach, takeover) are built AFTER the takeover hook below.
    this._buildProgression();
    this._buildAchievementToast();
    // The ONE control-hint line.
    this.footer = new NeonText(this, theme, GAME_WIDTH / 2, GL.HINT.y + GL.HINT.h / 2, RETRY_FOOTER, {
      color: 'text', anchor: 'center', vAnchor: 0.5, outline: 'none',
    });
    this.footer.setAlpha(0.7);
    GlitchPipeline.install(this, { menu: true }); // shared CRT tube (before addScanlines so the overlay skips its duplicate)
    addScanlines(this);
    // End screen permits a soundtrack audition without starting a new run. The marquee keeps a long title readable.
    // Phone (#496): one 32 px strip that opens a player panel with 52x32 keys, instead of four 12 px keys.
    const jbx=this.compact?GL.COMPACT_JUKEBOX:GL.JUKEBOX;
    this.jukebox=new JukeboxHUD(this,theme,{x:jbx.x,y:jbx.y,marquee:true,touch:this.compact,
      ...(this.compact?{queueAt:GL.COMPACT_JUKEBOX_PANEL_AT}:{})});
    this._offerPlate = this.add.graphics();
    this._offerPlate.setVisible(false);
    this.offerKey = null;

    // Input is live immediately; nothing below waits on async work.
    // retryAction: Space and pad RB also send 'retry', which retries even from inside the shop (decision 7).
    this.input_ = new MenuInput(this, (a, source) => this._onAction(a, source), { retryAction: true });
    // #72: T = Replay Takeover (unranked practice / TAS) and #66: C = Crash Coach live in ui/TakeoverHook.js and
    // ui/CrashCoachHook.js; they own their keys and actions, this scene owns their buttons (the MORE strip).
    this.toolHooks = installTakeoverHook(this, theme);
    this._buildMoreStrip();
    if (this.compact) this._layoutTools();
    this._onPointer = (pointer, over) => {
      // W4.1: a tap is input too, so it also cancels a pending auto-open. While the shop is up the tap
      // belongs to the shop's own rows, not to retry.
      if (this.shopOpen || this.ghostView || this.takeoverPicker || this.coachView || this.toolsOpen) return;
      // Capture the rendered REPORT hit BEFORE skipReveal changes alpha and
      // geometry. A partially revealed visible control must never become a
      // destructive background retry even while still non-activatable.
      const reportWasReady=this._reportButtonReady();
      const reportWasRendered=this._reportButtonRendered();
      const zone=this.reportBtn?.zone;
      let hitReport=false;
      if(zone?.scene && pointer && typeof zone.getWorldTransformMatrix==='function'){
        // Phaser pointer.x/y are canvas coordinates; the panel's transform
        // expects world coordinates. Account for any still-active Game Over
        // camera shake / scroll before consuming a REPORT hit.
        const world=this.cameras?.main?.getWorldPoint?.(pointer.x,pointer.y)||pointer;
        const pt=zone.getWorldTransformMatrix().applyInverse(world.x,world.y);
        hitReport=pt.x>=0&&pt.x<=zone.width&&pt.y>=0&&pt.y<=zone.height;
      }
      this.skipReveal();
      // A tap on the jukebox or its open queue is NOT a retry, even if
      // Phaser's over[] misses the translucent queue's backing Zone.
      if (this.jukebox?.ownsPointer(pointer)) return;
      // Native pointerdown can reach this scene-wide retry handler before
      // the nested button's own event. A visible REPORT hit is consumed even
      // while its panel is still unfolding; the player can select it once
      // fully ready. No click should silently switch to Retry.
      if(hitReport && reportWasRendered){
        // Even if the panel cannot be activated yet, a deliberate visible
        // tap cancels the shop autoprompt just like every other user input.
        this._cancelShopAutoprompt();
        if(reportWasReady)this._openLocalReport();
        return;
      }
      this._cancelShopAutoprompt();
      // A *completely invisible* REPORT zone is not a visible target:
      // preserve the original tap-to-retry behavior on blank background.
      const visibleTargets=reportWasRendered ? over : over.filter(o=>o!==zone);
      if (!this.entry && visibleTargets.length === 0) this.retry();
    };
    this.input.on('pointerdown', this._onPointer);
    this.events.once('shutdown', () => {
      // A Retry/Title during the 220ms shake must restore the base scroll
      // before Phaser reuses this Scene (even if it never ticked to zero).
      this._clearSeededShake();
      this.jukebox?.destroy();this.jukebox=null;
      this.crashBackdrop?.destroy();this.crashBackdrop=null;
      this.alive = false;
      this.input.off('pointerdown', this._onPointer);
      // W4.1: no timer or view may outlive the scene, or a popup fires into a scene that is gone.
      if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
      if (this.shopArmTimer) {
        try { this.shopArmTimer.remove(false); } catch (e) { /* already gone */ }
        this.shopArmTimer = null;
      }
      if (this.shopView) {
        try { this.shopView.destroy(); } catch (e) { /* already torn down */ }
        this.shopView = null;
      }
      if (this.shopDim) {
        try { this.shopDim.destroy(); } catch (e) { /* already torn down */ }
        this.shopDim = null;
      }
      this.shopOpen = false;
      this.shopHint = null;
      this.nudgeText = null;
      this.nudgeZone = null;
      this.nudge = null;
      this.nudgeSuppressed = false;
      if (this.ghostView || this.ghostDim) this._closeGhosts();
      if (this.unbindBar) { this.unbindBar(); this.unbindBar = null; }
      if (this.pulse) { this.pulse.remove(); this.pulse = null; }
      if (this.toastFade) { this.toastFade.remove(); this.toastFade = null; }
      this.resonance = null;
    });

    this._loadBoard();
    // W4.1: last, so the footer and buttons already exist when the hint is measured against them.
    this._buildShopAccess();
    this._startReveal();
  }

  _emptyRecord() {
    return { id: 'none', seed: this.registry.get(REG.SEED) || '', score: 0, distanceM: 0, trickPoints: 0, tricks: {}, bestCombo: 1,
      maxAirtimeMs: 0, durationMs: 0, ledgerHash: '--------', dailyRuleId: '', cause: 'crash' };
  }

  // ------------------------------------------------------------ layout

  _buildHeader() {
    const theme = this.theme;
    const text = this.rec.cause === 'quit' ? 'RUN ENDED' : 'CRASHED';
    // Decision 2: a run on a daily seed says whether it was the official Daily or a practice run of a date.
    const dailyLabel = this.rec.dailyMode==='draft'&&isOfficialDaily(this.rec)
      ? 'DAILY DRAFT' : DailyPatch.dailyRunLabel(this.rec.seed, isOfficialDaily(this.rec));
    const hasRule = this.rec.dailyRuleId && this.rec.dailyRuleId !== 'none';
    const seedLine = dailyLabel
      ? `${dailyLabel}${hasRule ? `  ${ruleLabel(this.rec.dailyRuleId)}` : ''}`
      : hasRule ? `DAILY RULE  ${ruleLabel(this.rec.dailyRuleId)}` : '';
    // Local-only optional Daily event result rides on the same context line (no new row, no altered RunRecord, no
    // hidden official payout).
    let context = seedLine;
    try {
      const dailyGoal = dailyEventResult(this.rec);
      if (dailyGoal.status === 'complete' || dailyGoal.status === 'incomplete') {
        const feedback = `${dailyGoal.event.name} ${dailyGoal.status === 'complete' ? 'CLEAR' : 'RETRY'}`;
        context = context ? `${context}  ${feedback}` : feedback;
        this.dailyGoal = dailyGoal;
      }
    } catch (e) { /* cosmetic */ }
    // Readable Chaos phase 3: who killed this run, and how the hop was timed (REG.LAST_CRASH, this run's id only).
    // Promoted (#495): directly under the headline at scale 2 ("ERASED BY THE BSOD AT 63 M"), the line that tells the
    // player WHAT HAPPENED. Only an over-long cause drops to scale 1, and only past 452 px is it ellipsized.
    const crashLine = gameOverLine(this.registry.get(REG.LAST_CRASH), this.rec);
    const L = GL.headerLayout({ headline: text, cause: crashLine, context, headlineY: this.GO.HEADLINE_Y, causeY: this.GO.CAUSE_Y, contextY: this.GO.CONTEXT_Y });
    const cx = GAME_WIDTH / 2;
    const y = this.GO.HEADLINE_Y;
    const ts = GL.HEADLINE_SCALE;
    this.ghostA = new NeonText(this, theme, cx - 2, y, text, { color: 'cyan', scale: ts, anchor: 'center', outline: 'none' });
    this.ghostB = new NeonText(this, theme, cx + 2, y, text, { color: 'lime', scale: ts, anchor: 'center', outline: 'none' });
    this.ghostA.setAlpha(0.45);
    this.ghostB.setAlpha(0.45);
    this.title = new NeonText(this, theme, cx, y, text, { color: 'danger', scale: ts, anchor: 'center', outline: 'dark' });
    this.rule = new NeonText(this, theme, cx, this.GO.CONTEXT_Y, ellipsize(context, GL.HEADER_W), { color: 'amber', anchor: 'center', outline: 'none' });
    this.crashLine = crashLine
      ? new NeonText(this, theme, cx, this.GO.CAUSE_Y, ellipsize(crashLine, Math.floor(GL.HEADER_W / L.causeScale)), {
        color: 'danger', anchor: 'center', outline: 'dark', scale: L.causeScale,
      })
      : null;
  }

  /**
   * RUN REPORT (left panel), two tabs (#495):
   *   SUMMARY (default)  the score, the chase line and 5 key stats.
   *   DETAILS            the full stat list, RUN ID, the share seed + COPY, and R REPORT (local evidence export).
   * Up / Down (or the toggle button) switch; every hotkey works on both tabs.
   */
  _buildStats() {
    const theme = this.theme;
    const rec = this.rec;
    const L = this.GO.LEFT_PANEL;
    const p = (this.left = new Panel(this, theme, { x: L.x, y: L.y, w: L.w, h: L.h, color: 'magenta', title: 'RUN REPORT', fillAlpha: 0.9 }));
    this.tab = 'summary';
    this.summaryC = new Phaser.GameObjects.Container(this, 0, 0);
    this.detailsC = new Phaser.GameObjects.Container(this, 0, 0);
    p.add([this.summaryC, this.detailsC]);
    this.detailsC.setVisible(false);
    const sum = this.summaryC;
    const T = GL.REPORT;
    sum.add(new NeonText(this, theme, T.scoreLabel.x, T.scoreLabel.y, 'SCORE', { color: 'text', outline: 'none' }).setAlpha(0.55));
    const scoreStr = fmtInt(rec.score);
    this.scoreScaleN = GL.scoreScale(scoreStr);
    this.scoreText = new NeonText(this, theme, T.scoreBox.x, T.scoreBox.y, '0', { color: 'amber', scale: this.scoreScaleN, outline: 'dark' });
    sum.add(this.scoreText);
    const distPts = Math.floor(rec.distanceM || 0) * SCORING.pointsPerMeter;
    const trickCount = Object.values(rec.tricks || {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const shards = Number(rec.shards) || 0;
    const near = Number(rec.nearMisses) || 0;
    // STYLE DIVIDEND (economy track): shards this run's trick points paid, from the credit result (never the record).
    const dividend = Math.max(0, Math.floor(Number((this.registry.get(REG.LAST_AWARDS) || {}).styleDividend) || 0));
    const bonus = Number(rec.bonusPoints) || 0;
    // Shift resets are not stored in the record: whatever is left between the score and its parts is the reset penalty,
    // so the listed point rows always add up to the score (DISTANCE + TRICKS + BONUSES - RESET PENALTY).
    const penalty = Math.max(0, Math.round(distPts + (Number(rec.trickPoints) || 0) + bonus - (Number(rec.score) || 0)));
    const chase = this._chase(rec);
    this.chase = chase;
    const mod = glitchMod(rec.glitchMod);
    // Every stat of the run, keyed by name. The SUMMARY tab shows the first SUMMARY_ROWS of SUMMARY_ORDER; the DETAILS tab
    // lists the rest in DETAILS_ORDER (the point rows first: they add up to the score), packed two per line when short.
    const all = {
      'DISTANCE': { row: ['DISTANCE', `${fmtInt(rec.distanceM)} M`, `+${fmtInt(distPts)}`] },
      'TRICKS': { row: ['TRICKS', `${fmtInt(trickCount)} DONE`, `+${fmtInt(rec.trickPoints)}`] },
      // Run Glitch Mods: the mod this run rode (a modded run is OPEN-board only).
      'GLITCH MOD': mod && { row: ['GLITCH MOD', mod.name, ''] },
      'BONUSES': bonus > 0 && { row: ['BONUSES', '', `+${fmtInt(bonus)}`] },
      'RESET PENALTY': penalty > 0 && { row: ['RESET PENALTY', '', `-${fmtInt(penalty)}`], negative: true },
      'BEST COMBO': { row: ['BEST COMBO', fmtMult(rec.bestCombo || 1), ''] },
      'BEST FLOW': { row: ['BEST FLOW', fmtMult(Math.max(1, Number(rec.bestFlow) || 1)).replace(/(\.\d)0$/, '$1'), ''] },
      'DAILY STREAK': chase.streak > 0 && { row: ['DAILY STREAK', `${chase.streak} ${chase.streak === 1 ? 'DAY' : 'DAYS'}`, ''] },
      'SHARDS': shards > 0 && { row: ['SHARDS', fmtInt(shards), ''] },
      'STYLE DIVIDEND': dividend > 0 && { row: ['STYLE DIVIDEND', `+${fmtInt(dividend)}`, ''] },
      'NEAR MISSES': near > 0 && { row: ['NEAR MISSES', fmtInt(near), ''] },
      'BEST AIR': { row: ['BEST AIR', `${fmtSec(rec.maxAirtimeMs)} S`, ''] },
      'RUN TIME': { row: ['RUN TIME', fmtClock(rec.durationMs), ''] },
    };
    const pick = (order) => order.map((k) => all[k]).filter(Boolean);
    const summary = pick(SUMMARY_ORDER).slice(0, SUMMARY_ROWS);
    const inSummary = new Set(summary.map((d) => d.row[0]));
    const detail = DETAILS_ORDER.filter((k) => !inSummary.has(k) || (k === 'SHARDS' && dividend > 0)).map((k) => all[k]).filter(Boolean);
    this.tallies = [];
    this.statRows = [];
    const geom = GL.summaryRows(summary.length);
    summary.forEach(({ row: [k, v, pts], negative }, i) => {
      const g = geom[i];
      const group = [];
      const kt = new NeonText(this, theme, g.key.x, g.key.y, k, { color: 'text', outline: 'none' }).setAlpha(0.7);
      sum.add(kt);
      group.push(kt);
      if (v) {
        const vt = new NeonText(this, theme, g.value.x, g.value.y, ellipsize(v, (pts ? g.value : g.valueWide).w), { color: 'cyan', outline: 'none' });
        sum.add(vt);
        group.push(vt);
        // DISTANCE and TRICKS tally up with the score; the final text is what is built here.
        if (k === 'DISTANCE') this.tallies.push({ obj: vt, to: Math.floor(Number(rec.distanceM) || 0), fmt: (n) => `${fmtInt(n)} M` });
        else if (k === 'TRICKS') this.tallies.push({ obj: vt, to: trickCount, fmt: (n) => `${fmtInt(n)} DONE` });
      }
      if (pts) {
        const pt = new NeonText(this, theme, g.pts.x + g.pts.w, g.pts.y, pts, { color: negative ? 'danger' : 'lime', anchor: 'right', outline: 'none' });
        sum.add(pt);
        group.push(pt);
        const sign = pts.charAt(0);
        const n = Number(String(pts).replace(/[^0-9]/g, '')) || 0;
        this.tallies.push({ obj: pt, to: n, fmt: (m) => `${sign}${fmtInt(m)}` });
      }
      this.statRows.push(group);
    });
    this._buildChaseLines(sum, chase);
    this._buildDetails(rec, detail);
    // Tab toggle in the title band, right of the tab.
    const tg = this.compact ? this.GO.toggles.report : T.toggle;
    this.tabBtn = new Button(this, theme, {
      x: tg.x, y: tg.y, w: tg.w, h: tg.h, label: TAB_TO_DETAILS, color: 'magenta', scale: this.compact ? 2 : 1, onClick: () => this._setTab(this.tab === 'summary' ? 'details' : 'summary'),
    });
    if (!this.compact) p.add(this.tabBtn); // compact: under the panels (a 12 px title-band button is not tappable on a phone)
    // The score is built at its final value; _startReveal() counts it up from zero (and shows the final
    // value at once under reduced motion or when the player skips).
    this.scoreText.setText(scoreStr);
  }

  /** DETAILS tab content (hidden until selected): remaining stats, RUN ID, SHARE SEED + COPY, R REPORT. */
  _buildDetails(rec, detail) {
    const theme = this.theme;
    const dc = this.detailsC;
    const packed = GL.packDetails(detail.map(({ row: [k, v, pts] }) => ({ key: k, value: v, pts })));
    const byKey = new Map(detail.map((d) => [d.row[0], d]));
    this.detailTexts = [];
    for (const line of packed.lines) {
      for (const { item, cell, full } of line) {
        const d = byKey.get(item.key);
        const kt = new NeonText(this, theme, cell.x, cell.y, item.key, { color: 'text', outline: 'none' }).setAlpha(0.7);
        dc.add(kt);
        this.detailTexts.push(kt);
        if (full) {
          if (item.value) {
            const vt = new NeonText(this, theme, 106, cell.y, ellipsize(item.value, 68), { color: 'cyan', outline: 'none' });
            dc.add(vt);
            this.detailTexts.push(vt);
          }
          if (item.pts) {
            const pt = new NeonText(this, theme, cell.x + cell.w, cell.y, item.pts, { color: d && d.negative ? 'danger' : 'lime', anchor: 'right', outline: 'none' });
            dc.add(pt);
            this.detailTexts.push(pt);
          }
        } else {
          const vt = new NeonText(this, theme, cell.x + cell.w, cell.y, item.value, { color: 'cyan', anchor: 'right', outline: 'none' });
          dc.add(vt);
          this.detailTexts.push(vt);
        }
      }
    }
    const F = GL.detailsFixed();
    dc.add(new NeonText(this, theme, F.idLabel.x, F.idLabel.y, 'RUN ID', { color: 'text', outline: 'none' }).setAlpha(0.7));
    dc.add(new NeonText(this, theme, F.idValue.x, F.idValue.y, String(rec.ledgerHash || '--------').toUpperCase(), { color: 'magenta', outline: 'none' }));
    dc.add(new NeonText(this, theme, F.seedLabel.x, F.seedLabel.y, 'SHARE SEED', { color: 'text', outline: 'none' }).setAlpha(0.7));
    // The mask is part of the run's identity: replaying a mask-31 run on the bare seed would drop the
    // player into a different world, so the shareable seed carries the same @mask suffix the entry
    // field accepts (W3 spec). Mask 0 stays suffix-free so every existing seed string is unchanged.
    const seedShown = shareableSeed(rec);
    this.seedText = new NeonText(this, theme, F.seedValue.x, F.seedValue.y, ellipsize(seedShown.toUpperCase(), F.seedValue.w), { color: 'lime', outline: 'none' });
    dc.add(this.seedText);
    this.copyBtn = new Button(this, theme, {
      x: F.copy.x, y: F.copy.y, w: F.copy.w, h: this.compact ? GL.COMPACT_MIN : F.copy.h, label: this.compact ? 'COPY SEED' : 'COPY', color: 'lime',
      onClick: this.compact ? () => { this._closeTools(); this._copySeed(); } : () => this._copySeed(),
    });
    if (this.compact) this._addTool('copy', this.copyBtn); else dc.add(this.copyBtn);
    // #78: direct entry to the existing explicit, local-only evidence export for this exact run (only when the run
    // recorded a ghost tape). The player must still choose EXPORT; nothing is uploaded. R works from either tab.
    const tape = this.registry.get(REG.LAST_GHOST_TAPE);
    if (tape && tape.runId === rec.id) {
      this.reportBtn = new Button(this, theme, { x: F.evidence.x, y: F.evidence.y, w: F.evidence.w, h: this.compact ? GL.COMPACT_MIN : F.evidence.h,
        label: 'R REPORT', color: 'amber', onClick: this.compact ? () => { this._closeTools(); this._openLocalReport(); } : () => this._openLocalReport() });
      this.reportBtn.setDisabled(true); // asynchronous qualification must resolve first
      if (this.compact) this._addTool('report', this.reportBtn); else dc.add(this.reportBtn);
    }
  }

  /**
   * Switch the RUN REPORT tab. Never touches the ledger, the entry or the run; blocked while a modal owns input.
   * @param {'summary'|'details'} tab
   */
  _setTab(tab) {
    if (tab !== 'summary' && tab !== 'details') return;
    if (this.entry || this.shopOpen || this.ghostView || this.takeoverPicker || this.coachView || this.leaving || !this.summaryC) return;
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.tab = tab;
    this.summaryC.setVisible(tab === 'summary');
    this.detailsC.setVisible(tab === 'details');
    this.left.setTitle?.(tab === 'summary' ? 'RUN REPORT' : 'RUN DETAILS');
    this.tabBtn?.setLabel(tab === 'summary' ? TAB_TO_DETAILS : TAB_TO_SUMMARY);
    uiSfx(this, 'uiSelect');
  }

  /**
   * W2: the three missions with their standing progress, in the LEDGER panel's bottom band (GL.LEDGER.missionsY..).
   *
   * Consistent rows (#495): ALL CAPS title on the left, one right cell that is either the progress bar (still active) or
   * the payout text (completed: "+60 XP +4"), never both. Titles are never ellipsized in practice: the widest real
   * title upper-cased is 138 px and the title cell is 138 px (guarded by a test); a pathological title is cut with "..".
   * Completed missions come first, then the fresh actives for context; a mission cannot be both.
   */
  _buildMissions() {
    this.missionObjs = [];
    try {
      const view = this.registry.get(REG.MISSIONS);
      // What this run actually earned, not what was handed out for the next one (CC Friday, W2): completed comes from
      // the same roll the awards were credited from.
      const completed = (view && Array.isArray(view.completed)) ? view.completed : [];
      const rows = (view && view.active) || [];
      if (!rows.length && !completed.length) return;
      const p = this.right;
      if (!p) throw new Error('GameOverScene._buildMissions: LEDGER panel missing - call after this.right exists');
      const doneRows = completed.slice(0, GL.LEDGER.missionRows).map((c) => ({
        title: String(c.title || '').toUpperCase(),
        reward: `${c.xp ? `+${c.xp} XP` : ''}${c.xp && c.shards ? ' ' : ''}${c.shards ? `+${c.shards}` : ''}`,
        color: 'lime',
        done: true,
      }));
      const activeRows = rows.slice(0, Math.max(0, GL.LEDGER.missionRows - doneRows.length)).map((row) => ({
        title: String(row.title || '').toUpperCase(),
        color: row.done ? 'lime' : 'text',
        done: Boolean(row.done),
        fraction: Math.max(0, Math.min(1, row.fraction || 0)),
      }));
      const listed = doneRows.concat(activeRows);
      const geom = GL.missionRows(listed.length);
      // A separator rule marks the group; the right-hand cells carry the rest of the grouping.
      const rule = this.add.graphics();
      rule.fillStyle(this.theme.color('cyan'), 0.35);
      rule.fillRect(GL.LEDGER.rule.x, GL.LEDGER.rule.y, GL.LEDGER.rule.w, GL.LEDGER.rule.h);
      p.add(rule);
      this.missionObjs.push(rule);
      listed.forEach((row, i) => {
        const r = geom[i];
        if (!r) return;
        const label = new NeonText(this, this.theme, r.title.x, r.title.y, ellipsize(row.title, r.title.w), {
          color: row.color, outline: 'none',
        });
        label.setAlpha(0.9);
        p.add(label);
        this.missionObjs.push(label);
        if (row.done && row.reward !== undefined && row.fraction === undefined) {
          // completed: the payout replaces the bar (a bar would be a lie at 0 or a tautology at 100)
          const pay = new NeonText(this, this.theme, r.cell.x + r.cell.w, r.cell.y, ellipsize(row.reward, r.cell.w), {
            color: 'lime', anchor: 'right', outline: 'none',
          });
          p.add(pay);
          this.missionObjs.push(pay);
          return;
        }
        const b = r.bar;
        const g = this.add.graphics();
        g.fillStyle(0x1a2b3a, 1);
        g.fillRect(b.x, b.y, b.w, b.h);
        const frac = Math.max(0, Math.min(1, row.fraction || 0));
        if (frac > 0) {
          g.fillStyle(row.done ? 0x9cff57 : this.theme.color('cyan'), 1);
          g.fillRect(b.x, b.y, Math.max(1, Math.round(b.w * frac)), b.h);
        }
        p.add(g);
        this.missionObjs.push(g);
      });
    } catch (e) { /* cosmetic */ }
  }

  /**
   * Chase stats for the finished run (all synchronous SaveStore scans, `excludeRunId` makes it correct whether or not the
   * run is already saved). Never throws.
   * @returns {{seedLine:string, seedKey:string, streak:number}}
   */
  _chase(rec) {
    const out = { seedLine: '', seedKey: 'amber', streak: 0 };
    const store = this.registry.get(REG.SAVE_STORE);
    if (!store || !rec || !rec.id || rec.id === 'none' || !rec.seed) return out;
    // A modded run (upgrades / boosts) competes on the OPEN board, a pure run on PURE (Ranking.competingBoard):
    // its seed best is judged against that board only. Daily best and the streak stay pure-only by construction
    // (an official Daily never takes upgrades), so a modded run simply never reaches the daily branch below.
    const board = competingBoard(rec) || undefined;
    const score = Number(rec.score) || 0;
    const line = (label, prev) => {
      if (!prev || score > prev.bestScore) return { text: `NEW ${label} BEST`, key: 'lime' };
      return { text: `${label} BEST ${fmtInt(prev.bestScore)}`, key: 'amber' };
    };
    try {
      // D6: seed-best compares only within the same biome mask. Without the scope, a mask-31 run
      // would be judged against mask-0 runs and report a "NEW SEED BEST" it never set.
      const prev = store.getSeedStats(rec.seed, { excludeRunId: rec.id, biomeMask: Number(rec.biomeMask) || 0, board });
      const l = line('SEED', prev);
      out.seedLine = l.text;
      out.seedKey = l.key;
    } catch (e) { /* cosmetic */ }
    try {
      // Decisions 1/2: only the OFFICIAL Daily is judged against TODAY'S BEST and shows the streak. A
      // practice run (a typed daily seed) keeps the ordinary seed-best line above, within its own mask.
      const daily = DailyPatch.getDailyInfo(new Date(rec.startedAt || Date.now()));
      if (daily.seed === rec.seed && isOfficialDaily(rec)) {
        // the official Daily: today's best replaces the generic seed line
        const draft=rec.dailyMode==='draft';
        const l = line(draft?'DRAFT':"TODAY'S", store.getDailyStats(
          new Date(rec.startedAt || Date.now()),{excludeRunId:rec.id,mode:draft?'draft':'classic'}));
        out.seedLine = l.text;
        out.seedKey = l.key;
        const st = store.getDailyStreak(Date.now());
        out.streak = (st && st.streak) || 0;
      }
    } catch (e) { /* cosmetic */ }
    return out;
  }

  _buildChaseLines(panel, chase) {
    if (!chase.seedLine) return;
    const t = new NeonText(this, this.theme, GL.REPORT.chase.x + GL.REPORT.chase.w, GL.REPORT.chase.y, ellipsize(chase.seedLine, GL.REPORT.chase.w), { color: chase.seedKey, anchor: 'right', outline: 'none' });
    panel.add(t);
    if (chase.seedKey === 'lime') this.tweens.add({ targets: t, alpha: { from: 1, to: 0.5 }, duration: 320, yoyo: true, repeat: -1 });
  }

  // ------------------------------------------------------------ progression (W1)

  /**
   * One Resonance row under the buttons: XP earned in this run, the level bar, and on a level-up the
   * "SYNC LEVEL n" line plus what unlocked. Cosmetic only — Retry remains frame-one responsive and
   * cancels the count-up tween. Never throws, and renders nothing when no awards were published.
   */
  _buildProgression() {
    const theme = this.theme;
    const awards = this.registry.get(REG.LAST_AWARDS) || null;
    if (!awards || !awards.xp || !awards.xp.total) return;
    // The XP / Sync band (GL.XP): one text row, then a full-width 2 px bar; nothing else shares it.
    const XPL = this.GO.XP;
    const y = XPL.textY;
    const xp = awards.xp;
    const prog = awards.progress || { level: 1, ratio: 0, xpToNext: 0 };
    const label = awards.leveledTo ? `SYNC LEVEL ${awards.leveledTo}` : `SYNC LEVEL ${prog.level}`;
    this.xpText = new NeonText(this, theme, XPL.xp.x, y, `+${fmtInt(xp.total)} XP`, { color: 'amber', outline: 'none' });
    this.levelText = new NeonText(this, theme, XPL.level.x, y, label, { color: awards.leveledTo ? 'lime' : 'cyan', outline: 'none' });
    this.rewardsText = new NeonText(this, theme, XPL.rewards.x + XPL.rewards.w, y, this._rewardsLine(awards), {
      color: awards.leveledTo ? 'lime' : 'text', anchor: 'right', outline: 'none',
    });
    if (!awards.leveledTo) this.rewardsText.setAlpha(0.7);

    // Resonance bar: full width under the text row; fills with the level ratio.
    const barX = XPL.bar.x, barY = XPL.bar.y, barW = XPL.bar.w, barH = XPL.bar.h;
    this.resonance = this.add.graphics();
    const paint = (pal) => {
      if (!this.resonance) return;
      this.resonance.clear();
      this.resonance.fillStyle(pal.bg, 1);
      this.resonance.fillRect(barX, barY, barW, barH);
      const w = Math.max(0, Math.min(1, prog.ratio || 0));
      this.resonance.fillStyle(awards.leveledTo ? pal.amber : pal.lime, 1);
      this.resonance.fillRect(barX, barY, Math.round(barW * w), barH);
      this.resonance.lineStyle(1, pal[awards.leveledTo ? 'amber' : 'cyan'], 0.6);
      this.resonance.strokeRect(barX - 0.5, barY - 0.5, barW + 1, barH + 1);
    };
    paint(theme.pal);
    this.unbindBar = theme.bind(paint);

    // Crisp bar start: brief pulse on a level-up, but nothing blocks input and Retry cancels it.
    if (awards.leveledTo) {
      this.pulse = this.tweens.addCounter({
        from: 0, to: 1, duration: 420, yoyo: false,
        onUpdate: (t) => {
          if (this.rewardsText) this.rewardsText.setAlpha(0.55 + 0.45 * Math.abs(1 - 2 * t.getValue()));
        },
      });
    }
  }

  /**
   * W5: announce achievements unlocked by this run, in the top-left band the header leaves free.
   *
   * Fades out rather than lingering, so it does not sit under the leaderboard while the player reads the
   * panel. The tween is removed on shutdown like the resonance pulse, and nothing here blocks input.
   */
  _buildAchievementToast() {
    const awards = this.registry.get(REG.LAST_AWARDS) || null;
    const layout = toastLayout(awards ? awards.achievements : null, { ellipsize });
    if (!layout) return;
    // AchievementsLayout's box starts at y 14 (shared with other screens); Game Over lifts it by 10 so it ends above the
    // promoted crash-cause line (GL.TOAST).
    const lift = 14 - GL.TOAST.y;
    this.toast = layout.lines.map((it) => {
      return new NeonText(this, this.theme, it.x, it.y - lift, it.text, { color: it.color, outline: 'dark', alpha: it.alpha });
    });
    // 6.5 s: long enough to read a name and its description on the screen a player stares at after a
    // crash, short enough that it is gone before they pick a button.
    this.toastFade = this.tweens.add({
      targets: this.toast, alpha: 0, delay: 6500, duration: 700,
      onComplete: () => { for (const t of this.toast) t.destroy(); this.toast = []; },
    });
  }

  /** @returns {string} short "what unlocked" line, or the "next level" hint. */
  _rewardsLine(awards) {
    if (awards.leveledTo && Array.isArray(awards.rewardsEarned)) {
      const bits = [];
      // A new biome is the biggest unlock, so it goes first and is never cut: the line is limited to 280 px,
      // and a biome listed after a cosmetic or a boost lost its name to the ".." on a double level-up.
      const biomes = biomeOnlineLine(awards.rewardsEarned.filter((r) => r && r.biome).map((r) => r.biome), this && this.registry);
      for (const reward of awards.rewardsEarned) {
        if (!reward) continue;
        // Label the cosmetic as an unlock: a bare "TRAIL-CYAN" reads like a leftover id, not something
        // the player just earned (CC Friday's PR #17 note). Boosts stay bare-but-dashed for width.
        if (reward.cosmetic) bits.push(`UNLOCKED ${String(reward.cosmetic).toUpperCase().replace(/-/g, ' ')}`);
        if (reward.boost) bits.push(String(reward.boost).toUpperCase());
      }
      if (biomes) return withTail(biomes, bits.join(' / '), 280);
      if (bits.length) return ellipsize(bits.join(' / '), 280);
    }
    if (awards.leveledTo && awards.rewards) {
      const bits = [];
      if (awards.rewards.title) bits.push(String(awards.rewards.title).toUpperCase());
      if (awards.rewards.cosmetic) bits.push(String(awards.rewards.cosmetic).toUpperCase());
      if (awards.rewards.biome) return withTail(biomeOnlineLine([awards.rewards.biome], this && this.registry), bits.join(' / '), 280);
      if (bits.length) return ellipsize(bits.join(' / '), 280);
    }
    const toNext = awards.progress ? awards.progress.xpToNext : 0;
    if (toNext > 0) return this._nextUnlockLine(awards.progress, toNext);
    return 'MAX SYNC';
  }

  /**
   * NEXT UNLOCK teaser: "<N> XP TO <biome | LVL n: cosmetic | boost | title>" (NextUnlock.js decides which, and cuts).
   * Names come from the same sources the rest of the game uses: biome labels, the shop catalogue, BOOST_DEFS.
   */
  _nextUnlockLine(progress, toNext) {
    try {
      const levels = ((this.registry.get(REG.CONTENT) || {}).progression || {}).levels;
      const next = nextLevelRow(progress && progress.level, levels);
      const names = {
        biome: (id) => biomeLabel(id, this.registry),
        cosmetic: (id) => { const item = shopItem(id); return item && item.name ? item.name : String(id || '').replace(/-/g, ' '); },
        boost: (id) => { const def = BOOST_DEFS[id]; return def && def.name ? def.name : String(id || ''); },
      };
      const line = nextUnlockLine({ xpToNext: toNext, next, names, maxPx: 280, measure: measureText, ellipsize });
      if (line) return line;
    } catch (e) { /* fall through to the plain line */ }
    return `${fmtInt(toNext)} XP TO NEXT`;
  }

  /**
   * RETRY (dominant: 232 px wide, 28 px tall, a scale-2 label on the bright primary face) with the two quiet exits.
   * No per-button key hints: the one control-hint line (RETRY_FOOTER) names the keys.
   */
  _buildButtons() {
    const theme = this.theme;
    const P = this.GO.PRIMARY;
    const defs = [
      { r: P.retry, label: 'RETRY', color: 'lime', fn: () => this.retry(), primary: true },
      { r: P.newSeed, label: 'NEW SEED', color: 'cyan', fn: () => this.newSeed() },
      { r: P.title, label: 'TITLE', color: 'magenta', fn: () => this.toTitle() },
    ];
    this.buttons = defs.map((d) => new Button(this, theme, {
      x: d.r.x, y: d.r.y, w: d.r.w, h: d.r.h, label: d.label, color: d.color, onClick: d.fn,
      scale: d.primary || this.compact ? GL.RETRY_LABEL_SCALE : 1, primary: d.primary === true,
    }));
  }

  /**
   * The MORE strip: the secondary tools in one row, every label "KEY NAME" so the hotkey is on the button
   * (H POSTCARD, M MONTAGE, G GHOSTS, L LOCAL RANKS, C CRASH COACH, T TAKEOVER). Each button only exists when its tool
   * does (ghost / replay tools need this run's tape). All hotkeys are owned by MenuInput / the tool hooks and keep
   * working whether or not the strip is drawn; the strip hides during initials entry (those keys are letters there).
   */
  _buildMoreStrip() {
    const theme = this.theme;
    const tape = this.registry.get(REG.LAST_GHOST_TAPE);
    const hasTape = Boolean(tape && tape.runId === this.rec.id);
    const style = sanitizeMontageStyle((this.registry.get(REG.SETTINGS) || {}).cemeteryMontage);
    this.montageBest = false;
    const hooks = this.toolHooks || null;
    // [id, label, size label (widest variant), colour, action, exists]
    const defs = [
      ['highlight', 'H POSTCARD', 'H POSTCARD', 'lime', () => hooks && hooks.share && hooks.share(), Boolean(hooks)],
      ['montage', 'M MONTAGE', 'M NEW BEST', 'lime', () => this._openMontage(), hasTape && style !== 'off'],
      ['ghost', 'G GHOSTS', 'G GHOSTS', 'magenta', () => this._openGhosts(), hasTape && Boolean(this.registry.get(REG.GHOSTS))],
      ['localRanks', 'L LOCAL RANKS', 'L LOCAL RANKS', 'cyan', () => this._openLocalRankings(), true],
      ['coach', 'C CRASH COACH', 'C CRASH COACH', 'amber', () => hooks && hooks.coach && hooks.coach.open(), Boolean(hooks && hooks.coach)],
      ['takeover', 'T TAKEOVER', 'T TAKEOVER', 'amber', () => hooks && hooks.open && hooks.open(), Boolean(hooks)],
    ].filter((d) => d[5]);
    const strip = this.compact ? null : GL.moreStrip(defs.map((d) => d[2]));
    this.moreBtns = [];
    defs.forEach((d, i) => {
      // Compact (#496): the tools live in the TOOLS overlay grid (32 px cells, positioned by _layoutTools).
      const r = strip ? strip[i].rect : { x: 0, y: 0, w: 100, h: GL.COMPACT_MIN };
      const b = new Button(this, theme, { x: r.x, y: r.y, w: r.w, h: r.h, label: d[1], color: d[3], onClick: this.compact ? () => { this._closeTools(); d[4](); } : d[4] });
      this.moreBtns.push({ id: d[0], btn: b });
      if (this.compact) this._addTool(d[0], b);
      if (d[0] === 'highlight') this.highlightBtn = b;
      else if (d[0] === 'montage') this.montageBtn = b;
      else if (d[0] === 'ghost') this.ghostBtn = b;
      else if (d[0] === 'localRanks') this.localRanksBtn = b;
      else if (d[0] === 'coach') this.coachBtn = b;
      else if (d[0] === 'takeover') this.takeoverBtn = b;
    });
    this._syncMoreStrip();
  }

  /** Strip buttons follow the same gates as their hotkeys: hidden during initials entry, dimmed while a modal is open. */
  _syncMoreStrip() {
    if (!this.moreBtns) return;
    const typing = Boolean(this.entry);
    if (this.toolsBtn && this.toolsBtn.scene && this.toolsBtn.visible === typing) this.toolsBtn.setVisible(!typing);
    if (typing) this._closeTools();
    for (const { id, btn } of this.moreBtns) {
      if (!btn || !btn.scene) continue;
      if (btn.visible === typing) btn.setVisible(!typing);
      if (id === 'highlight') {
        const dis = !highlightShareAllowed(this);
        if (btn.disabled !== dis) btn.setDisabled(dis);
      }
    }
  }

  // ------------------------------------------------------------ compact TOOLS overlay (#496)

  /** The hidden layer that holds the TOOLS grid: a dim that closes on tap, then (added later) the panel and 32 px buttons. */
  _initToolsLayer() {
    this.toolLayer = this.add.container(0, 0).setDepth(420).setVisible(false);
    this.toolDim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, this.theme.color('bg'), 0.78).setOrigin(0, 0).setInteractive();
    this.toolDim.on('pointerdown', () => this._closeTools());
    this.toolLayer.add(this.toolDim);
  }

  /** Register a tool button (already built at any size) in the overlay layer. */
  _addTool(id, btn) {
    if (!this.toolLayer) return;
    this.toolLayer.add(btn);
    this.toolBtns.push({ id, btn });
  }

  /** Build SHOP + BACK + the TOOLS toggle, then pack every tool button into the 3-column grid. */
  _layoutTools() {
    const theme = this.theme;
    if (this.rec && this.rec.dailyMode !== 'draft') {
      const shop = new Button(this, theme, { x: 0, y: 0, w: 100, h: GL.COMPACT_MIN, label: 'B SHOP', color: 'amber', onClick: () => { this._closeTools(); this._openShop({ requested: true }); } });
      this._addTool('shop', shop);
    }
    const ORDER = ['highlight', 'montage', 'ghost', 'localRanks', 'coach', 'takeover', 'copy', 'report', 'shop'];
    const tools = this.toolBtns.slice().sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
    const T = GL.compactToolsLayout(tools.length);
    this.toolPanel = new Panel(this, theme, { x: T.panel.x, y: T.panel.y, w: T.panel.w, h: T.panel.h, color: 'cyan', title: 'TOOLS', fillAlpha: 1 });
    this.toolLayer.add(this.toolPanel);
    this.toolLayer.sendToBack(this.toolPanel);
    this.toolLayer.sendToBack(this.toolDim);
    tools.forEach((t, i) => { const r = T.cells[i]; t.btn.setPosition(r.x, r.y).resize(r.w); });
    const back = new Button(this, theme, { x: T.back.x, y: T.back.y, w: T.back.w, h: T.back.h, label: 'BACK', color: 'magenta', scale: 2, onClick: () => this._closeTools() });
    this.toolLayer.add(back);
    const tg = this.GO.toggles.tools;
    this.toolsBtn = new Button(this, theme, { x: tg.x, y: tg.y, w: tg.w, h: tg.h, label: 'TOOLS', color: 'cyan', scale: 2, onClick: () => this._openTools() });
  }

  _openTools() {
    if (!this.toolLayer || this.toolsOpen || this.entry || this.shopOpen || this.ghostView || this.takeoverPicker || this.coachView || this.leaving || !this.alive) return;
    this.toolsOpen = true;
    this.toolLayer.setVisible(true);
  }

  _closeTools() {
    if (!this.toolsOpen) return;
    this.toolsOpen = false;
    if (this.toolLayer && this.toolLayer.scene) this.toolLayer.setVisible(false);
  }

  // ------------------------------------------------------------ leaderboard / entry

  _loadBoard() {
    const rec = this.rec;
    const store = this.registry.get(REG.SAVE_STORE);
    const safe = (fn, fallback) => {
      try {
        return Promise.resolve(fn()).catch(() => fallback);
      } catch (e) {
        return Promise.resolve(fallback);
      }
    };
    this._loadBest(store, rec, safe);
    // A run is judged on the board it COMPETES on (Ranking.competingBoard): a modded run (upgrades / boosts) on
    // OPEN, a pure run on PURE (its result is also listed on OPEN). Initials entry, the top-10 and the shown
    // board all use that one board. The decision comes from Ranking.js, not from a flag test here.
    const draft=rec.dailyMode==='draft';
    const modded = boardsModded(rec);
    const when=new Date(rec.startedAt||Date.now());
    Promise.all([
      safe(() => draft ? store.qualifiesForDailyDraftTop10(rec.score,when)
        : store.qualifiesForTop10(rec.score, rec), false),
      safe(() => draft ? store.getDailyDraftLeaderboard(10,when)
        : store.getLeaderboard(10, { board: competingBoard(rec) || undefined }), []),
    ]).then(([qualifies, rows]) => {
      if (!this.alive || this.leaving) return;
      this._reportBoardPending=false;
      this.reportBtn?.setDisabled(false);
      this.rows = Array.isArray(rows) ? rows : [];
      const already = this.rows.some((r) => r.id === rec.id);
      const worthy = this.rows.length >= 3 || (rec.score || 0) >= 200;
      if (qualifies && worthy && !already && (rec.score || 0) > 0 && rec.cause !== 'quit') this._showEntry();
      else this._showBoard(already ? rec.id : undefined, modded);
    });
  }

  /**
   * Compare this run with the device best (all stored runs except this one). Cosmetic, async, never blocks.
   *
   * Each run is compared only with runs on the board it competes on (Ranking.js `sameBoardAs`): a modded run
   * with the OPEN board, a pure run with PURE. A pure player is never told they were "8,400 M SHORT OF" an
   * upgraded or Head Start run's distance (audit F-LEAD-2); the purist's personal ladder stays pure.
   */
  _loadBest(store, rec, safe) {
    const draft=rec.dailyMode==='draft';
    const modded = boardsModded(rec);
    safe(() => draft ? store.getDailyDraftLeaderboard(1000,new Date(rec.startedAt||Date.now()))
      : store.getRecentRuns(1000), []).then((all) => {
      const runs = draft||!Array.isArray(all) ? all : all.filter(sameBoardAs(rec));
      if (!this.alive || !Array.isArray(runs) || rec.cause === 'quit' && !(rec.score > 0)) return;
      const others = runs.filter((r) => r && r.id !== rec.id);
      if (!others.length) return;
      const bestM = Math.max(...others.map((r) => r.distanceM || 0));
      const bestS = Math.max(...others.map((r) => r.score || 0));
      const m = rec.distanceM || 0;
      let l1;
      let l2;
      let key;
      if (m > bestM || (rec.score || 0) > bestS) {
        // the chase line above already says NEW SEED / TODAY'S BEST (a score best): a second "score best" line is noise
        if (m <= bestM && this.chase && this.chase.seedKey === 'lime') return;
        // name the metric: the chase line above (seed / today's best) is a SCORE best, this one compares with the device
        l1 = m > bestM ? 'DISTANCE BEST!' : 'SCORE BEST!';
        l2 = m > bestM ? `PREV ${fmtInt(bestM)} M` : `PREV ${fmtInt(bestS)} PTS`;
        key = 'lime';
      } else {
        l1 = `${fmtInt(bestM - m)} M SHORT OF`;
        l2 = 'DISTANCE BEST';
        key = 'amber';
      }
      const B = GL.REPORT;
      const a = new NeonText(this, this.theme, B.best1.x + B.best1.w, B.best1.y, ellipsize(l1, B.best1.w), { color: key, anchor: 'right', outline: 'none' });
      const b = new NeonText(this, this.theme, B.best2.x + B.best2.w, B.best2.y, ellipsize(l2, B.best2.w), { color: 'text', anchor: 'right', outline: 'none' });
      b.setAlpha(0.7);
      this.summaryC.add([a, b]);
      if (key === 'lime') {
        if (m > bestM) this._montageBest();
        this.tweens.add({ targets: a, alpha: { from: 1, to: 0.4 }, duration: 260, yoyo: true, repeat: -1 });
        uiSfx(this, 'newBest');
        if (typeof this._fanfare === 'function') this._fanfare('best');
      }
    });
  }

  _showEntry() {
    const theme = this.theme;
    // The details tab (R REPORT, COPY) is not reachable while typing; the summary is the tab that stays up.
    if (this.tab && this.tab !== 'summary') this._setTab('summary');
    this.board.setVisible(false);
    this.boardBtn?.setVisible(false);
    // The entry needs the ledger's whole body: the missions step aside until it closes (GL.LEDGER.entry).
    for (const o of this.missionObjs || []) { try { if (o.scene) o.setVisible(false); } catch (e) { /* cosmetic */ } }
    // A boosted run only ever qualifies for the MODDED board (see _resolveBoard), so say so.
    this.right.setColorKey('lime').setTitle(boardsModded(this.rec) ? 'NEW OPEN TOP 10!' : 'NEW PURE TOP 10!');
    const last = (this.registry.get(REG.SETTINGS) || {}).lastInitials || '';
    const E = GL.LEDGER;
    const cx = Math.round(E.entryLabel.x + E.entryLabel.w / 2);
    this.entryGroup = [];
    const t1 = new NeonText(this, theme, cx, E.entryLabel.y, 'ENTER YOUR INITIALS', { color: 'lime', anchor: 'center', outline: 'none' });
    this.right.add(t1);
    this.entry = new InitialsEntry(this, theme, {
      x: E.entry.x, y: E.entry.y, w: E.entry.w, length: INITIALS_LENGTH, initial: last, color: 'lime', compact: this.compact, onSubmit: (v) => this.saveEntry(v),
    });
    this.right.add(this.entry);
    this.entryGroup = [t1];
    this.input_.rawKeyHandler = (e) => this._rawKey(e);
    this.reportBtn?.setDisabled(true); // never route report hotkeys through initials entry
    // While typing, keyboard B is a letter, not the shop key, so the hint would be a lie (audit UI-A).
    // _leaveEntry() puts it back once the entry is saved or skipped. The offer slot is empty during entry.
    this._hideShopHint();
    if (typeof this._hideNudge === 'function') this._hideNudge();
    this._syncMoreStrip();
    // ONE hint line, and RETRY itself says what Space does here (it saves first).
    this.footer.setText(ENTRY_FOOTER);
    this._retryHint('SAVE + RETRY');
    uiSfx(this, 'combo');
    if (typeof this._fanfare === 'function') this._fanfare('rank');
  }

  _rawKey(e) {
    if (typeof this.skipReveal === 'function') this.skipReveal();
    if (e.key === ' ') {
      if (!e.repeat) this.retry();
      return true;
    }
    if (e.key === 'Enter') {
      if (!e.repeat) this.entry.submit();
      return true;
    }
    if (e.key === 'Escape') {
      if (!e.repeat) this.skipEntry();
      return true;
    }
    const arrow = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (arrow) {
      this.entry.handleAction(arrow);
      return true;
    }
    this.entry.handleKey(e);
    return true; // swallow everything else while typing
  }

  _leaveEntry() {
    if (this.entry) this.entry.destroy();
    this.entry = null;
    this.reportBtn?.setDisabled(false);
    for (const t of this.entryGroup || []) t.destroy();
    this.entryGroup = [];
    this.input_.rawKeyHandler = null;
    this.footer.setText(RETRY_FOOTER);
    this._retryHint('RETRY');
    for (const o of this.missionObjs || []) { try { if (o.scene) o.setVisible(true); } catch (e) { /* cosmetic */ } }
    if (this._anythingAffordable()) this._buildShopHint();
    if (typeof this._syncNudge === 'function') this._syncNudge();
    this._syncMoreStrip();
  }

  /** RETRY's own label (it says SAVE + RETRY while the initials entry is open). */
  _retryHint(text) {
    const b = this.buttons && this.buttons[0];
    if (b && typeof b.setLabel === 'function') b.setLabel(text);
  }

  skipEntry() {
    if (!this.entry) return;
    this._leaveEntry();
    this._showBoard(undefined, boardsModded(this.rec));
    this._resumeShopAutoprompt();
  }

  /**
   * Persist initials. Never throws; resolves true on success.
   * @param {string} initials
   * @returns {Promise<boolean>}
   */
  async _persist(initials) {
    if (this.saved) return true;
    const store = this.registry.get(REG.SAVE_STORE);
    try {
      const status = await store.setInitials(this.rec.id, initials);
      if (status === undefined && store.getRunPersistence?.(this.rec.id) === 'unknown') return false;
      this.saved = true;
      this.rec.initials = initials;
      updateSetting(this.game, 'lastInitials', initials);
      return true;
    } catch (e) {
      console.warn('[BitstreamBluffs] could not save initials', e);
      return false;
    }
  }

  async saveEntry(initials) {
    if (!this.entry || this.leaving) return;
    const modded = boardsModded(this.rec);
    const draft=this.rec.dailyMode==='draft';
    this._leaveEntry();
    this.right.setColorKey('cyan').setTitle(draft?'DAILY DRAFT':modded ? 'OPEN' : 'PURE');
    const ok = await this._persist(initials);
    if (!this.alive || this.leaving) return;
    let rows = this.rows;
    if (ok) {
      try {
        const store = this.registry.get(REG.SAVE_STORE);
        rows = (await (draft?store.getDailyDraftLeaderboard(10,new Date(this.rec.startedAt||Date.now()))
          :store.getLeaderboard(10, { board: competingBoard(this.rec) || undefined }))) || [];
      } catch (e) {
        rows = this.rows;
      }
      if (!rows.some((r) => r.id === this.rec.id)) {
        rows = [...rows, { ...this.rec, initials }].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 10);
      }
      uiSfx(this, 'powerup');
    } else {
      uiSfx(this, 'uiBack');
    }
    if (!this.alive || this.leaving) return;
    this.rows = rows;
    this._showBoard(ok ? this.rec.id : undefined, modded);
    this._resumeShopAutoprompt();
  }

  /**
   * @param {string} [highlightId] this run's record id, if it is on the board being shown
   * @param {boolean} [modded] the run is modded, so the rows are the OPEN board (otherwise PURE)
   */
  _showBoard(highlightId, modded) {
    this.board.setVisible(true);
    // The ledger panel shows GL.LEDGER.boardRows rows: the top of the board, or - when this run ranks lower - the
    // window around it, numbered with its true ranks.
    const n = GL.LEDGER.boardRows;
    const all = Array.isArray(this.rows) ? this.rows : [];
    const at = highlightId === undefined ? -1 : all.findIndex((r) => r && r.id === highlightId);
    const start = at < n ? 0 : Math.min(at - 2, Math.max(0, all.length - n));
    this.board.rankBase = start;
    this.board.setEntries(all.slice(start, start + n), highlightId);
    const draftRun = this.rec?.dailyMode === 'draft';
    this.viewBoard = draftRun ? null : (modded ? BOARD_OPEN : BOARD_PURE);
    if (this.boardBtn) {
      this.boardBtn.setVisible(!draftRun);
      this.boardBtn.setLabel(modded ? 'PURE' : 'OPEN'); // names the board it switches to
    }
    // Label the board the rows actually came from. A boosted run reading "TOP 10" over the MODDED board
    // would be a lie about which list the player is looking at.
    const title = this.rec?.dailyMode==='draft'
      ? (highlightId?'DAILY DRAFT // YOU MADE IT':'DAILY DRAFT // TOP 10')
      : modded
        ? (highlightId ? 'OPEN // YOU MADE IT' : 'OPEN // TOP 10')
        : (highlightId ? 'PURE // YOU MADE IT' : 'PURE // TOP 10');
    const store = this.registry?.get(REG.SAVE_STORE);
    const runId = this.rec?.id;
    const prefix = this.rec?.dailyMode === 'draft' ? 'DAILY DRAFT' : modded ? 'OPEN' : 'PURE';
    const persistence = store?.getRunPersistence?.(runId);
    const display = status => status === 'session-only' ? prefix + ' // SESSION ONLY'
      : status === 'pending' ? prefix + ' // SAVING' : title;
    this.right.setTitle(display(persistence));
    if (persistence === 'pending') {
      const token = {};
      this._boardPersistenceToken = token;
      store.whenRunSettled(runId).then(status => {
        if (this.alive && !this.leaving && !this.entry &&
            this.rec?.id === runId && this._boardPersistenceToken === token)
          this.right.setTitle(display(status));
      });
    } else this._boardPersistenceToken = null;
    this.modded = modded === true;
  }

  /**
   * Show the other ledger board (OPEN <-> PURE) without touching the run's own record or its initials entry.
   * @param {string} [board] 'open' | 'pure'; omitted = toggle
   * @returns {void}
   */
  _toggleBoardView(board) {
    if (this.entry || this.shopOpen || this.leaving || !this.alive || this.rec?.dailyMode === 'draft') return;
    const want = board === BOARD_OPEN || board === BOARD_PURE ? board : (this.viewBoard === BOARD_OPEN ? BOARD_PURE : BOARD_OPEN);
    if (want === this.viewBoard) return;
    const store = this.registry.get(REG.SAVE_STORE);
    const token = (this._boardViewToken = (this._boardViewToken || 0) + 1);
    uiSfx(this, 'uiSelect');
    Promise.resolve().then(() => store.getLeaderboard(10, { board: want })).catch(() => []).then((rows) => {
      if (!this.alive || this.leaving || this.entry || token !== this._boardViewToken) return;
      this.rows = Array.isArray(rows) ? rows : [];
      this._showBoard(this.rows.some((r) => r.id === this.rec.id) ? this.rec.id : undefined, want === BOARD_OPEN);
    });
  }

  // ------------------------------------------------------------ W4.1 shop autoprompt

  /**
   * Footer hint + the auto-open timer.
   *
   * Marvin's request (via CC Friday, notes/cc-friday-shop-popup*.txt) is that a player who can buy
   * something is told so and taken there. CC's amendment fixed the frequency: the POPUP fires only when
   * this run newly made something affordable, but the HINT stays up whenever anything is affordable, so a
   * stockpile player can still open the shop on demand.
   */
  _buildShopAccess() {
    this.shopOpen = false;
    this.shopTimer = null;
    this.shopView = null;
    this.shopDim = null;
    this.shopHint = null;
    // Read the profile fresh: the registry value was set when this run was credited, so its bank already
    // includes this run's shards.
    const affordable = this._anythingAffordable();
    if (affordable) this._buildShopHint();

    // The popup decision was made by ProgressionService at credit time (it is the only place both the
    // before and after states are known), and published on the awards view.
    const awards = this.registry.get(REG.LAST_AWARDS) || null;
    // One contextual shop offer per screen (DESIGN.md): when the popup fires it IS the offer, so the quiet
    // upgrade nudge never shows alongside it (nor after it closes).
    this.nudgeSuppressed = Boolean(awards && awards.shopAutoprompt);
    if (typeof this._syncNudge === 'function') this._syncNudge();
    if (!awards || !awards.shopAutoprompt) return;

    // A tapped/clicked screen or any keypress before the timer fires cancels it: the player is already
    // playing, and a panel appearing over a run they just restarted would be a bug report.
    this.shopTimer = this.time.delayedCall(SHOP_PROMPT_MS, () => {
      this.shopTimer = null;
      if (!this.alive || this.leaving) return;
      // A run that also makes the Top-10 is under initials entry right now. Remember the popup instead of
      // dropping it: _resumeShopAutoprompt() opens it once the entry is saved or skipped.
      if (this.entry) { this.shopPending = true; return; }
      if (this.shopOpen) return;
      this._openShop();
    });
    // Do not keep the scene alive on this timer alone.
    this.shopTimer.paused = false;
  }

  /**
   * Is anything in the shop buyable right now?
   * @returns {boolean}
   */
  _anythingAffordable() {
    try {
      return canAffordAnything(shopState(this.registry.get(REG.PROFILE)));
    } catch (e) {
      return false;
    }
  }

  /**
   * The quiet "B / LB SHOP" line, centred in the ONE reserved offer slot (GL.OFFER).
   *
   * Exactly one contextual offer ever occupies the slot: the autoprompt popup (which hides the slot), the upgrade nudge,
   * or this hint - and later Teach-it / double Shards. `_syncNudge` replaces the hint with the nudge; neither shows
   * during initials entry or while the shop is open.
   */
  _buildShopHint() {
    // Never during initials entry: B types a letter there (audit UI-A).
    if (this.shopHint || this.entry || this.compact) return; // compact: no 12 px offer slot, SHOP is a tool
    this.shopHint = new NeonText(this, this.theme, GAME_WIDTH / 2, GL.OFFER.y + GL.OFFER.h / 2, SHOP_HINT, {
      color: 'amber', anchor: 'center', vAnchor: 0.5, outline: 'none',
    });
    this.shopHint.setAlpha(0.85);
    if (typeof this._syncOfferPlate === 'function') this._syncOfferPlate();
  }

  /**
   * The Game Over upgrade nudge (UpgradeNudge.js): ONE line in the offer slot, which it replaces the SHOP hint in
   * while shown. It is not modal and never touches retry. A click on the slot (or B / LB, as for the hint) opens the
   * shop. Hidden during initials entry and while the shop is open, and never shown when the autoprompt popup fires
   * (`nudgeSuppressed`).
   * @returns {void}
   */
  _syncNudge() {
    this._hideNudge();
    if (this.compact) return; // compact: SHOP lives in the TOOLS grid (a 12 px offer line is not a touch target)
    if (this.nudgeSuppressed || this.entry || this.shopOpen || !this.alive || this.leaving || !this.footer) return;
    let nudge = null;
    try { nudge = upgradeNudge(this.registry.get(REG.PROFILE)); } catch (e) { nudge = null; }
    if (!nudge) return;
    // The slot carries the offer AND its key (B / LB), so the one control-hint line need not.
    const room = GL.OFFER.w - 16 - measureText(`  ${SHOP_HINT}`);
    const text = `${ellipsize(nudge.text, room)}  ${SHOP_HINT}`;
    this._hideShopHint(); // the nudge is the shop offer now; B / LB still opens it
    this.nudgeText = new NeonText(this, this.theme, GAME_WIDTH / 2, GL.OFFER.y + GL.OFFER.h / 2, text, {
      color: nudge.kind === 'next' ? 'lime' : 'amber', anchor: 'center', vAnchor: 0.5, outline: 'none',
    });
    this.nudgeZone = this.add.zone(GL.OFFER.x, GL.OFFER.y, GL.OFFER.w, GL.OFFER.h).setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    this.nudgeZone.on('pointerdown', () => { if (this.alive && !this.leaving && !this.entry) this._openShop({ requested: true }); });
    this.nudge = nudge;
    if (typeof this._syncOfferPlate === 'function') this._syncOfferPlate();
  }

  /** @returns {void} */
  _hideNudge() {
    if (!this.nudgeText && !this.nudgeZone) return;
    for (const o of [this.nudgeText, this.nudgeZone]) {
      try { if (o) o.destroy(); } catch (e) { /* already gone */ }
    }
    this.nudgeText = null;
    this.nudgeZone = null;
    this.nudge = null;
    if (typeof this._syncOfferPlate === 'function') this._syncOfferPlate();
  }

  /** @returns {void} */
  _hideShopHint() {
    if (!this.shopHint) return;
    this.shopHint.destroy();
    this.shopHint = null;
    if (typeof this._syncOfferPlate === 'function') this._syncOfferPlate();
  }

  /** The dark-glass plate behind the offer slot: drawn only while an offer is in it (an empty slot stays empty). */
  _syncOfferPlate() {
    const g = this._offerPlate;
    if (!g || !g.scene) return;
    const on = Boolean(this.shopHint || this.nudgeText);
    g.setVisible(on);
    g.clear();
    if (!on) return;
    const pal = this.theme.pal;
    const O = GL.OFFER;
    g.fillStyle(pal.bg, 0.7);
    g.fillRect(O.x, O.y, O.w, O.h);
    g.lineStyle(1, this.nudge && this.nudge.kind === 'next' ? pal.lime : pal.amber, 0.45);
    g.strokeRect(O.x + 0.5, O.y + 0.5, O.w - 1, O.h - 1);
  }

  /**
   * Open the Shard Shop over Game Over.
   *
   * The shop is reachable from PROFILE at the Title screen, which stays true (Marvin: no Title menu item).
   * This is the same ShopView, so a purchase here behaves identically — including persisting — and closing
   * it lands back on Game Over with its buttons untouched.
   *
   * Decision 7: `requested` (B / LB) opens it armed, so Enter / pad A buy at once. The autoprompt opens it
   * unarmed for SHOP_ARM_MS (see there); until then the footer keeps its retry line, which is what Enter does.
   * @param {{requested?:boolean}} [o]
   * @returns {void}
   */
  _openShop(o = {}) {
    if (this.shopOpen || !this.alive || this.leaving) return;
    this._cancelShopAutoprompt();
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.shopOpen = true;
    this.shopArmed = false;
    // "SHOP: B / LB" reads as "open the shop" while it is open; _closeShop re-measures and puts it back.
    this._hideShopHint();
    if (typeof this._hideNudge === 'function') this._hideNudge();
    // An interactive full-screen dim under the panel (depth 400 < the panel's 500), as Title and Pause do:
    // without it a click on empty panel space fell through to RETRY / NEW SEED / TITLE (audit U4b). It is
    // inert on purpose; Esc / pad B / the shop's BACK close the shop.
    this.shopDim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setOrigin(0, 0).setDepth(400).setInteractive();
    this.shopView = new ShopView(this, this.theme, { onClose: () => this._closeShop() });
    if (o && o.requested === true) {
      this._armShop();
    } else {
      this.shopArmTimer = this.time.delayedCall(SHOP_ARM_MS, () => {
        this.shopArmTimer = null;
        if (this.alive && this.shopOpen && !this.leaving) this._armShop();
      });
    }
  }

  /**
   * From now on Enter / pad A belong to the shop. The footer switches to the shop's keys, drawn above the
   * dim (depth 400) on the row under the panel (the panel ends at y 258, the footer ink starts at y 261).
   * @returns {void}
   */
  _armShop() {
    if (this.shopArmed || !this.shopOpen) return;
    this.shopArmed = true;
    if (this.shopArmTimer) {
      try { this.shopArmTimer.remove(false); } catch (e) { /* already gone */ }
      this.shopArmTimer = null;
    }
    const f = this.footer;
    if (f && typeof f.setText === 'function') {
      // NeonText keeps its string on .main (the container has no .text): reading f.text restored the footer as "undefined"
      this.footerBeforeShop = { text: f.main ? f.main.text : f.text, depth: f.depth || 0 };
      f.setText(SHOP_FOOTER);
      if (typeof f.setDepth === 'function') f.setDepth(501);
    }
  }

  /**
   * Close the shop and land back on Game Over with everything intact.
   * @returns {void}
   */
  /** Ghost favorites over Game Over (issue #56): G, or the GHOST FAV button. */
  _openGhosts() {
    const tape = this.registry.get(REG.LAST_GHOST_TAPE), library = this.registry.get(REG.GHOSTS);
    if (this.ghostView || this.takeoverPicker || this.coachView || this.shopOpen || !this.alive || this.leaving || !tape || tape.runId !== this.rec.id || !library) return;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.ghostDim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.6).setOrigin(0, 0).setDepth(400).setInteractive();
    this.ghostView = new GhostFavoritesView(this, this.theme, { library, tape, onClose: () => this._closeGhosts(), onEvidence: () => this._openEvidenceView() });
  }

  /** Partially unfolded panel: consume a hit, but do not yet activate it. */
  _reportButtonRendered() {
    const panel=this.left;
    // R REPORT lives on the DETAILS tab: on the summary tab it is not a rendered target (a tap there is not a REPORT hit).
    return Boolean(this.reportBtn?.zone?.scene && panel?.scene &&
      this.detailsC?.visible!==false &&
      panel.visible!==false && panel.alpha>0.02 &&
      this.reportBtn.visible!==false && this.reportBtn.alpha>0.02);
  }

  /** Never interpret a tap on a still-hidden animated button as consent. */
  _reportButtonReady() {
    const panel=this.left;
    return Boolean(this.reportBtn?.zone?.scene && !this.reportBtn.disabled &&
      this._reportBoardPending !== true && !this.entry &&
      panel?.scene && panel.visible !== false && panel.alpha >= 0.995 &&
      Math.abs(panel.scaleX-1)<0.005 && Math.abs(panel.scaleY-1)<0.005);
  }

  /** #78: a visible REPORT entry for the exact finished run. This is a
   * *local export entry*, not a report submission or proof of verification.
   * Reuse the existing read-only, run-bound evidence controls: the player
   * must explicitly click EXPORT and chooses whether to share the file.
   */
  _openLocalReport() {
    const tape=this.registry.get(REG.LAST_GHOST_TAPE);
    if (!this._reportButtonReady() || this.entry || this.ghostView ||
        this.takeoverPicker || this.coachView ||
        this.shopOpen || !this.alive || this.leaving || !tape ||
        tape.runId !== this.rec.id) return;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.ghostDim=this.add.rectangle(0,0,GAME_WIDTH,GAME_HEIGHT,0x000000,0.6)
      .setOrigin(0,0).setDepth(400).setInteractive();
    this.ghostView=new ReplayEvidenceView(this,this.theme,{
      tape,onClose:()=>this._closeGhosts(),
    });
  }

  /** Keep the existing dimmed Game Over screen; only swap the overlay panel. */
  _openEvidenceView() {
    const tape=this.registry.get(REG.LAST_GHOST_TAPE);
    if (!this.ghostView || !this.alive || this.leaving || !tape || tape.runId !== this.rec.id) return;
    this.ghostView.destroy();
    this.ghostView=new ReplayEvidenceView(this,this.theme,{tape,onClose:()=>this._returnToGhosts()});
  }

  _returnToGhosts() {
    const tape=this.registry.get(REG.LAST_GHOST_TAPE),library=this.registry.get(REG.GHOSTS);
    if (!this.ghostView || !this.alive || this.leaving || !tape || !library) { this._closeGhosts(); return; }
    this.ghostView.destroy();
    this.ghostView=new GhostFavoritesView(this,this.theme,{library,tape,onClose:()=>this._closeGhosts(),onEvidence:()=>this._openEvidenceView()});
  }

  /** A new distance best: the montage is the celebration, so its button says so (static under reduced motion). */
  _montageBest() {
    this.montageBest = true;
    const b = this.montageBtn;
    if (!b || !this.alive) return;
    try { b.setLabel?.('M NEW BEST'); } catch (e) { /* label is cosmetic */ }
    if (!isReducedMotion(this) && this.tweens) this.tweens.add({ targets: b, alpha: { from: 1, to: 0.55 }, duration: 420, yoyo: true, repeat: 5 });
  }

  /** Reuses the ghost overlay slot (ghostView / ghostDim), so pointer, retry and shutdown handling stay identical. */
  _openMontage() {
    const tape = this.registry.get(REG.LAST_GHOST_TAPE);
    if (!this.montageBtn || this.ghostView || this.takeoverPicker || this.coachView || this.shopOpen || !this.alive || this.leaving || !tape || tape.runId !== this.rec.id) return;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.ghostDim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.7).setOrigin(0, 0).setDepth(400).setInteractive();
    this.ghostView = new CemeteryMontageView(this, this.theme, {
      history: this.registry.get(ATTEMPT_HISTORY_KEY) || null, library: this.registry.get(REG.GHOSTS) || null,
      tape, heroIsBest: this.montageBest === true, onClose: () => this._closeGhosts(),
    });
  }

  _openLocalRankings() {
    if (this.ghostView || this.takeoverPicker || this.coachView || this.shopOpen || this.entry || !this.alive || this.leaving) return;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    if (typeof this.skipReveal === 'function') this.skipReveal();
    this.ghostDim=this.add.rectangle(0,0,GAME_WIDTH,GAME_HEIGHT,0x000000,0.7)
      .setOrigin(0,0).setDepth(400).setInteractive();
    const view=new LocalRankingsView(this,this.theme,{record:this.rec,onClose:()=>this._closeGhosts()});
    this.ghostView=view;
    const store=this.registry.get(REG.SAVE_STORE);
    const live=()=>this.alive && !this.leaving && this.ghostView===view && view.alive;
    // A failure or late completion after Retry must never affect another scene.
    Promise.resolve().then(()=>{
      if(!live()||!store||typeof store.getRecentRuns!=='function')throw new Error('History unavailable');
      return store.getRecentRuns(1000);
    }).then(history=>{if(live())view.showHistory(history);})
      .catch(()=>{if(live())view.showFailure();});
  }

  _closeGhosts() {
    try { this.ghostView?.destroy(); } catch (e) { /* a failed teardown must not wedge the screen */ }
    this.ghostView = null;
    try { this.ghostDim?.destroy(); } catch (e) { /* already torn down */ }
    this.ghostDim = null;
  }

  _closeShop() {
    if (this.shopArmTimer) {
      try { this.shopArmTimer.remove(false); } catch (e) { /* already gone */ }
      this.shopArmTimer = null;
    }
    const f = this.footer;
    if (this.footerBeforeShop && f && typeof f.setText === 'function') {
      f.setText(this.footerBeforeShop.text);
      if (typeof f.setDepth === 'function') f.setDepth(this.footerBeforeShop.depth);
    }
    this.footerBeforeShop = null;
    this.shopArmed = false;
    if (this.shopView) {
      try { this.shopView.destroy(); } catch (e) { /* a failed teardown must not wedge the screen */ }
      this.shopView = null;
    }
    // Inline rather than a helper: the shop-prompt tests drive _closeShop on a hand-built context.
    if (this.shopDim) {
      try { this.shopDim.destroy(); } catch (e) { /* already torn down */ }
      this.shopDim = null;
    }
    this.shopOpen = false;
    // Re-measure: a purchase changes the bank, so the hint may now be wrong (nothing affordable left) or
    // newly right (a stockpile player who bought the cheap item).
    this._hideShopHint();
    if (this._anythingAffordable()) this._buildShopHint();
    if (typeof this._syncNudge === 'function') this._syncNudge();
  }

  /**
   * Drop the pending auto-open. Called on any input, on retry, and on shutdown.
   *
   * Guarded because existing scene-level tests exercise `retry`/`newSeed`/`toTitle` on partial stubs built
   * before this feature existed; a teardown helper must never be the reason a retry throws.
   * @returns {void}
   */
  _cancelShopAutoprompt() {
    this.shopPending = false;
    if (!this.shopTimer) return;
    try { this.shopTimer.remove(false); } catch (e) { /* already gone */ }
    this.shopTimer = null;
  }

  /**
   * The initials entry just closed (SAVE or SKIP). If the popup came due while it was open, open it now,
   * after a short beat. RETRY / NEW SEED / TITLE cancel it like the first timer.
   * @returns {void}
   */
  _resumeShopAutoprompt() {
    if (!this.shopPending || !this.alive || this.leaving || this.shopOpen) return;
    this.shopPending = false;
    this._cancelShopAutoprompt();
    this.shopTimer = this.time.delayedCall(SHOP_AFTER_ENTRY_MS, () => {
      this.shopTimer = null;
      if (!this.alive || this.leaving || this.entry || this.shopOpen) return;
      this._openShop();
    });
  }

  // ------------------------------------------------------------ results reveal

  /** Tween through Motion.tweenProgress, tracked so skipReveal() can finish it. While skipping: instant. */
  _tw(o) {
    const t = tweenProgress(this, this._skipping ? { ...o, duration: 0, delay: 0 } : o);
    if (t) (this._rt = this._rt || []).push(t);
    return t;
  }

  /** Run `fn` after `ms` (on skip: at once, with `this._skipping` true). */
  _at(ms, fn) {
    return this._tw({ duration: 1, delay: ms, onUpdate: () => {}, onComplete: fn });
  }

  /** Fade an object to the alpha it had before the reveal hid it. */
  _fadeIn(obj, ms, delay) {
    if (!obj || !obj.scene) return;
    const a = obj._a === undefined ? 1 : obj._a;
    this._tw({ duration: ms, delay, ease: Ease.outQuad, onUpdate: (p) => { if (obj.scene) obj.setAlpha(a * p); } });
  }

  _openPanel(panel, delay, color) {
    if (!panel) return;
    this._at(delay, () => {
      if (!panel.scene) return;
      if (this._skipping) { panel.setAlpha(1).setScale(1, 1); return; }
      const t = transitionIn(this, panel, { w: panel.frameWidth, h: panel.h, color: this.theme.color(color), duration: 240 });
      if (t) (this._rt = this._rt || []).push(t);
    });
  }

  /**
   * Staged reveal: header slam, then the two panels unfold, the rows and tallies count up, and the buttons
   * and footer come in. Input is live throughout (it only ever fast-forwards, see skipReveal). Reduced motion:
   * everything fades in together, no slam, shake or count-up.
   */
  _startReveal() {
    this.revealDone = false;
    this._skipping = false;
    this._slam = false;
    this._rt = [];
    this.reduced = isReducedMotion(this);
    const rec = this.rec;
    const aw = this.registry.get(REG.LAST_AWARDS) || null;
    const quiet = [this.rule, this.crashLine, this.footer, this.shopHint, this.nudgeText, this._offerPlate, this.xpText, this.levelText, this.rewardsText, this.resonance,
      ...(this.buttons || []), ...(this.moreBtns || []).map((m) => m.btn)].filter(Boolean);
    for (const o of quiet) o._a = o === this.rewardsText ? (aw && aw.leveledTo ? 1 : 0.7) : o.alpha;
    const panels = [this.left, this.right];
    if (this.reduced) {
      for (const o of quiet) { o.setAlpha(0); this._fadeIn(o, motionMs(200, true), 0); }
      for (const pn of panels) transitionIn(this, pn, { w: pn.frameWidth, h: pn.h, duration: 120 });
      this.revealDone = true;
      return;
    }
    // hide everything the staged reveal brings in
    for (const o of quiet) o.setAlpha(0);
    for (const pn of panels) pn.setAlpha(0);
    const stat = this.statRows || [];
    for (const g of stat) for (const o of g) { o._a = o.alpha; o.setAlpha(0); }
    this.scoreText.setText('0');
    for (const t of this.tallies || []) t.obj.setText(t.fmt(0));
    const sx = this.title.scaleX;
    const ghosts = [this.ghostA, this.ghostB];
    const all = [this.title, ...ghosts];
    const ghostA = 0.45;
    this.title.setAlpha(0);
    ghosts.forEach((g) => g.setAlpha(0));

    // 0: slam. The header drops in oversized and fast, the RGB split snaps shut, the screen flashes and shakes.
    this._slam = true;
    this._tw({
      duration: 260,
      ease: Ease.outCubic,
      onUpdate: (p) => {
        const k = lerp(2.4, 1, p);
        this.title.setScale(sx * k).setAlpha(Math.min(1, p * 4));
        const d = Math.round(lerp(22, 2, p));
        ghosts.forEach((g, i) => g.setScale(sx * k).setX(GAME_WIDTH / 2 + (i ? d : -d)).setAlpha(ghostA * Math.min(1, p * 3)));
      },
      onComplete: () => {
        all.forEach((o) => o.setScale(sx));
        this.title.setAlpha(1).setX(GAME_WIDTH / 2);
        this.ghostA.setX(GAME_WIDTH / 2 - 2).setAlpha(ghostA);
        this.ghostB.setX(GAME_WIDTH / 2 + 2).setAlpha(ghostA);
        this._slam = false;
        this.ghostT = 400;
      },
    });
    this._at(0, () => {
      if (this._skipping) return;
      uiSfx(this, 'glitch', { volume: 0.6 });
      this._flash();
      this._shockwave();
      const st = this.registry.get(REG.SETTINGS) || {};
      // Phaser camera Shake internally samples Math.random every render.
      // Use a named cosmetic stream, not the authoritative run RNG.
      const cam = this.cameras?.main;
      if (st.screenShake !== false && cam && !isReducedMotion(this)) {
        this._seededShake = { remaining: 220, x: cam.scrollX, y: cam.scrollY };
      }
    });
    // 260: rule + crash line, 330/470: panels unfold, 700: buttons + footer
    this._fadeIn(this.rule, 200, 260);
    this._fadeIn(this.crashLine, 200, 300);
    this._openPanel(this.left, 330, 'magenta');
    this._openPanel(this.right, 470, 'cyan');
    for (const o of [...(this.buttons || []), ...(this.moreBtns || []).map((m) => m.btn), this.footer, this.shopHint, this.nudgeText, this._offerPlate,
      this.xpText, this.levelText, this.rewardsText, this.resonance]) this._fadeIn(o, 240, 760);
    // 560: rows slide in, score and row tallies count up with ticks
    stat.forEach((g, i) => g.forEach((o) => this._fadeIn(o, 160, 560 + i * 55)));
    this._tally(560);
  }

  _tally(delay) {
    const target = Number(this.rec.score) || 0;
    const items = this.tallies || [];
    const dur = Math.round(Math.min(1100, 380 + target * 0.12));
    const steps = 16;
    let lastStep = 0;
    this._tw({
      duration: dur,
      delay,
      ease: Ease.outCubic,
      onUpdate: (p, raw) => {
        this.scoreText.setText(fmtInt(Math.round(target * p)));
        for (const t of items) if (t.obj.scene) t.obj.setText(t.fmt(Math.round(t.to * p)));
        const stp = Math.floor(raw * steps);
        if (stp > lastStep && !this._skipping) {
          lastStep = stp;
          uiSfx(this, 'uiMove', { pitch: 0.8 + raw * 0.9, volume: 0.35 });
        }
      },
      onComplete: () => {
        this.scoreText.setText(fmtInt(target));
        for (const t of items) if (t.obj.scene) t.obj.setText(t.fmt(t.to));
        if (this._skipping) return;
        uiSfx(this, 'combo', { volume: 0.7 });
        // score punch
        this._tw({
          duration: 260,
          onUpdate: (_p, raw) => { if (this.scoreText.scene) this.scoreText.setScale(this.scoreScaleN * (1 + 0.08 * Math.sin(Math.PI * raw))); },
          onComplete: () => { if (this.scoreText.scene) this.scoreText.setScale(this.scoreScaleN); this._finishReveal(); },
        });
      },
    });
  }

  _finishReveal() {
    if (this.revealDone) return;
    this.revealDone = true;
    const f = this._pendingFanfare;
    this._pendingFanfare = null;
    if (f) this._playFanfare(f);
  }

  /** Fast-forward to the final state. Safe to call any time, any number of times. @returns {void} */
  skipReveal() {
    if (this.revealDone || this._skipping || !this._rt) return;
    this._skipping = true;
    const list = this._rt;
    this._rt = [];
    for (const t of list) { try { t.stop(); } catch (e) { /* already finished */ } }
    this._skipping = false;
    this._slam = false;
    if (this.scoreText && this.scoreText.scene) this.scoreText.setScale(this.scoreScaleN || 3);
    this._finishReveal();
  }

  _flash() {
    const r = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0xffffff, 0.35).setOrigin(0, 0).setDepth(9000);
    this._tw({ duration: 170, onUpdate: (p) => { if (r.scene) r.setAlpha(0.35 * (1 - p)); }, onComplete: () => { if (r.scene) r.destroy(); } });
  }

  /** A hard horizontal line blown out from the header's centre. */
  _shockwave() {
    const g = this.add.graphics().setDepth(9000);
    const y = this.GO.HEADLINE_Y + Math.round((this.title.scaleY * 8) / 2) + 2;
    const col = this.theme.color('danger');
    this._tw({
      duration: 300,
      ease: Ease.outCubic,
      onUpdate: (p) => {
        if (!g.scene) return;
        g.clear();
        const w = Math.round(GAME_WIDTH * p);
        g.fillStyle(col, 0.5 * (1 - p));
        g.fillRect(Math.round((GAME_WIDTH - w) / 2), y, w, 2);
        g.fillStyle(0xffffff, 0.8 * (1 - p));
        g.fillRect(Math.round((GAME_WIDTH - w) / 2), y, w, 1);
      },
      onComplete: () => { if (g.scene) g.destroy(); },
    });
  }

  /**
   * NEW BEST ('best', around the score) or a Top-10 rank ('rank', around the ledger): a sparkle burst and a
   * pulsing glow. Queued until the reveal has finished so it lands on a settled screen.
   * @param {'best'|'rank'} kind
   */
  _fanfare(kind) {
    if (!this.alive) return;
    if (!this.revealDone) {
      if (this._pendingFanfare !== 'rank') this._pendingFanfare = kind;
      return;
    }
    this._playFanfare(kind);
  }

  _playFanfare(kind) {
    if (!this.alive || this.leaving || !this.left || !this.left.scene) return;
    const panel = kind === 'rank' ? this.right : this.left;
    const color = this.theme.color('lime');
    const reduced = isReducedMotion(this);
    // glow pulse: three breaths of a falling-alpha border outside the panel
    const g = this.add.graphics().setDepth(9000);
    this._tw({
      duration: reduced ? 400 : 1100,
      onUpdate: (_p, raw) => {
        if (!g.scene) return;
        g.clear();
        const k = reduced ? 1 - raw : (0.5 + 0.5 * Math.sin(raw * Math.PI * 6 - Math.PI / 2)) * (1 - raw * 0.6);
        glowRectPx(g, panel.x, panel.y, panel.frameWidth, panel.h, color, 1 + 5 * k);
        g.lineStyle(1, color, 0.5 * k);
        g.strokeRect(panel.x - 0.5, panel.y - 0.5, panel.frameWidth + 1, panel.h + 1);
      },
      onComplete: () => { if (g.scene) g.destroy(); },
    });
    if (reduced) return;
    if (kind === 'rank') this._sparkBurst(panel.x + panel.frameWidth / 2, panel.y + 70, 34);
    else {
      this._sparkBurst(panel.x + 56, panel.y + 52, 26);
      this._sparkBurst(panel.x + panel.frameWidth - 30, panel.y + 24, 18);
    }
  }

  /** Pixel sparks flung out from (x, y) that fall and twinkle out. */
  _sparkBurst(x, y, count) {
    const pal = this.theme.pal;
    const cols = [pal.lime, pal.amber, pal.cyan, pal.text];
    const sp = [];
    for (let i = 0; i < count; i++) {
      sp.push({
        a: cosmeticRandom('gameover/fx').next() * Math.PI * 2, v: 35 + cosmeticRandom('gameover/fx').next() * 95, life: 480 + cosmeticRandom('gameover/fx').next() * 420,
        c: cols[i % cols.length], size: cosmeticRandom('gameover/fx').next() < 0.3 ? 2 : 1, ph: i,
      });
    }
    const g = this.add.graphics().setDepth(9000);
    const dur = 950;
    this._tw({
      duration: dur,
      onUpdate: (_p, raw) => {
        if (!g.scene) return;
        g.clear();
        const t = raw * dur;
        for (const s of sp) {
          const k = t / s.life;
          if (k >= 1) continue;
          if (((Math.floor(t / 55) + s.ph) % 4) === 0) continue; // twinkle
          const sec = t / 1000;
          g.fillStyle(s.c, 1 - k * 0.7);
          g.fillRect(Math.round(x + Math.cos(s.a) * s.v * sec), Math.round(y + Math.sin(s.a) * s.v * sec + 70 * sec * sec), s.size, s.size);
        }
      },
      onComplete: () => { if (g.scene) g.destroy(); },
    });
  }

  // ------------------------------------------------------------ actions

  _onAction(action, source) {
    if (this.takeoverPicker || this.coachView) return; // each modal owns its own MenuInput
    // Any input fast-forwards the results reveal to its final state, then still does what it always did.
    if (typeof this.skipReveal === 'function') this.skipReveal();
    // W4.1: any action cancels a pending auto-open — the player is already interacting.
    // Typing in the initials entry is not "the player is already playing": it must not drop a pending popup.
    if (!this.entry && typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    if (this.leaving) return;
    // Compact TOOLS overlay: any input closes it; Esc / B only closes (a hotkey still does its own thing).
    if (this.toolsOpen) { this._closeTools(); if (action === 'cancel') return; }
    // Decision 7: Space / pad RB ('retry') retry from every state in one press: shop open or not, armed or
    // not, and during initials entry (where it saves first, like Space does there).
    if (action === 'retry') {
      if (this.shopOpen) this._closeShop();
      if (this.ghostView) this._closeGhosts();
      this.retry();
      return;
    }
    if (this.ghostView) { this.ghostView.handleAction(action); return; }
    if (action === 'report' && !this.shopOpen && !this.entry) { this._openLocalReport(); return; }
    if (action === 'ghost' && !this.shopOpen && !this.entry) { this._openGhosts(); return; }
    if (action === 'montage' && !this.shopOpen && !this.entry) { this._openMontage(); return; }
    if (action === 'localranks' && !this.shopOpen && !this.entry) { this._openLocalRankings(); return; }
    if (this.shopOpen) {
      // An active course-search text editor owns controller A/B/D-pad edges
      // until it dismisses its own keyboard and modal; never retry or close
      // the shop while editing a seed/filter.
      if (this.shopView?.archiveSearchBox) {
        this.shopView.handleAction(action, ...(source===undefined?[]:[source]));
        return;
      }
      // Decision 7: in an ARMED shop Enter / pad A buy, equip, unequip or turn the page on the highlighted
      // row (ShopView's own rules, the same as Title -> Profile -> Shop). In an unarmed autoprompt shop
      // they keep the old close-and-retry, so a retry press already on its way is never swallowed.
      if (action === 'confirm') {
        if (this.shopArmed && this.shopView) { this.shopView.handleAction('confirm', ...(source===undefined?[]:[source])); return; }
        this._closeShop();
        this.retry();
        return;
      }
      if (action === 'cancel') { this._closeShop(); return; }
      if (action === 'shop') { this._closeShop(); return; }
      if (action === 'alt') { this._closeShop(); this.newSeed(); return; }
      // Cursor movement (and left/right paging or toggles) belongs to the shop, and arms it: the row the
      // player moved to is the clearly selected one. Guarded like _cancelShopAutoprompt: older scene tests
      // drive _onAction on partial stubs.
      const move = action === 'up' || action === 'down' || action === 'left' || action === 'right';
      if (move && typeof this._armShop === 'function') this._armShop();
      if (this.shopView) this.shopView.handleAction(action, ...(source===undefined?[]:[source]));
      return;
    }
    if (this.entry) {
      // gamepad / touch routed actions while entering initials
      if (action === 'cancel' && !this.entry.handleAction('cancel', source)) this.skipEntry();
      else if (action !== 'cancel') this.entry.handleAction(action, source);
      return;
    }
    if (action === 'shop') {
      // The footer advertises this key, so it must open the shop even when the popup did not fire — a
      // stockpile player is told about the shop but not interrupted by it.
      if (this._anythingAffordable() || this.nudge) this._openShop({ requested: true });
      return;
    }
    if (action === 'confirm') this.retry();
    else if (action === 'alt') this.newSeed();
    else if (action === 'cancel') this.toTitle();
    else if (action === 'left' || action === 'right') this._toggleBoardView(action === 'right' ? BOARD_PURE : BOARD_OPEN);
    else if (action === 'up' || action === 'down') this._setTab(action === 'down' ? 'details' : 'summary');
  }

  _commitPending() {
    // fire-and-forget: leaving must never wait on storage
    if (this.entry && !this.saved) this._persist(this.entry.getValue());
  }

  /** Instant retry with the same seed. @returns {void} */
  retry() {
    if (this.leaving) return;
    this.leaving = true;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    // W1: the XP award is already committed (the service credits synchronously on RUN_END), so this
    // run cannot be banked twice by retrying. Cancel the cosmetic pulse so retry stays frame-one crisp.
    if (this.pulse) { this.pulse.remove(); this.pulse = null; }
    this._commitPending();
    if (this.rec.seed) this.registry.set(REG.SEED, this.rec.seed);
    // Decision 2: retrying the official Daily is another official attempt (the core chase loop: TODAY'S
    // BEST must count retries), and retrying a practice run stays practice. RunScene still requires the
    // seed to be TODAY's daily seed, so a retry after 00:00 UTC cannot back-fill yesterday.
    this.registry.set(REG.DAILY_OFFICIAL, this.rec.dailyOfficial === true);
    this.registry.set(REG.DAILY_MODE,this.rec.dailyMode==='draft'?'draft':'classic');
    this.registry.set(REG.DAILY_DRAFT_RANKS,this.rec.dailyMode==='draft'?{...(this.rec.upgradeRanks||{})}:{});
    // CC Friday: retry keeps the mask of the run being retried. Set it explicitly rather than letting the
    // previous value survive in the registry, which was correct only by accident.
    this.registry.set(REG.BIOME_MASK, Number(this.rec.biomeMask) || 0);
    uiSfx(this, 'uiSelect', { pitch: 1.3 });
    startRunOrDraft(this); // Run Glitch Mods: same seed -> same 3 cards, last pick pre-highlighted
  }

  /** @returns {void} */
  newSeed() {
    if (this.leaving) return;
    this.leaving = true;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    this._commitPending();
    this.registry.set(REG.SEED, randomSeed());
    this.registry.set(REG.DAILY_OFFICIAL, false); // decision 2: a fresh seed is never the Daily
    this.registry.set(REG.DAILY_MODE,'classic');
    this.registry.set(REG.DAILY_DRAFT_RANKS,{});
    // A fresh seed is an ordinary run, so it uses the profile mask. Leaving the previous value behind
    // meant NEW SEED after a Daily run inherited that day's date-derived mask.
    this.registry.set(REG.BIOME_MASK, enabledBiomeMask(
      this.registry.get(REG.PROFILE),
      Object.values((this.registry.get(REG.CONTENT) || {}).biomes || {}),
    ));
    uiSfx(this, 'uiSelect');
    startRunOrDraft(this);
  }

  /** @returns {void} */
  toTitle() {
    if (this.leaving) return;
    this.leaving = true;
    if (typeof this._cancelShopAutoprompt === 'function') this._cancelShopAutoprompt();
    this._commitPending();
    uiSfx(this, 'uiBack');
    sceneTransition(this, () => {
      this.scene.stop(SCENES.UI);
      this.scene.start(SCENES.TITLE);
    }, { duration: 300 });
  }

  async _copySeed() {
    // Luna's round-2 finding: COPY handed over the bare seed while the panel showed seed@mask, so the
    // copy button pasted the player into a different world. Both now come from shareableSeed().
    const ok = await copyText(String(shareableSeed(this.rec) || ''));
    if (!this.alive) return;
    this.copyBtn.setLabel(ok ? 'OK!' : 'NO');
    this.seedText.setColorKey(ok ? 'amber' : 'danger');
    this.time.delayedCall(1500, () => {
      if (!this.alive) return;
      this.copyBtn.setLabel('COPY');
      this.seedText.setColorKey('lime');
    });
    if (!ok) this.footer.setText(ellipsize(`CLIPBOARD BLOCKED - SEED: ${String(shareableSeed(this.rec) || '').toUpperCase()}`, GL.HINT.w));
  }

  /** Drop presentation-only shake; do not apply an OLD camera's saved scroll
   * to a NEW Phaser camera when the same GameOverScene is recreated.
   */
  _clearSeededShake(restoreCamera = true) {
    const shake = this._seededShake;
    if (restoreCamera && shake) this.cameras?.main?.setScroll(shake.x, shake.y);
    this._seededShake = null;
  }

  update(time, delta) {
    const shake = this._seededShake;
    if (shake) {
      const cam = this.cameras?.main;
      shake.remaining = Math.max(0, shake.remaining - Math.max(0, delta));
      if (cam) {
        if (!shake.remaining || isReducedMotion(this)) {
          cam.setScroll(shake.x, shake.y);
          this._seededShake = null;
        } else {
          const rng = cosmeticRandom('gameover/shake');
          cam.setScroll(shake.x + (rng.next() * 2 - 1) * cam.width * 0.006,
            shake.y + (rng.next() * 2 - 1) * cam.height * 0.006);
        }
      } else this._seededShake = null;
    }
    this.backdrop.update(time);
    this._syncMoreStrip();
    if (this.board && this.board.visible) this.board.tick(delta);
    // glitchy header (held still while the slam plays, and under reduced motion)
    if (this._slam || isReducedMotion(this)) return;
    this.ghostT -= delta;
    if (this.ghostT <= 0) {
      const j = cosmeticRandom('gameover/fx').next() < 0.25;
      this.ghostA.setX(GAME_WIDTH / 2 - (j ? 5 : 2));
      this.ghostB.setX(GAME_WIDTH / 2 + (j ? 5 : 2));
      this.title.setX(GAME_WIDTH / 2 + (j ? cosmeticRandom('gameover/fx').int(-2, 2) : 0));
      this.ghostT = j ? 90 : 700;
    }
  }
}
