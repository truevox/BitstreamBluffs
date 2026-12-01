/**
 * Daily Draft editor geometry (panel-local px, 270 px tall game). Pure data, no Phaser, so a test can prove the fit.
 * Twelve rows of DRAFT_ROW_GAP px (each row band is 15 px tall, so rows never overlap) end above the
 * RESET / PLAY / BACK line at the panel foot.
 */
import { DRAFT_UPGRADES } from '../systems/DailyDraft.js';

export const DRAFT_PANEL_Y = 10;
export const DRAFT_PANEL_H = 256;
export const DRAFT_ROW0_Y = 51;
export const DRAFT_ROW_GAP = 15;
export const DRAFT_ROW_H = 15;
export const DRAFT_FOOT_Y = DRAFT_PANEL_H - 22;
/** Right edge of the locked-row `NEEDS <PARENT> R3` chip (the + button's right edge). */
export const DRAFT_CHIP_RIGHT = 362;

export function draftEditorLayout(rowCount = DRAFT_UPGRADES.length) {
  return {
    rowCount, rowGap: DRAFT_ROW_GAP,
    firstRowTop: DRAFT_ROW0_Y - 4,
    lastRowBottom: DRAFT_ROW0_Y + (rowCount - 1) * DRAFT_ROW_GAP - 4 + DRAFT_ROW_H,
    footY: DRAFT_FOOT_Y, panelBottom: DRAFT_PANEL_Y + DRAFT_PANEL_H,
  };
}
