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
 * Modified by Gnarl Audio, 2026: In and Out gain, adjustable crossovers
 * (docs/design/riddim-04-grit.md).
 */

#pragma once

#include "synth_constants.h"
#include "synth_module.h"

namespace vital {

  class MultibandCompressor;

  class CompressorModule : public SynthModule {
    public:
      enum {
        kAudio,
        kLowInputMeanSquared,
        kBandInputMeanSquared,
        kHighInputMeanSquared,
        kLowOutputMeanSquared,
        kBandOutputMeanSquared,
        kHighOutputMeanSquared,
        kNumOutputs
      };

      CompressorModule();
      virtual ~CompressorModule();

      virtual void init() override;
      virtual void setSampleRate(int sample_rate) override;
      virtual void processWithInput(const poly_float* audio_in, int num_samples) override;
      virtual void setOversampleAmount(int oversample) override;
      virtual void enable(bool enable) override;
      virtual void hardReset() override;
      // Never cloned (effects are not per voice); gained_input_ owns a buffer.
      virtual Processor* clone() const override { VITAL_ASSERT(false); return nullptr; }

    protected:
      MultibandCompressor* compressor_;

      // GNARL: OTT's In and Out (block rate, ramped across the block) and
      // the crossovers (block rate). In is applied into gained_input_, so the
      // source buffer is never written.
      Output* input_gain_;
      Output* output_gain_;
      Value* low_cutoff_;
      Value* high_cutoff_;
      Output gained_input_;
      mono_float input_mult_;
      mono_float output_mult_;
      bool gains_started_;

      JUCE_LEAK_DETECTOR(CompressorModule)
  };
} // namespace vital

