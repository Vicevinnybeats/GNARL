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

#include "compressor_module.h"

#include "compressor.h"

#include <cmath>

namespace vital {
  namespace {
    // 0 dB is exactly 1, so a gain left at 0 dB is a straight wire.
    force_inline mono_float gainMult(mono_float db) {
      return db == 0.0f ? 1.0f : std::pow(10.0f, db * (1.0f / 20.0f));
    }

    // A crossover is stored as log2 Hz. Its default is log2 of Vital's fixed
    // frequency, and exp2 of that lands within a rounding of it: snap, so a
    // patch at the default filters with exactly Vital's coefficients. The cap
    // keeps the bilinear warp below Nyquist at any rate.
    force_inline mono_float crossoverHz(mono_float log2_hz, mono_float vital_hz, mono_float sample_rate) {
      mono_float hz = std::exp2(log2_hz);
      if (std::abs(hz - vital_hz) < 0.01f)
        return vital_hz;
      return std::min(hz, 0.45f * sample_rate);
    }
  } // namespace

  CompressorModule::CompressorModule() : SynthModule(0, kNumOutputs), compressor_(nullptr),
      input_gain_(nullptr), output_gain_(nullptr), low_cutoff_(nullptr), high_cutoff_(nullptr),
      input_mult_(1.0f), output_mult_(1.0f), gains_started_(false) { }

  CompressorModule::~CompressorModule() {
  }

  void CompressorModule::init() {
    compressor_ = new MultibandCompressor();
    compressor_->useOutput(output(kAudio), MultibandCompressor::kAudio);
    compressor_->useOutput(output(kLowInputMeanSquared), MultibandCompressor::kLowInputMeanSquared);
    compressor_->useOutput(output(kBandInputMeanSquared), MultibandCompressor::kBandInputMeanSquared);
    compressor_->useOutput(output(kHighInputMeanSquared), MultibandCompressor::kHighInputMeanSquared);
    compressor_->useOutput(output(kLowOutputMeanSquared), MultibandCompressor::kLowOutputMeanSquared);
    compressor_->useOutput(output(kBandOutputMeanSquared), MultibandCompressor::kBandOutputMeanSquared);
    compressor_->useOutput(output(kHighOutputMeanSquared), MultibandCompressor::kHighOutputMeanSquared);
    addIdleProcessor(compressor_);

    Output* compressor_attack = createMonoModControl("compressor_attack");
    Output* compressor_release = createMonoModControl("compressor_release");
    Output* compressor_low_gain = createMonoModControl("compressor_low_gain");
    Output* compressor_band_gain = createMonoModControl("compressor_band_gain");
    Output* compressor_high_gain = createMonoModControl("compressor_high_gain");

    Value* compressor_enabled_bands = createBaseControl("compressor_enabled_bands");

    input_gain_ = createMonoModControl("compressor_input_gain");
    output_gain_ = createMonoModControl("compressor_output_gain");
    low_cutoff_ = createBaseControl("compressor_low_cutoff");
    high_cutoff_ = createBaseControl("compressor_high_cutoff");

    Value* compressor_low_upper_ratio = createBaseControl("compressor_low_upper_ratio");
    Value* compressor_band_upper_ratio = createBaseControl("compressor_band_upper_ratio");
    Value* compressor_high_upper_ratio = createBaseControl("compressor_high_upper_ratio");
    Value* compressor_low_lower_ratio = createBaseControl("compressor_low_lower_ratio");
    Value* compressor_band_lower_ratio = createBaseControl("compressor_band_lower_ratio");
    Value* compressor_high_lower_ratio = createBaseControl("compressor_high_lower_ratio");

    Value* compressor_low_upper_threshold = createBaseControl("compressor_low_upper_threshold");
    Value* compressor_band_upper_threshold = createBaseControl("compressor_band_upper_threshold");
    Value* compressor_high_upper_threshold = createBaseControl("compressor_high_upper_threshold");
    Value* compressor_low_lower_threshold = createBaseControl("compressor_low_lower_threshold");
    Value* compressor_band_lower_threshold = createBaseControl("compressor_band_lower_threshold");
    Value* compressor_high_lower_threshold = createBaseControl("compressor_high_lower_threshold");

    Output* compressor_mix = createMonoModControl("compressor_mix");

    compressor_->plug(compressor_mix, MultibandCompressor::kMix);
    compressor_->plug(compressor_attack, MultibandCompressor::kAttack);
    compressor_->plug(compressor_release, MultibandCompressor::kRelease);
    compressor_->plug(compressor_low_gain, MultibandCompressor::kLowOutputGain);
    compressor_->plug(compressor_band_gain, MultibandCompressor::kBandOutputGain);
    compressor_->plug(compressor_high_gain, MultibandCompressor::kHighOutputGain);
    compressor_->plug(compressor_enabled_bands, MultibandCompressor::kEnabledBands);

    compressor_->plug(compressor_low_upper_ratio, MultibandCompressor::kLowUpperRatio);
    compressor_->plug(compressor_band_upper_ratio, MultibandCompressor::kBandUpperRatio);
    compressor_->plug(compressor_high_upper_ratio, MultibandCompressor::kHighUpperRatio);
    compressor_->plug(compressor_low_lower_ratio, MultibandCompressor::kLowLowerRatio);
    compressor_->plug(compressor_band_lower_ratio, MultibandCompressor::kBandLowerRatio);
    compressor_->plug(compressor_high_lower_ratio, MultibandCompressor::kHighLowerRatio);

    compressor_->plug(compressor_low_upper_threshold, MultibandCompressor::kLowUpperThreshold);
    compressor_->plug(compressor_band_upper_threshold, MultibandCompressor::kBandUpperThreshold);
    compressor_->plug(compressor_high_upper_threshold, MultibandCompressor::kHighUpperThreshold);
    compressor_->plug(compressor_low_lower_threshold, MultibandCompressor::kLowLowerThreshold);
    compressor_->plug(compressor_band_lower_threshold, MultibandCompressor::kBandLowerThreshold);
    compressor_->plug(compressor_high_lower_threshold, MultibandCompressor::kHighLowerThreshold);

    SynthModule::init();
  }

  void CompressorModule::setSampleRate(int sample_rate) {
    SynthModule::setSampleRate(sample_rate);
    compressor_->setSampleRate(sample_rate);
  }

  void CompressorModule::setOversampleAmount(int oversample) {
    gained_input_.ensureBufferSize(kMaxBufferSize * oversample);
    SynthModule::setOversampleAmount(oversample);
  }

  void CompressorModule::processWithInput(const poly_float* audio_in, int num_samples) {
    SynthModule::process(num_samples);

    mono_float sample_rate = getSampleRate();
    compressor_->setCrossovers(
        crossoverHz(low_cutoff_->value(), MultibandCompressor::kDefaultLowCrossover, sample_rate),
        crossoverHz(high_cutoff_->value(), MultibandCompressor::kDefaultHighCrossover, sample_rate));

    // The first block after a start or reset begins at the targets, so its
    // sound does not depend on its length.
    mono_float target_in = gainMult(input_gain_->buffer[0][0]);
    mono_float target_out = gainMult(output_gain_->buffer[0][0]);
    if (!gains_started_) {
      input_mult_ = target_in;
      output_mult_ = target_out;
      gains_started_ = true;
    }

    const poly_float* source = audio_in;
    if (input_mult_ != 1.0f || target_in != 1.0f) {
      mono_float mult = input_mult_;
      mono_float delta = (target_in - input_mult_) * (1.0f / num_samples);
      poly_float* gained = gained_input_.buffer;
      for (int i = 0; i < num_samples; ++i) {
        mult += delta;
        gained[i] = audio_in[i] * mult;
      }
      source = gained;
    }
    input_mult_ = target_in;

    compressor_->processWithInput(source, num_samples);

    if (output_mult_ != 1.0f || target_out != 1.0f) {
      mono_float mult = output_mult_;
      mono_float delta = (target_out - output_mult_) * (1.0f / num_samples);
      poly_float* audio_out = output(kAudio)->buffer;
      for (int i = 0; i < num_samples; ++i) {
        mult += delta;
        audio_out[i] *= mult;
      }
    }
    output_mult_ = target_out;
  }

  void CompressorModule::enable(bool enable) {
    SynthModule::enable(enable);
    if (!enable) {
      compressor_->reset(constants::kFullMask);
      gains_started_ = false;
    }
  }

  void CompressorModule::hardReset() {
    compressor_->reset(constants::kFullMask);
    gains_started_ = false;
  }
} // namespace vital
