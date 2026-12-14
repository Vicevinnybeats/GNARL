# The AI button: new timbres, the same wob

**Asked for** (the producer, 2026-12-14): the AI button should make sounds
like the producer's own riddim patches - "without changing the wobble rhythm,
just changing the wavetables, FM, filters". No sub, because the producer
makes it separately. The low end is left alone.

## What it does

The button grows four sounds from the sound that is **open**, or from Vinny
Bass 2 when the open sound cannot be read (saving off by licence).
`varyTimbre` (`ui/src/riddim/timbre.ts`) changes only these:

| What | How |
|---|---|
| osc 1 table | another of the 16 growl tables (all but Basic and Sine), 85% of the time at full strength, at a random place; otherwise the place moves |
| osc 2 table | the same, if osc 2 is on |
| warp | another kind (none, sync, formant, bend, squeeze) now and then; the amount either side |
| FM knob | moved if on; switched on (0.1-0.5) now and then |
| filter 1 | moved if on; now and then a new model: analog, diode, ladder, vowel, comb (key-tracked). The low pass stays at 75-115 semitones, so the growl passes |
| unison | detune moved; now and then 3-5 voices |
| sub | `mono_sub_on` off, and osc 3 off when it sits an octave or more down |

Everything else is the parent's, exactly. `isTimbreKey` lists the settings
it may write; `tests/test_timbre.py` checks forty variations per parent
against that list.

After a PICK, the next round grows from the picked sound with a smaller step
(strength `1 / (1 + 0.35 round)`, never below 0.25).

## Judging

Each round makes twelve. The page's engine (the matcher's workers,
`match-worker.js` `judge`) renders each at MIDI 39 (the producer's D#3 in FL)
for 1.8 s, held, and measures two things (`match-core.js` `timbre`):

- **Timbre:** the 24-band log-mel power averaged over the note (100-8000 Hz,
  dB re the loudest band). The rhythm does not count; the sound's make-up
  does.
- **Movement:** the standard deviation of the 10 ms power envelope over its
  mean.

A sound passes when it keeps at least 60% of its parent's movement, and its
timbre is within 11 dB of the nearest reference. The references are the
producer's Vinny bass 3, Vinny Bass 3 Crazy and Vinny Bass 4 crazy bass,
kept as numbers only (`tools/timbre_ai.mjs --references`). Measured on that
scale:

- the three references are 5.6-14.1 dB apart;
- GNARL's wob presets sit 3.6-9.8 dB from the nearest reference;
- Riddim Sub, a held sub, sits 16.7-18.9 dB away.

So the likeness check keeps a growl a growl. It does not make a sound sound
like one particular reference. The movement check is what keeps the wob.

The four shown are the passing sounds closest to the references, one per
table where possible. Fewer than four passing (it has not happened on the
producer's patches: 6-12 of 12 pass) are topped up with the best of the
rest. Each is then levelled to -6 dBFS peak over C0-C3.

## Measured

`python3 tests/test_timbre.py --parents <the producer's three .vital>`
renders every shown sound with the desktop renderer and checks:

- its growl movement is at least 60% of the parent's;
- it wobs in the parent's pattern (`tools/measure.py`).

**"The same pattern" is not "the same loudest line."** Vinny Bass 3 Crazy
gates at 1/2 a beat with LFO 1 moving the warp at 2 a beat. Its loudest
modulation line is the LFO's, and with another table often the gate's. The
check is therefore that the child's fundamental is a whole multiple or
fraction of the parent's, and that the parent's line is present. It fails a
1/8T child of a 1/8 parent.

Negative controls: Riddim Sub is judged unlike the references, and the parent
with its modulation off is judged not to move.
