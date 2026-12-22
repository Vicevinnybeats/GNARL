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

#include "distortion_module.h"

#include "distortion.h"
#include "digital_svf.h"

#include <cmath>

namespace vital {
  namespace {
    // Computed when the plugin loads, never on the audio thread: a function-
    // local static would be initialised on its first call, behind a lock.
    const mono_float kTubeBiasTanh = std::tanh(DistortionModule::kTubeBias);

    // The elliptic halfband's two-path allpass coefficients, from the
    // closed-form design for a given order and transition band (the
    // Jacobi-nome series of the polyphase IIR halfband, as in de Soras'
    // HIIR). Runs once, when the plugin loads.
    double nomeNumerator(double q, int order, int c) {
      double sum = 0.0;
      double sign = 1.0;
      double term = 0.0;
      int i = 0;
      do {
        term = std::pow(q, i * (i + 1)) * std::sin((2 * i + 1) * c * kPi / order) * sign;
        sum += term;
        sign = -sign;
        ++i;
      } while (std::abs(term) > 1e-100);
      return sum;
    }

    double nomeDenominator(double q, int order, int c) {
      double sum = 0.0;
      double sign = -1.0;
      double term = 0.0;
      int i = 1;
      do {
        term = std::pow(q, i * i) * std::cos(2 * i * c * kPi / order) * sign;
        sum += term;
        sign = -sign;
        ++i;
      } while (std::abs(term) > 1e-100);
      return sum;
    }

    // Vital's curves (Distortion::getDrivenValue): soft clip, hard clip,
    // linear fold and sine fold. Bit crush and downsample quantise time;
    // oversampling would change what they do rather than clean them.
    force_inline bool isCurve(int type) {
      return type == Distortion::kSoftClip || type == Distortion::kHardClip ||
             type == Distortion::kLinearFold || type == Distortion::kSinFold;
    }
  } // namespace

  HalfbandCoefficients::HalfbandCoefficients() {
    const int order = 2 * kNumCoefficients + 1;
    double k = std::tan((1.0 - 2.0 * kTransition) * kPi / 4.0);
    k *= k;
    double k_root = std::pow(1.0 - k * k, 0.25);
    double e = 0.5 * (1.0 - k_root) / (1.0 + k_root);
    double e4 = e * e * e * e;
    double q = e * (1.0 + e4 * (2.0 + e4 * (15.0 + 150.0 * e4)));

    for (int i = 0; i < kNumCoefficients; ++i) {
      double numerator = nomeNumerator(q, order, i + 1) * std::pow(q, 0.25);
      double denominator = nomeDenominator(q, order, i + 1) + 0.5;
      double w = numerator / denominator;
      double w2 = w * w;
      double x = std::sqrt((1.0 - w2 * k) * (1.0 - w2 / k)) / (1.0 + w2);
      c[i] = static_cast<mono_float>((1.0 - x) / (1.0 + x));
    }
  }

  const HalfbandCoefficients kHalfbandCoefficients;

  DistortionModule::DistortionModule() :
      SynthModule(0, 1), distortion_(nullptr), distortion_type_(nullptr), filter_(nullptr), mix_(0.0f),
      drive_stage_on_(true), tube_on_(nullptr), drive_(nullptr), tube_dc_in_(0.0f), tube_dc_out_(0.0f), fold_on_(nullptr), fold_type_(nullptr), fold_distortion_type_(nullptr),
      fold_(nullptr), fold_drive_(nullptr), fold_mix_(nullptr), fold_mix_value_(0.0f), crush_on_(nullptr),
      crush_mode_(nullptr), crush_bits_(nullptr),
      crush_rate_(nullptr), crush_step_(0.0f), crush_period_(1.0f), crush_hold_(0.0f), crush_count_(0.0f),
      oversampling_(nullptr), oversampling_stages_(0), drive_oversampled_(false) { }

  DistortionModule::~DistortionModule() {
  }

  void DistortionModule::init() {
    distortion_ = new Distortion();
    distortion_->useOutput(output());
    addIdleProcessor(distortion_);

    Value* distortion_type = createBaseControl("distortion_type");
    distortion_type_ = distortion_type;
    Output* distortion_drive = createMonoModControl("distortion_drive", true, true);
    drive_ = distortion_drive;
    tube_on_ = createBaseControl("distortion_tube");
    distortion_mix_ = createMonoModControl("distortion_mix");

    distortion_->plug(distortion_type, Distortion::kType);
    distortion_->plug(distortion_drive, Distortion::kDrive);

    filter_order_ = createBaseControl("distortion_filter_order");
    Output* midi_cutoff = createMonoModControl("distortion_filter_cutoff", true, true);
    Output* resonance = createMonoModControl("distortion_filter_resonance");
    Output* blend = createMonoModControl("distortion_filter_blend");

    filter_ = new DigitalSvf();
    filter_->useOutput(output());
    filter_->plug(midi_cutoff, DigitalSvf::kMidiCutoff);
    filter_->plug(resonance, DigitalSvf::kResonance);
    filter_->plug(blend, DigitalSvf::kPassBlend);
    filter_->setDriveCompensation(false);
    filter_->setBasic(true);
    addIdleProcessor(filter_);

    // GNARL: FOLD is Vital's own fold (the same Distortion processor, type
    // sine or linear fold), with its own drive and mix. Rates as the drive
    // stage's: drive audio-rate smoothed, mix block-rate ramped.
    fold_on_ = createBaseControl("distortion_fold_on");
    fold_type_ = createBaseControl("distortion_fold_type");
    fold_distortion_type_ = new Value(Distortion::kSinFold);
    addIdleProcessor(fold_distortion_type_);
    fold_ = new Distortion();
    fold_->plug(fold_distortion_type_, Distortion::kType);
    fold_drive_ = createMonoModControl("distortion_fold_drive", true, true);
    fold_->plug(fold_drive_, Distortion::kDrive);
    addIdleProcessor(fold_);
    fold_mix_ = createMonoModControl("distortion_fold_mix");

    // CRUSH: bits and a sample hold, block-rate, ramped across the block.
    crush_on_ = createBaseControl("distortion_crush_on");
    crush_mode_ = createBaseControl("distortion_crush_mode");
    crush_bits_ = createMonoModControl("distortion_crush_bits");
    crush_rate_ = createMonoModControl("distortion_crush_rate");

    // The curves' oversampling: 0, 1 or 2 halfband stages. Block rate.
    oversampling_ = createBaseControl("distortion_oversampling");

    SynthModule::init();
  }

  void DistortionModule::setSampleRate(int sample_rate) {
    SynthModule::setSampleRate(sample_rate);
    distortion_->setSampleRate(sample_rate);
    filter_->setSampleRate(sample_rate);
    fold_->setSampleRate(sample_rate);
  }

  void DistortionModule::setOversampleAmount(int oversample) {
    folded_.ensureBufferSize(kMaxBufferSize * oversample);
    SynthModule::setOversampleAmount(oversample);
  }

  void DistortionModule::hardReset() {
    SynthModule::hardReset();
    tube_dc_in_ = 0.0f;
    tube_dc_out_ = 0.0f;
    crush_hold_ = 0.0f;
    crush_count_ = 0.0f;
    drive_oversampler_.reset();
    fold_oversampler_.reset();
    drive_dry_.reset();
    fold_dry_.reset();
  }

  void DistortionModule::processWithInput(const poly_float* audio_in, int num_samples) {
    SynthModule::process(num_samples);
    poly_float* audio_out = output()->buffer;

    // A change of oversampling starts the filters from silence rather than
    // from a state built at another rate.
    int stages = utils::iclamp(static_cast<int>(oversampling_->value() + 0.5f), 0, CurveOversampler::kMaxStages);
    if (stages != oversampling_stages_) {
      drive_oversampler_.reset();
      fold_oversampler_.reset();
      drive_dry_.reset();
      fold_dry_.reset();
      oversampling_stages_ = stages;
    }

    // GNARL: with only FOLD or CRUSH on, the drive stage passes the audio on
    // untouched.
    if (!drive_stage_on_)
      utils::copyBuffer(audio_out, audio_in, num_samples);
    else {
      if (filter_order_->output()->buffer[0][0] < 1.0f)
        distort(audio_in, num_samples);
      else if (filter_order_->output()->buffer[0][0] > 1.0f) {
        distort(audio_in, num_samples);
        filter_->processWithInput(output()->buffer, num_samples);
      }
      else {
        filter_->processWithInput(audio_in, num_samples);
        distort(output()->buffer, num_samples);
      }

      poly_float current_mix = mix_;
      mix_ = utils::clamp(distortion_mix_->buffer[0], 0.0f, 1.0f);
      poly_float delta_mix = (mix_ - current_mix) * (1.0f / num_samples);

      // An oversampled curve is the filters' delay late: its dry is too.
      if (drive_oversampled_) {
        for (int i = 0; i < num_samples; ++i) {
          current_mix += delta_mix;
          poly_float dry = drive_dry_.align(audio_in[i], oversampling_stages_);
          audio_out[i] = utils::interpolate(dry, audio_out[i], current_mix);
        }
      }
      else {
        for (int i = 0; i < num_samples; ++i) {
          current_mix += delta_mix;
          audio_out[i] = utils::interpolate(audio_in[i], audio_out[i], current_mix);
        }
      }
    }

    if (fold_on_->value())
      processFold(num_samples);
    if (crush_on_->value())
      processCrush(num_samples);
  }

  // The drive stage: Vital's distortion, or GNARL's TUBE in its place.
  void DistortionModule::distort(const poly_float* audio_in, int num_samples) {
    int type = static_cast<int>(distortion_type_->value());
    bool curve = tube_on_->value() || isCurve(type);
    bool oversampled = oversampling_stages_ > 0 && curve;
    // A curve switched on starts both filters from silence together.
    if (oversampled && !drive_oversampled_) {
      drive_oversampler_.reset();
      drive_dry_.reset();
    }
    drive_oversampled_ = oversampled;
    if (oversampled)
      distortOversampled(audio_in, num_samples, oversampling_stages_);
    else if (tube_on_->value())
      processTube(audio_in, num_samples);
    else
      distortion_->processWithInput(audio_in, num_samples);
  }

  // The drive stage's curve at 2x or 4x: each sample is interpolated up,
  // shaped there with that sample's drive, and filtered back down. TUBE's DC
  // blocker runs after, at the engine rate, as at 1x.
  void DistortionModule::distortOversampled(const poly_float* audio_in, int num_samples, int stages) {
    const poly_float* drive = drive_->buffer;
    poly_float* audio_out = output()->buffer;

    if (tube_on_->value()) {
      const mono_float bias_tanh = kTubeBiasTanh;
      const mono_float slope = 1.0f / (1.0f - bias_tanh * bias_tanh);
      mono_float pole = 1.0f - 2.0f * kPi * kTubeDcCutoff / getSampleRate();
      poly_float dc_in = tube_dc_in_;
      poly_float dc_out = tube_dc_out_;
      for (int i = 0; i < num_samples; ++i) {
        poly_float scale = Distortion::driveDbScale(drive[i]);
        poly_float shaped = drive_oversampler_.process(audio_in[i], stages, [&](poly_float value) {
          return (futils::tanh(value * scale + kTubeBias) - bias_tanh) * slope;
        });
        dc_out = shaped - dc_in + dc_out * pole;
        dc_in = shaped;
        audio_out[i] = dc_out;
      }
      tube_dc_in_ = dc_in;
      tube_dc_out_ = dc_out;
      return;
    }

    int type = static_cast<int>(distortion_type_->value());
    for (int i = 0; i < num_samples; ++i) {
      poly_float scale = Distortion::driveDbScale(drive[i]);
      audio_out[i] = drive_oversampler_.process(audio_in[i], stages, [&](poly_float value) {
        return Distortion::getDrivenValue(type, value, scale);
      });
    }
  }

  void DistortionModule::foldOversampled(const poly_float* audio_in, poly_float* folded, int num_samples,
                                         int stages) {
    int type = fold_type_->value() ? Distortion::kLinearFold : Distortion::kSinFold;
    const poly_float* drive = fold_drive_->buffer;
    for (int i = 0; i < num_samples; ++i) {
      poly_float scale = Distortion::driveDbScale(drive[i]);
      folded[i] = fold_oversampler_.process(audio_in[i], stages, [&](poly_float value) {
        return Distortion::getDrivenValue(type, value, scale);
      });
    }
  }

  // The drive in dB is the same smoothed control Vital's stage reads, scaled
  // the same way (Distortion::driveDbScale), so DRIVE means the same thing.
  void DistortionModule::processTube(const poly_float* audio_in, int num_samples) {
    const mono_float bias_tanh = kTubeBiasTanh;
    const mono_float slope = 1.0f / (1.0f - bias_tanh * bias_tanh);
    mono_float pole = 1.0f - 2.0f * kPi * kTubeDcCutoff / getSampleRate();
    const poly_float* drive = drive_->buffer;
    poly_float* audio_out = output()->buffer;
    poly_float dc_in = tube_dc_in_;
    poly_float dc_out = tube_dc_out_;

    for (int i = 0; i < num_samples; ++i) {
      poly_float driven = audio_in[i] * Distortion::driveDbScale(drive[i]);
      poly_float shaped = (futils::tanh(driven + kTubeBias) - bias_tanh) * slope;
      dc_out = shaped - dc_in + dc_out * pole;
      dc_in = shaped;
      audio_out[i] = dc_out;
    }

    tube_dc_in_ = dc_in;
    tube_dc_out_ = dc_out;
  }

  // The same steps as the drive stage above, so FOLD alone renders exactly
  // as Vital's single stage does with a fold type (tests/test_drive_chain.py).
  void DistortionModule::processFold(int num_samples) {
    fold_distortion_type_->set(fold_type_->value() ? Distortion::kLinearFold : Distortion::kSinFold);
    poly_float* audio = output()->buffer;
    const poly_float* folded = nullptr;
    if (oversampling_stages_ > 0) {
      foldOversampled(audio, folded_.buffer, num_samples, oversampling_stages_);
      folded = folded_.buffer;
    }
    else {
      fold_->processWithInput(audio, num_samples);
      folded = fold_->output(Distortion::kAudioOut)->buffer;
    }

    poly_float current_mix = fold_mix_value_;
    fold_mix_value_ = utils::clamp(fold_mix_->buffer[0], 0.0f, 1.0f);
    poly_float delta_mix = (fold_mix_value_ - current_mix) * (1.0f / num_samples);
    if (oversampling_stages_ > 0) {
      for (int i = 0; i < num_samples; ++i) {
        current_mix += delta_mix;
        poly_float dry = fold_dry_.align(audio[i], oversampling_stages_);
        audio[i] = utils::interpolate(dry, folded[i], current_mix);
      }
    }
    else {
      for (int i = 0; i < num_samples; ++i) {
        current_mix += delta_mix;
        audio[i] = utils::interpolate(audio[i], folded[i], current_mix);
      }
    }
  }

  // Quantise to 2^bits levels over -1..1, then hold each quantised sample
  // for `period` engine samples. HARD rounds to the nearest level; SOFT
  // keeps the same levels but crosses between them on a smoothstep
  // (3f^2 - 2f^3), so each step's edge is a curve, not a jump: the levels
  // still sound, the top end the jumps add does not. Bits and period ramp across the block; the
  // hold counter carries over, so the result does not depend on block size.
  void DistortionModule::processCrush(int num_samples) {
    mono_float bits = utils::clamp(crush_bits_->buffer[0][0], kMinCrushBits, kMaxCrushBits);
    mono_float rate = utils::clamp(crush_rate_->buffer[0][0], 0.0f, 1.0f);
    mono_float target_step = std::exp2(1.0f - bits);
    mono_float target_period = std::exp2(rate * std::log2(kMaxCrushHold));
    // First use: start at the targets rather than ramping from nothing,
    // which would make the first block's sound depend on its length.
    if (crush_step_ <= 0.0f) {
      crush_step_ = target_step;
      crush_period_ = target_period;
    }

    mono_float delta_step = (target_step - crush_step_) / num_samples;
    mono_float delta_period = (target_period - crush_period_) / num_samples;
    mono_float step = crush_step_;
    mono_float period = crush_period_;
    mono_float count = crush_count_;
    poly_float hold = crush_hold_;
    poly_float* audio = output()->buffer;
    bool soft = crush_mode_->value() != 0.0f;

    for (int i = 0; i < num_samples; ++i) {
      step += delta_step;
      period += delta_period;
      count += 1.0f;
      if (count >= period) {
        count -= period;
        if (soft) {
          poly_float position = audio[i] * (1.0f / step);
          poly_float level = utils::floor(position);
          poly_float fraction = position - level;
          poly_float eased = fraction * fraction * (poly_float(3.0f) - fraction * 2.0f);
          hold = (level + eased) * step;
        }
        else
          hold = utils::round(audio[i] * (1.0f / step)) * step;
      }
      audio[i] = hold;
    }

    crush_step_ = target_step;
    crush_period_ = target_period;
    crush_count_ = count;
    crush_hold_ = hold;
  }
} // namespace vital
