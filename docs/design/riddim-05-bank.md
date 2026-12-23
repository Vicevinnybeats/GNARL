# The GNARL Riddim bank: ten starting sounds

**Asked for** (the producer, 2026-12): "Build 10 starter presets that use the
new system: classic wobble 1/4, 1/8T triplet riddim, yoi formant, metallic
comb, hard square riddim, FM growl, resampled bass, sub-only, and two
'minimal riddim' patches. Name them clearly and put them in a 'GNARL Riddim'
bank." Standing: no sub in the wobs ("i make them always seperate"), the low
end left alone.

**No new reference was needed.** Each sound is judged as the AI button judges
its own (`ui/src/riddim/timbre.ts`): against the producer's three patches,
held as numbers in `ui/src/riddim/references.json`. No audio from them is in
the repository.

## Where they are

- `presets/<name>.vital`, built from specs in `tools/build_presets.mjs`
  (`RIDDIM_BANK`, the `riddim()` recipe). `node tools/build_presets.mjs
  --bank` writes only these ten; `node tools/build_presets.mjs NAME` one.
- `ui/src/web/factory.json`, each with `"bank": "GNARL Riddim"`. The preset
  sheet (plugin and phone) lists them first, under **GNARL RIDDIM**, above
  FACTORY. The arrows step through them after the factory sounds.
- Not the same thing as the AI's SAVE, which writes the producer's own
  sounds into a `GNARL Riddim` folder in the user preset folder (MY
  PRESETS). These ten ship with GNARL and cannot be deleted.

## The recipe

Every wob (`riddim()` in `build_presets.mjs`) is one oscillator on a GNARL
table (`ui/src/wavetables.ts`) through the riddim system:

- **The wobble macro** at the named rate, NOTE retrigger, AMOUNT 100%, a
  shape from the library (`ui/src/riddim/shapes.ts`), and the wobble driving
  some of: wavetable position, cutoff, vowel, FM knob, warp.
- **The gate**: osc 1's level at 0, the wobble routed to it at 0.7071
  through the matrix (the panel's VOLUME). This is what made them move. The
  drive and OTT put back much of what the filter takes away, so with the
  wob on the filter alone Classic Wobble measured 0.35; gated, 0.71. A
  half gate hardly helped.
- **The grit chain** in its order (`docs/design/riddim-04-grit.md`): DIST at
  2x, then FOLD and CRUSH where named, then OTT after the drive.
- Three unison voices, random phase off, no mono sub, no high-pass, no EQ.

| Name | Table, rate, shape | What moves | Grit |
|---|---|---|---|
| Classic Wobble 1-4 | Wub, 1/4, sine | cutoff, WT | analog LP, soft drive |
| Triplet Riddim 1-8T | Growl, 1/8T, square | WT, cutoff | dirty LP, hard clip, fold, OTT 80% |
| Yoi Formant | Yoi, 1/8T, yoi | vowel, WT | formant filter, soft drive |
| Metallic Comb | Metal, 1/8T, triangle | cutoff, WT | comb filter, flanger |
| Hard Square Riddim | Pulse, 1/8T, square | WT, cutoff | ladder, hard clip 18 dB, crush 9 bits |
| FM Growl | FM, 1/8T, sine | FM knob, WT | analog LP, FM from osc 2 (silent) |
| Resampled Bass | Tear, 1/16, stepped 8 | WT, cutoff | diode, fold, SOFT crush 7 bits at 1/4 rate, OTT 90% |
| Sub Only | sine, no wob | - | none: a sine an octave down, mono, a short glide |
| Minimal Riddim 1 | Hollow, 1/8T, half-sine bounce | cutoff only | analog LP, light drive, OTT 40% |
| Minimal Riddim 2 | Growl, 1/8T, ramp down | WT only | light drive, OTT 40% |

"Resampled" is an imitation: real resampling bounces audio and plays it back
as a table, which a preset cannot carry. This one gets the sound from a
stepped wob, a crusher at a quarter of the rate and a fold.

## Measured

`node tools/riddim_bank.mjs` (the browser engine, as the AI button measures):
movement is the coefficient of variation of the 10 ms power envelope of a
held MIDI 39 for 1.8 s; the reference column is the nearest of the three, as
mean absolute dB over 24 log-mel bands; peak is the loudest of C0-C3 after
levelling (`RIDDIM_VOLUMES`, the AI's own law, `levelTimbre`). The AI keeps a
sound that moves at least 0.3 and sits within 11 dB; the producer's three
move 0.47, 0.78 and 0.84.

| Name | Movement | Nearest reference | Peak dBFS |
|---|---|---|---|
| Classic Wobble 1-4 | 0.71 | ref 1, 6.45 dB | -6.00 |
| Triplet Riddim 1-8T | 0.76 | ref 3, 6.16 dB | -6.00 |
| Yoi Formant | 0.50 | ref 1, 8.32 dB | -6.00 |
| Metallic Comb | 0.75 | ref 1, 7.05 dB | -6.00 |
| Hard Square Riddim | 0.73 | ref 1, 8.65 dB | -6.00 |
| FM Growl | 0.78 | ref 3, 5.35 dB | -6.00 |
| Resampled Bass | 0.43 | ref 1, 6.19 dB | -6.00 |
| Sub Only | 0.12 | ref 1, 17.63 dB | -6.00 |
| Minimal Riddim 1 | 0.48 | ref 2, 4.48 dB | -6.00 |
| Minimal Riddim 2 | 0.70 | ref 2, 8.59 dB | -6.00 |

**Triplets by default** (the producer, 2026-12-23: "1/8T it's needed for
riddim"). Yoi Formant, Metallic Comb, FM Growl and Minimal Riddim 2 were
first built at straight 1/8 and moved to 1/8T; the table above is after the
move. Seven of the nine wobs are 1/8T now: Classic Wobble stays at the
1/4 it is named for, and Resampled Bass is stepped in 1/16s.

Sub Only is not a wob and is not meant to sit near the references. FM Growl's
FM is doing the work: with the FM knob at 0 it sits 10.7 dB from ref 1
instead of 5.35 from ref 3.

**Two level measures, and why they differ.** The browser measure plays C0,
C1, C2, C3 one after another, loading the patch each time, so each note
starts inside the last one's 0.3 s release. Vital's mono voice steal then
overlaps the two for a few ms: Sub Only's onset reaches -6.0 dBFS over a
steady sine at -11.4 (+5.4 dB, nearly two sines in phase), and the existing
Riddim Sub does the same (+4.3 dB). Glide is not the cause (with it off the
onset is unchanged). A producer playing notes close together gets that
overlap, so the levelling counts it. A fresh note on the desktop renderer
has no last note and peaks lower: -5.9 to -11.4 dBFS across the ten.

## Tests

`python3 tests/test_riddim_bank.py`: the ten in the bank in order; each opens
in the desktop renderer; no sub and no high-pass; the grit chain in order at
2x; each wob repeats at its named rate (the loudness envelope's
autocorrelation at the period, at least 0.3 above half and one and a half
periods, and no lower than at two); levelled as above, with headroom on
fresh desktop notes (-3 to -12 dBFS); every wob within the AI's limits; Sub
Only 99.95% below 60 Hz with its peak at 39 Hz.

The rate check was run against wrong rates (at the first rates): the Triplet
patch at 1/8, Classic at 1/8, Yoi at 1/4 and Metallic Comb at 1/16 each fail
it. A shape with two
bumps a cycle (yoi; a triangle through a comb) has a positive r at half the
period (0.21, 0.03), which is why the rule is a margin and not a sign.

`ui/tests/bridge.test.mjs` (the plugin's sheet lists the ten, and one goes to
the plugin whole, wobble shape and grit order in it) and `ui/tests/
web.test.mjs` (the phone's sheet lists them).

The sheet itself: ten rows did not fit the factory list's 300 px, so the
tenth hid behind an inner scroll. The bank list shows all ten and the sheet
scrolls as a whole, capped in the desktop panel's own pixels (640) because
that panel is scaled to the window by a transform and `vh` means nothing
inside it.
