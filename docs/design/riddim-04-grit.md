# The grit chain: shaper, crusher, OTT

**Asked for** (the producer, 2026-12): "A fixed-order chain on the RIDDIM
tab: waveshaper (tanh, hard clip, fold, asymmetric) -> downsampler/bitcrusher
(rate + bits) -> OTT-style compressor." The OTT: "3 bands with adjustable
crossovers. Each band gets upward AND downward compression, a global Depth
knob (0-100%), Time, In/Out gain, and per-band Up/Down amounts. Default
settings should get close to the classic 'OTT at 100%' sound." Also
"Oversampling option (1x/2x/4x) on the waveshaper to reduce aliasing" and
"a gain-reduction meter per band".

## What already existed, and what is new

Most of the chain was already in the engine: the drive chain
(docs/design/phase2-07-drive-chain.md) and Vital's `MultibandCompressor`.
What was missing was the order, the oversampling, and four of the OTT's
controls.

| Asked for | Where it is |
|---|---|
| tanh | DIST SOFT (Vital's soft clip, a tanh) |
| hard clip | DIST HARD |
| fold | FOLD, sine or linear, its own drive and mix |
| asymmetric | DIST TUBE: `(tanh(x + 0.3) - tanh(0.3)) / (1 - tanh^2(0.3))`, then a 10 Hz DC blocker. Asymmetric, so it makes even harmonics (2nd at -18.6 dBc measured). No second asymmetric curve was added |
| rate + bits | CRUSH: BITS and RATE, HARD or SOFT steps |
| fixed order | **new**: `compressor_after_distortion`, shown as ORDER GRIT / FREE |
| 1x/2x/4x | **new**: `distortion_oversampling`, the 1X/2X/4X button on DIST |
| 3 bands, up and down | Vital's compressor: per band `upper_ratio` (DOWN) and `lower_ratio` (UP) |
| adjustable crossovers | **new**: `compressor_low_cutoff`, `compressor_high_cutoff` (Vital fixed them at 120 Hz and 2.5 kHz) |
| Depth | `compressor_mix` (DEPTH) |
| Time | TIME moves `compressor_attack` and `compressor_release` together |
| In/Out gain | **new**: `compressor_input_gain`, `compressor_output_gain`, -30 to +30 dB |
| per-band amounts | DOWN, UP and GAIN per band on the OTT page |
| GR meter per band | **new**: the meter on the OTT page |

The panel's DRIVE page is now **GRIT**: DIST, FOLD, CRUSH, OTT, in signal
order. A new **OTT** page holds every OTT control and the meter.

## Order

Vital's effect chain is reorderable, and its default puts the compressor
first. With `compressor_after_distortion` on, the effect loop
(`ReorderableEffectChain`) skips the compressor where it stands and runs it
straight after the distortion, wherever the distortion is. DIST, FOLD and
CRUSH are already one effect in that order, so the whole chain is DIST ->
FOLD -> CRUSH -> OTT.

A new patch has it on. A patch saved before it existed does not:
`applyLegacyDefaults` (`src/common/gnarl_migrations.h`) sets it to 0 when the
name is missing, so an old patch keeps Vital's order and sounds as it did.

## Oversampling

The engine already runs at 2x at 44.1 and 48 kHz (Vital's `oversampling`).
The new switch oversamples the curves on top of that, inside the drive
stage only, so the rest of the engine costs nothing more.

- **Filters:** a polyphase IIR halfband, 8 allpass coefficients, transition
  band 0.04, designed at load (elliptic, the Jacobi nome formula). One stage
  per doubling: 2x is one, 4x two. On a prototype, images were about -105 dB
  and aliases -100 to -119 dB. The round trip is flat to +-0.001 dB up to
  20 kHz at 48 kHz.
- **Oversampled:** soft clip, hard clip, linear fold, sine fold, TUBE. Not
  bit crush or downsample: those quantise time on purpose, and oversampling
  would change what they do rather than clean them. TUBE's DC blocker runs
  after, at the engine rate, as at 1x.
- **The dry is filtered too.** The filters delay the wet by 3.1 samples at
  2x and 4.6 at 4x (at the engine's rate, nearly constant below 5 kHz).
  With MIX at 50%, mixing that against the dry as it was made a comb: -48 dB
  near 15 kHz at 2x, -27 dB near 10 kHz at 4x (simulated, then seen as -30 dB
  in 1/12-octave bands in a render). So the dry of DIST's MIX and of FOLD's
  MIX goes through the same filters with no curve (`CurveOversampler::align`),
  and the two are delayed alike. Measured: flat to 0.00 dB.
- A change of setting starts the filters from silence; so does a curve
  switched on.

## OTT

- **IN** scales the compressor's input and **OUT** its output, ramped across
  the block, snapped on the first block. 0 dB is exactly 1, so the default is
  a wire.
- **Crossovers** are stored as log2 Hz (`kExponential`; the host shows Hz):
  LOW 40-800 Hz, default 120; HIGH 1-12 kHz, default 2.5 kHz. A value within
  0.01 Hz of Vital's 120 or 2500 uses Vital's exact constant, so a default
  patch renders identically. The high one is capped at 0.45 of the sample
  rate. The Linkwitz-Riley coefficients are recomputed only on a change.
- **Defaults** are Vital's: per band DOWN 90/86/100%, UP 80%, GAIN +16.3,
  +11.7, +16.3 dB, attack and release 50%. Vital designed them as its
  OTT-like setting. **They were not measured against Xfer's OTT**: no
  reference of OTT at 100% exists here, and measuring one would need that
  plugin's output. Until then, "close to OTT at 100%" is Vital's claim, not a
  measurement.
- **Meter.** Vital measures each band's mean square before and after its
  gain stage. Those six numbers (low, mid, high; in and out; the louder of
  left and right) reach the page in every frame: from `web_panel.cpp` in the
  plugin, from `gnarl_ott_levels` in the phone page's engine. Per band the
  meter draws `10 log10(out / in)` from the centre line: violet down for
  compression, cyan up for upward lift, +-24 dB full scale. It also draws
  the band's input level (-60 to 0 dBFS).

## Parameters

Appended at `version_added` 0x01000E, after the wobble's, so they sort to
the end of the host's list (`tests/host_parameters.txt`, 805-810):
`distortion_oversampling`, `compressor_input_gain`, `compressor_output_gain`,
`compressor_low_cutoff`, `compressor_high_cutoff`,
`compressor_after_distortion`.

## Verification

`python3 tests/test_grit.py`, every check rendered and measured:

| Check | Measured |
|---|---|
| a patch without the six names = the same patch with them at default, order off | bit-identical |
| ORDER on = the compressor moved after the distortion by `effect_chain_order` | bit-identical; 3.3 dB from Vital's order |
| low crossover set to 300 Hz, low band alone on noise | -6 dB at 304 Hz |
| high crossover set to 5 kHz, high band alone | -6 dB at 4926 Hz |
| IN +6, OUT -9, both | +6.00, -9.00, -3.00 dB |
| aliases, C6 sine hard clipped +24 dB, engine oversampling off | 1x -36.7, 2x -52.2, 4x -64.7 dB |
| the curve unchanged at C2: soft clip 2x vs 1x | -30.6 dB |
| TUBE 2x keeps its 2nd harmonic | -18.6 dBc |
| blocks of 32 vs 512, everything on | -107.0 dB |
| MIX 50% at 2x and 4x, DIST and FOLD, on noise through exact wires | flat, 0.00 dB (the comb, before the fix: -30 dB) |

That last check was run against the renderer without the fix and failed
there, at -30.4 dB (2x) and -30.9 dB (4x).

Every committed patch (`presets/*.vital`, `tests/patches/*.vital`, 47)
renders byte-identically to the build before this change. The other engine
suites pass unchanged (drive chain, wobble, vowel, FM, delay, sub).

The panel: `ui/tests/bridge.test.mjs` checks DIST's 1X/2X, ORDER GRIT and
FREE, IN, LOW X, TIME moving attack and release together, and the meter
drawing a frame's levels (violet down for the low band at -6 dB, cyan up for
the high band at +6 dB). `ui/tests/web.test.mjs` runs the OTT page against the
real engine in the page: ORDER reads GRIT on a new patch, IN reaches the
engine, and with a note held every frame carries the six levels. The phone
layout was checked by screenshot.
