// The AI button's timbre generator (ui/src/riddim/timbre.ts) outside the
// page, on the same WebAssembly engine, so tests/test_timbre.py can render
// and measure what the button makes (docs/design/riddim-03-timbre.md).
//
//   node tools/timbre_ai.mjs --references out.json ref1.vital ref2.vital ...
//        the references' timbre and movement, as numbers only (no audio, no patch)
//   node tools/timbre_ai.mjs <parent.vital> <out-dir> <seed> [--strength 1] [--batch 12]
//        a round as the button makes it: a batch varied, judged, four picked and
//        levelled; prints each one's verdict as JSON
//   node tools/timbre_ai.mjs --judge file.vital...   movement, nearest reference, peak
//   node tools/timbre_ai.mjs --vary parent.vital out.vital seed [strength]   one raw variation

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JUDGE_MIDI, JUDGE_SECONDS, levelTimbre, nearestReference, pickTimbres, varyTimbre, verdict }
  from '../ui/src/riddim/timbre.ts';
import { RIDDIM_LEVEL_NOTES } from '../ui/src/riddim/engine.ts';
import { loadEngine } from './web_render.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return fallback;
  const value = args[at + 1];
  args.splice(at, 2);
  return value;
};
const engine = loadEngine();
const core = new Function(readFileSync(join(root, 'ui/src/match/match-core.js'), 'utf8') + '; return createMatcherCore;')()();

/** As the page's workers judge (match-worker.js 'judge'). */
export function judge(text) {
  const audio = core.renderHeld(engine, text, JUDGE_MIDI, JUDGE_SECONDS);
  const t = audio ? core.timbre(audio) : { profile: [], movement: 0 };
  const peak = Math.max(...RIDDIM_LEVEL_NOTES.map((m) => core.peakOf(engine, text, m, 1.6) ?? 0));
  return { profile: t.profile, movement: t.movement, peak };
}

if (args[0] === '--references') {
  const [, out, ...files] = args;
  const references = files.map((f, i) => {
    const j = judge(readFileSync(f, 'utf8'));
    return { name: `ref ${i + 1}`, profile: j.profile.map((v) => Math.round(v * 100) / 100),
      movement: Math.round(j.movement * 1000) / 1000 };
  });
  writeFileSync(out, JSON.stringify({
    about: 'The producer\'s own riddim patches, measured: timbre (24 log-mel bands, 100-8000 Hz, dB re the loudest, ' +
      `averaged over a ${JUDGE_SECONDS} s held MIDI ${JUDGE_MIDI}) and movement. Numbers only. tools/timbre_ai.mjs --references.`,
    references }, null, 1) + '\n');
  console.log(JSON.stringify(references.map((r) => ({ name: r.name, movement: r.movement }))));
  process.exit(0);
}
if (args[0] === '--vary') {
  // One raw variation, unjudged and unlevelled: for the determinism and
  // what-may-change checks.
  const [, parentFile, out, seed = '1', strength = '1'] = args;
  const v = varyTimbre(readFileSync(parentFile, 'utf8'), Number(seed), Number(strength), 'from a test');
  writeFileSync(out, v.patch);
  console.log(JSON.stringify({ name: v.name, about: v.about }));
  process.exit(0);
}
if (args[0] === '--judge') {
  const result = {};
  for (const f of args.slice(1)) {
    const j = judge(readFileSync(f, 'utf8'));
    result[basename(f)] = { movement: j.movement, nearest: nearestReference(j.profile), peak: j.peak };
  }
  console.log(JSON.stringify(result));
  process.exit(0);
}

const strength = Number(option('strength', '1'));
const batchSize = Number(option('batch', '12'));
const [parentFile, out, seedText = '1'] = args;
const parentText = readFileSync(parentFile, 'utf8');
const seed = Number(seedText);
const parent = judge(parentText);
const batch = Array.from({ length: batchSize }, (_, i) => {
  const sound = varyTimbre(parentText, seed + i, strength, `from ${basename(parentFile, '.vital')}`);
  return { sound, judged: judge(sound.patch) };
});
const picked = pickTimbres(batch, parent);
mkdirSync(out, { recursive: true });
const report = picked.map((p, i) => {
  const file = join(out, `${i + 1}.vital`);
  writeFileSync(file, levelTimbre(p.sound.patch, p.judged.peak));
  return { file, name: p.sound.name, about: p.sound.about, ...verdict(p.judged, parent), movement: p.judged.movement };
});
const passed = batch.filter((b) => verdict(b.judged, parent).ok).length;
console.log(JSON.stringify({ parent: { movement: parent.movement, nearest: nearestReference(parent.profile) }, passed, of: batch.length, picked: report }));
