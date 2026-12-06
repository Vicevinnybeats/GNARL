/*
 * The RIDDIM GENERATOR (docs/design/riddim-02-generator.md): a riddim or
 * dubstep patch from a style recipe (recipes.json), a seed, four macros and
 * five locks. It runs in the page and in Node (tools/riddim_generate.mjs,
 * which tests/test_riddim.py renders and measures), so what the button makes
 * is what was measured.
 *
 * It never runs on the audio thread: it writes a .vital patch as text, which
 * the plugin loads the way it loads any preset (gnarlPresetFactory).
 *
 * Whatever a recipe says, enforceHardRules makes every result a riddim:
 *   - the wobble is tempo-synced and restarts on every note, and moves
 *     something;
 *   - the mono sub is on, and the growl is high-passed above it;
 *   - the grit chain ends in OTT: distortion, then the compressor, then the
 *     rest of the effects;
 *   - the level is measured offline afterwards (levelRiddim), to about
 *     -6 dBFS peak - never clipped, never silent.
 */

import { tableJson } from '../wavetables.ts';
import initJson from './init.json' with { type: 'json' };
import recipeFile from './recipes.json' with { type: 'json' };
import { shape, SHAPE_NAMES, type ShapeName } from './shapes.ts';

/* ------------------------------------------------------------------ types */

export type Range = readonly [number, number] | { readonly lo: number; readonly hi: number; readonly by?: MacroLean };
export type MacroLean = 'aggression' | 'movement' | 'darkness' | '-darkness';
export interface Weighted<T> { readonly value: T; readonly w: number }

export interface Recipe {
  id: string;
  name: string;
  about: string;
  osc: {
    tables: Weighted<string>[];
    frame: Range;
    warp: Weighted<string>[];
    warpAmount: Range;
    fm: Range;
    unison: Weighted<number>[];
    detune: Range;
    osc2?: { chance: number; modulator?: boolean; tables: Weighted<string>[]; transpose: Weighted<number>[]; level: Range };
  };
  filter: {
    model: Weighted<string>[];
    cutoff?: Range;
    resonance?: Range;
    drive?: Range;
    keytrack?: Range;
    combStyle?: Weighted<number>[];
    formantX?: Range;
    formantY?: Range;
    formantResonance?: Range;
    formantTranspose?: Range;
  };
  wobble: {
    rates: Weighted<string>[];
    shapes: Weighted<string>[];
    cutoff?: Range;
    wtpos?: Range;
    fm?: Range;
    warp?: Range;
    vowel?: Range;
    gate?: Range;
    smooth: Range;
  };
  grit: {
    drive: Weighted<string>[];
    amount: Range;
    fold?: { chance: number; drive: Range; mix: Range };
    crush?: { chance: number; bits: Range };
    ott: Range;
  };
  sub: { level: Range; octave: Weighted<number>[]; drive: Range };
  space: { delay: number; reverb: number };
}

export interface Macros { aggression: number; movement: number; darkness: number; rate: number }
export const DEFAULT_MACROS: Macros = { aggression: 0.5, movement: 0.6, darkness: 0.4, rate: 0.5 };

export const SECTIONS = ['osc', 'wobble', 'filter', 'grit', 'sub'] as const;
export type Section = (typeof SECTIONS)[number];
export type Locks = Partial<Record<Section, boolean>>;

/** Where the oscillators come from. */
export type Source =
  | { kind: 'recipe' }
  | { kind: 'current' }
  | { kind: 'basic'; wave: 'saw' | 'square' | 'pulse' | 'sine-fm' }
  | { kind: 'audio'; name: string; table: string };

export interface RiddimRequest {
  /** One style id, or two to blend. */
  styles: string[];
  /** 0..1: how much of the second style (0.5 when absent). */
  blend?: number;
  macros?: Partial<Macros>;
  locks?: Locks;
  seed: number;
  source?: Source;
}

export interface RiddimSound {
  name: string;
  about: string;
  seed: number;
  styles: string[];
  /** The patch as .vital JSON text. */
  patch: string;
}

type Settings = Record<string, unknown>;
type Patch = Record<string, unknown> & { settings: Settings };

/* --------------------------------------------------------------- recipes */

export const RECIPES: readonly Recipe[] = (recipeFile as unknown as { recipes: Recipe[] }).recipes;
export const STYLE_IDS = RECIPES.map((r) => r.id);
export const recipeById = (id: string): Recipe | undefined => RECIPES.find((r) => r.id === id);

/**
 * The wobble_tempo index of each rate label (strings::kWobbleTempoNames);
 * index 0 defers to wobble_rate and is never chosen here.
 */
export const TEMPO_LABELS = ['Rate', '1/1', '1/2D', '1/2', '1/4D', '1/2T', '1/4', '1/8D', '1/4T', '1/8', '1/16D',
  '1/8T', '1/16', '1/16T', '1/32'] as const;

const TABLES_OK = new Set(['Basic', 'Growl', 'Vowel', 'Croak', 'Fold', 'Sync', 'FM', 'Pulse', 'Steps', 'Wub', 'Yoi',
  'Screech', 'Hollow', 'PD', 'Comb', 'Metal', 'Tear', 'Harmonic', 'Sine']);
const WARPS: Readonly<Record<string, number>> = { none: 0, sync: 1, formant: 2, bend: 4, squeeze: 5, pulse: 6 };
const FILTERS: Readonly<Record<string, number>> = { analog: 0, dirty: 1, ladder: 2, digital: 3, diode: 4, formant: 5, comb: 6 };
const DRIVES: Readonly<Record<string, number>> = { soft: 0, hard: 1, 'linear fold': 2, 'sine fold': 3, downsample: 5 };

/** Every problem with a recipe, as text; empty when it is usable. */
export function validateRecipe(value: unknown): string[] {
  const errors: string[] = [];
  const r = value as Partial<Recipe> | null;
  if (!r || typeof r !== 'object') return ['not an object'];
  const range = (v: unknown, where: string): void => {
    const ok = Array.isArray(v)
      ? v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) && v[0] <= v[1]
      : !!v && typeof v === 'object' && typeof (v as { lo: unknown }).lo === 'number' &&
        typeof (v as { hi: unknown }).hi === 'number' && (v as { lo: number }).lo <= (v as { hi: number }).hi &&
        ['aggression', 'movement', 'darkness', '-darkness', undefined].includes((v as { by?: string }).by);
    if (!ok) errors.push(`${where}: not a range`);
  };
  const weighted = (v: unknown, where: string, allowed?: (x: unknown) => boolean): void => {
    if (!Array.isArray(v) || v.length === 0) { errors.push(`${where}: no choices`); return; }
    for (const c of v as Weighted<unknown>[]) {
      if (!c || typeof c.w !== 'number' || !(c.w > 0)) errors.push(`${where}: a choice without a weight`);
      else if (allowed && !allowed(c.value)) errors.push(`${where}: ${String(c.value)} is not known`);
    }
  };
  if (typeof r.id !== 'string' || !r.id) errors.push('id: missing');
  if (typeof r.name !== 'string' || !r.name) errors.push('name: missing');
  if (!r.osc || !r.filter || !r.wobble || !r.grit || !r.sub || !r.space) return [...errors, 'a section is missing'];
  weighted(r.osc.tables, 'osc.tables', (x) => TABLES_OK.has(x as string));
  range(r.osc.frame, 'osc.frame');
  weighted(r.osc.warp, 'osc.warp', (x) => (x as string) in WARPS);
  range(r.osc.warpAmount, 'osc.warpAmount');
  range(r.osc.fm, 'osc.fm');
  weighted(r.osc.unison, 'osc.unison', (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 16);
  range(r.osc.detune, 'osc.detune');
  if (r.osc.osc2) {
    weighted(r.osc.osc2.tables, 'osc.osc2.tables', (x) => TABLES_OK.has(x as string));
    weighted(r.osc.osc2.transpose, 'osc.osc2.transpose', (x) => Number.isInteger(x) && Math.abs(x as number) <= 48);
    range(r.osc.osc2.level, 'osc.osc2.level');
  }
  weighted(r.filter.model, 'filter.model', (x) => (x as string) in FILTERS);
  for (const k of ['cutoff', 'resonance', 'drive', 'keytrack', 'formantX', 'formantY', 'formantResonance', 'formantTranspose'] as const)
    if (r.filter[k] !== undefined) range(r.filter[k], `filter.${k}`);
  weighted(r.wobble.rates, 'wobble.rates', (x) => TEMPO_LABELS.indexOf(x as (typeof TEMPO_LABELS)[number]) > 0);
  weighted(r.wobble.shapes, 'wobble.shapes', (x) => (SHAPE_NAMES as readonly string[]).includes(x as string));
  for (const k of ['cutoff', 'wtpos', 'fm', 'warp', 'vowel', 'gate', 'smooth'] as const)
    if (r.wobble[k] !== undefined) range(r.wobble[k], `wobble.${k}`);
  weighted(r.grit.drive, 'grit.drive', (x) => (x as string) in DRIVES);
  range(r.grit.amount, 'grit.amount');
  range(r.grit.ott, 'grit.ott');
  range(r.sub.level, 'sub.level');
  weighted(r.sub.octave, 'sub.octave', (x) => x === 0 || x === 1 || x === 2);
  return errors;
}

/* ----------------------------------------------------------------- random */

/** mulberry32, as generate.ts: the same numbers in every browser and Node. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const num = (s: Settings, key: string, fallback = 0): number => {
  const v = s[key];
  return typeof v === 'number' ? v : fallback;
};

class Dice {
  private readonly r: () => number;
  private readonly macros: Macros;
  constructor(r: () => number, macros: Macros) {
    this.r = r;
    this.macros = macros;
  }
  next(): number { return this.r(); }
  chance(p: number): boolean { return this.r() < p; }
  /** A value in the range; a macro leans on it when the recipe says so. */
  range(range: Range | undefined, fallback = 0): number {
    if (!range) return fallback;
    const [lo, hi, by] = Array.isArray(range) ? [range[0], range[1], undefined] :
      [(range as { lo: number }).lo, (range as { hi: number }).hi, (range as { by?: MacroLean }).by];
    const roll = this.r();
    let t = roll;
    if (by) {
      const m = by === '-darkness' ? 1 - this.macros.darkness : this.macros[by];
      t = clamp(0.65 * m + 0.35 * roll, 0, 1);
    }
    return lo + (hi - lo) * t;
  }
  pick<T>(choices: readonly Weighted<T>[], bias?: (value: T) => number): T {
    const weights = choices.map((c) => c.w * (bias ? bias(c.value) : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.r() * total;
    for (let i = 0; i < choices.length; i += 1) {
      roll -= weights[i] ?? 0;
      if (roll < 0) return (choices[i] as Weighted<T>).value;
    }
    return (choices[choices.length - 1] as Weighted<T>).value;
  }
}

/* ------------------------------------------------------------ the patch */

/**
 * Vital's effect_chain_order: the effects as a permutation, encoded as
 * utils::encodeOrderToFloat does. Effect ids are constants::Effect: chorus
 * 0, compressor 1, delay 2, distortion 3, eq 4, filter fx 5, flanger 6,
 * phaser 7, reverb 8.
 */
export function encodeOrder(order: readonly number[]): number {
  let code = 0;
  for (let i = 1; i < order.length; i += 1) {
    let index = 0;
    for (let j = 0; j < i; j += 1) index += (order[i] as number) < (order[j] as number) ? 1 : 0;
    code *= i + 1;
    code += index;
  }
  return code;
}

/** utils::decodeFloatToOrder, for the tests. */
export function decodeOrder(code: number, size = 9): number[] {
  const order = Array.from({ length: size }, (_, i) => i);
  let c = Math.floor(code);
  for (let i = 0; i < size; i += 1) {
    const remaining = size - i;
    const index = remaining - 1;
    const inversions = c % remaining;
    c = Math.floor(c / remaining);
    const placement = order[index - inversions] as number;
    for (let j = index - inversions; j < index; j += 1) order[j] = order[j + 1] as number;
    order[index] = placement;
  }
  return order;
}

/** Grit first, OTT at its end, the EQ's high pass after it, then space. */
export const RIDDIM_CHAIN = [3, 5, 1, 4, 0, 6, 7, 2, 8] as const;
export const RIDDIM_CHAIN_CODE = encodeOrder(RIDDIM_CHAIN);

/** The growl's high pass, in semitones (MIDI note): 43.35 is 100 Hz. */
export const GROWL_HPF_NOTE = 43.35;
/** The volume control reads sqrt(value) - 80 dB. */
const volumeFromDb = (db: number): number => Math.pow(clamp(db + 80, 0, 86.02), 2);

const WOBBLE_DEPTHS = ['wobble_amount_cutoff', 'wobble_amount_wave_frame', 'wobble_amount_fm',
  'wobble_amount_formant', 'wobble_amount_osc_fm'] as const;

/** Which settings a section owns, for the locks. */
function sectionOf(key: string): Section | null {
  if (/^osc_[12]_level$/.test(key)) return 'wobble'; // the gate owns the levels
  if (/^osc_[123]_/.test(key)) return 'osc';
  if (key.startsWith('wobble_')) return 'wobble';
  if (/^filter_[12]_/.test(key)) return 'filter';
  if (key.startsWith('distortion_') || key.startsWith('compressor_')) return 'grit';
  if (key.startsWith('mono_sub_')) return 'sub';
  return null;
}

function cleanPatch(template: Patch | null): Patch {
  const init = initJson as unknown as { synth_version: string; settings: Settings };
  const settings: Settings = JSON.parse(JSON.stringify(init.settings)) as Settings;
  if (template) {
    // The template lends only what init.json leaves out: its sample and its
    // third table (the generator writes tables 1 and 2 itself).
    settings.sample = template.settings.sample;
    settings.wavetables = JSON.parse(JSON.stringify(template.settings.wavetables ?? [])) as unknown[];
  }
  return { synth_version: (template?.synth_version as string | undefined) ?? init.synth_version, author: 'GNARL riddim generator',
    comments: '', preset_name: '', preset_style: 'Bass', macro1: 'MACRO 1', macro2: 'MACRO 2', macro3: 'MACRO 3',
    macro4: 'MACRO 4', settings };
}

function setTable(s: Settings, osc: 0 | 1, name: string): void {
  const json = tableJson(name);
  const tables = s.wavetables as unknown[] | undefined;
  if (json && tables) tables[osc] = JSON.parse(json);
}

interface Mod { source: string; destination: string }
function addMod(s: Settings, source: string, destination: string, amount: number): void {
  const mods = s.modulations as Mod[];
  const free = mods.findIndex((m) => m.source === '' && m.destination === '');
  if (free < 0) return;
  mods[free] = { source, destination };
  s[`modulation_${free + 1}_amount`] = amount;
  s[`modulation_${free + 1}_bipolar`] = 0;
}

/* -------------------------------------------------------- one section each */

function oscSection(s: Settings, recipe: Recipe, d: Dice, source: Source, notes: string[]): string {
  const o = recipe.osc;
  let table = d.pick(o.tables);
  if (source.kind === 'basic') {
    table = { saw: 'Basic', square: 'Basic', pulse: 'Pulse', 'sine-fm': 'Sine' }[source.wave];
  }
  if (source.kind === 'audio') {
    const tables = s.wavetables as unknown[];
    tables[0] = JSON.parse(source.table);
    table = source.name;
  } else {
    setTable(s, 0, table);
  }
  let frame = d.range(o.frame);
  if (source.kind === 'basic') frame = source.wave === 'saw' ? 0 : source.wave === 'square' ? 255 : frame;
  const warp = d.pick(o.warp);
  Object.assign(s, {
    osc_1_on: 1,
    osc_1_destination: 0,
    osc_1_random_phase: 0,
    osc_1_wave_frame: clamp(frame, 0, 256),
    osc_1_distortion_type: WARPS[warp] ?? 0,
    osc_1_distortion_amount: clamp(d.range(o.warpAmount), 0, 1),
    osc_1_fm_amount: clamp(d.range(o.fm), 0, 1),
    osc_1_unison_voices: d.pick(o.unison),
    osc_1_unison_detune: clamp(d.range(o.detune), 0, 10),
  });
  if (source.kind === 'basic' && source.wave === 'pulse') {
    s.osc_1_distortion_type = WARPS.pulse;
    s.osc_1_distortion_amount = clamp(0.3 + 0.4 * d.next(), 0, 1);
  }
  notes.push(`${table}${warp !== 'none' ? ` (${warp} warp)` : ''}`);

  // Osc 2: a layer, or FM's modulator. Through filter 1, never filter 2.
  const two = o.osc2;
  const sineFm = source.kind === 'basic' && source.wave === 'sine-fm';
  if ((two && d.chance(two.chance)) || sineFm) {
    const layer = two ? d.pick(two.tables) : 'Sine';
    setTable(s, 1, layer);
    Object.assign(s, {
      osc_2_on: 1,
      osc_2_destination: 0,
      osc_2_random_phase: 0,
      osc_2_wave_frame: clamp(d.next() * 200, 0, 256),
      osc_2_transpose: two ? d.pick(two.transpose) : 12,
      osc_2_unison_voices: 1,
      osc_2_level: two ? clamp(d.range(two.level), 0, 1) : 0.2,
    });
    if (sineFm) s.osc_1_fm_amount = clamp(0.3 + 0.3 * d.next(), 0, 1);
    notes.push(two?.modulator || sineFm ? `FM from ${layer}` : `${layer} layer`);
  } else {
    s.osc_2_on = 0;
  }
  return table;
}

function filterSection(s: Settings, recipe: Recipe, d: Dice, notes: string[]): void {
  const f = recipe.filter;
  const model = d.pick(f.model);
  Object.assign(s, { filter_1_on: 1, filter_1_model: FILTERS[model] ?? 0, filter_1_blend: 0, filter_2_on: 0 });
  if (model === 'formant') {
    Object.assign(s, {
      filter_1_style: 0,
      filter_1_formant_x: clamp(d.range(f.formantX, 0.3), 0, 1),
      filter_1_formant_y: clamp(d.range(f.formantY, 0.5), 0, 1),
      filter_1_formant_resonance: clamp(d.range(f.formantResonance, 0.75), 0.3, 1),
      filter_1_formant_transpose: clamp(d.range(f.formantTranspose, 0), -12, 12),
    });
  } else {
    Object.assign(s, {
      filter_1_style: model === 'comb' ? (f.combStyle ? d.pick(f.combStyle) : 0) : 0,
      filter_1_cutoff: clamp(d.range(f.cutoff, 70), 8, 136),
      filter_1_resonance: clamp(d.range(f.resonance, 0.3), 0, 1),
      filter_1_drive: clamp(d.range(f.drive, 0), 0, 20),
      filter_1_keytrack: clamp(d.range(f.keytrack, model === 'comb' ? 1 : 0), -1, 1),
    });
  }
  notes.push(`${model} filter`);
}

function wobbleSection(s: Settings, recipe: Recipe, d: Dice, macros: Macros, notes: string[]): void {
  const w = recipe.wobble;
  // RATE leans the choice toward the faster rates (macro 1) or slower (0).
  const speed = (label: string): number => Math.log2(Math.max(1, TEMPO_LABELS.indexOf(label as (typeof TEMPO_LABELS)[number])));
  const rate = d.pick(w.rates, (label) => Math.exp((macros.rate - 0.5) * 2.5 * speed(label)));
  const shapeName = d.pick(w.shapes) as ShapeName;
  for (const key of WOBBLE_DEPTHS) s[key] = 0;
  Object.assign(s, {
    wobble_tempo: TEMPO_LABELS.indexOf(rate as (typeof TEMPO_LABELS)[number]),
    wobble_retrigger: 1,
    wobble_bipolar: 0,
    wobble_phase: 0,
    wobble_amount: 1,
    wobble_smooth_time: clamp(d.range(w.smooth, -7.5), -10, 4),
    wobble_amount_cutoff: clamp(d.range(w.cutoff), 0, 1),
    wobble_amount_wave_frame: clamp(d.range(w.wtpos), 0, 1),
    wobble_amount_osc_fm: clamp(d.range(w.fm), 0, 1),
    wobble_amount_fm: clamp(d.range(w.warp), 0, 1),
    wobble_amount_formant: clamp(d.range(w.vowel), 0, 1),
  });
  s.wobble_shape = shape(shapeName);
  // The gate: the panel's VOLUME (main.ts) - each playing oscillator's level
  // at 0 and the wobble on it, so the wobble opens and shuts the sound.
  s.osc_1_level = 0.7071;
  s.osc_2_level = num(s, 'osc_2_level', 0.7071);
  const gate = w.gate ? clamp(d.range(w.gate), 0, 1) : 0;
  if (gate > 0) {
    for (const osc of [1, 2] as const) {
      if (osc === 2 && !num(s, 'osc_2_on')) continue;
      const level = num(s, `osc_${osc}_level`, 0.7071);
      s[`osc_${osc}_level`] = level * (1 - gate);
      addMod(s, 'wobble', `osc_${osc}_level`, level * gate);
    }
  }
  notes.push(`${rate} ${shapeName} wob${gate > 0 ? ', gated' : ''}`);
}

function gritSection(s: Settings, recipe: Recipe, d: Dice, notes: string[]): void {
  const g = recipe.grit;
  const kind = d.pick(g.drive);
  Object.assign(s, {
    distortion_on: 1,
    distortion_type: DRIVES[kind] ?? 0,
    distortion_drive: clamp(d.range(g.amount), -30, 30),
    distortion_mix: 1,
    distortion_tube: 0,
    distortion_fold_on: 0,
    distortion_crush_on: 0,
    compressor_on: 1,
    compressor_enabled_bands: 0,
    compressor_mix: clamp(d.range(g.ott), 0, 1),
  });
  if (g.fold && d.chance(g.fold.chance)) {
    Object.assign(s, { distortion_fold_on: 1, distortion_fold_type: 0,
      distortion_fold_drive: clamp(d.range(g.fold.drive), 0, 30), distortion_fold_mix: clamp(d.range(g.fold.mix), 0, 1) });
    notes.push('fold');
  }
  if (g.crush && d.chance(g.crush.chance)) {
    Object.assign(s, { distortion_crush_on: 1, distortion_crush_bits: Math.round(clamp(d.range(g.crush.bits), 1, 16)),
      distortion_crush_rate: 0, distortion_crush_mode: 1 });
    notes.push('crush');
  }
  notes.push(`${kind} drive into OTT`);
}

function subSection(s: Settings, recipe: Recipe, d: Dice): void {
  Object.assign(s, {
    mono_sub_on: 1,
    mono_sub_level: clamp(d.range(recipe.sub.level), 0, 1),
    mono_sub_octave: d.pick(recipe.sub.octave),
    mono_sub_drive: clamp(d.range(recipe.sub.drive), 0, 1),
  });
}

function spaceSection(s: Settings, recipe: Recipe, d: Dice, rate: number, notes: string[]): void {
  Object.assign(s, { delay_on: 0, reverb_on: 0, chorus_on: 0, flanger_on: 0, phaser_on: 0 });
  if (d.chance(recipe.space.delay)) {
    // The echo lands on the wob's grid: Vital's delay tempo 9 is 1/8, sync 3 triplet.
    const triplet = ['1/8T', '1/4T', '1/16T', '1/2T'].includes(TEMPO_LABELS[rate] ?? '');
    Object.assign(s, { delay_on: 1, delay_style: 0, delay_sync: triplet ? 3 : 1, delay_tempo: 9, delay_steps: 1,
      delay_dry_wet: 0.12 + 0.1 * d.next(), delay_feedback: 0.25 + 0.2 * d.next(),
      delay_filter_cutoff: 70 + 20 * d.next(), delay_filter_spread: 0.6 + 0.4 * d.next() });
    notes.push('delay');
  }
  if (d.chance(recipe.space.reverb)) {
    Object.assign(s, { reverb_on: 1, reverb_dry_wet: 0.1 + 0.15 * d.next(), reverb_size: 0.4 + 0.4 * d.next(),
      reverb_decay_time: 0.5 + 1.2 * d.next(), reverb_pre_low_cutoff: 52 + 8 * d.next() });
    notes.push('reverb');
  }
}

/* ------------------------------------------------------------ hard rules */

/** Makes the patch a riddim whatever came before; returns what it changed. */
export function enforceHardRules(s: Settings): string[] {
  const fixed: string[] = [];
  const set = (key: string, value: number, why: string): void => {
    if (num(s, key, NaN) !== value) { s[key] = value; fixed.push(why); }
  };
  // The wobble: synced, on every note, and moving something.
  if (!(num(s, 'wobble_tempo') >= 1)) set('wobble_tempo', TEMPO_LABELS.indexOf('1/8'), 'wobble synced');
  set('wobble_retrigger', 1, 'wobble retriggered per note');
  if (num(s, 'wobble_amount', 1) < 0.3) set('wobble_amount', 0.3, 'wobble amount');
  const gated = ((s.modulations as Mod[] | undefined) ?? []).some((m) => m.source === 'wobble');
  const moving = WOBBLE_DEPTHS.some((k) => Math.abs(num(s, k)) >= 0.05);
  if (!gated && !moving) set('wobble_amount_cutoff', 0.4, 'wobble moves the cutoff');
  // The sub, on and mono (it always is: the sub is one mono sine), and the
  // growl high-passed above it - the EQ's low band as a high pass, after OTT.
  set('mono_sub_on', 1, 'sub on');
  if (num(s, 'mono_sub_level') < 0.3) set('mono_sub_level', 0.6, 'sub level');
  set('eq_on', 1, 'EQ on');
  set('eq_low_mode', 1, 'growl high pass');
  if (!(num(s, 'eq_low_cutoff') >= GROWL_HPF_NOTE - 3 && num(s, 'eq_low_cutoff') <= GROWL_HPF_NOTE + 8))
    set('eq_low_cutoff', GROWL_HPF_NOTE, 'growl high pass at 100 Hz');
  // The grit chain ends in OTT.
  set('compressor_on', 1, 'OTT on');
  set('effect_chain_order', RIDDIM_CHAIN_CODE, 'grit into OTT');
  return fixed;
}

/** Every hard rule the patch breaks, as text; empty when it keeps them all. */
export function checkHardRules(patchText: string): string[] {
  const s = (JSON.parse(patchText) as Patch).settings;
  const broken: string[] = [];
  if (!(num(s, 'wobble_tempo') >= 1)) broken.push('the wobble is not tempo-synced');
  if (num(s, 'wobble_retrigger') !== 1) broken.push('the wobble does not restart on each note');
  const gated = ((s.modulations as Mod[] | undefined) ?? []).some((m) => m.source === 'wobble');
  if (!gated && !WOBBLE_DEPTHS.some((k) => Math.abs(num(s, k)) >= 0.05)) broken.push('the wobble moves nothing');
  if (num(s, 'mono_sub_on') !== 1) broken.push('the sub is off');
  if (num(s, 'eq_on') !== 1 || num(s, 'eq_low_mode') !== 1) broken.push('the growl is not high-passed');
  if (num(s, 'compressor_on') !== 1) broken.push('OTT is off');
  const order = decodeOrder(num(s, 'effect_chain_order'));
  if (order.indexOf(1) < order.indexOf(3)) broken.push('OTT comes before the distortion');
  return broken;
}

/* ------------------------------------------------------------- generate */

const ADJECTIVES = ['Gnarly', 'Rusty', 'Toxic', 'Feral', 'Mutant', 'Sludge', 'Acid', 'Rabid', 'Filthy', 'Hungry',
  'Broken', 'Molten', 'Grimy', 'Heavy', 'Wonky', 'Crooked'] as const;
const NOUNS: Readonly<Record<string, string>> = {
  classic: 'Wob', triplet: 'Riddim', yoi: 'Yoi', metal: 'Grind', fm: 'Growl', square: 'Square', minimal: 'Step',
};

const macrosOf = (m?: Partial<Macros>): Macros => ({
  aggression: clamp(m?.aggression ?? DEFAULT_MACROS.aggression, 0, 1),
  movement: clamp(m?.movement ?? DEFAULT_MACROS.movement, 0, 1),
  darkness: clamp(m?.darkness ?? DEFAULT_MACROS.darkness, 0, 1),
  rate: clamp(m?.rate ?? DEFAULT_MACROS.rate, 0, 1),
});

/**
 * A riddim patch. `template` lends its sample and third table; `current` is
 * the patch the locks keep sections of (and the source 'current' keeps the
 * oscillators of). The same request always makes the same patch.
 */
export function generateRiddim(req: RiddimRequest, template: string | null, current: string | null = null): RiddimSound {
  const styles = req.styles.filter((id) => recipeById(id)).slice(0, 2);
  if (styles.length === 0) styles.push('classic');
  const a = recipeById(styles[0] as string) as Recipe;
  const b = styles[1] ? recipeById(styles[1]) : undefined;
  const macros = macrosOf(req.macros);
  const blend = clamp(req.blend ?? 0.5, 0, 1);
  const source: Source = req.source ?? { kind: 'recipe' };
  const r = random(req.seed);
  const d = new Dice(r, macros);
  // Each section takes the second style with the blend's chance.
  const of = (): Recipe => (b && r() < blend ? b : a);

  const patch = cleanPatch(template ? (JSON.parse(template) as Patch) : null);
  const s = patch.settings;
  const notes: string[] = [];
  const oscRecipe = of();
  const table = oscSection(s, oscRecipe, d, source, notes);
  filterSection(s, of(), d, notes);
  const wobbleRecipe = of();
  wobbleSection(s, wobbleRecipe, d, macros, notes);
  gritSection(s, of(), d, notes);
  subSection(s, of(), d);
  spaceSection(s, of(), d, num(s, 'wobble_tempo'), notes);
  s.volume = volumeFromDb(-6);

  // Locks, and the source 'current': those sections come from the current
  // patch as they are.
  const keep = new Set<Section>(SECTIONS.filter((k) => req.locks?.[k]));
  if (source.kind === 'current') keep.add('osc');
  if (current && keep.size > 0) {
    const cur = (JSON.parse(current) as Patch).settings;
    for (const [key, value] of Object.entries(cur)) {
      const section = sectionOf(key);
      if (section && keep.has(section)) s[key] = value;
    }
    if (keep.has('osc') && Array.isArray(cur.wavetables)) {
      const tables = s.wavetables as unknown[];
      tables[0] = cur.wavetables[0];
      tables[1] = cur.wavetables[1];
    }
    if (keep.has('wobble')) {
      s.wobble_shape = cur.wobble_shape ?? s.wobble_shape;
      // The wobble's gate routes go with it.
      const mods = s.modulations as Mod[];
      mods.forEach((m, i) => {
        if (m.source === 'wobble') { mods[i] = { source: '', destination: '' }; s[`modulation_${i + 1}_amount`] = 0; }
      });
      ((cur.modulations as Mod[] | undefined) ?? []).forEach((m, i) => {
        if (m.source === 'wobble') addMod(s, m.source, m.destination, num(cur, `modulation_${i + 1}_amount`));
      });
    }
  }
  enforceHardRules(s);

  const name = `${ADJECTIVES[Math.floor(r() * ADJECTIVES.length)] ?? 'Gnarly'} ${NOUNS[wobbleRecipe.id] ?? 'Wob'} ${req.seed % 1000}`;
  const styleText = b ? `${a.name} + ${b.name}` : a.name;
  const about = `RIDDIM GENERATOR, seed ${req.seed}: ${styleText} - ${notes.join(', ')}.`;
  patch.preset_name = name;
  patch.comments = about;
  patch.gnarl_riddim = { styles, blend, macros, seed: req.seed, table };
  return { name, about, seed: req.seed, styles, patch: JSON.stringify(patch) };
}

/** Four variations: consecutive seeds from one. */
export function variations(req: Omit<RiddimRequest, 'seed'>, firstSeed: number, template: string | null,
  current: string | null = null, count = 4): RiddimSound[] {
  return Array.from({ length: count }, (_, i) => generateRiddim({ ...req, seed: firstSeed + i }, template, current));
}

/* --------------------------------------------------------------- mutate */

/** What MUTATE may move, with its full span; never a switch, never a rule. */
const MUTABLE: readonly (readonly [string, number, number, Section])[] = [
  ['osc_1_wave_frame', 0, 256, 'osc'], ['osc_1_distortion_amount', 0, 1, 'osc'], ['osc_1_fm_amount', 0, 1, 'osc'],
  ['osc_1_unison_detune', 0, 10, 'osc'], ['osc_2_wave_frame', 0, 256, 'osc'],
  ['filter_1_cutoff', 8, 136, 'filter'], ['filter_1_resonance', 0, 1, 'filter'], ['filter_1_drive', 0, 20, 'filter'],
  ['filter_1_formant_x', 0, 1, 'filter'], ['filter_1_formant_y', 0, 1, 'filter'],
  ['wobble_amount_cutoff', 0, 1, 'wobble'], ['wobble_amount_wave_frame', 0, 1, 'wobble'],
  ['wobble_amount_osc_fm', 0, 1, 'wobble'], ['wobble_amount_fm', 0, 1, 'wobble'], ['wobble_amount_formant', 0, 1, 'wobble'],
  ['wobble_smooth_time', -10, 4, 'wobble'],
  ['distortion_drive', -30, 30, 'grit'], ['distortion_fold_drive', 0, 30, 'grit'], ['compressor_mix', 0, 1, 'grit'],
  ['mono_sub_level', 0, 1, 'sub'], ['mono_sub_drive', 0, 1, 'sub'],
];

/**
 * MUTATE: every movable setting nudged by 10-20% of its span (`amount`
 * 0.1-0.2), the rest left; locked sections untouched; the hard rules kept.
 * A depth at 0 stays 0, so a mutation never adds a route the sound had not.
 */
export function mutateRiddim(patchText: string, seed: number, amount = 0.15, locks: Locks = {}): RiddimSound {
  const patch = JSON.parse(patchText) as Patch;
  const s = patch.settings;
  const r = random(seed);
  const by = clamp(amount, 0.1, 0.2);
  for (const [key, lo, hi, section] of MUTABLE) {
    if (locks[section] || typeof s[key] !== 'number') continue;
    const v = s[key] as number;
    if (key.startsWith('wobble_amount_') && v === 0) continue;
    s[key] = clamp(v + (r() * 2 - 1) * by * (hi - lo), lo, hi);
  }
  enforceHardRules(s);
  const base = String(patch.preset_name ?? 'Riddim').replace(/ · m\d+$/, '');
  const name = `${base} · m${seed % 100}`;
  patch.preset_name = name;
  patch.comments = `${String(patch.comments ?? '')} Mutated ${Math.round(by * 100)}% (seed ${seed}).`.trim();
  const info = patch.gnarl_riddim as { styles?: string[] } | undefined;
  return { name, about: String(patch.comments), seed, styles: info?.styles ?? [], patch: JSON.stringify(patch) };
}

/* -------------------------------------------------------------- history */

/** Undo / redo over the last `limit` states (20). */
export class History<T> {
  private items: T[] = [];
  private at = -1;
  private readonly limit: number;
  constructor(limit = 20) {
    this.limit = limit;
  }
  push(item: T): void {
    this.items = this.items.slice(0, this.at + 1);
    this.items.push(item);
    while (this.items.length > this.limit) this.items.shift();
    this.at = this.items.length - 1;
  }
  get current(): T | undefined { return this.items[this.at]; }
  get canUndo(): boolean { return this.at > 0; }
  get canRedo(): boolean { return this.at < this.items.length - 1; }
  undo(): T | undefined { if (this.canUndo) this.at -= 1; return this.current; }
  redo(): T | undefined { if (this.canRedo) this.at += 1; return this.current; }
  get size(): number { return this.items.length; }
}

/* ------------------------------------------------------------ the level */

/** The level the generator aims at, peak, measured offline. */
export const RIDDIM_TARGET_DB = -6;
/** Notes it is measured at: C0, C1, C2, C3 in the renderer's naming (MIDI 12-48). */
export const RIDDIM_LEVEL_NOTES = [12, 24, 36, 48] as const;

/** The patch with its volume moved so that a measured peak (linear) lands on the target. */
export function levelRiddim(patchText: string, peak: number, targetDb = RIDDIM_TARGET_DB): string {
  if (!(peak > 1e-6) || !Number.isFinite(peak)) return patchText;
  const patch = JSON.parse(patchText) as Patch;
  const volume = num(patch.settings, 'volume', volumeFromDb(-6));
  const shift = targetDb - 20 * Math.log10(peak);
  patch.settings.volume = Math.min(7399.44, Math.pow(Math.max(0, Math.sqrt(volume) + shift), 2));
  return JSON.stringify(patch);
}
