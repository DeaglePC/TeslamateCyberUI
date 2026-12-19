// SPDX-License-Identifier: MIT
// Import joyemeng's Tesla Model Y 2025, adapted by Model Y Anatomy Studio.
// The model and its derivatives are CC BY 4.0. See public/vehicle/CREDITS.txt.
import { Body } from './geometry.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { NodeIO, Document } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Vector3, Matrix3, Matrix4, MathUtils } from 'three';

const source = 'https://vision-less.com/models/model-y-juniper-long-range-awd.glb';
const sha = 'a0ec89f2bad2aebd756fa6b94d96289d732970276fb8712c58775fd5f499d599';
if (!process.argv[2]) throw new Error('Pass the local GLB from ' + source);
const input = readFileSync(process.argv[2]);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
if (digest(input) !== sha) throw new Error('Expected the 2025 Model Y source listed in CREDITS.txt');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const root = (await io.readBinary(input)).getRoot();
const nodes = root.listNodes();
const roles = {
  brakedisc: 'trim',
  black_matt: 'trim',
  capiler: 'caliper',
  material: 'alloy',
  tire: 'tire',
  carpaint: 'paint',
  interior: 'interior',
  mirror: 'chrome',
  d_glass: 'window',
  lights2: 'satin',
  leather_Black: 'interior',
  leather_White: 'interior',
  door_fabric: 'interior',
  sound: 'trim',
  red_s: 'rearLED',
  chrome2: 'satin',
  black_shiny: 'smoke',
  light3: 'smoke',
  lights1: 'drl',
  lamp: 'tail',
  Display: 'smoke',
  mattemetal: 'satin',
  dash_leather: 'interior',
  Display2: 'smoke',
  mesh: 'grille',
  glass: 'smoke',
  wheel_metal: 'satin',
  button: 'satin',
  vd_glass: 'roof',
  Plastic_white: 'interior',
  Plastic_red: 'tail',
};
// The source reuses glass, metal and leather across unrelated parts.
// The SHA check above fixes the meaning of these source node indices.
const byNode = {
  365: 'grille',
  372: 'smoke',
  302: 'chrome',
  304: 'satin',
  506: 'windshield',
  324: 'tinted',
  219: 'tinted',
  257: 'tinted',
  310: 'lens',
  397: 'lens',
  347: 'lens',
  357: 'projector',
  591: 'seats',
  593: 'seats',
};
// Preserve the paint, light bar and projector contours at source resolution.
const quality = {
  trim: 0.33,
  tire: 0.26,
  interior: 0.085,
  seats: 0.145,
  alloy: 0.72,
  caliper: 0.22,
  satin: 0.32,
  smoke: 0.43,
  lens: 0.76,
  grille: 0.56,
  roof: 0.65,
};

const { smoothstep } = MathUtils;

// Adjust only normals in the source's metre scale. Panel edges, openings
// and the profile of the nose retain the original vertex positions.
const band = (t) => Math.exp(-t * t);
const adjusted = new Vector3();
const rearQuarter = new Set([394, 380, 213, 261, 222, 259]);
const floorY = -0.8183;

function finishPaint(id, p, n, originalY) {
  const x = p.x,
    y = p.y - floorY,
    z = p.z,
    w = Math.abs(z);
  // Bumper and rolled lip above the intake.
  if (id === 412 && x > 1.8) {
    const blend =
      smoothstep(x, 1.855, 2.057) *
      smoothstep(n.x, 0.12, 0.5) *
      smoothstep(y, 0.225, 0.3) *
      (1 - smoothstep(y, 0.725, 0.751));
    if (blend) {
      const h = y - 0.022 * smoothstep(w, 0.45, 0.88);
      const lip =
        (1 - smoothstep(w, 0.376, 0.904) * 0.743) *
        0.447 *
        smoothstep(h, 0.447, 0.493) *
        (1 - smoothstep(h, 0.493, 0.558));

      // The original normal identifies the thin crease below the lower lamp.
      const accent =
        smoothstep(w, 0.551, 0.621) *
        (1 - smoothstep(w, 0.842, 0.861)) *
        0.39 *
        smoothstep(originalY, 0.026, 0.67) *
        smoothstep(y, 0.335, 0.365) *
        (1 - smoothstep(y, 0.39, 0.419));
      const v =
        -0.111 + 0.017 * smoothstep(h, 0.425, 0.535) + 0.028 * smoothstep(h, 0.538, 0.689) + lip + accent;
      const u = z * (0.18 + 0.8 * smoothstep(w, 0.27, 0.89));
      adjusted.set(Math.sqrt(Math.max(0.01, 1 - v * v - u * u)), v, u);
      n.lerp(adjusted, blend * 0.992).normalize();
    }
  }
  // Keep reflections continuous across the two edges of the light bar.
  if ((id === 341 || id === 412) && x > 1.91 && w > 0.46 && y > 0.737) {
    const weight =
      smoothstep(x, 1.96, 2.163) *
      smoothstep(w, 0.47, 0.57) *
      (1 - smoothstep(w, 0.683, 0.827)) *
      smoothstep(y, 0.737, 0.765) *
      (1 - smoothstep(y, 0.799, 0.94));
    if (weight && n.y > -0.32) {
      adjusted.set(0.433, 0.907, z * 0.395).normalize();
      n.lerp(adjusted, weight * 0.978).normalize();
    }
  }
  // Front wheel arches.
  if (id === 341 && w > 0.7 && y > 0.44) {
    const r = Math.hypot(x - 1.505, y - 0.37);
    const weight =
      smoothstep(w, 0.75, 0.88) *
      smoothstep(x, 0.91, 1.23) *
      (1 - smoothstep(x, 1.94, 2.19)) *
      smoothstep(y, 0.49, 0.73) *
      (1 - smoothstep(y, 0.97, 1.11)) *
      smoothstep(Math.abs(n.z), 0.16, 0.55) *
      smoothstep(n.y, -0.64, -0.18);
    const u = 0.24 * (x - 1.39) + 0.31 * smoothstep(x, 1.63, 2.15);
    const v =
      0.04 + 0.33 * smoothstep(r, 0.441, 0.552) + 0.32 * smoothstep(y + 0.112 * (x - 1.5), 0.801, 0.96);
    adjusted.set(u, v, Math.sign(z) * Math.sqrt(Math.max(0.02, 1 - v * v - u * u)));
    n.lerp(adjusted, weight * 0.94).normalize();
  }
  // Rear wheel arches and the curved corner below the tail lamp.
  if (rearQuarter.has(id) && x < -0.82 && w > 0.67 && y > 0.52) {
    const weight =
      smoothstep(w, 0.703, 0.824) *
      smoothstep(-x, 0.89, 1.34) *
      (1 - smoothstep(-x, 1.89, 2.084)) *
      smoothstep(y, 0.54, 0.73) *
      (1 - smoothstep(y, 1.14, 1.274)) *
      smoothstep(Math.abs(n.z), 0.16, 0.59) *
      smoothstep(n.y, -0.64, -0.16);
    const u = -0.047 - 0.49 * smoothstep(-x, 1.41, 2.151);
    const r = Math.hypot(x + 1.406, y - 0.37);
    const v =
      -0.057 +
      0.23 * smoothstep(r, 0.461, 0.571) +
      0.19 * smoothstep(y, 0.856, 1.145) +
      0.225 * smoothstep(y, 1.084, 1.202);
    adjusted.set(u, v, Math.sign(z) * Math.sqrt(Math.max(0.02, 1 - u * u - v * v)));
    n.lerp(adjusted, weight * 0.96).normalize();
  }
  if (id === 380 && x < -1.65 && w > 0.5) {
    const weight =
      smoothstep(-x, 1.694, 1.896) *
      smoothstep(w, 0.53, 0.749) *
      smoothstep(y, 0.36, 0.551) *
      (1 - smoothstep(y, 0.765, 0.915)) *
      smoothstep(Math.abs(n.z), 0.13, 0.435);
    const u = -0.241 - 0.62 * smoothstep(-x, 1.83, 2.242);
    const v = -0.13 + 0.253 * smoothstep(y, 0.521, 0.767);
    adjusted.set(u, v, Math.sign(z) * Math.sqrt(Math.max(0.02, 1 - u * u - v * v)));
    n.lerp(adjusted, weight * 0.965).normalize();
  }
  // Lower door crease and shoulder, stopping short of the wheel arches.
  if (w < 0.8 || Math.abs(x) > 1.52 || y < 0.25 || y > 1.15) return;
  const t =
    smoothstep(w, 0.83, 0.898) *
    (1 - smoothstep(Math.abs(n.x), 0.15, 0.43)) *
    (1 - smoothstep(Math.abs(n.y), 0.34, 0.6)) *
    (1 - smoothstep(Math.abs(x), 0.79, 1.394)) *
    smoothstep(y, 0.3, 0.42) *
    (1 - smoothstep(y, 1.0, 1.12));
  if (t) {
    const h = y + 0.062 * x;
    const crease = 0.202 * band((h - 0.47) / 0.047);
    const slope =
      -0.195 +
      0.164 * smoothstep(h, 0.359, 0.555) +
      0.068 * smoothstep(h, 0.55, 0.836) +
      crease +
      0.351 * smoothstep(h, 0.833, 0.967) +
      0.221 * smoothstep(h, 0.965, 1.095);
    const u = -0.042 * x + 0.052 * (h - 0.72);
    adjusted.set(u, slope, Math.sign(z) * Math.sqrt(Math.max(0.01, 1 - slope * slope - u * u)));
    n.lerp(adjusted, t * 0.93).normalize();
  }
}

// Smooth the sidewall without changing the tread or the wheel profile.
function finishTire(p, n) {
  const side = Math.sign(p.z),
    z = Math.abs(p.z);
  const x = p.x - (p.x > 0 ? 1.5045 : -1.406),
    y = p.y + 0.4478;
  const r = Math.hypot(x, y);
  const weight =
    smoothstep(z, 0.894, 0.932) * smoothstep(r, 0.269, 0.287) * (1 - smoothstep(r, 0.344, 0.368));
  const angle = -0.014 + 0.88 * smoothstep(r, 0.299, 0.364);
  if (weight) {
    adjusted.set((Math.sin(angle) * x) / r, (Math.sin(angle) * y) / r, side * Math.cos(angle));
    if (n.dot(adjusted) < 0) adjusted.negate();
    n.lerp(adjusted, 0.92 * weight).normalize();
  }
}

// The configurator reference has an unbadged hood (486). Omit hidden
// hardware under the seats, pedals and small cabin fittings as well.
const excluded = new Set([486, 551, 566, 482, 587, 581, 599, 578]);
const car = new Body();
const rotate = new Matrix4().makeRotationY(Math.PI / 2);
const p = new Vector3(),
  n = new Vector3(),
  a = [];
root.getDefaultScene().traverse((node) => {
  if (!node.getMesh()) return;
  const id = nodes.indexOf(node);
  if (excluded.has(id)) return;
  const matrix = new Matrix4().multiplyMatrices(rotate, new Matrix4().fromArray(node.getWorldMatrix()));
  const normal = new Matrix3().getNormalMatrix(matrix);
  const reverse = matrix.determinant() < 0;
  for (const prim of node.getMesh().listPrimitives()) {
    const mat = prim.getMaterial().getName();
    if (mat === 'plate') continue;
    const role = byNode[id] ?? roles[mat];
    if (!role) throw Error('Unmapped material ' + mat);
    const pos = prim.getAttribute('POSITION'),
      norm = prim.getAttribute('NORMAL');
    const part = car.surface(role);
    const start = part.p.length / 3;
    // Soften one panel at a time to avoid rounding off panel gaps.
    const panel = new Body(),
      surface = panel.surface(role);
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, a);
      p.fromArray(a).applyMatrix4(matrix);
      norm.getElement(i, a);
      n.fromArray(a).applyNormalMatrix(normal);
      surface.p.push(p.x, p.y, p.z);
      surface.n.push(n.x, n.y, n.z);
    }
    const sourceN = id === 412 ? surface.n.slice() : undefined;
    if (role === 'paint') panel.soften(role, 0.065, 0.32);
    for (let i = 0; i < surface.p.length; i += 3) {
      p.fromArray(surface.p, i);
      n.fromArray(surface.n, i);
      if (role === 'paint') finishPaint(id, p, n, sourceN?.[i + 1]);
      if (role === 'tire') finishTire(p, n);
      part.p.push(p.x, p.y, p.z);
      part.n.push(n.x, n.y, n.z);
    }
    const ids = prim.getIndices().getArray();
    for (let i = 0; i < ids.length; i += 3) {
      const first = ids[i],
        second = ids[i + (reverse ? 2 : 1)],
        third = ids[i + (reverse ? 1 : 2)];
      // Only the upper strip of the rear lamp should emit light.
      if (id === 329) {
        const y = (surface.p[first * 3 + 1] + surface.p[second * 3 + 1] + surface.p[third * 3 + 1]) / 3;
        if (y > 0.265 && y < 0.29) {
          const lamp = car.surface('rearLED');
          for (const index of [first, second, third]) {
            const j = index * 3;
            lamp.f.push(lamp.p.length / 3);
            lamp.p.push(...surface.p.slice(j, j + 3));
            lamp.n.push(...surface.n.slice(j, j + 3));
          }
          continue;
        }
      }
      part.f.push(start + first, start + second, start + third);
    }
  }
});

const scale = 2.4;
const output = new Document(),
  buffer = output.createBuffer(),
  mesh = output.createMesh('juniper');
const scene = output
  .createScene('juniper')
  .addChild(output.createNode('juniper').setMesh(mesh).setScale([scale, scale, scale]));
output.getRoot().setDefaultScene(scene);
output.getRoot().getAsset().extras = {
  ...root.getAsset().extras,
  intermediate: source,
  intermediateAuthor: 'Model Y Anatomy Studio',
  intermediateSha256: sha,
  changes:
    'CyberUI aligned the closed pose, removed plates and the hood badge, regrouped materials, adjusted normals, shaded the paint, wheels and glass, simplified detail and compressed the mesh. See CREDITS.txt.',
};
// Bake local occlusion and window tint once in model space, independent of
// the user's paint and viewing angle. Values are linear light multipliers.
const shading = {
  windshield: (x, y) => 0.042 + 0.89 * band((y - 1.075) / 0.227),
  window: (x, y) => 0.034 + 0.679 * band((y + 0.066 * x - 1.089) / 0.178),
  tinted: (x, y) => 0.016 + 0.485 * band((y + 0.075 * x - 1.096) / 0.19),
  alloy: (x, y, w, facing) => {
    const spokes = smoothstep(w, 0.919, 0.95) * smoothstep(facing, 0.04, 0.36);
    return (0.01 + 0.99 * spokes) * (1 - 0.64 * smoothstep(y, 0.366, 0.67));
  },
  paint: (x, y, w) => {
    const bumper = smoothstep(x, 1.85, 2.2) * (1 - smoothstep(y, 0.723, 0.752));
    const core = band((y - 0.627) / 0.089) * band(w / 0.556);
    const corner = band((y - 0.483) / 0.185) * smoothstep(w, 0.48, 0.68) * (1 - smoothstep(w, 0.78, 0.904));
    const falloff = 1 - 0.31 * band((y - 0.26) / 0.122);
    const hood = smoothstep(x, 1.13, 1.64) * smoothstep(y, 0.73, 0.875) * (1 - smoothstep(y, 1.015, 1.08));
    const side = smoothstep(w, 0.76, 0.89) * (1 - smoothstep(Math.abs(x), 0.73, 1.65));
    return (
      falloff *
      (1 - bumper * (0.662 * core + 0.64 * corner)) *
      (1 - hood * 0.446 * band(w / 0.458)) *
      (1 - 0.155 * side * band((y + 0.06 * x - 0.64) / 0.132))
    );
  },
};
const colors = {
  paint: 0xa5a8ac,
  chrome: 0xaaaaaa,
  seats: 0x39393e,
  windshield: 0x77777b,
  tinted: 0x54545a,
  window: 0x54545a,
  projector: 0x040508,
  alloy: 0x616167,
  drl: 0xffffff,
  rearLED: 0xe11f29,
  tail: 0x660607,
  interior: 0x373737,
};
const opacity = { window: 0.65, windshield: 0.412, tinted: 0.779, projector: 0.625, lens: 0.115, roof: 0.87 };
const vector = (values) =>
  output.createAccessor().setBuffer(buffer).setType('VEC3').setArray(values).setNormalized(true);
let total = 0;
for (const [role, part] of car.parts) {
  let ids = new Uint32Array(part.f);
  const ratio = quality[role] ?? 1;
  if (ratio < 1) {
    [ids] = MeshoptSimplifier.simplify(
      ids,
      new Float32Array(part.p),
      3,
      Math.floor((ids.length / 3) * ratio) * 3,
      0.015
    );
  }
  const [order, count] = MeshoptEncoder.reorderMesh(ids, true, false);
  const pos = new Int16Array(3 * count),
    norm = new Int16Array(3 * count);
  for (let i = 0; i < order.length; i++) {
    if (order[i] >= count) continue;
    for (let j = 0; j < 3; j++) {
      const value = part.p[i * 3 + j];
      if (!Number.isFinite(value) || Math.abs(value) > scale) throw Error('Invalid vertex in ' + role);
      pos[order[i] * 3 + j] = Math.round((value * 32767) / scale);
      norm[order[i] * 3 + j] = Math.round(part.n[i * 3 + j] * 8191) * 4;
    }
  }
  const primitive = output.createPrimitive();
  if (Object.hasOwn(shading, role)) {
    const gradient = new Uint8Array(count * 3);
    for (let i = 0; i < count; i++) {
      const j = 3 * i;
      const x = (pos[j] * scale) / 32767,
        y = (pos[j + 1] * scale) / 32767 - floorY,
        w = (Math.abs(pos[j + 2]) * scale) / 32767;
      const value = shading[role](x, y, w, Math.abs(norm[j + 2]) / 32767);
      gradient.fill(Math.round(255 * MathUtils.clamp(value, 0, 1)), j, j + 3);
    }
    primitive.setAttribute('COLOR_0', vector(gradient));
  }
  const base = colors[role] ?? 0x232426;
  const alpha = opacity[role] ?? 1;
  const rgb = [16, 8, 0].map((k) => Math.pow(((base >> k) & 255) / 255, 2.2));
  const material = output
    .createMaterial(role)
    .setDoubleSided(true)
    .setBaseColorFactor([...rgb, alpha])
    .setMetallicFactor(role === 'paint' ? 0.75 : 0.22)
    .setRoughnessFactor(role === 'paint' ? 0.23 : 0.44);
  if (alpha < 1) material.setAlphaMode('BLEND');
  const indices = output
    .createAccessor()
    .setBuffer(buffer)
    .setType('SCALAR')
    .setArray(count < 65536 ? new Uint16Array(ids) : ids);
  mesh.addPrimitive(
    primitive
      .setMaterial(material)
      .setAttribute('POSITION', vector(pos))
      .setAttribute('NORMAL', vector(norm))
      .setIndices(indices)
  );
  total += ids.length / 3;
}
output.createExtension(KHRMeshQuantization).setRequired(true);
output
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const bytes = await io.writeBinary(output);
writeFileSync(process.argv[3] || new URL('../../public/vehicle/juniper.glb', import.meta.url), bytes);
console.log('juniper', total, 'triangles,', bytes.length, 'bytes, revision', digest(bytes).slice(0, 12));
