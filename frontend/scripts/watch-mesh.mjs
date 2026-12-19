// Build SceneKit assets from the same named surfaces as the web renderer.
// See public/vehicle/CREDITS.txt. Run from frontend with node scripts/watch-mesh.mjs.
import fs from 'node:fs/promises';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const personal = process.argv.includes('--personal');
const local = new URL('../.local-vehicles/', import.meta.url);
const standard = new URL('../public/vehicle/', import.meta.url);
const personalAssets = new URL('vehicle/', local);
const vehicles = JSON.parse(
  await fs.readFile(
    personal ? new URL('catalog.json', local) : new URL('../src/vehicle/catalog.json', import.meta.url),
    'utf8'
  )
);
const resources = personal
  ? new URL('watch/', local)
  : new URL('../../native/apple/Watch/Resources/', import.meta.url);
await fs.mkdir(resources, { recursive: true });

// Keep upholstery visible through the windows, without loading full cabin
// textures or the duplicate inner glass on the watch.
function watchSurface(body, name) {
  if (['Seats', 'InteriorSeats', 'Seats_Grey'].includes(name) || (name === 'Interior' && body === 'models'))
    return 'seat';
  if (/^(?:Plastic_Black_Seats|Seats_Black|Leather|Display|Screen|Steering)/.test(name)) return 'plastic';
  if (name === 'tinted') return 'roof';
  if (/^(paint|tire|drl|chrome|lens|alloy|tail|rearLED|caliper|glass|satin|trim)$/.test(name)) return name;
  // The export duplicates the underside of painted panels. The watch draws
  // both sides, so a second decimated lining can overlap the hood and doors.
  if (name === 'PaintRough') return 'interior';
  if (
    /^(?:Glass|Seat|Interior|Display|Screen|Dashboard|Leather|Cloth|Wood|Fabric|Suede|Carpet|Frunk|Cover)/i.test(
      name
    )
  )
    return 'interior';
  if (/^(?:Light|Illumination)/i.test(name)) return 'smoke';
  if (/^(?:Rubber|Exterior|Trim|Grille|Spoiler)/i.test(name)) return 'trim';
  return 'plastic';
}
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
globalThis.ProgressEvent ??= class extends Event {};

async function build(key, { name, author, license }) {
  const juniper = !personal && key === 'juniper';
  // meshoptimizer 0.22 gates normal-aware simplification and Prune behind this flag.
  MeshoptSimplifier.useExperimentalFeatures = juniper;
  const src = await fs.readFile(new URL(`${key}.glb`, personal ? personalAssets : standard));
  const data = JSON.parse(src.toString('utf8', 20, 20 + src.readUInt32LE(12)));
  const embedded = data.asset.extras;
  const actual = embedded.license.startsWith('CC-BY-4.0') ? 'CC BY 4.0' : embedded.license;
  if (actual !== license) throw new Error('Vehicle license mismatch for ' + key);
  const binary = src.subarray(28 + src.readUInt32LE(12));
  const showCabin = !['highland', 'model3', 'roadster'].includes(key);
  data.materials = data.materials.map(({ name }) => {
    if (personal) return { name: watchSurface(key, name) };
    if (juniper) {
      if (name === 'windshield') return { name: 'glass' };
      if (name === 'projector') return { name: 'smoke' };
      if (name === 'seats') return { name: 'seat' };
      if (name === 'interior') return { name: 'plastic' };
    }
    if (showCabin && name === 'interior') return { name: 'seat' };
    if (name === 'tinted' || (key === 'modely' && name === 'smoke')) return { name: 'roof' };
    return { name };
  });
  data.images = [];
  data.textures = [];
  data.buffers[0].uri = 'data:application/octet-stream;base64,' + binary.toString('base64');
  const { scene } = await loader.parseAsync(JSON.stringify(data), '');
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene, true);
  const center = box.getCenter(new Vector3()),
    ratio = 4.72 / (box.max.x - box.min.x);
  const parts = [];
  const batches = new Map();
  let tris = 0;
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    let material = mesh.material.name;
    // This export includes several thousand tiny faces behind the spokes.
    if (juniper && material === 'caliper') return;
    // The left-hand-drive cluster includes the steering wheel on the newer Y.
    if (personal && material === 'interior' && /^LHD_/.test(mesh.name)) material = 'trim';
    if (['interior', 'cockpit', 'panel', 'lens'].includes(material)) return;
    const geometry = mesh.geometry;
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const attr = geometry.attributes.position;
    const pos = new Float32Array(attr.count * 3),
      norm = new Float32Array(attr.count * 3);
    const v = new Vector3();
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i)
        .applyMatrix4(mesh.matrixWorld)
        .sub(center)
        .multiplyScalar(ratio)
        .toArray(pos, i * 3);
      v.fromBufferAttribute(geometry.attributes.normal, i)
        .transformDirection(mesh.matrixWorld)
        .toArray(norm, i * 3);
    }
    const indices = geometry.index
      ? new Uint32Array(geometry.index.array)
      : Uint32Array.from({ length: attr.count }, (_, i) => i);
    const pane = showCabin && ['glass', 'roof', 'window'].includes(material);
    const lamp = juniper && (material === 'drl' || material === 'smoke');
    const fraction =
      material === 'paint' ? 0.27 : pane ? 0.32 : lamp ? 0.21 : material === 'seat' ? 0.075 : 0.115;
    const target = Math.max(12, Math.floor((indices.length * fraction) / 3) * 3);
    const limit = Math.min(target, indices.length);
    // Keep the highlight across the hood continuous at watch resolution.
    // Only prune disconnected fittings in the trim and cabin.
    const prune = juniper && ['plastic', 'trim', 'satin', 'chrome'].includes(material);
    const [chosen] =
      juniper && material === 'paint'
        ? MeshoptSimplifier.simplifyWithAttributes(
            indices,
            pos,
            3,
            norm,
            3,
            [0.058, 0.058, 0.058],
            null,
            limit,
            0.016
          )
        : MeshoptSimplifier.simplify(indices, pos, 3, limit, pane ? 0.004 : 0.016, prune ? ['Prune'] : []);
    if (!chosen.length) return;
    const [remap, count] = MeshoptSimplifier.compactMesh(chosen);
    if (count > 65535) throw new Error('Too many vertices in ' + key + ' ' + material);
    // Signed coordinates at 1/12000 scene units and unit normals. Paired with
    // VehicleScene.swift. 16-bit indices keep the complete fleet small.
    const vertices = new Int16Array(count * 6);
    for (let i = 0; i < remap.length; i++) {
      if (remap[i] >= count) continue;
      for (let j = 0; j < 6; j++) {
        const value = Math.round(j < 3 ? pos[i * 3 + j] * 12000 : norm[i * 3 + j - 3] * 32767);
        if (!Number.isFinite(value) || Math.abs(value) > 32767) throw new Error('Invalid vertex in ' + key);
        vertices[remap[i] * 6 + j] = value;
      }
    }
    tris += chosen.length / 3;
    // One SceneKit node per compatible surface, even when the source car
    // has hundreds of separate components. Indices remain 16-bit.
    let batch = personal && batches.get(material);
    if (!batch || batch.count + count > 65535) {
      batch = { material, count: 0, vertices: [], indices: [] };
      parts.push(batch);
      batches.set(material, batch);
    }
    batch.vertices.push(Buffer.from(vertices.buffer));
    const rebased = Uint16Array.from(chosen, (index) => index + batch.count);
    batch.indices.push(Buffer.from(rebased.buffer));
    batch.count += count;
  });
  if (!parts.some((part) => part.material === 'paint') || tris < 1000) throw new Error('Invalid body ' + key);
  console.log(key, parts.length, 'surfaces,', tris, 'triangles');
  await fs.writeFile(
    new URL(`vehicle-${key}.json`, resources),
    JSON.stringify({
      name,
      author,
      license,
      parts: parts.map(({ material, vertices, indices }) => ({
        material,
        vertices: Buffer.concat(vertices).toString('base64'),
        indices: Buffer.concat(indices).toString('base64'),
      })),
    })
  );
}

const selected = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
for (const key of selected.length ? selected : Object.keys(vehicles)) {
  if (!Object.hasOwn(vehicles, key)) throw new Error('Unknown model ' + key);
  await build(key, vehicles[key]);
}
for (const file of ['CREDITS.txt', 'VEHICLE-MIT.txt']) {
  const src = personal && file === 'CREDITS.txt' ? personalAssets : standard;
  await fs.copyFile(new URL(file, src), new URL(file, resources));
}

if (personal) {
  // Build the paired phone/watch workspace with local assets without writing
  // private models into any of the tracked Xcode resources.
  const project = new URL('../build/personal-apple/', import.meta.url);
  const source = new URL('../../native/apple/', import.meta.url);
  const dest = new URL('native/apple/', project);
  await fs.cp(source, dest, {
    recursive: true,
    filter: (file) => !/(?:xcuserdata|\.xcuserstate|\.DS_Store)$/.test(file),
  });
  await fs.cp(resources, new URL('Watch/Resources/', dest), { recursive: true });
  // Vite hashes each chunk. Replace just the generated web bundle so an
  // incremental Xcode build cannot accumulate scripts from older releases.
  const bundle = new URL('frontend/build/native/', project);
  const web = new URL('../build/native/', import.meta.url);
  await fs.access(new URL('index.html', web));
  await fs.rm(bundle, { recursive: true, force: true });
  await fs.cp(web, bundle, { recursive: true });
  console.log('Xcode: build/personal-apple/native/apple/CyberUI.xcodeproj');
}
