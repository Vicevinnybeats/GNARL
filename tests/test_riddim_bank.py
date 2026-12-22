#!/usr/bin/env python3
"""The GNARL Riddim bank: ten starting sounds (docs/design/riddim-05-bank.md).

    python3 tests/test_riddim_bank.py [path/to/gnarl-render]

Exit status is the number of failures.

1. The bank is the ten the producer asked for, in ui/src/web/factory.json
   with bank "GNARL Riddim", each a presets/*.vital the desktop renderer
   opens.
2. No sub and no high-pass, except Sub Only: mono_sub off, osc 2 silent or
   not an octave down, osc 3 off, filters at low pass (blend 0), no EQ.
3. The grit chain runs in its order: compressor_after_distortion on, the
   curves at 2x.
4. Each wob repeats at its named rate at 140 BPM, D#3 in FL (MIDI 39): the
   loudness envelope's autocorrelation is high at the rate's period, at
   least 0.3 above half and one and a half periods (not double the rate),
   and no lower than at two periods (not half). A shape with two bumps a
   cycle (yoi, a triangle through a comb) has r(P/2) above zero, which is
   why the margin and not the sign.
5. Levelled: the loudest of C0, C1, C2, C3 peaks at -6 dBFS as the AI
   levels its sounds (tools/riddim_bank.mjs, the browser engine, notes one
   after another, within 0.5 dB); and on the desktop renderer a fresh note
   at each keeps headroom (at most -3 dBFS) and is not quiet (at least
   -12). The two differ: a note played inside the last one's release
   overlaps it for a few ms in Vital's mono voice steal - Sub Only's onset
   is 5.4 dB over its steady sine - and a fresh render has no last note.
6. As the AI button judges (tools/riddim_bank.mjs --json): every wob moves
   at least as much as the AI's minimum and is no further from the nearest
   of the producer's references than the AI allows.
7. Sub Only is a sine an octave under the note: at MIDI 39, 99% of its power
   below 60 Hz, its peak at 38.9 Hz.
"""
import json, os, subprocess, sys, tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import wavio  # noqa: E402

RENDER = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'headless/builds/linux/build/gnarl-render')
TMP = tempfile.mkdtemp(prefix='gnarl-bank-')
FAILS = []
BANK = 'GNARL Riddim'
ASKED = ['Classic Wobble 1-4', 'Triplet Riddim 1-8T', 'Yoi Formant', 'Metallic Comb', 'Hard Square Riddim',
         'FM Growl', 'Resampled Bass', 'Sub Only', 'Minimal Riddim 1', 'Minimal Riddim 2']
# wobble_tempo index -> cycles per beat (ui/src/params.ts WOBBLE_RATES).
CYCLES = {1: 1 / 4, 3: 1 / 2, 6: 1, 9: 2, 12: 4, 14: 8, 5: 3 / 4, 8: 3 / 2, 11: 3, 13: 6, 2: 1 / 3, 4: 2 / 3,
          7: 4 / 3, 10: 8 / 3}
NAMED = {'1-4': 1, '1-8T': 3}


def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok:
        FAILS.append(msg)


def render(path, note, seconds=4):
    out = os.path.join(TMP, 'out.wav')
    result = subprocess.run([RENDER, '--headless', '-o', out, '-l', str(seconds), '-m', note, '-b', '140',
                             '--bits', '32', path], capture_output=True)
    if result.returncode != 0:
        return None, 0
    x, sr = wavio.read(out)
    return x.mean(axis=1), sr


def envelope(x, sr):
    hop = int(sr * 0.002)
    e = np.sqrt(np.array([np.mean(x[i:i + hop] ** 2) for i in range(int(0.2 * sr), len(x) - hop - int(0.2 * sr), hop)]))
    return e - e.mean(), hop


def autocorrelation(e, hop, sr, seconds):
    k = int(round(seconds * sr / hop))
    a, b = e[:-k], e[k:]
    return float(np.dot(a, b) / np.sqrt(np.dot(a, a) * np.dot(b, b)))


def main():
    factory = json.load(open(os.path.join(ROOT, 'ui/src/web/factory.json')))['sounds']
    bank = [s for s in factory if s.get('bank') == BANK]
    check([s['name'] for s in bank] == ASKED, f'the bank is the ten asked for, in order: {[s["name"] for s in bank]}')

    judged = json.loads(subprocess.run(['node', os.path.join(ROOT, 'tools/riddim_bank.mjs'), '--json'],
                                       check=True, capture_output=True, text=True).stdout)
    by_name = {r['name']: r for r in judged['rows']}

    for sound in bank:
        name = sound['name']
        path = os.path.join(ROOT, 'presets', f'{sound["patch"]}.vital')
        patch = json.load(open(path))
        s = patch['settings']
        x, sr = render(path, 'D#2')
        check(x is not None, f'{name}: the desktop renderer opens it')
        if x is None:
            continue

        osc2_sub = s.get('osc_2_on', 0) and s.get('osc_2_level', 0) > 0 and s.get('osc_2_transpose', 0) <= -12
        low_end_left = (not s.get('mono_sub_on', 0) and not osc2_sub and not s.get('osc_3_on', 0)
                        and s.get('filter_1_blend', 0) == 0 and not s.get('filter_2_on', 0) and not s.get('eq_on', 0))
        check(low_end_left, f'{name}: no sub, no high-pass')

        r = by_name[name]
        check(abs(r['peakDb'] + 6) < 0.5, f'{name}: levelled as the AI levels, {r["peakDb"]:.2f} dBFS (-6)')
        peaks = [20 * np.log10(np.abs(render(path, n, 1.6)[0]).max()) for n in ('C0', 'C1', 'C2', 'C3')]
        check(max(peaks) <= -3 and min(peaks) >= -12,
              f'{name}: fresh notes C0-C3 on the desktop peak at {", ".join(f"{p:.1f}" for p in peaks)} dBFS')

        if name == 'Sub Only':
            spectrum = np.abs(np.fft.rfft(x[int(0.5 * sr):int(3.5 * sr)])) ** 2
            freqs = np.fft.rfftfreq(int(3.5 * sr) - int(0.5 * sr), 1 / sr)
            below = spectrum[freqs < 60].sum() / spectrum.sum()
            f0 = freqs[np.argmax(spectrum)]
            check(below > 0.99 and abs(f0 - 38.9) < 1.0,
                  f'Sub Only: {100 * below:.2f}% of its power below 60 Hz, its peak at {f0:.1f} Hz')
            continue

        check(s.get('compressor_after_distortion') == 1 and s.get('distortion_oversampling') == 1,
              f'{name}: the grit chain in its order, curves at 2x')
        cycles = CYCLES[int(s['wobble_tempo'])]
        for label, expect in NAMED.items():
            if name.endswith(label):
                check(cycles == expect, f'{name}: its name is its rate ({cycles} per beat)')
        period = 60 / 140 / cycles
        e, hop = envelope(x, sr)
        at, half, one_half, two = (autocorrelation(e, hop, sr, period * k) for k in (1, 0.5, 1.5, 2))
        check(at > 0.35 and at - max(half, one_half) > 0.3 and at >= two - 0.1,
              f'{name}: repeats every {1000 * period:.0f} ms (r {at:.2f}; half {half:.2f}, 1.5x {one_half:.2f}, 2x {two:.2f})')
        check(r['movement'] >= judged['minMovement'] and r['referenceDb'] <= judged['maxReferenceDb'],
              f'{name}: moves {r["movement"]:.2f}, {r["referenceDb"]:.2f} dB from {r["reference"]}')

    print(f'{len(FAILS)} failure(s)')
    return len(FAILS)


if __name__ == '__main__':
    sys.exit(main())
