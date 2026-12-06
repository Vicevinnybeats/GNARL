# Riddim system, phase 1: the wobble engine

**Status:** engine built and tested (2026-12-06, `tests/test_wobble.py`
sections 4b and 13). The panel's controls and shape library come with the
RIDDIM generator (`ui/src/riddim/`).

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
