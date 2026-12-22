/*
 * Every control on the panel, and what it drives in the engine.
 *
 * `vital` is the engine parameter the control will be bound to when this UI
 * runs inside the plugin. It is the contract with src/common/synth_parameters.cpp:
 * presets store parameters BY NAME, so these strings must match exactly.
 * `null` means the engine has nothing behind the control yet - the feature is
 * one of the Phase 2 items (docs/design/phase2-02-ui.md lists which).
 *
 * Values here are the CONTROL's own units (0..1 for a plain amount). The bridge
 * converts to the engine's range; that conversion belongs next to the binding,
 * not scattered through the widgets.
 */

export type Unit = '%' | 'st' | 'x' | 'db' | 'hz' | 'ms' | 'bits' | 'deg' | 'raw' | 'gain' | 'log2hz';

export interface Param {
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly def: number;
  readonly unit: Unit;
  /** Controls that are bipolar draw their arc from the centre. */
  readonly bipolar?: boolean;
  /** Integer steps (unison voices, bit depth). */
  readonly step?: number;
  readonly vital: string | null;
  /**
   * The engine name while filter 1 is in Vital's FORMANT model, which reads
   * its own controls instead of cutoff and resonance; null when that model
   * has nothing for the control. Absent: the same name in every model.
   */
  readonly formant?: string | null;
  /**
   * More engine names the control SENDS to, with the same host value: OTT's
   * TIME is Vital's attack and release together. Only `vital` is read back.
   */
  readonly also?: readonly string[];
}

const P = (
  id: string,
  label: string,
  def: number,
  vital: string | null,
  unit: Unit = '%',
  min = 0,
  max = 1,
  extra: Partial<Pick<Param, 'bipolar' | 'step' | 'formant' | 'also'>> = {},
): Param => ({ id, label, min, max, def, unit, vital, ...extra });

const osc = (n: 1 | 2, wt: number, warp: number, fm: number): Param[] => [
  P(`osc${n}.wtpos`, 'WT POS', wt, `osc_${n}_wave_frame`),
  P(`osc${n}.warp`, 'WARP', warp, `osc_${n}_distortion_amount`),
  // FM from the other oscillator, alongside the warp mode (docs/design/
  // phase2-08-panel-controls.md): the same law as Vital's FM warp.
  P(`osc${n}.fm`, 'FM', fm, `osc_${n}_fm_amount`),
  P(`osc${n}.unison`, 'UNISON', n === 1 ? 5 : 3, `osc_${n}_unison_voices`, 'x', 1, 16, { step: 1 }),
  P(`osc${n}.detune`, 'DETUNE', n === 1 ? 0.35 : 0.2, `osc_${n}_unison_detune`),
];

export const PARAMS: readonly Param[] = [
  P('master', 'MASTER', 0.72, 'volume', 'db'),

  ...osc(1, 0.3, 0.25, 0.35),
  ...osc(2, 0.2, 0.25, 0.2),

  // The clean mono sub (docs/design/phase2-05-mono-sub.md).
  P('sub.level', 'LEVEL', 0.71, 'mono_sub_level'),
  P('sub.drive', 'DRIVE', 0, 'mono_sub_drive'),

  // Filter 1 (docs/design/phase2-06-vowel-filter.md). In the formant model
  // CUTOFF shifts the formants, RES is their resonance, MORPH slides between
  // the vowels on X, and there is no drive. In every other model MORPH is
  // Vital's blend: low pass -> band pass -> high pass.
  P('vowel.cutoff', 'CUTOFF', 0.5, 'filter_1_cutoff', 'hz', 0, 1, { formant: 'filter_1_formant_transpose' }),
  P('vowel.res', 'RES', 0.38, 'filter_1_resonance', '%', 0, 1, { formant: 'filter_1_formant_resonance' }),
  P('vowel.morph', 'MORPH', 0.62, 'filter_1_blend', '%', 0, 1, { formant: 'filter_1_formant_x' }),
  P('vowel.drive', 'DRIVE', 0.3, 'filter_1_drive', '%', 0, 1, { formant: null }),

  P('wobble.depth', 'DEPTH', 0.7, null),
  P('wobble.smooth', 'SMOOTH', 0.18, 'wobble_smooth_time'),
  P('wobble.phase', 'PHASE', 0.0, 'wobble_phase', 'deg'),
  // The Wobble Amount macro (docs/design/riddim-01-wobble.md): scales every
  // wobble route at once, each keeping its own depth. Block rate, smoothed.
  P('wobble.amount', 'AMOUNT', 1, 'wobble_amount'),

  P('env.amp.att', 'ATT', 0.04, 'env_1_attack', 'ms'),
  P('env.amp.dec', 'DEC', 0.3, 'env_1_decay', 'ms'),
  P('env.amp.sus', 'SUS', 0.72, 'env_1_sustain'),
  P('env.amp.rel', 'REL', 0.22, 'env_1_release', 'ms'),
  P('env.filter.att', 'ATT', 0.01, 'env_2_attack', 'ms'),
  P('env.filter.dec', 'DEC', 0.45, 'env_2_decay', 'ms'),
  P('env.filter.sus', 'SUS', 0.3, 'env_2_sustain'),
  P('env.filter.rel', 'REL', 0.3, 'env_2_release', 'ms'),

  P('dist.drive', 'DRIVE', 0.55, 'distortion_drive', 'db'),
  P('dist.mix', 'MIX', 0.8, 'distortion_mix'),
  // FOLD and CRUSH: the drive chain after DIST (docs/design/phase2-07-drive-chain.md).
  P('fold.amount', 'AMOUNT', 0.4, 'distortion_fold_drive', 'db'),
  P('fold.mix', 'MIX', 1, 'distortion_fold_mix'),
  P('crush.bits', 'BITS', 8, 'distortion_crush_bits', 'bits', 1, 16, { step: 1 }),
  P('crush.rate', 'RATE', 0, 'distortion_crush_rate'),
  P('ott.depth', 'DEPTH', 0.45, 'compressor_mix'),
  // OTT's TIME: Vital's attack and release, moved together.
  P('ott.time', 'TIME', 0.5, 'compressor_attack', '%', 0, 1, { also: ['compressor_release'] }),
  // The grit chain's OTT page (docs/design/riddim-04-grit.md), in the
  // engine's own units: IN and OUT in dB around the whole multiband, the
  // crossovers as log2 Hz, and per band DOWN (Vital's upper ratio: downward
  // compression above the upper threshold), UP (the lower ratio: upward
  // compression below the lower threshold; negative expands) and GAIN.
  P('ott.in', 'IN', 0, 'compressor_input_gain', 'gain', -30, 30, { bipolar: true }),
  P('ott.out', 'OUT', 0, 'compressor_output_gain', 'gain', -30, 30, { bipolar: true }),
  P('ott.lowx', 'LOW X', Math.log2(120), 'compressor_low_cutoff', 'log2hz', Math.log2(40), Math.log2(800)),
  P('ott.highx', 'HIGH X', Math.log2(2500), 'compressor_high_cutoff', 'log2hz', Math.log2(1000), Math.log2(12000)),
  ...(['low', 'band', 'high'] as const).flatMap((band) => [
    P(`ott.${band}.down`, 'DOWN', { low: 0.9, band: 0.857, high: 1 }[band], `compressor_${band}_upper_ratio`),
    P(`ott.${band}.up`, 'UP', 0.8, `compressor_${band}_lower_ratio`, '%', -1, 1, { bipolar: true }),
    P(`ott.${band}.gain`, 'GAIN', { low: 16.3, band: 11.7, high: 16.3 }[band], `compressor_${band}_gain`, 'gain', -30, 30, {
      bipolar: true,
    }),
  ]),

  // Vital's other effects, bound as they are (docs/design/phase2-10-fx.md).
  // Knobs send the host's 0..1, so a default here is only the page's
  // preview: in the plugin and the phone the engine's own value shows.
  P('chorus.depth', 'DEPTH', 0.5, 'chorus_mod_depth'),
  P('chorus.feedback', 'FEEDBK', 0.71, 'chorus_feedback', '%', 0, 1, { bipolar: true }),
  P('chorus.mix', 'MIX', 0.5, 'chorus_dry_wet'),
  P('flanger.depth', 'DEPTH', 0.5, 'flanger_mod_depth'),
  P('flanger.feedback', 'FEEDBK', 0.75, 'flanger_feedback', '%', 0, 1, { bipolar: true }),
  P('flanger.mix', 'MIX', 1, 'flanger_dry_wet'),
  P('phaser.feedback', 'FEEDBK', 0.5, 'phaser_feedback'),
  P('phaser.center', 'CENTER', 0.56, 'phaser_center'),
  P('phaser.mix', 'MIX', 1, 'phaser_dry_wet'),
  P('eq.low', 'LOW', 0.5, 'eq_low_gain', '%', 0, 1, { bipolar: true }),
  P('eq.mid', 'MID', 0.5, 'eq_band_gain', '%', 0, 1, { bipolar: true }),
  P('eq.freq', 'FREQ', 0.56, 'eq_band_cutoff'),
  P('eq.high', 'HIGH', 0.5, 'eq_high_gain', '%', 0, 1, { bipolar: true }),
  P('delay.feedback', 'FEEDBK', 0.75, 'delay_feedback', '%', 0, 1, { bipolar: true }),
  // The delay line's LED (docs/design/phase2-11-ddl.md): STEPS of the step
  // length, or a free time in ms. delay.ms is bridged by hand (bridge.ts),
  // since the engine stores a frequency, 2^x Hz, and both taps take it.
  P('delay.steps', 'STEPS', 1, 'delay_steps', 'x', 1, 16, { step: 1 }),
  P('delay.ms', 'MS', 250, null, 'raw', 2, 4000, { step: 1 }),
  P('delay.mix', 'MIX', 0.33, 'delay_dry_wet'),
  P('reverb.size', 'SIZE', 0.5, 'reverb_size'),
  P('reverb.decay', 'DECAY', 0.5, 'reverb_decay_time'),
  P('reverb.mix', 'MIX', 0.25, 'reverb_dry_wet'),

  // The performance wheels, beside the keys. Vital's own controls: a MIDI
  // controller's wheels and these move the same parameters.
  P('pitch', 'PITCH', 0, 'pitch_wheel', 'raw', -1, 1, { bipolar: true }),
  P('modwheel', 'MOD', 0, 'mod_wheel'),
];

export const PARAM_BY_ID: ReadonlyMap<string, Param> = new Map(PARAMS.map((p) => [p.id, p]));

/**
 * The wobble's rates as the panel lays them out: straight, then triplets,
 * then dotted. `tempo` is the wobble_tempo index (synth_strings.h
 * kWobbleTempoNames, 0 = "Rate"); `cycles` is cycles per beat; `sync` and
 * `lfo` are the same rate as LFO 1's lfo_1_sync (1 tempo, 2 dotted, 3
 * triplet) and lfo_1_tempo (kSyncedFrequencyNames: 6 = 1/1 .. 11 = 1/32).
 */
export const WOBBLE_RATES = [
  { label: '1/1', tempo: 1, cycles: 1 / 4, sync: 1, lfo: 6 },
  { label: '1/2', tempo: 3, cycles: 1 / 2, sync: 1, lfo: 7 },
  { label: '1/4', tempo: 6, cycles: 1, sync: 1, lfo: 8 },
  { label: '1/8', tempo: 9, cycles: 2, sync: 1, lfo: 9 },
  { label: '1/16', tempo: 12, cycles: 4, sync: 1, lfo: 10 },
  { label: '1/32', tempo: 14, cycles: 8, sync: 1, lfo: 11 },
  { label: '1/2T', tempo: 5, cycles: 3 / 4, sync: 3, lfo: 7 },
  { label: '1/4T', tempo: 8, cycles: 3 / 2, sync: 3, lfo: 8 },
  { label: '1/8T', tempo: 11, cycles: 3, sync: 3, lfo: 9 },
  { label: '1/16T', tempo: 13, cycles: 6, sync: 3, lfo: 10 },
  { label: '1/2D', tempo: 2, cycles: 1 / 3, sync: 2, lfo: 7 },
  { label: '1/4D', tempo: 4, cycles: 2 / 3, sync: 2, lfo: 8 },
  { label: '1/8D', tempo: 7, cycles: 4 / 3, sync: 2, lfo: 9 },
  { label: '1/16D', tempo: 10, cycles: 8 / 3, sync: 2, lfo: 10 },
] as const;

/** wobble_rate's four (an older patch's rate), as WOBBLE_RATES indices. */
export const LEGACY_WOBBLE_RATES = [2, 3, 8, 4] as const;

/**
 * The SHAPE row: SINE and SOFT SQR are the engine's own (initSin, a smoothed
 * initSquare), the rest the shape library, and DRAW the page's steps.
 */
export const WOBBLE_SHAPES = [
  { label: 'SINE', library: null },
  { label: 'SOFT SQR', library: null },
  { label: 'TRI', library: 'triangle' },
  { label: 'SQUARE', library: 'square' },
  { label: 'STEP 4', library: 'stepped 4' },
  { label: 'STEP 8', library: 'stepped 8' },
  { label: 'STEP 16', library: 'stepped 16' },
  { label: 'RAMP', library: 'ramp down' },
  { label: 'YOI', library: 'yoi' },
  { label: 'BOUNCE', library: 'half-sine bounce' },
  { label: 'DRAW', library: null },
] as const;
export const DRAW_SHAPE = WOBBLE_SHAPES.length - 1;

/** Choice controls (button rows). `vital` as above; values are option indices. */
export interface Choice {
  readonly id: string;
  readonly options: readonly string[];
  readonly def: number;
  readonly vital: string | null;
  /** The engine value each option sets; null for an option the engine lacks. */
  readonly values?: readonly (number | null)[];
  /** The engine's minimum, when the parameter's index does not start at 0 (delay_tempo). */
  readonly min?: number;
  /**
   * An option that is a GNARL switch rather than a value of `vital`: on, it
   * overrides the type (osc FOLD, DIST TUBE). Choosing any other option turns
   * it off and sets the type.
   */
  readonly flag?: { readonly name: string; readonly option: number };
}

export const CHOICES: readonly Choice[] = [
  // FORMANT / SYNC / BEND are Vital's warp modes 2 / 1 / 4. FOLD is not one.
  { id: 'osc1.mode', options: ['FORMANT', 'SYNC', 'BEND', 'FOLD'], def: 0, vital: 'osc_1_distortion_type',
    values: [2, 1, 4, null], flag: { name: 'osc_1_fold', option: 3 } },
  { id: 'osc2.mode', options: ['FORMANT', 'SYNC', 'BEND', 'FOLD'], def: 1, vital: 'osc_2_distortion_type',
    values: [2, 1, 4, null], flag: { name: 'osc_2_fold', option: 3 } },
  { id: 'sub.mono', options: ['MONO'], def: 1, vital: null },
  // A one-button toggle: off is mono_sub_octave 0, on is 1 (-1 octave).
  // The engine's -2 octaves lights neither.
  { id: 'sub.oct', options: ['-1 OCT'], def: 1, vital: 'mono_sub_octave', values: [0, 1] },
  { id: 'vowel.vowel', options: ['A', 'E', 'I', 'O', 'U'], def: 3, vital: null },
  // The wobble's rate: wobble_tempo's full list (docs/design/riddim-01-wobble.md),
  // laid out straight / triplet / dotted. An older patch leaves wobble_tempo
  // at 0 and plays wobble_rate; the bridge lights its button (bridge.ts).
  { id: 'wobble.rate', options: WOBBLE_RATES.map((r) => r.label), def: 3, vital: 'wobble_tempo',
    values: WOBBLE_RATES.map((r) => r.tempo) },
  // NOTE restarts the wobble on every note, at PHASE; GRID locks it to the host's bar.
  { id: 'wobble.retrigger', options: ['NOTE', 'GRID'], def: 0, vital: 'wobble_retrigger', values: [1, 0] },
  // The rate a note gets with the mod wheel at or above half as it starts.
  { id: 'wobble.wheel', options: ['OFF', ...WOBBLE_RATES.map((r) => r.label)], def: 0, vital: 'wobble_wheel_tempo',
    values: [0, ...WOBBLE_RATES.map((r) => r.tempo)] },
  // The shape library (ui/src/riddim/shapes.ts) and DRAW, the page's own.
  { id: 'wobble.shape', options: WOBBLE_SHAPES.map((s) => s.label), def: 1, vital: null },
  { id: 'env.page', options: ['AMP', 'FILTER'], def: 0, vital: null },
  // Vital's distortion types: 0 Soft Clip, 1 Hard Clip. No tube model yet.
  { id: 'dist.mode', options: ['TUBE', 'HARD', 'SOFT'], def: 0, vital: 'distortion_type', values: [null, 1, 0],
    flag: { name: 'distortion_tube', option: 0 } },
  // The FOLD stage's own type: Vital's sine or linear fold.
  { id: 'fold.mode', options: ['SINE', 'LINEAR'], def: 0, vital: 'distortion_fold_type', values: [0, 1] },
  { id: 'crush.mode', options: ['HARD', 'SOFT'], def: 0, vital: 'distortion_crush_mode', values: [0, 1] },
  // compressor_enabled_bands: 0 Multiband (three bands); 1 "Low Band", which
  // splits at the low crossover into two compressed bands - lows and the rest.
  { id: 'ott.mode', options: ['3-BAND', '2-BAND'], def: 0, vital: 'compressor_enabled_bands', values: [0, 1] },
  // The grit chain's order: GRIT runs the OTT straight after the drive chain
  // (compressor_after_distortion); FREE keeps the patch's effect order.
  { id: 'ott.order', options: ['GRIT', 'FREE'], def: 0, vital: 'compressor_after_distortion', values: [1, 0] },
  // The drive and fold curves' own oversampling, on top of the engine's.
  { id: 'dist.os', options: ['1X', '2X', '4X'], def: 0, vital: 'distortion_oversampling', values: [0, 1, 2] },
  // Tempo-synced rates, Vital's kSyncedFrequencyNames: 3 = 8/1 (one sweep
  // in eight bars), 4 = 4/1, 6 = 1/1, 8 = 1/4, 9 = 1/8, 10 = 1/16. The first
  // option is the init patch's rate. A value with no button lights none.
  { id: 'flanger.rate', options: ['4/1', '1/1', '1/4', '1/8'], def: 0, vital: 'flanger_tempo', values: [4, 6, 8, 9] },
  { id: 'phaser.rate', options: ['8/1', '1/1', '1/4', '1/8'], def: 0, vital: 'phaser_tempo', values: [3, 6, 8, 9] },
  // The delay line's UNIT and STEP LENGTH, bridged by hand onto Vital's
  // delay_sync and delay_tempo (bridge.ts): MS is the free time, 1/16 is
  // tempo-synced 1/16, 1/8T is 1/8 in triplet mode, and 1/8 is
  // the init patch's delay.
  { id: 'delay.unit', options: ['STEPS', 'MS'], def: 0, vital: null },
  // 1/4 and 1/2 (2026-10-04, the producer's ask) come after the first three,
  // so a saved PRESET button's index still names the same length.
  { id: 'delay.length', options: ['1/16', '1/8T', '1/8', '1/4', '1/2'], def: 2, vital: null },
  // Vital's delay styles 0 Mono, 1 Stereo, 2 Ping Pong.
  { id: 'delay.style', options: ['MONO', 'STEREO', 'PING'], def: 0, vital: 'delay_style', values: [0, 1, 2] },
];

/** Wobble destinations are independent toggles, one engine depth each. */
export const WOBBLE_DESTINATIONS = [
  { id: 'wobble.to.wtpos', label: 'WT POS', vital: 'wobble_amount_wave_frame', def: true },
  { id: 'wobble.to.cutoff', label: 'CUTOFF', vital: 'wobble_amount_cutoff', def: true },
  // The FM knob's depth. (wobble_amount_fm is osc 1's WARP, as presets saved it.)
  { id: 'wobble.to.fm', label: 'FM', vital: 'wobble_amount_osc_fm', def: true },
  { id: 'wobble.to.vowel', label: 'VOWEL', vital: 'wobble_amount_formant', def: false },
] as const;

/** Section switches (the dot in a panel's header) and the engine's on/off. */
export const POWER: Readonly<Record<string, string | null>> = {
  'osc1.on': 'osc_1_on',
  'osc2.on': 'osc_2_on',
  'vowel.on': 'filter_1_on',
  'dist.on': 'distortion_on',
  'ott.on': 'compressor_on',
  'sub.on': 'mono_sub_on',
  'fold.on': 'distortion_fold_on',
  'crush.on': 'distortion_crush_on',
  'chorus.on': 'chorus_on',
  'flanger.on': 'flanger_on',
  'phaser.on': 'phaser_on',
  'eq.on': 'eq_on',
  'delay.on': 'delay_on',
  'reverb.on': 'reverb_on',
  'wobble.on': null,
};

export const FX_SLOTS = ['dist', 'fold', 'crush', 'ott', 'chorus', 'flanger', 'phaser', 'eq', 'delay', 'reverb'] as const;

// The matrix's sources and destinations, and the engine names behind them
// (Vital's modulation sources; any modulatable parameter as a destination).
export const MOD_SOURCES = ['WOBBLE', 'ENV 2', 'LFO 1', 'MACRO 1', 'VELOCITY'] as const;
export const MOD_SOURCE_NAMES = ['wobble', 'env_2', 'lfo_1', 'macro_control_1', 'velocity'] as const;
export const MOD_DESTINATIONS = [
  'OSC1 WT POS',
  'OSC2 WT POS',
  'FILTER CUTOFF',
  'VOWEL MORPH',
  'OSC1 WARP',
  'SUB LEVEL',
  'FOLD AMOUNT',
  // A level is a tremolo: the wobble or an LFO here chops the oscillator.
  'OSC1 LEVEL',
  'OSC2 LEVEL',
] as const;
export const MOD_DESTINATION_NAMES = [
  'osc_1_wave_frame',
  'osc_2_wave_frame',
  'filter_1_cutoff',
  'filter_1_formant_x',
  'osc_1_distortion_amount',
  'mono_sub_level',
  'distortion_fold_drive',
  'osc_1_level',
  'osc_2_level',
] as const;

export const PRESET_NAMES = [
  'Init — Riddim Wub',
  'Triplet Growl',
  'Formant Yoy',
  'Tearout Saw',
  'Metal Screech',
  'Sub Wobble',
  'Vowel Chop',
  'Foldback Bass',
  'Crushed Reese',
  'Neuro Riddim',
] as const;

/** A value as the readout under a knob shows it. */
export function formatValue(p: Param, v: number): string {
  switch (p.unit) {
    case 'x':
      return `${Math.round(v)}`;
    case 'bits':
      return `${Math.round(v)} bit`;
    case 'deg':
      return `${Math.round(v * 360)}°`;
    case 'hz': {
      // Displayed on the same 8 Hz .. 20 kHz log skew the engine's cutoff uses.
      const hz = 8 * Math.pow(20000 / 8, v);
      return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${hz.toFixed(0)} Hz`;
    }
    case 'ms': {
      // Time controls are skewed so the short end, where riddim lives, gets
      // most of the travel: v^3 over 0..8 s.
      const ms = Math.pow(v, 3) * 8000;
      return ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;
    }
    case 'gain':
      return `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
    case 'log2hz': {
      const hz = Math.pow(2, v);
      return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${hz.toFixed(0)} Hz`;
    }
    case 'db': {
      const db = v <= 0.0001 ? -Infinity : 40 * Math.log10(v / 0.72);
      return Number.isFinite(db) ? `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB` : '-inf';
    }
    default:
      return `${Math.round(v * 100)} %`;
  }
}
