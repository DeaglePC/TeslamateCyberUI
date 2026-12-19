// Import a local collection of self-contained GLBs. No network access or credentials.
// Only the static geometry is used. The original public vehicle folder stays intact.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const input = process.argv[2];
if (!input) throw new Error('Expected a local folder of Tesla App GLB exports');
const root = new URL('../.local-vehicles/', import.meta.url);
const base = JSON.parse(fs.readFileSync(new URL('../src/vehicle/catalog.json', import.meta.url), 'utf8'));
const specs = {
  models: ['tesla-model-s-2021-plus.glb', [-1.334, 1.459], 0.807],
  modelx: ['tesla-model-x-2021-plus.glb', [-1.334, 1.433], 0.801],
  modely: ['tesla-model-y-2020-2024.glb', [-1.374, 1.489], 0.832],
  juniper: ['tesla-model-y-2025-plus.glb', [-1.364, 1.485], 0.824],
  modelyl: ['tesla-model-y-long.glb', [-1.355, 1.516], 0.783],
  semi: ['tesla-semi.glb', [-1.824, -1.046, 1.599], 0.68],
};

function prepare(data, type) {
  const nodes = data.nodes;
  if (type === 'semi') {
    // This export has empty slots on both rear axles. Reuse the front
    // wheel mesh at those slots and ground both sides of the front axle.
    const front = nodes.find((n) => n.name === 'FrontAxle').children.map((i) => nodes[i]);
    front[1].translation[1] = front[0].translation[1];
    function duplicate(id) {
      const node = structuredClone(nodes[id]);
      if (node.children) node.children = node.children.map(duplicate);
      return nodes.push(node) - 1;
    }
    for (const axle of nodes.filter((n) => ['RearFrontAxle', 'RearRearAxle'].includes(n.name))) {
      for (const [i, id] of axle.children.entries()) {
        const slot = nodes[id];
        slot.translation[2] = Math.sign(slot.translation[2]) * 1.037;
        slot.children = front[i].children.map(duplicate);
      }
    }
  }
  const surfaces = new Map();
  function surface(name) {
    if (!surfaces.has(name)) surfaces.set(name, data.materials.push({ name }) - 1);
    return surfaces.get(name);
  }
  function classify(name, part) {
    if (/^DRL\d*$/i.test(part)) return 'drl';
    if (/^Brake_Lights_On$/i.test(part)) return 'tail';
    if (/^Parking_Lights_On$/i.test(part)) return 'rearLED';
    if (/^Paint(Skybox|Fade|Mix|_LongRange)/i.test(name)) return 'paint';
    if (
      /^(?:Arachnid|Cyberstream|Wheels|Gemini|Semi_Front_Wheel|Wishbone|Tempest|Slipstream|Premium_Wheel|MachinaV2|CostDownMaterial)/i.test(
        name
      )
    )
      return 'alloy';
    if (/^(?:Machina_NoCaps)/i.test(name)) return 'satin';
    if (/^(?:Tire|Conti|Pirelli|Premium_Tire|Semi_Tires)/i.test(name)) return 'tire';
    if (/^Brakes/i.test(name)) return /Caliper/i.test(part) ? 'caliper' : 'satin';
    if (/^Glass[_]?Lights/i.test(name)) return 'lens';
    if (/^Glass.*(?:skybox|topfade|windowsdark)/i.test(name))
      return /Top|Tinted|Dark/i.test(name) ? 'tinted' : 'glass';
    if (/^Trim/i.test(name) && type === 'modelyl') return 'trim';
    if (name === 'Light_Off' && /Trunk/.test(part)) return 'tail';
    if (/^Glass_Red|^Brake_Red/i.test(name)) return 'tail';
    if (/^Badging|^Chrome$/i.test(name)) return 'chrome';
  }
  // Drop projected headlight beams, floors and alternative configurations.
  // These scene effects can extend further than the length of the vehicle.
  const keep = (n) => {
    const name = n.name || '';
    if (/^(DRL\d*|Brake_Lights_On|Parking_Lights_On)$/i.test(name)) return true;
    if (
      n.extras?.visible === false ||
      /Ground_?(?:Shadow|Plane)|^Floor|Projection|Beam|Glow|Defrost_/i.test(name)
    )
      return false;
    return !/^Brake_Lights_Off$/.test(name);
  };
  const seen = new Set();
  function visit(i) {
    const node = nodes[i];
    if (node.children) {
      node.children = node.children.filter((j) => keep(nodes[j]));
      for (const child of node.children) visit(child);
    }
    if (node.mesh == null || seen.has(node.mesh)) return;
    seen.add(node.mesh);
    const mesh = data.meshes[node.mesh];
    // Retain one pane of glass to avoid sorting the inside against the outside.
    const trim = mesh.primitives.filter(
      (p) => !/^Glass_(?:Trunk_)?Interior/i.test(data.materials[p.material]?.name)
    );
    if (trim.length) mesh.primitives = trim;
    for (const p of mesh.primitives) {
      const name = data.materials[p.material]?.name || '';
      const hit = classify(name, node.name || '');
      if (hit) p.material = surface(hit);
    }
  }
  const scene = data.scenes[data.scene || 0];
  for (const i of scene.nodes) visit(i);
  for (const mat of data.materials) {
    const name = mat.name || '';
    const props = mat.pbrMetallicRoughness;
    if (name === 'tinted') {
      mat.pbrMetallicRoughness = {
        baseColorFactor: [0.0105, 0.0145, 0.0204, 1],
        metallicFactor: 0.35,
        roughnessFactor: 0.24,
      };
      mat.doubleSided = true;
      continue;
    }
    if (!props) continue;
    if (/^Glass_Interior/i.test(name)) {
      props.baseColorFactor = [0.006, 0.008, 0.011, 0.28];
      props.roughnessFactor = 0.28;
    } else if (/^(?:Light|Illumination)/i.test(name)) {
      props.baseColorFactor = props.baseColorTexture ? [0.85, 0.85, 0.85, 1] : [0.078, 0.081, 0.087, 1];
      props.metallicFactor = 0.23;
      props.roughnessFactor = 0.32;
    } else if (/^(?:Exterior|Trim|Motors_Suspension)/i.test(name)) {
      props.baseColorFactor = props.baseColorTexture ? [0.38, 0.39, 0.4, 1] : [0.014, 0.015, 0.017, 1];
      props.metallicFactor = 0.3;
      props.roughnessFactor = 0.63;
    }
  }
  scene.nodes = [
    nodes.push({
      name: 'TurntableCar',
      rotation: [0, -Math.SQRT1_2, 0, Math.SQRT1_2],
      children: scene.nodes,
    }) - 1,
  ];
  if (!surfaces.has('paint') || !surfaces.has('tire')) throw new Error('Unsupported vehicle export: ' + type);
  delete data.animations;
}

function convert(bytes, body, file) {
  if (
    bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    throw new Error('Invalid GLB: ' + file);
  const n = bytes.readUInt32LE(12);
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + n));
  if ([...data.buffers, ...(data.images || [])].some((entry) => entry.uri))
    throw new Error('Expected a self-contained GLB: ' + file);
  prepare(data, body);
  data.asset.extras = {
    ...data.asset.extras,
    author: 'Tesla',
    source: file,
    license: 'Tesla App',
    changes:
      'Static display, revised lighting, paint, glass, wheel fit and turntable orientation. Local use only.',
  };
  const json = Buffer.from(JSON.stringify(data));
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const result = Buffer.concat([bytes.subarray(0, 20), padded, bytes.subarray(20 + n)]);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(padded.length, 12);
  return result;
}

const catalog = {};
const converted = [];
for (const [body, [file, axles, track]] of Object.entries(specs)) {
  const bytes = convert(fs.readFileSync(path.join(input, file)), body, file);
  const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  catalog[body] = { name: base[body].name, author: 'Tesla', license: 'Tesla App', axles, track, revision };
  converted.push([body, bytes]);
}
fs.mkdirSync(new URL('vehicle/', root), { recursive: true });
for (const [body, bytes] of converted) fs.writeFileSync(new URL('vehicle/' + body + '.glb', root), bytes);
fs.writeFileSync(new URL('catalog.json', root), JSON.stringify(catalog, null, 2) + '\n');
fs.writeFileSync(new URL('posters.json', root), '{}\n');
fs.writeFileSync(
  new URL('vehicle/CREDITS.txt', root),
  `# 本机预览 / Local preview

Model S、X、原款 Y、焕新 Y、Y L、Semi 在此构建中使用 Tesla App 的本地资源。
这六款的模型、贴图、静态预览和手表简化网格不属于下方的社区许可。
资源权利归 Tesla 所有，未核实商业使用或再分发授权。请勿将此构建用于公开发布。
CyberUI 只使用静态姿态，调整了车漆、灯光、玻璃、坐标和接地阴影，为 Semi 补齐后轴车轮。
Tesla App assets and derivative previews in this private build are excluded from the
community licenses below. Commercial use and redistribution have not been cleared.
Source format: https://github.com/HelloClyde/tesla-media-center/blob/9d7cb51cf5ddf3e02fa8d6e1c129168d11af4aae/assets/tesla-official-model/README.md

# 标准构建的素材说明 / Standard build credits

` + fs.readFileSync(new URL('../public/vehicle/CREDITS.txt', import.meta.url), 'utf8')
);
console.log('Prepared local vehicles:', Object.keys(catalog).join(', '));
execFileSync(
  process.execPath,
  [fileURLToPath(new URL('vehicle-posters.mjs', import.meta.url)), '--personal'],
  { stdio: 'inherit' }
);
