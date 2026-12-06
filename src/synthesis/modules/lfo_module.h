/* Copyright 2013-2019 Matt Tytel
 *
 * vital is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * vital is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with vital.  If not, see <http://www.gnu.org/licenses/>.
 *
 * Modified by Gnarl Audio, 2026: WobbleRate and WobbleModule
 * added (the riddim wobble macro, docs/design/phase2-01-wobble.md);
 * the full rate list, retrigger, Wobble Amount and the mod wheel rate
 * (docs/design/riddim-01-wobble.md).
 */

#pragma once

#include "synth_module.h"
#include "operators.h"

class LineGenerator;

namespace vital {
  class SynthLfo;

  class LfoModule : public SynthModule {
    public:
      enum {
        kNoteTrigger,
        kNoteCount,
        kMidi,
        kNumInputs
      };

      enum {
        kValue,
        kOscPhase,
        kOscFrequency,
        kNumOutputs
      };

      LfoModule(const std::string& prefix, LineGenerator* line_generator, const Output* beats_per_second);
      virtual ~LfoModule() { }

      void init() override;
      virtual Processor* clone() const override { return new LfoModule(*this); }
      void correctToTime(double seconds) override;
      void setControlRate(bool control_rate) override;

    protected:
      std::string prefix_;
      SynthLfo* lfo_;
      const Output* beats_per_second_;

      JUCE_LEAK_DETECTOR(LfoModule)
  };

  // GNARL: the wobble rate is ONE parameter, because Vital's tempo sync is two
  // (a division index and a triplet/dotted mode) and 1/8T needs both. A macro
  // turning the division alone steps 1/4 -> 1/8 -> 1/16 and skips the triplet.
  // Block-rate: one frequency per block, like TempoChooser.
  class WobbleRate : public Processor {
    public:
      enum {
        kRate,
        kBeatsPerSecond,
        kTempo,
        kWheelTempo,
        kModWheel,
        kReset,
        kNumInputs
      };

      // Cycles per BEAT for each wobble_rate index: 1/4, 1/8, 1/8T, 1/16.
      // APPEND ONLY - a preset stores the index, so inserting a rate would
      // repoint every saved patch that uses a later one.
      static constexpr int kNumRates = 4;
      static constexpr mono_float kCyclesPerBeat[kNumRates] = { 1.0f, 2.0f, 3.0f, 4.0f };

      // Cycles per beat for each wobble_tempo / wobble_wheel_tempo index, in
      // step with strings::kWobbleTempoNames. Index 0 is not a rate: for
      // wobble_tempo it defers to wobble_rate, for the wheel it is off.
      // Triplet = 3/2 of the straight value, dotted = 2/3. APPEND ONLY.
      static constexpr int kNumTempos = 15;
      static constexpr mono_float kTempoCyclesPerBeat[kNumTempos] = {
        0.0f,
        0.25f, 1.0f / 3.0f, 0.5f, 2.0f / 3.0f, 0.75f, 1.0f, 4.0f / 3.0f, 1.5f,
        2.0f, 8.0f / 3.0f, 3.0f, 4.0f, 6.0f, 8.0f
      };

      WobbleRate() : Processor(kNumInputs, 1, true), wheel_latched_(0.0f) { }
      virtual Processor* clone() const override { return new WobbleRate(*this); }
      void process(int num_samples) override;

    private:
      // Per voice: 1 where the mod wheel was at or above half as the note
      // started. Note-rate: read only on a note's trigger.
      poly_float wheel_latched_;

      JUCE_LEAK_DETECTOR(WobbleRate)
  };

  // GNARL: wobble_retrigger (0 Grid, 1 Note) as SynthLfo's sync type.
  // Block-rate.
  class WobbleSyncType : public Processor {
    public:
      WobbleSyncType() : Processor(1, 1, true) { }
      virtual Processor* clone() const override { return new WobbleSyncType(*this); }
      bool hasState() const override { return false; }
      void process(int num_samples) override;

    private:
      JUCE_LEAK_DETECTOR(WobbleSyncType)
  };

  // GNARL: a tempo-synced LFO whose phase is taken from the host transport,
  // so every note's wobble lands on the grid rather than restarting wherever
  // the note began. Its shape is a LineGenerator, drawn like any LFO's.
  class WobbleModule : public SynthModule {
    public:
      enum {
        kNoteTrigger,
        kNoteCount,
        kModWheel,
        kNumInputs
      };

      enum {
        kValue,
        kOscPhase,
        kOscFrequency,
        kNumOutputs
      };

      WobbleModule(LineGenerator* line_generator, const Output* beats_per_second);
      virtual ~WobbleModule() { }

      void init() override;
      virtual Processor* clone() const override { return new WobbleModule(*this); }
      void correctToTime(double seconds) override;

      // MUST forward to the inner SynthLfo, exactly as LfoModule does. The
      // first build did not: setControlRate(true) in the constructor reached
      // the module and not the LFO inside it, so the LFO ran at audio rate
      // while the route read only the first sample of each block - a
      // sample-and-hold stepping once per block. Measured: the wobble matched
      // Vital's own LFO to -59 dB at block 1 and to only -11 dB at block 128.
      void setControlRate(bool control_rate) override;

    protected:
      SynthLfo* lfo_;
      // wobble_amount, applied to the LFO's value on its way out.
      SmoothMultiply* amount_;
      const Output* beats_per_second_;

      JUCE_LEAK_DETECTOR(WobbleModule)
  };
} // namespace vital

