// P3 (#635): the Pause menu must route RESTART / QUIT TO TITLE through the confirm, and leave through the scene
// transition. Source-level contract (the Phaser scene itself is exercised by the browser QA in the P3 report).
import { readFileSync } from 'fs';
import { describe, expect, test } from '@jest/globals';

const src = readFileSync('src/scenes/PauseScene.js', 'utf8');
const method = (name) => {
  const i = src.indexOf(`\n  ${name}(`);
  expect(i).toBeGreaterThan(-1);
  const j = src.indexOf('\n  }\n', i);
  return src.slice(i, j);
};

describe('PauseScene confirm wiring', () => {
  test('RESTART and QUIT TO TITLE menu rows ask first', () => {
    expect(src).toMatch(/label: 'RESTART'[^\n]*askRestart\(\)/);
    expect(src).toMatch(/label: 'QUIT TO TITLE'[^\n]*askQuit\(\)/);
    expect(src).not.toMatch(/label: 'RESTART'[^\n]*this\.restart\(\)/);
    expect(src).not.toMatch(/label: 'QUIT TO TITLE'[^\n]*this\.quit\(\)/);
  });
  test('the dialog starts on the safe button and the pad / key actions reach it first', () => {
    expect(method('_askConfirm')).toContain('focus: 1');
    expect(method('_askConfirm')).toContain("color: 'cyan', onPress: () => this.dialog?.close()");
    const act = method('_onAction');
    expect(act.indexOf('this.dialog')).toBeGreaterThan(-1);
    expect(act.indexOf('this.dialog')).toBeLessThan(act.indexOf('this.view'));
  });
  test('restart, quit and suspend leave through the transition, not a hard cut', () => {
    for (const m of ['restart', 'quit', 'suspend']) {
      const body = method(m === 'suspend' ? 'async suspend' : m);
      expect(body).toContain('_leaveWith(');
      // scene.start only ever appears inside the transition callback
      expect(body.indexOf('scene.start(')).toBeGreaterThan(body.indexOf('_leaveWith('));
    }
  });
  test('the action still emits RUN_ABORT before stopping the run (order kept)', () => {
    for (const m of ['restart', 'quit']) {
      const body = method(m);
      expect(body.indexOf('RUN_ABORT')).toBeLessThan(body.indexOf('scene.stop(SCENES.RUN)'));
    }
  });
});
