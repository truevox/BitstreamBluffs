/**
 * Title storage notices: a persistent amber chip when progress cannot be saved (memory-only storage) and a
 * message when unreadable save data was quarantined. One call from TitleScene.create().
 */
import Phaser from 'phaser';
import { REG } from '../constants.js';
import { NeonText } from './Neon.js';
import { storageNoticeLayout } from './StorageNoticeLayout.js';

/** @returns {Array<'memory'|'corrupt'|'newer'>} which notices apply to this game's services */
export function activeStorageNotices(game) {
  const store = game.registry.get(REG.PROGRESSION)?.store;
  const save = game.registry.get(REG.SAVE_STORE);
  const kinds = [];
  if (store?.recovery) kinds.push('corrupt');
  // A newer-version save explains itself; the generic "storage blocked" chip would be wrong for it.
  if (store?.loadIssue === 'future-version') kinds.push('newer');
  if ((store && store.persistent === false && !store.readOnly) || (save && save.persistent === false)) kinds.push('memory');
  return kinds;
}

/** @returns {Phaser.GameObjects.Container|null} */
export function showStorageNotices(scene, theme) {
  const kinds = activeStorageNotices(scene.game);
  if (!kinds.length) return null;
  const root = scene.add.container(0, 0).setDepth(900);
  for (const r of storageNoticeLayout(kinds)) {
    const g = scene.add.graphics();
    root.add(g);
    theme.bind((pal) => {
      g.clear();
      g.fillStyle(pal.bg, 0.92).fillRect(r.x, r.y, r.w, r.h);
      g.lineStyle(1, pal.amber, 1).strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    });
    root.add(new NeonText(scene, theme, r.tx, r.ty, r.text, { color: 'amber' }));
  }
  scene.events.once('shutdown', () => root.destroy());
  return root;
}
