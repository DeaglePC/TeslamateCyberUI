// SPDX-License-Identifier: MIT
// An independently constructed angular pickup. Longitudinal dimensions follow
// the public owner's manual. All facets, contours, wheel details and lamps are local.
import { Body, add, blend, mix, range } from './geometry.mjs';
import { wheels } from './wheels.mjs';
import { seat, steeringWheel, display } from './cabin.mjs';

// Locate the bumper corners relative to the extreme faces of the folded ends.
// Keep wheel centres independent of the depth of the number plate and grille.
const halfLength = 5.6829 / 2;
const tailEdge = -halfLength + 0.041;
const frontEdge = 2.756;
const axles = [-1.672, 1.963];
const belt = (x) => 1.162 - 0.042 * x;
const ridge = (x) => 1.7702 + (x - 0.476) * (x < 0.476 ? 0.1413 : -0.3155);
const outer = (x, y, d = 0) => [x, y, 0.96 + 0.092 * (y - belt(x)) + d];
const upper = (x, y, d = 0) => [x, y, 0.96 - 0.298 * (y - belt(x)) + d];

// Share the same cut lines across the metal, rubber seals and window panes.
const sideWindows = [
  [
    [-1.079, 1.278],
    [-1.057, 1.47],
    [-0.065, 1.623],
    [-0.046, 1.232],
  ],
  [
    [0.043, 1.227],
    [0.046, 1.64],
    [0.457, 1.703],
    [1.624, 1.312],
    [1.671, 1.159],
  ],
  [
    [1.715, 1.157],
    [1.664, 1.295],
    [1.986, 1.182],
    [1.988, 1.143],
  ],
];
const openings = (depth) => sideWindows.map((ring) => ring.map(([x, y]) => upper(x, y, depth)));

function sides(b) {
  // Continuous folded door skins, interrupted by two polygonal wheel wells.
  const line = [
    [tailEdge, 0.57],
    [-2.24, 0.574],
  ];
  for (const x of axles) {
    const arch = [
      [x - 0.583, 0.348],
      [x - 0.583, 0.53],
      [x - 0.298, 0.958],
      [x + 0.298, 0.958],
      [x + 0.583, 0.53],
      [x + 0.583, 0.348],
    ];
    const trim = [
      [x - 0.62, 0.347],
      [x - 0.62, 0.553],
      [x - 0.326, 1.019],
      [x + 0.326, 1.019],
      [x + 0.62, 0.553],
      [x + 0.62, 0.347],
    ];
    const inner = arch.map(([x, y]) => [x, y, 1.023]);
    const edge = trim.map(([x, y]) => [x, y, 1.039]);
    const seat = trim.map(([x, y]) => outer(x, y, 0.009));
    b.join('plastic', edge, seat, true);
    b.join('trim', inner, edge, true);
    b.join(
      'grille',
      inner,
      arch.map(([x, y]) => [x, y, 0.719]),
      true
    );
    b.face(
      'grille',
      arch.map(([x, y]) => [x, y, 0.719]),
      true
    );
    for (let i = 1; i < 4; i++) b.tube('satin', [inner[i], inner[i + 1]], 0.003, true);
    line.push(...arch);
  }
  line.push([2.545, 0.59], [frontEdge, 0.59]);
  const sill = line.map(([x, y]) => outer(x, y));
  b.face('paint', [...sill, outer(frontEdge, belt(frontEdge)), outer(tailEdge, belt(tailEdge))], true);
  // Slight rolling variation of the polished sheet catches the studio lights.
  const side = b.surface('paint');
  for (let i = 0; i < side.p.length; i += 3) {
    const [x, y, z] = side.p.slice(i, i + 3);
    const dir = side.n[i + 2] < 0 ? -1 : 1;
    const t = (y - 0.26) / 0.91;
    const a = Math.sign(z) * x * 0.022,
      h = Math.sign(z) * (0.18 - 0.16 * t);
    const d = dir / Math.hypot(1, a, h);
    side.n.splice(i, 3, a * d, -h * d, d);
  }
  b.face(
    'paint',
    [
      upper(tailEdge, belt(tailEdge)),
      upper(tailEdge, ridge(tailEdge)),
      upper(0.476, ridge(0.476)),
      upper(frontEdge, ridge(frontEdge)),
      upper(frontEdge, belt(frontEdge)),
    ],
    true,
    openings(0)
  );
  const low = [
    [-1.127, 0.386],
    [1.405, 0.383],
    [1.407, 0.247],
    [-1.127, 0.247],
  ];
  b.block(
    'trim',
    low.map(([x, y]) => outer(x, y, 0.037)),
    [0, 0, -0.21],
    true,
    'grille'
  );
  b.tube('satin', [outer(-1.127, 0.383, 0.04), outer(1.405, 0.383, 0.04)], 0.004, true);
  b.face('grille', [
    [-2.5, 0.28, -0.709],
    [2.52, 0.28, -0.709],
    [2.52, 0.28, 0.709],
    [-2.5, 0.28, 0.709],
  ]);
  // A single cut line above the belt carries on into each door.
  for (const [x, x1] of [
    [-1.104, -1.06],
    [0.004, 0.003],
    [1.253, 1.328],
  ]) {
    b.tube(
      'grille',
      [outer(x1, 0.376, 0.002), outer(x, belt(x), 0.002), upper(x - 0.018, belt(x) + 0.081, 0.002)],
      0.0043,
      true
    );
  }
  b.tube('satin', [outer(tailEdge + 0.003, belt(tailEdge + 0.003)), outer(2.746, belt(2.746))], 0.003, true);
  b.tube('trim', [upper(-1.102, 1.262, 0.003), upper(-1.102, 1.536, 0.003)], 0.004, true);
  b.block(
    'trim',
    [
      [1.255, 1.012],
      [1.424, 1.003],
      [1.424, 0.963],
      [1.258, 0.973],
    ].map(([x, y]) => outer(x, y, 0.005)),
    [0, 0, -0.009],
    true
  );
  b.oval('smoke', outer(1.37, 0.985, 0.006), [0.017, 0.014, 0.008], true, 10);
  b.block(
    'amber',
    [
      [2.532, 0.616],
      [2.602, 0.604],
      [2.602, 0.577],
      [2.532, 0.586],
    ].map(([x, y]) => outer(x, y, 0.007)),
    [0, 0, -0.012],
    true
  );
}

function cabin(b) {
  const point = (x, y, d = 0.006) => upper(x, y, d);
  const windowStart = b.surface('window').p.length;
  b.face(
    'trim',
    [point(-1.114, 1.255), point(-1.082, 1.496), point(0.47, 1.733), point(2.011, 1.202), point(2.011, 1.13)],
    true,
    openings(0.006)
  );
  for (const rim of openings(0.006)) {
    b.join(
      'trim',
      rim,
      rim.map((p) => add(p, [0, 0, -0.024])),
      true,
      true
    );
    b.face(
      'window',
      rim.map((p) => add(p, [0, 0, -0.004])),
      true
    );
  }
  const windows = b.surface('window');
  for (let i = windowStart; i < windows.n.length; i += 3) {
    const [x, y] = windows.p.slice(i, i + 2);
    const sign = Math.sign(windows.n[i + 2]);
    const a = x * 0.038,
      h = 0.21 + (y - 1.18) * 0.38,
      dir = sign / Math.hypot(a, h, 1);
    windows.n[i] = dir * a;
    windows.n[i + 1] = dir * h * Math.sign(windows.p[i + 2]);
    windows.n[i + 2] = dir;
  }
  b.tube('satin', [point(-1.105, 1.271, 0.013), point(1.999, 1.133, 0.013)], 0.004, true);
  b.tube(
    'grille',
    [point(-1.1, 1.504, 0.005), point(0.471, 1.743, 0.005), point(2.034, 1.212, 0.005)],
    0.004,
    true
  );
  // The rocker and greenhouse never share the paint material.
  const top = (x, t, h = 0) => {
    const y = ridge(x);
    return [x, y + h + 0.012 * (1 - t * t), upper(x, y)[2] * t];
  };
  for (const [start, end, mat] of [
    [-1.123, 0.476, 'roof'],
    [0.476, 2.146, 'glass'],
    [2.146, frontEdge, 'paint'],
  ]) {
    b.grid(mat, 14, 24, (u, v) => top(mix(start, end, u), v * 2 - 1));
    if (mat !== 'paint') {
      b.grid('paint', 14, 3, (u, v) => top(mix(start, end, u), 0.909 + v * 0.091, 0.004), true);
      b.tube(
        'trim',
        range(12, (t) => top(mix(start, end, t), 0.907, 0.005)),
        0.006,
        true
      );
    }
  }
  for (const x of [-1.123, 0.476, 2.145])
    b.tube(
      'trim',
      range(20, (t) => top(x, 2 * t - 1, 0.004)),
      0.008
    );
  // Ribbed retractable bed cover with two silver rails.
  b.grid('grille', 8, 26, (u, v) => top(mix(tailEdge, -1.123, u), 2 * v - 1, -0.012));
  for (let i = 0; i < 46; i++) {
    const x = mix(tailEdge + 0.017, -1.14, i / 45);
    b.tube(
      'plastic',
      range(12, (t) => top(x, 1.64 * t - 0.82, -0.007)),
      0.004
    );
  }
  b.grid('paint', 24, 4, (u, v) => top(mix(tailEdge, -1.123, u), 0.829 + 0.171 * v), true);
  b.tube(
    'trim',
    range(12, (u) => top(mix(tailEdge, -1.123, u), 0.829)),
    0.013,
    true
  );
  b.grid('trim', 1, 24, (u, v) => top(-1.123, v * 2 - 1, -u * 0.015));
  b.face('window', [
    [-1.11, 1.16, -0.846],
    [-1.11, 1.16, 0.846],
    [-1.11, 1.55, 0.807],
    [-1.11, 1.55, -0.807],
  ]);
  // Two front seats, rear bench and a flat dashboard under the windshield.
  b.quad('trim', [-1.11, 0.45, -0.9], [-1.11, 1.23, -0.9], [-1.11, 1.23, 0.9], [-1.11, 0.45, 0.9]);
  b.quad('plastic', [-1.12, 0.53, -0.92], [1.84, 0.53, -0.92], [1.84, 0.53, 0.92], [-1.12, 0.53, 0.92]);
  b.quad('trim', [-1.1, 0.55, 0.9], [1.81, 0.55, 0.9], [1.81, 1.12, 0.9], [-1.1, 1.24, 0.9], true);
  for (const z of [-0.418, 0.418]) seat(b, [0.158, 1.572, z]);
  for (const z of [-0.536, 0, 0.536]) seat(b, [-0.934, z === 0 ? 1.368 : 1.464, z], 0.94);
  b.block(
    'plastic',
    [
      [0.85, 1.112, -0.87],
      [2.162, 1.089, -0.87],
      [2.162, 1.089, 0.87],
      [0.85, 1.112, 0.87],
    ],
    [0, -0.408, 0]
  );
  b.tube(
    'satin',
    [
      [0.84, 1.09, -0.865],
      [0.84, 1.09, 0.865],
    ],
    0.013
  );
  steeringWheel(b, [0.67, 1.112, -0.418]);
  display(b, [0.75, 1.09, 0], 0.396, 0.228);
  // Wiper and rear-facing mirrors.
  b.tube(
    'trim',
    range(17, (t) => top(mix(0.58, 2.1, t), -0.858 + 0.032 * t, 0.016)),
    0.013
  );
  b.tube(
    'plastic',
    range(12, (t) => top(mix(1.37, 2.105, t), -0.84, 0.033)),
    0.014
  );
  b.block(
    'trim',
    [
      [1.11, 1.153, 0.93],
      [1.32, 1.15, 0.93],
      [1.17, 1.18, 1.107],
      [1.097, 1.185, 1.13],
    ],
    [0, 0.036, 0],
    true
  );
  const face = [
    [1.068, 1.19, 0.982],
    [1.05, 1.342, 1.079],
    [1.029, 1.259, 1.207],
    [1.041, 1.195, 1.196],
  ];
  b.face('trim', face, true);
  for (let i = 0; i < 4; i++) b.face('trim', [face[i], face[(i + 1) % 4], [1.355, 1.214, 1.036]], true);
  b.face(
    'alloy',
    face.map((p) => add(blend(p, [1.05, 1.25, 1.117], 0.85), [-0.005, 0, 0])),
    true
  );
}

function ends(b) {
  // Fold the bonnet, belt and fascia into a shallow V across the nose.
  const front = (y, t, offset = 0) => [
    frontEdge + (0.046 + 0.021 * (1 - y)) * (1 - Math.abs(t)) + offset,
    y,
    outer(frontEdge, y)[2] * t,
  ];
  const tail = (y, t, offset = 0) => [
    tailEdge - 0.012 * (1 - Math.abs(t)) - offset,
    y,
    outer(tailEdge, y)[2] * t,
  ];
  const band = (mat, fn, a, c, d = 0, span = 1) =>
    b.grid(mat, 12, 1, (u, v) => fn(mix(a, c, v), span * (2 * u - 1), d));
  const topY = ridge(frontEdge);
  b.grid('paint', 32, 3, (u, v) => {
    const t = u * 2 - 1;
    return blend(
      [frontEdge, topY + 0.012 * (1 - t * t), upper(frontEdge, topY)[2] * t],
      front(topY - 0.03, t),
      v
    );
  });
  band('trim', front, topY - 0.03, topY - 0.105);
  band('drl', front, topY - 0.056, topY - 0.087, 0.004, 0.996);
  band('paint', front, topY - 0.105, 0.609);
  b.grid('trim', 1, 1, (u, v) => front(0.941 + 0.043 * v, 0.992 + 0.008 * u, 0.0025), true);
  band('plastic', front, 0.626, 0.577, 0.002);
  for (const s of [-1, 1]) {
    b.grid('trim', 3, 1, (u, v) => front(0.608 + 0.069 * v, s * (0.542 + 0.458 * u), 0.007));
    b.grid('light', 3, 1, (u, v) => front(0.628 + 0.025 * v, s * (0.594 + 0.285 * u), 0.011));
    for (let i = 0; i < 3; i++)
      b.grid('drl', 2, 1, (u, v) => front(0.63 + 0.019 * v, s * (0.609 + 0.085 * i + 0.057 * u), 0.013));
  }
  const backY = ridge(tailEdge);
  band('trim', tail, backY + 0.003, backY - 0.128);
  band('rearLED', tail, backY - 0.078, backY - 0.044, 0.002);
  band('paint', tail, backY - 0.128, 0.572);
  b.grid('tail', 4, 1, (u, v) => tail(backY - 0.128 + 0.084 * v, 0.788 + 0.202 * u, 0.004), true);
  b.tube('grille', [tail(backY - 0.125, 0.811, 0.003), tail(0.595, 0.829, 0.003)], 0.005, true);
  for (const [fn, dir] of [
    [front, 1],
    [tail, -1],
  ]) {
    const bump = [
      [0.606, -0.001],
      [0.564, 0.021],
      [0.432, 0.021],
      [0.326, -0.045],
      [0.275, -0.155],
      [0.26, -0.225],
    ];
    const point = ([y, depth], t) => fn(y, t, depth);
    for (let i = 0; i < bump.length - 1; i++) {
      const a = bump[i],
        d = bump[i + 1];
      b.grid(i === 0 ? 'satin' : 'trim', 10, 1, (u, v) => point(v ? d : a, 2 * u - 1));
    }
    const from = dir > 0 ? 2.495 : -2.236;
    const side = bump.map((v) => point(v, 1));
    b.face('plastic', [...side, [from, 0.27, 0.954], [from, 0.607, 0.978]], true);
    const end = dir > 0 ? frontEdge : tailEdge;
    b.quad('satin', outer(end, 0.61), outer(from, 0.61), [from, 0.607, 0.978], side[0], true);
    b.quad('grille', point(bump.at(-1), -1), point(bump.at(-1), 1), [from, 0.28, 0.72], [from, 0.28, -0.72]);
  }
  band('grille', front, 0.535, 0.361, 0.024, 0.68);
  for (let i = 0; i < 5; i++) band('plastic', front, 0.401 + i * 0.028, 0.407 + i * 0.028, 0.027, 0.654);
  for (const s of [-1, 1])
    for (let i = 1; i < 5; i++)
      b.grid('trim', 1, 1, (u, v) => front(0.393 + 0.131 * v, s * (i * 0.136 + 0.008 * u), 0.0275));
  band('grille', tail, 0.576, 0.392, 0.024, 0.242);
  b.grid('rearLED', 1, 1, (u, v) => tail(0.473 + 0.03 * v, 0.746 + 0.182 * u, 0.026), true);
  band('satin', tail, 0.538, 0.428, 0.029, 0.184);
  b.oval('smoke', front(0.694, 0, 0.009), [0.017, 0.016, 0.019], false, 12);
  for (const t of [-0.855, -0.47, 0.47, 0.855]) {
    b.oval('trim', front(0.46, t, 0.028), [0.011, 0.013, 0.013], false, 10);
  }
  b.grid('trim', 4, 1, (u, v) => tail(0.882 + 0.012 * v, 0.735 * (u * 2 - 1), 0.0025));
  b.oval('smoke', tail(1.127, 0, 0.007), [0.014, 0.016, 0.018], false, 10);
}

export function cybertruck() {
  const b = new Body();
  wheels(b, { axles, track: 0.886, radius: 0.443, width: 0.276, truck: true });
  sides(b);
  cabin(b);
  ends(b);
  return b;
}
