import * as THREE from 'three';

// Each section gives radius, depth, and start/end angles of a curved vane.
// The bevel is raised slightly above the original metal spokes. Build all
// four five-vane covers together so they cost one draw call per view.
const profile = [
  [0.04, -0.037, -19, 12],
  [0.046, -0.024, -23, 17],
  [0.08, -0.009, -23, 19],
  [0.14, 0.001, -21, 20],
  [0.202, 0.005, -18, 23],
  [0.24, 0.004, -16, 24],
  [0.249, 0.003, -15, 23],
  [0.254, -0.001, -14, 22],
  [0.258, -0.012, -12, 20],
];
const bevel = [
  [0, -0.018],
  [0.045, -0.007],
  [0.1, -0.002],
  [0.18, 0.003],
  [0.33, 0.0035],
  [0.53, 0.002],
  [0.74, 0.001],
  [0.92, 0],
  [0.985, -0.002],
  [1, -0.012],
];

// Wheel centres measured in the normalized 4.72 m frame. The offset sets
// the angle of the blades relative to the spokes visible through the gaps.
const hubs = [
  [1.482, 0.949],
  [-1.392, 0.958],
];

export function aeroCovers() {
  const height = 0.345,
    offset = -3;
  const vertices: number[] = [],
    indices: number[] = [];
  function vane(x: number, z: number, side: number, angle: number) {
    for (const [i, [radius, depth, from, to]] of profile.entries()) {
      for (const [j, [fraction, rise]] of bevel.entries()) {
        const a = THREE.MathUtils.degToRad(angle - side * THREE.MathUtils.lerp(from, to, fraction));
        const at = vertices.length / 3,
          prev = at - bevel.length;
        vertices.push(
          x + radius * Math.cos(a),
          height + radius * Math.sin(a),
          side * (z + depth + rise * Math.min(1, radius * 6))
        );
        if (i && j) indices.push(prev - 1, prev, at, prev - 1, at, at - 1);
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let angle = offset; angle < offset + 360; angle += 72) {
      for (const [x, z] of hubs) vane(x, z, side, angle);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: 0x363639,
      metalness: 0.58,
      roughness: 0.36,
      side: THREE.DoubleSide,
    })
  );
}
