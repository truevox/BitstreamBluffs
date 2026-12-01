import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const section = (source, start) => {
  const from = source.indexOf(start);
  if (from < 0) return '';
  const next = source.indexOf('\nexport class ', from + start.length);
  return source.slice(from, next < 0 ? source.length : next);
};

describe('shared gamepad text-entry integration', () => {
  test('shared component keeps a real DomTextBox and exposes a testable model', () => {
    const source = read('src/ui/GamepadTextEntry.js');
    expect(source).toMatch(/import\s*\{\s*DomTextBox\s*\}/);
    expect(source).toMatch(/new DomTextBox\(/);
    expect(source).toMatch(/export class GamepadTextEntryModel/);
    expect(source).toMatch(/export class GamepadTextEntry/);
    expect(source).toMatch(/onRandomName/);
  });

  test('SeedView and GhostLinkView use the shared component', () => {
    const views = read('src/ui/Views.js');
    const seed = section(views, 'export class SeedView');
    const ghost = read('src/ui/GhostLinkView.js');
    expect(seed).toContain('new GamepadTextEntry');
    expect(seed).toMatch(/handleAction\(action,\s*source\)/);
    expect(ghost).toContain('new GamepadTextEntry');
    expect(ghost).toMatch(/handleAction\(action,\s*source\)/);
  });

  test('TitleScene preserves MenuInput source when forwarding actions to views', () => {
    const title = read('src/scenes/TitleScene.js');
    expect(title).toMatch(/new MenuInput\(this,\s*\(a,\s*source\)\s*=>\s*this\._onAction\(a,\s*source\)\)/);
    expect(title).toMatch(/_onAction\(action,\s*source\)/);
    expect(title).toMatch(/handleAction\(action,\s*source\)/);
  });
});
