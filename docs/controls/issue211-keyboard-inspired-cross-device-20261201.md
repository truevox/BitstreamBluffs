# Issue #211 — keyboard-derived cross-device Trick Deck input (2026-12-01)

**Status:** proposed production controls, source/unit tested. The owner's existing Tricks Right and Tricks Left keyboard maps are UNCHANGED. This implementation is not a complete #211 closure: controller-only text fields, cross-browser, real physical hardware, touch accessibility and full per-tick sampling fairness remain independent acceptance criteria.

## Design contract

The keyboard's **Tricks Right** default is the mental model, not the other way around. Left hand owns aerial/ground aerodynamics, right hand owns tricks; Space/Hop is the shared launch action. Gamepad and touch preserve that functional two-hand split, while gamepad offers deliberately redundant ergonomics: face-button tricks, trigger flips, and shoulder/stick-click Hop aliases for jumping without moving the right thumb. Classic controls retain their existing bindings. Tricks Left only swaps keyboard clusters and does not flip gamepad/touch handedness.

| Action (held unless stated) | Default keyboard (Tricks Right) | Standard gamepad Trick Deck directions | Gamepad shortcut / alias | Touch Trick Deck |
|---|---|---|---|---|
| Frontflip/forward pitch | Arrow Up | Right stick up | RT | Right thumb up |
| Backflip/backward pitch | Arrow Down | Right stick down | LT | Right thumb down |
| Helicopter (approved single direction) | Arrow Right | Right stick right | Y | Right thumb right |
| Corkscrew | Arrow Left | Right stick left | X | Right thumb left |
| Parachute | W | Left stick/D-pad up | LB | Left thumb up |
| AirBrake, or ground brake | A | Left stick/D-pad left | B | Left thumb left |
| Divebomb | S | Left stick/D-pad down | — | Left thumb down |
| Tuck | D | Left stick/D-pad right | — | Left thumb right |
| Hop (pressed edge + held variable jump) | Space | A | RB / R3 | Right thumb touch anywhere, hold for height |
| Emergency Reset (pressed edge) | Shift | Back | — | Top Reset |
| Pause (pressed edge) | Esc | Start | — | Top Pause |

`Tricks Left` keyboard remains as before: W/S/D/A = Forward/Back/Helicopter/Corkscrew; Up/Left/Down/Right = Parachute/AirBrake/Divebomb/Tuck. `Classic` keyboard/gamepad/touch retain their original action sets and controller mappings. Neither the gamepad's D-pad nor its left stick is used for the Trick Deck pitch controls; they belong to aerodynamics during gameplay, and keep existing menu navigation outside gameplay.

## Semantics and limits

- InputRouter translates physical controls into VirtualPad without new scoring or replay schema changes. **SIM_REVISION 11** changes physics: ground flips have zero player pitch torque. Under the [third-party-launch policy](../engineering/pre-third-party-launch-compatibility.md), old development tapes need not be migrated.
- The right stick offers proportional pitch via the preexisting `VirtualPad` analog mapping; RT/LT are *digital* full-flip shortcuts at existing trigger thresholds. Both triggers or opposite pitch directions together cause the existing neutral-pitch/tuck derivation; no new physics is introduced. Right-stick X is the two discrete trick actions, not analog yaw.
- A, RB and R3 (right-stick press) all hold `hop`. Holding one after releasing the other maintains the same virtual Hop and does not generate a second gameplay `pressed.hop` edge. Tap and release obey the same simulation as keyboard Space, subject to Gamepad API sampling (no DOM event timestamp).
- Trick Deck touch uses two large floating-origin drag zones. Left controls four aerodynamics; touching right immediately presses Hop; holding sustains jump height, dragging selects tricks. A 16-28 CSS px displacement threshold, 60% release hysteresis, neutral return and diagonals prevent flicker. Top Pause/Reset remain usable. Grounded flip torque is zero. Classic touch layout stays intact when Classic is selected. On-screen controls release on pointer cancel, touch move, lost capture, layout switch and overlay hide.
- UI hints choose their keyboard map and matching gamepad/touch schemes. Gamepad menu navigation stays independent; Start/Back and title/menu A/B keep the existing behavior outside running gameplay.
- This is NOT proof that sub-frame input timing is identical: keyboard and touch can timestamp DOM input; standard Gamepad API is sampled without equivalent event timestamps. Deterministic comparisons must use normalized tick-indexed input sequences, and physical device feel still needs acceptance.

## Evidence

- `tests/src/issue-211-trickdeck-parity.test.js`: keyboard→gamepad action reachability, trigger/face aliases, Hop edge aggregation, same-action multi-source holds, Classic opt-out, controller disconnect and touch release/rebuild.
- `tests/src/issue-211-input-reachability.test.js`, `tests/src/issue-211-gamepad-alias.test.js`, `tests/src/title-howtoplay.test.js`: retained Classic matrix and source-derived help geometry/label coverage for the new Trick Deck.
- Actual grounded/airborne physics with nonzero pitch authority is covered by tests/src/issue211-ground-air-tilt.test.js. Compiled Chromium verified gamepad R3 plus two pointer-driven thumb pads. SIM11 3-seed witnesses were separately captured using real Chromium main-thread and Worker runs and independently verified by Node RunScene/Matter (including Vertigo at terminal tick 618).
- The compiled 17-case SimWorld main/Worker check covered all 13 biome masks; source-locked title demo and 400-tick title physics reel were recaptured and reverified under SIM11.
- Source: `src/systems/ControlLayouts.js`, `InputRouter.js`, `VirtualPad.js`, `TouchOverlay.js`, `src/ui/HowToPlayLayout.js`.

**Tracking:** existing [#211](https://github.com/truevox/BitstreamBluffs/issues/211); do not close the parent issue on this bounded change.
