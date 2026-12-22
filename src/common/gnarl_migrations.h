/* Copyright 2026 Gnarl Audio
 *
 * GNARL is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 */

#pragma once

#include "json/json.h"

namespace gnarl {
  // A parameter whose DEFAULT is right for a new patch but would change how
  // an older patch sounds is listed here with the value that patch meant.
  // A patch that lacks the name is given that value before its controls are
  // loaded - by LoadSave::jsonToState in the plugin and the renderer, and by
  // loadState in wasm/gnarl_web.cpp, which both include this one list.
  //
  // wobble_retrigger: new patches restart the wobble on each note; every
  // patch before 1.0.7 had it locked to the transport grid.
  // compressor_after_distortion: new patches run the OTT straight after the
  // drive chain; every older patch ran the effects in its own saved order.
  inline void applyLegacyDefaults(nlohmann::json& settings) {
    static const struct { const char* name; float value; } kLegacy[] = {
      { "wobble_retrigger", 0.0f },
      { "compressor_after_distortion", 0.0f },
    };
    if (!settings.is_object())
      return;
    for (const auto& legacy : kLegacy) {
      if (!settings.count(legacy.name))
        settings[legacy.name] = legacy.value;
    }
  }
} // namespace gnarl
