// The panel's bridge against a fake plugin, in a real browser.
//
//   node ui/tests/bridge.test.mjs            (after `npm run build` in ui/)
//
// Loads dist/gnarl-ui.html in Chromium with a window.__JUCE__ that behaves
// like src/plugin/web_panel.cpp: it answers gnarlConnect with host values,
// takes gnarlSet, stores it and echoes gnarlValues - asynchronously, as the
// real web view does. Then it clicks the panel and checks what the "engine"
// ended up holding, and what the panel shows. Exit status: failures.
//
// Why: the plugin's own web view under Xvfb is software-rendered and takes
// seconds per click, which made one wrong vowel indistinguishable from a
// slow one. This runs in about a second and says which.

import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return require(path.join(root, 'playwright'));
  }
}
const { chromium } = loadPlaywright();

const here = path.dirname(fileURLToPath(import.meta.url));
// Over http, as the plugin serves it: the page fetches its data files
// (gnarl-presets.json, gnarl-engine.b64) once it is up (src/data.ts), which
// a file:// page may not.
const { createServer } = await import('node:http');
const { readFileSync } = await import('node:fs');
const distDir = path.join(here, '..', 'dist');
const server = createServer((req, res) => {
  const file = path.join(distDir, req.url === '/' ? 'gnarl-ui.html' : path.basename(req.url));
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const page_url = `http://127.0.0.1:${server.address().port}/`;
const vowels = JSON.parse((await import('node:fs')).readFileSync(path.join(here, '..', 'src', 'vowels.json'), 'utf8'));

// The fake engine: host values (0..1) and step counts, as web_panel.cpp
// reports them. Indexed parameters carry steps; every other name is linear.
const engineInit = {
  values: {
    filter_1_model: 0, // Analog
    filter_1_style: 0,
    filter_1_formant_x: 0.5,
    filter_1_formant_y: 0.5,
    filter_1_on: 0,
    distortion_type: 0,
    distortion_tube: 0,
    osc_1_distortion_type: 2 / 12, // FORMANT
    osc_1_fold: 0,
    // An older patch: wobble_tempo 0 defers to wobble_rate, here 1/8T.
    wobble_tempo: 0,
    wobble_rate: 2 / 3,
    wobble_retrigger: 1,
    wobble_wheel_tempo: 0,
    // The grit chain: a new patch, OTT on and after the drive chain.
    distortion_oversampling: 0,
    compressor_after_distortion: 1,
    compressor_on: 1,
    compressor_attack: 0.5,
    compressor_release: 0.5,
  },
  steps: {
    wobble_tempo: 15, wobble_rate: 4, wobble_retrigger: 2, wobble_wheel_tempo: 15,
    distortion_oversampling: 3, compressor_after_distortion: 2, compressor_on: 2,
    filter_1_model: 8, filter_1_style: 10, filter_1_on: 2, osc_1_on: 2, osc_2_on: 2,
    distortion_type: 6, distortion_tube: 2, osc_1_distortion_type: 13, osc_2_distortion_type: 13,
    osc_1_fold: 2, osc_2_fold: 2, distortion_crush_mode: 2, compressor_enabled_bands: 4,
  },
  // The patch the plugin answers gnarlPresetSave with (RIDDIMIZE's USE MY SOUND).
  patch: (await import('node:fs')).readFileSync(path.join(here, '..', '..', 'presets', 'Vinny Bass 2.vital'), 'utf8'),
  // The matrix as web_panel.cpp reports it; the second has no panel names.
  routes: [
    { source: 'wobble', destination: 'filter_1_cutoff', amount: 0.45 },
    { source: 'lfo_3', destination: 'osc_1_pan', amount: 0.2 },
  ],
};

function fakeJuce(init) {
  const listeners = new Map();
  const values = { ...init.values };
  const log = [];
  const emitToPage = (id, payload) =>
    setTimeout(() => (listeners.get(id) ?? []).forEach((fn) => fn(payload)), 1);
  const entry = (name) => [values[name] ?? 0.5, `${(values[name] ?? 0.5).toFixed(3)}`];
  const routes = init.routes.map((r) => ({ ...r }));
  window.__fake = { values, log, routes, emit: emitToPage };
  window.__JUCE__ = {
    initialisationData: {},
    backend: {
      addEventListener(id, fn) {
        listeners.set(id, [...(listeners.get(id) ?? []), fn]);
      },
      emitEvent(id, payload) {
        setTimeout(() => {
          log.push([id, payload]);
          // The plugin's first answer is lost, as it could be on a first
          // open in FL Studio: the page must ask again (bridge.ts).
          if (id === '__juce__invoke' && payload.name === 'gnarlConnect' && !window.__fake.droppedConnect) {
            window.__fake.droppedConnect = true;
          } else if (id === '__juce__invoke' && payload.name === 'gnarlData') {
            // As web_panel.cpp: a data file the page could not fetch.
            emitToPage('__juce__complete', { promiseId: payload.resultId, result: (init.data ?? {})[payload.params[0]] ?? null });
          } else if (id === '__juce__invoke' && payload.name === 'gnarlConnect') {
            const names = payload.params[0];
            const result = { version: '1.0.6', values: {}, steps: {}, routes: routes.map((r) => ({ ...r })),
              licence: { status: 'expired', message: 'Audio still works. Connect to the internet to restore preset saving.', saving: false, hasKey: true } };
            for (const n of names) {
              result.values[n] = entry(n);
              if (init.steps[n]) result.steps[n] = init.steps[n];
            }
            emitToPage('__juce__complete', { promiseId: payload.resultId, result });
          } else if (id === 'gnarlSet') {
            values[payload.name] = payload.value;
            emitToPage('gnarlValues', { [payload.name]: entry(payload.name) });
          } else if (id === 'gnarlLicenceKey') {
            // As web_panel.cpp: the key is stored and checked; the answer
            // arrives as a new banner state.
            emitToPage('gnarlLicence', { status: 'licensed', message: '', saving: true, hasKey: true });
          } else if (id === 'gnarlExportWav') {
            // As web_panel.cpp: the WAV written to the exports folder.
            const raw = atob(payload.data);
            // The largest difference between bar 1 and bars 2-4 (24-bit
            // stereo, in steps): 0 when every bar is the same.
            const frames = (raw.length - 44) / 6;
            const quarter = Math.floor(frames / 4);
            const at = (f, c) => { const p = 44 + (f * 2 + c) * 3; const v = raw.charCodeAt(p) | (raw.charCodeAt(p + 1) << 8) | (raw.charCodeAt(p + 2) << 16); return v & 0x800000 ? v - 0x1000000 : v; };
            let barDiff = 0;
            for (let k = 1; k < 4; k += 1) for (let f = 0; f < quarter; f += 7) barDiff = Math.max(barDiff, Math.abs(at(f, 0) - at(f + k * quarter, 0)));
            window.__fake.exported = (window.__fake.exported ?? []).concat([{ name: payload.name, bytes: raw.length, head: raw.slice(0, 4) + raw.slice(8, 12), barDiff }]);
            emitToPage('gnarlExported', { path: `/home/x/GNARL/Exports/${payload.name}` });
          } else if (id === 'gnarlPresetSave') {
            // The current patch, as the plugin answers (RIDDIMIZE's USE MY SOUND).
            emitToPage('gnarlPresetSaved', { name: payload.name, json: init.patch });
          } else if (['gnarlPresetWrite', 'gnarlPresetList', 'gnarlPresetOpen', 'gnarlPresetRemove'].includes(id)) {
            // As web_panel.cpp: .vital files in the user preset folder, the
            // folder's list after every request.
            const files = (window.__fake.files ??= []);
            let saved = '';
            let error = '';
            if (id === 'gnarlPresetWrite') {
              saved = payload.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'Untitled';
              if (!files.includes(saved)) files.push(saved);
            } else if (id === 'gnarlPresetOpen' && !files.includes(payload.name)) {
              error = 'That patch is not in the folder any more.';
            } else if (id === 'gnarlPresetRemove') {
              files.splice(files.indexOf(payload.name) >>> 0, files.includes(payload.name) ? 1 : 0);
            }
            emitToPage('gnarlPresetFiles', { presets: [...files].sort(), folder: '/home/x/GNARL/User/Presets', saved, error });
          } else if (id === 'gnarlRoute') {
            const i = routes.findIndex((r) => r.source === payload.source && r.destination === payload.destination);
            if (payload.remove) {
              if (i >= 0) routes.splice(i, 1);
            } else if (i >= 0) routes[i].amount = payload.amount;
            else routes.push({ source: payload.source, destination: payload.destination, amount: payload.amount });
            emitToPage('gnarlRoutes', routes.map((r) => ({ ...r })));
          }
        }, 1);
      },
    },
  };
}

const failures = [];
function check(ok, message) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures.push(message);
}

// GNARL_CHROMIUM names a browser binary; otherwise Playwright's own.
const browser = await chromium.launch(process.env.GNARL_CHROMIUM ? { executablePath: process.env.GNARL_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1400, height: 820 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
if (process.env.DEBUG) page.on('console', (m) => console.log('  page:', m.text().slice(0, 400)));
await page.addInitScript(fakeJuce, engineInit);
await page.goto(page_url);
await page.waitForFunction(() => document.body.dataset.plugin === 'true');

const settle = () => page.waitForTimeout(100);
const engine = () => page.evaluate(() => ({ ...window.__fake.values }));
const lit = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.app [data-param="vowel.vowel"] [data-option]')]
      .filter((b) => b.dataset.on === 'true')
      .map((b) => b.textContent),
  );
const aside = () => page.evaluate(() => document.querySelector('.app [data-filter-model]')?.textContent);
const unbound = (id) =>
  page.evaluate((id) => document.querySelector(`.app [data-param="${id}"]`)?.dataset.unbound === 'true', id);
const near = (a, b) => Math.abs(a - b) < 1e-6;

await settle();
check((await aside()) === 'ANALOG', `connected on an analog filter: corner reads ${await aside()}`);
check((await lit()).length === 0, 'no vowel lit on an analog filter');
check(!(await unbound('vowel.drive')), 'DRIVE is live on an analog filter');

for (const vowel of ['O', 'U', 'E', 'A', 'I']) {
  await page.click(`.app [data-param="vowel.vowel"] [data-option="${'AEIOU'.indexOf(vowel)}"]`);
  await settle();
  const e = await engine();
  const want = vowels[vowel];
  const style = Math.round(e.filter_1_style * 9);
  check(
    near(e.filter_1_model * 7, 5) && style === want.style && near(e.filter_1_formant_x, want.x) &&
      near(e.filter_1_formant_y, want.y),
    `${vowel}: engine holds model ${e.filter_1_model * 7}, style ${style}, x ${e.filter_1_formant_x}, y ${e.filter_1_formant_y}`,
  );
  const shown = await lit();
  check(shown.length === 1 && shown[0] === vowel, `${vowel}: the panel lights ${JSON.stringify(shown)}`);
}
check((await engine()).filter_1_on === 1, 'pressing a vowel switched filter 1 on');
check((await aside())?.startsWith('FORMANT'), `in the formant model the corner reads ${await aside()}`);
check(await unbound('vowel.drive'), 'DRIVE is dimmed in the formant model');

// The engine switches filter 1 back (automation, Vital's editor): the panel follows.
await page.evaluate(() => window.__JUCE__.backend.emitEvent('gnarlSet', { name: 'filter_1_model', value: 3 / 7 }));
await settle();
check((await aside()) === 'DIGITAL', `after the engine picks Digital the corner reads ${await aside()}`);
check((await lit()).length === 0, 'and no vowel is lit');

// Nothing on the panel is dimmed any more: every control has an engine path.
const dimmed = await page.evaluate(() =>
  [...document.querySelectorAll('.app [data-unbound="true"]')].map((n) => n.dataset.param ?? n.textContent));
check(dimmed.length === 0, `no dimmed controls in the desktop panel (${JSON.stringify(dimmed)})`);

// DIST TUBE / HARD: a switch, then a type.
const chip = (param, option) => `.app [data-param="${param}"] [data-option="${option}"]`;
await page.$eval(chip('dist.mode', 0), (b) => b.click());
await settle();
let e = await engine();
check(e.distortion_tube === 1, `TUBE switches distortion_tube on (${e.distortion_tube})`);
await page.$eval(chip('dist.mode', 1), (b) => b.click());
await settle();
e = await engine();
check(e.distortion_tube === 0 && near(e.distortion_type * 5, 1), `HARD: tube off, distortion_type ${e.distortion_type * 5}`);
// Osc FOLD / SYNC.
await page.$eval(chip('osc1.mode', 3), (b) => b.click());
await settle();
e = await engine();
check(e.osc_1_fold === 1, `osc 1 FOLD switches osc_1_fold on (${e.osc_1_fold})`);
await page.$eval(chip('osc1.mode', 1), (b) => b.click());
await settle();
e = await engine();
check(e.osc_1_fold === 0 && near(e.osc_1_distortion_type * 12, 1),
      `SYNC: fold off, osc_1_distortion_type ${e.osc_1_distortion_type * 12}`);
const litMode = await page.evaluate(() =>
  [...document.querySelectorAll('.app [data-param="osc1.mode"] [data-option]')].filter((b) => b.dataset.on === 'true')
    .map((b) => b.textContent));
check(JSON.stringify(litMode) === '["SYNC"]', `osc 1 lights ${JSON.stringify(litMode)}`);

// The matrix: engine routes in, edits out.
const rows = () => page.evaluate(() => [...document.querySelectorAll('.app .route')].map((r) =>
  [...r.querySelectorAll('button:not(.route__delete)')].map((b) => b.textContent).join(' > ')));
const matrixAside = await page.evaluate(() => [...document.querySelectorAll('.app .panel')].find((p) =>
  p.textContent.includes('MOD MATRIX'))?.querySelector('.panel__aside')?.textContent);
check(JSON.stringify(await rows()) === '["WOBBLE > FILTER CUTOFF"]' && matrixAside === '1/4 +1 in ADVANCED',
      `matrix shows the engine's route ${JSON.stringify(await rows())}, counts the other: "${matrixAside}"`);
await page.click('.app .route .route__dest');
await settle();
let routes = await page.evaluate(() => window.__fake.routes.map((r) => `${r.source}>${r.destination}`));
check(JSON.stringify(routes) === '["lfo_3>osc_1_pan","wobble>filter_1_formant_x"]',
      `retargeting the destination disconnects and connects: ${JSON.stringify(routes)}`);
await page.click('.app .route__add');
await settle();
routes = await page.evaluate(() => window.__fake.routes.length);
check(routes === 3, `ADD ROUTE connects one in the engine (${routes} connections)`);
await page.click('.app .route .route__dest', { button: 'right' });
await settle();
routes = await page.evaluate(() => window.__fake.routes.map((r) => `${r.source}>${r.destination}`));
check(!routes.includes('wobble>filter_1_formant_x'), `right-click disconnects it: ${JSON.stringify(routes)}`);

// Sliding, not clicking: one drag along the amount bar keeps going to where
// the pointer stops, though the engine answers every step with the whole
// matrix (that redraw used to drop the drag after its first step).
{
  const bar = await page.locator('.app .route .amount').first().boundingBox();
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + bar.width * 0.55, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) {
    await page.mouse.move(bar.x + bar.width * (0.55 + (0.4 * i) / 8), y);
    await page.waitForTimeout(30); // the fake engine answers each step
  }
  await page.mouse.up();
  await settle();
  const shown = (await rows())[0] ?? '';
  const amount = await page.evaluate(() => window.__fake.routes.find((r) => r.source === 'lfo_1')?.amount);
  check(amount > 0.75, `one drag slides the amount all the way: ${amount?.toFixed(2)} (${shown})`);

  // The destination slides too: a drag right steps through them.
  const before = (await rows())[0];
  const button = await page.locator('.app .route .route__dest').first().boundingBox();
  await page.mouse.move(button.x + 10, button.y + button.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i += 1) {
    await page.mouse.move(button.x + 10 + i * 10, button.y + button.height / 2);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await settle();
  const after = (await rows())[0];
  const destNames = ['OSC1 WT POS', 'OSC2 WT POS', 'FILTER CUTOFF', 'VOWEL MORPH', 'OSC1 WARP', 'SUB LEVEL', 'FOLD AMOUNT',
    'OSC1 LEVEL', 'OSC2 LEVEL'];
  const moved = (destNames.indexOf(after.split(' > ')[1]) - destNames.indexOf(before.split(' > ')[1]) + 9) % 9;
  check(moved === 3, `a 60 px slide on the destination steps three: ${before} -> ${after}`);

  // And each row has its own delete button.
  const count = (await rows()).length;
  await page.click('.app .route .route__delete');
  await settle();
  check((await rows()).length === count - 1, `the x deletes the route: ${count} -> ${(await rows()).length} rows`);
}

// The wheels: a drag sends pitch_wheel / mod_wheel; pitch springs back to the
// centre before the gesture ends, so a DAW records the return; mod stays.
async function dragWheel(param, dy) {
  const box = await page.locator(`.app .wheel[data-param="${param}"] .wheel__track`).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i += 1) await page.mouse.move(x, y + (dy * i) / 6);
  await settle();
  const held = (await engine())[param === 'pitch' ? 'pitch_wheel' : 'mod_wheel'];
  await page.mouse.up();
  await settle();
  return held;
}
const logFrom = await page.evaluate(() => window.__fake.log.length);
const bent = await dragWheel('pitch', -40);
e = await engine();
check(bent > 0.6 && near(e.pitch_wheel, 0.5), `PITCH: held at ${bent.toFixed(3)}, released to ${e.pitch_wheel}`);
const wheelLog = await page.evaluate((from) =>
  window.__fake.log.slice(from).filter(([id, p]) => (id === 'gnarlSet' || id === 'gnarlGesture') && p.name === 'pitch_wheel')
    .map(([id, p]) => (id === 'gnarlGesture' ? (p.begin ? 'begin' : 'end') : p.value)), logFrom);
check(wheelLog[0] === 'begin' && wheelLog.at(-1) === 'end' && wheelLog.at(-2) === 0.5,
  `PITCH: the return to centre is inside the gesture (${JSON.stringify(wheelLog.slice(-3))})`);
const modHeld = await dragWheel('modwheel', -40);
e = await engine();
check(modHeld > 0.1 && near(e.mod_wheel, modHeld), `MOD: stays where it is let go (${e.mod_wheel})`);

// The licence chip (Phase 7): shown for an expired licence, saying saving is
// off; a key typed into it goes to the plugin; a licensed answer hides it.
const chipState = () => page.evaluate(() => {
  const root = document.querySelector('.app .licence');
  return { shown: !root.hidden, text: root.querySelector('.licence__chip').textContent,
    status: root.dataset.status, message: root.querySelector('.licence__message').textContent };
});
let licenceChip = await chipState();
check(licenceChip.shown && licenceChip.text === 'NOT SAVING' && licenceChip.status === 'expired' && licenceChip.message.startsWith('Audio still works'),
  `an expired licence shows the chip: ${JSON.stringify(licenceChip)}`);
check(!(await page.locator('.app .licence__pop').isVisible()), 'the licence popover stays closed until the chip is tapped');
await page.click('.app .licence__chip');
check(await page.locator('.app .licence__pop').isVisible(), 'and opens when it is');
await page.fill('.app #licence-key', 'GNARL-TEST-0001');
const notesBefore = await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlNote').length);
await page.click('.app .licence__form button[type="submit"]');
await settle();
const keySent = await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlLicenceKey').map(([, p]) => p.key));
const notesAfter = await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlNote').length);
check(JSON.stringify(keySent) === '["GNARL-TEST-0001"]', `the typed key is sent to the plugin: ${JSON.stringify(keySent)}`);
check(notesAfter === notesBefore, `typing a key plays no notes (${notesAfter - notesBefore})`);
licenceChip = await chipState();
check(!licenceChip.shown, 'once the plugin answers licensed, the chip is gone');

// The plugin's preset sheet: the starting sounds and INIT, without the web
// build's saving; a sound is sent whole as gnarlPresetFactory, and the
// arrows step through the starting sounds.
const presetLog = (id) => page.evaluate((i) => window.__fake.log.filter(([e]) => e === i).map(([, p]) => p), id);
await page.locator('.app .preset__name').click();
const sheet = await page.evaluate(() => {
  const root = document.querySelector('.app .presets');
  const visible = (s) => [...root.querySelectorAll(s)].filter((n) => n.offsetParent !== null).length;
  return { open: root && !root.hidden, factory: visible('.presets__list--factory .presets__load'),
           bank: [...root.querySelectorAll('.presets__list--bank .presets__load')].map((n) => n.textContent),
           form: visible('.presets__form'), open_file: [...root.querySelectorAll('.presets__actions button')]
             .filter((n) => n.offsetParent !== null).map((n) => n.textContent) };
});
check(sheet.open && sheet.factory === 28 && sheet.form === 1 && JSON.stringify(sheet.open_file) === '["INIT"]',
  `in the plugin the name opens the starting sounds, SAVE and INIT: ${JSON.stringify(sheet)}`);
// The GNARL Riddim bank (docs/design/riddim-05-bank.md), its own section.
check(JSON.stringify(sheet.bank) === JSON.stringify(['Classic Wobble 1-4', 'Triplet Riddim 1-8T', 'Yoi Formant',
  'Metallic Comb', 'Hard Square Riddim', 'FM Growl', 'Resampled Bass', 'Sub Only', 'Minimal Riddim 1', 'Minimal Riddim 2']),
  `the sheet lists the GNARL Riddim bank, the ten in order: ${JSON.stringify(sheet.bank)}`);

// SAVE in the plugin: the patch as a .vital file in GNARL's preset folder,
// listed under MY PRESETS; a tap opens it, x moves it to the bin.
{
  const myList = () => page.evaluate(() =>
    [...document.querySelectorAll('.app .presets__list:not(.presets__list--factory) .presets__load')].map((n) => n.textContent));
  await page.locator('.app .presets__input').fill('My Wob');
  await page.locator('.app .presets__form .chip', { hasText: 'SAVE' }).click();
  await page.waitForTimeout(150);
  const written = await presetLog('gnarlPresetWrite');
  check(written.length === 1 && written[0].name === 'My Wob' && (await page.locator('.app .presets').isHidden()),
    `SAVE writes the patch to the preset folder and closes the sheet: ${JSON.stringify(written)}`);
  await page.locator('.app .preset__name').click();
  await page.waitForTimeout(150);
  const mine = await myList();
  const note = await page.locator('.app .presets__folder').textContent();
  check(JSON.stringify(mine) === '["My Wob"]' && /GNARL\/User\/Presets/.test(note ?? ''),
    `MY PRESETS lists it, and says where the folder is: ${JSON.stringify(mine)} - ${note}`);
  await page.locator('.app .presets__list:not(.presets__list--factory) .presets__load', { hasText: 'My Wob' }).click();
  await page.waitForTimeout(150);
  check((await presetLog('gnarlPresetOpen')).at(-1)?.name === 'My Wob' && (await page.locator('.app .presets').isHidden()),
    'a tap opens it from the folder');
  await page.locator('.app .preset__name').click();
  await page.waitForTimeout(150);
  await page.locator('.app .presets__list:not(.presets__list--factory) .presets__delete').first().click();
  await page.waitForTimeout(150);
  check(JSON.stringify(await myList()) === '[]', `x moves it to the bin: ${JSON.stringify(await myList())}`);
}
await page.locator('.app .presets__list--factory .presets__load', { hasText: 'Riddim Sub' }).click();
await page.waitForTimeout(100); // the fake plugin logs on a timer
const factorySent = await presetLog('gnarlPresetFactory');
let wobPatch = null;
try { wobPatch = JSON.parse(factorySent[0]?.patch ?? ''); } catch { /* checked below */ }
check(factorySent.length === 1 && factorySent[0].name === 'Riddim Sub' && typeof wobPatch?.settings === 'object' &&
  (await page.locator('.app .presets').isHidden()),
  `a starting sound goes to the plugin whole, and the sheet closes: ${JSON.stringify(factorySent.map((s) => s.name))}`);
{
  await page.locator('.app .preset__name').click();
  await page.locator('.app .presets__list--bank .presets__load', { hasText: 'Yoi Formant' }).click();
  await page.waitForTimeout(100);
  const sent = (await presetLog('gnarlPresetFactory')).at(-1);
  let yoi = null;
  try { yoi = JSON.parse(sent?.patch ?? ''); } catch { /* checked below */ }
  check(sent?.name === 'Yoi Formant' && yoi?.settings?.compressor_after_distortion === 1 &&
    typeof yoi?.settings?.wobble_shape === 'object',
    `a bank sound goes to the plugin whole, wobble shape and grit order in it: ${sent?.name}`);
  // Back to where the checks below expect to be.
  await page.locator('.app .preset__name').click();
  await page.locator('.app .presets__list--factory .presets__load', { hasText: 'Riddim Sub' }).click();
  await page.waitForTimeout(100);
}
const loadsBefore = (await presetLog('gnarlPresetFactory')).length;
await page.locator('.app .preset__step').last().click();
await page.waitForTimeout(100);
const stepped = (await presetLog('gnarlPresetFactory')).map((s) => s.name).slice(loadsBefore - 1);
check(stepped.length === 2, `an arrow loads a starting sound in the plugin: ${JSON.stringify(stepped)}`);
// The AI button: pick-the-best (phase4-03-pick.md), grown from the OPEN
// sound (riddim-03-timbre.md). It opens four sounds once the engine has
// judged a round, and loads nothing until one is tapped; a tap loads that
// patch whole and plays a note; PICK starts round 2 with four grown from
// the pick; SAVE writes the heard one into the GNARL Riddim bank.
const factoryBefore = (await presetLog('gnarlPresetFactory')).length;
await page.locator('.app .ai').click();
await page.waitForFunction(() => document.querySelectorAll('.evolve:not([hidden]) .evolve__card').length === 4, null,
  { timeout: 60000 }).catch(() => {});
const cards = page.locator('.evolve:not([hidden]) .evolve__card');
check((await cards.count()) === 4 && (await presetLog('gnarlPresetFactory')).length === factoryBefore,
  `the AI button opens four sounds and loads none: ${await cards.count()} cards`);
await cards.nth(1).locator('.evolve__play').click();
await page.waitForTimeout(150);
const tapped = (await presetLog('gnarlPresetFactory')).slice(factoryBefore);
let tappedPatch = null;
try { tappedPatch = JSON.parse(tapped[0]?.patch ?? ''); } catch { /* checked below */ }
check(tapped.length === 1 && /^[A-Z][a-z]+ [A-Za-z]+ \d+$/.test(tapped[0]?.name ?? '') &&
  tappedPatch?.author === 'GNARL generator',
  `a tap loads that sound whole: ${tapped[0]?.name}, ${tappedPatch?.comments}`);
await page.locator('.evolve .chip', { hasText: 'SAVE' }).click();
await page.waitForTimeout(150);
const savedTo = (await presetLog('gnarlPresetWrite')).at(-1);
check(savedTo?.bank === 'GNARL Riddim' && savedTo?.name === tapped[0]?.name,
  `SAVE writes the heard sound into the GNARL Riddim bank: ${JSON.stringify(savedTo)}`);
await cards.nth(2).locator('.evolve__pick').click();
await page.waitForFunction(() => document.querySelector('.evolve__title')?.textContent?.endsWith('ROUND 2'), null,
  { timeout: 60000 }).catch(() => {});
const round2 = await page.evaluate(() => ({
  title: document.querySelector('.evolve__title')?.textContent,
  cards: document.querySelectorAll('.evolve__card').length,
  wild: document.querySelectorAll('.evolve__badge').length,
}));
check(round2.title?.endsWith('ROUND 2') && round2.cards === 4 && round2.wild === 0,
  `PICK grows round 2 from the pick: ${JSON.stringify(round2)}`);
await cards.nth(0).locator('.evolve__play').click();
await page.waitForTimeout(150);
const child = (await presetLog('gnarlPresetFactory')).slice(-1)[0];
let childPatch = null;
try { childPatch = JSON.parse(child?.patch ?? ''); } catch { /* checked below */ }
check(/picked from /.test(childPatch?.comments ?? ''), `a round-2 sound names its parent: ${childPatch?.comments}`);
await page.locator('.evolve .chip', { hasText: 'BACK' }).click();
check((await page.locator('.evolve__title').textContent())?.endsWith('ROUND 1'), 'BACK returns to round 1');
await page.locator('.evolve .chip', { hasText: 'KEEP' }).click();
check(await page.locator('.evolve').isHidden(), 'KEEP closes the AI');

// A full patch goes to the plugin whole, as the .vital text.
await page.locator('.app .preset__name').click();
await page.locator('.app .presets__list--factory .presets__load', { hasText: 'Riddim Sub' }).click();
await page.waitForTimeout(100);
const sub = (await presetLog('gnarlPresetFactory')).at(-1);
let subPatch = null;
try { subPatch = JSON.parse(sub.patch); } catch { /* checked below */ }
check(sub.name === 'Riddim Sub' && subPatch?.settings?.osc_1_transpose === -24,
  `Riddim Sub goes to the plugin as a whole patch (osc 1 at ${subPatch?.settings?.osc_1_transpose})`);
await page.locator('.app .preset__name').click();
await page.locator('.app .presets__actions button', { hasText: 'INIT' }).click();
await page.waitForTimeout(100);
check((await presetLog('gnarlPresetInit')).length === 1, 'INIT asks the plugin for the init patch');

// TIPS: a guided tour - a ring and a pointer on each control to touch, in
// turn. Every step of every recipe must find its control on the page (one
// behind an FX page is brought forward), and stepping through sends nothing
// to the engine: the tour only points.
{
  const sentBefore = await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlSet').length);
  await page.locator('.app .tips__open').click();
  const bubble = page.locator('.tour:not([hidden]) .tour__bubble');
  const recipes = await bubble.locator('.tour__choices .chip').allTextContents();
  check(recipes.length === 7 && recipes[0] === 'BASIC WOB', `TIPS offers the recipes: ${JSON.stringify(recipes)}`);
  const missed = [];
  let steps = 0;
  for (const name of recipes) {
    if (name === 'LET THE AI DO IT') continue; // its steps are inside the AI sheet: below
    await bubble.locator('.tour__choices .chip', { hasText: name }).click();
    for (;;) {
      await page.waitForTimeout(60);
      const state = await page.evaluate(() => {
        const ring = document.querySelector('.tour__ring');
        const r = ring.getBoundingClientRect();
        // What is under the ring's centre must be the control (or inside it).
        const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          ring: !ring.hidden,
          inView: r.top >= -8 && r.bottom <= innerHeight + 8,
          say: document.querySelector('.tour__say').textContent,
          count: document.querySelector('.tour__count').textContent,
          optional: document.querySelector('.tour__bubble').dataset.optional === 'true',
          under: under ? under.closest('[data-param], button, .keys, .table-pick')?.className ?? under.className : '',
        };
      });
      steps += 1;
      if (!state.optional && !state.ring || !state.inView || /Not on screen/.test(state.say)) missed.push(`${name} ${state.count}: ${state.say}`);
      const next = bubble.locator('.tour__actions .chip', { hasText: /NEXT|DONE/ });
      const done = (await next.textContent()) === 'DONE';
      await next.click();
      if (done) break;
    }
  }
  check(missed.length === 0 && steps > 40, `every tour step points at its control on screen (${steps} steps)${missed.length ? ': ' + missed.join(' | ') : ''}`);
  check(/done/.test(await bubble.locator('.tour__say').textContent()), 'the last step ends back at the recipes');
  const sentAfter = await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlSet').length);
  check(sentAfter === sentBefore, `stepping through the tips changes nothing in the engine (${sentAfter - sentBefore} values sent)`);

  // A control behind another FX page: the tour turns to SPACE to show it.
  await bubble.locator('.tour__choices .chip', { hasText: 'SUB + SPACE' }).click();
  for (let k = 0; k < 4; k += 1) await bubble.locator('.tour__actions .chip', { hasText: 'NEXT' }).click();
  check(await page.locator('.app [data-param="delay.on"]').isVisible(), 'the tour opens the SPACE page to point at DELAY LINE');

  // Tapping the pointed-at button does its job and moves the tour on.
  await page.keyboard.press('Escape');
  await page.locator('.app .tips__open').click();
  await bubble.locator('.tour__choices .chip', { hasText: 'BASIC WOB' }).click();
  await bubble.locator('.tour__actions .chip', { hasText: 'NEXT' }).click();
  await bubble.locator('.tour__actions .chip', { hasText: 'NEXT' }).click();
  await page.locator('.app [data-param="wobble.on"]').click({ force: true });
  await page.waitForTimeout(500);
  check(/RATE/.test(await bubble.locator('.tour__say').textContent()),
    `tapping the pointed-at WOBBLE dot moves on to RATE (${await bubble.locator('.tour__count').textContent()})`);
  await page.locator('.app [data-param="wobble.on"]').click({ force: true }); // put it back
  await page.keyboard.press('Escape');
  check(await page.locator('.tour').isHidden(), 'Escape ends the tips');

  // LET THE AI DO IT: tapping the pointed-at AI button opens the AI sheet
  // and the pointer follows into it.
  await page.locator('.app .tips__open').click();
  await bubble.locator('.tour__choices .chip', { hasText: 'LET THE AI DO IT' }).click();
  await page.locator('.app .ai').click({ force: true });
  await page.waitForTimeout(600);
  const inSheet = await page.evaluate(() => {
    const ring = document.querySelector('.tour__ring');
    const sheet = document.querySelector('.evolve:not([hidden])');
    if (!sheet || ring.hidden) return { ok: false, say: document.querySelector('.tour__say').textContent };
    const r = ring.getBoundingClientRect();
    const s = sheet.getBoundingClientRect();
    return { ok: r.left >= s.left - 10 && r.right <= s.right + 10, say: document.querySelector('.tour__say').textContent };
  });
  check(inSheet.ok, `after AI the pointer is inside the AI sheet: ${inSheet.say}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('.evolve').forEach((e) => (e.hidden = true)));
}

// The riddim wobble's controls (docs/design/riddim-01-wobble.md): the full
// rate list on wobble_tempo, NOTE / GRID, the mod wheel's rate, AMOUNT, and
// the shape library sent as LineGenerator points.
{
  const lit = (param) => page.evaluate((p) =>
    document.querySelector(`.app [data-param="${p}"] .chip[data-on="true"]`)?.textContent ?? null, param);
  const fake = (name) => page.evaluate((n) => window.__fake.values[n], name);
  check(await lit('wobble.rate') === '1/8T', `an older patch (wobble_tempo 0) lights wobble_rate's 1/8T: ${await lit('wobble.rate')}`);
  await page.locator('.app [data-param="wobble.rate"] .chip', { hasText: /^1\/16T$/ }).click({ force: true });
  await page.waitForTimeout(100);
  check(Math.abs((await fake('wobble_tempo')) - 13 / 14) < 1e-6 && await lit('wobble.rate') === '1/16T',
    `1/16T sends wobble_tempo 13 of 14: ${await fake('wobble_tempo')}, lit ${await lit('wobble.rate')}`);
  await page.locator('.app [data-param="wobble.rate"] .chip', { hasText: /^1\/4D$/ }).click({ force: true });
  await page.waitForTimeout(100);
  check(Math.abs((await fake('wobble_tempo')) - 4 / 14) < 1e-6, `1/4D sends wobble_tempo 4: ${await fake('wobble_tempo')}`);
  await page.locator('.app [data-param="wobble.retrigger"] .chip', { hasText: 'GRID' }).click({ force: true });
  await page.waitForTimeout(100);
  const grid = await fake('wobble_retrigger');
  await page.locator('.app [data-param="wobble.retrigger"] .chip', { hasText: 'NOTE' }).click({ force: true });
  await page.waitForTimeout(100);
  check(grid === 0 && (await fake('wobble_retrigger')) === 1, `GRID sends 0, NOTE 1: ${grid}, ${await fake('wobble_retrigger')}`);
  await page.locator('.app select[data-param="wobble.wheel"]').selectOption({ label: '1/8T' }, { force: true });
  await page.waitForTimeout(100);
  check(Math.abs((await fake('wobble_wheel_tempo')) - 11 / 14) < 1e-6, `MOD WHEEL RATE 1/8T sends 11: ${await fake('wobble_wheel_tempo')}`);
  const amount = page.locator('.app [data-param="wobble.amount"]').first();
  check(await amount.count() === 1 && (await amount.getAttribute('data-unbound')) !== 'true', 'AMOUNT is on the panel and bound to wobble_amount');
  const shapeSent = async (label) => {
    await page.locator('.app [data-param="wobble.shape"] .chip', { hasText: new RegExp(`^${label}$`) }).click({ force: true });
    await page.waitForTimeout(100);
    return page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlWobbleShape').at(-1)?.[1]);
  };
  const ramp = await shapeSent('RAMP');
  check(ramp?.kind === 'line' && ramp.line?.name === 'Ramp Down' && ramp.line.points.length === 2 * ramp.line.num_points,
    `RAMP sends the library's LineGenerator points: ${JSON.stringify(ramp).slice(0, 120)}`);
  const step = await shapeSent('STEP 8');
  check(step?.kind === 'line' && step.line?.num_points === 16, `STEP 8 sends 16 points (a held level each): ${step?.line?.num_points}`);
  const square = await shapeSent('SOFT SQR');
  check(square?.kind === 'square', `SOFT SQR is still the engine's own: ${square?.kind}`);
}

// The grit chain (docs/design/riddim-04-grit.md): DIST's oversampling, the
// OTT page's ORDER, IN and crossovers, TIME on attack AND release, and the
// meters drawn from the band levels a frame carries.
{
  const fake = (name) => page.evaluate((n) => window.__fake.values[n], name);
  const lit = (sel) => page.evaluate((s) => document.querySelector(`${s} .chip[data-on="true"]`)?.textContent ?? null, sel);
  const nudge = async (sel, times) => {
    await page.locator(sel).focus();
    for (let i = 0; i < times; i += 1) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(100);
  };
  await page.locator('.app .fxrack__nav .chip', { hasText: 'GRIT' }).click({ force: true });
  const dist = '.app .fx--dist [data-param="dist.os"]';
  check(await lit(dist) === '1X', `DIST shows its oversampling, 1X: ${await lit(dist)}`);
  await page.locator(`${dist} .chip[data-on="true"]`).click({ force: true });
  await page.waitForTimeout(100);
  check(near(await fake('distortion_oversampling'), 0.5) && await lit(dist) === '2X',
    `the next tap is 2X, distortion_oversampling 1 of 2: ${await fake('distortion_oversampling')}`);

  await page.locator('.app .fxrack__nav .chip', { hasText: /^OTT$/ }).click({ force: true });
  const order = '.app .fx--ottpage [data-param="ott.order"]';
  check(await lit(order) === 'GRIT', `a new patch's OTT runs after the drive: ORDER ${await lit(order)}`);
  await page.locator(`${order} .chip[data-on="true"]`).click({ force: true });
  await page.waitForTimeout(100);
  check(await fake('compressor_after_distortion') === 0 && await lit(order) === 'FREE',
    `FREE sends compressor_after_distortion 0: ${await fake('compressor_after_distortion')}`);
  await page.locator(`${order} .chip[data-on="true"]`).click({ force: true });
  await page.waitForTimeout(100);

  // The fake engine answers 0.5 for a name it was never sent.
  const inBefore = (await fake('compressor_input_gain')) ?? 0.5;
  await nudge('.app .fx--ottpage [data-param="ott.in"]', 3);
  check((await fake('compressor_input_gain')) > inBefore, `IN turns compressor_input_gain: ${inBefore} -> ${await fake('compressor_input_gain')}`);
  const xBefore = (await fake('compressor_low_cutoff')) ?? 0.5;
  await nudge('.app .fx--ottpage [data-param="ott.lowx"]', 3);
  check((await fake('compressor_low_cutoff')) > xBefore, `LOW X turns compressor_low_cutoff: ${xBefore} -> ${await fake('compressor_low_cutoff')}`);
  await nudge('.app .fx--ottpage [data-param="ott.time"]', 4);
  const [attack, release] = [await fake('compressor_attack'), await fake('compressor_release')];
  check(attack > 0.5 && near(attack, release), `TIME moves attack and release together: ${attack}, ${release}`);

  // Low band 6 dB down (compressing), mid untouched, high 6 dB up (lifted).
  await page.evaluate(() => window.__fake.emit('gnarlFrame', { ott: [1e-2, 2.5e-3, 1e-2, 1e-2, 1e-4, 4e-4] }));
  await page.waitForTimeout(200);
  const meter = await page.evaluate(() => {
    const canvas = document.querySelector('.app .ott__meter canvas');
    const ctx = canvas.getContext('2d');
    const k = canvas.width / canvas.clientWidth;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const px = (x, y) => Array.from(ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data);
    const c = w / 3;
    return {
      lowBelow: px(0.575 * c, h / 2 + 0.12 * (h / 2)),
      lowAbove: px(0.575 * c, h / 2 - 0.12 * (h / 2)),
      highAbove: px(2.575 * c, h / 2 - 0.12 * (h / 2)),
      highBelow: px(2.575 * c, h / 2 + 0.12 * (h / 2)),
    };
  });
  // Opaque only: the faint track behind each bar is the same cyan at 6%.
  const violet = (p) => p[3] > 200 && p[0] > 150 && p[2] > 200 && p[1] < 140;
  const cyan = (p) => p[3] > 200 && p[1] > 180 && p[2] > 200 && p[0] < 150;
  check(violet(meter.lowBelow) && !violet(meter.lowAbove) && cyan(meter.highAbove) && !cyan(meter.highBelow),
    `the meters show the frame: low compresses (violet, down), high lifts (cyan, up): ${JSON.stringify(meter)}`);
  await page.locator('.app .fxrack__nav .chip', { hasText: 'GRIT' }).click({ force: true });
}

// FL Studio's window keys go to the host (web_panel.cpp posts them to FL's
// window): F5, F6 and Space, down and up - and not a note key, nor typing.
{
  const hostKeys = () => page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlHostKey').map(([, p]) => p));
  const before = (await hostKeys()).length;
  await page.locator('.app .brand__word').first().click({ force: true }).catch(() => {});
  for (const key of ['F5', 'F6', ' ']) await page.keyboard.press(key);
  await page.keyboard.press('a');
  await page.waitForTimeout(100);
  const sent = (await hostKeys()).slice(before);
  check(sent.length === 6 && sent[0].keyCode === 116 && sent[0].down === true && sent[1].down === false &&
    sent[2].keyCode === 117 && sent[4].keyCode === 32,
    `F5, F6 and Space go to FL, down and up; a note key does not: ${JSON.stringify(sent.map((k) => [k.keyCode, k.down]))}`);
  check(await page.locator('.app').isVisible(), 'F5 did not reload the panel');
}

// The first gnarlConnect went unanswered (the fake drops it), and the page
// asked again - else nothing above would have run.
{
  const asks = await page.evaluate(() => window.__fake.log.filter(([id, p]) => id === '__juce__invoke' && p.name === 'gnarlConnect').length);
  check(asks >= 2, `an unanswered connect is asked again: ${asks} asks`);
}

// The page is small and its data arrives after it (src/data.ts): the presets
// file is fetched once the panel is up.
{
  const page_bytes = (await (await fetch(page_url)).text()).length;
  await page.waitForFunction(() => (document.getElementById('gnarl-presets')?.textContent?.length ?? 0) > 1e6, null, { timeout: 10000 }).catch(() => {});
  const preset_bytes = await page.evaluate(() => document.getElementById('gnarl-presets')?.textContent?.length ?? 0);
  check(page_bytes < 1e6 && preset_bytes > 1e6,
    `the page is ${(page_bytes / 1024).toFixed(0)} kB and fetched its ${(preset_bytes / 1024 / 1024).toFixed(1)} MB of presets after`);
}

// A web view that will not fetch from the plugin: the presets come through
// the plugin's channel instead (data.ts askPlugin, web_panel.cpp gnarlData).
{
  const other = await browser.newPage({ viewport: { width: 1400, height: 820 } });
  await other.route('**/gnarl-presets.json', (route) => route.abort());
  const presets = readFileSync(path.join(distDir, 'gnarl-presets.json'), 'utf8');
  await other.addInitScript(fakeJuce, { ...engineInit, data: { 'gnarl-presets.json': presets } });
  await other.goto(page_url);
  await other.waitForFunction(() => (document.getElementById('gnarl-presets')?.textContent?.length ?? 0) > 1e6, null, { timeout: 15000 }).catch(() => {});
  const got = await other.evaluate(() => document.getElementById('gnarl-presets')?.textContent?.length ?? 0);
  const asked = await other.evaluate(() => window.__fake.log.filter(([id, p]) => id === '__juce__invoke' && p.name === 'gnarlData').map(([, p]) => p.params[0]));
  check(got === presets.length && asked.includes('gnarl-presets.json'),
    `with fetch refused, the presets come through the plugin: ${(got / 1024 / 1024).toFixed(1)} MB, asked ${JSON.stringify(asked)}`);
  await other.close();
}

// Right-click: the host's menu (web_panel.cpp), never the web view's. On a
// knob, for its parameter; off a control, for the plugin.
{
  const menus = () => page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlParamMenu').map(([, p]) => p.name));
  const before = (await menus()).length;
  const prevented = await page.evaluate(() => {
    const knob = document.querySelector('.app [data-param="osc1.wtpos"]');
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 });
    knob.dispatchEvent(event);
    return event.defaultPrevented;
  });
  await page.locator('.app .brand').first().click({ button: 'right', force: true });
  await page.waitForTimeout(100);
  // A control with its own right-click (a matrix row removes its route,
  // tested above) has used it: no host menu on top.
  await page.evaluate(() => {
    const own = document.createElement('button');
    own.dataset.param = 'osc1.wtpos';
    own.addEventListener('contextmenu', (e) => e.preventDefault());
    document.querySelector('.app').append(own);
    own.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    own.remove();
  });
  await page.waitForTimeout(100);
  const asked = (await menus()).slice(before);
  check(prevented && asked.length === 2 && asked[0] === 'osc_1_wave_frame' && asked[1] === '',
    `right-click asks the host's menu - a knob for its parameter, elsewhere the plugin's - and not the browser's: ${JSON.stringify(asked)}, default prevented ${prevented}`);
}

// Left alone, the page sends nothing: an echo must never be sent back.
const sets = () => page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlSet').length);
const before = await sets();
await page.waitForTimeout(500);
const after = await sets();
check(after === before, `idle for 0.5 s, the page sent ${after - before} values (an echo loop sends forever)`);

// DRUMS (phase4-06): a loop on a grid, exported to the plugin's exports
// folder as a 4-bar WAV; OPEN FOLDER asks the plugin to show it.
{
  await page.locator('.app .tool__open', { hasText: 'DRUMS' }).click();
  const sheet = page.locator('.drums:not(.riddim):not([hidden])');
  check((await sheet.locator('.drums__cell').count()) === 64, `DRUMS opens a grid of 4 rows x 16 steps: ${await sheet.locator('.drums__cell').count()}`);
  // The kick row's step 4 (rows: kick, snare, hat, open).
  const cell = sheet.locator('.drums__cell').nth(3);
  const was = await cell.getAttribute('data-on');
  await cell.click();
  check((await cell.getAttribute('data-on')) !== was, 'a tap on a step toggles it');
  check(/EDITED/.test(await sheet.locator('.drums__pattern').first().textContent() ?? ''), 'and the row reads EDITED');
  await sheet.locator('.chip', { hasText: 'EXPORT WAV' }).click();
  await page.waitForFunction(() => /Saved/.test(document.querySelector('.drums:not(.riddim) .drums__status')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
  const exported = await page.evaluate(() => window.__fake.exported ?? []);
  const frames = Math.round((4 * 60 / 140) * 44100 * 4);
  check(exported.length === 1 && exported[0].head === 'RIFFWAVE' && /\.wav$/.test(exported[0].name) && exported[0].bytes === 44 + frames * 2 * 3,
    `EXPORT hands the plugin a 4-bar 24-bit stereo WAV: ${JSON.stringify(exported)} (${44 + frames * 6} bytes expected)`);
  // The producer: an edit changed one bar in four. The edit above must be in
  // every bar: the four bars of the WAV are the same, sample for sample.
  // (Up to 2 steps of 8 million: float rounding where tails overlap, -138 dB;
  // a bar without the edit differs by thousands.)
  check(exported[0]?.barDiff <= 2, `the edit is in all four bars: bars 2-4 differ from bar 1 by ${exported[0]?.barDiff} (24-bit steps)`);
  check(/Saved .* in \/home\/x\/GNARL\/Exports/.test(await sheet.locator('.drums__status').textContent() ?? ''),
    `and says where it went: ${await sheet.locator('.drums__status').textContent()}`);
  await sheet.locator('.chip', { hasText: 'OPEN FOLDER' }).click();
  await settle();
  check((await page.evaluate(() => window.__fake.log.filter(([id]) => id === 'gnarlRevealExports').length)) === 1, 'OPEN FOLDER asks the plugin to show the folder');
  // DrumSmith's way: < > steps a row's patterns, LOCK keeps a row through
  // GENERATE, RND rolls one row; EXPORT STEMS writes each row alone.
  const kickName = () => sheet.locator('.drums__pattern').first().textContent();
  const kickRow = () => sheet.locator('.drums__row').first().locator('.drums__cell').evaluateAll((cs) => cs.map((c) => c.dataset.on).join(''));
  await sheet.locator('.drums__row').first().locator('.drums__arrow').last().click();
  check(/^0\d [A-Z]/.test(await kickName() ?? ''), `> picks a kick pattern from the list: ${await kickName()}`);
  await sheet.locator('.drums__row').first().locator('.drums__lock').click();
  const lockedKick = [await kickName(), await kickRow()];
  const hats = new Set();
  for (let k = 0; k < 6; k += 1) {
    await sheet.locator('.chip', { hasText: 'GENERATE' }).click();
    hats.add(await sheet.locator('.drums__pattern').nth(2).textContent());
  }
  check((await kickName()) === lockedKick[0] && (await kickRow()) === lockedKick[1] && hats.size > 1,
    `a LOCKed kick survives six GENERATEs (${lockedKick[0]}) while the hats change (${[...hats].join(', ')})`);
  check((await sheet.locator('.drums__row').first().locator('.drums__cell').first().getAttribute('data-on')) === 'true' &&
    (await sheet.locator('.drums__row').nth(1).locator('.drums__cell').nth(8).getAttribute('data-on')) === 'true',
    'every loop has the kick on 1 and the snare on 3');
  const before = (await page.evaluate(() => window.__fake.exported ?? [])).length;
  await sheet.locator('.chip', { hasText: 'EXPORT STEMS' }).click();
  await page.waitForFunction((n) => (window.__fake.exported ?? []).length >= n + 3, before, { timeout: 8000 }).catch(() => {});
  const stems = (await page.evaluate(() => window.__fake.exported ?? [])).slice(before);
  check(stems.length >= 3 && stems.every((e) => e.head === 'RIFFWAVE') && stems.some((e) => /KICK/.test(e.name)) && stems.some((e) => /SNARE/.test(e.name)),
    `EXPORT STEMS writes each row alone: ${stems.map((e) => e.name).join(', ')}`);
  // While it plays, a step lights up as it sounds.
  await sheet.locator('.chip', { hasText: 'PLAY' }).click();
  await page.waitForFunction(() => document.querySelector('.drums .drums__cell[data-now="true"]') !== null, null, { timeout: 4000 }).catch(() => {});
  check(await page.evaluate(() => document.querySelector('.drums .drums__cell[data-now="true"]') !== null &&
    document.querySelector('.drums .drums__bar[data-on="true"]') !== null), 'playing, the sounding step and bar are lit');
  await sheet.locator('.chip', { hasText: 'STOP' }).click();
  await sheet.locator('.evolve__close').click();
}

// RIDDIMIZE (phase4-06): USE MY SOUND renders the plugin's current patch with
// the page's engine, and EXPORT hands back a one-bar WAV.
{
  await page.locator('.app .tool__open', { hasText: 'RIDDIMIZE' }).click();
  const sheet = page.locator('.riddim:not([hidden])');
  // USE MY SOUND needs the page's engine (wasm/build.sh). Without it - CI
  // runs this before building the engine, and again after - the button is
  // hidden and a chosen file is the sound instead.
  const withEngine = await page.evaluate(() => document.getElementById('gnarl-wasm') !== null);
  if (withEngine) {
    await sheet.locator('.chip', { hasText: 'USE MY SOUND' }).click();
  } else {
    check(await sheet.locator('.chip', { hasText: 'USE MY SOUND' }).isHidden(), 'without the engine, USE MY SOUND is hidden');
    const sr = 44100, n = sr;
    const wav = Buffer.alloc(44 + n * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i += 1) wav.writeInt16LE(Math.round(12000 * (((i * 78 / sr) % 1) * 2 - 1)), 44 + i * 2);
    await sheet.locator('input[type=file]').setInputFiles({ name: 'My sound.wav', mimeType: 'audio/wav', buffer: wav });
  }
  await page.waitForFunction(() => /Ready|Could not/.test(document.querySelector('.riddim .drums__status')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
  const said = await sheet.locator('.drums__status').textContent();
  check(/Ready/.test(said ?? ''), `${withEngine ? 'USE MY SOUND renders the loaded patch' : 'a chosen file is the sound'}: ${said} / ${await sheet.locator('.drums__from').textContent()}`);
  await sheet.locator('.chip', { hasText: 'EXPORT WAV' }).click();
  await page.waitForFunction(() => /riddim/.test((window.__fake.exported ?? []).at(-1)?.name ?? ''), null, { timeout: 5000 }).catch(() => {});
  const e = (await page.evaluate(() => window.__fake.exported ?? [])).at(-1);
  const frames = Math.round((4 * 60 / 140) * 44100);
  check(e?.head === 'RIFFWAVE' && /riddim/.test(e.name) && e.bytes === 44 + frames * 2 * 3,
    `RIDDIMIZE exports a one-bar WAV: ${JSON.stringify(e)}`);
  await sheet.locator('.evolve__close').click();
}

// The plugin's bridge arriving after the page's script has run (a web view
// that adds it late): right-click and FL Studio's keys still reach the host.
// Registered only when the bridge was there at start, they did nothing.
{
  const late = await browser.newPage({ viewport: { width: 1400, height: 820 } });
  await late.goto(page_url);
  await late.waitForSelector('.app [data-param]');
  await late.evaluate(() => {
    const log = [];
    window.__lateLog = log;
    window.__JUCE__ = { initialisationData: {}, backend: { addEventListener() {}, emitEvent(id, p) { log.push([id, p]); } } };
  });
  await late.locator('.app [data-param]').first().click({ button: 'right', force: true });
  await late.keyboard.press('F6');
  const sent = await late.evaluate(() => window.__lateLog.map(([id]) => id));
  check(sent.includes('gnarlParamMenu') && sent.includes('gnarlHostKey'),
    `a bridge added after start still gets right-click and F6: ${JSON.stringify(sent)}`);
  await late.close();
}

check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
await browser.close();
server.close();
console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length);
