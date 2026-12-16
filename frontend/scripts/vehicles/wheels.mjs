// SPDX-License-Identifier: MIT
import { tau, mix } from './geometry.mjs';

// Both designs use a revolved tire carcass with independent trim rings,
// recessed brake discs and separate radial vanes. The hub caps are unbranded.
export function wheels(body, { axles, track, radius: R, width, truck = false }) {
  const lip = truck ? 0.272 : 0.252;
  for (const x of axles) {
    const P = (r, a, z) => [x + r * Math.cos(a), R + r * Math.sin(a), track + z];
    const lathe = (mat, stations, steps = 80) => {
      body.grid(
        mat,
        steps,
        stations.length - 1,
        (u, v) => {
          const [r, z] = stations[Math.round(v * (stations.length - 1))];
          return P(r, tau * u, z);
        },
        true
      );
    };
    const h = width * 0.5;
    const tire = truck ? R - 0.01 : R;
    lathe('tire', [
      [lip - 0.004, h - 0.022],
      [lip + 0.006, h - 0.008],
      [lip + 0.015, h - 0.005],
      [lip + 0.024, h - 0.004],
      [mix(lip, tire, 0.6), h],
      [tire - 0.036, h - 0.001],
      [tire - 0.02, h - 0.007],
      [tire - 0.008, h - 0.019],
      [tire, h - 0.034],
      [tire, 0],
      [tire, -h + 0.035],
      [tire - 0.01, -h + 0.012],
      [tire - 0.035, -h],
      [lip, -h],
    ]);
    lathe('grille', [
      [0.001, -h],
      [lip, -h],
      [lip, h - 0.018],
      [0.001, h - 0.018],
    ]);
    for (const r of [lip + 0.021, tire - 0.022]) {
      lathe('plastic', [
        [r - 0.003, h - 0.002],
        [r, h + 0.0008],
        [r + 0.002, h - 0.001],
      ]);
    }
    if (truck) {
      for (let i = 0; i < 64; i++) {
        const a = (i * tau) / 64;
        const block = [
          [R - 0.003, a, h - 0.029],
          [R, a + 0.077, h - 0.032],
          [R - 0.018, a + 0.079, h - 0.008],
          [R - 0.037, a + 0.05, h - 0.005],
          [R - 0.031, a - 0.005, h - 0.018],
        ];
        body.block(
          'tire',
          block.map((v) => P(...v)),
          [0, 0, -0.033],
          true,
          'grille'
        );
      }
    }
    const face = h - 0.006;
    const ring = (m, r1, r2, z, bevel = 0.003) =>
      lathe(m, [
        [r1, z - 0.012],
        [r1, z - bevel],
        [r1 + bevel, z],
        [r2 - bevel, z],
        [r2, z - bevel],
        [r2, z - 0.008],
      ]);
    ring('satin', lip - 0.024, lip + 0.004, face);
    ring(truck ? 'trim' : 'diamond', lip - 0.008, lip + 0.002, face + 0.003, 0.002);
    ring('alloy', 0.045, 0.174, face - 0.042);
    ring('satin', 0.042, 0.091, face - 0.037);
    ring('grille', 0.171, 0.1745, face - 0.04, 0.001);
    const brake = x > 0 ? Math.PI - 0.22 : 0.22;
    body.block(
      truck ? 'satin' : 'caliper',
      [
        [0.132, -0.55],
        [0.176, -0.41],
        [0.188, -0.22],
        [0.188, 0.26],
        [0.17, 0.49],
        [0.132, 0.52],
      ].map(([r, a]) => P(r, a + brake, face - 0.026)),
      [0, 0, -0.041],
      true
    );
    const spokes = truck ? 7 : 9;
    for (let i = 0; i < spokes; i++) {
      const angle = (tau * i) / spokes;
      const point = ([r, a, d]) => P(r, angle + a, face + d);
      const shape = truck
        ? [
            [0.062, -0.27, -0.003],
            [0.179, -0.187, 0.004],
            [0.242, -0.128, 0.009],
            [0.268, -0.146, 0.002],
            [0.268, 0.155, 0.002],
            [0.181, 0.19, 0.004],
            [0.062, 0.26, -0.003],
          ]
        : [
            [0.044, -0.215, 0.004],
            [0.126, -0.119, 0.012],
            [0.234, -0.142, 0.001],
            [0.246, 0.002, 0.002],
            [0.232, 0.216, 0.001],
            [0.185, 0.213, 0.008],
            [0.083, 0.129, 0.007],
            [0.046, 0.24, 0.004],
          ];
      body.block('satin', shape.map(point), [0, 0, -0.023], true, 'trim');
      if (truck) {
        body.face(
          'trim',
          [
            [0.077, -0.16, 0.002],
            [0.191, -0.1, 0.012],
            [0.259, -0.1, 0.011],
            [0.251, 0.106, 0.009],
            [0.074, 0.13, 0.003],
          ].map(point),
          true
        );
        body.face(
          'diamond',
          [
            [0.073, -0.247, 0.003],
            [0.258, -0.158, 0.015],
            [0.263, -0.077, 0.016],
            [0.108, -0.028, 0.018],
          ].map(point),
          true
        );
        body.face(
          'alloy',
          [
            [0.087, 0.015, 0.012],
            [0.257, -0.077, 0.016],
            [0.263, 0.076, 0.014],
            [0.072, 0.227, 0.012],
          ].map(point),
          true
        );
        body.block(
          'trim',
          [
            [0.245, -0.145, 0.007],
            [0.295, -0.11, 0.007],
            [0.3, 0.1, 0.007],
            [0.245, 0.145, 0.007],
          ].map(point),
          [0, 0, -0.016],
          true
        );
      } else {
        // A milled bright edge curls away from the darker concave turbine blades.
        body.grid(
          'diamond',
          8,
          3,
          (u, v) =>
            P(
              mix(0.065, 0.24, u),
              angle - 0.173 + 0.031 * Math.sin(Math.PI * u) + mix(0.198, 0.111, u) * v,
              face + 0.009 + 0.015 * Math.sin(Math.PI * u) - 0.003 * u - 0.002 * v
            ),
          true
        );
        body.grid(
          'alloy',
          7,
          3,
          (u, v) =>
            P(
              mix(0.089, 0.232, u),
              angle + 0.111 + u * 0.15 + mix(0.08, 0.255, u) * v,
              face + 0.008 + 0.011 * Math.sin(Math.PI * u) - 0.005 * v
            ),
          true
        );
        body.grid(
          'satin',
          7,
          1,
          (u, v) =>
            P(
              mix(0.089, 0.232, u),
              angle + 0.111 + u * 0.15,
              face + 0.008 + 0.011 * Math.sin(Math.PI * u) - v * 0.024
            ),
          true
        );
      }
    }
    lathe(
      'alloy',
      [
        [0.001, face + 0.009],
        [0.034, face + 0.01],
        [0.065, face + 0.004],
        [0.067, face - 0.007],
      ],
      48
    );
    lathe(
      'trim',
      [
        [0.001, face + 0.016],
        [0.036, face + 0.016],
        [0.04, face + 0.009],
      ],
      44
    );
    ring('satin', 0.027, 0.037, face + 0.017, 0.001);
    for (let i = 0; i < (truck ? 6 : 5); i++) {
      const a = (i * tau) / (truck ? 6 : 5);
      body.oval('grille', P(0.052, a, face + 0.009), [0.009, 0.009, 0.004], true, 7);
    }
  }
}
