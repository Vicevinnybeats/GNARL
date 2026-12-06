# The RIDDIM GENERATOR

**Status:** engine built and tested (2026-12-06, `tests/test_riddim.py`:
118 checks). Panel, audio source, match mode and text prompt follow.

A button that makes only riddim and dubstep sounds. It never runs on the
audio thread: it writes a `.vital` patch as text, and the plugin loads it as
it loads any preset.

## Pieces

| File | What |
|---|---|
| `ui/src/riddim/recipes.json` | The seven style recipes: Classic Wobble, Triplet Riddim, Yoi / Formant, Metallic Comb, FM Growl, Square Riddim, Minimal |
| `ui/src/riddim/engine.ts` | recipe + seed + macros + locks -> patch; hard rules; mutate; undo/redo history; levelling |
| `ui/src/riddim/shapes.ts` | the wobble shape library |
| `ui/src/riddim/init.json` | the init patch's settings (no sample, no tables): the clean start |
| `tools/riddim_generate.mjs` | the same code from Node: generate, mutate, check, validate |
| `tests/test_riddim.py` | renders everything with the desktop renderer and measures it |

## A request

- `styles`: one recipe id, or two to blend. With two, each section (osc,
  filter, wobble, grit, sub, space) takes the second style with the
  `blend`'s chance.
- `macros`, 0-1. A recipe range marked `"by"` leans on one of them: the
  value is 65% the macro and 35% the seed.
  - **Aggression**: drive, fold, resonance, OTT depth.
  - **Movement**: wobble depths and gate.
  - **Darkness**: lower cutoffs and table positions.
  - **Rate**: weights the rate choice toward the faster rates (1) or the
    slower ones (0).
- `locks`: `osc`, `wobble`, `filter`, `grit`, `sub`. A locked section is
  copied from the current patch.
- `source`:
  - `recipe` (the style's own tables);
  - `current` (the loaded patch's oscillators);
  - `basic` (saw, square, pulse, sine + FM);
  - `audio` (a table made from a WAV).
- `seed`: shown in the sound's comment. The same request always makes the
  same patch, byte for byte.

## Hard rules (`enforceHardRules`, checked by `checkHardRules`)

Applied after any recipe, locks included, so no recipe can break them:

1. The wobble is tempo-synced (`wobble_tempo` >= 1), restarts on every note
   (`wobble_retrigger` 1), and moves something: a route depth >= 0.05, or a
   gate.
2. The mono sub is on. The growl is high-passed above it by the EQ's low
   band in high-pass mode at 100 Hz. The sub joins after every effect, so
   the high pass never touches it.
3. The grit chain ends in OTT. `effect_chain_order` is distortion, FX filter,
   compressor (OTT), EQ, chorus, flanger, phaser, delay, reverb (code
   148221, checked against `utils::decodeFloatToOrder`'s port).
4. Level: rendered offline at C0, C1, C2 and C3. The volume is set so the
   loudest peak sits at -6 dBFS (`levelRiddim`).

## What the tests measure

Per style, over four seeds, plus a blend, both macro extremes and each
basic source:

- **No clipping, no silence.** Peaks are -6.0 to -9.3 dBFS at C0-C3, and
  the quietest RMS is above -25 dBFS. The level was set by the browser
  engine and checked with the desktop renderer.
- **Every sound wobs.** Growl-band movement (`tools/measure.py`) is at least
  0.3, at a riddim rate. Measured values run 0.36-1.23 (Vinny Bass 2:
  0.72).

### What the wob check caught

- A wob is the filter opening FROM closed. Classic sounds with a base
  cutoff of 67 semitones (392 Hz) measured 0.19, because the sweep happened
  above the growl. The ranges now start at 26-44.
- The half-sine bounce shape measured weakest, so the generator does not
  pick it. It stays in the panel's shape library.
- Yoi and FM sounds carry a partial gate (35-65%). Their routes change the
  tone more than the level.

## Adding a style

Add a recipe object to `recipes.json`:
- an `id`;
- `osc`, `filter`, `wobble`, `grit`, `sub`, `space`, as the others.

Numbers are in engine units (`src/common/synth_parameters.cpp`). Run
`node tools/riddim_generate.mjs --validate` and then
`python3 tests/test_riddim.py`. The test picks up every id in the `STYLES`
list, so add yours there too.
