/* Copyright 2026 Gnarl Audio
 *
 * GNARL is free software: you can redistribute it and/or modify it under the
 * terms of the GNU General Public License as published by the Free Software
 * Foundation, either version 3 of the License, or (at your option) any later
 * version. See LICENSE.
 */

#include "web_panel.h"

#include "GnarlUiData.h"
#include "host_keys.h"
#include "line_generator.h"
#include "load_save.h"
#include "synth_constants.h"
#include "synth_module.h"
#include "synth_plugin.h"
#include "value_bridge.h"
#include "wavetable_creator.h"

// The page talks to this class through JUCE's native integration:
//
//   page -> here   gnarlConnect(names)          a native function; returns the
//                                               current value and display text
//                                               of every engine name the page
//                                               binds, and which are stepped
//                  gnarlSet {name, value}       value is the host's 0..1
//                  gnarlGesture {name, begin}   a knob grabbed / released
//                  gnarlNote {note, on}         play a note (hold the scope)
//                  gnarlWobbleShape {kind, points} or {kind: 'line', line}
//                  gnarlRoute {source, destination, amount}   set a matrix
//                                               connection (amount -1..1), or
//                                               remove it with remove: true
//                  gnarlClassic {}              show Vital's editor
//                  gnarlLicenceKey {key}        store a licence key and check it
//                  gnarlPresetFactory {name, patch} or {name, shape, settings}
//                                               a starting sound: a full
//                                               patch (presets/*.vital), or
//                                               the init patch, each setting
//                                               by name in engine units, and
//                                               the wobble shape (ui/src/web/
//                                               factory.json)
//                  gnarlPresetInit {}           the init patch
//                  gnarlPresetSave {name}       the current patch as .vital
//                                               JSON, for preset sync (ui/src/
//                                               sync.ts); answered by
//                                               gnarlPresetSaved
//                  gnarlWavetable {osc, table}  osc 0 or 1; table is a
//                                               wavetable's JSON text
//                  gnarlPresetWrite {name, bank?} save the patch as a .vital
//                                               file in the user preset folder
//                                               (in its folder `bank`, if any)
//                  gnarlPresetList {}           list that folder
//                  gnarlPresetOpen {name}       load one of its files
//                  gnarlPresetRemove {name}     move one to the bin
//                  gnarlExportWav {name, data}  a WAV (base64) from DRUMS or
//                                               RIDDIMIZE, written to the
//                                               exports folder; answered by
//                                               gnarlExported {path} or {error}
//                  gnarlRevealExports {}        open that folder
//
//   here -> page   gnarlValues {name: [value, text]}     only what changed
//                  gnarlRoutes [{source, destination, amount}]  the matrix,
//                                               whenever it changes
//                  gnarlFrame {scope, wobblePhase, ott, preset, curve?, tables?}
//                  gnarlPresetSaved {name, json}  json is empty when saving
//                                               is not allowed (the licence)
//                  gnarlPresetFiles {presets, folder, saved, error}  the
//                                               folder's patches (names, no
//                                               extension), after any of the
//                                               four above
//                  gnarlLicence {status, message, saving, hasKey}  the licence
//                                               banner, whenever it changes
//                                               (licensed builds only)
//
// ui/src/bridge.ts is the other half.

namespace {
  const Identifier kSet("gnarlSet");
  const Identifier kGesture("gnarlGesture");
  const Identifier kNote("gnarlNote");
  const Identifier kWobbleShape("gnarlWobbleShape");
  const Identifier kClassic("gnarlClassic");
  const Identifier kRoute("gnarlRoute");
  const Identifier kRoutes("gnarlRoutes");
  const Identifier kLicence("gnarlLicence");
  const Identifier kLicenceKey("gnarlLicenceKey");
  const Identifier kPresetFactory("gnarlPresetFactory");
  const Identifier kPresetInit("gnarlPresetInit");
  const Identifier kPresetSave("gnarlPresetSave");
  const Identifier kPresetSaved("gnarlPresetSaved");
  const Identifier kWavetable("gnarlWavetable");
  const Identifier kPresetWrite("gnarlPresetWrite");
  const Identifier kPresetList("gnarlPresetList");
  const Identifier kPresetOpen("gnarlPresetOpen");
  const Identifier kPresetRemove("gnarlPresetRemove");
  const Identifier kPresetFiles("gnarlPresetFiles");
  const Identifier kExportWav("gnarlExportWav");
  const Identifier kExported("gnarlExported");
  const Identifier kRevealExports("gnarlRevealExports");
  const Identifier kHostKey("gnarlHostKey");
  const Identifier kParameterMenu("gnarlParamMenu");
  const Identifier kValues("gnarlValues");
  const Identifier kFrame("gnarlFrame");

  // A value closer than this to the last one sent is not a change: it keeps
  // float noise from a smoothed control out of the page's traffic.
  constexpr float kValueEpsilon = 1.0e-5f;
}

WebPanel::WebPanel(SynthPlugin& synth, std::function<void()> show_classic_editor) :
    synth_(synth), show_classic_editor_(std::move(show_classic_editor)) {
  createBrowser();
  startTimerHz(kFrameRateHz);
}

void WebPanel::createBrowser() {
  browser_ = nullptr;
  connected_ = false;
  unconnected_ticks_ = 0;
  browser_ = std::make_unique<WebBrowserComponent>(makeOptions());
  addAndMakeVisible(browser_.get());
  browser_->setBounds(getLocalBounds());
  browser_->goToURL(WebBrowserComponent::getResourceProviderRoot());
}

/*
  A PAGE THAT NEVER CONNECTED, set right without the producer's help.

  JUCE makes the WebView2 when the browser is showing in a window; if
  Windows fails to make it then (FL Studio's window still being set up),
  JUCE tries again only when the browser is hidden and shown - which is what
  closing and reopening GNARL did, and why that "fixed" it. So, while the
  window shows and the page has not called gnarlConnect: every 3 s, hide and
  show the browser (JUCE then makes the WebView2 if it has none, and asks
  for the page again; a WebView2 still being made is left alone), and after
  four of those, make the browser again from nothing, once. A cold WebView2
  on a slow disk takes seconds to start, so the first nudge waits 3 s.
*/
void WebPanel::recoverUnconnectedPage() {
  static constexpr int kNudgeTicks = 3 * kFrameRateHz;
  static constexpr int kMaxNudges = 4;
  static constexpr int kMaxRecoveries = kMaxNudges + 1;

  if (connected_ || !isShowing() || recoveries_ >= kMaxRecoveries)
    return;
  if (++unconnected_ticks_ < kNudgeTicks)
    return;

  unconnected_ticks_ = 0;
  ++recoveries_;
  if (recoveries_ <= kMaxNudges) {
    browser_->setVisible(false);
    browser_->setVisible(true);
  }
  else {
    createBrowser();
  }
}

WebPanel::~WebPanel() {
  stopTimer();
  releaseHeldNotes();
}

void WebPanel::releaseHeldNotes() {
  for (int note : held_notes_)
    synth_.getKeyboardState()->noteOff(1, note, 0.0f);
  held_notes_.clear();
}

void WebPanel::resized() {
  browser_->setBounds(getLocalBounds());
}

WebBrowserComponent::Options WebPanel::makeOptions() {
  // WebView2 keeps its profile in a folder it must be able to write. The
  // default is beside the host's executable, which a plugin cannot assume.
  // Not the temp folder, which Windows empties: the profile holds the
  // compiled page, and a fresh one costs a cold start every time.
#if JUCE_WINDOWS
  File user_data = File::getSpecialLocation(File::windowsLocalAppData).getChildFile("GNARL").getChildFile("WebView2");
#else
  File user_data = File::getSpecialLocation(File::tempDirectory).getChildFile("GNARL-webview");
#endif

  return WebBrowserComponent::Options{}
      .withBackend(WebBrowserComponent::Options::Backend::webview2)
      .withWinWebView2Options(WebBrowserComponent::Options::WinWebView2{}
                                  .withUserDataFolder(user_data)
                                  // The panel's own background while the
                                  // page loads, not a white flash.
                                  .withBackgroundColour(Colour(0xff07040f))
                                  .withStatusBarDisabled())
      .withNativeIntegrationEnabled()
      .withKeepPageLoadedWhenBrowserIsHidden()
      .withResourceProvider([this](const String& url) { return getResource(url); })
      .withNativeFunction("gnarlConnect", [this](const Array<var>& args,
                                                 WebBrowserComponent::NativeFunctionCompletion done) {
        done(connect(args));
      })
      // The page's data files, for a web view that will not fetch them from
      // the resource provider (ui/src/data.ts askPlugin).
      .withNativeFunction("gnarlData", [this](const Array<var>& args,
                                              WebBrowserComponent::NativeFunctionCompletion done) {
        String file = args.isEmpty() ? String() : args[0].toString();
        std::optional<WebBrowserComponent::Resource> resource;
        if (!file.containsAnyOf("/\\") && !file.endsWith(".html"))
          resource = getResource(String("/") + file);
        if (!resource.has_value()) {
          done(var());
          return;
        }
        done(String::fromUTF8(reinterpret_cast<const char*>(resource->data.data()),
                              static_cast<int>(resource->data.size())));
      })
      .withEventListener(kSet, [this](const var& event) { setValue(event); })
      .withEventListener(kGesture, [this](const var& event) { gesture(event); })
      .withEventListener(kNote, [this](const var& event) { note(event); })
      .withEventListener(kWobbleShape, [this](const var& event) { setWobbleShape(event); })
      .withEventListener(kRoute, [this](const var& event) { route(event); })
      .withEventListener(kLicenceKey, [this](const var& event) { setLicenceKey(event); })
      .withEventListener(kPresetFactory, [this](const var& event) { loadFactory(event); })
      .withEventListener(kPresetInit, [this](const var&) { loadInit(); })
      .withEventListener(kPresetSave, [this](const var& event) { savePatch(event); })
      .withEventListener(kWavetable, [this](const var& event) { loadWavetable(event); })
      .withEventListener(kPresetWrite, [this](const var& event) { writePresetFile(event); })
      .withEventListener(kPresetList, [this](const var&) { sendPresetFiles({}, {}); })
      .withEventListener(kPresetOpen, [this](const var& event) { openPresetFile(event); })
      .withEventListener(kPresetRemove, [this](const var& event) { removePresetFile(event); })
      .withEventListener(kExportWav, [this](const var& event) { exportWav(event); })
      .withEventListener(kRevealExports, [this](const var&) { revealExports(); })
      .withEventListener(kHostKey, [this](const var& event) { hostKey(event); })
      .withEventListener(kParameterMenu, [this](const var& event) {
        // Async: a host's menu runs its own loop, which must not run inside
        // the page's call into this one.
        // Made here, then captured: MSVC rejects `this` in the inner
        // lambda's init-capture (C2440), though GCC and Clang accept it.
        SafePointer<WebPanel> safe(this);
        MessageManager::callAsync([safe, event] {
          if (safe != nullptr)
            safe->parameterMenu(event);
        });
      })
      .withEventListener(kClassic, [this](const var&) {
        // Async: the listener runs inside the page's call, and switching
        // editors hides the browser that is making it. The editor of the
        // moment, if the window is still open by then.
        SafePointer<WebPanel> safe(this);
        MessageManager::callAsync([safe] {
          if (safe != nullptr && safe->show_classic_editor_)
            safe->show_classic_editor_();
        });
      });
}

std::optional<WebBrowserComponent::Resource> WebPanel::getResource(const String& url) {
  // The panel is one page (ui/scripts/inline.mjs) and its large data in two
  // files beside it - the built-in patches and, for MATCH, the browser
  // build of the engine - all embedded at build time. The page fetches the
  // data once it is up (ui/src/data.ts). Anything else does not exist.
  const char* data = nullptr;
  int size = 0;
  String mime_type;
  if (url == "/" || url == "/index.html") {
    data = GnarlUi::gnarlui_html;
    size = GnarlUi::gnarlui_htmlSize;
    // Without the charset WebKit reads the UTF-8 page as Latin-1: "—"
    // arrives as three Latin-1 characters.
    mime_type = "text/html; charset=utf-8";
  }
  else if (url == "/gnarl-presets.json") {
    data = GnarlUi::gnarlpresets_json;
    size = GnarlUi::gnarlpresets_jsonSize;
    mime_type = "application/json";
  }
  else if (url == "/gnarl-engine.b64") {
    data = GnarlUi::gnarlengine_b64;
    size = GnarlUi::gnarlengine_b64Size;
    mime_type = "text/plain";
  }
  else {
    return std::nullopt;
  }

  const auto* bytes = reinterpret_cast<const std::byte*>(data);
  WebBrowserComponent::Resource resource;
  resource.data.assign(bytes, bytes + size);
  resource.mimeType = mime_type;
  return resource;
}

var WebPanel::valueEntry(ValueBridge* bridge, float value) const {
  Array<var> entry;
  entry.add(value);
  entry.add(bridge->getText(value, 32));
  return entry;
}

var WebPanel::connect(const Array<var>& args) {
  bound_.clear();
  DynamicObject::Ptr values = new DynamicObject();
  DynamicObject::Ptr steps = new DynamicObject();

  if (args.size() > 0 && args[0].isArray()) {
    for (const var& name_var : *args[0].getArray()) {
      std::string name = name_var.toString().toStdString();
      ValueBridge* bridge = synth_.getBridge(name);
      if (bridge == nullptr)
        continue;

      float value = bridge->getValue();
      bound_[name] = { bridge, value };
      values->setProperty(String(name), valueEntry(bridge, value));
      if (bridge->isDiscrete())
        steps->setProperty(String(name), bridge->getNumSteps());
    }
  }

  connected_ = true;
  curve_changed_ = true;
  last_tables_.clear();

  DynamicObject::Ptr result = new DynamicObject();
  result->setProperty("version", ProjectInfo::versionString);
  result->setProperty("values", var(values.get()));
  result->setProperty("steps", var(steps.get()));
  result->setProperty("routes", routes());
  var licence_state = licence();
  if (licence_state.isObject())
    result->setProperty("licence", licence_state);
  last_licence_ = JSON::toString(licence_state, true);
  last_routes_ = JSON::toString(routes(), true);
  return var(result.get());
}

void WebPanel::setValue(const var& event) {
  std::string name = event["name"].toString().toStdString();
  auto found = bound_.find(name);
  if (found == bound_.end())
    return;

  float value = jlimit(0.0f, 1.0f, (float) event["value"]);
  // Exactly the path a Vital knob takes: set the control, notify the host.
  float engine_value = found->second.bridge->convertToEngineValue(value);
  synth_.valueChangedInternal(name, engine_value);
  // The wheels are read by the voices from the engine's MIDI state, not from
  // the control: Vital's own wheels set both (BendSection::sliderValueChanged).
  if (name == "pitch_wheel")
    synth_.pitchWheelGuiChanged(engine_value);
  else if (name == "mod_wheel")
    synth_.modWheelGuiChanged(engine_value);
  // Not echoed back: the page already shows what it sent. The text is, since
  // only the engine knows its units.
  found->second.last_value = found->second.bridge->getValue();
  DynamicObject::Ptr changed = new DynamicObject();
  changed->setProperty(String(name), valueEntry(found->second.bridge, found->second.last_value));
  browser_->emitEventIfBrowserIsVisible(kValues, var(changed.get()));
}

void WebPanel::gesture(const var& event) {
  std::string name = event["name"].toString().toStdString();
  if (bound_.count(name) == 0)
    return;

  if ((bool) event["begin"])
    synth_.beginChangeGesture(name);
  else
    synth_.endChangeGesture(name);
}

void WebPanel::note(const var& event) {
  int midi_note = jlimit(0, 127, (int) event["note"]);
  auto held = std::find(held_notes_.begin(), held_notes_.end(), midi_note);

  if ((bool) event["on"]) {
    if (held == held_notes_.end())
      held_notes_.push_back(midi_note);
    synth_.getKeyboardState()->noteOn(1, midi_note, 1.0f);
  }
  else {
    if (held != held_notes_.end())
      held_notes_.erase(held);
    synth_.getKeyboardState()->noteOff(1, midi_note, 0.0f);
  }
}

void WebPanel::setWobbleShape(const var& event) {
  LineGenerator* line = synth_.getWobbleSource();
  if (line == nullptr)
    return;

  String kind = event["kind"].toString();
  if (kind == "sine") {
    line->initSin();
  }
  else if (kind == "square") {
    line->initSquare();
    line->setSmooth(true);
  }
  else if (kind == "draw" && event["points"].isArray()) {
    const Array<var>& points = *event["points"].getArray();
    int num_steps = std::min<int>(points.size(), LineGenerator::kMaxPoints - 1);
    if (num_steps < 2)
      return;

    // A closed loop: one point per step and the first repeated at x = 1, so
    // the curve joins itself at the cycle boundary. LineGenerator's y is
    // inverted (0 is the top), the page's is not.
    line->setNumPoints(num_steps + 1);
    for (int i = 0; i <= num_steps; ++i) {
      float value = jlimit(0.0f, 1.0f, (float) points[i % num_steps]);
      line->setPoint(i, { (1.0f * i) / num_steps, 1.0f - value });
      line->setPower(i, 0.0f);
    }
    line->setSmooth(false);
    line->render();
  }
  else if (kind == "line") {
    // A shape from the panel's library (ui/src/riddim/shapes.ts), already in
    // LineGenerator's own form: x, y pairs with y = 0 at the top, a power per
    // point, smooth or not - what a patch stores as wobble_shape.
    const var& shape = event["line"];
    if (!shape["points"].isArray() || !shape["powers"].isArray())
      return;
    const Array<var>& points = *shape["points"].getArray();
    const Array<var>& powers = *shape["powers"].getArray();
    int num_points = std::min<int>(points.size() / 2, LineGenerator::kMaxPoints);
    if (num_points < 2 || powers.size() < num_points)
      return;

    line->setNumPoints(num_points);
    for (int i = 0; i < num_points; ++i) {
      line->setPoint(i, { jlimit(0.0f, 1.0f, (float) points[2 * i]), jlimit(0.0f, 1.0f, (float) points[2 * i + 1]) });
      line->setPower(i, (float) powers[i]);
    }
    line->setSmooth((bool) shape["smooth"]);
    line->setName(shape["name"].toString().toStdString());
    line->render();
  }
  else {
    return;
  }

  curve_changed_ = true;
}

// The init patch, as Vital's own "Initialize Preset" loads it.
void WebPanel::loadInit() {
  synth_.loadInitPreset();
  synth_.setPresetName("Init");
  curve_changed_ = true;
}

void WebPanel::loadWavetable(const var& event) {
  // As Vital's editor loads a wavetable file: on this thread, straight into
  // the oscillator's creator, which hands the audio thread the new frames.
  int osc = event["osc"];
  if (osc < 0 || osc > 1 || !event["table"].isString())
    return;
  WavetableCreator* creator = synth_.getWavetableCreator(osc);
  if (creator == nullptr)
    return;
  json data = json::parse(event["table"].toString().toStdString(), nullptr, false);
  if (data.is_discarded() || !data.is_object())
    return;
  try {
    creator->jsonToState(data);
  }
  catch (const json::exception&) {
    creator->init();
  }
}

String WebPanel::wavetableNames() {
  String names;
  for (int i = 0; i < 2; ++i) {
    WavetableCreator* creator = synth_.getWavetableCreator(i);
    names += String(creator ? creator->getName() : std::string()) + "\n";
  }
  return names;
}

// A starting sound, built exactly as the phone's worklet builds it (ui/src/
// web/worklet.js, 'factory'): the init patch, each setting set by name in
// the engine's units the way a knob sets it, then the wobble shape. A name
// the engine does not know is skipped, as an old preset's would be.
void WebPanel::loadFactory(const var& event) {
  // A full patch (presets/*.vital, bundled into the page) loads as a preset
  // file does. A malformed one is refused and the current patch stays.
  if (event["patch"].isString()) {
    // The path a DAW restoring a project takes: the same .vital JSON, the
    // same LoadSave::jsonToState, which refuses what it cannot read.
    std::string patch = event["patch"].toString().toStdString();
    synth_.setStateInformation(patch.data(), static_cast<int>(patch.size()));
    synth_.setPresetName(event["name"].toString());
    curve_changed_ = true;
    return;
  }

  synth_.loadInitPreset();
  // A starting sound is a list of settings over the init patch, written
  // before the wobble restarted on each note: it keeps the grid unless it
  // says otherwise (gnarl_migrations.h).
  synth_.valueChangedInternal("wobble_retrigger", 0.0f);
  if (DynamicObject* settings = event["settings"].getDynamicObject()) {
    vital::control_map& controls = synth_.getControls();
    for (const NamedValueSet::NamedValue& setting : settings->getProperties()) {
      std::string name = setting.name.toString().toStdString();
      if (controls.count(name))
        synth_.valueChangedInternal(name, (float) setting.value);
    }
  }
  String shape = event["shape"].toString();
  if (shape == "sine" || shape == "square") {
    DynamicObject::Ptr kind = new DynamicObject();
    kind->setProperty("kind", shape);
    setWobbleShape(var(kind.get()));
  }
  synth_.setPresetName(event["name"].toString());
  curve_changed_ = true;
}

// The current patch for the page, which uploads it (preset sync). Saving to
// the cloud is saving: the licence's one gate (CLAUDE.md section 8) closes it
// as it closes saving to disk, and the page says why.
void WebPanel::savePatch(const var& event) {
  DynamicObject::Ptr reply = new DynamicObject();
  String name = event["name"].toString().trim();
  reply->setProperty("name", name);
  if (!synth_.presetSavingAllowed()) {
    reply->setProperty("json", String());
  }
  else {
    if (name.isNotEmpty())
      synth_.setPresetName(name);
    // What a DAW saves with a project (SynthPlugin::getStateInformation),
    // without the host's tuning: the patch as a .vital file holds it.
    json patch = LoadSave::stateToJson(&synth_, synth_.getCallbackLock());
    reply->setProperty("json", String(patch.dump()));
  }
  browser_->emitEventIfBrowserIsVisible(kPresetSaved, var(reply.get()));
}

// A name from the page, as a file in the user preset folder - or nothing if
// it would land anywhere else ("../x", an absolute path).
File WebPanel::presetFile(const String& name) const {
  File folder = LoadSave::getUserPresetDirectory();
  String clean = name.trim();
  if (clean.isEmpty())
    return {};
  File file = folder.getChildFile(clean.replaceCharacter('/', File::getSeparatorChar()) + "." +
                                  String(vital::kPresetExtension));
  if (!file.isAChildOf(folder))
    return {};
  return file;
}

void WebPanel::writePresetFile(const var& event) {
  // One name is one file: characters a file system refuses are dropped.
  String name = File::createLegalFileName(event["name"].toString().trim()).trim();
  if (name.isEmpty())
    name = "Untitled";
  if (!synth_.presetSavingAllowed()) {
    sendPresetFiles({}, "Saving is off in this copy (see the licence banner).");
    return;
  }
  // A bank is a folder inside the preset folder (the AI sheet's SAVE writes
  // to "GNARL Riddim"); the list already shows it as "GNARL Riddim/name".
  String bank = File::createLegalFileName(event["bank"].toString().trim()).trim();
  if (bank.isNotEmpty())
    name = bank + "/" + name;
  File file = presetFile(name);
  if (file != File())
    file.getParentDirectory().createDirectory();
  if (file == File() || !synth_.saveToFile(file)) {
    sendPresetFiles({}, "Could not write " + name + " in " + LoadSave::getUserPresetDirectory().getFullPathName());
    return;
  }
  sendPresetFiles(name, {});
}

void WebPanel::openPresetFile(const var& event) {
  File file = presetFile(event["name"].toString());
  std::string error;
  if (file == File() || !synth_.loadFromFile(file, error)) {
    sendPresetFiles({}, error.empty() ? String("That patch is not in the folder any more.") : String(error));
    return;
  }
  curve_changed_ = true;
  sendPresetFiles({}, {});
}

void WebPanel::removePresetFile(const var& event) {
  // To the bin, not deleted: a wrong tap can be undone from the desktop.
  File file = presetFile(event["name"].toString());
  if (file.existsAsFile())
    file.moveToTrash();
  sendPresetFiles({}, {});
}

void WebPanel::sendPresetFiles(const String& saved, const String& error) {
  File folder = LoadSave::getUserPresetDirectory();
  Array<File> files = folder.findChildFiles(File::findFiles, true, String("*.") + vital::kPresetExtension);
  StringArray names;
  for (const File& file : files)
    names.add(file.getRelativePathFrom(folder).upToLastOccurrenceOf(".", false, false).replaceCharacter('\\', '/'));
  names.sortNatural();

  DynamicObject::Ptr reply = new DynamicObject();
  Array<var> list;
  for (const String& name : names)
    list.add(name);
  reply->setProperty("presets", list);
  reply->setProperty("folder", folder.getFullPathName());
  reply->setProperty("saved", saved);
  reply->setProperty("error", error);
  browser_->emitEventIfBrowserIsVisible(kPresetFiles, var(reply.get()));
}

// Exports are rendered audio, not presets: the licence does not gate them.
namespace {
  File exportsFolder() {
    return LoadSave::getDataDirectory().getChildFile("Exports");
  }
}

void WebPanel::exportWav(const var& event) {
  DynamicObject::Ptr reply = new DynamicObject();
  File folder = exportsFolder();
  String name = File::createLegalFileName(event["name"].toString().trim());
  if (!name.endsWithIgnoreCase(".wav"))
    name += ".wav";
  MemoryOutputStream bytes;
  bool decoded = Base64::convertFromBase64(bytes, event["data"].toString());
  // A WAV starts RIFF....WAVE; anything else is not written.
  const char* head = static_cast<const char*>(bytes.getData());
  bool wav = decoded && bytes.getDataSize() > 44 && std::memcmp(head, "RIFF", 4) == 0 &&
             std::memcmp(head + 8, "WAVE", 4) == 0;
  if (!wav) {
    reply->setProperty("error", "That sound could not be saved (not a WAV).");
  }
  else if (!folder.createDirectory().wasOk()) {
    reply->setProperty("error", "Could not make the folder " + folder.getFullPathName());
  }
  else {
    // Never overwrite: "Drums.wav", then "Drums (2).wav" and so on.
    File file = folder.getNonexistentChildFile(File(name).getFileNameWithoutExtension(), ".wav", false);
    if (file.replaceWithData(bytes.getData(), bytes.getDataSize()))
      reply->setProperty("path", file.getFullPathName());
    else
      reply->setProperty("error", "Could not write " + file.getFullPathName());
  }
  browser_->emitEventIfBrowserIsVisible(kExported, var(reply.get()));
}

void WebPanel::parameterMenu(const var& event) {
  auto* editor = findParentComponentOfClass<AudioProcessorEditor>();
  if (editor == nullptr)
    return;
  // Null outside a host that offers one (the standalone, a host without
  // VST3's context menus): then a right-click simply does nothing.
  const auto* context = editor->getHostContext();
  if (context == nullptr)
    return;

  // Off a control the name is empty: the host's menu for the plugin itself.
  const AudioProcessorParameter* parameter = nullptr;
  String name = event["name"].toString();
  if (name.isNotEmpty())
    parameter = synth_.getBridge(name.toStdString());

  if (auto menu = context->getContextMenuForParameter(parameter))
    menu->showNativeMenu(editor->getMouseXYRelative());
}

void WebPanel::hostKey(const var& event) {
  // host_keys.cpp: FL Studio's window keys reach FL, as from Vital's editor.
  if (auto* peer = getPeer())
    forwardKeyToHost(peer->getNativeHandle(), static_cast<int>(event["keyCode"]),
                     static_cast<bool>(event["down"]), static_cast<bool>(event["alt"]));
}

void WebPanel::revealExports() {
  File folder = exportsFolder();
  folder.createDirectory();
  folder.startAsProcess();
}

// The matrix as the page shows it: every connection with its amount, which
// lives in the host parameter modulation_N_amount for connection slot N.
var WebPanel::routes() const {
  Array<var> list;
  for (vital::ModulationConnection* connection : synth_.getModulationConnections()) {
    int index = synth_.getConnectionIndex(connection->source_name, connection->destination_name);
    if (index < 0)
      continue;
    DynamicObject::Ptr entry = new DynamicObject();
    entry->setProperty("source", String(connection->source_name));
    entry->setProperty("destination", String(connection->destination_name));
    std::string amount_name = "modulation_" + std::to_string(index + 1) + "_amount";
    entry->setProperty("amount", synth_.getControls()[amount_name]->value());
    list.add(var(entry.get()));
  }
  return list;
}

// Connect or disconnect the way Vital's own matrix does, and set the amount
// the way its amount slider does - valueChangedInternal, so the host records
// it and the slot's host parameter follows.
void WebPanel::route(const var& event) {
  std::string source = event["source"].toString().toStdString();
  std::string destination = event["destination"].toString().toStdString();
  if (source.empty() || destination.empty())
    return;

  if ((bool) event["remove"]) {
    synth_.disconnectModulation(source, destination);
    return;
  }

  synth_.connectModulation(source, destination);
  int index = synth_.getConnectionIndex(source, destination);
  if (index < 0)
    return;
  float amount = jlimit(-1.0f, 1.0f, (float) event["amount"]);
  synth_.valueChangedInternal("modulation_" + std::to_string(index + 1) + "_amount", amount);
}

// The banner's state, or void in a build without licensing.
var WebPanel::licence() const {
#if GNARL_LICENSING
  gnarl::licence::State state = synth_.getLicenceState();
  DynamicObject::Ptr result = new DynamicObject();
  result->setProperty("status", gnarl::licence::statusName(state.status));
  result->setProperty("message", state.message);
  result->setProperty("saving", state.featuresAllowed());
  result->setProperty("hasKey", synth_.hasLicenceKey());
  return var(result.get());
#else
  return {};
#endif
}

void WebPanel::setLicenceKey(const var& event) {
#if GNARL_LICENSING
  synth_.setLicenceKey(event["key"].toString());
#else
  ignoreUnused(event);
#endif
}

Array<var> WebPanel::wobbleCurve() {
  Array<var> curve;
  LineGenerator* line = synth_.getWobbleSource();
  if (line == nullptr)
    return curve;

  for (int i = 0; i < kCurvePoints; ++i)
    curve.add(line->valueAtPhase((1.0f * i) / kCurvePoints));
  return curve;
}

void WebPanel::timerCallback() {
  recoverUnconnectedPage();
  if (!connected_ || !isShowing())
    return;

  // Values the engine changed: automation, a preset load, Vital's editor.
  DynamicObject::Ptr changed = new DynamicObject();
  bool any_changed = false;
  for (auto& [name, bound] : bound_) {
    float value = bound.bridge->getValue();
    if (std::abs(value - bound.last_value) > kValueEpsilon) {
      bound.last_value = value;
      changed->setProperty(String(name), valueEntry(bound.bridge, value));
      any_changed = true;
    }
  }
  if (any_changed)
    browser_->emitEventIfBrowserIsVisible(kValues, var(changed.get()));

  DynamicObject::Ptr frame = new DynamicObject();

  // The output, as Vital's own oscilloscope sees it: the audio thread writes
  // this memory, synced to the played note's period, and the display reads
  // it without a lock, as Vital's editor does. Left channel.
  const vital::poly_float* memory = synth_.getOscilloscopeMemory();
  constexpr int kMemorySize = 2 * vital::kOscilloscopeMemoryResolution;
  constexpr int kStride = kMemorySize / kScopePoints;
  Array<var> scope;
  scope.ensureStorageAllocated(kScopePoints);
  for (int i = 0; i < kScopePoints; ++i)
    scope.add(memory[i * kStride][0]);
  frame->setProperty("scope", scope);

  // Where the wobble is, or -1 when no voice is playing. The status carries
  // the phase packed with a voice count, as LfoEditor reads it.
  float wobble_phase = -1.0f;
  if (const vital::StatusOutput* phase = synth_.getStatusOutput("wobble_phase")) {
    vital::poly_float encoded = phase->value();
    if (!phase->isClearValue(encoded))
      wobble_phase = vital::utils::decodePhaseAndVoice(encoded).first[0];
  }
  frame->setProperty("wobblePhase", wobble_phase);

  // The OTT's band levels for its meters: mean squares in and out of each
  // band, the louder channel, as Vital's compressor editor reads them.
  static const char* const kOttLevels[] = {
    "compressor_low_input", "compressor_low_output", "compressor_band_input",
    "compressor_band_output", "compressor_high_input", "compressor_high_output"
  };
  Array<var> ott;
  for (const char* name : kOttLevels) {
    const vital::StatusOutput* status = synth_.getStatusOutput(name);
    vital::poly_float value = status ? status->value() : vital::poly_float(0.0f);
    ott.add(std::max(value[0], value[1]));
  }
  frame->setProperty("ott", ott);

  String preset_name = synth_.getPresetName();
  if (preset_name != last_preset_name_ || curve_changed_) {
    last_preset_name_ = preset_name;
    frame->setProperty("preset", preset_name.isEmpty() ? String("Init") : preset_name);
    // A preset carries its own wobble shape.
    curve_changed_ = true;
  }

  if (curve_changed_) {
    frame->setProperty("curve", wobbleCurve());
    curve_changed_ = false;
  }

  // OSC 1 and 2's table names, when either changed (a preset, the panel's
  // picker, Vital's editor).
  String tables = wavetableNames();
  if (tables != last_tables_) {
    last_tables_ = tables;
    Array<var> names;
    for (const String& name : StringArray::fromLines(tables.trimEnd()))
      names.add(name);
    while (names.size() < 2)
      names.add(String());
    frame->setProperty("tables", names);
  }

  browser_->emitEventIfBrowserIsVisible(kFrame, var(frame.get()));

  // The matrix, when it changed: a preset load, Vital's editor, automation of
  // an amount. A handful of connections, compared as text.
  var current_routes = routes();
  String routes_text = JSON::toString(current_routes, true);
  // The licence banner, when it changed: a check came back, a key was typed.
  var licence_state = licence();
  String licence_text = JSON::toString(licence_state, true);
  if (licence_state.isObject() && licence_text != last_licence_) {
    last_licence_ = licence_text;
    browser_->emitEventIfBrowserIsVisible(kLicence, licence_state);
  }

  if (routes_text != last_routes_) {
    last_routes_ = routes_text;
    browser_->emitEventIfBrowserIsVisible(kRoutes, current_routes);
  }
}
