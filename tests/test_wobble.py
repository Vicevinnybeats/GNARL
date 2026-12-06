#!/usr/bin/env python3
"""Wobble macro tests, run against the real engine through gnarl-render.

    python3 tests/test_wobble.py [path/to/gnarl-render]

Every check renders audio and measures it; none asserts that code was
called. Exit status is the number of failures.

1. Zero depth changes nothing: depth 0 renders bit-identically to the same
   patch with the wobble keys removed entirely.
2. Each rate lands where it should at 140 BPM: the peak of the output
   envelope's modulation spectrum within 1% of 2.333 / 4.667 / 7.000 /
   9.333 Hz. Envelope hop 128 samples (344 frames/s, Nyquist 172 Hz), so it
   cannot alias the way an 8192-sample hop once did; Blackman-Harris window.
3. Rate follows tempo: 1/8 at 100 BPM is 3.333 Hz.
4. Transport lock: the same note started half a period later in the bar has
   its wobble shifted by half a period. A NEGATIVE CONTROL runs the same
   measurement on a note-triggered LFO, which must NOT shift - otherwise the
   test could pass on anything.
5. A wobble depth is EXACTLY a matrix connection of that amount: bit-identical
   to "wobble -> filter_1_cutoff" through the matrix, at blocks 32 and 128.
6. Block size: 32 vs 128 is no worse than Vital's OWN LFO on the same
   destination. Not an absolute -100 dB: that was the first threshold, set
   before measuring, and Vital's LFO itself measures about -64 dB here - the
   engine interpolates control values across each block, so no modulated
   patch is block-size exact. The wobble is held to the engine's own figure.
7. The vowel route (wobble_amount_formant, phase2-06-vowel-filter.md) is
   EXACTLY a matrix connection to filter_1_formant_x, with filter 1 in
   Vital's formant model, at blocks 32 and 128.
8. And it does something: the render differs from depth 0 by more than
   -20 dB, where check 7 alone would pass for a route that moved nothing
   in both renders.
9. PHASE and SMOOTH at their defaults are bit-identical to a patch without
   those keys (they replaced constants of exactly those values).
10. PHASE 0.5 shifts the wobble by half a period against PHASE 0, with the
    note started at the same point in the bar.
12. The FM route (wobble_amount_osc_fm) is exactly a matrix connection to
    osc_1_fm_amount, at blocks 32 and 128, and moves the sound.
11. SMOOTH (wobble_smooth_time) at 2^-3 s = 125 ms rounds a 1/8T square
    wobble: the filter envelope's swing falls by more than half against the
    default 5.5 ms (measured 1.2 -> 0.4 dB), and the rate stays 7 Hz.

Oscillator random phase is switched off in every patch, so two renders
differ only by what the test changes.
"""
import json, os, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'tools'))
import wavio  # noqa: E402

RENDER = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'headless/builds/linux/build/gnarl-render')
TMP = tempfile.mkdtemp(prefix='gnarl-wobble-')
FAILS = []


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok:
        FAILS.append(msg)


def render(patch, out, seconds, note='C2', bpm=140, block=64, start=0.0):
    subprocess.run([RENDER, '--headless', '-o', out, '-l', str(seconds), '-m', note, '-b', str(bpm),
                    '--bits', '32', '--block', str(block), '--start', repr(start), patch],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    x, sr = wavio.read(out)
    return x.mean(axis=1), sr


def init_preset():
    path = os.path.join(TMP, 'init.vital')
    subprocess.run([RENDER, '--headless', '--save', path, '-o', os.path.join(TMP, 'x.wav'), '-l', '0.1'],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return json.load(open(path))


def patch(base, name, drop=(), modulation=None, **overrides):
    d = json.loads(json.dumps(base))
    s = d['settings']
    for k in drop:
        s.pop(k, None)
    for k, v in overrides.items():
        if k not in s:
            raise KeyError(f'unknown parameter {k}')
        s[k] = float(v)
    if modulation:
        s['modulations'][0] = {'source': modulation[0], 'destination': modulation[1]}
        s['modulation_1_amount'] = float(modulation[2])
    path = os.path.join(TMP, name + '.vital')
    json.dump(d, open(path, 'w'))
    return path


def blackman_harris(n):
    a = [0.35875, 0.48829, 0.14128, 0.01168]
    k = np.arange(n) / (n - 1)
    return a[0] - a[1] * np.cos(2 * np.pi * k) + a[2] * np.cos(4 * np.pi * k) - a[3] * np.cos(6 * np.pi * k)


def envelope(x, sr, start, stop, hop=128):
    m = x[int(start * sr):int(stop * sr)]
    frames = len(m) // hop
    return np.sqrt((m[:frames * hop].reshape(frames, hop) ** 2).mean(axis=1)), sr / hop


def filter_envelope(x, sr, start, stop):
    # A window of two periods of C2 (65.4 Hz): an envelope of the FILTER
    # SWEEP, not of the sawtooth. A short window mostly measures the
    # oscillator's own waveform, which is how an earlier lag test found no
    # lag it could never have seen.
    w = 1356
    m = x[int(start * sr):int(stop * sr)]
    c = np.cumsum(np.concatenate([[0.0], m ** 2]))
    return np.sqrt((c[w:] - c[:-w]) / w)


def envelope_lag(a, b, sr, period):
    # Circular lag of b against a, in fractions of a wobble period.
    ea, eb = filter_envelope(a, sr, 0.5, 2.5), filter_envelope(b, sr, 0.5, 2.5)
    step = 8
    n = int(period * sr)
    errs = [(k, np.abs(np.roll(eb, -k)[n:-n] - ea[n:-n]).mean()) for k in range(0, n, step)]
    k = min(errs, key=lambda e: e[1])[0]
    return k / n


def modulation_peak(x, sr):
    env, fps = envelope(x, sr, 0.5, 7.5)
    env = env - env.mean()
    n = 1 << 16
    spec = np.abs(np.fft.rfft(env * blackman_harris(len(env)), n))
    f = np.fft.rfftfreq(n, 1 / fps)
    band = (f > 0.5) & (f < 25)
    return f[band][np.argmax(spec[band])]


def slow_rate(x, sr):
    # A wobble slower than modulation_peak's 0.5 Hz band: the same spectral
    # peak over 15 s, from 0.1 Hz. (An autocorrelation estimate was tried
    # first and read 1/2D 2% slow while the spectrum read it right.)
    env, fps = envelope(x, sr, 0.5, 15.5)
    env = env - env.mean()
    n = 1 << 18
    spec = np.abs(np.fft.rfft(env * blackman_harris(len(env)), n))
    f = np.fft.rfftfreq(n, 1 / fps)
    band = (f > 0.1) & (f < 3)
    return f[band][np.argmax(spec[band])]


def main():
    base = init_preset()
    wobble = dict(env_1_attack=0, env_1_sustain=1, filter_1_on=1, filter_1_cutoff=40, osc_1_random_phase=0)

    # 1. zero depth
    a, _ = render(patch(base, 'zero', **wobble), os.path.join(TMP, 'zero.wav'), 3)
    keys = [k for k in base['settings'] if k.startswith('wobble')]
    b, _ = render(patch(base, 'nokeys', drop=keys, **wobble), os.path.join(TMP, 'nokeys.wav'), 3)
    check(len(a) == len(b) and np.array_equal(a, b), 'zero depth is bit-identical to a patch with no wobble keys')

    # 2. rates at 140 BPM
    for index, (label, cycles) in enumerate([('1/4', 1), ('1/8', 2), ('1/8T', 3), ('1/16', 4)]):
        x, sr = render(patch(base, f'rate{index}', wobble_amount_cutoff=0.6, wobble_rate=index, **wobble),
                       os.path.join(TMP, f'rate{index}.wav'), 8)
        expect = 140 / 60 * cycles
        got = modulation_peak(x, sr)
        check(abs(got - expect) / expect < 0.01, f'{label:5} at 140 BPM: {got:.3f} Hz, expected {expect:.3f}')

    # 3. tempo follows the host
    x, sr = render(patch(base, 'tempo100', wobble_amount_cutoff=0.6, wobble_rate=1, **wobble),
                   os.path.join(TMP, 'tempo100.wav'), 8, bpm=100)
    got = modulation_peak(x, sr)
    check(abs(got - 100 / 60 * 2) / (100 / 60 * 2) < 0.01, f'1/8 at 100 BPM: {got:.3f} Hz, expected 3.333')

    # 4. transport lock, with a negative control
    period = 60 / 140                                  # 1/4 at 140 BPM: one beat
    # Grid (wobble_retrigger 0) is the transport lock every patch before the
    # riddim wobble had; a new patch restarts on each note (section 9).
    locked = patch(base, 'lock', wobble_amount_cutoff=0.6, wobble_rate=0, wobble_retrigger=0, **wobble)
    a, sr = render(locked, os.path.join(TMP, 'lock0.wav'), 3)
    b, _ = render(locked, os.path.join(TMP, 'lockhalf.wav'), 3, start=period / 2)
    lag = envelope_lag(a, b, sr, period)
    check(abs(lag - 0.5) < 0.03, f'transport lock: note started half a beat later -> wobble shifted {lag:.3f} periods (expect 0.5)')
    trig = patch(base, 'trig', lfo_1_sync=1, lfo_1_tempo=8, lfo_1_sync_type=0,
                 modulation=('lfo_1', 'filter_1_cutoff', 0.6), **wobble)
    a, _ = render(trig, os.path.join(TMP, 'trig0.wav'), 3)
    b, _ = render(trig, os.path.join(TMP, 'trighalf.wav'), 3, start=period / 2)
    lag = envelope_lag(a, b, sr, period)
    check(min(lag, 1 - lag) < 0.03, f'negative control: note-triggered LFO shifted {lag:.3f} periods (expect 0)')

    # 4b. Note mode: the wobble restarts on the note, wherever the bar is
    note = patch(base, 'note', wobble_amount_cutoff=0.6, wobble_rate=0, wobble_retrigger=1, **wobble)
    a, _ = render(note, os.path.join(TMP, 'note0.wav'), 3)
    b, _ = render(note, os.path.join(TMP, 'notehalf.wav'), 3, start=period / 2)
    lag = envelope_lag(a, b, sr, period)
    check(min(lag, 1 - lag) < 0.03, f'retrigger Note: note started half a beat later -> wobble shifted {lag:.3f} periods (expect 0)')
    # ...and its PHASE knob moves where on the cycle each note starts
    quarter = patch(base, 'note_ph', wobble_amount_cutoff=0.6, wobble_rate=0, wobble_retrigger=1,
                    wobble_phase=0.25, **wobble)
    b, _ = render(quarter, os.path.join(TMP, 'note_ph.wav'), 3)
    lag = envelope_lag(a, b, sr, period)
    check(min(abs(lag - 0.75), abs(lag - 0.25)) < 0.03, f'retrigger Note, phase 90 deg: shifted {lag:.3f} periods (expect 0.25)')

    # 5. a depth is exactly a matrix connection
    route = patch(base, 'route', wobble_amount_cutoff=0.6, wobble_rate=2, **wobble)
    route_cutoff = route
    matrix = patch(base, 'matrix', wobble_rate=2, modulation=('wobble', 'filter_1_cutoff', 0.6), **wobble)
    for block in (32, 128):
        x, _ = render(route, os.path.join(TMP, f'route{block}.wav'), 3, block=block)
        y, _ = render(matrix, os.path.join(TMP, f'matrix{block}.wav'), 3, block=block)
        check(np.array_equal(x, y), f'block {block}: wobble depth 0.6 is bit-identical to a 0.6 matrix connection')

    # 6. block size, relative to Vital's own LFO on the same destination
    def block_db(p, tag):
        x32, _ = render(p, os.path.join(TMP, f'{tag}32.wav'), 3, block=32)
        x128, _ = render(p, os.path.join(TMP, f'{tag}128.wav'), 3, block=128)
        return 20 * np.log10(np.abs(x32 - x128).max() / np.abs(x32).max())
    lfo = patch(base, 'lfo', lfo_1_sync=3, lfo_1_tempo=9, lfo_1_sync_type=1,
                modulation=('lfo_1', 'filter_1_cutoff', 0.6), **wobble)
    w_db, l_db = block_db(route, 'bw'), block_db(lfo, 'bl')
    check(w_db <= l_db + 1.0, f'block 32 vs 128: wobble {w_db:.1f} dB, Vital LFO {l_db:.1f} dB (wobble may not be worse)')

    # 7. the vowel route is exactly a matrix connection. Formant model (5),
    # with a saw rich enough in harmonics for the formants to shape.
    vowel = dict(wobble, filter_1_model=5, filter_1_formant_x=0.3)
    route = patch(base, 'vroute', wobble_amount_formant=0.6, wobble_rate=2, **vowel)
    matrix = patch(base, 'vmatrix', wobble_rate=2, modulation=('wobble', 'filter_1_formant_x', 0.6), **vowel)
    for block in (32, 128):
        x, _ = render(route, os.path.join(TMP, f'vroute{block}.wav'), 3, block=block)
        y, _ = render(matrix, os.path.join(TMP, f'vmatrix{block}.wav'), 3, block=block)
        check(np.array_equal(x, y), f'block {block}: vowel depth 0.6 is bit-identical to a 0.6 matrix connection')

    # 8. ... and moves the sound.
    still, _ = render(patch(base, 'vstill', wobble_rate=2, **vowel), os.path.join(TMP, 'vstill.wav'), 3)
    moved, _ = render(route, os.path.join(TMP, 'vmoved.wav'), 3)
    n = min(len(still), len(moved))
    change = 20 * np.log10(np.sqrt(np.mean((moved[:n] - still[:n]) ** 2)) / np.sqrt(np.mean(still[:n] ** 2)))
    check(change > -20, f'vowel depth 0.6 changes the sound by {change:.1f} dB against depth 0')

    # 9. PHASE and SMOOTH defaults.
    keys = ['wobble_phase', 'wobble_smooth_time']
    on = dict(wobble_amount_cutoff=0.6, wobble_rate=2, **wobble)
    a, _ = render(patch(base, 'ps_default', **on), os.path.join(TMP, 'ps_default.wav'), 3)
    b, _ = render(patch(base, 'ps_nokeys', drop=keys, **on), os.path.join(TMP, 'ps_nokeys.wav'), 3)
    check(np.array_equal(a, b), 'PHASE and SMOOTH at their defaults are bit-identical to a patch without them')

    # 10. PHASE moves the cycle against the grid.
    period = 60 / 140 / 3
    a, sr = render(patch(base, 'ph0', wobble_phase=0, **on), os.path.join(TMP, 'ph0.wav'), 3)
    b, _ = render(patch(base, 'ph5', wobble_phase=0.5, **on), os.path.join(TMP, 'ph5.wav'), 3)
    lag = envelope_lag(a, b, sr, period)
    check(min(abs(lag - 0.5), abs(lag + 0.5)) < 0.05, f'PHASE 0.5 shifts the wobble {lag:.3f} periods (expect 0.5)')

    # 11. SMOOTH rounds the wobble's corners.
    def swing(x):
        e = filter_envelope(x, sr, 0.5, 2.5)
        return 20 * np.log10(np.percentile(e, 95) / np.percentile(e, 5))
    square = dict(on, wobble_rate=2)
    sharp, _ = render(patch(base, 'sm_sharp', **square), os.path.join(TMP, 'sm_sharp.wav'), 8)
    soft, _ = render(patch(base, 'sm_soft', wobble_smooth_time=-3, **square), os.path.join(TMP, 'sm_soft.wav'), 8)
    s_sharp, s_soft = swing(sharp), swing(soft)
    rate = modulation_peak(soft, sr)
    check(s_soft < 0.5 * s_sharp and abs(rate - 7.0) < 0.07,
          f'SMOOTH 125 ms: envelope swing {s_sharp:.1f} -> {s_soft:.1f} dB, rate {rate:.3f} Hz')

    # 12. The FM route.
    fmw = dict(wobble, osc_2_on=1, osc_2_transpose=12, osc_2_random_phase=0)
    route = patch(base, 'fmroute', wobble_amount_osc_fm=0.6, wobble_rate=2, **fmw)
    matrix = patch(base, 'fmmatrix', wobble_rate=2, modulation=('wobble', 'osc_1_fm_amount', 0.6), **fmw)
    for block in (32, 128):
        x, _ = render(route, os.path.join(TMP, f'fmroute{block}.wav'), 3, block=block)
        y, _ = render(matrix, os.path.join(TMP, f'fmmatrix{block}.wav'), 3, block=block)
        check(np.array_equal(x, y), f'block {block}: FM depth 0.6 is bit-identical to a 0.6 matrix connection')
    still, _ = render(patch(base, 'fmstill', wobble_rate=2, **fmw), os.path.join(TMP, 'fmstill.wav'), 3)
    moved, _ = render(route, os.path.join(TMP, 'fmmoved.wav'), 3)
    n = min(len(still), len(moved))
    change = 20 * np.log10(np.sqrt(np.mean((moved[:n] - still[:n]) ** 2)) / np.sqrt(np.mean(still[:n] ** 2)))
    check(change > -20, f'FM depth 0.6 changes the sound by {change:.1f} dB against depth 0')

    # 13. The riddim wobble (docs/design/riddim-01-wobble.md).
    # wobble_tempo: every rate of the full list, slow ones over more bars so
    # the modulation spectrum resolves them. Index 0 defers to wobble_rate.
    tempos = [('1/1', 0.25), ('1/2D', 1 / 3), ('1/2', 0.5), ('1/4D', 2 / 3), ('1/2T', 0.75),
              ('1/4', 1), ('1/8D', 4 / 3), ('1/4T', 1.5), ('1/8', 2), ('1/16D', 8 / 3),
              ('1/8T', 3), ('1/16', 4), ('1/16T', 6), ('1/32', 8)]
    for index, (label, cycles) in enumerate(tempos, start=1):
        seconds = 16 if cycles < 1 else 8
        x, sr = render(patch(base, f'tempo{index}', wobble_amount_cutoff=0.6, wobble_rate=3,
                             wobble_tempo=index, **wobble), os.path.join(TMP, f'tempo{index}.wav'), seconds)
        expect = 140 / 60 * cycles
        got = modulation_peak(x, sr) if seconds == 8 else slow_rate(x, sr)
        check(abs(got - expect) / expect < 0.02, f'tempo {label:5} at 140 BPM: {got:.3f} Hz, expected {expect:.3f}')

    # the mod wheel picks the wheel rate for a note that starts with it up
    wheel = dict(wobble_amount_cutoff=0.6, wobble_rate=0, wobble_wheel_tempo=11, **wobble)
    for value, cycles, label in ((0.0, 1, 'down: 1/4'), (1.0, 3, 'up: 1/8T')):
        x, sr = render(patch(base, f'wheel{int(value)}', mod_wheel=value, **wheel),
                       os.path.join(TMP, f'wheel{int(value)}.wav'), 8)
        got, expect = modulation_peak(x, sr), 140 / 60 * cycles
        check(abs(got - expect) / expect < 0.01, f'mod wheel {label}: {got:.3f} Hz, expected {expect:.3f}')

    # Wobble Amount: 1 is the wobble as it was, bit for bit; 0.5 halves every
    # route (0.6 at half = 0.3), at either block size.
    full = patch(base, 'amt1', wobble_amount_cutoff=0.6, wobble_rate=2, wobble_amount=1, **wobble)
    a, _ = render(full, os.path.join(TMP, 'amt1.wav'), 3)
    b, _ = render(route_cutoff, os.path.join(TMP, 'amt_ref.wav'), 3)
    check(np.array_equal(a, b), 'Wobble Amount 100% is bit-identical to the wobble without it')
    for block in (32, 128):
        half = patch(base, 'amthalf', wobble_amount_cutoff=0.6, wobble_rate=2, wobble_amount=0.5, **wobble)
        third = patch(base, 'amtdepth', wobble_amount_cutoff=0.3, wobble_rate=2, **wobble)
        x, _ = render(half, os.path.join(TMP, f'amthalf{block}.wav'), 3, block=block)
        y, _ = render(third, os.path.join(TMP, f'amtdepth{block}.wav'), 3, block=block)
        db = 20 * np.log10(np.abs(x - y).max() / np.abs(y).max() + 1e-30)
        check(db < -90, f'block {block}: Amount 50% x depth 0.6 = depth 0.3 ({db:.1f} dB)')
    zero_amt, _ = render(patch(base, 'amt0', wobble_amount_cutoff=0.6, wobble_rate=2, wobble_amount=0, **wobble),
                         os.path.join(TMP, 'amt0.wav'), 3)
    zero_depth, _ = render(patch(base, 'amtd0', wobble_rate=2, **wobble), os.path.join(TMP, 'amtd0.wav'), 3)
    check(np.array_equal(zero_amt, zero_depth), 'Wobble Amount 0% is bit-identical to depth 0')

    print(f'\n{len(FAILS)} failure(s)')
    return len(FAILS)


if __name__ == '__main__':
    sys.exit(main())
