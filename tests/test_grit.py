#!/usr/bin/env python3
"""The grit chain: the curves' oversampling and the OTT's In/Out, crossovers
and order (docs/design/riddim-04-grit.md).

    python3 tests/test_grit.py [path/to/gnarl-render]

Every check renders and measures; exit status is the number of failures.

1. Defaults are a straight wire: a patch saved without the six new names
   (an old patch: the OTT then keeps Vital's order) renders bit-identically
   to the same patch holding them at 1x, 0 dB, 120 Hz, 2500 Hz and order off.
   This is the check that old patches are unchanged; the design doc records
   the stronger one made when this landed, every committed preset against
   the previous build's renderer.
2. ORDER: compressor_after_distortion on renders bit-identically to order
   off with an effect_chain_order that puts the compressor straight after
   the distortion - and differently from Vital's order (compressor first),
   so the switch is not a no-op.
3. Crossovers: with the OTT's ratios at 0 it is three band gains. Low band
   alone (band and high at -30 dB) is a low-pass whose -6 dB point is the
   low crossover; high band alone is a high-pass at the high crossover.
   Measured on white noise, divided by the same noise through no OTT, at
   300 Hz and 5000 Hz: within 6%.
4. IN and OUT: at ratios 0 and band gains 0 the OTT is a wire (the
   crossovers sum flat), so IN +6 dB, OUT -9 dB and both move the level by
   exactly that, within 0.05 dB.
5. Oversampling, on a pure sine at C6 hard clipped at +24 dB with the
   engine's own oversampling off (so the curve's is the only one): the
   power between the harmonics (aliases), relative to the whole, falls by at
   least 12 dB at 2x and 22 dB at 4x (measured 15.5 and 28.0) - measured with a Blackman-Harris
   window. At C2 the oversampled curve is still the same curve: 2x differs
   from 1x by less than -25 dB.
6. TUBE oversampled keeps TUBE's 2nd harmonic (above -30 dBc).
7. Block size: everything on (4x, fold, OTT after the drive, IN/OUT,
   moved crossovers) differs between blocks of 32 and 512 by less than
   -100 dB - Vital's own drive stage differs by about -113 dB.
8. MIX below 100% at 2x and 4x does not comb. The filters delay the wet
   (3.1 samples at 2x, 4.6 at 4x) and a dry mixed in as it was notched it:
   -48 dB near 15 kHz at 2x, -27 dB near 10 kHz at 4x, with MIX at 50%.
   On quiet noise hard clip at 0 dB and LINEAR fold at 0 dB are exact
   wires, so at 1x a 50% MIX is the input itself (checked, < -100 dB);
   at 2x and 4x, for the drive stage and for FOLD, the response stays
   within 1 dB from 60 Hz to 16 kHz.
"""
import json, os, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
import wavio  # noqa: E402

RENDER = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'headless/builds/linux/build/gnarl-render')
TMP = tempfile.mkdtemp(prefix='gnarl-grit-')
FAILS = []
HARD_CLIP = 1
# Vital's constants::Effect indices.
CHORUS, COMPRESSOR, DELAY, DISTORTION, EQ, FILTER_FX, FLANGER, PHASER, REVERB = range(9)
NEW_KEYS = ['distortion_oversampling', 'compressor_input_gain', 'compressor_output_gain',
            'compressor_low_cutoff', 'compressor_high_cutoff', 'compressor_after_distortion']
# The OTT as three band gains: no compression in either direction.
NO_COMPRESSION = dict(compressor_low_upper_ratio=0, compressor_band_upper_ratio=0, compressor_high_upper_ratio=0,
                      compressor_low_lower_ratio=0, compressor_band_lower_ratio=0, compressor_high_lower_ratio=0,
                      compressor_low_gain=0, compressor_band_gain=0, compressor_high_gain=0, compressor_mix=1)
NOISE = dict(osc_1_on=0, sample_on=1, sample_destination=0)
SINE = dict(oversampling=0, osc_1_spectral_morph_type=7, osc_1_spectral_morph_amount=0)


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok:
        FAILS.append(msg)


def encode_order(order):
    """utils::encodeOrderToFloat."""
    code = 0
    for i in range(1, len(order)):
        index = sum(1 for j in range(i) if order[i] < order[j])
        code = code * (i + 1) + index
    return float(code)


def render(base, name, block=64, note='C2', drop=(), **overrides):
    d = json.loads(json.dumps(base))
    s = d['settings']
    for k in drop:
        s.pop(k)
    for k, v in overrides.items():
        if k not in s:
            raise KeyError(k)
        s[k] = float(v)
    path = os.path.join(TMP, name + '.vital')
    json.dump(d, open(path, 'w'))
    out = f'{path}.{block}.wav'
    subprocess.run([RENDER, '--headless', '-o', out, '-l', '2', '-m', note, '--bits', '32', '--block', str(block),
                    path], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    x, sr = wavio.read(out)
    return x[:, 0], sr, out


def same_file(a, b):
    return open(a, 'rb').read() == open(b, 'rb').read()


def held(x, sr):
    return x[int(0.5 * sr):int(1.5 * sr)]


def rms_db(x):
    return 10 * np.log10(np.mean(x ** 2))


def db_diff(a, b):
    n = min(len(a), len(b))
    return 20 * np.log10(max(np.sqrt(np.mean((a[:n] - b[:n]) ** 2)), 1e-300) / np.sqrt(np.mean(a[:n] ** 2)))


def power_spectrum(x):
    w = blackman_harris(len(x))
    return np.abs(np.fft.rfft(x * w)) ** 2


def blackman_harris(n):
    k = np.arange(n) / (n - 1)
    return (0.35875 - 0.48829 * np.cos(2 * np.pi * k) + 0.14128 * np.cos(4 * np.pi * k)
            - 0.01168 * np.cos(6 * np.pi * k))


def smoothed_ratio(out, ref, sr):
    """|out|^2 / |ref|^2 per frequency, averaged over 1/12-octave bands."""
    po, pr = power_spectrum(out), power_spectrum(ref)
    freqs = np.fft.rfftfreq(len(out), 1 / sr)
    centres = 2 ** np.arange(np.log2(60), np.log2(16000), 1 / 48)
    ratios = []
    for c in centres:
        band = (freqs >= c * 2 ** (-1 / 24)) & (freqs < c * 2 ** (1 / 24))
        ratios.append(10 * np.log10(po[band].sum() / pr[band].sum()))
    return centres, np.array(ratios)


def crossing(centres, ratios, level, rising):
    """The frequency where the response passes `level` dB."""
    for i in range(1, len(centres)):
        a, b = ratios[i - 1], ratios[i]
        if (a < level <= b) if rising else (a > level >= b):
            t = (level - a) / (b - a)
            return float(2 ** (np.log2(centres[i - 1]) + t * (np.log2(centres[i]) - np.log2(centres[i - 1]))))
    return float('nan')


def alias_ratio(x, sr, f0):
    """Power between the harmonics of f0 (and away from DC), over the total."""
    p = power_spectrum(x)
    freqs = np.fft.rfftfreq(len(x), 1 / sr)
    resolution = freqs[1]
    harmonic = np.zeros(len(p), dtype=bool)
    for k in range(0, int(freqs[-1] / f0) + 1):
        harmonic |= np.abs(freqs - k * f0) <= 6 * resolution
    return 10 * np.log10(p[~harmonic].sum() / p.sum())


def main():
    init = os.path.join(TMP, 'init.vital')
    subprocess.run([RENDER, '--headless', '--save', init, '-o', os.path.join(TMP, 'x.wav'), '-l', '0.1'],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = json.load(open(init))
    base['settings'].update(osc_1_random_phase=0.0, env_1_sustain=1.0)
    s = base['settings']
    check(all(k in s for k in NEW_KEYS), 'the six grit parameters are saved')
    check(s['compressor_after_distortion'] == 1.0, 'a new patch runs the OTT after the drive chain')

    grit = dict(distortion_on=1, distortion_type=HARD_CLIP, distortion_drive=12, compressor_on=1)

    # 1. Defaults are a straight wire; an old patch keeps its order.
    _, _, old = render(base, 'old', drop=NEW_KEYS, **grit)
    _, _, new = render(base, 'defaults', compressor_after_distortion=0, **grit)
    check(same_file(old, new), 'a patch without the grit names = the same patch with them at defaults, order off')

    # 2. ORDER.
    vital_order = list(range(9))
    grit_order = [CHORUS, DELAY, DISTORTION, COMPRESSOR, EQ, FILTER_FX, FLANGER, PHASER, REVERB]
    after, _, after_path = render(base, 'after', compressor_after_distortion=1,
                                  effect_chain_order=encode_order(vital_order), **grit)
    _, _, moved_path = render(base, 'moved', compressor_after_distortion=0,
                              effect_chain_order=encode_order(grit_order), **grit)
    before, _, _ = render(base, 'before', compressor_after_distortion=0,
                          effect_chain_order=encode_order(vital_order), **grit)
    check(same_file(after_path, moved_path), 'ORDER on = the compressor moved straight after the distortion')
    d = db_diff(after, before)
    check(d > -20, f'ORDER on differs from Vital\'s order (compressor first): {d:.1f} dB')

    # 3. Crossovers.
    ott = dict(compressor_on=1, compressor_after_distortion=1, **NO_COMPRESSION, **NOISE)
    ref, sr, _ = render(base, 'noise', **NOISE)
    low, _, _ = render(base, 'lowband', compressor_low_cutoff=np.log2(300), compressor_band_gain=-30,
                       compressor_high_gain=-30, **{k: v for k, v in ott.items()
                                                    if k not in ('compressor_band_gain', 'compressor_high_gain')})
    high, _, _ = render(base, 'highband', compressor_high_cutoff=np.log2(5000), compressor_low_gain=-30,
                        compressor_band_gain=-30, **{k: v for k, v in ott.items()
                                                     if k not in ('compressor_low_gain', 'compressor_band_gain')})
    centres, r = smoothed_ratio(held(low, sr), held(ref, sr), sr)
    f_low = crossing(centres, r, -6.0, rising=False)
    check(abs(f_low / 300 - 1) < 0.06, f'low crossover at 300 Hz: the low band is -6 dB at {f_low:.0f} Hz')
    centres, r = smoothed_ratio(held(high, sr), held(ref, sr), sr)
    f_high = crossing(centres, r, -6.0, rising=True)
    check(abs(f_high / 5000 - 1) < 0.06, f'high crossover at 5000 Hz: the high band is -6 dB at {f_high:.0f} Hz')

    # 4. IN and OUT.
    wire, _, _ = render(base, 'wire', **ott)
    for label, gains, expect in (('IN +6 dB', dict(compressor_input_gain=6), 6.0),
                                 ('OUT -9 dB', dict(compressor_output_gain=-9), -9.0),
                                 ('IN +6, OUT -9', dict(compressor_input_gain=6, compressor_output_gain=-9), -3.0)):
        x, _, _ = render(base, 'gain' + label.replace(' ', ''), **gains, **ott)
        moved = rms_db(held(x, sr)) - rms_db(held(wire, sr))
        check(abs(moved - expect) < 0.05, f'{label} moves the level {moved:+.2f} dB')

    # 5. Oversampling.
    f0 = 440 * 2 ** ((84 - 69) / 12)
    clip = dict(distortion_on=1, distortion_type=HARD_CLIP, distortion_drive=24, **SINE)
    ratios = {}
    for stages in (0, 1, 2):
        x, sr, _ = render(base, f'os{stages}', note='C6', distortion_oversampling=stages, **clip)
        ratios[stages] = alias_ratio(held(x, sr), sr, f0)
    print(f'     aliases relative to the whole: 1x {ratios[0]:.1f} dB, 2x {ratios[1]:.1f} dB, 4x {ratios[2]:.1f} dB')
    check(ratios[0] - ratios[1] >= 12, f"2x takes the aliases down {ratios[0] - ratios[1]:.1f} dB (>= 12)")
    check(ratios[0] - ratios[2] >= 22, f"4x takes the aliases down {ratios[0] - ratios[2]:.1f} dB (>= 22)")
    soft = dict(distortion_on=1, distortion_type=0, distortion_drive=12, **SINE)
    one, _, _ = render(base, 'soft1x', distortion_oversampling=0, **soft)
    two, _, _ = render(base, 'soft2x', distortion_oversampling=1, **soft)
    d = db_diff(held(one, sr), held(two, sr))
    check(d < -25, f'at C2 the oversampled soft clip is the same curve: 2x differs from 1x by {d:.1f} dB')

    # 6. TUBE oversampled.
    tube, sr, _ = render(base, 'tube2x', distortion_on=1, distortion_drive=12, distortion_tube=1,
                         distortion_oversampling=1, **SINE)
    p = power_spectrum(held(tube, sr))
    freqs = np.fft.rfftfreq(len(held(tube, sr)), 1 / sr)
    f_c2 = 440 * 2 ** ((36 - 69) / 12)

    def line(f):
        return p[np.abs(freqs - f) <= 3 * freqs[1]].max()
    h2 = 10 * np.log10(line(2 * f_c2) / line(f_c2))
    check(h2 > -30, f'TUBE at 2x keeps its 2nd harmonic: {h2:.1f} dBc')

    # 7. Block size.
    everything = dict(distortion_on=1, distortion_type=0, distortion_drive=12, distortion_oversampling=2,
                      distortion_fold_on=1, distortion_fold_drive=6, compressor_on=1, compressor_after_distortion=1,
                      compressor_input_gain=4, compressor_output_gain=-5, compressor_low_cutoff=np.log2(200),
                      compressor_high_cutoff=np.log2(4000))
    small, _, _ = render(base, 'b32', block=32, **everything)
    large, _, _ = render(base, 'b512', block=512, **everything)
    d = db_diff(small, large)
    check(d < -100, f'blocks of 32 and 512 differ by {d:.1f} dB (< -100)')

    # 8. MIX below 100% when oversampled.
    quiet = dict(sample_level=0.1, **NOISE)
    plain, sr, _ = render(base, 'quiet', **quiet)
    for stage, wires in (('DIST', dict(distortion_on=1, distortion_type=HARD_CLIP, distortion_drive=0,
                                       distortion_mix=0.5)),
                         ('FOLD', dict(distortion_on=1, distortion_type=HARD_CLIP, distortion_drive=0,
                                       distortion_fold_on=1, distortion_fold_type=1, distortion_fold_drive=0,
                                       distortion_fold_mix=0.5))):
        x, _, _ = render(base, f'mix{stage}0', distortion_oversampling=0, **wires, **quiet)
        d = db_diff(x, plain)
        check(d < -100, f'{stage} MIX 50% at 1x on quiet noise is the input itself: {d:.1f} dB')
        for stages, label in ((1, '2x'), (2, '4x')):
            x, _, _ = render(base, f'mix{stage}{stages}', distortion_oversampling=stages, **wires, **quiet)
            _, r = smoothed_ratio(held(x, sr), held(plain, sr), sr)
            check(np.max(np.abs(r)) < 1.0,
                  f'{stage} MIX 50% at {label} is flat, no comb: {r.min():+.2f} to {r.max():+.2f} dB, 60 Hz-16 kHz')

    print(f'{len(FAILS)} failure(s)')
    return len(FAILS)


if __name__ == '__main__':
    sys.exit(main())
