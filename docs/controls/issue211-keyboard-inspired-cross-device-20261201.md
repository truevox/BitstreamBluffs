# Issue #211 — keyboard-derived cross-device Trick Deck input (2026-12-01)

**Status:** proposed production controls, source/unit tested. The owner's existing Tricks Right and Tricks Left keyboard maps are UNCHANGED. This implementation is not a complete #211 closure: controller-only text fields, cross-browser, real physical hardware, touch accessibility and full per-tick sampling fairness remain independent acceptance criteria.

## Design contract

The keyboard's **Tricks Right** default is the mental model, not the other way around. Left hand owns aerial/ground aerodynamics, right hand owns tricks; Space/Hop is the shared launch action. Gamepad and touch preserve that functional two-hand split, while gamepad offers deliberately redundant ergonomics: face-button tricks, trigger flips, and a shoulder Hop for jumping without moving the right thumb. Classic controls retain their existing bindings. Tricks Left only swaps keyboard clusters and does not flip gamepad/touch handedness.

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
| Hop (pressed edge + held variable jump) | Space | A | RB | Right thumb center |
| Emergency Reset (pressed edge) | Shift | Back | — | Top Reset |
| Pause (pressed edge) | Esc | Start | — | Top Pause |

`Tricks Left` keyboard remains as before: W/S/D/A = Forward/Back/Helicopter/Corkscrew; Up/Left/Down/Right = Parachute/AirBrake/Divebomb/Tuck. `Classic` keyboard/gamepad/touch retain their original action sets and controller mappings. Neither the gamepad's D-pad nor its left stick is used for the Trick Deck pitch controls; they belong to aerodynamics during gameplay, and keep existing menu navigation outside gameplay.

## Semantics and limits

- `InputRouter` translates physical inputs into `VirtualPad`, with no new simulation commands, score changes, replay schema changes or `SIM_REVISION` bump. Inputs remain normalized and sourced by device; aliased gamepad buttons aggregate before writing, and independent keyboard/gamepad/touch holds cannot cancel each other.
- The right stick offers proportional pitch via the preexisting `VirtualPad` analog mapping; RT/LT are *digital* full-flip shortcuts at existing trigger thresholds. Both triggers or opposite pitch directions together cause the existing neutral-pitch/tuck derivation; no new physics is introduced. Right-stick X is the two discrete trick actions, not analog yaw.
- A and RB both hold `hop`. Holding one after releasing the other maintains the same virtual Hop and does not generate a second gameplay `pressed.hop` edge. Tap and release obey the same simulation as keyboard Space, subject to Gamepad API sampling (no DOM event timestamp).
- Left/right diagonal thumb motions can press two existing actions simultaneously; no input is silently moved to the opposite hand. Classic touch layout stays intact when Classic is selected. On-screen controls release on pointer cancel, touch move, lost capture, layout switch and overlay hide.
- UI hints choose their keyboard map and matching gamepad/touch schemes. Gamepad menu navigation stays independent; Start/Back and title/menu A/B keep the existing behavior outside running gameplay.
- This is NOT proof that sub-frame input timing is identical: keyboard and touch can timestamp DOM input; standard Gamepad API is sampled without equivalent event timestamps. Deterministic comparisons must use normalized tick-indexed input sequences, and physical device feel still needs acceptance.

## Evidence

- `tests/src/issue-211-trickdeck-parity.test.js`: keyboard→gamepad action reachability, trigger/face aliases, Hop edge aggregation, same-action multi-source holds, Classic opt-out, controller disconnect and touch release/rebuild.
- `tests/src/issue-211-input-reachability.test.js`, `tests/src/issue-211-gamepad-alias.test.js`, `tests/src/title-howtoplay.test.js`: retained Classic matrix and source-derived help geometry/label coverage for the new Trick Deck.
- Source: `src/systems/ControlLayouts.js`, `InputRouter.js`, `VirtualPad.js`, `TouchOverlay.js`, `src/ui/HowToPlayLayout.js`.

**Tracking:** existing [#211](https://github.com/truevox/BitstreamBluffs/issues/211); do not close the parent issue on this bounded change.
