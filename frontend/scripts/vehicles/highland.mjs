// SPDX-License-Identifier: MIT
// Profile loft for an independent refresh sedan. Distances are in metres.
// A common set of rails joins the glass, fenders and both end panels.
import { Body, add, blend, mix, profile, range, smooth, tau } from './geometry.mjs';
import { wheels } from './wheels.mjs';

const front = 1.92,
  rear = -1.82,
  axles = [-1.383, 1.492];
const radius = 0.337,
  arch = 0.375;
const low = (x) => 0.163 + 0.038 * smooth(-1.42, -1.82, x);
const belt = profile([
  [rear, 0.928],
  [-1.49, 0.966],
  [-1.08, 0.966],
  [-0.41, 0.936],
  [0.25, 0.919],
  [0.99, 0.895],
  [1.46, 0.844],
  [front, 0.732],
]);
const roof = profile([
  [rear, 1.015, 0.176],
  [-1.68, 1.05, 0.3],
  [-1.25, 1.217, 0.377],
  [-0.818, 1.36, 0.263],
  [-0.51, 1.422, 0.116],
  [-0.21, 1.44, 0],
  [0.11, 1.419, -0.139],
  [0.38, 1.342, -0.367],
  [0.714, 1.17, -0.587],
  [1.035, 0.993, -0.481],
  [1.18, 0.936, -0.232],
  [1.37, 0.905, -0.17],
  [1.635, 0.849, -0.253],
  [front, 0.77, -0.315],
]);
const rail = profile([
  [rear, 0.842],
  [-1.4, 0.854],
  [-0.86, 0.834],
  [0.1, 0.813],
  [0.8, 0.812],
  [1.44, 0.845],
  [front, 0.825],
]);
const windowX = [-1.58, 1.045];
const windowTop = profile([
  [-1.58, belt(-1.58), 0.64],
  [-1.5, 1.028, 0.632],
  [-1.16, 1.181, 0.36],
  [-0.77, 1.29, 0.19],
  [-0.39, 1.343, 0.062],
  [-0.13, 1.35, 0],
  [0.115, 1.329, -0.185],
  [0.329, 1.26, -0.408],
  [0.681, 1.084, -0.559],
  [1.045, belt(1.045), -0.457],
]);
const glassWidth = profile([
  [rear, 0.526],
  [-1.556, 0.561],
  [-0.575, 0.59],
  [0.044, 0.611],
  [0.647, 0.657],
  [1.089, 0.702],
  [1.37, 0.657],
  [front, 0.536],
]);
const crown = profile([
  [rear, 0.018],
  [-1.65, 0.027],
  [-0.85, 0.046],
  [0.034, 0.042],
  [0.714, 0.039],
  [1.18, 0.024],
  [front, 0.011],
]);
const peak = (x, center, span) => Math.exp(-(((x - center) / span) ** 2));

// The fender pressing rolls into each wheel well before it reaches the sill.
function flank(x, y, d = 0) {
  const h = belt(x) - y,
    top = rail(x);
  if (h <= 0) return [x, y, top + 0.306 * h - 0.32 * h * h + d];
  const dist = Math.hypot(Math.min(...axles.map((a) => Math.abs(a - x))), Math.max(y - radius, 0)) - arch;
  const waist = 0.065 * (1 - Math.exp(-5 * h)) - 0.011 * peak(y, 0.504, 0.155) * peak(x, 0, 1.2);
  const crease = (0.008 * peak(h, 0.091, 0.049) + 0.01 * peak(h, 0.126, 0.108)) * smooth(0, 0.06, h);
  const rocker =
    0.015 * peak(y, 0.254 + 0.012 * x, 0.072) * smooth(2.23, 1.1, Math.abs(x)) - 0.048 * smooth(0.4, 0.14, y);
  const roll = (0.014 * peak(dist, 0.04, 0.051) + 0.003 * peak(dist, 0.034, 0.013)) * smooth(0.05, 0.2, h);
  return [x, y, top + waist + crease + rocker + roll + d];
}
function lid(x, t) {
  return [x, roof(x) - crown(x) * (0.65 * t * t + 0.35 * t ** 4), glassWidth(x) * t];
}
const sillY = (x) => (x < windowX[0] || x > windowX[1] ? belt(x) : Math.max(belt(x), windowTop(x)));
const cubic = (a, b, c, d, t) =>
  blend(blend(blend(a, b, t), blend(b, c, t), t), blend(blend(b, c, t), blend(c, d, t), t), t);
function shoulder(x, v) {
  const a = lid(x, 1),
    d = flank(x, sillY(x));
  const dz = d[2] - a[2],
    dy = a[1] - d[1];
  const b = add(a, [0, -Math.min(0.39 * dy, (0.34 * dz * 2.7 * crown(x)) / glassWidth(x)), 0.34 * dz]);
  const c = add(d, [0, 0.49 * dy, -(0.306 + 0.64 * (d[1] - belt(x))) * 0.49 * dy]);
  const p = cubic(a, b, c, d, v);
  p[1] += 0.018 * peak(x, 1.49, 0.377) * Math.sin(v * Math.PI) ** 2;
  return p;
}

function skin(b) {
  function patch(n, X, Y) {
    b.grid(
      'paint',
      n,
      39,
      (u, v) => {
        const x = X(u);
        return flank(x, mix(Y(u), belt(x), v));
      },
      true
    );
  }
  let start = rear;
  for (const center of axles) {
    const l = center - arch,
      r = center + arch;
    patch(
      Math.max(8, Math.round((l - start) * 54)),
      (t) => mix(start, l, t),
      (t) => low(mix(start, l, t))
    );
    const X = (t) => center - arch * Math.cos(Math.PI * t),
      Y = (t) => radius + arch * Math.sin(Math.PI * t);
    patch(72, X, Y);
    const edge = [
      ...range(12, (t) => flank(l, mix(low(l), radius, t))).slice(0, -1),
      ...range(72, (t) => flank(X(t), Y(t))),
      ...range(12, (t) => flank(r, mix(radius, low(r), t))).slice(1),
    ];
    const inner = edge.map(([x, y]) => [x, y, 0.625]);
    b.join('plastic', edge, inner, true);
    b.face('grille', inner, true);
    b.tube(
      'trim',
      edge.map(([x, y, z]) => [x, y, z - 0.002]),
      0.004,
      true,
      5
    );
    start = r;
  }
  patch(
    8,
    (t) => mix(start, front, t),
    (t) => low(mix(start, front, t))
  );
  const X = (t) => mix(axles[0] + arch, axles[1] - arch, t);
  for (const [y0, y1, z0, z1, m] of [
    [0.192, 0.171, -0.004, 0.012, 'paint'],
    [0.171, 0.148, 0.012, 0.002, 'satin'],
    [0.148, 0.14, 0.002, -0.1, 'trim'],
  ]) {
    b.grid(m, 86, 2, (u, v) => flank(X(u), mix(y0, y1, v), mix(z0, z1, v)), true);
  }
  b.quad(
    'grille',
    [rear, 0.156, -0.635],
    [rear, 0.156, 0.635],
    [front, 0.148, 0.635],
    [front, 0.148, -0.635]
  );
}

function canopy(b) {
  const tail = (t) => -1.775 + 0.277 * t * t,
    nose = (t) => 1.193 - 0.16 * t * t;
  for (const [a, c, mat, n] of [
    [() => rear, tail, 'paint', 17],
    [tail, () => -0.74, 'roof', 51],
    [() => -0.74, () => 0.255, 'roof', 45],
    [() => 0.255, nose, 'glass', 55],
    [nose, () => front, 'paint', 43],
  ]) {
    b.grid(mat, n, 58, (u, v) => {
      const t = v * 2 - 1;
      return lid(mix(a(t), c(t), u), t);
    });
  }
  for (const end of [tail, () => -0.74, () => 0.255, nose])
    b.tube(
      'trim',
      range(70, (u) => lid(end(2 * u - 1), 2 * u - 1)),
      0.005
    );
  b.tube(
    'trim',
    range(110, (t) => lid(mix(tail(1), nose(1), t), 1)),
    0.005,
    true
  );
  for (const [l, r] of [
    [rear, windowX[0]],
    [windowX[0], windowX[1]],
    [windowX[1], front],
  ]) {
    b.grid('paint', Math.max(26, Math.ceil((r - l) * 76)), 22, (u, v) => shoulder(mix(l, r, u), v), true);
  }
  // Flush window seals and a fixed rear quarter light.
  const glassX = (index, v) =>
    [-1.58, -1.19 + 0.136 * v, -0.144 - 0.047 * v, -0.049 - 0.045 * v, 0.827 - 0.025 * v, 1.045][index];
  for (const [j, kind] of ['window', 'window', 'smoke', 'window', 'smoke'].entries()) {
    b.grid(
      kind,
      48,
      18,
      (u, v) => {
        const x = mix(glassX(j, v), glassX(j + 1, v), u);
        return flank(x, mix(belt(x), sillY(x), v));
      },
      true
    );
  }
  for (const j of [1, 2, 3, 4]) {
    b.tube(
      'trim',
      range(28, (v) => {
        const x = glassX(j, v);
        return flank(x, mix(belt(x), sillY(x), v), 0.003);
      }),
      j === 1 ? 0.009 : 0.005,
      true
    );
  }
  for (const level of [belt, sillY]) {
    b.tube(
      'trim',
      range(128, (t) => {
        const x = mix(...windowX, t);
        return flank(x, level(x), 0.002);
      }),
      0.012,
      true,
      8
    );
  }
  // Visible cabin depth behind lightly tinted glass.
  b.quad('interior', [-1.79, 0.915, -0.8], [1.18, 0.87, -0.763], [1.18, 0.87, 0.763], [-1.79, 0.915, 0.8]);
  b.oval('interior', [0.9, 0.881, 0], [0.242, 0.069, 0.67]);
  b.grid(
    'trim',
    49,
    5,
    (u, v) => {
      const x = mix(-1.62, 1.09, u);
      return flank(x, belt(x) - 0.13 * v, -0.021);
    },
    true
  );
  b.quad(
    'trim',
    [-1.718, 0.941, -0.548],
    [-1.718, 0.941, 0.548],
    [-1.322, 0.938, 0.714],
    [-1.322, 0.938, -0.714]
  );
  for (const [x, y] of [
    [-0.872, 1.136],
    [0.042, 1.184],
  ]) {
    // Sculpted seat backs tilt away from the wheel. Keep a gap below the roof.
    const radius = profile([
      [0, 0.96],
      [0.6, 1],
      [0.82, 0.94],
      [0.96, 0.634],
      [1, 0],
    ]);
    const lobed = (t) => Math.sign(t) * Math.abs(t) ** 0.66;
    b.grid(
      'interior',
      34,
      21,
      (u, v) => {
        const a = tau * u,
          r = radius(v),
          z = lobed(Math.sin(a));
        return [
          x + 0.086 * r * lobed(Math.cos(a)) - 0.119 * v + 0.049 * (z * r) ** 4,
          0.71 + v * (y - 0.754),
          0.375 + 0.22 * r * z,
        ];
      },
      true
    );
    b.oval('plastic', [x - 0.113, y, 0.381], [0.078, 0.079, 0.114], true);
    b.oval('trim', [x - 0.112, y - 0.07, 0.381], [0.045, 0.031, 0.088], true);
  }
  b.tube(
    'trim',
    range(36, (t) => [
      0.66 + 0.034 * Math.sin(tau * t),
      0.96 + 0.157 * Math.sin(tau * t),
      -0.356 + 0.157 * Math.cos(tau * t),
    ]),
    0.018
  );
  b.oval('interior', [0.71, 1.053, 0], [0.042, 0.048, 0.133]);
  b.tube(
    'trim',
    [
      [0.716, 1.055, 0],
      [0.69, 1.153, 0],
    ],
    0.012
  );
  b.oval('smoke', [0.678, 1.153, 0], [0.058, 0.017, 0.048]);
  b.block(
    'trim',
    [
      [0.694, 0.905, -0.168],
      [0.696, 1.006, -0.168],
      [0.696, 1.006, 0.168],
      [0.694, 0.905, 0.168],
    ],
    [0.026, -0.003, 0]
  );
  b.tube(
    'trim',
    range(24, (t) => lid(1.16 - 0.133 * t * t, t * 0.84)),
    0.006,
    true
  );
}

// Fit the curved end panels to the same roof, fender and rocker sections.
function sectionY(x, z) {
  if (z <= glassWidth(x)) return lid(x, z / glassWidth(x))[1];
  let l = 0,
    r = 1;
  for (let i = 0; i < 17; i++) {
    const mid = (l + r) * 0.5;
    if (shoulder(x, mid)[2] < z) l = mid;
    else r = mid;
  }
  return shoulder(x, (l + r) * 0.5)[1];
}
function bumper(b, dir, rows) {
  const x = dir > 0 ? front : rear;
  const curve = (i) => profile(rows.map((row, j) => [j, row[i]]));
  const depth = curve(0),
    mid = curve(1),
    side = curve(2),
    press = curve(3);
  const surface = (s, t, d = 0) => {
    const q = Math.abs(t),
      cos = Math.sqrt(Math.max(0, 1 - t * t));
    const y = side(s),
      z = flank(x, y)[2];
    const delta = sectionY(x, q * rail(x)) - roof(x) - (belt(x) - roof(x)) * q ** 4;
    const h =
      mid(s) + (y - mid(s)) * q ** 4 + delta * (1 - smooth(0, 3.5, s)) + press(s) * (q ** 3 - q ** 11);
    return [
      x + dir * ((depth(s) - Math.abs(x)) * cos * (1 + 0.38 * q * q) + cos * d),
      h + d * smooth(5, 1, s) * 0.36,
      t * (z + d),
    ];
  };
  const end = rows.length - 1;
  b.grid('paint', 104, end * 4, (u, v) => surface(v * end, Math.sin((u - 0.5) * Math.PI)));
  b.grid('grille', 50, 2, (u, v) => {
    const t = Math.sin((u - 0.5) * Math.PI);
    return blend(surface(end, t), [x - dir * 0.08, 0.155, t * 0.723], v);
  });
  // All the detailing follows the painted surface, including the outer lens.
  function band(role, limits, start, finish, d = 0, mirror = false, steps = 52, n = 4) {
    b.grid(
      role,
      steps,
      n,
      (u, v) => {
        const t = mix(...limits, u),
          q = Math.abs(t);
        const lo = typeof start === 'function' ? start(q) : start;
        const hi = typeof finish === 'function' ? finish(q) : finish;
        return surface(mix(lo, hi, v), t, d);
      },
      mirror
    );
  }
  return { surface, band };
}

function nose(b) {
  const { surface, band } = bumper(b, 1, [
    [front, roof(front), belt(front), 0],
    [2.051, 0.727, 0.717, 0.053],
    [2.148, 0.685, 0.689, 0.096],
    [2.222, 0.635, 0.646, 0.114],
    [2.287, 0.578, 0.602, 0.101],
    [2.33, 0.515, 0.548, 0.06],
    [2.356, 0.435, 0.443, 0.011],
    [2.36, 0.347, 0.356, 0.004],
    [2.353, 0.313, 0.309, 0.005],
    [2.332, 0.233, 0.238, -0.026],
    [2.337, 0.182, 0.19, -0.02],
    [2.309, 0.156, low(front), -0.012],
  ]);
  const top = profile([
    [0.46, 3.82],
    [0.54, 3.34],
    [0.69, 2.61],
    [0.846, 1.92],
    [0.94, 1.23],
    [0.994, 0.59],
  ]);
  const bottom = profile([
    [0.46, 3.82],
    [0.535, 4.026],
    [0.687, 4.2],
    [0.801, 4.12],
    [0.908, 3.45],
    [0.975, 2.12],
    [0.993, 0.69],
  ]);
  band('trim', [0.46, 0.993], top, bottom, 0.003, true, 96, 14);
  const lens = (t, v) => mix(top(t), bottom(t), v);
  band(
    'smoke',
    [0.472, 0.991],
    (t) => lens(t, 0.076),
    (t) => lens(t, 0.922),
    0.0045,
    true,
    85,
    10
  );
  band(
    'satin',
    [0.544, 0.918],
    (t) => lens(t, 0.36),
    (t) => lens(t, 0.74),
    0.006,
    true
  );
  band(
    'light',
    [0.5, 0.93],
    (t) => lens(t, 0.785),
    (t) => lens(t, 0.842),
    0.007,
    true
  );
  for (const t of [0.684, 0.764, 0.836]) {
    band(
      'grille',
      [t - 0.041, t + 0.041],
      (q) => lens(q, 0.355),
      (q) => lens(q, 0.75),
      0.008,
      true,
      12,
      4
    );
    band(
      'alloy',
      [t - 0.029, t + 0.029],
      (q) => lens(q, 0.432),
      (q) => lens(q, 0.684),
      0.009,
      true,
      10,
      3
    );
    band(
      'light',
      [t - 0.017, t + 0.017],
      (q) => lens(q, 0.462),
      (q) => lens(q, 0.642),
      0.01,
      true,
      6,
      3
    );
  }
  band(
    'drl',
    [0.503, 0.979],
    (t) => lens(t, 0.095),
    (t) => Math.min(lens(t, 0.54), lens(t, 0.095) + 0.221),
    0.009,
    true
  );
  band(
    'light',
    [0.884, 0.979],
    (t) => lens(t, 0.231),
    (t) => lens(t, 0.251),
    0.009,
    true
  );
  const grille = profile([
    [0, 7.66],
    [0.32, 7.69],
    [0.498, 7.729],
    [0.581, 7.833],
    [0.634, 8.29],
    [0.673, 9.04],
    [0.691, 9.82],
  ]);
  band('grille', [-0.691, 0.691], grille, 9.84, 0.003, false, 110, 19);
  for (let i = 0; i < 6; i++) {
    const t = 0.548 + i * 0.013;
    band('plastic', [-t, t], 8.017 + i * 0.298, 8.054 + i * 0.298, 0.0045, false, 84, 1);
  }
  band('trim', [-0.89, 0.89], 9.98, 10.7, 0.003, false, 120, 6);
  band('satin', [-0.86, 0.86], 10, 10.12, 0.005, false, 94, 2);
  band('plastic', [-0.6, 0.6], 9.715, 9.77, 0.008, false, 83, 2);
  band('satin', [0.684, 0.953], 9.877, 9.956, 0.004, true, 34, 1);
  const line = range(50, (u) => surface(mix(3.78, 3.91, u), 0.46 * u, 0.0007));
  b.tube('trim', line, 0.0024, true);
  b.tube(
    'trim',
    range(28, (u) => surface(mix(4.14, 10.21, u), 0.814 + 0.082 * u)),
    0.00145,
    true
  );
  b.tube(
    'trim',
    range(65, (u) => lid(mix(1.049, front, u), 0.954)),
    0.0018,
    true
  );
  b.tube(
    'trim',
    range(32, (u) => surface(u * 3.19, 0.619 - 0.087 * u, 0.001)),
    0.00185,
    true
  );
  // Thin matrix repeaters near the front wheel arches.
  const marker = [
    [0.971, 0.829],
    [1.073, 0.817],
    [1.017, 0.77],
    [0.991, 0.775],
  ];
  b.block(
    'trim',
    marker.map(([x, y]) => flank(x, y, 0.009)),
    [0, 0, -0.018],
    true
  );
  b.tube(
    'satin',
    range(10, (t) => flank(0.974 + 0.094 * t, 0.824 - 0.012 * t, 0.012)),
    0.003,
    true
  );
  b.oval('smoke', flank(0.997, 0.802, 0.016), [0.013, 0.013, 0.005], true, 10);
}

function trunk(b) {
  const { surface, band } = bumper(b, -1, [
    [-rear, roof(rear), belt(rear), 0],
    [1.986, 0.993, 0.909, 0.056],
    [2.161, 0.991, 0.895, 0.087],
    [2.279, 1.002, 0.887, 0.106],
    [2.304, 0.978, 0.882, 0.115],
    [2.291, 0.923, 0.873, 0.094],
    [2.265, 0.874, 0.858, 0.047],
    [2.247, 0.785, 0.824, -0.04],
    [2.239, 0.726, 0.77, -0.058],
    [2.292, 0.606, 0.661, -0.069],
    [2.339, 0.544, 0.555, -0.01],
    [2.36, 0.433, 0.434, 0.021],
    [2.333, 0.36, 0.344, 0.052],
    [2.265, 0.286, 0.248, 0.08],
    [2.155, 0.204, low(rear), 0.071],
  ]);
  const top = profile([
    [0.349, 6.32],
    [0.493, 6.02],
    [0.789, 5.72],
    [0.93, 4.76],
    [0.997, 4.4],
  ]);
  const bottom = profile([
    [0.349, 6.32],
    [0.403, 7.88],
    [0.661, 8.02],
    [0.801, 7.72],
    [0.938, 6.95],
    [0.997, 4.4],
  ]);
  band('trim', [0.349, 0.997], top, bottom, 0.003, true, 100, 18);
  const lens = (q, t) => mix(top(q), bottom(q), t);
  band(
    'tail',
    [0.368, 0.992],
    (q) => lens(q, 0.083),
    (q) => lens(q, 0.893),
    0.004,
    true,
    100,
    15
  );
  band(
    'smoke',
    [0.374, 0.852],
    (q) => lens(q, 0.257),
    (q) => lens(q, 0.683),
    0.006,
    true,
    70
  );
  band(
    'rearLED',
    [0.377, 0.988],
    (q) => lens(q, 0.09),
    (q) => lens(q, 0.209),
    0.007,
    true
  );
  band(
    'rearLED',
    [0.536, 0.925],
    (q) => lens(q, 0.724),
    (q) => lens(q, 0.838),
    0.007,
    true
  );
  band(
    'light',
    [0.405, 0.692],
    (q) => lens(q, 0.444),
    (q) => lens(q, 0.5),
    0.008,
    true
  );
  band('trim', [-0.28, 0.28], 7.44, 8.893, 0.004);
  band('satin', [-0.26, 0.26], 7.582, 8.725, 0.006);
  band('trim', [-0.941, 0.941], (t) => 12.05 + 0.4 * t * t, 14, 0.004, false, 105, 14);
  band('grille', [-0.681, 0.681], (t) => 12.18 + 1.2 * t ** 4, 14, 0.006, false, 90, 10);
  band('tail', [0.606, 0.931], 11.12, 11.38, 0.003, true);
  band('rearLED', [0.633, 0.918], 11.16, 11.25, 0.005, true);
  b.tube(
    'grille',
    range(36, (t) => surface(9.846 + 0.2 * t * t, 0.636 * t, 0.001)),
    0.0032,
    true
  );
  b.tube(
    'grille',
    range(40, (t) => surface(5.5 + t * 4.5, 0.656 - 0.02 * t, 0.0075)),
    0.0034,
    true
  );
  b.tube(
    'grille',
    range(33, (t) => surface(5.631 * t, 0.673 - 0.017 * t, 0.001)),
    0.0025,
    true
  );
  b.tube(
    'grille',
    range(26, (t) => lid(mix(-1.604, rear, t), 0.92)),
    0.0018,
    true
  );
}

function details(b) {
  // The door gaps follow the fender and the rocker instead of floating above them.
  for (const [x, line] of [
    [
      -0.1,
      [
        [0, -0.11],
        [0.73, -0.089],
        [1, -0.097],
      ],
    ],
    [
      0.907,
      [
        [0, 0.928],
        [0.62, 0.937],
        [0.84, 0.945],
        [1, 0.907],
      ],
    ],
    [
      -1.19,
      [
        [0, -0.784],
        [0.32, -0.959],
        [0.715, -1.203],
        [0.864, -1.255],
        [1, -1.19],
      ],
    ],
  ]) {
    const X = profile(line);
    b.tube(
      'grille',
      range(90, (u) => flank(X(u), mix(0.2, belt(x), u), 0.0006)),
      0.0022,
      true,
      6
    );
  }
  b.tube(
    'trim',
    range(80, (t) => flank(mix(-0.79, 0.94, t), 0.201, 0.002)),
    0.0028,
    true
  );
  for (const x of [-1.065, 0.009]) {
    const y = belt(x) - 0.079;
    const shape = [
      [-0.073, -0.006],
      [-0.049, -0.018],
      [-0.02, -0.018],
      [-0.012, -0.007],
      [0.072, -0.007],
      [0.078, 0.001],
      [0.065, 0.01],
      [-0.073, 0.01],
    ];
    b.block(
      'trim',
      shape.map(([dx, dy]) => flank(x + dx, y + dy, 0.003)),
      [0, 0, -0.009],
      true,
      'plastic'
    );
  }
  b.oval('trim', [0.753, 0.93, 0.847], [0.112, 0.018, 0.068], true);
  b.block(
    'trim',
    [
      [0.697, 0.912, 0.823],
      [0.788, 0.919, 0.822],
      [0.695, 0.965, 0.981],
      [0.626, 0.967, 0.974],
    ],
    [0, 0.026, 0],
    true
  );
  // Swept ellipsoid mirror caps, a thin lower shell and recessed mirror faces.
  const point = (u, v) => {
    const a = (u - 0.5) * Math.PI,
      c = Math.cos(a),
      s = Math.sin(a);
    return [
      0.628 + 0.113 * c * Math.cos(v) - s * 0.028,
      0.987 + 0.061 * c * Math.sin(v) + 0.01 * s,
      0.945 + 0.098 * s,
    ];
  };
  b.grid('paint', 32, 16, (u, v) => point(u, mix(0.09, 1.88, v)), true);
  b.grid('trim', 32, 18, (u, v) => point(u, mix(-1.78, 0.09, v)), true);
  b.grid('alloy', 32, 10, (u, v) => blend(point(u, -1.78), point(u, 1.88), v), true);
  b.tube(
    'trim',
    range(30, (t) => point(t, 1.88)),
    0.004,
    true
  );
  b.tube(
    'trim',
    range(30, (t) => point(t, -1.78)),
    0.004,
    true
  );
}

export function highland() {
  const b = new Body();
  wheels(b, { axles, track: 0.792, radius, width: 0.235 });
  skin(b);
  canopy(b);
  nose(b);
  trunk(b);
  details(b);
  b.soften('paint', 0.061, 0.89);
  b.soften('paint', 0.044, 0.79);
  return b;
}
