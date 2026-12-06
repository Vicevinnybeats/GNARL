/*
 * The wobble's shape library (docs/design/riddim-01-wobble.md): each shape
 * as Vital's LineGenerator JSON, the form a patch stores it in
 * (settings.wobble_shape) and the engine loads. Shared by the panel's
 * SHAPE row and the RIDDIM generator, so a shape is the same curve in both.
 *
 * LineGenerator's y is inverted - 0 is the TOP - so every point here is
 * written as a level v (0..1, 1 = full) and turned into y = 1 - v. A
 * vertical edge is two points at the same x. Curves are sampled densely
 * rather than bent with powers, so the shape does not hang on the sign
 * convention of a power.
 */

export interface LineShape {
  name: string;
  num_points: number;
  /** x, y pairs, y = 0 at the top. */
  points: number[];
  powers: number[];
  smooth: boolean;
}

type Point = readonly [x: number, v: number];

function line(name: string, pts: readonly Point[], smooth = false): LineShape {
  return {
    name,
    num_points: pts.length,
    points: pts.flatMap(([x, v]) => [x, 1 - v]),
    powers: pts.map(() => 0),
    smooth,
  };
}

function sampled(name: string, f: (x: number) => number, n: number): LineShape {
  const pts: Point[] = [];
  for (let i = 0; i <= n; i += 1) pts.push([i / n, Math.min(1, Math.max(0, f(i / n)))]);
  return line(name, pts);
}

function stepped(steps: number): LineShape {
  // A staircase down from full to closed, one level per step, and back up at
  // the cycle's end: each step a held value with vertical edges.
  const pts: Point[] = [];
  for (let i = 0; i < steps; i += 1) {
    const v = 1 - i / (steps - 1);
    pts.push([i / steps, v], [(i + 1) / steps, v]);
  }
  return line(`Stepped ${steps}`, pts);
}

export const SHAPE_NAMES = [
  'sine', 'triangle', 'square', 'stepped 4', 'stepped 8', 'stepped 16', 'ramp down', 'yoi', 'half-sine bounce',
] as const;
export type ShapeName = (typeof SHAPE_NAMES)[number];

/** The shape as LineGenerator JSON, a fresh copy. */
export function shape(name: ShapeName): LineShape {
  switch (name) {
    case 'sine':
      // Vital's initSin: a smoothed triangle, from the top.
      return line('Sin', [[0, 1], [0.5, 0], [1, 1]], true);
    case 'triangle':
      return line('Triangle', [[0, 1], [0.5, 0], [1, 1]]);
    case 'square':
      return line('Square', [[0, 1], [0.5, 1], [0.5, 0], [1, 0]]);
    case 'stepped 4':
      return stepped(4);
    case 'stepped 8':
      return stepped(8);
    case 'stepped 16':
      return stepped(16);
    case 'ramp down':
      // Full at the hit, a slightly curved fall, and a hard reset to full at
      // the next cycle.
      return sampled('Ramp Down', (x) => Math.pow(1 - x, 1.4), 12);
    case 'yoi':
      // The "yoi": a fast scoop up, a held top, and a fall that lingers in
      // the middle - the shape a formant sweep makes saying "yoi".
      return sampled('Yoi', (x) => {
        if (x < 0.12) return Math.sin((x / 0.12) * Math.PI * 0.5);
        if (x < 0.4) return 1 - 0.15 * ((x - 0.12) / 0.28);
        if (x < 0.75) return 0.85 - 0.55 * Math.pow((x - 0.4) / 0.35, 0.8);
        return 0.3 * (1 - (x - 0.75) / 0.25);
      }, 32);
    case 'half-sine bounce':
      // |sin|: a bounce that touches the floor once a cycle, a sharp corner.
      return sampled('Bounce', (x) => Math.sin(Math.PI * x), 24);
  }
}
