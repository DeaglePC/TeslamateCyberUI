// SPDX-License-Identifier: MIT
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const finishes = {
  paint: 0xb9303b,
  trim: 0x17191b,
  grille: 0x0e0f10,
  tire: 0x151619,
  plastic: 0x28292a,
  satin: 0x383b41,
  interior: 0x313032,
  smoke: 0x101720,
  diamond: 0x989b9c,
  chrome: 0xb9bdc0,
  alloy: 0x696d73,
  light: 0xc6d1e0,
  drl: 0xe9f6ff,
  amber: 0xcb6722,
  caliper: 0x8f1213,
  tail: 0x840510,
  rearLED: 0xbb081a,
  glass: 0x11171e,
  window: 0x0d1215,
  lens: 0x687b87,
  roof: 0x11171d,
};

const scale = 3;
function encode({ p, n, f }) {
  // Keep coincident vertices separate at sharp crease lines.
  const pos = [],
    normals = [],
    map = new Map(),
    lookup = [];
  for (let i = 0; i < p.length; i += 3) {
    const coord = p.slice(i, i + 3).map((v) => Math.round((v / scale) * 32767));
    const dir = n.slice(i, i + 3).map((v) => Math.round(v * 8191) * 4);
    if ([...coord, ...dir].some((v) => !Number.isFinite(v) || Math.abs(v) > 32767))
      throw Error('Invalid vertex');
    const hash = [...coord, ...dir].join(',');
    if (!map.has(hash)) {
      map.set(hash, pos.length / 3);
      pos.push(...coord);
      normals.push(...dir);
    }
    lookup.push(map.get(hash));
  }
  const valid = [];
  for (let i = 0; i < f.length; i += 3) {
    const a = lookup[f[i]],
      b = lookup[f[i + 1]],
      c = lookup[f[i + 2]];
    // Drop triangles that collapse at the 0.092 mm quantization grid.
    const diff = (j, k) => pos[3 * j + k] - pos[3 * a + k];
    if ([0, 1, 2].some((k) => diff(b, k) * diff(c, (k + 1) % 3) !== diff(c, k) * diff(b, (k + 1) % 3)))
      valid.push(a, b, c);
  }
  // Simplify planar interiors, preserving the exact contours of panel joins.
  const all = Uint32Array.from(valid);
  const [idx] = MeshoptSimplifier.simplify(
    all,
    Float32Array.from(pos),
    3,
    3 * Math.floor((valid.length * 0.54) / 3),
    0.00014,
    ['LockBorder']
  );
  const [order, count] = MeshoptEncoder.reorderMesh(idx, true, false);
  const pack = (src) => {
    const out = new Int16Array(3 * count);
    for (let i = 0; i < order.length; i++)
      if (order[i] < count) for (let j = 0; j < 3; j++) out[3 * order[i] + j] = src[3 * i + j];
    return out;
  };
  return {
    positions: pack(pos),
    normals: pack(normals),
    indices: count < 65536 ? new Uint16Array(idx) : idx,
  };
}

export async function makeGLB(key, model, { portable = false } = {}) {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const doc = new Document(),
    root = doc.getRoot(),
    buffer = doc.createBuffer();
  const scene = doc.createScene(key),
    mesh = doc.createMesh(key);
  root.setDefaultScene(scene);
  root.getAsset().copyright = 'Copyright (c) 2026 CyberUI contributors';
  root.getAsset().extras = {
    author: 'CyberUI',
    license: 'MIT',
    source: `frontend/scripts/vehicles/${key}.mjs`,
    title: key === 'highland' ? 'Refresh sedan' : 'Electric pickup',
    notice: 'Parametric illustration. See VEHICLE-MIT.txt. No trademark rights conveyed.',
  };
  const node = doc.createNode(key).setMesh(mesh);
  if (!portable) node.setScale([scale, scale, scale]);
  scene.addChild(node);
  const attr = (arr, positions = false) => {
    const data = doc.createAccessor().setType('VEC3').setBuffer(buffer);
    if (!portable) return data.setArray(arr).setNormalized(true);
    // A plain glTF 2.0 copy can be imported without a meshopt decoder.
    const values = Float32Array.from(arr, (x) => (x * scale) / 32767);
    if (!positions)
      for (let i = 0; i < values.length; i += 3) {
        const len = Math.hypot(values[i], values[i + 1], values[i + 2]);
        for (let j = 0; j < 3; j++) values[i + j] /= len;
      }
    return data.setArray(values);
  };
  for (const [role, part] of model.parts) {
    if (!(role in finishes)) throw Error('Unknown material ' + role);
    const { positions, normals, indices } = encode(part);
    const tint = role === 'paint' && key === 'cybertruck' ? 0xa0a4a7 : finishes[role];
    const rgb = [16, 8, 0].map((shift) => Math.pow(((tint >> shift) & 255) / 255, 2.2));
    const material = doc
      .createMaterial(role)
      .setBaseColorFactor([...rgb, 1])
      .setMetallicFactor(role === 'paint' ? 0.65 : 0.3)
      .setRoughnessFactor(role === 'tire' ? 0.65 : 0.26)
      .setDoubleSided(true);
    if (['window', 'glass', 'lens', 'roof'].includes(role))
      material.setAlphaMode('BLEND').setBaseColorFactor([...rgb, role === 'lens' ? 0.18 : 0.86]);
    mesh.addPrimitive(
      doc
        .createPrimitive()
        .setMaterial(material)
        .setAttribute('POSITION', attr(positions, true))
        .setAttribute('NORMAL', attr(normals))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
    );
  }
  if (portable) return new NodeIO().writeBinary(doc);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
    .writeBinary(doc);
}
