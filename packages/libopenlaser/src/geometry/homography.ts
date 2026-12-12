/**
 * Plane-to-plane perspective maps (homographies), for lining a camera image up with the bed.
 * A camera looking at the bed from an angle sees it as a general quadrilateral; four point pairs
 * fix the map exactly.
 */
import type { Vec2 } from './types';

/** Row-major 3 × 3 matrix [h0 … h8]: x' = (h0·x + h1·y + h2) / w, y' = (h3·x + h4·y + h5) / w, w = h6·x + h7·y + h8. */
export type Homography = [number, number, number, number, number, number, number, number, number];

/** Maps `p` through `h`. Points on the horizon (w = 0) come back as NaN. */
export function applyHomography(h: Homography, p: Vec2): Vec2 {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  if (w === 0) return { x: NaN, y: NaN };
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

/** The inverse map, scaled so h8 = 1 where possible; null when `h` is singular. */
export function invertHomography(h: Homography): Homography | null {
  const [a, b, c, d, e, f, g, i, j] = h;
  const A = e * j - f * i;
  const B = -(d * j - f * g);
  const C = d * i - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  const inv: Homography = [
    A,
    -(b * j - c * i),
    b * f - c * e,
    B,
    a * j - c * g,
    -(a * f - c * d),
    C,
    -(a * i - b * g),
    a * e - b * d,
  ];
  return normalize(inv.map((v) => v / det) as Homography);
}

/**
 * The homography taking each `from[k]` onto `to[k]` (four pairs, no three collinear on either
 * side). Null when the points are degenerate.
 */
export function homographyFromPoints(from: readonly Vec2[], to: readonly Vec2[]): Homography | null {
  if (from.length !== 4 || to.length !== 4) return null;
  // Eight equations in h0…h7 with h8 = 1.
  const rows: number[][] = [];
  for (let k = 0; k < 4; k++) {
    const { x, y } = from[k];
    const { x: u, y: v } = to[k];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const solution = solve(rows);
  if (!solution) return null;
  const h = [...solution, 1] as Homography;
  return h.every(Number.isFinite) ? h : null;
}

/** Scales so the last entry is 1, when it is not (near) zero. */
function normalize(h: Homography): Homography {
  const s = h[8];
  return Math.abs(s) > 1e-12 ? (h.map((v) => v / s) as Homography) : h;
}

/** Gaussian elimination with partial pivoting on an n × (n + 1) augmented matrix. */
function solve(rows: number[][]): number[] | null {
  const n = rows.length;
  const m = rows.map((r) => [...r]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-10) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= factor * m[col][c];
    }
  }
  return m.map((r, k) => r[n] / r[k]);
}
