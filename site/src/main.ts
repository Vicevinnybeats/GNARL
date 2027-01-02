/*  The landing page: the GNARL unit behind, the sections in front.
 *
 *  Each section names a POSE (data-pose) - where the camera looks and from
 *  where - and what the unit should light. The scroll position between two
 *  section centres blends their poses; the unit eases toward the blend as a
 *  function of time (device.ts), so a fast flick glides instead of cutting.
 *
 *  Ideas taken from the 808VINNY site (the producer's beat store): the split
 *  hero with the object beside the words, the headings that click into
 *  place, a shelf of sounds where whatever plays repaints the page, the
 *  price as coloured bars with one open, and a last panel of big link tiles.
 */
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './site.css';

import { type Device, type ModuleName, type Pose, createDevice } from './device';
import { DEFAULT_THEME, THEMES, type Theme, findTheme } from './themes';

const phoneQuery = window.matchMedia('(max-width: 820px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ poses */

type PoseName = 'top' | 'wobble' | 'vowel' | 'sounds' | 'grit' | 'ai' | 'pricing' | 'download' | 'end';

/*  Desktop: the object sits right of the words (shiftX), the words keep the
    left. Phone: the object sits in the top part of the screen and the cards
    pass over its lower edge. Distances are in plate widths: 2 shows the
    plate at half the screen's width. */
const DESKTOP: Record<PoseName, Pose> = {
  top: { px: 800, py: 450, dist: 1.85, azim: -0.42, elev: 0.66, shiftX: 0.44, shiftY: 0.02 },
  wobble: { px: 330, py: 560, dist: 0.78, azim: -0.22, elev: 0.98, shiftX: 0.44, shiftY: 0 },
  vowel: { px: 1330, py: 250, dist: 0.8, azim: 0.28, elev: 0.95, shiftX: 0.44, shiftY: 0 },
  sounds: { px: 800, py: 300, dist: 2.3, azim: 0.3, elev: 0.82, shiftX: 0.52, shiftY: 0.46 },
  grit: { px: 770, py: 800, dist: 1.15, azim: 0.12, elev: 0.82, shiftX: 0.56, shiftY: 0.05 },
  ai: { px: 560, py: 60, dist: 0.85, azim: -0.18, elev: 0.88, shiftX: 0.44, shiftY: 0 },
  pricing: { px: 800, py: 420, dist: 1.9, azim: 0.95, elev: 0.32, shiftX: 0.5, shiftY: 0 },
  download: { px: 800, py: 450, dist: 2.1, azim: 0.0, elev: 1.3, shiftX: 0.58, shiftY: 0 },
  end: { px: 800, py: 450, dist: 2.4, azim: -0.75, elev: 0.5, shiftX: 0, shiftY: 0.56 },
};

const PHONE: Record<PoseName, Pose> = {
  top: { px: 800, py: 450, dist: 1.35, azim: -0.42, elev: 0.75, shiftX: 0, shiftY: 0.5 },
  wobble: { px: 330, py: 560, dist: 0.55, azim: -0.2, elev: 1.0, shiftX: 0, shiftY: 0.52 },
  vowel: { px: 1330, py: 250, dist: 0.55, azim: 0.25, elev: 1.0, shiftX: 0, shiftY: 0.52 },
  sounds: { px: 800, py: 260, dist: 1.1, azim: 0.3, elev: 0.85, shiftX: 0, shiftY: 0.55 },
  grit: { px: 770, py: 800, dist: 0.62, azim: 0.1, elev: 0.9, shiftX: 0, shiftY: 0.52 },
  ai: { px: 560, py: 60, dist: 0.55, azim: -0.15, elev: 0.95, shiftX: 0, shiftY: 0.52 },
  pricing: { px: 800, py: 420, dist: 1.25, azim: 0.95, elev: 0.4, shiftX: 0, shiftY: 0.55 },
  download: { px: 800, py: 450, dist: 1.2, azim: 0, elev: 1.3, shiftX: 0, shiftY: 0.55 },
  end: { px: 800, py: 450, dist: 1.3, azim: -0.75, elev: 0.55, shiftX: 0, shiftY: 0.5 },
};

const LIGHT: Partial<Record<PoseName, ModuleName | 'grit'>> = {
  wobble: 'wobble',
  vowel: 'vowel',
  grit: 'grit',
  ai: 'header',
};

/* ----------------------------------------------------------------- accent */

/*  Whatever plays repaints the page: the accent is a CSS variable AND the
    unit's screens, so the two never disagree. Cyan is the plugin's own. */
const root = document.documentElement;

/* ------------------------------------------------------------------ skin */

/*  ?theme=<id> wins (a link can show one), then the last one picked in the
    footer, then the plugin's own violet. */
const SKIN_KEY = 'gnarl-skin';
function storedSkin(): string | null {
  try { return window.localStorage.getItem(SKIN_KEY); } catch { return null; }
}
let theme: Theme =
  findTheme(new URLSearchParams(window.location.search).get('theme')) ?? findTheme(storedSkin()) ?? DEFAULT_THEME;
let ACCENTS = theme.accents;

function paintPage(t: Theme): void {
  for (const [name, value] of Object.entries(t.css)) root.style.setProperty(name, value);
  root.dataset.theme = t.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.css['--bg'] ?? '#12092a');
}
paintPage(theme);

function setAccent(device: Device | null, hex: string): void {
  root.style.setProperty('--accent', hex);
  device?.setAccent(hex);
}

/* ------------------------------------------------------------------ boot */

const canvas = document.querySelector<HTMLCanvasElement>('#stage');
const device = canvas ? createDevice(canvas, { phone: phoneQuery.matches, reducedMotion, theme: theme.unit }) : null;
device?.setAccent(theme.accents[0] ?? '#5fe3ff');
if (!device) root.classList.add('no-webgl');

const sections = [...document.querySelectorAll<HTMLElement>('[data-pose]')];
let centres: number[] = [];

function measure(): void {
  centres = sections.map((s) => s.offsetTop + s.offsetHeight / 2 - window.innerHeight / 2);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function blend(a: Pose, b: Pose, f: number): Pose {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) out[key] = a[key] + (b[key] - a[key]) * f;
  return out;
}

let current: PoseName = 'top';

function onScroll(immediate = false): void {
  if (!device || centres.length === 0) return;
  const table = phoneQuery.matches ? PHONE : DESKTOP;
  const y = window.scrollY;
  let i = 0;
  while (i < centres.length - 1 && y >= (centres[i + 1] ?? Infinity)) i += 1;
  const a = sections[i]?.dataset.pose as PoseName;
  const b = (sections[i + 1]?.dataset.pose ?? a) as PoseName;
  const span = (centres[i + 1] ?? (centres[i] ?? 0) + 1) - (centres[i] ?? 0);
  const raw = span > 0 ? (y - (centres[i] ?? 0)) / span : 0;
  // Hold each pose through the middle of its section; travel between.
  const f = smooth(0.2, 0.8, raw);
  device.setPose(blend(table[a], table[b], f), immediate);

  const near = raw < 0.5 ? a : b;
  if (near !== current) {
    current = near;
    device.setHighlight(LIGHT[near] ?? null);
    for (const link of document.querySelectorAll<HTMLAnchorElement>('.nav__links a')) {
      link.classList.toggle('is-on', link.hash === `#${near}`);
    }
  }
  // The wobble's DEPTH knob turns up as its section arrives.
  const wobble = sections.findIndex((s) => s.id === 'wobble');
  const d = Math.abs(y - (centres[wobble] ?? 0)) / window.innerHeight;
  device.setDepth(0.25 + 0.75 * (1 - Math.min(1, d)));
}

measure();
onScroll(true);
window.addEventListener('scroll', () => onScroll(), { passive: true });
window.addEventListener('resize', () => { measure(); onScroll(); });
phoneQuery.addEventListener('change', () => { measure(); onScroll(true); });
// Fonts change line lengths and so every section's height.
void document.fonts.ready.then(() => { measure(); onScroll(); });

device?.ready.then(() => root.classList.add('is-ready'));
// With no WebGL, or if it stalls, the page must not wait on it.
window.setTimeout(() => root.classList.add('is-ready'), 2500);

/* ------------------------------------------------ headings click into place */

const reveal = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        reveal.unobserve(e.target);
      }
    }
  },
  { rootMargin: '0px 0px -12% 0px' },
);
for (const node of document.querySelectorAll('[data-in]')) reveal.observe(node);

/* ------------------------------------------------------------ rate, vowel */

const READOUT = ['2.3 wobs a second at 140 BPM', '4.7 wobs a second at 140 BPM', '7 wobs a second at 140 BPM', '9.3 wobs a second at 140 BPM'];
const readout = document.querySelector<HTMLElement>('[data-readout]');

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-rate]')) {
  button.addEventListener('click', () => {
    const index = Number(button.dataset.rate);
    device?.setRate(index);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rate]')) b.setAttribute('aria-pressed', String(b === button));
    if (readout) readout.textContent = READOUT[index] ?? '';
  });
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-vowel]')) {
  button.addEventListener('click', () => {
    device?.setVowel(Number(button.dataset.vowel));
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-vowel]')) b.setAttribute('aria-pressed', String(b === button));
  });
}

/* The grit chain's chips light with the unit's sequence: one per wob. */
const chips = [...document.querySelectorAll<HTMLElement>('[data-grit]')];
if (chips.length && !reducedMotion) {
  let step = 0;
  window.setInterval(() => {
    if (current !== 'grit') return;
    step = (step + 1) % chips.length;
    chips.forEach((c, i) => c.classList.toggle('is-on', i === step));
  }, 1000 / 7);
}

/* ------------------------------------------------------------------ sounds */

interface Sound { title: string; file: string; note?: string }

const BASE = './sounds/';
const shelf = document.querySelector<HTMLOListElement>('.shelf');
const audio = new Audio();
audio.preload = 'none';
let sounds: Sound[] = [];
let playing = -1;
let analyser: AnalyserNode | null = null;
let context: AudioContext | null = null;

const titleCase = (s: string): string => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** The analyser is made on the first press: an AudioContext may only start from a gesture. */
function wire(): void {
  if (context || !device) return;
  try {
    context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    analyser.connect(context.destination);
  } catch {
    context = null;
    analyser = null;
  }
}

function render(): void {
  for (const node of document.querySelectorAll<HTMLElement>('[data-play]')) {
    const on = Number(node.dataset.play) === playing && !audio.paused;
    node.setAttribute('aria-pressed', String(on));
    node.classList.toggle('is-playing', on);
  }
}

function play(index: number): void {
  const sound = sounds[index];
  if (!sound) return;
  wire();
  void context?.resume();
  if (playing === index && !audio.paused) {
    audio.pause();
    return;
  }
  if (playing !== index) {
    playing = index;
    audio.src = BASE + sound.file;
  }
  setAccent(device, ACCENTS[index % ACCENTS.length] ?? ACCENTS[0]!);
  device?.setPreset(sound.title);
  void audio.play().catch(() => render());
}

audio.addEventListener('play', () => { device?.setAudio(analyser); render(); });
audio.addEventListener('pause', () => { device?.setAudio(null); render(); });
audio.addEventListener('ended', () => { audio.currentTime = 0; device?.setAudio(null); render(); });
audio.addEventListener('timeupdate', () => {
  if (playing < 0 || !audio.duration) return;
  document.querySelector<HTMLElement>(`.spine[data-play="${playing}"]`)?.style.setProperty('--progress', String(audio.currentTime / audio.duration));
});

async function mountShelf(): Promise<void> {
  try {
    const response = await fetch(`${BASE}sounds.json`);
    if (!response.ok) throw new Error(String(response.status));
    sounds = ((await response.json()) as { sounds?: Sound[] }).sounds ?? [];
  } catch {
    sounds = [];
  }
  if (!shelf || sounds.length === 0) {
    if (shelf) shelf.hidden = true;
    document.querySelector<HTMLElement>('.latest')?.setAttribute('hidden', '');
    return;
  }
  const first = document.querySelector<HTMLElement>('[data-title="0"]');
  if (first && sounds[0]) first.textContent = titleCase(sounds[0].title);

  for (const [i, sound] of sounds.entries()) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'spine';
    button.dataset.play = String(i);
    button.style.setProperty('--tone', ACCENTS[i % ACCENTS.length] ?? ACCENTS[0]!);
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', `Play ${titleCase(sound.title)}`);
    const number = document.createElement('span');
    number.className = 'spine__n';
    number.textContent = String(i + 1).padStart(2, '0');
    const title = document.createElement('span');
    title.className = 'spine__title';
    title.textContent = titleCase(sound.title);
    const note = document.createElement('span');
    note.className = 'spine__note';
    note.textContent = sound.note ?? '';
    const wave = document.createElement('span');
    wave.className = 'spine__wave';
    wave.setAttribute('aria-hidden', 'true');
    for (let k = 0; k < 18; k++) {
      const bar = document.createElement('i');
      // A fixed pattern per sound: a picture of a wob, not a measurement of the file.
      bar.style.setProperty('--h', String(0.25 + 0.75 * Math.abs(Math.sin((k + 1) * (i + 2) * 0.7))));
      wave.append(bar);
    }
    const bar = document.createElement('span');
    bar.className = 'spine__bar';
    button.append(number, title, note, wave, bar);
    li.append(button);
    shelf.append(li);
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-play]')) {
    node.addEventListener('click', () => play(Number(node.dataset.play)));
  }
  measure();
  onScroll();
}

void mountShelf();

/*  For tools/screenshot_site.mjs: whether the camera has arrived. A fixed
    wait before a screenshot is a guess at the frame rate (CLAUDE.md §10). */
declare global {
  interface Window { gnarlSite?: { isSettled(): boolean; ready: Promise<void> | null } }
}
window.gnarlSite = { isSettled: () => device?.isSettled() ?? true, ready: device?.ready ?? null };

/* ------------------------------------------------------------ skin picker */

/*  The footer's SKIN row: one swatch per theme. Picking one re-skins the
    unit and the page in place and is remembered on this device. */
const skins = document.querySelector<HTMLElement>('.skins');
function markSkin(): void {
  for (const b of skins?.querySelectorAll<HTMLButtonElement>('button') ?? []) {
    b.setAttribute('aria-pressed', String(b.dataset.skin === theme.id));
  }
}
function pickSkin(t: Theme): void {
  theme = t;
  ACCENTS = t.accents;
  paintPage(t);
  const accent = t.accents[0] ?? '#5fe3ff';
  device?.setTheme(t.unit, accent);
  setAccent(device, accent);
  for (const [i, b] of document.querySelectorAll<HTMLElement>('.spine').entries()) {
    b.style.setProperty('--tone', ACCENTS[i % ACCENTS.length] ?? accent);
  }
  try { window.localStorage.setItem(SKIN_KEY, t.id); } catch { /* private mode: not remembered */ }
  markSkin();
}
if (skins) {
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.skin = t.id;
    b.title = t.label;
    b.setAttribute('aria-label', `${t.label} skin`);
    b.style.setProperty('--sw-a', t.swatch[0]);
    b.style.setProperty('--sw-b', t.swatch[1]);
    b.innerHTML = '<i></i>';
    b.append(t.label);
    b.addEventListener('click', () => pickSkin(t));
    skins.append(b);
  }
  markSkin();
}
