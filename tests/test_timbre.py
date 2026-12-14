#!/usr/bin/env python3
"""The AI button's sounds (ui/src/riddim/timbre.ts, docs/design/riddim-03-timbre.md):
new sounds like the open one, with only the timbre changed.

Generates through tools/timbre_ai.mjs - the page's own code, judged and
levelled by the browser engine as the app does - and renders each picked
sound with the DESKTOP renderer:

  1. the same seed makes the same patch, byte for byte; another seed does not;
  2. only the timbre changes - wavetables, warp, FM knob, filter 1, unison -
     and the sub goes off: the wobble, every LFO, envelope, modulation and
     effect is exactly the parent's (40 variations per parent);
  3. each round shows four sounds that pass the judge (they move, and sound
     like the references);
  4. each still wobs in the PARENT'S pattern, measured by tools/measure.py on
     a desktop render (same fundamental, or a whole multiple of it, with the
     parent's line present), with at least 60% of its growl movement;
  5. none clips and none is silent at C0-C3 (peak at most -1 dBFS, RMS above
     -40);
  6. the judge is not a rubber stamp: it rejects a held sub (Riddim Sub) as
     unlike the references, and the parent with its modulation switched off
     as not moving, and a growl-band rhythm check that a wrong rate fails.

  python3 tests/test_timbre.py [--parents a.vital b.vital ...]

Vinny Bass 2 is always a parent; the producer's own patches can be added.
"""
import argparse, json, os, re, subprocess, sys, tempfile

import numpy as np
import soundfile as sf

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RENDER = os.path.join(ROOT, 'headless/builds/linux/build/gnarl-render')
TOOL = os.path.join(ROOT, 'tools/timbre_ai.mjs')
BPM = 140
NOTES = ['C0', 'C1', 'C2', 'C3']
# What timbre.ts isTimbreKey allows to change.
TIMBRE = re.compile(r'^(osc_[12]_(wave_frame|distortion_type|distortion_amount|fm_amount|unison_detune|unison_voices|destination)'
                    r'|filter_1_(on|model|style|cutoff|resonance|drive|keytrack|mix|formant_x|formant_y)'
                    r'|mono_sub_on|osc_3_on|wavetables)$')
FAILS = []


def check(ok, message):
    print(('PASS ' if ok else 'FAIL ') + message)
    if not ok:
        FAILS.append(message)


def node(*args):
    r = subprocess.run(['node', TOOL, *args], capture_output=True, text=True, cwd=ROOT)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-2000:])
    return json.loads(r.stdout.strip().splitlines()[-1])


def render(patch, note, wav, seconds=2):
    subprocess.run([RENDER, '--headless', '-o', wav, '-l', str(seconds), '-m', note, '-b', str(BPM), '--bits', '32', patch],
                   check=True, capture_output=True)
    x, _ = sf.read(wav)
    return x


def wob(patch, tmp):
    """(growl movement depth, its rate per beat, every line per beat) at D#3 in FL (MIDI 39)."""
    wav, js = os.path.join(tmp, 'wob.wav'), os.path.join(tmp, 'wob.json')
    render(patch, 'D#2', wav, 8)
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools/measure.py'), wav, '--bpm', str(BPM),
                    '--from', '0.2', '--to', '6.5', '--json', js], check=True, capture_output=True)
    g = json.load(open(js))['modulation']['growl_band']
    return g['depth'], (g['rate'] or {}).get('per_beat'), [p['per_beat'] for p in g['peaks']]


def same_rhythm(rate0, rate, lines):
    """The child moves in the parent's pattern: its fundamental is the parent's
    or a whole multiple or fraction of it (a pattern of a gate and an LFO is a
    harmonic series, and which line is loudest depends on the timbre - Vinny
    Bass 3 Crazy measures 2 per beat, and with another table its 1/2-per-beat
    gate under it), AND the parent's own line is there."""
    if rate0 is None:
        return True
    if rate is None:
        return False
    ratio = max(rate, rate0) / min(rate, rate0)
    whole = abs(ratio - round(ratio)) < 0.02 * ratio and round(ratio) <= 8
    return whole and any(abs(l - rate0) < 0.02 * rate0 for l in lines)


def level(patch, tmp, label):
    wav = os.path.join(tmp, 'n.wav')
    peaks, rmss = [], []
    for note in NOTES:
        x = render(patch, note, wav)
        seg = x[int(0.05 * len(x)):]
        peaks.append(20 * np.log10(np.abs(seg).max() + 1e-12))
        rmss.append(10 * np.log10(np.mean(seg ** 2) + 1e-20))
    check(all(np.isfinite(peaks)) and max(peaks) <= -1.0 and min(rmss) > -40,
          f'{label}: peak {max(peaks):.1f} dBFS, quietest RMS {min(rmss):.1f} dBFS (C0-C3)')


def changed(parent, child):
    """Settings that differ, and whether the modulation lists, LFO shapes and wobble shape are identical."""
    a, b = parent['settings'], child['settings']
    keys = {k for k in set(a) | set(b) if a.get(k) != b.get(k)}
    return keys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--parents', nargs='*', default=[])
    ap.add_argument('--seeds', type=int, default=2)
    args = ap.parse_args()
    parents = [os.path.join(ROOT, 'presets', 'Vinny Bass 2.vital')] + args.parents
    with tempfile.TemporaryDirectory() as tmp:
        p0 = parents[0]
        # 1. determinism
        a, b, c = (os.path.join(tmp, f'{x}.vital') for x in 'abc')
        node('--vary', p0, a, '77')
        node('--vary', p0, b, '77')
        node('--vary', p0, c, '78')
        check(open(a, 'rb').read() == open(b, 'rb').read(), 'the same seed makes the same patch, byte for byte')
        check(open(a, 'rb').read() != open(c, 'rb').read(), 'another seed makes another patch')

        for parent_file in parents:
            name = os.path.basename(parent_file)
            parent = json.load(open(parent_file))
            # 2. only the timbre changes
            stray, tables, subs = set(), set(), 0
            for seed in range(1, 41):
                out = os.path.join(tmp, 'v.vital')
                node('--vary', parent_file, out, str(seed), '1')
                child = json.load(open(out))
                keys = changed(parent, child)
                stray |= {k for k in keys if not TIMBRE.match(k) and k not in ('volume',)}
                subs += child['settings'].get('mono_sub_on', 0)
                tables.add(child['settings']['wavetables'][0].get('name'))
            check(not stray, f'{name}: 40 variations change only the timbre' + (f' - also {sorted(stray)}' if stray else ''))
            check(subs == 0, f'{name}: the mono sub is off in every variation')
            check(len(tables) >= 8, f'{name}: osc 1 took {len(tables)} different tables over 40')

            depth0, rate0, lines0 = wob(parent_file, tmp)
            print(f'     {name}: parent wob {depth0:.2f} at {rate0} per beat')
            for seed in range(1, args.seeds + 1):
                rnd = node(parent_file, os.path.join(tmp, f'r{seed}'), str(seed * 1000))
                # 3. four passing sounds
                check(len(rnd['picked']) == 4 and all(p['ok'] for p in rnd['picked']),
                      f'{name} round {seed}: four sounds, all pass the judge ({rnd["passed"]} of {rnd["of"]} passed)')
                for p in rnd['picked']:
                    label = f'{name} round {seed}: {p["name"]}'
                    # 4. same rhythm, still moving
                    depth, rate, lines = wob(p['file'], tmp)
                    check(same_rhythm(rate0, rate, lines),
                          f'{label}: wobs in the parent\'s pattern - {rate} per beat, lines {lines[:4]} (parent {rate0})')
                    check(depth >= 0.6 * depth0, f'{label}: growl movement {depth:.2f} (parent {depth0:.2f}, needs {0.6 * depth0:.2f})')
                    # 5. level
                    level(p['file'], tmp, label)

        # 6. negative controls
        j = node('--judge', os.path.join(ROOT, 'presets', 'Riddim Sub.vital'))['Riddim Sub.vital']
        check(j['nearest']['db'] > 11, f'the judge finds Riddim Sub unlike the references ({j["nearest"]["db"]:.1f} dB > 11)')
        still = json.load(open(p0))
        for i in range(1, 65):
            if f'modulation_{i}_amount' in still['settings']:
                still['settings'][f'modulation_{i}_amount'] = 0
        for k in [k for k in still['settings'] if k.startswith('wobble_amount_')]:
            still['settings'][k] = 0
        # Its gate shut at 0 would leave silence, not a steady sound: open it.
        still['settings']['osc_1_level'] = 0.7
        check(not same_rhythm(2.0, 1.5, [1.5, 3.0]) and not same_rhythm(1.0, 0.75, [0.75, 1.5]),
              'the rhythm check fails a 1/8T sound against a 1/8 parent, and 1/4T against 1/4')
        sfile = os.path.join(tmp, 'still.vital')
        json.dump(still, open(sfile, 'w'))
        js = node('--judge', p0, sfile)
        m0, m1 = js[os.path.basename(p0)]['movement'], js['still.vital']['movement']
        check(m1 < 0.6 * m0, f'the judge sees the parent with its modulation off barely move ({m1:.2f} vs {m0:.2f})')

    print(f'\n{len(FAILS)} failure(s)')
    sys.exit(1 if FAILS else 0)


if __name__ == '__main__':
    main()
