// SPDX-License-Identifier: MIT
// Geometry is in metres. +x points forward, +y up, +z across the car.
import { ShapeUtils, Vector2 } from 'three';

export const tau = 2 * Math.PI;
export const clamp = (x) => Math.max(0, Math.min(1, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const range = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
export const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, t) => a.map((v) => v * t);
export const blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
const normal = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
export const mirror = ([x, y, z]) => [x, y, -z];

// Shape-preserving cubic Hermite curves for the longitudinal stations.
// A third column supplies an explicit tangent where a panel joins the next one.
export function profile(knots) {
  const slopes = knots.slice(1).map(([x, y], i) => (y - knots[i][1]) / (x - knots[i][0]));
  const tangent = knots.map((k, i) => {
    if (k[2] != null) return k[2];
    const a = slopes[i - 1],
      b = slopes[i];
    return i === 0 ? b : i === slopes.length ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    let i = 0;
    while (i < knots.length - 2 && knots[i + 1][0] < x) i++;
    const [ax, ay] = knots[i],
      [bx, by] = knots[i + 1],
      d = bx - ax,
      t = clamp((x - ax) / d);
    return mix(ay, by, t * t * (3 - 2 * t)) + d * t * (1 - t) * ((1 - t) * tangent[i] - t * tangent[i + 1]);
  };
}

// A batch per material keeps draw calls independent of the number of panels.
export class Body {
  parts = new Map();
  surface(material) {
    if (!this.parts.has(material)) this.parts.set(material, { p: [], n: [], f: [] });
    return this.parts.get(material);
  }
  // Blend shading across neighboring patches while preserving hard folds.
  soften(material, radius, strength) {
    const { p, n } = this.surface(material);
    const input = n.slice();
    const hash = (x, y, z) => (x * 512 + y) * 512 + z;
    const buckets = new Map();
    const key = (i) => hash(...p.slice(i, i + 3).map((v) => Math.floor(v / radius)));
    for (let i = 0; i < n.length; i += 3) {
      const k = key(i);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(i);
    }
    const offsets = [];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) offsets.push(hash(x, y, z));
    for (let i = 0; i < n.length; i += 3) {
      const k = key(i);
      let w = 0,
        dx = 0,
        dy = 0,
        dz = 0;
      for (const offset of offsets) {
        const near = buckets.get(k + offset);
        if (!near) continue;
        for (const j of near) {
          const d =
            ((p[i] - p[j]) ** 2 + (p[i + 1] - p[j + 1]) ** 2 + (p[i + 2] - p[j + 2]) ** 2) /
            (radius * radius);
          if (d >= 1) continue;
          const cos = input[i] * input[j] + input[i + 1] * input[j + 1] + input[i + 2] * input[j + 2];
          if (Math.abs(cos) < 0.65) continue;
          const weight = (1 - d) ** 2 * cos;
          w += Math.abs(weight);
          dx += input[j] * weight;
          dy += input[j + 1] * weight;
          dz += input[j + 2] * weight;
        }
      }
      if (w > 0) {
        const base = (1 - strength) * w;
        const v = normal([
          base * input[i] + dx * strength,
          base * input[i + 1] + dy * strength,
          base * input[i + 2] + dz * strength,
        ]);
        [n[i], n[i + 1], n[i + 2]] = v;
      }
    }
  }
  // A patch may be drawn on one side of the car or reflected across its center.
  grid(mat, nu, nv, at, sides = false) {
    const b = this.surface(mat),
      stride = nu + 1,
      off = b.p.length / 3;
    const pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(at(i / nu, j / nv));
    const normals = pts.map((p, k) => {
      const i = k % stride,
        j = Math.floor(k / stride);
      const dx = sub(pts[i === nu ? k : k + 1], pts[i === 0 ? k : k - 1]);
      const dy = sub(pts[j === nv ? k : k + stride], pts[j === 0 ? k : k - stride]);
      const n = normal(cross(dx, dy));
      if (Math.hypot(...n) < 0.5) return null;
      return n;
    });
    for (let k = 0; k < pts.length; k++) {
      const n = normals[k] ||
        normals[k - stride] ||
        normals[k + stride] ||
        normals[k + 1] ||
        normals[k - 1] || [0, 1, 0];
      b.p.push(...pts[k]);
      b.n.push(...n);
      if (k % stride === nu || k >= stride * nv) continue;
      const a = off + k,
        d = a + stride;
      b.f.push(a, a + 1, d + 1, a, d + 1, d);
    }
    if (sides) this.grid(mat, nu, nv, (u, v) => mirror(at(1 - u, v)));
  }
  quad(m, a, b, c, d, sides = false) {
    this.grid(m, 1, 1, (u, v) => blend(blend(a, b, u), blend(d, c, u), v), sides);
  }
  // Flat, possibly concave panel. Project along its dominant normal for ear clipping.
  face(mat, points, sides = false, holes = []) {
    const b = this.surface(mat),
      off = b.p.length / 3;
    let sum = [0, 0, 0];
    points.forEach((p, i) => {
      sum = add(sum, cross(p, points[(i + 1) % points.length]));
    });
    const n = normal(sum),
      d = n.map(Math.abs),
      i = d.indexOf(Math.max(...d));
    const project = (ring) => ring.map((p) => new Vector2(p[(i + 1) % 3], p[(i + 2) % 3]));
    const tri = ShapeUtils.triangulateShape(project(points), holes.map(project));
    for (const p of points.concat(...holes)) {
      b.p.push(...p);
      b.n.push(...n);
    }
    for (const [a, c, e] of tri) {
      if (n[i] > 0) b.f.push(a + off, c + off, e + off);
      else b.f.push(a + off, e + off, c + off);
    }
    if (sides)
      this.face(
        mat,
        points.map(mirror).reverse(),
        false,
        holes.map((ring) => ring.map(mirror).reverse())
      );
  }
  join(mat, p, q, sides = false, close = false) {
    for (let i = 0; i < (close ? p.length : p.length - 1); i++) {
      const j = (i + 1) % p.length;
      this.quad(mat, p[i], p[j], q[j], q[i], sides);
    }
  }
  block(mat, p, offset, sides = false, wall = mat) {
    const q = p.map((v) => add(v, offset));
    this.face(mat, p, sides);
    this.face(mat, [...q].reverse(), sides);
    this.join(wall, p, q, sides, true);
  }
  // A parallel-transport frame avoids twists around nearly vertical seams.
  tube(mat, points, r, sides = false, steps = 6) {
    let up;
    const ring = points.map((p, i) => {
      const dir = normal(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]));
      up ??= Math.abs(dir[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0];
      const axis = normal(cross(dir, up));
      up = normal(cross(axis, dir));
      const top = up;
      return (a) => add(p, add(mul(axis, Math.sin(a) * r), mul(top, Math.cos(a) * r)));
    });
    this.grid(
      mat,
      points.length - 1,
      steps,
      (u, v) => ring[Math.round(u * (ring.length - 1))](tau * v),
      sides
    );
  }
  oval(mat, center, size, sides = false, segs = 24) {
    this.grid(
      mat,
      segs,
      12,
      (u, v) => {
        const a = tau * u,
          b = Math.PI * (v - 0.5),
          c = Math.cos(b);
        return add(center, [size[0] * Math.cos(a) * c, size[1] * Math.sin(b), size[2] * Math.sin(a) * c]);
      },
      sides
    );
  }
}
