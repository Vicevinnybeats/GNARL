# GNARL — project context

A VST3 synthesizer for riddim and dubstep sound design, for FL Studio and
Ableton on Windows and macOS. Sound target: aggressive triplet growls,
formant wobbles, heavy FX.

**GNARL is a fork of [Vital](https://github.com/mtytel/vital)** (GPLv3) with
riddim-specific features added. It stopped being a from-scratch engine on
2026-09-30; that engine is preserved, unmodified, on the branch
`custom-engine-archive` at `222948c`.

**Read this file before writing any code in this repository.** The
real-time rules in §3 are not style preferences — violating one produces
crackles, dropouts or hangs in a customer's session.

---

## 1. Architecture

```
src/synthesis/     the audio engine. Almost entirely JUCE-free (2 of 147
                   files touch JUCE). namespace vital, Processor graph,
                   SIMD over voices via poly_float.
src/interface/     the OpenGL UI, skinned through look_and_feel/skin.{h,cpp}
src/common/        SynthBase, preset load/save (load_save.cpp), tuning,
                   synth_constants.h (file extensions live here)
src/plugin/        the VST3 entry point (synth_plugin.cpp)
src/standalone/    the standalone app
src/headless/      the offline renderer: preset in, WAV out

plugin/ standalone/ headless/ tests/
                   Projucer .jucer files AND their generated projects:
                   builds/vs17 (Windows), builds/osx (Xcode), builds/linux*
third_party/       JUCE 6.0.5 (modules ONLY, Vital-modified), VST3 SDK,
                   kissfft, json, concurrentqueue; juce-patches/ (JUCE 8)
icons/  fonts/     UI glyphs, GNARL's marks, fonts

ui/                GNARL's own panel (TypeScript, one HTML file). Embedded in the
                   JUCE 8 plugin (src/plugin/web_panel.cpp, docs/design/phase2-04-
                   web-panel.md); the JUCE 6 plugin still shows Vital's editor.
                   dist/gnarl-web.html is the mobile version: the same page with
                   the engine inside (ui/src/web/, docs/design/phase2-09-mobile.md)
wasm/              the engine compiled to WebAssembly for that page, no JUCE
                   (wasm/README.md)
tools/             check_fork.py (CI guard), vst3_probe.cpp (host-style
                   loader), make_logo.py + embed_logo.py, site tooling
site/              the marketing site - separate program, NOT GPL
backend/           Cloudflare Worker for licence activation - NOT GPL
```

**What we forked is older than upstream's commit dates suggest.** Upstream's
newest commit is 2022, but 16 of its 17 commits edit only `README.md`: the
source is a single dump from **2021-02-10**, Vital 1.0.x. Every fix upstream
made after that is absent. When a bug looks like one Vital's binary doesn't
have, that is probably why.

## 2. Build

Verified on Linux (Ubuntu 24.04, GCC 13). Windows and macOS are built **only
in CI** — nobody develops on them here, so a green Linux build says nothing
about their project files.

```bash
# Linux dependencies. debian/control's list is INCOMPLETE: it lacks
# libcurl4-openssl-dev and libsecret-1-dev, and the second one fails at LINK
# time, after a four-minute compile.
sudo apt-get install -y mesa-common-dev libasound2-dev libfreetype6-dev \
  libx11-dev libxrandr-dev libxinerama-dev libxcursor-dev libxcomposite-dev \
  freeglut3-dev libjack-jackd2-dev libgl1-mesa-dev libcurl4-openssl-dev \
  libsecret-1-dev libfontconfig1-dev ninja-build   # the last two: JUCE 8 / CMake

make vst3 CONFIG=Release              # -> plugin/builds/linux_vst/build/GNARL.vst3
make headless_server CONFIG=Release   # -> headless/builds/linux/build/gnarl-render

python3 tools/check_fork.py           # the CI guard; run before pushing

# Load the VST3 the way a DAW's scanner does, and ask it who it is
g++ -std=c++17 -I third_party/VST_SDK/VST3_SDK tools/vst3_probe.cpp -o /tmp/probe -ldl
/tmp/probe "$PWD/plugin/builds/linux_vst/build/GNARL.vst3/Contents/x86_64-linux/GNARL.so"

# Render a preset. GNARL flags: --bits 32 (float), --block N, --start S
# (transport position at note-on), --save F (write the patch). Cap: 60 s.
headless/builds/linux/build/gnarl-render --headless -o out.wav -l 4 -m C1 -b 140 patch.vital

python3 tests/test_wobble.py          # renders + measures the wobble macro
python3 tests/test_vowel.py           # each vowel button produces its vowel
python3 tests/test_drive_chain.py     # FOLD = Vital's fold; CRUSH bits, hold, block size; TUBE; SOFT
python3 tests/test_grit.py            # ORDER, oversampling's aliases and dry, OTT IN/OUT and crossovers
node tools/riddim_bank.mjs            # the GNARL Riddim bank measured as the AI judges (prints RIDDIM_VOLUMES)
python3 tests/test_riddim_bank.py     # the bank: rates, levels, no sub, within the AI's limits
python3 tests/test_fm.py              # FM knob = Vital's FM warp, bit for bit; osc FOLD
python3 tests/test_measure.py         # Phase 3's instrument on known signals + GNARL renders
python3 tests/test_ddl.py             # the delay's STEPS: echo times, old presets, block size
python3 tests/test_isolate.py         # measuring under drums: --isolate hpss, --bpm auto (needs librosa)
node tools/build_presets.mjs          # presets/*.vital, the built-in patches, from their specs
python3 tests/test_generate.py        # the AI button's generator: variations rendered, measured against their bases
python3 tests/test_timbre.py --parents a.vital ...   # the AI button since 2026-12: new timbres from the open sound, same wob, no sub
node tools/timbre_ai.mjs parent.vital outdir SEED   # one AI round as the button makes it (--references, --judge, --vary)
python3 tools/measure_drums.py t1.mp3 t2.mp3 --json references/drums.json   # drums of reference tracks (numbers only)
python3 tools/drum_templates.py       # references/drums.json -> ui/src/drums/templates.json (DRUMS)
python3 tests/test_drums_riddimize.py # DRUMS hits on their steps, the drum instrument's accuracy, RIDDIMIZE's rhythms
node tools/render_tools.mjs drums SEED BPM out.wav    # a DRUMS loop; riddimize in.wav out.wav for RIDDIMIZE
python3 tools/drum_prints.py t1.mp3 ... --json /tmp/prints.json   # kick/snare fingerprints of tracks (NOT committed)
node tools/fit_drums.mjs /tmp/prints.json ui/src/drums/kits.json  # GNARL kits fitted to them (KIT 01.., never a track name)
python3 tests/test_drum_prints.py     # the kits as fitted; no reference track named in anything that ships
python3 tools/match.py target.wav --midi 29 --tables DIR --out p.vital   # the sound matcher (phase4-02)
node tools/match_web.mjs target.wav --midi 39 --out p.vital   # the same matcher as the app's MATCH, inside the riddim recipe (phase4-04)
GNARL_PROBE_STATE=presets/x.vital /tmp/probe GNARL.so --render out.f32   # a patch loaded as a DAW restores one

# Phase 3: measure a reference locally (JSON only), compare a patch with it
python3 tools/measure.py ref.wav --bpm 140 --from 61 --to 69 --json references/x.json
python3 tools/compare.py references/x.json patch.vital --bpm 140 --note F1
python3 tools/measure.py track.mp3 --bpm auto --isolate hpss --scan 8 --json references/x-scan.json
python3 tools/measure.py track.mp3 --bpm auto --isolate hpss --drops 8 --json references/x-drops.json
python3 tools/compare.py references/x-drops.json patch.vital --drop 1 --bpm 140 --note F1
(cd ui && npm run build && npm test)  # the panel's bridge, in Chromium, against a fake plugin

# The mobile version (wasm/README.md): engine to WebAssembly, then the page
source /path/to/emsdk/emsdk_env.sh && wasm/build.sh
python3 tests/test_web.py             # browser engine vs gnarl-render
(cd ui && npm run build && node tests/web.test.mjs)   # dist/gnarl-web.html end to end
(cd ui && node tests/sync.test.mjs)   # CLOUD: two phones, one list, a stand-in server
(cd backend && npm test)              # licences, payments, sync in workerd against a local D1
python3 tests/test_sub.py --plugin /tmp/probe "$PWD/plugin/builds/linux_vst/build/GNARL.vst3/Contents/x86_64-linux/GNARL.so"
                                      # the mono sub; --plugin adds the mid-block note check

# The CMake + JUCE 8 renderer and VST3 (docs/design/phase2-03-juce8.md),
# and the gates they must pass: identical to the JUCE 6 builds
cmake -B build-cmake -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build-cmake --target gnarl_render gnarl_plugin_VST3 gnarl_licence_tests
build-cmake/gnarl_licence_tests_artefacts/Release/gnarl_licence_tests   # Phase 7's policy
python3 tools/compare_renders.py headless/builds/linux/build/gnarl-render \
  build-cmake/gnarl_render_artefacts/Release/gnarl-render
python3 tools/compare_plugins.py /tmp/probe \
  "$PWD/plugin/builds/linux_vst/build/GNARL.vst3/Contents/x86_64-linux/GNARL.so" \
  "$PWD/build-cmake/gnarl_plugin_artefacts/Release/VST3/GNARL.vst3/Contents/x86_64-linux/GNARL.so"
```

**JUCE is patched.** Vital shipped a modified JUCE 6.0.5 and the editor
depends on it (above all, mouse positions on scaled displays). CMake applies
`third_party/juce-patches/juce-8.0.9-gnarl.patch` to the fetched JUCE 8; its
README lists every change and why. Never edit a fetched JUCE in place.

**Compiler flags are part of the sound.** With `-ffast-math -flto`, a stray
`-O3` (CMake's default, or `juce_recommended_config_flags`) made the reverb
differ at -132 dB. CMake passes exactly the Makefiles' flags; do not link
JUCE's recommended config flags.

**JUCE 8's OpenGL differs from 6 in ways that only show on screen**:
- textures are exact-size unless patched (Vital assumes power-of-two);
- the viewport comes from `getScreenBounds()`.
Build the standalone wrapper (`gnarl_plugin_Standalone`) and screenshot it
under Xvfb at scale 1 and 2 after any editor or JUCE change.

**The renderer exits with an error if a named patch cannot be loaded.**
Upstream's ignored the failure and rendered the init patch with exit code 0.

**The renderer is deterministic**: rebuilt from clean and run again, the WAV
is byte-identical. That is what makes a comparison between two renders a
measurement of the *patch* rather than of the run — Phase 3 rests on it.

CI (`.github/workflows/build.yml`): `guard` gates everything; then Linux
(VST3 + renderer + host-style load + a render), Windows (`msbuild`,
toolset overridden v141 → v143), macOS (`xcodebuild`, ARCHS overridden to
`arm64 x86_64` — the project also asks for `arm64e`, which hosts do not load
for third-party code). Both desktop builds are unsigned.

**Building on a Mac with Xcode 15 needs `DEPLOYMENT_LOCATION=NO`**, as CI
passes. Upstream's project installs straight into `~/Library/Audio/Plug-Ins`
with `DSTROOT = /`, and Xcode 15 then treats the filesystem root as a build
directory containing its own output: "Cycle inside a single target". Copy
the bundle from `plugin/builds/osx/build/Release/` by hand.

**On Windows the project installs itself**: a post-build step copies
`GNARL.vst3` into `C:\Program Files\Common Files\VST3\`, which is where FL
Studio and Ableton scan. CI skips it (`/p:PostBuildEventUseInBuild=false`)
because that folder does not exist on a runner.

### Project files: two copies of everything

There is **no Projucer here** — the vendored JUCE is `modules/` only. So a
build setting lives in two places, the `.jucer` and the generated project,
and both must change together or a regeneration silently reverts one:

- `JUCE_VST3_CAN_REPLACE_VST2=0` and `NO_AUTH=1` are in the `.jucer`
  `defines` **and** every `AppConfig.h`.
- Adding a source file means editing the `.jucer`, the `.vcxproj` +
  `.filters`, the Xcode project and the Linux Makefile. This is why a CMake
  migration is planned; until then, prefer adding code to existing files
  where it genuinely belongs.
- `BinaryData.{h,cpp}` is Projucer output. `tools/embed_logo.py` rewrites
  the four logo entries in place; do not hand-edit the rest.

**Edit project files by LIST ITEM, never by line or by regex over XML.**
During the fork, deleting lines containing a path removed whole 900-char
flag lines; a quoted-token regex ate XML attributes; and a `;REQUIRE_AUTH`
pattern ate the `;` of the `&#10;` entity before it, leaving `&#10"`. Each
produced a file that looked edited and was broken. `check_fork.py` parses
every project file as XML for exactly this reason.

## 3. Real-time audio thread rules — hard constraints

`SynthPlugin::processBlock` and everything it calls, transitively, runs on
the audio thread. That thread has a hard deadline (at 48 kHz / 256 samples:
5.3 ms) and missing it produces an audible click. There is no "usually fine".

In Vital's terms, that means every `Processor::process(int num_samples)` and
`processWithInput`, everything `SoundEngine` drives, and
`SynthBase::processAudio`. Constructors, `setSampleRate`, and anything the
UI calls are not audio-thread code — but check which thread before assuming.

**Never, on the audio thread:**

| Forbidden | Why | Do instead |
|---|---|---|
| Allocate or free memory | `malloc` takes a global lock with unbounded latency | Size every buffer up front (constructor / `setSampleRate` / `kMaxBufferSize`) |
| `new`, `delete`, `std::vector::push_back`, `resize`, `juce::String`, `std::function` construction, `json` | All allocate | Pre-allocate; fixed-capacity containers; raw pointers |
| Lock a mutex, or `std::atomic` with a non-lock-free type | Priority inversion | Lock-free queue (`moodycamel::ConcurrentQueue`, as `SynthBase` does) or atomics on trivially-copyable types |
| Log, print, assert-with-message | IO plus allocation | Push a code into a lock-free queue; log from the message thread |
| File or network IO | Unbounded latency | Load elsewhere, hand over via a queue |
| Throw, or call anything that might | Unwinding is unbounded | Return error codes |
| Touch a `Component` or anything needing the message lock | Needs the message lock | Communicate via atomics / queues |
| Sleep, spin-wait, wait on a condition variable | Blows the deadline by construction | Never wait on the audio thread |
| A virtual call per sample in a hot loop, if avoidable | Prevents inlining and vectorisation | Vital already processes blocks of `poly_float`; keep per-sample work non-virtual |
| `NaN`/`Inf` or denormals | Denormals cost 100x; NaN poisons the whole path | Clamp feedback paths; see the gap below |

**How values reach the engine in Vital.** The UI enqueues
`vital::control_change` / `modulation_change` into
`moodycamel::ConcurrentQueue`s on `SynthBase`; the audio thread drains them
(`processModulationChanges`) at the top of the block. Enqueuing may allocate
— fine, it happens on the UI thread. Dequeuing on the audio thread does not.
New UI→engine paths use the same mechanism.

**Denormals are flushed** by `ScopedNoDenormals` at the top of
`SynthPlugin::processBlock`, `SynthEditor::getNextAudioBlock` and
`SynthBase::renderAudioToFile`. Upstream had none, and the compiler does not
add it: GCC 13 no longer links `crtfastmath.o` into a `-shared` library (the
built `GNARL.so` has no `set_fast_math`), and MSVC and Clang never did. Any
new entry point that runs the engine needs the same line.

A decaying tail does NOT decay to zero, so it cannot be detected by waiting
for silence: `tests/patches/fast_tail.vital` falls to about −695 dBFS and
then sits at **−693.5 dBFS indefinitely** — a rounding fixed point, and a
*normal* float, not a denormal.

**Always:**

- Clear the output before writing it. A synth must never pass through what
  the host left in the buffer.
- Handle `numSamples == 0` and `== 1`; hosts send both. Handle blocks larger
  than declared — `processBlock` already chunks by `vital::kMaxBufferSize`.
- Handle sample-rate changes at any time, mid-session.
- A parameter that jumps discontinuously clicks: smooth it.

### Lessons from the previous engine that still apply

The retired engine's `CLAUDE.md` (on `custom-engine-archive`) records each of
these with the bug that taught it. They are properties of DSP, not of that
codebase:

- **Test block-size invariance directly.** Render the same note in 32- and
  512-sample blocks; the samples must match. That one assertion found three
  separate bugs where state leaked across a boundary.
- **A stereo path is two paths.** One filter instance run over left then
  right interleaves the channels into one state.
- **A filter instance advances once per sample, no more.** An OTT crossover
  that reused one came out 24 dB down.
- **Shared modulation (one LFO for both channels) must advance once per
  sample, not once per channel.**
- **A drive control must not double as a volume control** — and the
  compensation that is right for a narrow drive range is wrong for a wide
  one. Match RMS on a reference, measured about the mean.
- **An insertion loss is a number to measure, not to assert in a comment.**
- **`prepare()`-style resets must not run on a live rate change**, and
  `juce::SmoothedValue::reset()` snaps to the target.
- **Measure level with broadband noise, not a single tone**, for anything
  multi-tap; a tone measures a comb null.
- **Use a Blackman-Harris window for spectral assertions.** Hann leakage at
  −48 dBc once passed for aliasing.
- **A test that passes with the bug put back is not a test.** Reintroduce the
  bug and watch it fail; `check_fork.py` was verified that way.

## 4. Fork rules

- **Plugin identity is frozen:** manufacturer `Gnrl`, plugin `Gnr2`, company
  "Gnarl Audio", bundle `audio.gnarl.synth`. A DAW identifies the plugin by
  these; changing them orphans every project. `Gnr2`, not the retired
  engine's `Gnr1`, so projects made with that engine show a missing plugin
  rather than loading into an unrelated parameter set. JUCE stores the codes
  as **hex** in `JucePluginDefines.h`, which a text search for the name will
  not find — that is how the first rename missed them.
- **The account system stays compiled out** (`NO_AUTH=1`). Never connect to
  upstream's services.
- **Never use "Vital", "Vital Audio", "Tytel" or "Matt Tytel"** in names or
  marketing. Keep every copyright header and `debian/` attribution intact.
  See [`LICENSING.md`](LICENSING.md).
- **Record every change** in [`CHANGES.md`](CHANGES.md) — GPLv3 §5(a).
- **The logo is the website's**: `tools/make_logo.py` reads the stroke-font
  glyphs out of `site/src/loader.ts`, colour `#64e6ff`, painted pinned (not
  from the skin) in `synth_section.h`. Change the glyphs there, regenerate,
  re-embed, in one commit.
- File extensions (`.vital`, `.vitaltable`, `.vitalskin`, `.vitallfo`,
  `.vitalbank`) are unchanged in `synth_constants.h`, deliberately: opening a
  producer's existing patches is a feature. Changing what GNARL *saves* is a
  preset-pack decision.

## 5. Parameters and presets

- Parameters are declared in `src/common/synth_parameters.cpp`.
- **Presets store every parameter keyed by its NAME** (`load_save.cpp`:
  `settings_data[control.first]`), and every modulation by source and
  destination name. So **a parameter name is frozen once any preset uses
  it**: renaming one silently drops that value from every saved patch.
  Append new parameters; never rename, reorder or remove.
- Old presets are migrated in `LoadSave::updateFromOldVersion`, keyed on the
  `synth_version` string. A change in a parameter's *meaning* needs a
  migration there.
- A patch from **Vital 1.5** opens when it uses none of 1.5's additions
  (`LoadSave::readableNewerPatch`, and its copy in `wasm/shim/load_save.h` -
  keep the two identical); one that does is refused, as any newer patch is.
- **Every build carries the plugin's version** (`plugin/gnarl.jucer`,
  1.0.6). `jsonToState` REFUSES a patch whose `synth_version` is newer than
  the program loading it. The renderer used to say 99999.9.9, so every patch
  it saved would have opened in the plugin as the init patch.
  `check_fork.py` enforces one version across every project, `CMakeLists.txt`
  and every committed test patch. Bump them together.
- **Host order is sorted by `(version_added, name)`** (`compareValueDetails`),
  not by position in the list. A new parameter must carry a `version_added`
  newer than every existing one (upstream's highest is `0x000803`; GNARL's
  first are `0x010007`), or it sorts into the middle of the host's list and
  moves every automation lane after it. `tests/host_parameters.txt` is the
  snapshot and CI fails unless it remains an exact prefix of the live list;
  regenerate it with `check_param_order.py --update` in the same commit that
  appends.
- Ranges: skew anything frequency- or time-like so the control feels right.
- **To route something to a parameter from inside the engine, use a
  `ModulationConnectionProcessor` and connect it the way
  `SoundEngine::connectModulation` does — every step.** The step that looks
  like a detail is the audio-rate switch: an `Output` reports control rate
  only if its buffer is one sample, so for an audio-rate destination the
  source and connection become audio rate. A re-implementation that skipped
  it matched the matrix to only −15 dB and stepped once per block. See
  `SynthVoiceHandler::connectWobbleRoutes`.
- **A source Vital's matrix cannot see must be exempt from
  `disableModSource`.** The editor's modulation buttons disable any source
  with no *matrix* connection whenever the button is inactive or destroyed.
  The wobble's fixed routes are not matrix connections, and the wobble went
  silent whenever the editor opened or closed - invisible to every test,
  because the renderer and the probe never create an editor.
- **The web panel is message-thread code.** It sets values through
  `valueChangedInternal` like a Vital knob, which does NOT redraw Vital's
  editor: call `updateFullGui()` before showing it. The panel's page must be
  ASCII (`inline.mjs` enforces it) and must fetch nothing from the network -
  bundle fonts. In the PLUGIN its large data (the built-in patches, MATCH's
  engine) is two files the plugin serves beside the page
  (`web_panel.cpp getResource`), fetched once the panel is up (`ui/src/data.ts
  loadData`): inside the page it doubled the window's opening time. Code that
  reads them awaits `loadData()`. The phone page still carries them inline.
- **A first open could leave the panel dead** until the window was reopened:
  JUCE makes the WebView2 only when shown in a ready window and retries only
  on a hide/show. The page asks `gnarlConnect` again until answered, and
  `WebPanel::recoverUnconnectedPage` hides and shows the browser every 3 s
  while unconnected (then remakes it once). **Right-click** in the plugin is
  the HOST's menu (`gnarlParamMenu` -> `getContextMenuForParameter`), never
  the web view's (switched off in the JUCE patch); a control with its own
  right-click calls `preventDefault`. Page code that asks "am I in the
  plugin?" asks at the event: the bridge can arrive after the script runs.
- **The web panel belongs to `SynthPlugin`, not the editor.** Closing the
  window parks it, loaded, in a hidden window (`claimWebPanel` /
  `parkWebPanel`); reopening moves it back, which is why reopening is
  instant. That rests on two JUCE patches (the WebView2 follows its window;
  the VST3 wrapper deletes the editor before its window). Anything in the
  panel tied to one editor must be rebound in `claimWebPanel`.
- **Vital's `sub_*` parameters are not free.** They are the retired sub
  oscillator's: still host parameters, dead in the engine, migrated into osc
  3 by `LoadSave` for old presets (a preset holding `sub_octave` triggers it).
  GNARL's sub is `mono_sub_*`. Check a new name against the whole table.
- **The engine ends in a ±2.1 clamp** (`SoundEngine::init`). A test that
  raises volume to 0 dB with a driven growl can hit it and measure the clamp
  instead of the thing under test: keep test renders below it and assert so.
- **Vital's formant model ignores cutoff, resonance and drive**; it reads
  `formant_x/y/transpose/resonance`. And its two formant style LABELS are
  swapped (style 0 sounds AIUO). Measure a filter's behaviour
  (`tests/test_vowel.py` renders noise and divides) rather than trusting a
  label or a parameter name.
- **The panel must never send the engine's news back.** Anything that
  redraws from an engine value goes through `store.apply` / `refresh`
  (fromEngine). A refresh that looked like a user change made an endless
  echo loop - 12,000 host parameter changes a second while idle.
  `ui/tests/bridge.test.mjs` checks that an idle page sends nothing; run
  `npm test` in `ui/` after any bridge change.
- **Quantisation amplifies rounding.** A block-size comparison of a render
  that ends in a bit crusher turns Vital's own −113 dB block differences into
  whole-step flips; it passes or fails by where the steps fall. Test the
  stateful stage alone for exactness, and the smoothed stage against Vital's
  own figure.
- **A new mode for a choice parameter is a new SWITCH, not a new value.**
  A host automates a choice as normalised 0-1, so widening
  `distortion_type` or `osc_N_distortion_type` would move every recorded
  automation value. TUBE and osc FOLD are on/off parameters that override
  the mode; the panel shows them as one more option (`flag` in
  `ui/src/params.ts`). And a warp override must reach
  `setFourierWaveBuffers` too - it reads the warp type separately.
- **The browser build is the same engine, not a copy.** `wasm/` compiles
  `src/unity_build/synthesis.cpp` unchanged; an engine change reaches the
  phone page by rebuilding. It differs from the desktop in kissfft, libc++
  (random phases) and no denormal flush (wasm/README.md);
  `tests/test_web.py` holds it to the desktop renderer. Compare with random
  phase off. An AudioWorklet has no TextEncoder, and Chrome loads no worklet
  from a blob: URL on a file:// page.
- **`utils::toInt` rounds to nearest-even**, it does not truncate. Never
  write `toInt(x + 0.5f)` to round; clamp the index after converting.

## 6. Modulation rate vocabulary

Every mod source and destination is one of three rates. Say which, in a
comment, whenever you add one.

- **Sample-rate** — recomputed per sample. Audio-rate FM, oscillator phase,
  filter coefficients under audio-rate modulation. Expensive; deliberate.
- **Note-rate** — once when a voice starts. Velocity, key tracking, per-voice
  random seeds, unison offsets.
- **Block-rate** — once per block, smoothed across it. Almost all UI
  parameters. The default; leave it only with a reason.

## 7. Sound verification (Phase 3)

Nobody working in this repository with an AI can hear. So:

- **Riddim's tempo is 140 or 145 BPM, mixed at 150** (the producer). Measure
  and design at 140; every rate is tempo-synced, so a patch timed at 120
  plays 17% slow. The phone page keeps its own tempo for this reason.
- **The producer plays most notes at D#3 in FL Studio**, which names MIDI 60
  C5: so MIDI 39, about 78 Hz - `-m D#2` to `gnarl-render`, whose naming
  puts MIDI 60 at C4. Measurements until 2026-10-01 used F1 (MIDI 29), ten
  semitones lower; design and measure at MIDI 39 from now on.

- **Only call a sound "close" to a reference if the numbers say so**, and say
  which numbers. The producer listens and decides; the measurements are what
  make that conversation specific.
- **Never commit copyrighted audio.** Reference tracks are measured; only the
  measurements are committed. No audio, spectrum or wavetable is derived from
  them.
- **A wob is movement, not a tone.** A match on a short picture of one
  wob's spectrum scored well and sounded like a static screech: the
  patches it found ran their LFO once. Measure the growl's movement over a
  held note (`tools/measure.py` growl_band depth; Vinny Bass 2: 0.72) for
  anything meant to wob (docs/design/phase4-05-riddim-recipe.md).
- Measure the instrument before trusting it. Past failures here: summing
  magnitudes instead of power (a sub balance reported as 12–21% was 79%); an
  envelope sampled at 8192-sample hops whose Nyquist made every track
  "wobble" at 1.2 Hz; autocorrelation that found the kick drum. Print the
  whole modulation spectrum, not an argmax. Two more, from GNARL's own
  renders: a shaped wobble's LOUDEST line can be its 2nd harmonic (so the
  rate is the harmonic series' fundamental), and a low note beats against
  the wobble's harmonics (C1 put lines at 32.7 − 7k Hz, and a loose
  harmonic match called 1/8T "2 per beat"). `tests/test_measure.py` keeps
  each of these as a negative control.

## 8. Legal and licensing

Full detail in [`LICENSING.md`](LICENSING.md). The short version: GNARL is
GPLv3; customers receive the source and may redistribute it; the site and
backend are separate programs and are not GPL; presets shipped as separate
files can carry their own licence.

GNARL's own licence check (Phase 7: `backend/`, and the client in
`src/plugin/licence/`, docs/design/phase7-01-licence.md). It is in the
CMake / JUCE 8 build only, and off until `-DGNARL_LICENCE_ENDPOINT` is set.
The one thing it gates is `SynthBase::presetSavingAllowed()`:

- **It never silences the plugin.** If verification fails, audio keeps
  playing; saving and paid features disable and a banner appears.
- Offline grace period 30 days, not negotiable.
- Only an explicit valid/rejected answer is a decision; every error,
  timeout, non-200 or captive-portal page opens the grace period.
- The licence key lives in machine settings, never in a preset.
- What crosses the wire as a machine id is a SHA-256 of the device id.
- Given GPLv3, a customer can remove the check. It exists to make paying the
  easy path, not to prevent copying.

## 9. Phase status

| Phase | Scope | State |
|---|---|---|
| 0 | Plan: Vital structure, build, GPLv3, CI | **done** |
| 1 | Fork, rebrand, CI, this file | **done** — VST3 built on Windows, macOS (universal) and Linux in CI run 36698376877 |
| 2 | Riddim features, one at a time, design first | wobble macro: **engine done and tested**, UI tab done; the riddim wobble's full rate list (straight, triplet, dotted), NOTE/GRID, AMOUNT, MOD WHEEL RATE and the shape library **on the panel and tested** (docs/design/riddim-01-wobble.md); clean mono sub **done and tested** (`docs/design/phase2-05-mono-sub.md`); vowel filter + vowel wobble **done and tested** (`docs/design/phase2-06-vowel-filter.md`); drive chain **done and tested** (`docs/design/phase2-07-drive-chain.md`); grit chain DIST -> FOLD -> CRUSH -> OTT with ORDER, 1X/2X/4X on the curves, OTT IN/OUT, crossovers and per-band meters **done and tested** (`tests/test_grit.py`, `docs/design/riddim-04-grit.md`); FM knob, osc FOLD, TUBE, CRUSH SOFT, wobble SMOOTH/PHASE and the panel's mod matrix **done and tested** (its rows slide, each has a delete; VOLUME in the wobble panel makes the gate wob in one tap), nothing on the panel dimmed (`docs/design/phase2-08-panel-controls.md`); new panel `ui/` (desktop + phone layouts, `docs/design/phase2-02-ui.md`) **inside the JUCE 8 plugin**, bound to the engine (`docs/design/phase2-04-web-panel.md`); JUCE 8 move: renderer and VST3 done and identical to JUCE 6 (`docs/design/phase2-03-juce8.md`); JUCE 8 plugin awaits an FL Studio / Ableton test; effects rack: Vital's chorus, flanger, phaser, EQ, delay, reverb bound on three pages, matrix to OSC LEVEL with bipolar amounts (`docs/design/phase2-10-fx.md`); delay line: `delay_steps` and the LED counter **done and tested** (`tests/test_ddl.py`, `docs/design/phase2-11-ddl.md`); built-in presets: full patches in `presets/`, in the plugin's panel and the phone; the plugin's SAVE writes `.vital` files to GNARL's user preset folder, listed as MY PRESETS (`docs/design/phase2-12-presets.md`); OSC 1/2 wavetable picker (eighteen generated tables), per-effect PRESET buttons (62), ten style presets on those tables measured against the references (`docs/design/phase2-13-tables-fx-presets.md`); the **GNARL Riddim bank**, ten starting sounds on the riddim system (wobble, VOLUME gate, grit chain), first in the preset sheet, **done and tested** (`tests/test_riddim_bank.py`, `docs/design/riddim-05-bank.md`); **mobile version built and tested**: the real engine in WebAssembly in the phone page (`docs/design/phase2-09-mobile.md`), not yet played on a phone |
| 3 | Render + compare tooling, reference measurement | **tooling done and tested** (`tools/measure.py`, `tools/compare.py`, `tests/test_measure.py`, docs/design/phase3-01-measure.md); **five references measured** (phompy, `references/`), with drums removed by HPSS and whole tracks scanned (`tools/isolate.py`, docs/design/phase3-02-isolate.md); the phone page opens on a patch designed against them |
| 4 | AI preset generation | started at the producer's request (2026-10-01). **Sound matcher** (`tools/match.py`): GNARL settings searched against a reference wob on a smoothed log-mel spectrogram; six matched patches, Ref Wob 1–6, closer than any earlier sound (3.1–4.1 dB vs 4.2–7.1); then each track's signature wob (YAMNet, VGGish, OpenL3) matched with `--openl3` (log-mel, then log-mel + OpenL3): **Sig Wob 1–5**, closer on both measures than any earlier preset. The AI button is a **pick-the-best** mode: four sounds, the producer picks by ear, the next four grow from the pick (`ui/src/main.ts` evolveSheet, `ui/src/generate.ts`, `tests/test_generate.py`; docs/design/phase4-01-generator.md, phase4-02-matcher.md, phase4-03-pick.md). **MATCH A SOUND** puts the matcher in the app (plugin and phone): a file of one wob in, the WebAssembly engine in Web Workers searches 448 patches on the device, Match 1-4 out (`ui/src/match/`, docs/design/phase4-04-match-in-app.md; 3.12-4.76 dB on a known patch over eight seeds, median 3.77, vs match.py's 3.38; the seed matters). Syntheon and OpenL3 were tried and were no better. The first generator's sounds the producer called "very bad", and then every matched sound "screech instead of a wob": **measured, the Sig/Ref Wobs barely move** (no beat-locked movement found; Vinny Bass 2's growl moves 0.72). Since 2026-10-02 **the AI works inside Vinny Bass 2's recipe** (`riddimVary`): forty variations all wob (0.52-0.81) at riddim rates, no harsher; the starting list is Vinny Bass 2, Riddim Sub and sixteen wobs in its recipe (four rhythms x dry/delay/reverb/both; docs/design/phase4-05-riddim-recipe.md). **Since 2026-12-14 the AI button grows from the OPEN sound and changes only its timbre** (wavetables, warp, FM knob, filter, unison; wobble, LFOs and effects kept; no sub), twelve judged per round on the engine against the producer's three references, kept as numbers (`ui/src/riddim/timbre.ts`, docs/design/riddim-03-timbre.md); SAVE writes to a GNARL Riddim bank. Before that, **FROM MY SOUND** grew four from whatever patch is loaded, so a producer's own `.vital` becomes a base by opening it. MATCH now searches inside the same recipe (`ui/src/match/recipe-search.ts`): every match wobs; against a known triplet wob 5.23-6.24 at the right rhythm vs 7.40 for the best of thirty random sounds. **DRUMS** (riddim loops synthesized from patterns measured off the producer's fifteen tracks, `tools/measure_drums.py`, 90.8% of steps right on known loops) and **RIDDIMIZE** (any sound into a riddim one-shot) export WAVs, the plugin to Documents/GNARL/Exports (docs/design/phase4-06-drums-riddimize.md). A language model behind it is the producer's choice still to make |
| — | Releases and downloads | **public releases from `v1.0.6-beta.1`; latest `v1.0.6-beta.36`** (the grit chain DIST -> FOLD -> CRUSH -> OTT with 1X/2X/4X, OTT IN/OUT, crossovers and per-band meters; the GNARL Riddim bank, ten starting sounds, seven in 1/8T; the wobble panel's every rate, NOTE/GRID, AMOUNT, MOD WHEEL RATE and shape library; the AI button grows new timbres from the open sound, same wob, no sub, and saves to a GNARL Riddim bank; reopening the plugin's window is instant - the panel stays loaded between opens; no web view menu on right-click; the plugin window opens with a 358 kB page, its data fetched after; a first open no longer stays dead; right-click is FL Studio's menu; macOS CI on macos-15, macos-14 being retired; the panel's displays hold still with no note playing, and its right edge - MASTER, the matrix amounts, PITCH/MOD - is no longer cut off; DRUMS rebuilt like DrumSmith: one-bar patterns, a library per row with RND/LOCK, FL colours, stems, kicks and snares from twelve kits fitted to the producer's tracks; no reference track named in the plugin; opens in about a fifth of the time: Vital's editor built only for ADVANCED, the panel's data out of its code; F1-F12 and Space reach FL Studio; TIPS is a guided tour pointing at each control; DRUMS: riddim drum loops from the producer's tracks, exported as WAV; RIDDIMIZE: any sound into a riddim one-shot; delay step lengths 1/4 and 1/2; TIPS: step-by-step wob recipes; VOLUME makes the gate wob in one tap; the mod matrix slides and deletes; SAVE in the plugin writes to the preset folder; FROM MY SOUND: the AI grows four from the loaded patch; MATCH searches inside the riddim recipe; sixteen wobs in the list; the AI makes varied wobs from Vinny Bass 2, levelled by measurement) (GitHub Releases: Windows and macOS zips, the phone version); the site's download buttons and `/app` use the latest release (`docs/release.md`, `.github/workflows/release.yml`). A release reaches `/app` on the site's next deploy |
| 7 | Licence activation | backend done (`backend/`, not deployed: `.github/workflows/backend.yml` deploys it once the secret `CLOUDFLARE_API_TOKEN` exists; the live D1 `gnarl` has every migration); **client ported into the fork and tested** (`src/plugin/licence/`, `tests/licence_tests.cpp`, docs/design/phase7-01-licence.md); off until an endpoint is configured. Stripe waits on the producer's account. **The key by email** (Resend, once per licence; off until `RESEND_API_KEY` + `GNARL_MAIL_FROM`) and **buyers-only downloads** (`GET /download` streams zips from the private R2 bucket `gnarl-downloads` for an active licence; R2 waits on being enabled in the dashboard; `GNARL_PUBLIC_DOWNLOADS=false` keeps zips off public releases) are **done and tested** (`backend/test/downloads.test.ts`, docs/release.md). The site sends security headers (`vercel.json`: a strict CSP on the marketing pages, a looser one on `/app`). **The custom domain comes LAST** (the producer, 2026-10-16), once everything else is ready - and the key email waits on it, since Resend sends to buyers only from a verified domain; until then the key is on the thank-you page |
| 8 | Preset sync | **done and tested, not deployed**: CLOUD in the preset sheet, one list for plugin and phone opened by a sync code (no accounts; the D1 stores a hash), `backend/src/sync.ts`, `ui/src/sync.ts`, `gnarlPresetSave` in `web_panel.cpp`; `backend/test/sync.test.ts`, `ui/tests/sync.test.mjs`; docs/design/phase8-01-sync.md. Off until the repository variable `GNARL_BACKEND_URL` names the deployed backend |

Phase 2 candidates, with what already exists in upstream:

| Feature | Upstream |
|---|---|
| Tempo-synced wobble 1/4, 1/8, 1/8T, 1/16 on WT position, cutoff, FM | **done** — engine (`tests/test_wobble.py`) and the panel's WOBBLE LFO section |
| Vowel/formant filter with morph | **done** — vowel buttons, model-following panel, wobble→vowel route; `tests/test_vowel.py`, docs/design/phase2-06-vowel-filter.md |
| Waveshaper / fold / bitcrush chain | **done** — DIST (SOFT/HARD/TUBE) → FOLD → CRUSH (HARD/SOFT) in the distortion slot; `tests/test_drive_chain.py`, docs/design/phase2-07-drive-chain.md |
| FM knob beside a warp mode; osc FOLD | **done** — Vital's FM law via the phase-buffer hook; `tests/test_fm.py`, docs/design/phase2-08-panel-controls.md |
| OTT-style multiband | **done** — Vital's `MultibandCompressor` plus IN/OUT, crossovers, ORDER after the drive chain and per-band meters; `tests/test_grit.py`, docs/design/riddim-04-grit.md |
| Clean mono sub under the growl | **done** — `mono_sub_*`, `tests/test_sub.py`, docs/design/phase2-05-mono-sub.md |
| Riddim preset pack | **done** — the GNARL Riddim bank, ten sounds; `tests/test_riddim_bank.py`, docs/design/riddim-05-bank.md |
| Hardening: denormals | **done** — see §3 |

## 10. The marketing site

Deployed by Vercel from `site/` (`vercel.json` → `tools/assemble_deploy.mjs`).
`/app` is the phone version, fetched from the latest release (a tombstone
page only when no release carries it). The site links to it NOWHERE: the
producer will sell GNARL, so there is no play button - the SOUNDS clips are
the showcase. The cards' motion follows
the scroll position, not a timer (`site/src/motion.ts`), and plays back on
the way up. `#stage` and `#rain` are `100lvh` and skip same-size resizes: a
phone's address bar used to resize the 3D canvas on every slide, which
rebuilt the render targets (the lag scrolling down) and grew the object on
the way back up. Phones start at pixel ratio 1.25. **SOUNDS** (section 02, id still `presets` so the
journey's formations keep their order) plays clips GNARL rendered itself:
`node tools/render_demos.mjs` writes `site/public/sounds/*.mp3` and
`sounds.json`; the producer's own MP3s go in that folder and in its `OWN`
list. `site/public/ui-osc.webp` is a 1600x900 screenshot of the current panel
(Vinny Bass 2, a note held): retake it when the panel changes.

### The marketing site

[`site/`](site/) — **five pages**, one universe. Three.js + GSAP, built by
Vite to static files. See [`site/README.md`](site/README.md) for the page
table, the model drop-in slot and where to get models.

Four of the five are the **same shader walking a different slice** of one
continuous transformation — orbits, the oscillator's harmonic surface, a
double helix, a vortex, the interface's own rectangle — so arriving on
ENGINE picks up where HOME left off instead of resetting to something
unrelated. A page differs only by the `{ from, to }` it walks.

The fifth, FX, is a **dissolve**: a solid object burning away into its own
dust. The rack takes a signal apart, so the page's subject and its animation
are the same idea rather than an animation applied to a subject.

**Damping is a function of TIME, not of frames**, and this is the third time
this project has hit that mistake. `x += (target - x) * 0.075` advances 7.5%
*per frame*: half a second to settle at 60 fps, two seconds at 15 — and each
frame jumps 7.5% of whatever distance a fast flick opened. You see four or
five discrete positions and the page appears to cut between them. That is
what "it teleports when I scroll fast" was. Everything eases through
`1 - exp(-rate * dt)`, which is the same exponential sampled correctly and
composes exactly — the identical argument the meter ballistics in §3 rest
on. The other two in the family: the meter that read the block size, and the
text decode that counted frames.

**Additive light SUMS.** The per-particle alpha that looks right for one
particle is flat white for ninety thousand of them. Both the figure and the
dissolve's dust were rebuilt after a screenshot showed a white disc with the
copy floating on it, and the second time the cause was arithmetic rather than
taste: the mote fade window was 0.55 while the burn threshold stopped at
1.15, so the last motes released reached an age of only 0.27 and sat there at
near-full brightness. The bloom **threshold** is the number that matters, not
its strength.

**A figure made of soft sprites is a cloud, never a drawing.** Line art —
thin bright curves on black — is legible because the strokes are thin and the
gaps are empty; a dense field of sprites is fog. The figure is `LineSegments`.

**The dissolve samples its noise in OBJECT space.** In world space the
pattern is nailed to the room, so rotating the object makes the burn crawl
across it like a searchlight rather than like the thing itself decaying. The
particles read the *same* field at the *same* coordinates as the surface
shader — one shared GLSL string — so each mote lets go exactly when the
surface under it opens. A timer or a random stagger drifts out of step with
the hole it is supposed to be coming from.

**Model → particles: sample the TRIANGLES, not the vertices.** Vertex
positions give a cloud whose density maps how the modeller subdivided — dense
along detailed parts, empty across a large flat face. Points are scattered
across triangles picked with probability proportional to area, via a
cumulative table and a binary search (a loop per point over a hundred
thousand triangles freezes the tab). The uniform point inside a triangle
needs the `sqrt` on the first barycentric weight; without it the points
bunch at every centroid, which on a low-poly model is a visible dot per face.

**The default figure is generated, not downloaded** — a loudspeaker driver
as a lathe. On theme, and with no licence question, which §9 makes a
requirement rather than a preference: a downloaded mesh is an asset exactly
as a wavetable is. The model slot is opt-in through a `<meta>` tag so a
default build makes no request and logs no 404.

**The figure sits BESIDE the words, never behind them**, and the offset is
measured along the camera's own **right vector** as a fraction of the
frustum. Not world x: the camera orbits, so by the last page it is a hundred
degrees round the arc and world x has become depth — the figure obediently
stayed centred and sat on the copy, and every fix that read it as "not far
enough" made it worse somewhere else.

**On a phone there is no fixed band to aim at, because the card scrolls.**
Three attempts: aiming the camera up (which pitches the view and slides the
world *down*, the opposite of the intent), then raising the object into the
strip above the card at 40svh (which only exists at the top of the page — by
a third of the way down the object had left the viewport and the screen was
empty). What works is centred slightly high and scaled to about a quarter of
the frame, with the card passing over its lower part. A subject partly behind
the text reads as depth; a subject that leaves the screen reads as broken.

```bash
cd site && npm run build
(cd dist && python3 -m http.server 4174 --bind 127.0.0.1 &)
node ../tools/screenshot_site.mjs <output-directory>
```

That script drives **both sizes to six fractions of the one page's scroll** —
the interesting stops fall *between* sections, where no element sits, which
is why it scrolls by absolute offset rather than into view. It re-reads
`scrollY` in a separate `evaluate` to check where it landed, because
Playwright's phone emulation briefly reports a viewport four times too tall,
the browser clamps `scrollTop` against it, and an earlier version photographed
the wrong section entirely while the check passed.

**A fixed wait before a screenshot is a GUESS AT THE FRAME RATE, and it was
wrong.** The easing here is a function of time with the per-frame step
clamped at 0.1s — correct, so a backgrounded tab does not fling the camera
across the world on its first frame back — but it means that under software
GL, at a few frames a second, easing advances *at most 0.1s per frame*. The
tool's 2.6s wait therefore bought five frames of a two-second camera move,
and **every picture was of the camera still closing on its mark**. Two
compositional faults were diagnosed and "fixed" from those pictures before
the pictures themselves turned out to be the problem.

The scene now reports whether it has settled (`Journey.isSettled`) and the
tool asks. It also waits 700ms **before** asking, because `isSettled()` still
describes the previous stop until ScrollTrigger has fired — without that the
wait returns instantly on a stale `true`, which is the same mistake as
reading `scrollY` in the `evaluate` that set it.

**A composition is a fraction of the frustum, never a number of world
units** — and the journey broke this twice over. The camera's pull-back was a
constant 22 units, so how large a formation appeared was decided by whatever
radius that formation happened to be built at: the hero filled 45% of the
frame and everything after it 10–20%, so the page appeared to be running away
from the viewer. Each formation declares a radius now and the distance is
solved from it. The *panel's* declared radius is deliberately not its
bounding sphere: it is a wide flat rectangle, so framing its half-diagonal
against the frame's **height** left the width two thirds empty and the
instrument arrived as a postage stamp at the one moment the page asks you to
look at it.

**And the schedule that maps sections to objects is MEASURED.** It was
`scroll / 0.82`, a constant with nothing behind it; the sections actually
centre at 0, 0.244, 0.489, 0.733 and 0.977, so the interface was landing on
the FX section and the dissolve on PRESETS — every object one section early.
`boot.ts` measures the last section's centre, which also means it cannot
drift the next time a paragraph gets longer.

### The boot screen

`site/src/loader.ts` — a HUD dial that fills while the page loads, the
wordmark inside it, drawn **entirely in three.js**: no DOM text, no font
file, no image. Every glyph is a polyline from a small stroke font in that
file, and the percentage is seven-segment digits switched through a buffer
attribute rather than re-tessellated.

**The number is the real load**, from `THREE.DefaultLoadingManager` and the
stages either side of it, and it never reaches 100 before a frame has
actually been *drawn* — not merely before the objects exist, because the
first frame is where the shaders compile and on a slow machine that is the
longest pause of the load. `journey.ts` is reached through a **dynamic
import**, which is the whole reason the loader is worth having: a static one
puts the scene in the first chunk and the browser parses every byte of it
before a frame of the loader can be drawn.

**A clear colour is not a background.** `OutputPass` converts the frame to
sRGB on the way out, so `setClearColor(0x05030e)` — picked as a near-black —
came back out a visible violet-grey, several stops brighter than the site it
introduces. The backdrop is a CSS gradient on `#boot`; CSS is not in that
pipeline. And the first layout put all four elements at the origin, so the
bar ran through the dial's lower arc and the wordmark measured 0.735 across
inside a ring 0.60 wide. Both were invisible in the diff and unmissable in
the picture, which is §6's rule about this repository's other UI as well.

```bash
node ../tools/screenshot_loader.mjs <output-directory>
```

It throttles the connection through CDP, because on a local server the state
worth photographing lasts under a second. `screenshot_site.mjs` now has to
**click through the boot screen** before it can scroll, or every picture it
takes is of the loader — and it clicks *repeatedly* until the canvas is gone,
because the loader ignores a click until a frame has been drawn and the
`gn-booting` class comes off while the fade still has frames to run.

**The page is ASSEMBLED out of the boot screen, not cut to.** Clicking
through starts one arrival: the dial rushes past the camera, the camera
dollies in from 2.4× the framing distance, the figure's strokes fly in from
every side and converge — each along its own line, on its own slice of the
window, brighter while still travelling — and the header, the hero's lines
and the footer slide in from the edges they belong to.

**One clock drives all of it**, a clamped frame step in `boot.ts` — the same
step the loader's exit advances on. A CSS transition or a GSAP tween would be
a second easing on a different clock, and *this repository has now made that
mistake five times*: the meter that read the block size, the text decode that
counted frames, the scroll damping, the screenshot tool's fixed wait, and the
loader torn down on a 1400ms timer while its fade advanced per frame — which
left a half-faded boot screen frozen over a live page, permanently, because a
disposed renderer keeps whatever it last drew.

`isSettled()` waits on the figure's build as well as the dolly, since the
build finishes later. Reduced motion skips the build **in the 3D half as well
as the CSS half**.

**A phone runs out of FILL RATE here, not geometry** — the scene is a bloomed
full-screen composite. Three levers, in order: the pixel ratio caps at 1.25
(a phone reports 3, so even 1.5 rendered 2.25× the panel's pixels through a
chain touching each several times), the bloom runs at half resolution (its
output is entirely low frequency, so a half-size target is very nearly the
same picture for a quarter of the pixels), and MSAA is off (the bloom's blur
was buying most of what it was for).

---


## 11. Conventions

- **New engine and UI code matches Vital's style**, because it lives beside
  Vital's code and should read as one thing: 2-space indent, `snake_case`
  members with a trailing underscore (`last_distorted_value_`), `camelCase`
  methods, `k`-prefixed constants and enum values, `namespace vital` for
  engine code, `force_inline` for hot helpers. Not the JUCE style the
  retired engine used.
- `#pragma once`, not include guards.
- Every DSP constant says *why* it is that value.
- Keep upstream's copyright header on files derived from it; add a line
  noting GNARL's modification when a file changes materially.
- TypeScript (site): strict mode, no `any`, named exports.
