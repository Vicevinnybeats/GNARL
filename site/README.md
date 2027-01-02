# The GNARL site

**One page, one instrument.** A solid GNARL unit in three.js - the plugin's
panel laid out as hardware, in the plugin's colours and fonts - that turns to
whatever each section talks about. Three.js, built by Vite to a static bundle.
Not GPL: a separate program from the synth (LICENSING.md).

```bash
npm install
npm run dev            # localhost:5173

npm run build
(cd dist && python3 -m http.server 4174 --bind 127.0.0.1 &)
node ../tools/screenshot_site.mjs <output-directory>
```

| File | What it is |
|---|---|
| `index.html` | The page: hero, WOBBLE, VOWEL, SOUNDS, GRIT, AI, PRICE, DOWNLOAD, the end tiles |
| `src/device.ts` | The 3D unit. Layout tables (modules, knobs, keys, screens) in the panel's 1600x900 pixels; live canvas screens; `setPose`, `setRate`, `setVowel`, `setHighlight`, `setAccent`, `setAudio` |
| `src/main.ts` | Per-section poses (desktop and phone), scroll blending, the rate / vowel / grit controls, the sound shelf and its audio analyser |
| `src/site.css` | The plugin's tokens (`#12092a`, `#5fe3ff`, `#b06bff`, chips) and the layout |
| `src/themes.ts` | The skins: Violet (the plugin's own, default), Chrome, Acid, Infrared, Arctic - the unit's plate, materials, lights and screens, the page's colours and the sound colours, one table each |
| `src/glyphs.ts` | The stroke font `tools/make_logo.py` builds the plugin's logo from |
| `checkout.html`, `thanks.html` | Payment and the licence key page (`checkout.ts`, `thanks.ts`, own styles) |
| `public/sounds/` | Clips GNARL rendered (`node tools/render_demos.mjs`) and `sounds.json` |

## What moves what

- **Scroll** blends the camera between the poses of the two nearest sections
  (`DESKTOP` / `PHONE` in `main.ts`). A pose is a point on the panel, a
  distance, an angle and a screen offset: the offset is a fraction of the
  view (`camera.setViewOffset`), so the unit sits beside the words on a
  desktop and above the card on a phone at every window size.
- **WOBBLE** keys set the unit's wob rate (1/4, 1/8, 1/8T, 1/16 at 140 BPM);
  its LFO screen, knob and rate key move at that rate.
- **VOWEL** keys move the formant screen's peaks.
- **GRIT** lights DIST -> FOLD -> CRUSH -> OTT in turn, in step with the chips.
- **SOUNDS**: pressing a clip plays it; an `AnalyserNode` draws the real
  waveform on the OSC and OUT screens, the preset name goes on the unit's
  display, and the clip's colour becomes `--accent` for the page and the
  unit's light strip.

Every ease is `1 - exp(-rate * dt)`: time, not frames (CLAUDE.md §10). The
page reports `window.gnarlSite.isSettled()` so the screenshot tool waits for
the camera rather than for a guessed number of milliseconds.

## Skins

`src/themes.ts` holds one table per skin; `main.ts` picks `?theme=<id>`, then
the last one chosen in the footer's SKIN row (localStorage), then Violet, and
sets the table's `css` on `:root` and its `unit` on the unit
(`device.setTheme` re-skins it in place). site.css carries Violet's values as
defaults and reads everything else from variables, so a new skin is a new
table and nothing more. A pale skin needs a matte plate (`plateRoughness`):
at 0.62 the key light's glare washed Arctic's labels out.

## Fonts and the CSP

`vercel.json` serves the marketing pages with `font-src 'self'`. Archivo and
JetBrains Mono come from `@fontsource` and are bundled by Vite; a font CDN
would be blocked.
