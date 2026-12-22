// The GNARL Riddim bank (tools/build_presets.mjs RIDDIM_BANK), measured as
// the AI button judges its sounds (ui/src/riddim/timbre.ts): movement over a
// held MIDI 39, the nearest of the producer's three references (mean dB over
// 24 log-mel bands), and the loudest peak of RIDDIM_LEVEL_NOTES - from which
// the volume that puts that peak at -6 dBFS (levelTimbre's law). Numbers
// only: docs/design/riddim-05-bank.md records them.
//
//   node tools/riddim_bank.mjs           # a table, and RIDDIM_VOLUMES to paste
//   node tools/riddim_bank.mjs --json    # the same as JSON (tests/test_riddim_bank.py)

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS, buildPatch } from './build_presets.mjs';
import { JUDGE_MIDI, JUDGE_SECONDS, MAX_REFERENCE_DB, MIN_MOVEMENT, nearestReference } from '../ui/src/riddim/timbre.ts';
import { RIDDIM_LEVEL_NOTES } from '../ui/src/riddim/engine.ts';
import { loadEngine } from './web_render.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = loadEngine();
const core = new Function(readFileSync(join(root, 'ui/src/match/match-core.js'), 'utf8') + '; return createMatcherCore;')()();

export function measure(text) {
  const audio = core.renderHeld(engine, text, JUDGE_MIDI, JUDGE_SECONDS);
  const t = audio ? core.timbre(audio) : { profile: [], movement: 0 };
  const peak = Math.max(...RIDDIM_LEVEL_NOTES.map((m) => core.peakOf(engine, text, m, 1.6) ?? 0));
  return { movement: t.movement, nearest: nearestReference(t.profile), peak };
}

/** levelTimbre's law: Vital's volume is quadratic, and sqrt(volume) moves in dB. */
function levelled(volume, peak, targetDb = -6) {
  return Math.min(7399.44, Math.pow(Math.max(0, Math.sqrt(volume) + targetDb - 20 * Math.log10(peak)), 2));
}

const rows = [];
for (const spec of PRESETS.filter((p) => p.bank)) {
  const m = measure(buildPatch(engine, spec));
  rows.push({
    name: spec.name,
    movement: Math.round(m.movement * 1000) / 1000,
    reference: m.nearest.name,
    referenceDb: Math.round(m.nearest.db * 100) / 100,
    peakDb: Math.round(20 * Math.log10(m.peak) * 100) / 100,
    volume: spec.settings.volume,
    levelledVolume: Math.round(levelled(spec.settings.volume, m.peak)),
  });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ minMovement: MIN_MOVEMENT, maxReferenceDb: MAX_REFERENCE_DB, rows }));
} else {
  for (const r of rows) {
    console.log(`${r.name.padEnd(22)} movement ${r.movement.toFixed(3)}  ${r.reference} ${r.referenceDb.toFixed(2)} dB  ` +
      `peak ${r.peakDb.toFixed(2)} dBFS at volume ${r.volume}`);
  }
  console.log(`\nRIDDIM_VOLUMES = ${JSON.stringify(Object.fromEntries(rows.map((r) => [r.name, r.levelledVolume])), null, 2)}`);
}
