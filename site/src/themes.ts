/*  SKINS: one table per look, for the 3D unit AND the page, so the two can
 *  never disagree. The unit reads `unit` (device.ts: the plate it draws,
 *  its materials, its lights, its screens); the page reads `css` (set on
 *  :root, over the defaults in site.css); `accents` are the colours a
 *  playing sound repaints both with (main.ts).
 *
 *  VIOLET is the plugin's own panel and the default. The others keep the
 *  unit and the layout and change only what it is made of.
 *
 *  Pick one with ?theme=<id>, or the SKIN row in the footer (remembered).
 */

export interface UnitTheme {
  /** The top plate: a diagonal gradient under the modules. */
  plateA: string;
  plateB: string;
  /** How much the plate lights itself, 0..1: a pale plate needs less. */
  plateGlow: number;
  /** The plate's finish: a pale one must be matte, or the key light's glare washes its labels out. */
  plateRoughness: number;
  panelTop: string;
  panelBottom: string;
  border: string;
  text: string;
  dim: string;
  faint: string;
  chip: string;
  chipBorder: string;
  chipText: string;
  /** A chip that is on (MONO, AMP, DRIVE) and the AI PRESET key. */
  chipOn: string;
  chipOnText: string;
  /** The second colour: the wobble's line, the lit rate key, the matrix. */
  second: string;
  secondSoft: string;
  secondInk: string;
  track: string;
  well: string;
  ring: string;
  logo: string;
  /** The engraved line along the front edge. */
  front: string;
  screenTop: string;
  screenBottom: string;
  screenGrid: string;
  screenInk: string;
  screenDim: string;
  presetBg: string;
  /** Materials, as three.js colours. */
  metal: number;
  metalness: number;
  roughness: number;
  metalDark: number;
  knobCap: number;
  knobMetalness: number;
  knobSkirt: number;
  pointer: number;
  wheel: number;
  arcDim: number;
  /** Lights: a key from above-front, a rim behind, a low fill. */
  keyLight: number;
  keyIntensity: number;
  rimLight: number;
  rimIntensity: number;
  fillLight: number;
  fillIntensity: number;
  environment: number;
  exposure: number;
  /** The soft shadow under the unit. */
  shadow: number;
}

export interface Theme {
  id: string;
  label: string;
  /** The swatch in the picker: body, then accent. */
  swatch: [string, string];
  accents: string[];
  unit: UnitTheme;
  css: Record<string, string>;
}

const violet: Theme = {
  id: 'violet',
  label: 'Violet',
  swatch: ['#3a2472', '#5fe3ff'],
  accents: ['#5fe3ff', '#c7a1ff', '#ff6fd8', '#8dff9a', '#ffc46b', '#6f9bff'],
  unit: {
    plateA: '#2b1763', plateB: '#150a36', plateGlow: 0.32, plateRoughness: 0.62,
    panelTop: '#3a2472', panelBottom: '#1c0f3d', border: '#4a2f87',
    text: '#f4f0ff', dim: '#b8a8dc', faint: '#7e6ca6',
    chip: '#151f3d', chipBorder: '#2a3a68', chipText: '#93a6d4', chipOn: '#3d8bff', chipOnText: '#ffffff',
    second: '#b06bff', secondSoft: '#c7a1ff', secondInk: '#2a1563',
    track: '#3a2472', well: '#08041a', ring: '#2b1d55', logo: '#5fe3ff', front: 'rgba(199, 161, 255, 0.55)',
    screenTop: '#120a30', screenBottom: '#090418', screenGrid: 'rgba(120, 100, 190, 0.14)',
    screenInk: '#f4f0ff', screenDim: '#b8a8dc', presetBg: '#1a1142',
    metal: 0x24134f, metalness: 0.75, roughness: 0.32, metalDark: 0x120a2c,
    knobCap: 0x2a1d55, knobMetalness: 0.6, knobSkirt: 0x0f0a24, pointer: 0xf4f0ff, wheel: 0x1b1240, arcDim: 0x3a6f88,
    keyLight: 0xf2ecff, keyIntensity: 2.1, rimLight: 0xb06bff, rimIntensity: 60, fillLight: 0x5fe3ff, fillIntensity: 18,
    environment: 0.55, exposure: 1.05, shadow: 0.75,
  },
  css: {
    '--bg': '#12092a', '--bg-deep': '#0a0519',
    '--panel-top': 'rgba(58, 36, 114, 0.82)', '--panel-bottom': 'rgba(28, 15, 61, 0.9)',
    '--card-top': 'rgba(58, 36, 114, 0.9)', '--card-bottom': 'rgba(20, 10, 46, 0.94)',
    '--border': '#4a2f87', '--border-strong': '#6b45b8',
    '--text': '#f4f0ff', '--text-dim': '#b8a8dc', '--text-faint': '#8f7db8',
    '--violet': '#b06bff', '--violet-soft': '#c7a1ff', '--on-soft': '#2a1563',
    '--chip': '#151f3d', '--chip-border': '#2a3a68', '--chip-text': '#93a6d4',
    '--accent': '#5fe3ff', '--on-accent': '#0a0519', '--blue': '#3d8bff', '--logo': '#5fe3ff',
    '--glow-1': '#2a1666', '--glow-2': '#1a0d48', '--shade': '10, 5, 25', '--hover': '176, 107, 255',
  },
};

const chrome: Theme = {
  id: 'chrome',
  label: 'Chrome',
  swatch: ['#c3c8d1', '#64e6ff'],
  accents: ['#64e6ff', '#e6ebf2', '#ff6fd8', '#8dff9a', '#ffc46b', '#6f9bff'],
  unit: {
    plateA: '#262930', plateB: '#131519', plateGlow: 0.3, plateRoughness: 0.62,
    panelTop: '#31353e', panelBottom: '#1b1d23', border: '#474c57',
    text: '#f1f3f7', dim: '#a9b0bd', faint: '#6d7380',
    chip: '#15181e', chipBorder: '#363c47', chipText: '#9aa3b2', chipOn: '#e9edf3', chipOnText: '#111318',
    second: '#dfe6f1', secondSoft: '#e6ebf2', secondInk: '#15171c',
    track: '#363c47', well: '#08090b', ring: '#2c3038', logo: '#64e6ff', front: 'rgba(24, 26, 31, 0.62)',
    screenTop: '#0e1116', screenBottom: '#07080b', screenGrid: 'rgba(160, 175, 200, 0.12)',
    screenInk: '#eef2f7', screenDim: '#9aa3b2', presetBg: '#11141a',
    metal: 0xbfc4cd, metalness: 0.92, roughness: 0.26, metalDark: 0x1a1c21,
    knobCap: 0xcfd4dc, knobMetalness: 0.9, knobSkirt: 0x15171b, pointer: 0x111318, wheel: 0x1a1c21, arcDim: 0x3e5866,
    keyLight: 0xffffff, keyIntensity: 2.3, rimLight: 0x9fb7ff, rimIntensity: 40, fillLight: 0x64e6ff, fillIntensity: 14,
    environment: 0.75, exposure: 1.0, shadow: 0.8,
  },
  css: {
    '--bg': '#101216', '--bg-deep': '#08090b',
    '--panel-top': 'rgba(40, 44, 52, 0.85)', '--panel-bottom': 'rgba(20, 22, 27, 0.92)',
    '--card-top': 'rgba(40, 44, 52, 0.9)', '--card-bottom': 'rgba(16, 18, 22, 0.94)',
    '--border': '#363c47', '--border-strong': '#5a6270',
    '--text': '#f1f3f7', '--text-dim': '#aab1be', '--text-faint': '#7a8190',
    '--violet': '#dfe6f1', '--violet-soft': '#e6ebf2', '--on-soft': '#15171c',
    '--chip': '#15181e', '--chip-border': '#363c47', '--chip-text': '#9aa3b2',
    '--accent': '#64e6ff', '--on-accent': '#08090b', '--blue': '#3d8bff', '--logo': '#64e6ff',
    '--glow-1': '#1c2a38', '--glow-2': '#181b22', '--shade': '8, 9, 11', '--hover': '223, 230, 241',
  },
};

const acid: Theme = {
  id: 'acid',
  label: 'Acid',
  swatch: ['#1c1e1f', '#b6ff3b'],
  accents: ['#b6ff3b', '#d9a8ff', '#ff6fd8', '#5fe3ff', '#ffe14d', '#ff8a3d'],
  unit: {
    plateA: '#131415', plateB: '#0a0a0b', plateGlow: 0.34, plateRoughness: 0.62,
    panelTop: '#1e2021', panelBottom: '#121314', border: '#30352f',
    text: '#eef5e6', dim: '#a3ad98', faint: '#636b5c',
    chip: '#151714', chipBorder: '#2d322a', chipText: '#98a38d', chipOn: '#b6ff3b', chipOnText: '#0b0c08',
    second: '#c77dff', secondSoft: '#d9a8ff', secondInk: '#1c0b2e',
    track: '#2d322a', well: '#050605', ring: '#262a24', logo: '#b6ff3b', front: 'rgba(182, 255, 59, 0.42)',
    screenTop: '#0c0f0a', screenBottom: '#050705', screenGrid: 'rgba(150, 200, 110, 0.12)',
    screenInk: '#eef5e6', screenDim: '#a3ad98', presetBg: '#101310',
    metal: 0x161718, metalness: 0.35, roughness: 0.62, metalDark: 0x0a0a0b,
    knobCap: 0x202223, knobMetalness: 0.3, knobSkirt: 0x0b0b0c, pointer: 0xeef5e6, wheel: 0x141516, arcDim: 0x4a6a2a,
    keyLight: 0xf4ffe8, keyIntensity: 2.0, rimLight: 0x9dff3b, rimIntensity: 45, fillLight: 0xc77dff, fillIntensity: 14,
    environment: 0.5, exposure: 1.05, shadow: 0.8,
  },
  css: {
    '--bg': '#0e100d', '--bg-deep': '#060705',
    '--panel-top': 'rgba(30, 33, 30, 0.86)', '--panel-bottom': 'rgba(16, 18, 16, 0.92)',
    '--card-top': 'rgba(30, 33, 30, 0.9)', '--card-bottom': 'rgba(12, 14, 12, 0.94)',
    '--border': '#2d322a', '--border-strong': '#4d5946',
    '--text': '#eef5e6', '--text-dim': '#a9b39e', '--text-faint': '#717a68',
    '--violet': '#c77dff', '--violet-soft': '#d9a8ff', '--on-soft': '#1c0b2e',
    '--chip': '#151714', '--chip-border': '#2d322a', '--chip-text': '#98a38d',
    '--accent': '#b6ff3b', '--on-accent': '#0b0c08', '--blue': '#c77dff', '--logo': '#b6ff3b',
    '--glow-1': '#1d2e10', '--glow-2': '#1b1024', '--shade': '6, 7, 5', '--hover': '182, 255, 59',
  },
};

const infrared: Theme = {
  id: 'infrared',
  label: 'Infrared',
  swatch: ['#3b1416', '#ff5a1f'],
  accents: ['#ff5a1f', '#ffc861', '#ff3d7f', '#ffe14d', '#ff8a3d', '#ff6fd8'],
  unit: {
    plateA: '#2b0f11', plateB: '#140607', plateGlow: 0.32, plateRoughness: 0.62,
    panelTop: '#3d1517', panelBottom: '#1e0a0b', border: '#5e2327',
    text: '#fff1ea', dim: '#d8aea3', faint: '#8c5e56',
    chip: '#200c0d', chipBorder: '#4a1e20', chipText: '#d09a8e', chipOn: '#ff5a1f', chipOnText: '#1a0604',
    second: '#ffb020', secondSoft: '#ffc861', secondInk: '#2a1502',
    track: '#4a1e20', well: '#0a0303', ring: '#3d1719', logo: '#ff5a1f', front: 'rgba(255, 176, 32, 0.5)',
    screenTop: '#170809', screenBottom: '#0a0304', screenGrid: 'rgba(255, 120, 90, 0.12)',
    screenInk: '#fff1ea', screenDim: '#d8aea3', presetBg: '#1e0a0b',
    metal: 0x2e0e0f, metalness: 0.78, roughness: 0.3, metalDark: 0x120606,
    knobCap: 0x3a1517, knobMetalness: 0.6, knobSkirt: 0x120606, pointer: 0xfff1ea, wheel: 0x1e0a0b, arcDim: 0x7a3a22,
    keyLight: 0xfff0e6, keyIntensity: 2.1, rimLight: 0xff3d1f, rimIntensity: 60, fillLight: 0xffb020, fillIntensity: 16,
    environment: 0.55, exposure: 1.05, shadow: 0.8,
  },
  css: {
    '--bg': '#170708', '--bg-deep': '#0b0304',
    '--panel-top': 'rgba(61, 21, 23, 0.84)', '--panel-bottom': 'rgba(30, 10, 11, 0.92)',
    '--card-top': 'rgba(61, 21, 23, 0.9)', '--card-bottom': 'rgba(22, 7, 8, 0.94)',
    '--border': '#5e2327', '--border-strong': '#8c3a33',
    '--text': '#fff1ea', '--text-dim': '#dcb3a8', '--text-faint': '#9a6b62',
    '--violet': '#ffb020', '--violet-soft': '#ffc861', '--on-soft': '#2a1502',
    '--chip': '#200c0d', '--chip-border': '#4a1e20', '--chip-text': '#d09a8e',
    '--accent': '#ff5a1f', '--on-accent': '#1a0604', '--blue': '#ff3d7f', '--logo': '#ff5a1f',
    '--glow-1': '#4a1410', '--glow-2': '#2a0a12', '--shade': '11, 3, 4', '--hover': '255, 90, 31',
  },
};

const arctic: Theme = {
  id: 'arctic',
  label: 'Arctic',
  swatch: ['#eef1f6', '#2f6bff'],
  accents: ['#2f6bff', '#7b4dff', '#e0337a', '#0f9d6b', '#e07b00', '#0aa5c2'],
  unit: {
    plateA: '#f4f6fa', plateB: '#dde2ea', plateGlow: 0.1, plateRoughness: 0.95,
    panelTop: '#ffffff', panelBottom: '#eceff5', border: '#c6cdd9',
    text: '#1a2030', dim: '#56607a', faint: '#9aa2b5',
    chip: '#e6eaf1', chipBorder: '#c3cad7', chipText: '#4a5470', chipOn: '#2f6bff', chipOnText: '#ffffff',
    second: '#7b4dff', secondSoft: '#a98bff', secondInk: '#ffffff',
    track: '#d5dbe6', well: '#20263a', ring: '#cfd5e0', logo: '#2f6bff', front: 'rgba(26, 32, 48, 0.5)',
    screenTop: '#151b2e', screenBottom: '#0b0f1c', screenGrid: 'rgba(140, 160, 210, 0.14)',
    screenInk: '#eef2ff', screenDim: '#9aa6c8', presetBg: '#151b2e',
    metal: 0xe8ebf0, metalness: 0.15, roughness: 0.34, metalDark: 0x2b3040,
    knobCap: 0xf4f6fa, knobMetalness: 0.1, knobSkirt: 0x2b3040, pointer: 0x1a2030, wheel: 0x2b3040, arcDim: 0x9fb0d6,
    keyLight: 0xffffff, keyIntensity: 1.7, rimLight: 0x9db4ff, rimIntensity: 28, fillLight: 0xffffff, fillIntensity: 8,
    environment: 0.6, exposure: 0.95, shadow: 0.38,
  },
  css: {
    '--bg': '#eef1f6', '--bg-deep': '#e1e6ee',
    '--panel-top': 'rgba(255, 255, 255, 0.86)', '--panel-bottom': 'rgba(240, 243, 248, 0.92)',
    '--card-top': 'rgba(255, 255, 255, 0.92)', '--card-bottom': 'rgba(236, 240, 246, 0.95)',
    '--border': '#c8cfdb', '--border-strong': '#9aa6bd',
    '--text': '#151a28', '--text-dim': '#4b5570', '--text-faint': '#7d869c',
    '--violet': '#7b4dff', '--violet-soft': '#7b4dff', '--on-soft': '#ffffff',
    '--chip': '#ffffff', '--chip-border': '#c3cad7', '--chip-text': '#4a5470',
    '--accent': '#2f6bff', '--on-accent': '#ffffff', '--blue': '#151a28', '--logo': '#2f6bff',
    '--glow-1': '#cfdcff', '--glow-2': '#ebe1ff', '--shade': '238, 241, 246', '--hover': '123, 77, 255',
  },
};

export const THEMES: Theme[] = [violet, chrome, acid, infrared, arctic];

export const DEFAULT_THEME = violet;

export function findTheme(id: string | null | undefined): Theme | undefined {
  return THEMES.find((t) => t.id === id);
}
