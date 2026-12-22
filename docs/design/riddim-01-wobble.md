# Riddim system, phase 1: the wobble engine

**Status:** engine built and tested (2026-12-06, `tests/test_wobble.py`
sections 4b and 13). The panel's controls and the shape library are on the
WOBBLE LFO panel (2026-12-22; see "The panel" below).

## What it adds to the wobble macro (phase2-01)

| Parameter | Values | Default | Rate |
|---|---|---|---|
| `wobble_tempo` | Rate, 1/1, 1/2D, 1/2, 1/4D, 1/2T, 1/4, 1/8D, 1/4T, 1/8, 1/16D, 1/8T, 1/16, 1/16T, 1/32 | Rate (= `wobble_rate`) | block |
| `wobble_retrigger` | Grid, Note | Note (older patches: Grid) | block |
| `wobble_amount` | 0-100% | 100% | block, smoothed across the block |
| `wobble_wheel_tempo` | Off, then the list above | Off | note |

- **Why a second rate parameter.** `wobble_rate` is a choice of four. A
  host automates a choice as 0-1, so widening it to fifteen would move every
  recorded automation of it (CLAUDE.md section 5). `wobble_tempo` holds the full
  list, slowest first, so a knob or macro sweeps it in order of speed. Its 0
  hands the rate back to `wobble_rate`, which is what every older patch meant.
- **Retrigger.** Note mode is Vital's trigger sync: the cycle restarts at
  `wobble_phase` on every note-on, so the phase knob is the offset. Grid is
  the transport lock the wobble always had.
- **Old patches stay the same.** Note is the default for a NEW patch (init,
  the generator). A patch without the name gets Grid before its controls
  load (`gnarl::applyLegacyDefaults`). The panel's starting sounds, which
  are settings over the init patch, set Grid first for the same reason.
  Checked: all 47 committed patches render byte-identical to the build
  before the change.
- **Wobble Amount** multiplies the wobble's value on its way out
  (`SmoothMultiply`), so every fixed route and every matrix connection from
  the wobble scales together, each keeping its own depth. It snaps at a
  note's start, so 100% is bit-identical to the wobble without it. Measured:
  50% x depth 0.6 equals depth 0.3 to below -90 dB at 32- and 128-sample
  blocks.
- **The mod wheel's rate** is read when a note starts and held for the note
  (`WobbleRate::wheel_latched_`): with the wheel at or above half, the note
  wobbles at `wobble_wheel_tempo`. The rate never jumps mid-note, which is
  what stepping 1/4 to 1/8T between hits wants.

## Shapes

`ui/src/riddim/shapes.ts` holds the library as LineGenerator JSON:
- sine, triangle, square;
- stepped 4/8/16;
- ramp down with a hard reset;
- yoi;
- half-sine bounce.

A patch stores its shape as `wobble_shape`, as before, and DRAW still works.

## The panel

The WOBBLE LFO panel (`ui/src/main.ts wobblePanel`) binds all four:

- **RATE** is `wobble_tempo`, fourteen buttons in three rows: straight
  1/1-1/32, then the triplets and the dotted rates, each under the straight
  rate it divides (`WOBBLE_RATES` in `ui/src/params.ts`, which also holds
  each rate's cycles per beat and its LFO 1 twin). With `wobble_tempo` at 0,
  an older patch, the button lit is `wobble_rate`'s (`LEGACY_WOBBLE_RATES`);
  tapping one sets `wobble_tempo`, which from then on decides. A patch moved
  by LFO 1 rather than the wobble gets LFO 1's rate set instead, as before.
- **NOTE / GRID** beside RATE is `wobble_retrigger`.
- **AMOUNT** is `wobble_amount`, beside DEPTH. DEPTH sets the routes' own
  depths; AMOUNT scales them all together.
- **MOD WHEEL RATE**, under the knobs, is `wobble_wheel_tempo`: a dropdown,
  since it is set once rather than played.
- **SHAPE** adds the library to SINE, SOFT SQR and DRAW. A library shape is
  sent as its LineGenerator points (`gnarlWobbleShape {kind: 'line', line}`;
  the browser engine's `gnarl_wobble_line`), so the panel, the generator
  and the engine draw the same curve.

Tested: `ui/tests/bridge.test.mjs` (what each control sends the plugin) and
`ui/tests/web.test.mjs` (the browser engine: each value arrives, and STEP 4
comes back from the engine as four held levels).
