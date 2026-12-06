// The RIDDIM GENERATOR's sounds as files (ui/src/riddim/engine.ts), so
// tests/test_riddim.py can render and measure what the button makes.
//
//   node tools/riddim_generate.mjs <out-dir> <first-seed> <count> [--style id[,id]] [--blend 0.5]
//        [--aggression x] [--movement x] [--darkness x] [--rate x] [--source basic:saw] [--raw]
//   node tools/riddim_generate.mjs --mutate <in.vital> <out.vital> <seed> [amount]
//   node tools/riddim_generate.mjs --check <file.vital>...   the hard rules each breaks, as JSON
//   node tools/riddim_generate.mjs --validate                every recipe's problems, and the chain code
//
// Each sound is levelled as the app levels it: rendered by the browser build
// of the engine at C0, C1, C2 and C3 (riddim/engine.ts RIDDIM_LEVEL_NOTES),
// its volume set from the loudest peak to -6 dBFS. --raw skips that.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkHardRules, decodeOrder, generateRiddim, levelRiddim, mutateRiddim, RECIPES, RIDDIM_CHAIN,
  RIDDIM_CHAIN_CODE, RIDDIM_LEVEL_NOTES, validateRecipe } from '../ui/src/riddim/engine.ts';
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
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  if (at < 0) return false;
  args.splice(at, 1);
  return true;
};

const raw = flag('raw');
let engine = null;
let core = null;
/** As the app's level workers do: the loudest peak over the four notes. */
export function level(text) {
  if (raw) return text;
  engine ??= loadEngine();
  core ??= new Function(readFileSync(join(root, 'ui/src/match/match-core.js'), 'utf8') + '; return createMatcherCore;')()();
  const peak = Math.max(...RIDDIM_LEVEL_NOTES.map((m) => core.peakOf(engine, text, m, 1.6) ?? 0));
  return levelRiddim(text, peak);
}

// The template lends its sample and third table; any built-in patch will do.
const template = readFileSync(join(root, 'presets', 'Riddim Sub.vital'), 'utf8');

if (args[0] === '--check') {
  const result = {};
  for (const file of args.slice(1)) result[file] = checkHardRules(readFileSync(file, 'utf8'));
  console.log(JSON.stringify(result));
  process.exit(0);
}
if (args[0] === '--validate') {
  const recipes = Object.fromEntries(RECIPES.map((r) => [r.id, validateRecipe(r)]));
  console.log(JSON.stringify({ recipes, chain: RIDDIM_CHAIN, decoded: decodeOrder(RIDDIM_CHAIN_CODE), code: RIDDIM_CHAIN_CODE }));
  process.exit(0);
}
if (args[0] === '--mutate') {
  const [, input, output, seed = '1', amount = '0.15'] = args;
  const m = mutateRiddim(readFileSync(input, 'utf8'), Number(seed), Number(amount));
  writeFileSync(output, level(m.patch));
  console.log(JSON.stringify({ name: m.name, about: m.about }));
  process.exit(0);
}

const styles = option('style', 'classic').split(',');
const blend = Number(option('blend', '0.5'));
const macros = {};
for (const k of ['aggression', 'movement', 'darkness', 'rate']) {
  const v = option(k, null);
  if (v !== null) macros[k] = Number(v);
}
const sourceText = option('source', 'recipe');
const source = sourceText.startsWith('basic:') ? { kind: 'basic', wave: sourceText.slice(6) } : { kind: 'recipe' };
const [out, first = '1', count = '4'] = args;
if (!out) throw new Error('usage: riddim_generate.mjs <out-dir> [first-seed] [count] [--style id]');
mkdirSync(out, { recursive: true });
for (let seed = Number(first); seed < Number(first) + Number(count); seed += 1) {
  const g = generateRiddim({ styles, blend, macros, seed, source }, template);
  writeFileSync(join(out, `${seed}.vital`), level(g.patch));
  console.log(JSON.stringify({ seed, name: g.name, about: g.about }));
}
