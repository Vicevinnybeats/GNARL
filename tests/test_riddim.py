#!/usr/bin/env python3
"""The RIDDIM GENERATOR (ui/src/riddim/engine.ts, docs/design/riddim-02-generator.md).

Generates through tools/riddim_generate.mjs - the page's own code, levelled by
the browser engine as the app levels it - and renders every sound with the
DESKTOP renderer, so the level is checked by a second engine:

  1. the same seed makes the same patch, byte for byte; another seed does not;
  2. every recipe is valid, and every sound of every recipe, of a blend, of
     the macros at their extremes and of each basic source keeps the hard
     rules (wobble synced and retriggered, sub on, growl high-passed, OTT at
     the end of the grit chain);
  3. no sound clips and none is silent, at C0, C1, C2 and C3: peak at most
     -1 dBFS (the target is -6), RMS above -40 dBFS;
  4. every sound wobs: beat-locked movement in the growl band at a riddim
     rate (tools/measure.py, D#3 in FL), as tests/test_generate.py asks;
  5. MUTATE keeps the hard rules and moves the sound, but not too far.

  python3 tests/test_riddim.py [--seeds 3]
"""
import argparse, json, os, subprocess, sys, tempfile

import numpy as np
import soundfile as sf

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RENDER = os.path.join(ROOT, 'headless/builds/linux/build/gnarl-render')
TOOL = os.path.join(ROOT, 'tools/riddim_generate.mjs')
BPM = 140
STYLES = ['classic', 'triplet', 'yoi', 'metal', 'fm', 'square', 'minimal']
# The renderer's naming puts MIDI 60 at C4, so C0 is MIDI 12 - the generator's
# RIDDIM_LEVEL_NOTES.
NOTES = ['C0', 'C1', 'C2', 'C3']
# Per beat at 140 BPM: every rate the recipes use, 1/2 to 1/16T.
RIDDIM_RATES = (0.5, 0.75, 1.0, 1.5, 2.0, 3.0, 4.0, 6.0)
FAILS = []


def check(ok, message):
    print(('PASS ' if ok else 'FAIL ') + message)
    if not ok:
        FAILS.append(message)


def node(*args):
    r = subprocess.run(['node', TOOL, *args], capture_output=True, text=True, cwd=ROOT)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-2000:])
    return [json.loads(line) for line in r.stdout.splitlines() if line.strip()]


def render(patch, note, wav, seconds=2):
    subprocess.run([RENDER, '--headless', '-o', wav, '-l', str(seconds), '-m', note, '-b', str(BPM), '--bits', '32', patch],
                   check=True, capture_output=True)
    x, _ = sf.read(wav)
    return x


def wob(patch, tmp):
    """(growl movement depth, its rate per beat) at D#3 in FL (MIDI 39)."""
    wav, js = os.path.join(tmp, 'wob.wav'), os.path.join(tmp, 'wob.json')
    render(patch, 'D#2', wav, 8)
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools/measure.py'), wav, '--bpm', str(BPM),
                    '--from', '0.2', '--to', '6.5', '--json', js], check=True, capture_output=True)
    g = json.load(open(js))['modulation']['growl_band']
    if not g or not g.get('rate'):
        return 0.0, None
    return g['depth'], g['rate']['per_beat']


def level_checks(patch, tmp, label):
    wav = os.path.join(tmp, 'n.wav')
    peaks, rmss = [], []
    for note in NOTES:
        x = render(patch, note, wav)
        if not np.isfinite(x).all():
            check(False, f'{label} at {note}: not finite')
            return
        seg = x[int(0.05 * len(x)):]
        peaks.append(20 * np.log10(np.abs(seg).max() + 1e-12))
        rmss.append(10 * np.log10(np.mean(seg ** 2) + 1e-20))
    check(max(peaks) <= -1.0 and min(rmss) > -40,
          f'{label}: peak {max(peaks):.1f} dBFS (C0-C3: ' + ' '.join(f'{p:.1f}' for p in peaks) +
          f'), quietest RMS {min(rmss):.1f} dBFS')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seeds', type=int, default=3)
    args = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        # 1. determinism, raw (no levelling) and levelled
        a, b, c = (os.path.join(tmp, x) for x in 'abc')
        node(a, '11', '4', '--style', 'triplet,yoi', '--raw')
        node(b, '11', '4', '--style', 'triplet,yoi', '--raw')
        node(c, '12', '1', '--style', 'triplet,yoi', '--raw')
        same = all(open(os.path.join(a, f'{s}.vital'), 'rb').read() == open(os.path.join(b, f'{s}.vital'), 'rb').read()
                   for s in range(11, 15))
        check(same, 'the same seed makes the same patch, byte for byte (4 seeds, twice)')
        differ = open(os.path.join(a, '11.vital')).read() != open(os.path.join(c, '12.vital')).read()
        check(differ, 'another seed makes another patch')

        # 2. recipes valid; the effect order decodes as the engine reads it
        v = node('--validate')[0]
        for rid, errors in v['recipes'].items():
            check(not errors, f'recipe {rid} is valid' + (f': {errors}' if errors else ''))
        check(v['decoded'] == v['chain'], f'effect order {v["chain"]} encodes to {v["code"]} and back')

        made = []  # (label, file)
        for style in STYLES:
            out = os.path.join(tmp, style)
            for g in node(out, '1', str(args.seeds), '--style', style):
                made.append((f'{style} seed {g["seed"]} ({g["name"]})', os.path.join(out, f'{g["seed"]}.vital')))
        extremes = [
            ('blend triplet+metal', ['--style', 'triplet,metal', '--blend', '0.5']),
            ('all macros 0', ['--style', 'classic', '--aggression', '0', '--movement', '0', '--darkness', '0', '--rate', '0']),
            ('all macros 1', ['--style', 'square', '--aggression', '1', '--movement', '1', '--darkness', '1', '--rate', '1']),
        ] + [(f'basic {w}', ['--style', 'classic', '--source', f'basic:{w}']) for w in ('saw', 'square', 'pulse', 'sine-fm')]
        for label, extra in extremes:
            out = os.path.join(tmp, label.replace(' ', '_'))
            g = node(out, '7', '1', *extra)[0]
            made.append((f'{label} ({g["name"]})', os.path.join(out, '7.vital')))

        broken = node('--check', *[f for _, f in made])[0]
        for label, f in made:
            check(not broken[f], f'{label} keeps every hard rule' + (f': {broken[f]}' if broken[f] else ''))

        # 3. level, at C0-C3, by the desktop renderer
        for label, f in made:
            level_checks(f, tmp, label)

        # 4. every sound wobs at a riddim rate
        for label, f in made:
            depth, rate = wob(f, tmp)
            on_grid = rate is not None and any(abs(rate - r) < 0.08 * r for r in RIDDIM_RATES)
            check(depth >= 0.3 and on_grid, f'{label} wobs: growl movement {depth:.2f}, '
                  f'{"%.2f" % rate if rate else "no"} per beat')

        # 5. MUTATE
        src = made[0][1]
        mutated = os.path.join(tmp, 'mutated.vital')
        node('--mutate', src, mutated, '5', '0.15')
        check(not node('--check', mutated)[0][mutated], 'a mutation keeps every hard rule')
        x = render(src, 'C1', os.path.join(tmp, 'm0.wav'))
        y = render(mutated, 'C1', os.path.join(tmp, 'm1.wav'))
        n = min(len(x), len(y))
        diff = 10 * np.log10(np.mean((x[:n] - y[:n]) ** 2) / np.mean(x[:n] ** 2))
        check(-40 < diff < 3, f'a 15% mutation moves the sound ({diff:.1f} dB difference)')
        level_checks(mutated, tmp, 'the mutation')

    print(f'\n{len(FAILS)} failure(s)')
    return len(FAILS)


if __name__ == '__main__':
    sys.exit(main())
