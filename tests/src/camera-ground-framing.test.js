import { GROUND_FRAME, groundFitZoom, easeGroundFit, airRiderScreenY, groundLeadPx, ZOOM_FLOOR } from '../../src/systems/CameraZoom.js';

const SPAN = GROUND_FRAME.groundY - GROUND_FRAME.topY;

describe('ground framing (airborne camera keeps the landing ground in frame)', () => {
  test('no cap for small drops; span / height once the drop needs it; floor beyond', () => {
    expect(groundFitZoom(0)).toBe(GROUND_FRAME.none);
    expect(groundFitZoom(-50)).toBe(GROUND_FRAME.none);
    expect(groundFitZoom(NaN)).toBe(GROUND_FRAME.none);
    expect(groundFitZoom(SPAN / GROUND_FRAME.none)).toBe(GROUND_FRAME.none);
    expect(groundFitZoom(300)).toBeCloseTo(SPAN / 300, 12);
    expect(groundFitZoom(5000)).toBe(GROUND_FRAME.floor);
    expect(GROUND_FRAME.floor).toBeLessThan(ZOOM_FLOOR);
  });

  test('fit zoom is monotonically non-increasing in drop height', () => {
    let prev = Infinity;
    for (let h = 0; h <= 1000; h += 5) { const z = groundFitZoom(h); expect(z).toBeLessThanOrEqual(prev); prev = z; }
  });

  test('a drop that fits leaves the ground at groundY with the rider at topY', () => {
    const h = 300; const z = groundFitZoom(h);
    const y = airRiderScreenY(90, h, z);
    expect(y).toBeCloseTo(GROUND_FRAME.topY, 9);
    expect(y + h * z).toBeCloseTo(GROUND_FRAME.groundY, 9);
  });

  test('rider keeps its normal framing while the ground is already on screen, rises only as needed', () => {
    expect(airRiderScreenY(90, 0, 1)).toBe(90);
    expect(airRiderScreenY(90, 100, 1)).toBe(90); // ground at 190 <= groundY
    expect(airRiderScreenY(90, 130, 1)).toBeCloseTo(GROUND_FRAME.groundY - 130, 9);
    expect(airRiderScreenY(90, 1000, 1)).toBe(GROUND_FRAME.topY);
    expect(airRiderScreenY(40, 1000, 1)).toBe(40); // never pushed lower than the normal framing
  });

  test('ease is frame-rate independent and faster pulling out than settling back', () => {
    const a = easeGroundFit(1.2, 0.5, 16);
    const b = easeGroundFit(easeGroundFit(1.2, 0.5, 8), 0.5, 8);
    expect(a).toBeCloseTo(b, 12);
    const out = 1.2 - easeGroundFit(1.2, 0.5, 100);
    const back = easeGroundFit(0.5, 1.2, 100) - 0.5;
    expect(out).toBeGreaterThan(back);
    expect(easeGroundFit(0.7, 0.4, 0)).toBe(0.7);
    expect(easeGroundFit(NaN, 0.5, 0)).toBe(GROUND_FRAME.none);
  });

  test('landing-ground lead follows forward speed, capped, never behind', () => {
    expect(groundLeadPx(0)).toBe(0);
    expect(groundLeadPx(-400)).toBe(0);
    expect(groundLeadPx(500)).toBeCloseTo(500 * GROUND_FRAME.leadSec, 9);
    expect(groundLeadPx(1e6)).toBe(GROUND_FRAME.leadMaxPx);
  });

  test('the framed band stays inside the canvas', () => {
    expect(GROUND_FRAME.topY).toBeGreaterThan(34);
    expect(GROUND_FRAME.groundY).toBeLessThan(270);
  });
});
