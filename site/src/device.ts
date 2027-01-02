/*  THE GNARL UNIT: the plugin's own panel built as a piece of hardware.
 *
 *  The page's one object is the instrument it sells, not an abstraction of
 *  it. The top plate is the plugin's layout module for module (OSC 1, OSC 2,
 *  SUB, VOWEL FILTER, WOBBLE LFO, ENVELOPE, MOD MATRIX, the grit row, the
 *  wheels), in its colours, so a producer who opens the plugin recognises
 *  the page and the other way round. It was laid out over the panel's own
 *  screenshot (public/ui-osc.webp): every position below is in that
 *  picture's 1600x900 pixels.
 *
 *  What moves is what moves in the plugin: the screens (the wobble's dot at
 *  the real rate at 140 BPM, the oscillator, the vowel peaks, the output
 *  scope), the rate keys, the grit row's lights. Knobs move only when the
 *  page turns one on purpose (the wobble's DEPTH follows the scroll).
 *
 *  All of it is generated - canvas textures and primitives - so the page
 *  carries no model file and no image, and nothing here has a licence
 *  question (CLAUDE.md §10).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DEFAULT_THEME, type UnitTheme } from './themes';

/* ------------------------------------------------------------------ layout */

/** The panel picture's size. World units are PX / 200: the plate is 8 x 4.5. */
const PX_W = 1600;
const PX_H = 900;
const UNIT = 200;
/** Chassis height: the plate sits on top of it. */
const TOP = 0.5;

interface Rect { x: number; y: number; w: number; h: number }

export type ModuleName =
  | 'osc1' | 'osc2' | 'sub' | 'vowel' | 'wobble' | 'env' | 'matrix'
  | 'dist' | 'fold' | 'crush' | 'ott' | 'wheels' | 'header';

const MODULES: Record<ModuleName, Rect & { label?: string; right?: string; dim?: boolean; violet?: boolean }> = {
  header: { x: 8, y: 8, w: 1584, h: 70 },
  osc1: { x: 16, y: 88, w: 389, h: 328, label: 'OSC 1', right: 'BASIC SHAPES' },
  osc2: { x: 420, y: 88, w: 389, h: 328, label: 'OSC 2', right: 'INIT', dim: true },
  sub: { x: 823, y: 88, w: 248, h: 328, label: 'SUB' },
  vowel: { x: 1085, y: 88, w: 499, h: 328, label: 'VOWEL FILTER', right: 'COMB' },
  wobble: { x: 16, y: 430, w: 673, h: 284, label: 'WOBBLE LFO', right: 'RATE MOVES LFO 1', violet: true },
  env: { x: 703, y: 430, w: 434, h: 284, label: 'ENVELOPE' },
  matrix: { x: 1150, y: 430, w: 434, h: 284, label: 'MOD MATRIX', right: '2/4', violet: true },
  dist: { x: 108, y: 728, w: 320, h: 158, label: '01 DIST' },
  fold: { x: 441, y: 728, w: 320, h: 158, label: '02 FOLD' },
  crush: { x: 774, y: 728, w: 320, h: 158, label: '03 CRUSH' },
  ott: { x: 1108, y: 728, w: 320, h: 158, label: '04 OTT' },
  wheels: { x: 1440, y: 728, w: 144, h: 158 },
};

export const GRIT: readonly ModuleName[] = ['dist', 'fold', 'crush', 'ott'];

interface KnobSpec { x: number; y: number; label: string; value: number; text: string; dim?: boolean; id?: string }

const KNOBS: KnobSpec[] = [
  // OSC 1
  { x: 55, y: 290, label: 'WT POS', value: 0.43, text: '43 %' },
  { x: 133, y: 290, label: 'WARP', value: 0.49, text: '48.7 %' },
  { x: 210, y: 290, label: 'FM', value: 0, text: '0 %' },
  { x: 287, y: 290, label: 'UNISON', value: 0, text: '1 v' },
  { x: 363, y: 290, label: 'DETUNE', value: 0.2, text: '20 %' },
  // OSC 2, off
  ...[0, 1, 2, 3, 4].map((i): KnobSpec => ({
    x: 459 + i * 77, y: 290, label: ['WT POS', 'WARP', 'FM', 'UNISON', 'DETUNE'][i] ?? '', value: [0, 0.5, 0, 0, 0.2][i] ?? 0, text: ['0 %', '50 %', '0 %', '1 v', '20 %'][i] ?? '', dim: true,
  })),
  // SUB
  { x: 862, y: 248, label: 'LEVEL', value: 0.71, text: '71 %', dim: true },
  { x: 1030, y: 248, label: 'DRIVE', value: 0, text: '0 %', dim: true },
  // VOWEL
  { x: 1125, y: 326, label: 'CUTOFF', value: 0.62, text: '10.3 st' },
  { x: 1263, y: 326, label: 'RES', value: 0.45, text: '44.6 %' },
  { x: 1403, y: 326, label: 'MORPH', value: 0, text: '0 %' },
  { x: 1541, y: 326, label: 'DRIVE', value: 0, text: '0 dB' },
  // WOBBLE
  { x: 75, y: 615, label: 'DEPTH', value: 0.7, text: '70 %', id: 'depth' },
  { x: 167, y: 615, label: 'SMOOTH', value: 0.3, text: '5.52 ms' },
  { x: 260, y: 615, label: 'PHASE', value: 0, text: '0 deg' },
  // ENVELOPE
  { x: 743, y: 615, label: 'ATT', value: 0.05, text: '0.5 ms' },
  { x: 860, y: 615, label: 'DEC', value: 0.5, text: '1 s' },
  { x: 978, y: 615, label: 'SUS', value: 1, text: '100 %' },
  { x: 1095, y: 615, label: 'REL', value: 0.3, text: '89.9 ms' },
  // GRIT
  { x: 148, y: 800, label: 'DRIVE', value: 0.47, text: '4.68 dB' },
  { x: 216, y: 800, label: 'MIX', value: 1, text: '100 %' },
  { x: 481, y: 800, label: 'AMOUNT', value: 0.35, text: '3.1 dB' },
  { x: 549, y: 800, label: 'MIX', value: 1, text: '100 %' },
  { x: 814, y: 800, label: 'BITS', value: 0.6, text: '8 bits' },
  { x: 882, y: 800, label: 'RATE', value: 0.2, text: '0 %' },
  { x: 1148, y: 800, label: 'DEPTH', value: 1, text: '100 %' },
  { x: 1216, y: 800, label: 'TIME', value: 0.5, text: '50 %' },
  // MASTER
  { x: 1566, y: 45, label: '', value: 0.75, text: '' },
];

interface KeySpec { x: number; y: number; w: number; h: number; label: string; group?: 'rate' | 'vowel' | 'ai'; index?: number }

const KEYS: KeySpec[] = [
  ...['1/4', '1/8', '1/8T', '1/16'].map((label, i): KeySpec => ({ x: 326 + i * 61, y: 490, w: 52, h: 28, label, group: 'rate', index: i })),
  ...['A', 'E', 'I', 'O', 'U'].map((label, i): KeySpec => ({ x: 1102 + i * 95, y: 270, w: 88, h: 28, label, group: 'vowel', index: i })),
  { x: 599, y: 25, w: 164, h: 40, label: '+ AI PRESET', group: 'ai' },
];

/** Live screens, in panel pixels. */
const SCREENS = {
  osc: { x: 32, y: 122, w: 357, h: 136 },
  vowel: { x: 1102, y: 122, w: 466, h: 136 },
  lfo: { x: 32, y: 467, w: 273, h: 118 },
  env: { x: 720, y: 467, w: 400, h: 118 },
  out: { x: 1170, y: 25, w: 312, h: 40 },
  preset: { x: 212, y: 27, w: 370, h: 38 },
} satisfies Record<string, Rect>;

type ScreenName = keyof typeof SCREENS;

/** The four rates, in cycles per beat: 1/4, 1/8, 1/8T, 1/16. */
export const RATES = [1, 2, 3, 4] as const;
const BPM = 140;

/* Colours come from the skin (themes.ts): the plate is redrawn when it changes. */

const MONO = '"JetBrains Mono", ui-monospace, monospace';
const DISPLAY = 'Archivo, "Helvetica Neue", Arial, sans-serif';

/* ------------------------------------------------------------------- utils */

const toWorld = (px: number, py: number): THREE.Vector3 =>
  new THREE.Vector3(px / UNIT - PX_W / UNIT / 2, TOP, py / UNIT - PX_H / UNIT / 2);

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Damping as a function of TIME, never of frames (CLAUDE.md §10). */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/* ------------------------------------------------------------ the top plate */

/** Everything on the plate that does not move, at `s` canvas pixels per panel pixel. */
function drawPlate(s: number, C: UnitTheme): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PX_W * s);
  canvas.height = Math.round(PX_H * s);
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.scale(s, s);

  const bg = g.createLinearGradient(0, 0, PX_W, PX_H);
  bg.addColorStop(0, C.plateA);
  bg.addColorStop(1, C.plateB);
  g.fillStyle = bg;
  g.fillRect(0, 0, PX_W, PX_H);

  // Modules
  for (const [name, m] of Object.entries(MODULES) as [ModuleName, (typeof MODULES)[ModuleName]][]) {
    if (name === 'header') continue;
    const grad = g.createLinearGradient(0, m.y, 0, m.y + m.h);
    grad.addColorStop(0, C.panelTop);
    grad.addColorStop(1, C.panelBottom);
    roundRect(g, m.x, m.y, m.w, m.h, 8);
    g.fillStyle = grad;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = C.border;
    g.stroke();
    if (m.label) {
      g.fillStyle = m.dim ? C.faint : C.text;
      g.font = `500 15px ${MONO}`;
      g.textBaseline = 'middle';
      g.fillText(m.label.split('').join(String.fromCharCode(8202)), m.x + 36, m.y + 17);
      if (m.right) {
        g.textAlign = 'right';
        g.font = `700 13px ${MONO}`;
        g.fillText(m.right, m.x + m.w - 16, m.y + 17);
        g.textAlign = 'left';
      }
    }
  }

  // Header: the logo, the chips, the BPM box
  g.strokeStyle = C.logo;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(22, 34); g.lineTo(31, 58); g.lineTo(40, 40); g.lineTo(49, 58); g.lineTo(58, 34);
  g.stroke();
  g.fillStyle = C.text;
  g.font = `800 30px ${DISPLAY}`;
  g.textBaseline = 'middle';
  let pen = 74;
  for (const ch of 'GNARL') { g.fillText(ch, pen, 46); pen += g.measureText(ch).width + 7; }

  const chip = (x: number, y: number, w: number, h: number, label: string, on = false): void => {
    roundRect(g, x, y, w, h, 4);
    g.fillStyle = on ? C.chipOn : C.chip;
    g.fill();
    g.strokeStyle = on ? C.chipOn : C.chipBorder;
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = on ? C.chipOnText : C.chipText;
    g.font = `500 13px ${MONO}`;
    g.textAlign = 'center';
    g.fillText(label, x + w / 2, y + h / 2 + 1);
    g.textAlign = 'left';
  };
  chip(778, 33, 64, 26, 'DRUMS');
  chip(860, 33, 98, 26, 'RIDDIMIZE');
  chip(976, 33, 56, 26, 'TIPS');
  chip(1066, 31, 86, 30, '140 BPM');
  g.fillStyle = C.dim;
  g.font = `500 12px ${MONO}`;
  g.fillText('MASTER', 1498, 46);

  // Row 1 chips
  for (const [i, label] of ['FORMANT', 'SYNC', 'BEND', 'FOLD'].entries()) {
    chip(32 + [0, 90, 154, 218][i]!, 352, [82, 58, 58, 58][i]!, 26, label);
    const ox = 404;
    g.globalAlpha = 0.45;
    chip(32 + ox + [0, 90, 154, 218][i]!, 352, [82, 58, 58, 58][i]!, 26, label);
    g.globalAlpha = 1;
  }
  chip(838, 311, 60, 26, 'MONO', true);
  chip(904, 311, 76, 26, '-1 OCT', true);
  g.globalAlpha = 0.5;
  roundRect(g, 840, 122, 215, 95, 6);
  g.fillStyle = C.screenBottom;
  g.fill();
  g.globalAlpha = 1;

  // The wobble's other controls
  g.fillStyle = C.text;
  g.font = `500 13px ${MONO}`;
  g.fillText('R A T E', 326, 475);
  g.fillText('D E S T I N A T I O N', 326, 535);
  g.fillText('S H A P E', 326, 628);
  for (const [i, label] of ['WT POS', 'CUTOFF', 'FM', 'VOWEL'].entries()) chip(326 + [0, 85, 164, 213][i]!, 549, [76, 72, 42, 66][i]!, 26, label);
  chip(326, 582, 76, 26, 'VOLUME');
  for (const [i, label] of ['SINE', 'SOFT SQR', 'DRAW'].entries()) chip(326 + [0, 65, 164][i]!, 643, [58, 92, 58][i]!, 26, label);

  // Envelope, matrix
  chip(1010, 437, 34, 22, 'AMP', true);
  g.fillStyle = C.dim;
  g.font = `500 12px ${MONO}`;
  g.fillText('FILTER', 1066, 449);
  for (const [i, [src, dst, v]] of ([['LFO 1', 'OSC1 LEVEL', 0.5], ['MACRO 1', 'FILTER CUTOFF', 0.02]] as const).entries()) {
    const y = 466 + i * 35;
    roundRect(g, 1166, y, 92, 28, 4);
    g.fillStyle = C.secondSoft;
    g.fill();
    g.fillStyle = C.secondInk;
    g.font = `700 13px ${MONO}`;
    g.textAlign = 'center';
    g.fillText(src, 1212, y + 15);
    g.textAlign = 'left';
    g.fillStyle = C.text;
    g.font = `500 13px ${MONO}`;
    g.fillText(dst, 1270, y + 15);
    g.fillStyle = C.track;
    g.fillRect(1449, y + 12, 86, 4);
    g.fillStyle = C.secondSoft;
    g.fillRect(1492, y + 12, 86 * v, 4);
    g.fillStyle = C.dim;
    g.fillText('x', 1555, y + 15);
  }
  g.setLineDash([4, 4]);
  g.strokeStyle = C.border;
  roundRect(g, 1166, 540, 402, 26, 4);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = C.dim;
  g.textAlign = 'center';
  g.fillText('+ ADD ROUTE', 1367, 554);
  g.textAlign = 'left';

  // Grit row: presets, modes; the DRIVE / MOD / SPACE column
  chip(16, 758, 80, 28, 'DRIVE', true);
  chip(16, 793, 80, 28, 'MOD');
  chip(16, 828, 80, 28, 'SPACE');
  for (const [i, name] of GRIT.entries()) {
    const m = MODULES[name];
    chip(m.x + m.w - 68, m.y + 5, 60, 24, 'PRESET');
    chip(m.x + m.w - 84, m.y + 76, 60, 26, ['TUBE', 'SINE', 'HARD', '3-BAND'][i]!);
  }
  // Wheel slots
  for (const x of [1455, 1522]) {
    roundRect(g, x, 738, 48, 112, 6);
    g.fillStyle = C.well;
    g.fill();
    g.strokeStyle = C.border;
    g.stroke();
  }
  g.fillStyle = C.dim;
  g.font = `500 12px ${MONO}`;
  g.textAlign = 'center';
  g.fillText('PITCH', 1479, 866);
  g.fillText('MOD', 1546, 866);

  // Knob rings and labels
  for (const k of KNOBS) {
    g.globalAlpha = k.dim ? 0.45 : 1;
    const r = k.label ? 22 : 16;
    g.lineWidth = 3.5;
    g.strokeStyle = C.ring;
    g.beginPath();
    g.arc(k.x, k.y, r + 5, Math.PI * 0.75, Math.PI * 2.25);
    g.stroke();
    if (k.label) {
      g.fillStyle = C.text;
      g.font = `500 12px ${MONO}`;
      g.fillText(k.label, k.x, k.y + 41);
      g.fillStyle = C.dim;
      g.font = `400 11px ${MONO}`;
      g.fillText(k.text, k.x, k.y + 57);
    }
    g.globalAlpha = 1;
  }
  g.textAlign = 'left';

  // Screen wells (the live screens sit in them)
  for (const sc of Object.values(SCREENS)) {
    roundRect(g, sc.x - 3, sc.y - 3, sc.w + 6, sc.h + 6, 6);
    g.fillStyle = C.well;
    g.fill();
  }
  return canvas;
}

/* ----------------------------------------------------------------- screens */

interface Screen {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  rect: Rect;
}

function makeScreen(rect: Rect, scale: number): Screen | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(rect.w * scale);
  canvas.height = Math.round(rect.h * scale);
  const g = canvas.getContext('2d');
  if (!g) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, g, texture, rect };
}

/* ------------------------------------------------------------------ public */

/** Where the camera looks and from where: one of these per section. */
export interface Pose {
  /** The point looked at, in panel pixels (y down the plate). */
  px: number;
  py: number;
  /** Distance from that point, in plate widths. */
  dist: number;
  /** Orbit around the plate's vertical axis and up from the plate, radians. */
  azim: number;
  elev: number;
  /** Where the object sits on screen: -1..1 of the half-width / half-height. */
  shiftX: number;
  shiftY: number;
}

export interface Device {
  setPose(pose: Pose, immediate?: boolean): void;
  setRate(index: number): void;
  setVowel(index: number): void;
  setDepth(value: number): void;
  setHighlight(name: ModuleName | 'grit' | null): void;
  setAccent(hex: string): void;
  /** Re-skins the unit: materials, lights, plate and screens (themes.ts). */
  setTheme(theme: UnitTheme, accent: string): void;
  setPreset(name: string): void;
  setAudio(analyser: AnalyserNode | null): void;
  /** True once the camera has arrived at its pose. */
  isSettled(): boolean;
  /** True once the plate is drawn with its fonts and the first frame is out. */
  ready: Promise<void>;
}

export function createDevice(canvas: HTMLCanvasElement, options: { phone: boolean; reducedMotion: boolean; theme?: UnitTheme }): Device | null {
  let C: UnitTheme = options.theme ?? DEFAULT_THEME.unit;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.phone ? 1.25 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = C.exposure;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = C.environment;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  /* Lights: a cool key from above-front, the plugin's violet behind, cyan low. */
  const key = new THREE.DirectionalLight(C.keyLight, C.keyIntensity);
  key.position.set(-3, 8, 6);
  scene.add(key);
  const rim = new THREE.PointLight(C.rimLight, C.rimIntensity, 30, 2);
  rim.position.set(4, 3, -6);
  scene.add(rim);
  const fill = new THREE.PointLight(C.fillLight, C.fillIntensity, 24, 2);
  fill.position.set(-6, 1, 4);
  scene.add(fill);

  const unit = new THREE.Group();
  scene.add(unit);

  /* The chassis: anodised violet, with end cheeks and a light strip along the front. */
  const metal = new THREE.MeshPhysicalMaterial({ color: C.metal, metalness: C.metalness, roughness: C.roughness, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: C.metalDark, metalness: 0.8, roughness: 0.38, clearcoat: 0.4 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(8.25, TOP - 0.02, 4.72, 4, 0.1), metal);
  body.position.y = (TOP - 0.02) / 2;
  unit.add(body);
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new RoundedBoxGeometry(0.32, TOP + 0.22, 4.9, 4, 0.12), darkMetal);
    cheek.position.set(side * (8.25 / 2 + 0.14), (TOP + 0.22) / 2 - 0.02, 0);
    unit.add(cheek);
  }
  const stripMaterial = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, toneMapped: false });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.018, 0.02), stripMaterial);
  strip.position.set(0, 0.1, 4.72 / 2 + 0.002);
  unit.add(strip);

  /* The front edge: the model line, engraved. */
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = 2048;
  frontCanvas.height = 96;
  const frontTexture = new THREE.CanvasTexture(frontCanvas);
  frontTexture.colorSpace = THREE.SRGBColorSpace;
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8 * (96 / 2048)),
    new THREE.MeshStandardMaterial({ map: frontTexture, transparent: true, roughness: 0.4, metalness: 0.5 }),
  );
  front.position.set(0, 0.3, 4.72 / 2 + 0.003);
  unit.add(front);

  /* The plate. */
  const plateTexture = new THREE.CanvasTexture(document.createElement('canvas'));
  plateTexture.colorSpace = THREE.SRGBColorSpace;
  plateTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const plateMaterial = new THREE.MeshStandardMaterial({
    map: plateTexture,
    emissiveMap: plateTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: C.plateGlow,
    roughness: C.plateRoughness,
    metalness: 0.15,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(PX_W / UNIT, PX_H / UNIT), plateMaterial);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = TOP;
  unit.add(plate);

  /* Shadow: a soft disc under the unit, not a shadow map - it never moves relative to the unit. */
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const sg = shadowCanvas.getContext('2d');
  if (sg) {
    const grad = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 128, 128);
  }
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 7.4),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowCanvas), transparent: true, opacity: C.shadow, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.03;
  unit.add(shadow);

  /* Knobs */
  const knobCap = new THREE.MeshPhysicalMaterial({ color: C.knobCap, metalness: C.knobMetalness, roughness: 0.28, clearcoat: 0.8 });
  const knobSkirt = new THREE.MeshPhysicalMaterial({ color: C.knobSkirt, metalness: 0.4, roughness: 0.5 });
  const pointerMaterial = new THREE.MeshBasicMaterial({ color: C.pointer, toneMapped: false });
  const arcMaterial = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, toneMapped: false, side: THREE.DoubleSide });
  const arcMaterialDim = new THREE.MeshBasicMaterial({ color: C.arcDim, toneMapped: false, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
  const arcMaterialViolet = new THREE.MeshBasicMaterial({ color: C.second, toneMapped: false, side: THREE.DoubleSide });

  interface Knob { group: THREE.Group; arc: THREE.Mesh; r: number; value: number; shown: number; spec: KnobSpec }
  const knobs: Knob[] = [];
  const ARC_START = Math.PI * 0.75;
  const ARC_SWEEP = Math.PI * 1.5;

  const arcGeometry = (r: number, value: number): THREE.BufferGeometry =>
    new THREE.RingGeometry(r + 0.012, r + 0.03, 48, 1, -(ARC_START + ARC_SWEEP * Math.max(0.001, value)), ARC_SWEEP * Math.max(0.001, value));

  for (const spec of KNOBS) {
    const r = (spec.label ? 22 : 16) / UNIT;
    const group = new THREE.Group();
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.1, 0.05, 40), knobSkirt);
    skirt.position.y = 0.025;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.88, 0.09, 40), knobCap);
    cap.position.y = 0.095;
    const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, r * 0.62), pointerMaterial);
    pointer.position.set(0, 0.142, -r * 0.42);
    group.add(skirt, cap, pointer);
    const at = toWorld(spec.x, spec.y);
    group.position.copy(at);
    unit.add(group);
    const violet = spec.id === 'depth';
    const arc = new THREE.Mesh(arcGeometry(r, 0), spec.dim ? arcMaterialDim : violet ? arcMaterialViolet : arcMaterial);
    arc.rotation.x = -Math.PI / 2;
    arc.position.set(at.x, TOP + 0.002, at.z);
    unit.add(arc);
    knobs.push({ group, arc, r, value: spec.value, shown: 0, spec });
  }
  const depthKnob = knobs.find((k) => k.spec.id === 'depth');

  /* Keys: each draws its own face - the plugin's chip off, lit when chosen. */
  interface Key { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; spec: KeySpec; press: number; on: number; painted: string }
  const keys: Key[] = [];

  function paintKey(key: Key, lit: boolean): void {
    const g = key.canvas.getContext('2d');
    if (!g) return;
    const { spec } = key;
    const face = spec.group === 'ai' ? C.chipOn : !lit ? C.chip : spec.group === 'rate' ? C.secondSoft : accentCss;
    const ink = spec.group === 'ai' ? C.chipOnText : !lit ? C.chipText : spec.group === 'rate' ? C.secondInk : C.screenBottom;
    const W = key.canvas.width;
    const H = key.canvas.height;
    g.fillStyle = face;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = lit || spec.group === 'ai' ? face : C.chipBorder;
    g.lineWidth = 6;
    g.strokeRect(3, 3, W - 6, H - 6);
    g.fillStyle = ink;
    g.font = `${lit || spec.group === 'ai' ? 700 : 500} ${H * 0.46}px ${MONO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(spec.label, W / 2, H / 2 + 2);
    key.texture.needsUpdate = true;
    key.painted = `${lit}${accentCss}${skin}`;
  }

  for (const spec of KEYS) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(spec.w * 4);
    canvas.height = Math.round(spec.h * 4);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.5, roughness: 0.45, metalness: 0.1 });
    const w = spec.w / UNIT;
    const h = spec.h / UNIT;
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, 0.05, h, 2, 0.012), material);
    // RoundedBoxGeometry has one material group: map the top's UVs from the positions.
    const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, 0.5 - pos.getZ(i) / h);
    uv.needsUpdate = true;
    const at = toWorld(spec.x + spec.w / 2, spec.y + spec.h / 2);
    mesh.position.set(at.x, TOP + 0.025, at.z);
    unit.add(mesh);
    keys.push({ mesh, canvas, texture, spec, press: 0, on: 0, painted: '' });
  }

  /* Wheels */
  const wheels: THREE.Mesh[] = [];
  const wheelMaterial = new THREE.MeshPhysicalMaterial({ color: C.wheel, metalness: 0.3, roughness: 0.55, clearcoat: 0.3 });
  for (const x of [1479, 1546]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.19, 48), wheelMaterial);
    wheel.rotation.z = Math.PI / 2;
    const at = toWorld(x, 794);
    wheel.position.set(at.x, TOP - 0.18, at.z);
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.192, 0.012, 0.03), stripMaterial);
    line.position.set(0, 0.3, 0);
    wheel.add(line);
    unit.add(wheel);
    wheels.push(wheel);
  }

  /* Status dots: one per module header; the grit row's light in sequence. */
  const dotGeometry = new THREE.SphereGeometry(0.024, 16, 8);
  const dots = new Map<ModuleName, THREE.MeshBasicMaterial>();
  for (const [name, m] of Object.entries(MODULES) as [ModuleName, (typeof MODULES)[ModuleName]][]) {
    if (!m.label) continue;
    const material = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, toneMapped: false, transparent: true, opacity: m.dim ? 0.2 : 1 });
    const dot = new THREE.Mesh(dotGeometry, material);
    const at = toWorld(m.x + 20, m.y + 17);
    dot.position.set(at.x, TOP + 0.008, at.z);
    unit.add(dot);
    dots.set(name, material);
  }

  /* Highlight frames: a glowing outline per module, faded in by setHighlight. */
  const frames = new Map<ModuleName, { material: THREE.MeshBasicMaterial; level: number }>();
  for (const [name, m] of Object.entries(MODULES) as [ModuleName, (typeof MODULES)[ModuleName]][]) {
    const w = m.w / UNIT;
    const h = m.h / UNIT;
    const t = 0.012;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 - t, -h / 2 - t);
    shape.lineTo(w / 2 + t, -h / 2 - t);
    shape.lineTo(w / 2 + t, h / 2 + t);
    shape.lineTo(-w / 2 - t, h / 2 + t);
    const hole = new THREE.Path();
    hole.moveTo(-w / 2, -h / 2);
    hole.lineTo(-w / 2, h / 2);
    hole.lineTo(w / 2, h / 2);
    hole.lineTo(w / 2, -h / 2);
    shape.holes.push(hole);
    const material = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, toneMapped: false, transparent: true, opacity: 0, depthWrite: false });
    const frame = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    frame.rotation.x = -Math.PI / 2;
    const at = toWorld(m.x + m.w / 2, m.y + m.h / 2);
    frame.position.set(at.x, TOP + 0.003, at.z);
    unit.add(frame);
    frames.set(name, { material, level: 0 });
  }

  /* Screens: planes a hair above their wells, drawn every frame they change. */
  const screenScale = options.phone ? 1.5 : 2.5;
  const screens = new Map<ScreenName, Screen>();
  for (const [name, rect] of Object.entries(SCREENS) as [ScreenName, Rect][]) {
    const sc = makeScreen(rect, screenScale);
    if (!sc) continue;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(rect.w / UNIT, rect.h / UNIT),
      new THREE.MeshBasicMaterial({ map: sc.texture, toneMapped: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    const at = toWorld(rect.x + rect.w / 2, rect.y + rect.h / 2);
    mesh.position.set(at.x, TOP + 0.004, at.z);
    unit.add(mesh);
    screens.set(name, sc);
  }

  /* ------------------------------------------------------------- state */

  let accent = new THREE.Color(0x5fe3ff);
  let accentCss = '#5fe3ff';
  /** Bumped on every re-skin, so each key knows its face is stale. */
  let skin = 0;
  let rate = 2; // 1/8T: the producer's default
  let vowel = 0;
  let highlight: ModuleName | 'grit' | null = null;
  let presetName = 'VINNY BASS 2';
  let analyser: AnalyserNode | null = null;
  let wave: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(2048));
  let level = 0;

  const pose: Pose = { px: 800, py: 450, dist: 1.6, azim: -0.5, elev: 0.75, shiftX: 0.3, shiftY: 0 };
  const shown: Pose = { ...pose };
  let settled = false;

  /* ------------------------------------------------------------ drawing */

  function drawFront(): void {
    const g = frontCanvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 2048, 96);
    g.fillStyle = C.front;
    g.font = `500 30px ${MONO}`;
    g.textBaseline = 'middle';
    g.fillText('GNARL   WAVETABLE RIDDIM SYNTHESIZER', 40, 48);
    g.textAlign = 'right';
    g.fillText('GNR2   140 BPM', 2008, 48);
    frontTexture.needsUpdate = true;
  }

  function wobPhase(t: number): number {
    const perSecond = ((RATES[rate] ?? 3) * BPM) / 60;
    return (t * perSecond) % 1;
  }

  /** The wobble's shape: a triangle, as the plugin's default wob draws. */
  const tri = (p: number): number => 1 - Math.abs(2 * p - 1);

  function line(sc: Screen, points: (x: number) => number, color: string, width: number, fillBelow = false): void {
    const { g, canvas } = sc;
    const W = canvas.width;
    const H = canvas.height;
    g.beginPath();
    for (let i = 0; i <= 160; i++) {
      const x = (i / 160) * W;
      const y = (0.5 - points(i / 160) * 0.42) * H;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    if (fillBelow) {
      g.lineTo(W, H);
      g.lineTo(0, H);
      g.closePath();
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `${color}55`);
      grad.addColorStop(1, `${color}00`);
      g.fillStyle = grad;
      g.fill();
      return;
    }
    g.strokeStyle = color;
    g.lineWidth = width;
    g.shadowColor = color;
    g.shadowBlur = width * 4;
    g.stroke();
    g.shadowBlur = 0;
  }

  function clear(sc: Screen): void {
    const { g, canvas } = sc;
    const grad = g.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, C.screenTop);
    grad.addColorStop(1, C.screenBottom);
    g.fillStyle = grad;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = C.screenGrid;
    g.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const x = (i / 8) * canvas.width;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, canvas.height); g.stroke();
    }
  }

  function drawScreens(t: number): void {
    const p = wobPhase(t);
    const depth = depthKnob ? depthKnob.shown : 0.7;
    const wob = tri(p) * depth + (1 - depth) * 0.5;
    const hasAudio = analyser !== null;
    if (analyser) {
      analyser.getByteTimeDomainData(wave);
      let sum = 0;
      for (let i = 0; i < wave.length; i++) { const v = ((wave[i] ?? 128) - 128) / 128; sum += v * v; }
      level = Math.sqrt(sum / wave.length);
    } else {
      level *= 0.9;
    }

    // OSC 1: the wavetable at WT POS, a saw leaning toward a square as the wob opens it
    const osc = screens.get('osc');
    if (osc) {
      clear(osc);
      if (hasAudio) {
        line(osc, (x) => (((wave[Math.floor(x * 1023)] ?? 128) - 128) / 128) * 1.9, accentCss, 2.4 * screenScale / 2);
      } else {
        const m = 0.25 + wob * 0.6;
        const f = (x: number): number => {
          const ph = (x * 1.5) % 1;
          const saw = 1 - 2 * ph;
          const sq = ph < 0.5 ? 0.85 : -0.85;
          return saw * (1 - m) + sq * m;
        };
        line(osc, f, accentCss, 0, true);
        line(osc, f, accentCss, 2.4 * screenScale / 2);
      }
      osc.texture.needsUpdate = true;
    }

    // VOWEL: three formant peaks; the wob walks them (the wob on the vowel)
    const vowelScreen = screens.get('vowel');
    if (vowelScreen) {
      clear(vowelScreen);
      const table = [[0.23, 0.42, 0.62], [0.2, 0.5, 0.7], [0.15, 0.58, 0.75], [0.25, 0.35, 0.6], [0.18, 0.3, 0.55]];
      const base = table[vowel] ?? table[0]!;
      const next = table[(vowel + 1) % 5]!;
      const k = wob * 0.8;
      const peaks = base.map((v, i) => v + ((next[i] ?? v) - v) * k);
      const f = (x: number): number => {
        let y = -0.75;
        for (const [i, c] of peaks.entries()) y += (1.55 - i * 0.35) * Math.exp(-((x - c) ** 2) / 0.0009);
        return Math.min(1.1, y);
      };
      line(vowelScreen, f, accentCss, 0, true);
      line(vowelScreen, f, accentCss, 2.4 * screenScale / 2);
      vowelScreen.texture.needsUpdate = true;
    }

    // WOBBLE LFO: two cycles of the triangle, the playhead at the real rate
    const lfo = screens.get('lfo');
    if (lfo) {
      clear(lfo);
      const f = (x: number): number => (tri((x * 2) % 1) * 2 - 1) * (0.2 + depth * 0.8);
      line(lfo, f, C.second, 2.4 * screenScale / 2);
      const { g, canvas } = lfo;
      const x = ((p + Math.floor((t * ((RATES[rate] ?? 3) * BPM)) / 60) % 2) / 2) * canvas.width;
      g.strokeStyle = C.screenInk;
      g.globalAlpha = 0.35;
      g.lineWidth = screenScale;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, canvas.height); g.stroke();
      g.globalAlpha = 1;
      const y = (0.5 - f(x / canvas.width) * 0.42) * canvas.height;
      g.fillStyle = C.screenInk;
      g.shadowColor = C.screenInk;
      g.shadowBlur = 10;
      g.beginPath(); g.arc(x, y, 3.2 * screenScale, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      lfo.texture.needsUpdate = true;
    }

    // OUT: the scope - the real audio while a sound plays
    const out = screens.get('out');
    if (out) {
      clear(out);
      const { g } = out;
      g.fillStyle = C.screenInk;
      g.font = `500 ${9 * screenScale}px ${MONO}`;
      g.textBaseline = 'top';
      g.fillText('OUT', 6 * screenScale, 3 * screenScale);
      const f = hasAudio
        ? (x: number): number => (((wave[Math.floor(x * 2047)] ?? 128) - 128) / 128) * 2.2
        : (x: number): number => Math.sin(x * 90 + t * 20) * 0.08 * (0.6 + 0.4 * Math.sin(x * 7 + t * 3));
      line(out, f, accentCss, 1.6 * screenScale / 2);
      out.texture.needsUpdate = true;
    }
  }

  function drawStatic(): void {
    const env = screens.get('env');
    if (env) {
      clear(env);
      const f = (x: number): number => {
        if (x < 0.07) return -0.9 + (x / 0.07) * 1.8;
        if (x < 0.8) return 0.9;
        const r = (x - 0.8) / 0.2;
        return -0.9 + 1.8 * Math.exp(-r * 4) * (1 - r);
      };
      line(env, f, accentCss, 0, true);
      line(env, f, accentCss, 2.4 * screenScale / 2);
      env.texture.needsUpdate = true;
    }
    const preset = screens.get('preset');
    if (preset) {
      const { g, canvas } = preset;
      g.fillStyle = C.presetBg;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = C.screenInk;
      g.font = `500 ${16 * screenScale}px ${MONO}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(presetName, canvas.width / 2, canvas.height / 2 + screenScale);
      g.fillStyle = C.screenDim;
      g.fillText('<', 16 * screenScale, canvas.height / 2);
      g.fillText('>', canvas.width - 16 * screenScale, canvas.height / 2);
      preset.texture.needsUpdate = true;
    }
  }

  /* --------------------------------------------------------------- loop */

  const target = new THREE.Vector3();
  let last = performance.now();
  let width = 0;
  let height = 0;

  function resize(): void {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    // Skip same-size resizes: a phone's address bar fires these while scrolling (CLAUDE.md §10).
    if (w === width && h === height) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function place(p: Pose): void {
    const at = toWorld(p.px, p.py);
    target.copy(at);
    // Distance in plate widths, scaled so the framing holds on a narrow screen.
    const aspect = Math.max(camera.aspect, 0.45);
    const fit = (8 * p.dist) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(aspect, 1.9));
    camera.position.set(
      at.x + fit * Math.cos(p.elev) * Math.sin(p.azim),
      at.y + fit * Math.sin(p.elev),
      at.z + fit * Math.cos(p.elev) * Math.cos(p.azim),
    );
    camera.lookAt(target);
    // The object sits off centre by shifting the projection, not by aiming the
    // camera off it: an aimed camera pitches the plate as well as moving it.
    if (width && height) {
      camera.setViewOffset(width, height, -p.shiftX * width * 0.5, p.shiftY * height * 0.5, width, height);
    }
  }

  function frame(now: number): void {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    resize();

    // Camera
    const k = options.reducedMotion ? 1 : ease(3.2, dt);
    let moving = 0;
    for (const key of ['px', 'py', 'dist', 'azim', 'elev', 'shiftX', 'shiftY'] as const) {
      const d = pose[key] - shown[key];
      shown[key] += d * k;
      moving = Math.max(moving, Math.abs(d) / (key === 'px' || key === 'py' ? 400 : 1));
    }
    settled = moving < 0.004;
    place(shown);

    const t = now / 1000;

    // Knobs sweep to their values
    for (const knob of knobs) {
      const before = knob.shown;
      knob.shown += (knob.value - knob.shown) * (options.reducedMotion ? 1 : ease(4, dt));
      if (Math.abs(knob.shown - before) > 1e-4 || knob.arc.userData.value === undefined) {
        knob.group.rotation.y = -(ARC_START + ARC_SWEEP * knob.shown) + Math.PI * 1.5;
        knob.arc.geometry.dispose();
        knob.arc.geometry = arcGeometry(knob.r, knob.shown);
        knob.arc.userData.value = knob.shown;
      }
    }

    // Keys: the chosen rate and vowel lit, a press on the wob's beat
    const phase = wobPhase(t);
    for (const k2 of keys) {
      const on = (k2.spec.group === 'rate' && k2.spec.index === rate) || (k2.spec.group === 'vowel' && k2.spec.index === vowel) ? 1 : 0;
      k2.on += (on - k2.on) * ease(10, dt);
      k2.press += ((k2.spec.group === 'rate' && on && phase < 0.18 && !options.reducedMotion ? 1 : 0) - k2.press) * ease(30, dt);
      k2.mesh.position.y = TOP + 0.025 - k2.press * 0.012;
      const lit = k2.on > 0.5;
      if (k2.painted !== `${lit}${accentCss}${skin}`) paintKey(k2, lit);
      if (k2.spec.group === 'ai') {
        (k2.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = highlight === 'header' ? 0.7 + 0.5 * Math.sin(t * 5) : 0.6;
      }
    }

    // Grit lights and frames
    const gritStep = Math.floor(t * ((RATES[rate] ?? 3) * BPM) / 60) % 4;
    for (const [name, f] of frames) {
      const lit = highlight === name || (highlight === 'grit' && GRIT.includes(name));
      f.level += ((lit ? 1 : 0) - f.level) * ease(5, dt);
      const stepBoost = highlight === 'grit' && GRIT[gritStep] === name ? 1 : 0.35;
      f.material.opacity = f.level * (highlight === 'grit' ? stepBoost : 0.9);
    }
    for (const [name, d] of dots) {
      if (!GRIT.includes(name)) continue;
      d.opacity = highlight === 'grit' ? (GRIT[gritStep] === name ? 1 : 0.25) : name === 'fold' || name === 'crush' ? 0.25 : 1;
    }

    // The mod wheel breathes with the sound
    const wheel = wheels[1];
    if (wheel) wheel.rotation.x = -0.4 + level * 2.2;

    // The light strip follows the output
    stripMaterial.color.copy(accent).multiplyScalar(0.6 + Math.min(1, level * 4) * 0.8);

    if (!options.reducedMotion || analyser) drawScreens(t);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  /* --------------------------------------------------------------- skin */

  let plateFonts = false;

  /** Everything the skin paints onto canvases: the plate, the front edge, the still screens. */
  function drawSkin(): void {
    if (!plateFonts) return; // the plate waits for its fonts; boot draws it then
    const s = options.phone ? 1.6 : Math.min(2.56, renderer.capabilities.maxTextureSize / PX_W);
    plateTexture.image = drawPlate(s, C);
    plateTexture.needsUpdate = true;
    drawFront();
    drawStatic();
  }

  function applyTheme(theme: UnitTheme): void {
    C = theme;
    skin += 1;
    renderer.toneMappingExposure = C.exposure;
    scene.environmentIntensity = C.environment;
    key.color.set(C.keyLight); key.intensity = C.keyIntensity;
    rim.color.set(C.rimLight); rim.intensity = C.rimIntensity;
    fill.color.set(C.fillLight); fill.intensity = C.fillIntensity;
    metal.color.set(C.metal); metal.metalness = C.metalness; metal.roughness = C.roughness;
    darkMetal.color.set(C.metalDark);
    plateMaterial.emissiveIntensity = C.plateGlow;
    plateMaterial.roughness = C.plateRoughness;
    (shadow.material as THREE.MeshBasicMaterial).opacity = C.shadow;
    knobCap.color.set(C.knobCap); knobCap.metalness = C.knobMetalness;
    knobSkirt.color.set(C.knobSkirt);
    pointerMaterial.color.set(C.pointer);
    arcMaterialDim.color.set(C.arcDim);
    arcMaterialViolet.color.set(C.second);
    wheelMaterial.color.set(C.wheel);
    drawSkin();
  }

  /** The live colour: screens, knob arcs, module lights, frames, the strip (in the loop). */
  function setAccent(hex: string): void {
    accentCss = hex;
    accent = new THREE.Color(hex);
    arcMaterial.color.set(hex);
    for (const d of dots.values()) d.color.set(hex);
    for (const f of frames.values()) f.material.color.set(hex);
    drawStatic();
  }

  /* --------------------------------------------------------------- boot */

  const ready = (async () => {
    try {
      await Promise.all([
        document.fonts.load(`500 16px ${MONO}`),
        document.fonts.load(`700 16px ${MONO}`),
        document.fonts.load(`800 30px ${DISPLAY}`),
      ]);
    } catch {
      // A missing font draws in the fallback; the plate still works.
    }
    plateFonts = true;
    drawSkin();
    drawStatic();
    drawScreens(0);
    place(shown);
    requestAnimationFrame(frame);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  })();

  return {
    ready,
    setPose(p, immediate = false) {
      Object.assign(pose, p);
      if (immediate) Object.assign(shown, p);
    },
    setRate(index) { rate = Math.max(0, Math.min(3, index)); },
    setVowel(index) { vowel = Math.max(0, Math.min(4, index)); },
    setDepth(value) { if (depthKnob) depthKnob.value = Math.max(0, Math.min(1, value)); },
    setHighlight(name) { highlight = name; },
    setAccent,
    setTheme(theme, hex) {
      applyTheme(theme);
      setAccent(hex);
    },
    setPreset(name) { presetName = name; drawStatic(); },
    setAudio(node) {
      analyser = node;
      if (node) wave = new Uint8Array(new ArrayBuffer(node.fftSize));
    },
    isSettled: () => settled,
  };
}
