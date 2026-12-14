/*
 * The AI button's sounds since 2026-12 (docs/design/riddim-03-timbre.md):
 * new sounds like the one that is open, made by changing only what the
 * sound is MADE of - the wavetables and where they play, the warp and the
 * FM knob, the filter, the unison - and never how it MOVES. The producer's
 * words: "without changing the wobble rhythm, just changing the wavetables,
 * FM, filters".
 *
 * Kept exactly as the open patch has them: the wobble (rate, rhythm, shape,
 * retrigger, smooth and every depth), every LFO and envelope, every
 * modulation route and amount, every effect and its settings. Off in every
 * result: the mono sub, and osc 3 when it is a sub an octave or more down -
 * the producer makes the sub separately. The low end is left alone (no
 * high-pass), at the producer's word.
 *
 * Each sound is then judged on the engine (pickTimbres): it must still move
 * (a wob, measured) and still sound like the producer's references
 * (references.json: the timbre of Vinny Bass 3, 3 Crazy and 4 crazy bass,
 * as numbers only). A seed always makes the same patch.
 */

import { TABLE_NAMES, tableJson } from '../wavetables.ts';
import referenceFile from './references.json' with { type: 'json' };

export interface TimbreSound {
  name: string;
  about: string;
  seed: number;
  /** The patch as .vital JSON text. */
  patch: string;
}

/** What the engine measured of a sound (match-core.js timbre). */
export interface Judged {
  profile: number[];
  movement: number;
  /** The loudest sample, held, at the level notes. */
  peak: number;
}

type Settings = Record<string, unknown>;
type Patch = Record<string, unknown> & { settings: Settings };

/** mulberry32, as generate.ts: the same in every browser and in Node. */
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

const num = (s: Settings, key: string, fallback = 0): number => {
  const v = s[key];
  return typeof v === 'number' ? v : fallback;
};
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/*
 * The tables a growl may take: all eighteen of GNARL's but Basic and Sine,
 * which have no growl in them (wavetables.ts).
 */
export const GROWL_TABLES = TABLE_NAMES.filter((t) => t !== 'Basic' && t !== 'Sine');
/** Oscillator warps (Vital's kPhaseDistortionNames): none, sync, formant, bend, squeeze. */
const WARPS = [
  { type: 0, label: 'no warp' }, { type: 1, label: 'sync warp' }, { type: 2, label: 'formant warp' },
  { type: 4, label: 'bend warp' }, { type: 5, label: 'squeeze warp' },
] as const;
/*
 * Filter models (Vital's filter_1_model) and where each sits: a low pass
 * high enough to keep the growl (60-115 semitones, about 260 Hz - 5 kHz),
 * the formant's vowel anywhere, the comb key-tracked.
 */
const FILTERS = [
  { model: 0, label: 'analog filter' }, { model: 4, label: 'diode filter' }, { model: 2, label: 'ladder filter' },
  { model: 5, label: 'vowel filter' }, { model: 6, label: 'comb filter' },
] as const;

const NOUNS: Readonly<Record<string, string>> = {
  Growl: 'Growl', Vowel: 'Talk', Croak: 'Croak', Fold: 'Fold', Sync: 'Rip', FM: 'Zap', Pulse: 'Buzz', Steps: 'Bit',
  Wub: 'Wub', Yoi: 'Yoi', Screech: 'Screech', Hollow: 'Bark', PD: 'Zap', Comb: 'Squelch', Metal: 'Grind',
  Tear: 'Tear', Harmonic: 'Swell',
};
const ADJECTIVES = ['Gnarly', 'Wet', 'Rusty', 'Toxic', 'Swamp', 'Feral', 'Mutant', 'Sludge', 'Acid', 'Rabid',
  'Filthy', 'Hungry', 'Broken', 'Molten', 'Sick', 'Grimy'] as const;

/** Every setting this generator may write: the test checks nothing else changes. */
export function isTimbreKey(key: string): boolean {
  return /^osc_[12]_(wave_frame|distortion_type|distortion_amount|fm_amount|unison_detune|unison_voices|destination)$/.test(key) ||
    /^filter_1_(on|model|style|cutoff|resonance|drive|keytrack|mix|formant_x|formant_y)$/.test(key) ||
    key === 'mono_sub_on' || key === 'osc_3_on' || key === 'wavetables';
}

/**
 * A new sound from `parentText`: its timbre moved by `strength` (0.25 a small
 * step, 1 a big one), its movement untouched.
 */
export function varyTimbre(parentText: string, seed: number, strength: number, origin: string): TimbreSound {
  const r = random(seed);
  const st = clamp(strength, 0.1, 1);
  const chance = (p: number): boolean => r() < p * st;
  const choose = <T>(items: readonly T[]): T => items[Math.floor(r() * items.length)] ?? (items[0] as T);
  const patch = JSON.parse(parentText) as Patch;
  const s = patch.settings;
  const changes: string[] = [];
  const tables = Array.isArray(s.wavetables) ? (s.wavetables as { name?: string }[]) : [];

  // The tables. Osc 1 always gets something: a new table (most of the time
  // on a big step) or a new place in its own.
  let tableName = tables[0]?.name ?? '';
  for (const n of [1, 2] as const) {
    if (n === 2 && !num(s, 'osc_2_on')) continue;
    const current = tables[n - 1]?.name ?? '';
    if (chance(n === 1 ? 0.85 : 0.6)) {
      const next = choose(GROWL_TABLES.filter((t) => t !== current));
      const json = tableJson(next);
      if (json) {
        tables[n - 1] = JSON.parse(json) as { name?: string };
        s[`osc_${n}_wave_frame`] = Math.round(r() * 256);
        changes.push(`osc ${n} on ${next}`);
        if (n === 1) tableName = next;
        continue;
      }
    }
    s[`osc_${n}_wave_frame`] = clamp(num(s, `osc_${n}_wave_frame`) + (r() * 2 - 1) * 80 * st, 0, 256);
  }

  // The warp: another kind now and then, its amount either side. (An LFO
  // or the wobble that moves the amount keeps moving it.)
  if (chance(0.45)) {
    const warp = choose(WARPS.filter((w) => w.type !== num(s, 'osc_1_distortion_type')));
    s.osc_1_distortion_type = warp.type;
    changes.push(warp.label);
  }
  s.osc_1_distortion_amount = clamp(num(s, 'osc_1_distortion_amount', 0.5) + (r() * 2 - 1) * 0.3 * st, 0, 1);

  // FM: GNARL's FM knob (Vital's FM warp law, phase2-08), on or moved.
  const fm = num(s, 'osc_1_fm_amount');
  if (fm > 0) {
    s.osc_1_fm_amount = clamp(fm + (r() * 2 - 1) * 0.2 * st, 0, 0.8);
  } else if (chance(0.4)) {
    s.osc_1_fm_amount = 0.1 + 0.4 * r();
    changes.push('FM knob');
  }

  // The filter: moved where it is on; switched on now and then.
  const filterOn = num(s, 'filter_1_on') > 0;
  if (filterOn && !chance(0.2)) {
    s.filter_1_cutoff = clamp(num(s, 'filter_1_cutoff', 80) + (r() * 2 - 1) * 18 * st, 40, 130);
    s.filter_1_resonance = clamp(num(s, 'filter_1_resonance', 0.3) + (r() * 2 - 1) * 0.2 * st, 0, 0.85);
    s.filter_1_drive = clamp(num(s, 'filter_1_drive') + (r() * 2 - 1) * 4 * st, 0, 16);
    s.filter_1_formant_x = clamp(num(s, 'filter_1_formant_x', 0.5) + (r() * 2 - 1) * 0.25 * st, 0, 1);
    s.filter_1_formant_y = clamp(num(s, 'filter_1_formant_y', 0.5) + (r() * 2 - 1) * 0.25 * st, 0, 1);
  } else if (filterOn || chance(0.45)) {
    const f = choose(FILTERS);
    Object.assign(s, {
      filter_1_on: 1, filter_1_model: f.model, filter_1_style: 0, filter_1_mix: 1,
      filter_1_resonance: 0.1 + 0.45 * r(), filter_1_drive: 8 * r(),
      filter_1_formant_x: r(), filter_1_formant_y: r(),
    });
    // A low pass high enough to keep the growl; the comb key-tracked.
    if (f.model === 6) Object.assign(s, { filter_1_cutoff: 40 + 40 * r(), filter_1_keytrack: 1 });
    else Object.assign(s, { filter_1_cutoff: 75 + 40 * r(), filter_1_keytrack: 0 });
    // The growl must pass through it: osc 1 to filter 1 (0) or both (2).
    const dest = num(s, 'osc_1_destination');
    if (dest !== 0 && dest !== 2) s.osc_1_destination = 0;
    changes.push(f.label);
  }

  // The unison: a little wider or narrower; now and then more voices.
  const voices = num(s, 'osc_1_unison_voices', 1);
  if (voices > 1) {
    s.osc_1_unison_detune = clamp(num(s, 'osc_1_unison_detune', 3) + (r() * 2 - 1) * 1.5 * st, 1, 6);
  } else if (chance(0.25)) {
    s.osc_1_unison_voices = 3 + Math.floor(r() * 3);
    s.osc_1_unison_detune = 2 + 2.5 * r();
    changes.push('unison');
  }

  // No sub: the producer makes it separately.
  s.mono_sub_on = 0;
  if (num(s, 'osc_3_on') && num(s, 'osc_3_transpose') <= -12) s.osc_3_on = 0;

  const name = `${choose(ADJECTIVES)} ${NOUNS[tableName] ?? 'Wob'} ${seed % 1000}`;
  const about = `Generated (seed ${seed}) ${origin}` + (changes.length ? `, with ${changes.join(', ')}` : '') +
    '. Same wobble, LFOs and effects.';
  patch.preset_name = name;
  patch.comments = about;
  patch.author = 'GNARL generator';
  return { name, about, seed, patch: JSON.stringify(patch) };
}

/* ------------------------------------------------------------- judging */

export interface Reference { name: string; profile: number[]; movement: number }
export const REFERENCES: readonly Reference[] = (referenceFile as unknown as { references: Reference[] }).references;
/** The note and length every judgement renders: the producer's D#3 in FL, held. */
export const JUDGE_MIDI = 39;
export const JUDGE_SECONDS = 1.8;

/*
 * The limits, measured (docs/design/riddim-03-timbre.md):
 *   - MOVEMENT: a sound must keep at least MIN_MOVEMENT_RATIO of its parent's
 *     movement, and never less than MIN_MOVEMENT absolute. The references
 *     move 0.46-0.83; Riddim Sub, a held sub, 0.28 (its attack and slow
 *     swell).
 *   - LIKENESS: its timbre within MAX_REFERENCE_DB of the nearest reference.
 *     The three are 5.6-14.1 dB apart; GNARL's wob presets sit 3.6-9.8 dB from the
 *     nearest; Riddim Sub, a held sub, 18.9. So it keeps a growl a growl.
 */
export const MIN_MOVEMENT_RATIO = 0.6;
export const MIN_MOVEMENT = 0.3;
export const MAX_REFERENCE_DB = 11;

export function nearestReference(profile: readonly number[]): { name: string; db: number } {
  let best = { name: '', db: Infinity };
  for (const ref of REFERENCES) {
    let sum = 0;
    for (let m = 0; m < ref.profile.length; m += 1) sum += Math.abs((profile[m] ?? 0) - (ref.profile[m] ?? 0));
    const db = sum / ref.profile.length;
    if (db < best.db) best = { name: ref.name, db };
  }
  return best;
}

export interface Verdict { ok: boolean; movementRatio: number; referenceDb: number; why: string }

/** Whether a sound passes: it still moves, and still sounds like the references. */
export function verdict(sound: Judged, parent: Judged): Verdict {
  const ratio = parent.movement > 1e-6 ? sound.movement / parent.movement : 1;
  const ref = nearestReference(sound.profile);
  const enough = Math.min(MIN_MOVEMENT, parent.movement * MIN_MOVEMENT_RATIO);
  if (!(sound.peak > 1e-4) || !Number.isFinite(sound.peak)) return { ok: false, movementRatio: ratio, referenceDb: ref.db, why: 'silent' };
  if (ratio < MIN_MOVEMENT_RATIO || sound.movement < enough) {
    return { ok: false, movementRatio: ratio, referenceDb: ref.db, why: 'moves too little' };
  }
  if (ref.db > MAX_REFERENCE_DB) return { ok: false, movementRatio: ratio, referenceDb: ref.db, why: 'unlike the references' };
  return { ok: true, movementRatio: ratio, referenceDb: ref.db, why: '' };
}

/**
 * The four to show from a batch: passing sounds first, closest to the
 * references, one per table where it can; then the best of the rest, so
 * there are always four.
 */
export function pickTimbres<T extends { sound: TimbreSound; judged: Judged }>(batch: T[], parent: Judged, count = 4): T[] {
  const table = (t: T): string =>
    (JSON.parse(t.sound.patch) as Patch).settings.wavetables instanceof Array
      ? (((JSON.parse(t.sound.patch) as Patch).settings.wavetables as { name?: string }[])[0]?.name ?? '') : '';
  const scored = batch.map((t) => ({ t, v: verdict(t.judged, parent) }))
    .sort((a, b) => Number(b.v.ok) - Number(a.v.ok) || a.v.referenceDb - b.v.referenceDb);
  const chosen: T[] = [];
  const tables = new Set<string>();
  for (const { t, v } of scored) {
    if (chosen.length === count) break;
    if (v.ok && !tables.has(table(t))) { chosen.push(t); tables.add(table(t)); }
  }
  for (const { t, v } of scored) {
    if (chosen.length === count) break;
    if (v.ok && !chosen.includes(t)) chosen.push(t);
  }
  for (const { t } of scored) {
    if (chosen.length === count) break;
    if (!chosen.includes(t)) chosen.push(t);
  }
  return chosen;
}

/** The volume moved so the measured `peak` lands on `targetDb` (the control reads sqrt(v) - 80 dB). */
export function levelTimbre(patchText: string, peak: number, targetDb = -6): string {
  if (!(peak > 1e-5) || !Number.isFinite(peak)) return patchText;
  const patch = JSON.parse(patchText) as Patch;
  const volume = num(patch.settings, 'volume', 4600);
  const shift = targetDb - 20 * Math.log10(peak);
  patch.settings.volume = Math.min(7399.44, Math.pow(Math.max(0, Math.sqrt(volume) + shift), 2));
  return JSON.stringify(patch);
}
