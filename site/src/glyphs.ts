/*  GNARL's wordmark as a stroke font: polylines in a 0..0.9 by 0..1 box, y up.
    The site's boot screen drew its wordmark from these until 2027-01; they
    stay because tools/make_logo.py builds the plugin's logo from them
    (CLAUDE.md §4): change a glyph here, re-run it, re-embed, one commit. */
/*  A STROKE FONT, as polylines in a 0..0.9 by 0..1 box. Only the letters this
    screen says, because an unused glyph is bytes in every visitor's download.
    Add one when the copy needs it rather than typing the alphabet out now. */
export type Stroke = readonly (readonly [number, number])[];

export const GLYPHS: Record<string, readonly Stroke[]> = {
  A: [[[0, 0], [0.45, 1], [0.9, 0]], [[0.16, 0.35], [0.74, 0.35]]],
  C: [[[0.9, 0.8], [0.6, 1], [0.25, 1], [0, 0.75], [0, 0.25], [0.25, 0], [0.6, 0], [0.9, 0.2]]],
  D: [[[0, 0], [0, 1], [0.5, 1], [0.9, 0.7], [0.9, 0.3], [0.5, 0], [0, 0]]],
  E: [[[0.9, 1], [0, 1], [0, 0], [0.9, 0]], [[0, 0.5], [0.65, 0.5]]],
  G: [[[0.9, 0.8], [0.6, 1], [0.2, 1], [0, 0.75], [0, 0.25], [0.2, 0], [0.6, 0], [0.9, 0.2], [0.9, 0.45], [0.55, 0.45]]],
  I: [[[0.45, 0], [0.45, 1]], [[0.15, 1], [0.75, 1]], [[0.15, 0], [0.75, 0]]],
  K: [[[0, 0], [0, 1]], [[0.85, 1], [0.05, 0.45]], [[0.3, 0.62], [0.9, 0]]],
  L: [[[0, 1], [0, 0], [0.85, 0]]],
  N: [[[0, 0], [0, 1]], [[0, 1], [0.9, 0]], [[0.9, 0], [0.9, 1]]],
  O: [[[0.25, 1], [0.65, 1], [0.9, 0.75], [0.9, 0.25], [0.65, 0], [0.25, 0], [0, 0.25], [0, 0.75], [0.25, 1]]],
  R: [[[0, 0], [0, 1]], [[0, 1], [0.6, 1], [0.9, 0.8], [0.9, 0.6], [0.6, 0.45], [0, 0.45]], [[0.35, 0.45], [0.9, 0]]],
  T: [[[0, 1], [0.9, 1]], [[0.45, 1], [0.45, 0]]],
};

export const GLYPH_ADVANCE = 1.28;
