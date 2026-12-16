// SPDX-License-Identifier: MIT
// Original cabin details in the same axes as the body. The seat origin is
// at the top of its headrest. A forward rake below shoulder height keeps
// the seat back separate from the pillar and the adjacent glass.
import { add, mix, profile, range, tau } from './geometry.mjs';

const rounded = (v) => Math.sign(v) * Math.abs(v) ** 0.62;
const shoulder = profile([
  [0, 1],
  [0.48, 0.96],
  [0.72, 1],
  [0.91, 0.87],
  [1, 0.52],
]);

export function seat(b, origin, scale = 1) {
  const point = (x, y, z) => add(origin, [x * scale, y * scale, z * scale]);
  const size = (x, y, z) => [x * scale, y * scale, z * scale];
  const back = (t, v) => {
    const lateral = rounded(Math.sin(t));
    const x = 0.04 + 0.115 * (1 - v) + 0.079 * rounded(Math.cos(t)) + 0.049 * lateral ** 4;
    return point(x, mix(-0.8, -0.2, v), 0.257 * lateral * shoulder(v));
  };
  b.grid('interior', 32, 14, (u, v) => back(tau * u, v));
  b.face(
    'interior',
    range(31, (u) => back(((tau * 31) / 32) * u, 1))
  );
  b.oval('interior', point(0.31, -0.776, 0), size(0.29, 0.075, 0.26));
  b.oval('trim', point(0, -0.213, 0), size(0.065, 0.051, 0.107));
  // Rounded rectangular headrests with a narrow neck and a stitched edge.
  const head = (u, v) => {
    const arc = (v - 0.5) * Math.PI;
    const y = rounded(Math.sin(arc));
    const r = rounded(Math.cos(arc));
    return point(
      0.08 * r * rounded(Math.cos(u * tau)) - 0.012 * y,
      -0.118 + 0.104 * y,
      (0.142 - 0.012 * y) * r * rounded(Math.sin(u * tau))
    );
  };
  b.grid('interior', 28, 14, head);
  b.tube(
    'satin',
    range(28, (u) => head(u, 0.775)),
    0.002 * scale
  );
  for (const sign of [-1, 1]) {
    b.tube(
      'satin',
      range(13, (v) => back(sign * 0.71, v)),
      0.004 * scale
    );
    b.tube('plastic', [point(0, -0.145, sign * 0.068), point(0.04, -0.26, sign * 0.068)], 0.012 * scale);
  }
}

export function steeringWheel(b, origin, scale = 1) {
  const rim = (t) => {
    const y = rounded(Math.sin(t));
    return add(origin, [-0.045 * y * scale, 0.144 * y * scale, 0.19 * rounded(Math.cos(t)) * scale]);
  };
  b.tube(
    'trim',
    range(52, (u) => rim(tau * u)),
    0.019 * scale,
    false,
    10
  );
  for (const t of [0, Math.PI, 1.5 * Math.PI]) b.tube('plastic', [origin, rim(t)], 0.022 * scale);
  b.oval(
    'satin',
    origin,
    [0.047, 0.071, 0.098].map((d) => d * scale)
  );
  b.tube('trim', [origin, add(origin, [0.26, -0.077, 0])], 0.043);
}

export function display(b, center, width, height, yaw = 0) {
  const toWorld = (y, z) => add(center, [Math.sin(yaw) * z - 0.14 * y, y, Math.cos(yaw) * z]);
  const rect = (w, h) =>
    [
      [h, -w],
      [h, w],
      [-h, w],
      [-h, -w],
    ].map(([y, z]) => toWorld(y / 2, z / 2));
  b.block('trim', rect(width, height), [0.026, 0, 0]);
  b.face(
    'smoke',
    rect(width - 0.018, height - 0.018).map((p) => add(p, [-0.002, 0, 0]))
  );
}
