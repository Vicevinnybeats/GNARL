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
 * Modified by Gnarl Audio, 2026: the drive chain - fold and crush stages
 * after Vital's drive stage (docs/design/phase2-07-drive-chain.md); the
 * curves' own oversampling (docs/design/riddim-04-grit.md).
 */

#pragma once

#include "synth_constants.h"
#include "synth_module.h"

namespace vital {

  class Distortion;
  class DigitalSvf;

  // GNARL: one 2x stage of a polyphase IIR halfband filter - two allpass
  // paths, the structure of Vital's IirHalfbandDecimator - used both ways:
  // up() makes two samples from one, down() one from two. The coefficients
  // alternate between the paths; they are an elliptic halfband's, designed
  // once when the plugin loads (distortion_module.cpp). 8 coefficients with
  // a transition band of 0.04 of the high rate: flat (+-0.001 dB) to 0.42
  // of the low rate, images and aliases 100 dB down or more.
  struct HalfbandCoefficients {
    static constexpr int kNumCoefficients = 8;
    static constexpr double kTransition = 0.04;
    HalfbandCoefficients();
    mono_float c[kNumCoefficients];
  };
  extern const HalfbandCoefficients kHalfbandCoefficients;

  class HalfbandStage {
    public:
      static constexpr int kNumCoefficients = HalfbandCoefficients::kNumCoefficients;

      HalfbandStage() { reset(); }

      void reset() {
        for (int i = 0; i < kNumCoefficients; ++i) {
          up_x_[i] = 0.0f;
          up_y_[i] = 0.0f;
          down_x_[i] = 0.0f;
          down_y_[i] = 0.0f;
        }
      }

      // One sample in, two out, the earlier first.
      force_inline void up(poly_float in, poly_float& first, poly_float& second) {
        poly_float even = in;
        poly_float odd = in;
        allpass(even, odd, up_x_, up_y_);
        first = even;
        second = odd;
      }

      // Two samples in, the earlier first; one out.
      force_inline poly_float down(poly_float first, poly_float second) {
        poly_float even = second;
        poly_float odd = first;
        allpass(even, odd, down_x_, down_y_);
        return (even + odd) * 0.5f;
      }

    private:
      force_inline void allpass(poly_float& even, poly_float& odd, poly_float* x, poly_float* y) {
        const mono_float* c = kHalfbandCoefficients.c;
        for (int i = 0; i < kNumCoefficients; i += 2) {
          poly_float in_even = even;
          even = (even - y[i]) * c[i] + x[i];
          x[i] = in_even;
          y[i] = even;

          poly_float in_odd = odd;
          odd = (odd - y[i + 1]) * c[i + 1] + x[i + 1];
          x[i + 1] = in_odd;
          y[i + 1] = odd;
        }
      }

      poly_float up_x_[kNumCoefficients];
      poly_float up_y_[kNumCoefficients];
      poly_float down_x_[kNumCoefficients];
      poly_float down_y_[kNumCoefficients];
  };

  // Up to 4x: two stages, each with its own state.
  class CurveOversampler {
    public:
      static constexpr int kMaxStages = 2;

      void reset() {
        for (HalfbandStage& stage : stages_)
          stage.reset();
      }

      // The same filters with no curve: what the dry of a MIX below 100%
      // goes through, so it carries the wet's delay (about 3.1 samples at
      // 2x, 4.6 at 4x) and the two do not comb (a -48 dB notch near 15 kHz
      // at 2x, -27 dB near 10 kHz at 4x, measured with MIX at 50%).
      force_inline poly_float align(poly_float in, int stages) {
        return process(in, stages, [](poly_float value) { return value; });
      }

      // in -> 2^stages samples, each through shape(sample), -> one sample.
      template<typename Shape>
      force_inline poly_float process(poly_float in, int stages, Shape shape) {
        poly_float a, b;
        stages_[0].up(in, a, b);
        if (stages == 1)
          return stages_[0].down(shape(a), shape(b));

        poly_float a1, a2, b1, b2;
        stages_[1].up(a, a1, a2);
        stages_[1].up(b, b1, b2);
        poly_float low_a = stages_[1].down(shape(a1), shape(a2));
        poly_float low_b = stages_[1].down(shape(b1), shape(b2));
        return stages_[0].down(low_a, low_b);
      }

    private:
      HalfbandStage stages_[kMaxStages];
  };

  class DistortionModule : public SynthModule {
    public:
      DistortionModule();
      virtual ~DistortionModule();

      virtual void init() override;
      virtual void setSampleRate(int sample_rate) override;
      virtual void setOversampleAmount(int oversample) override;
      virtual void processWithInput(const poly_float* audio_in, int num_samples) override;
      // Never cloned (effects are not per voice); folded_ owns a buffer.
      virtual Processor* clone() const override { VITAL_ASSERT(false); return nullptr; }
      virtual void hardReset() override;

      // GNARL: the slot holds a chain - Vital's drive stage (distortion_on),
      // then FOLD, then CRUSH - and runs while ANY of them is on. The effect
      // chain tells the module whether the drive stage itself is on.
      void setDriveStageOn(bool on) { drive_stage_on_ = on; }
      bool chainStageOn() const { return fold_on_->value() != 0.0f || crush_on_->value() != 0.0f; }

      // CRUSH's longest hold, in engine samples: 64 is a sample rate of
      // 1.4 kHz at 88.2 kHz (2x oversampling) - the grit end of a riddim
      // crush - reached at rate 100%. Rate 0% holds 1 sample: no effect.
      static constexpr mono_float kMaxCrushHold = 64.0f;
      static constexpr mono_float kMinCrushBits = 1.0f;
      static constexpr mono_float kMaxCrushBits = 16.0f;

      // TUBE: the drive stage's asymmetric curve, (tanh(x + b) - tanh(b)) /
      // (1 - tanh(b)^2) - slope 1 at zero, so it adds no gain of its own.
      // The bias makes the positive side flatten first: even harmonics, the
      // tube sound. 0.3 puts the limits at +0.78 and -1.41.
      static constexpr mono_float kTubeBias = 0.3f;
      // The asymmetry adds a DC offset that moves with the level; a one-pole
      // blocker at 10 Hz takes it out, below any bass note GNARL plays.
      static constexpr mono_float kTubeDcCutoff = 10.0f;

    protected:
      void distort(const poly_float* audio_in, int num_samples);
      void processTube(const poly_float* audio_in, int num_samples);
      int oversamplingStages();
      void distortOversampled(const poly_float* audio_in, int num_samples, int stages);
      void foldOversampled(const poly_float* audio_in, poly_float* folded, int num_samples, int stages);
      void processFold(int num_samples);
      void processCrush(int num_samples);

      Distortion* distortion_;
      Value* distortion_type_;
      Value* filter_order_;
      DigitalSvf* filter_;
      Output* distortion_mix_;
      poly_float mix_;

      bool drive_stage_on_;
      Value* fold_on_;
      Value* fold_type_;
      Value* fold_distortion_type_;
      Distortion* fold_;
      Output* fold_drive_;
      Output* fold_mix_;
      poly_float fold_mix_value_;
      Value* tube_on_;
      Output* drive_;
      poly_float tube_dc_in_;
      poly_float tube_dc_out_;
      Value* crush_on_;
      Value* crush_mode_;
      Output* crush_bits_;
      Output* crush_rate_;
      mono_float crush_step_;
      mono_float crush_period_;
      poly_float crush_hold_;
      mono_float crush_count_;

      Value* oversampling_;
      int oversampling_stages_;
      CurveOversampler drive_oversampler_;
      CurveOversampler fold_oversampler_;
      // Each stage's dry, through the same filters (CurveOversampler::align).
      CurveOversampler drive_dry_;
      CurveOversampler fold_dry_;
      bool drive_oversampled_;
      Output folded_;

      JUCE_LEAK_DETECTOR(DistortionModule)
  };
} // namespace vital

