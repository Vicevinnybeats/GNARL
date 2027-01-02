# Changes from upstream

GNARL forked [Vital](https://github.com/mtytel/vital) at upstream commit
`636ca0e` - whose source is a single dump dated **2021-02-10** (every later
upstream commit edits only `README.md`). This file summarises what GNARL has
changed since, as GPLv3 §5(a) asks. The full record is the git history from
the merge commit forward: `git log 7651809..`.

## 2026-09-30 - Phase 1: fork and rebrand

**Build**
- `JUCE_VST3_CAN_REPLACE_VST2=0`. The VST2 SDK is not distributable and not
  present; JUCE's default fails the build on a missing VST2 header.

**Removed**
- The account system: `NO_AUTH=1` in every `AppConfig.h` and `.jucer`, which
  compiles out login, token refresh and preset download.
- `third_party/firebase_cpp_sdk` (137 MB) and every include path, library
  path and link flag that referred to it. `REQUIRE_AUTH=1`, which nothing
  read.
- Vital's logo artwork (`icons/vital_*.svg`) and its embedded copies in
  `BinaryData`.
- **Intel IPP** (`INTEL_IPP=1`, `UseIntelIPP`) from every Windows project.
  IPP is proprietary: upstream links it as the copyright holder, but a GPLv3
  binary distributed by anyone else may not include it. The FFT in
  `src/common/fourier_transform.h` falls through to JUCE's `juce_dsp` FFT,
  the same backend the Linux build already used. Render output is
  deterministic per platform; bit-identity *across* platforms is not
  claimed.

**Renamed**
- Product `Vial` → `GNARL` in every build project, bundle identifier and
  plugin name. Company `Vial Audio` / `Matt Tytel` → `Gnarl Audio` in the
  product metadata (copyright attribution in `debian/` is unchanged).
- Plugin identity: manufacturer code `Open` → `Gnrl`, plugin code `Vial` →
  `Gnr2`. **Frozen from here** - a DAW identifies the plugin by these, and
  changing them orphans every project that uses it.
- Contact metadata: the manufacturer email is now empty (it was upstream's
  personal address), and the website is `gnarl.vercel.app`.
- The wavetable export metadata string `wavetable (vital.audio)` →
  `wavetable (gnarl)`.

**Added**
- GNARL's marks, generated from the website's own stroke font
  (`tools/make_logo.py`) and embedded (`tools/embed_logo.py`), painted in the
  site's accent `#64e6ff` regardless of skin.

**Fixed**
- `Paths::vitalV()` (now `gnarlMark()`) read its SVG with the *ring's* byte
  count. Harmless upstream, where both files were 2658 bytes; with files of
  different sizes it would have truncated the mark.

**Deliberately not changed yet**
- Preset and file extensions (`.vital`, `.vitaltable`, `.vitalskin`,
  `.vitallfo`, `.vitalbank`) in `src/common/synth_constants.h`. Opening a
  producer's existing patches is a feature; whether GNARL *saves* under its
  own extension is decided with the preset pack.
- Internal identifiers containing "vital" (namespaces, class names). Not
  user-visible, and renaming them would make every future upstream
  comparison harder for no gain.

## 2026-09-30 - Phase 2 groundwork

**Renderer** (`src/headless/main.cpp`, `SynthBase::renderAudioToFile`)
- `--bits 24|32` (32 = IEEE float), `--block N`, `--save FILE`; length cap
  15 s → 60 s. Defaults unchanged.
- The render no longer depends on its own block size: exact pre-roll and
  final-block lengths, note-off split to the exact sample instead of the
  next block boundary, and a per-sample rather than per-block end fade.

**Real-time safety**
- `ScopedNoDenormals` at the top of `SynthPlugin::processBlock`,
  `SynthEditor::getNextAudioBlock` and the offline render. Upstream had no
  denormal protection on any platform.

## 2026-09-30 - Phase 2: the wobble macro (engine)

- New modulation source `wobble` (`WobbleModule`, `WobbleRate` in
  `lfo_module.{h,cpp}`): a transport-locked LFO with a drawable shape.
- New parameters, appended with `version_added` 0x010007 so they sort after
  every upstream parameter in the host: `wobble_rate`,
  `wobble_amount_wave_frame`, `wobble_amount_cutoff`, `wobble_amount_fm`,
  `wobble_bipolar`.
- Four fixed routes in `SynthVoiceHandler` (osc 1 and 2 wave frame, filter 1
  cutoff, osc 1 distortion amount), each a `ModulationConnectionProcessor`.
- `ModulationConnectionProcessor` gained a constructor taking its
  bipolar/stereo/bypass controls from outside. The existing constructor and
  the matrix path are unchanged.
- Presets save and load `settings.wobble_shape`.
- Renderer: `--start S` sets the transport position at note-on.
- `tools/vst3_probe.cpp --params` lists host parameters;
  `tests/host_parameters.txt` + `tools/check_param_order.py` fail CI if the
  order changes anywhere but the end.


## 2026-09-30 - Logo fixes (standalone, header)

- The standalone and tests projects had their own `BinaryData` still holding
  upstream's logo and icon references to deleted files; they did not compile.
  `tools/embed_logo.py` now rewrites every `*/JuceLibraryCode/BinaryData`,
  and `check_fork.py` checks all of them plus every `.jucer` icon reference.
- `gnarl_ring.svg` and `gnarl_mark.svg` are drawn in the shared 1701-unit
  logo frame, so the header's G is no longer a speck.
- The header logo button paints the pinned brand blue `#64e6ff` instead of
  skin colours.

## 2026-09-30 - Phase 2: the wobble macro (UI)

- `WobbleSection` (`lfo_section.{h,cpp}`): shape editor, RATE, POLARITY and
  the WT / CUTOFF / FM depth knobs.
- It is the first tab (WOBBLE) of the LFO area in `ModulationInterface`;
  LFO 1-8 follow it.

## 2026-09-30 - GNARL's own panel (browser build)

- `ui/`: a new one-page interface (the producer's layout, the retired UI's
  styling, a turning line-art logo). Runs in a browser; not yet in the
  plugin. See `docs/design/phase2-02-ui.md`.
- `ui/`: a scope beside MASTER that draws a moving waveform when a note is
  held, a touch keyboard, and a phone layout for upright and sideways use.

## 2026-09-30 - Renderer version fix; CMake + JUCE 8 renderer

- The headless renderer is named GNARL and versioned 1.0.6 like the plugin.
  It was "Vital" 99999.9.9, and the loader refuses patches newer than
  itself, so its saved patches would have opened in the plugin as init.
  `tests/patches/*.vital` re-stamped 1.0.6 (renders unchanged, checked).
- The renderer exits with an error when a named patch is missing or cannot
  be loaded (`src/headless/main.cpp`).
- `check_fork.py`: one version across every project, CMakeLists.txt and the
  committed test patches.
- `CMakeLists.txt`: the renderer builds with CMake on JUCE 8.0.9, fetched
  at a pinned tag. `tools/compare_renders.py` proves it bit-identical to the
  JUCE 6 build; CI runs the comparison. See docs/design/phase2-03-juce8.md.

## 2026-09-30 - The VST3 on CMake + JUCE 8

- `CMakeLists.txt`: the VST3 (and JUCE's Standalone wrapper, for tests)
  builds on JUCE 8.0.9, patched with `third_party/juce-patches/
  juce-8.0.9-gnarl.patch`, which carries forward Vital's changes to JUCE and
  two JUCE 8 fixes (see the README there). Compiler flags match the Projucer
  Makefiles exactly; MSVC gets the vcxproj's /O2 /fp:fast /GL.
- `third_party/juce-patches/vital-juce-6.0.5.diff`: Vital's changes to JUCE
  6.0.5, recorded.
- `src/interface/look_and_feel/open_gl_compat.h` (new): OpenGL calls
  through one macro that compiles on JUCE 6 and 8; 286 call sites in 19
  interface files use it.
- `fonts.cpp`: glyph warm-up through GlyphArrangement (JUCE 6 and 8).
- `tools/vst3_probe.cpp --render`: plays a note through a VST3 as a host
  would, optionally after host parameter changes; `tools/compare_plugins.py`
  compares two builds with it. CI builds the JUCE 8 VST3 on all three
  platforms and requires it identical to the JUCE 6 one on Linux.

## 2026-09-30 - GNARL's panel inside the plugin (JUCE 8 build)

- `src/plugin/web_panel.{h,cpp}` (new): the JUCE 8 plugin opens on GNARL's
  own panel (`ui/`), a web page in JUCE's `WebBrowserComponent`, bound to
  the host parameters. `ui/src/bridge.ts` and `ui/src/engine.ts` (new) are
  the page's side. ADVANCED shows Vital's editor; its logo comes back. See
  docs/design/phase2-04-web-panel.md.
- `synth_editor.{h,cpp}`, `synth_gui_interface.h`, `full_interface.cpp`,
  `synth_plugin.h`: the switch between the two views, and a parameter
  lookup for the panel. Compiled only where `GNARL_WEB_UI` is defined (the
  CMake build); the Projucer builds are unchanged.
- **Fix, both builds:** `SynthVoiceHandler::disableModSource` never disables
  the wobble. Vital's editor disabled any source without a matrix
  connection whenever the source's button was inactive or destroyed, which
  silenced the wobble macro when the editor was opened or closed.
- JUCE patch: two fixes to JUCE 8's Linux web view pipe (a page over 64 KB
  killed its WebKit process).
- `ui/`: fonts bundled rather than fetched from Google (`fonts.css`, SIL OFL
  1.1); ASCII-only output, checked by `inline.mjs`.
- CI: Node for the JUCE 8 jobs, WebKitGTK on Linux, a pinned WebView2 SDK on
  Windows.

## 2026-09-30 - Phase 2: the clean mono sub

- `SubOscillator` (`producers_module.{h,cpp}`, new class): a sine at the
  played note, 0/-1/-2 octaves, added to the voice's direct output, so it
  rides the amp envelope and bypasses every filter and effect. Identical
  in both channels; the phase resets on the note's own sample; optional
  tanh drive with RMS make-up. Wired in `SynthVoiceHandler::init`.
- Four parameters appended at `version_added` 0x010008: `mono_sub_on`
  (default off), `mono_sub_level`, `mono_sub_octave`, `mono_sub_drive`.
  Not Vital's `sub_*` names, which belong to its retired sub oscillator.
  `tests/host_parameters.txt`: 4 appended, 777 unchanged.
- `tests/test_sub.py` (new), in CI for both builds. `tools/vst3_probe.cpp`:
  `offset=N` starts the note mid-block. `tools/compare_plugins.py` includes
  the sub.
- The panel's SUB section is bound to the new parameters.

## 2026-09-30 - Phase 2: the vowel filter and the vowel wobble

- The wobble's fifth route: `wobble_amount_formant` (appended, 0x010009,
  default 0) modulates filter 1's formant X, built as the other four in
  `SynthVoiceHandler::connectWobbleRoutes`.
- `filter_section.cpp`: Vital's two formant style labels were swapped
  (measured: style 0 sounds A-I-U-O, style 1 A-O-I-E); the display now
  names what is heard. Stored values unchanged.
- Panel: the VOWEL FILTER follows filter 1's model (formant knobs in the
  formant model, cutoff/resonance/blend/drive otherwise); A E I O U set
  filter 1 to the measured formant position (`ui/src/vowels.json`) and
  switch it on; the VOWEL wobble destination is bound.
- **Fix (panel):** `store.refresh()` notified listeners as a user change, so
  the page sent every engine echo back - about 12,000 values a second while
  idle, each a host parameter change. In the panel since 7e53d2a.
- Tests: `tests/test_vowel.py` (new), `tests/test_wobble.py` checks 7-8,
  `ui/tests/bridge.test.mjs` (new; Chromium, fake plugin; in CI).
  `tests/host_parameters.txt`: 781 unchanged, 1 appended.
- See docs/design/phase2-06-vowel-filter.md.

## 2026-09-30 - Phase 2: the drive chain (DIST -> FOLD -> CRUSH)

- `DistortionModule`: two stages after Vital's drive stage in the
  distortion slot - FOLD (a second instance of Vital's Distortion
  processor, sine or linear fold, own drive and mix) and CRUSH (new: 1-16
  bits, sample hold 1x-64x). `ReorderableEffectChain` runs the slot while
  any stage is on; `distortion_on` switches the drive stage only.
- Seven parameters appended at 0x01000A (`distortion_fold_*`,
  `distortion_crush_*`), all off by default. `tests/host_parameters.txt`:
  782 unchanged, 7 appended.
- `tests/test_drive_chain.py` (new, in CI for both builds): FOLD alone is
  bit-identical to Vital's single fold stage; off is bit-identical to no
  keys; CRUSH quantises and holds as specified and is exactly block-size
  independent.
- The panel's FOLD and CRUSH tiles are bound. See
  docs/design/phase2-07-drive-chain.md.

## 2026-10-01 - Phase 3: measure and compare

- `tools/measure.py` (new): loudness (BS.1770-4), band power shares,
  stereo per band, level and brightness modulation spectra with the wobble
  rate in cycles per beat; JSON out. `tools/compare.py` (new): a reference
  against a JSON, a WAV or a rendered `.vital` patch, in numbers.
- `tests/test_measure.py` (new, in CI): known signals and GNARL renders,
  with each past analysis mistake run as a negative control.
- `references/` (new): measurements only; `.gitignore` refuses audio.
- `tools/check_fork.py` check 8: CI fails if any audio file is committed.
- See docs/design/phase3-01-measure.md.


## 2026-10-01 - Phase 2: the panel's last dimmed controls

- Osc FM knob (`osc_N_fm_amount`): Vital's FM law applied through the
  oscillator's phase-buffer hook, so it runs alongside a warp mode.
  `ProducersModule` orders oscillators for it; mutual FM hears the previous
  block.
- Osc FOLD (`osc_N_fold`): a switch that replaces the warp mode with a sine
  fold of the oscillator's output, driven by WARP.
- DIST TUBE (`distortion_tube`): an asymmetric tanh in place of the drive
  stage's curve, then a 10 Hz DC blocker.
- CRUSH SOFT (`distortion_crush_mode`): smoothstep between quantiser steps.
- Wobble SMOOTH and PHASE are parameters (`wobble_smooth_time`,
  `wobble_phase`), formerly constants. Default renders differ by -111.6 dB:
  Vital's exponential scale approximates `exp2`.
- Wobble -> FM (`wobble_amount_osc_fm`), a sixth fixed route to osc 1's FM
  knob. `wobble_amount_fm` keeps driving WARP.
- Panel: OTT 2-BAND binds Vital's "Low Band"; the mod matrix edits Vital's
  modulation connections (`gnarlRoute` / `gnarlRoutes`). No control is
  dimmed any more.
- Eleven parameters appended at 0x01000B. `tests/host_parameters.txt`: 789
  unchanged, 11 appended.
- Tests: `tests/test_fm.py` (new, in CI for both builds),
  `tests/test_wobble.py` 9-12, `tests/test_drive_chain.py` TUBE and SOFT,
  `ui/tests/bridge.test.mjs` matrix and flag choices.
- See docs/design/phase2-08-panel-controls.md.

## 2026-10-01 - Panel: pitch and mod wheels

- The panel has PITCH and MOD wheels: left of the keys on a phone, beside
  the scope on a desktop. They set Vital's `pitch_wheel` / `mod_wheel` and
  tell the engine the way Vital's own wheels do. PITCH springs back to the
  centre when let go, inside the same gesture, so a DAW records the return.
- `ui/tests/bridge.test.mjs`: the spring, its gesture order, and that MOD
  stays put (checked failing with the spring removed).

## 2026-10-01 - Phase 2: the mobile version

- The engine builds for the browser: `wasm/` (Emscripten; the same
  `src/synthesis` unity file, a small part of `src/common`, a host in
  `wasm/gnarl_web.cpp`, and shims for the few JUCE names the engine uses).
  No engine source changed.
- `ui/dist/gnarl-web.html`: the phone panel with the engine inside, in an
  AudioWorklet (`ui/src/web/`). Tap to play; every control works; the page's
  defaults are sent to the engine as the starting patch.
- `bridge.ts`: `isPlugin()` is false for the web engine (no ADVANCED); a
  connect answer may name the preset.
- The panel's page: no double-tap zoom or long-press menu on a phone;
  home-screen meta tags.
- Tests: `tests/test_web.py` (browser engine vs gnarl-render: -109 dB on init,
  every GNARL feature -81 dB or better, wheels, block size, speed),
  `ui/tests/web.test.mjs` (the page end to end in Chromium). Both in CI;
  the page is uploaded as `GNARL-mobile-web`. `tools/web_render.mjs` renders
  with the browser build.
- See docs/design/phase2-09-mobile.md and wasm/README.md.

## 2026-10-01 - Phase 7: the licence check in the fork

- `src/plugin/licence/`: the retired engine's licence policy and client,
  ported (CMake / JUCE 8 build only, `GNARL_LICENSING`). Enforcement is off
  until `-DGNARL_LICENCE_ENDPOINT` is given; every build today reports
  "Development build" and saves normally.
- The one gate: `SynthBase::presetSavingAllowed()`, asked by `saveToFile`.
  Audio and the host's project state are never gated.
- Changed from the archive: the timeout is enforced on the message thread (a
  hung verifier used to go unreported); the last successful check is saved
  with the key so the grace period survives a restart; Linux settings live
  in `~/.config/GNARL`.
- The panel: a licence chip with the banner's sentence and a key field
  (`gnarlLicence` / `gnarlLicenceKey`).
- `tests/licence_tests.cpp` (`gnarl_licence_tests`, 43 checks, in CI); the
  bridge test covers the chip.
- See docs/design/phase7-01-licence.md.

## 2026-10-01 - Mobile version: presets; the browser build's FFT

- The browser engine saves and loads patches in the plugin's format
  (`gnarl_save` / `gnarl_load` in `wasm/gnarl_web.cpp`); the phone page has a
  preset sheet (save, saved list, open a `.vital`, export, init) and its
  arrows step through saved patches (IndexedDB). Older-version patches are
  refused with the reason. The host and JSON code are built with WebAssembly
  exceptions, so a malformed file cannot trap the audio worklet.
- The browser build now carries JUCE's fallback FFT (`wasm/shim/
  juce_dsp_fft.h`), the one Windows and Linux run, instead of upstream's
  kissfft fallback, which is wrong and never ran anywhere. Wavetables now
  come out as on the desktop; every browser-vs-desktop figure improved (init
  -109 -> -138 dB).
- `tests/test_web.py`: presets both ways against the desktop renderer, and
  refusals; `ui/tests/web.test.mjs`: the preset sheet end to end.
- Panel: a new preset name with no curve no longer resets the wobble shape
  (a save under a new name).

## 2026-10-01 - Mobile version opens on the init patch

- The phone page now opens on the engine's init patch - Vital's single
  saw - as Vital and the plugin do, instead of sending the panel's riddim
  defaults at start; INIT returns to it. The web test checks that start
  sends no values.

## 2026-10-01 - Downloads on the website

- `.github/workflows/release.yml` (new): run by hand with a tag (or on a tag
  push), it builds `GNARL-Windows.zip` (VST3 + standalone), `GNARL-macOS.zip`
  (universal VST3, AU + standalone) and `gnarl-web.html` (the phone version),
  and publishes them as a GitHub Release. READMEs and notes in
  `docs/release/`; the process and the paid-download options in
  `docs/release.md`.
- `site/index.html`: WINDOWS and MACOS buttons link to the latest release's
  files; the phone button opens `/app`; the beta note and two FAQ answers
  that described the retired engine are corrected; a source-code link.
- `tools/assemble_deploy.mjs`: each site deploy puts the latest release's
  phone version at `/app` (the tombstone stays until there is one).
- The phone page's start screen names its licence and links the source.

## 2026-10-01 - The phone version installs

- `/app` on the site is installable: a manifest (keeping the retired app's
  id, so an old home-screen icon updates), icons from GNARL's mark, and a
  network-first service worker (current page online, last copy offline).
  `tools/assemble_deploy.mjs` links them into the page and requires them.

## 2026-10-01 - Phase 7: payments

- `backend/src/stripe.ts` (new): a signed Stripe webhook issues one licence
  key per paid checkout (repeats find the same key) and a full refund marks
  it refunded; `GET /licence?session_id=` lets the thank-you page fetch the
  key. Schema: `stripe_session_id` (unique), `stripe_payment_intent`;
  `migrations/0002_stripe.sql` for the existing database.
- `site/thanks.html` (new): where Stripe returns a buyer - the key (polled
  until the webhook lands), a copy button, the downloads and how to activate.
  Says the shop is not open while no licence service is configured.
- `backend/test/stripe.test.ts` (18 cases) and a `backend` CI job running all
  33 with a typecheck. docs/backend.md lists the five steps that turn it on.

## 2026-10-01 - Mobile version: starting sounds; the preset sheet closes

- The preset sheet never closed: its `display: flex` outranked `hidden`. It
  now closes on x, Escape, a tap outside, and after a patch is chosen.
- Five starting sounds in the sheet (`ui/src/web/factory.json`: Triplet
  Growl, Formant Yoy, Sub Wobble, Tearout Saw, Crushed Reese), each the init
  plus a few settings; `tools/factory_sounds.mjs` renders and measures them
  (docs/design/phase2-09-mobile.md).

## 2026-10-01 - Panel: the effects rack; a wobble on a level

- The panel binds Vital's chorus, flanger, phaser, EQ, delay and reverb, on
  three pages (DRIVE, MOD, SPACE) beside GNARL's drive chain and OTT. No
  engine change (docs/design/phase2-10-fx.md).
- The mod matrix reaches OSC1 LEVEL and OSC2 LEVEL, and its amount bar is
  bipolar: a negative amount is a tremolo that cuts rather than boosts.
- Fixed: the FX mode buttons (DIST, FOLD, CRUSH, OTT) never changed mode.

## 2026-10-01 - The delay line

- New parameter `delay_steps` (1..16, default 1, appended): the tempo-synced
  delay time is that many note values. Existing presets load it at 1 and
  keep their delay exactly.
- The panel's DELAY LINE: a seven-segment LED counting STEPS (of 1/16, 1/8T
  or 1/8) or MS, with up/down buttons and drag; UNIT and STEP LENGTH drive
  Vital's delay sync and tempo on both taps (docs/design/phase2-11-ddl.md).

## 2026-10-01 - Reading wobbles in reference tracks; a wobble to open on

- `tools/measure.py`: `--isolate hpss|demucs` (tools/isolate.py) measures the
  bass without the drums, `--bpm auto` finds the tempo, `--scan N` measures
  every N-bar window of a whole track, `--drops N` finds each drop and
  measures its first N bars, and any format ffmpeg reads.
  `tests/test_isolate.py` (docs/design/phase3-02-isolate.md).
- Five reference tracks measured; JSON only in `references/`.
- The phone page opens on Riddim Wobble, a 1/4 wobble designed against the
  drops of those tracks. INIT is still Vital's plain saw.
- The panel shows DIST MIX and OTT DEPTH as percentages: Vital's engine gives
  them as bare 0..1 numbers, which read "1" beside FOLD's "100 %".

## 2026-10-01 - Built-in presets in the plugin; Alien Riddim and Riddim Sub

- `presets/*.vital`: full patches built by `tools/build_presets.mjs` - Alien
  Riddim and Riddim Sub, rebuilt from the producer's screenshots of two
  patches. The phone opens on Alien Riddim; Riddim Wobble is withdrawn.
- The plugin's panel has the preset sheet (starting sounds, INIT, arrows);
  `WebPanel` loads a full patch through `setStateInformation`.
- `tools/vst3_probe.cpp`: `GNARL_PROBE_STATE` hands the plugin a patch first.
- The downloads include a `Presets` folder (docs/design/phase2-12-presets.md).

## 2026-10-01 - Alien Riddim: one wob per key

- LFO 1 plays once (Envelope mode) over 1 s and the amp envelope holds 0.9 s,
  so a key gives one wob of about a second instead of a continuous wobble.

## 2026-10-01 - Vital 1.5 patches open; Vinny Bass 2

- `LoadSave::readableNewerPatch`: a patch from Vital up to 1.5 opens when it
  uses none of 1.5's additions (spectral morph phase at 0.5, warp types in
  range); others are still refused. Same rule in the browser build.
- Built-in preset Vinny Bass 2 (the producer's own patch, volume 4.5 dB
  down); the phone opens on it. Alien Riddim withdrawn.

## 2026-10-01 - One-shot wobs; the wobble RATE on Vital patches; arrows; delay LED

- Six test sounds (Wob Open/Peak/Close, Frog Croak, Ribbit, Swamp Gurgle),
  one wob per key, from the references' wobs measured on their bass stems;
  they replace the five settings-only sounds. The page bundles every
  presets/*.vital.
- The WOBBLE panel's RATE sets LFO 1's rate on a patch that moves with
  LFO 1 and not with the wobble.
- The phone's arrows step through the starting sounds and the saved ones.
- The delay LED moves 10 ms a tap in MS.

## 2026-10-01 - Pitch and mod wheels moved and enlarged

- The panel's wheels leave the header for their own panel at the end of the
  effects row (40 x 92 px tracks, twice the old size); on the phone they
  stretch to the keyboard's height.

## 2026-10-01 - OSC wavetables; FX presets

- Nine generated wavetables for OSC 1 and 2 (Basic, Growl, Vowel, Croak,
  Fold, Sync, FM, Pulse, Steps), picked in each OSC panel's header. The page
  sends wavetable JSON (`gnarlWavetable`); `WebPanel::loadWavetable` and the
  browser engine's `gnarl_load_wavetable` load it as Vital's editor loads a
  wavetable file, and report the table names back in frames.
- A PRESET button on each of the ten effects: three or four settings each.
- docs/design/phase2-13-tables-fx-presets.md.

## 2026-10-01 - More tables, FX presets and sounds

- Nine more generated wavetables (18): Wub, Yoi, Screech, Hollow, PD, Comb,
  Metal, Tear, Harmonic.
- FX presets: six or seven per effect, 62 in all.
- Ten built-in sounds on the generated tables (Yoi Talk, Tear Growl, Metal
  Grind, Screech, Old Wub, Triplet Riddim, PD Zap, Hollow Bark, Croak Table,
  Comb Squelch), their brightness and length measured against the
  references' wobs. `tools/build_presets.mjs` can put a generated table in
  a patch (`table`), importing `ui/src/wavetables.ts`.

## 2026-10-01 - Tempo: 140 BPM, and a TEMPO button on the phone

- The browser build played every patch at the tempo saved in it - Vital's
  120 BPM for all but Vinny Bass 2 - so every tempo-synced wob was 17%
  slower than designed. The page now holds its own tempo, 140 BPM, and
  re-applies it after every load, as a DAW's tempo wins in the plugin.
  A TEMPO button steps 140 / 145 / 150 (riddim is written at 140 or 145
  and mixed at 150), remembered in the browser.
- The built-in patches save 140 BPM instead of 120.

## 2026-10-01 - Phase 4: the AI button generates a sound

- The AI button makes a new patch from a random seed
  (`ui/src/generate.ts`). It uses one of GNARL's tables, a one-shot or
  looping wob, a random LFO shape and drive/fold/FX within the ranges the
  references measured at. It needs no network and loads like a starting
  sound. `tools/generate_patches.mjs` writes generated patches to files;
  `tests/test_generate.py` renders and measures them.
- `ui/tsconfig.json`: `allowImportingTsExtensions`, so the generator
  imports `./wavetables.ts` in a form Node can run.

## 2026-10-01 - The sound matcher; Ref Wob 1-6; the generator varies them

- `tools/match.py`: searches GNARL settings for the patch whose render is
  closest to a target wob, on a smoothed log-mel spectrogram of the growl
  band. `tools/generate_patches.mjs --tables` writes GNARL's tables for it.
- Built-in presets Ref Wob 1-6: the matcher's best patch for one wob from
  each reference drop (`presets/source/matched/`). They lead the preset
  list after Vinny Bass 2; the ten style presets are no longer listed.
- The AI button makes variations of Ref Wob 1-6 instead of building every
  sound from one voice. `tests/test_generate.py` measures each against its
  base.
- `tools/build_presets.mjs`: a sourced patch can carry a comment.

## 2026-10-02 - The AI button: pick the best

- The AI button opens four sounds. Tap to hear, PICK the closest, and the
  next four grow from the pick (three near, one wild); BACK, NEW, KEEP.
  `generate.ts` `evolvePatch` makes a child of any patch at a given
  strength.
- A variation's volume is worked out from its base's level, carried in the
  patch (`gnarl_level`), so a chain of picks neither creeps up nor fades.
  `tests/test_generate.py` follows five chains twelve picks deep;
  `tools/generate_patches.mjs --chain` writes them.
- docs/design/phase4-03-pick.md, including the recognisers tried (OpenL3;
  Syntheon in phase4-02).

## 2026-10-02 - Sig Wob 1-5

- Built-in presets Sig Wob 1-5: `tools/match.py --openl3`'s matches to
  each reference track's signature wob, found with YAMNet, VGGish and
  OpenL3. They follow Vinny Bass 2 in the preset list and are the AI pick
  mode's first bases (with Ref Wob 1-6).
- A variation gets 5 dB of room (was 4.5).

## 2026-10-02 - MATCH A SOUND: the matcher in the app

- The AI sheet's MATCH A SOUND: choose an audio file of one wob, and the
  sound matcher searches GNARL settings for it on the device, rendering
  candidates with the WebAssembly engine in Web Workers; the four closest
  come back as Match 1-4, ready for PICK. `ui/src/match/` ports
  `tools/match.py`'s genes, patch build, log-mel measure and search.
- The plugin's panel page now carries the WebAssembly engine as well, for
  MATCH only; the plugin still plays through its native engine. The
  release workflow's desktop jobs take the engine from the web job.
- `tools/match_web.mjs`: the in-app matcher from Node.
  `ui/tests/web.test.mjs` runs MATCH in Chromium on a known patch.
- docs/design/phase4-04-match-in-app.md.

## 2026-10-02 - Preset sync; deploying the backend

- CLOUD in the preset sheet (plugin and phone): one list of patches opened
  by a sync code, SYNC-XXXX-XXXX-XXXX-XXXX, with no account. NEW CODE or
  USE CODE; UPLOAD the current patch; tap to load; x to delete; FORGET.
  `ui/src/sync.ts`; off until a build names a server
  (`VITE_GNARL_SYNC_URL`, the release workflow's `GNARL_BACKEND_URL`).
- The plugin answers `gnarlPresetSave` with the current patch (the JSON a
  DAW saves), or nothing while the licence keeps saving off.
- The backend's `/sync` endpoints (`backend/src/sync.ts`, stores a hash of
  each code, bounded sizes and counts, 503 on its own faults), its tables
  (`schema.sql`, `migrations/0003_sync.sql`), and
  `.github/workflows/backend.yml`, which tests, migrates and deploys it.
- Tests: `backend/test/sync.test.ts`, `ui/tests/sync.test.mjs`.
  docs/design/phase8-01-sync.md.

## 2026-10-02 - The AI makes wobs, inside Vinny Bass 2's recipe

- The AI button's sounds are all variations of Vinny Bass 2, the
  producer's patch, keeping its four LFO routes (the rhythm on the level
  and comb filter, the spectral sweep, the bend, the drive) and moving
  their timing (1/8, 1/8T, 1/16, 1/4T), depth and tone (`generate.ts`
  `riddimVary`). The matcher's Sig and Ref Wobs, which measured no
  beat-locked movement, are no longer bases.
- The starting-sound list is Vinny Bass 2 and Riddim Sub.
- `tests/test_generate.py` requires every variation to wob (movement at
  least 0.4 at a riddim rate) and to be no harsher than Vinny Bass 2.
  docs/design/phase4-05-riddim-recipe.md.
- The AI also makes 1/4 wobs (one a beat, LFO 4's bend off for them); each
  first round of four has one.
- AI sounds get delay or reverb on some, not all: dry, a tempo-synced
  delay, reverb with its lows cut, or Vinny Bass 2's light both. The AI
  sheet ends with how to say what is wrong.
- Sixteen wobs in the starting list, after Vinny Bass 2 and Riddim Sub:
  Wob Eighth/Triplet/Quarter/Stutter, each Dry/Delay/Verb/Space, made in
  Vinny Bass 2's recipe and levelled to peak at -4 dBFS at D#3 FL.
- The AI goes much further from Vinny Bass 2 on a new sound: the sweep's
  kind, a warp, unison, a second gated oscillator, the distortion's kind,
  the wob's curve and more tables - still inside the four LFO routes.
- The AI's sounds are levelled by measurement: each is rendered by the
  engine (in the page's workers, and in tools/generate_patches.mjs) and its
  volume set so its peak is -5 dBFS. No formula held the wider sounds' level.

## 2026-10-02 - MATCH A SOUND searches inside the riddim recipe

- MATCH's candidates are now sounds the AI makes from Vinny Bass 2
  (`ui/src/match/recipe-search.ts`), so every match wobs; the one-wob genes
  search (`match-search.js`) is gone. The four are levelled as the AI's are.
  `tools/match_web.mjs` runs the same search. Against a known triplet wob:
  5.23-6.24 on the matcher's measure, at the right rhythm, where thirty
  random sounds of the recipe score 7.40 at best.

## 2026-10-03 - FROM MY SOUND

- A FROM MY SOUND button in the AI sheet: four new sounds grown from the
  patch now loaded (three close, one wild step), read back from the engine
  as `.vital` JSON and levelled like any round. A producer's own Vital
  patch becomes an AI base by opening it. docs/design/phase4-05-riddim-recipe.md.
## 2026-10-03 - VOLUME wob, a sliding matrix, SAVE in the plugin

- VOLUME in the wobble panel: one tap sets the oscillators' level to 0
  and the wobble on it at full - the gate wob made as in Vital, without a
  LEVEL knob. docs/design/phase2-08-panel-controls.md.
- The mod matrix slides: a drag on a route's amount no longer stops after
  one step, the source and destination slide through their choices, and
  each route has a delete button.
- SAVE in the plugin's preset sheet: the patch as a .vital file in GNARL's
  user preset folder, listed under MY PRESETS (open, move to the bin).
  docs/design/phase2-12-presets.md.
- TIPS beside the AI button: a popup of step-by-step recipes for a wob
  (basic gate wob, moving tone, talking wob, growl, heavy FX, sub and
  space, the AI), each naming the panel's own sections and controls.
- The backend deploy workflow hands Stripe's webhook signing secret to the
  Worker when the repository has STRIPE_WEBHOOK_SECRET, so payments can be
  switched on from GitHub alone.

## 2026-10-04 - Delay step lengths 1/4 and 1/2

- The delay line's STEP LENGTH also offers 1/4 and 1/2 (after 1/16, 1/8T,
  1/8). docs/design/phase2-11-ddl.md.

## 2026-10-04 - DRUMS and RIDDIMIZE

- DRUMS: riddim drum loops (kick, snare, hat, open hat), synthesized, from
  patterns and sounds measured off the producer's reference tracks
  (tools/measure_drums.py -> references/drums.json -> tools/drum_templates.py);
  a 16-step grid, GENERATE, PLAY, EXPORT as a 4-bar WAV.
- RIDDIMIZE: a sample (or GNARL's loaded sound) into a riddim one-shot -
  rhythm gate, filter sweep, drive/fold/crush, OTT-like squash, sub - EXPORT
  as WAV.
- The plugin writes exports to Documents/GNARL/Exports and opens the folder
  (web_panel.cpp gnarlExportWav, gnarlRevealExports); the phone downloads.
- tools/render_tools.mjs renders both from the command line;
  tests/test_drums_riddimize.py measures them. docs/design/phase4-06-drums-riddimize.md.

## 2026-10-04 - TIPS as a guided tour

- TIPS points at each control in turn (ring, arrow, a bubble with BACK /
  NEXT) instead of listing steps; it opens the phone tab or FX page a
  control is on. ui/src/tour.ts; the recipe list moved there from main.ts.

## 2026-10-04 - Faster opening; FL Studio's keys

- The plugin window no longer builds Vital's editor behind the panel; it is
  built when ADVANCED is first pressed (synth_editor.cpp,
  synth_gui_interface.cpp: createGui(), and a missing editor tolerated).
- The panel builds MATCH's wavetables on first use, not at load, and carries
  its patches and engine as inert data blocks (ui/src/data.ts), each
  wavetable stored once.
- F1-F12 and Space in the panel go to the host's window, as from Vital's
  editor (src/plugin/host_keys.cpp, Windows), so FL Studio's F5/F6 work and
  F5 no longer reloads the panel.

## 2026-10-05 - DRUMS rebuilt

- One-bar patterns repeated four times; an edit is in every bar, and plays
  on without restarting. Per row: a pattern library (< >), RND, LOCK; hats in
  4 STEP, OFFBEAT, 1/8, 1/16, SPARSE and TRAP patterns with rolls; EXPORT
  STEMS. FL Studio-style beat colours, beat numbers, a playhead and the
  playing bar lit. ui/src/drums/, ui/src/audio/preview.ts.

## 2026-10-05 - Fitted drum kits; no track named in the plugin

- DRUMS' kick and snare fitted to measurements of the producer's tracks
  (tools/drum_prints.py, tools/fit_drums.mjs, ui/src/drums/kits.json: KIT
  01-12). The synth gained a kick hold and click length, and a snare noise
  width, crack, body length, high-pass and layered kick.
- The matched presets' comments and source names no longer name tracks; the
  drum data is numbered; tests/test_drum_prints.py checks what ships.

## 2026-10-16 - Panel fixes; the site plays GNARL

- Panel: OSC 1 and the vowel display no longer wobble with no note playing
  (the wobble preview ran on its own clock); the WOBBLE playhead shows only
  while a note plays. The window's grid column is pinned to the window: the
  header had grown 57px past it and cut off MASTER, the matrix amounts and
  PITCH/MOD on the right. ui/src/draw.ts, ui/src/styles.css.
- Site: PLAY IT NOW opens the phone version (the real engine) in the page
  (site/src/play.ts); a SOUNDS section plays six built-in presets over
  DRUMS loops, rendered by GNARL (tools/render_demos.mjs,
  site/public/sounds/, site/src/sounds.ts); the interface picture is
  today's panel; the copy describes what GNARL has now.
- check_fork.py allows the site's SOUNDS clips, one by one as site/public/sounds/sounds.json lists them; any other committed audio still fails.

## 2026-10-16 - Site: play at the end, motion on scroll, phone 3D

- The hero sells (GET IT, HEAR IT); playing GNARL in the browser is at the
  end of the page only.
- Cards rise, their rules draw out, headings wipe in and rows slide in one
  after another as they scroll into view, and a line along the top shows how
  far down the page you are - all from the scroll position (site/src/
  motion.ts), replacing a timed fade-in.
- Phones: the 3D and rain canvases no longer resize when the address bar
  slides (100lvh, same-size resizes skipped), which rebuilt the render
  targets mid-scroll and made the object grow on the way back up; the pixel
  ratio starts at 1.25 instead of 1.6.
- No play button on the site, and no mention of playing in the browser
  (site/src/play.ts removed): GNARL is to be sold, and the SOUNDS clips are
  the showcase.

## 2026-10-16 - Site security headers; the key by email; buyers-only downloads

- vercel.json: HSTS, a Content-Security-Policy per part of the site (the
  marketing pages strict; /app, which compiles WebAssembly and builds
  MATCH's core at run time, looser), X-Frame-Options, nosniff,
  Referrer-Policy, Permissions-Policy, COOP. Every page was loaded in
  Chromium under them with no violation; a policy with the analytics or
  WebAssembly removed showed the violations.
- The licence server emails each buyer their key and download links, once
  (backend/src/stripe.ts emailLicence, migrations/0004_email.sql); off until
  Resend is configured.
- GET /download streams the release zips from a private R2 bucket for an
  active licence only (backend/src/downloads.ts); release.yml uploads them,
  the backend workflow binds the bucket once R2 is on, and
  GNARL_PUBLIC_DOWNLOADS=false keeps them off the public release. The
  thank-you page uses the buyer's own links when they work.

## 2026-11-05 - The plugin's window: opens faster, never dead, FL's right-click menu

- The panel's page no longer carries its 5.8 MB of built-in patches (and
  MATCH's engine): the plugin serves them beside it and the page fetches them
  once it is up (ui/src/data.ts, web_panel.cpp getResource,
  ui/scripts/inline.mjs, CMakeLists.txt). Measured in Chromium, the panel is
  built in 185-230 ms instead of 340-610 ms. The phone page is unchanged.
- A first open in FL Studio could leave the panel unconnected until the
  window was closed and opened again: the page now asks the plugin again
  until it answers (ui/src/bridge.ts), and the plugin hides and shows the
  browser - what reopening did - while the page has not connected, then
  remakes it once (WebPanel::recoverUnconnectedPage).
- Right-click is the host's menu: on a knob, FL Studio's menu for that
  parameter (automation clip, link to controller), elsewhere its plugin
  menu; never the web view's Back / Refresh / Print menu. Text fields keep
  theirs; a matrix row's right-click still removes its route.

## 2026-11-08 - Reopening the plugin's window is instant; no browser menu

- The web panel belongs to the plugin, not the editor: closing GNARL's
  window parks it, still loaded, in a hidden window and the next open takes
  it back (SynthPlugin::claimWebPanel / parkWebPanel), so reopening starts
  no browser and loads no page. Windows and macOS; Linux as before.
- JUCE patch: a WebView2 follows its component into another window (and is
  remade there if Windows refuses), the VST3 wrapper deletes the editor
  before its window on Windows, and the web view's own right-click menu is
  off.
- The WebView2 profile is kept in %LOCALAPPDATA%\GNARL\WebView2 instead of
  the temp folder; the web view's background is the panel's colour while it
  loads.
- Right-click and FL Studio's keys work even when the plugin's bridge
  arrives after the page has started (ui/src/main.ts).

## 2026-12-06 - Riddim wobble (riddim system, phase 1)

- Four appended host parameters (0x01000D, after `delay_steps`):
  `wobble_tempo` (1/1 to 1/32 with triplets and dotted; 0 defers to
  `wobble_rate`), `wobble_retrigger` (Note / Grid), `wobble_amount` (the
  Wobble Amount macro, scaling every route at once) and
  `wobble_wheel_tempo` (the rate a note gets when the mod wheel is up as it
  starts, latched per note).
- A new patch's wobble restarts on each note. A patch saved without
  `wobble_retrigger` loads as Grid, so every older patch plays as it did
  (`src/common/gnarl_migrations.h`, used by the plugin, the renderer and the
  browser engine); all 47 committed patches render byte-identical.
- `tests/test_wobble.py` covers every rate, retrigger with its phase knob,
  the wheel's rate and the amount (bit-identical at 100%).

## 2026-12-06 - RIDDIM GENERATOR engine

- `ui/src/riddim/`: seven style recipes as JSON. A generator turns a recipe,
  a seed, four macros (aggression, movement, darkness, rate) and five locks
  into a patch. Hard rules hold for every result: a synced wobble that
  restarts on each note, the mono sub with the growl high-passed above it,
  grit into OTT, and a level measured offline to -6 dBFS.
- Also: mutate, undo/redo of the last 20, and the wobble shape library.
- The OSC tables gain `Sine`, appended (for the Sine + FM source).
- `tools/riddim_generate.mjs` and `tests/test_riddim.py`
  (docs/design/riddim-02-generator.md).

## 2026-12-14 - The AI button grows sounds from the open one

- The AI sheet's four sounds now grow from the sound that is open, changing
  only its timbre: osc 1 and 2's wavetable and place in it, the warp, the FM
  knob, filter 1 and the unison. The wobble, every LFO, envelope,
  modulation and effect stay as they are; the mono sub is switched off (the
  producer makes the sub separately); the low end is left alone.
- Each round makes twelve, and the browser engine judges them: they must
  still move, and still sound like the producer's references. The
  references are three of the producer's patches, measured; only the numbers
  are kept, in `ui/src/riddim/references.json`. The best four are levelled
  to -6 dBFS.
- SAVE in the AI sheet writes the sound into a "GNARL Riddim" bank, a
  folder in the user preset folder (`gnarlPresetWrite {name, bank}`).
- `ui/src/riddim/timbre.ts`, `tools/timbre_ai.mjs`, `tests/test_timbre.py`
  (docs/design/riddim-03-timbre.md).

## 2026-12-22 - The wobble's panel controls

- The panel's WOBBLE LFO shows every rate the engine has (`wobble_tempo`):
  1/1 to 1/32 straight, triplets 1/2T-1/16T and dotted 1/2D-1/16D, in three
  rows with each triplet and dotted rate under the straight one it divides.
  A patch from before the list (`wobble_tempo` 0) lights the rate
  `wobble_rate` plays; a patch moved by LFO 1 sets LFO 1 to any of the
  fourteen.
- NOTE / GRID beside RATE (`wobble_retrigger`), an AMOUNT knob
  (`wobble_amount`), and MOD WHEEL RATE (`wobble_wheel_tempo`), a dropdown.
- SHAPE has the shape library beside SINE, SOFT SQR and DRAW: TRI, SQUARE,
  STEP 4/8/16, RAMP, YOI and BOUNCE. A library shape reaches the engine as
  LineGenerator points: `gnarlWobbleShape {kind: 'line', line}` in
  `web_panel.cpp`, `gnarl_wobble_line` in the browser engine.

## 2026-12-22 - The grit chain: DIST -> FOLD -> CRUSH -> OTT

- `compressor_after_distortion` (ORDER GRIT / FREE): the multiband
  compressor runs straight after the distortion rather than where Vital's
  effect order puts it (`ReorderableEffectChain::processEffect`). On for a
  new patch; off for a patch saved before it (`applyLegacyDefaults`), so old
  patches keep Vital's order.
- `distortion_oversampling` (1X/2X/4X): the drive stage's curves (soft, hard,
  linear fold, sine fold, TUBE) and FOLD run at 2x or 4x through polyphase
  IIR halfband filters (`HalfbandStage`, `CurveOversampler` in
  `distortion_module.h`). The dry of each stage's MIX goes through the same
  filters, so a MIX below 100% does not comb. Bit crush and downsample are
  not oversampled.
- The OTT: `compressor_input_gain` and `compressor_output_gain` (-30 to
  +30 dB), and adjustable crossovers `compressor_low_cutoff` (40-800 Hz) and
  `compressor_high_cutoff` (1-12 kHz), which Vital fixed at 120 Hz and
  2.5 kHz (`MultibandCompressor::setCrossovers`;
  `LinkwitzRileyFilter::setCutoff` recomputes only on a change).
- The panel: the DRIVE page is GRIT (DIST with its 1X/2X/4X, FOLD, CRUSH,
  OTT); a new OTT page has IN, DEPTH, TIME (attack and release together),
  OUT, both crossovers, DOWN/UP/GAIN per band and a meter per band: gain
  reduction from Vital's band levels, which every frame now carries
  (`web_panel.cpp`, `gnarl_ott_levels` in the browser engine).
- `tests/test_grit.py` (docs/design/riddim-04-grit.md). Every committed
  patch renders byte-identically to the build before.

## 2026-12-22 - The GNARL Riddim bank: ten starting sounds

- Ten new built-in patches in `presets/`, in `ui/src/web/factory.json` with
  `"bank": "GNARL Riddim"`: Classic Wobble 1-4, Triplet Riddim 1-8T, Yoi
  Formant, Metallic Comb, Hard Square Riddim, FM Growl, Resampled Bass, Sub
  Only, Minimal Riddim 1 and 2. Built from specs in
  `tools/build_presets.mjs` (`RIDDIM_BANK`, `riddim()`; `--bank` writes only
  these, a name writes one); the wobble shape now travels in a spec
  (`wobbleShape`). Every older preset file is unchanged.
- Each wob uses the wobble macro at its named rate, the VOLUME gate, and the
  grit chain in order at 2x; no sub, no high-pass. Levelled and judged as
  the AI button's sounds are, against the producer's three references (as
  numbers): `tools/riddim_bank.mjs`.
- The preset sheet lists the bank first under GNARL RIDDIM (plugin and
  phone), all ten with no inner scroll; the sheet scrolls as a whole when
  taller than the window, capped in the desktop panel's own pixels.
- `tests/test_riddim_bank.py`; the bridge and web tests check the sheet
  (docs/design/riddim-05-bank.md).

## 2026-12-23 - The GNARL Riddim bank in triplets

- Yoi Formant, Metallic Comb, FM Growl and Minimal Riddim 2 wob in 1/8
  triplets instead of straight 1/8s (the producer: "1/8T it's needed for
  riddim"), re-levelled to -6 dBFS; seven of the nine wobs are 1/8T. Every
  wob still within the AI's limits (moves 0.43-0.78, 4.5-8.7 dB from the
  nearest reference); docs/design/riddim-05-bank.md.

## 2027-01-02 - The website rebuilt around a 3D GNARL

- `site/` (a separate program, not GPL): the landing page is now one solid
  GNARL unit in three.js - the plugin's panel laid out as hardware, in the
  plugin's colours and fonts (Archivo, JetBrains Mono, bundled) - beside the
  words on a desktop, above them on a phone. Each section turns the camera
  to its module: WOBBLE's rate keys change the unit's wob at the real rate
  (1/8T is 7 a second at 140 BPM), VOWEL's keys its formant screen, GRIT
  lights DIST -> FOLD -> CRUSH -> OTT in turn, AI pulses AI PRESET. A clip
  playing in SOUNDS draws its own waveform on the OSC screen and repaints
  the page and the unit's lights. `site/src/device.ts`, `main.ts`,
  `site.css`; structure borrowed from the producer's 808 site (split hero,
  sound shelf, price bars, link tiles).
- Removed: the boot screen, the particle journey and its helpers (`boot.ts`,
  `journey.ts`, `loader.ts` and eight more). The logo's stroke glyphs moved
  to `site/src/glyphs.ts`; `tools/make_logo.py` reads them there and writes
  identical marks.
- `tools/screenshot_site.mjs` photographs every section at both sizes once
  the camera reports it has arrived (`window.gnarlSite.isSettled()`).
- "55 built-in patches" (was 45) in the page's text and structured data.

## 2027-01-02 - Website skins

- `site/` (not GPL): five skins for the 3D unit and the page, one table each
  in `site/src/themes.ts` - Violet (the plugin's own, still the default),
  Chrome (silver and graphite), Acid (matte black and lime), Infrared (red
  and amber), Arctic (white, a light page). Picked with `?theme=<id>` or the
  footer's SKIN row, remembered on the device; the unit re-skins in place
  (`device.setTheme`). Every colour in `device.ts` and `site.css` now comes
  from the table.
