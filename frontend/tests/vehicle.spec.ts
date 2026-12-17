import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  catalog,
  factoryPaint,
  previewPaints,
  vehicleAsset,
  vehicleBody,
  type Body,
} from '../src/vehicle/model';
import { manufacturerPaint, paints, posterGroups } from '../src/vehicle/paint';

test('TeslaMate model codes, aliases and unambiguous generation hints', () => {
  const cases: [Parameters<typeof vehicleBody>[0], Body | undefined][] = [
    [{ model: 'S' }, 'models'],
    [{ model: 'lychee' }, 'models'],
    [{ model: 'Tesla Model S Plaid' }, 'models'],
    [{ model: 'X' }, 'modelx'],
    [{ model: 'Tamarind' }, 'modelx'],
    [{ model: 'Model X 100D' }, 'modelx'],
    [{ model: '3' }, 'highland'],
    [{ model: 'Model 3', wheelType: 'Pinwheel18CapKit' }, 'model3'],
    [{ model: '3', vin: 'LRW3E1EA0P0000000', wheelType: 'Glider18' }, 'highland'],
    [{ model: '3', vin: '5YJ3E1EA0R0000000', wheelType: 'Pinwheel18' }, 'highland'],
    [{ model: '3', vin: '5YJ3E1EA0M0000000' }, 'model3'],
    [{ model: 'Model 3 pre-Highland' }, 'model3'],
    [{ model: 'Model 3 Highland' }, 'highland'],
    [{ model: 'Y', vin: 'LRWYGCED0N0000000' }, 'modely'],
    [{ model: 'Tesla Model Y Long Range' }, 'modely'],
    [{ model: 'Y', marketingName: 'LR AWD' }, 'modely'],
    [{ model: 'Y', wheelType: 'Crossflow19Cover' }, 'juniper'],
    [{ model: 'Y', wheelType: 'Induction20', vin: '7SAYGDEE0S0000000' }, 'modely'],
    [{ model: 'Y', vin: '7SAYGDEE0T0000000' }, 'juniper'],
    [{ model: 'Model Y Juniper' }, 'juniper'],
    [{ model: 'Y', exteriorColor: 'GlacierBlue' }, 'juniper'],
    [{ model: 'Model Y L' }, 'modelyl'],
    [{ model: 'Y', marketingName: 'Model Y L' }, 'modelyl'],
    [{ model: 'Y', wheelType: 'Machina19' }, 'modelyl'],
    [{ model: 'Y', vin: 'LRWYGBED0S0000000' }, 'modelyl'],
    [{ model: 'Y', exteriorColor: 'PN03' }, 'modelyl'],
    [{ model: 'Cybertruck' }, 'cybertruck'],
    [{ model: 'Cyberbeast' }, 'cybertruck'],
    [{ model: 'ct' }, 'cybertruck'],
    [{ model: 'Tesla Semi' }, 'semi'],
    [{ model: 'Roadster' }, 'roadster'],
    [{ vin: '7G2CEHED0S0000000' }, 'cybertruck'],
    [{ vin: 'XP7YGCEE0T0000000' }, 'juniper'],
    [{ model: 'X', vin: '5YJ3E1EA0M0000000' }, 'modelx'],
    [{ marketingName: 'Model X Plaid' }, 'modelx'],
    [{ model: '??', vin: 'not-a-vin' }, undefined],
    [{}, undefined],
    [{ model: 'constructor' }, undefined],
  ];
  for (const [spec, expected] of cases) expect(vehicleBody(spec), JSON.stringify(spec)).toBe(expected);
  expect(new Set(cases.map(([, body]) => body).filter(Boolean))).toEqual(new Set(Object.keys(catalog)));
});

test('exterior names, factory codes and local aliases have one unambiguous finish', () => {
  expect(manufacturerPaint('BlackDiamond')).toBe('diamond');
  expect(manufacturerPaint('DeepBlue')).toBe('blue');
  expect(manufacturerPaint('MidnightSilverMetallic')).toBe('midnight');
  expect(manufacturerPaint('MidnightCherryRed')).toBe('cherry');
  expect(manufacturerPaint('PearlWhiteMultiCoat')).toBe('white');
  expect(manufacturerPaint(' $pn00 ')).toBe('silver');
  expect(manufacturerPaint('PN01')).toBe('graphite');
  expect(manufacturerPaint('PR01')).toBe('red');
  expect(manufacturerPaint('red_multi_coat')).toBe('classicRed');
  expect(manufacturerPaint('Unknown')).toBe('neutral');
  expect(factoryPaint({ model: 'Cybertruck' })).toBe('steel');
  expect(factoryPaint({ model: 'Cybertruck', exteriorColor: 'SolidBlack' })).toBe('black');
  for (const [id, finish] of Object.entries(paints)) {
    for (const choice of [finish.en, finish.zh, ...finish.aliases]) {
      expect(manufacturerPaint(choice), choice).toBe(id);
    }
    expect(finish.swatch).toMatch(/^#[a-f0-9]{6}$/);
    for (const body of Object.keys(catalog) as Body[]) {
      const choices = previewPaints(body, manufacturerPaint(finish.en));
      expect(choices).toContain(id);
      expect(choices).toHaveLength(6);
      expect(new Set(choices).size).toEqual(6);
    }
  }
  expect(posterGroups.flat().sort()).toEqual(Object.keys(paints).sort());
});

test('every vehicle has original geometry, paintable surfaces, poster frames, and a matching watch mesh', () => {
  const sizes = new Set<number>();
  const project = readFileSync('../native/apple/CyberUI.xcodeproj/project.pbxproj', 'utf8');
  for (const [id, body] of Object.entries(catalog)) {
    const file = readFileSync('public/vehicle/' + id + '.glb');
    sizes.add(file.length);
    expect(file.toString('ascii', 0, 4)).toBe('glTF');
    expect(file.readUInt32LE(8)).toBe(file.length);
    const data = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    const own = id === 'cybertruck';
    expect(body.license).toBe(own ? 'MIT' : 'CC BY 4.0');
    if (own) {
      expect(data.asset.extras).toMatchObject({
        author: 'CyberUI',
        license: 'MIT',
        source: `frontend/scripts/vehicles/${id}.mjs`,
      });
      expect(data.images ?? []).toHaveLength(0);
    } else {
      expect(data.asset.extras.license).toContain('CC-BY-4.0');
    }
    if ('revision' in body) expect(vehicleAsset(id as Body)).toContain('?v=' + body.revision);
    expect(data.materials.map((m: { name: string }) => m.name)).toContain('paint');
    expect(data.buffers.some((b: { uri?: string }) => b.uri)).toBe(false);
    const watch = 'vehicle-' + id + '.json';
    const asset = JSON.parse(readFileSync('../native/apple/Watch/Resources/' + watch, 'utf8'));
    expect(project).toContain(watch + ' in Resources');
    expect(asset.author).toBe(body.author);
    expect(asset.license).toBe(body.license);
    expect(asset.name).toBe(body.name);
    expect(asset.parts.map((p: { material: string }) => p.material)).toContain('paint');
    for (const part of asset.parts) {
      const vertices = Buffer.byteLength(part.vertices, 'base64') / 12;
      const indices = Buffer.from(part.indices, 'base64');
      expect(vertices % 1).toBe(0);
      expect(indices.length % 6).toBe(0);
      let largest = -1;
      for (let i = 0; i < indices.length; i += 2) largest = Math.max(largest, indices.readUInt16LE(i));
      expect(largest).toBeLessThan(vertices);
    }
    const hash = createHash('sha256');
    for (const group of posterGroups.keys()) {
      const bytes = readFileSync(`public/vehicle/${id}-${group}.webp`);
      expect(bytes.length).toBeGreaterThan(5000);
      hash.update(bytes);
    }
    const revision = hash.digest('hex').slice(0, 12);
    for (const group of posterGroups.keys()) {
      expect(vehicleAsset(id as Body, group)).toBe(`/vehicle/${id}-${group}.webp?v=${revision}`);
    }
  }
  expect(sizes.size).toBe(Object.keys(catalog).length);
});

test('the selected build ships matching meshes, poster revisions and credits', () => {
  const personal = process.env.CYBERUI_TEST_PERSONAL === '1';
  const dir = personal ? 'build/personal/vehicle' : 'dist/vehicle';
  const expected = personal ? ['models', 'modelx', 'modely', 'juniper', 'modelyl', 'semi'] : [];
  const posters = personal ? JSON.parse(readFileSync('.local-vehicles/posters.json', 'utf8')) : {};
  const local = personal ? JSON.parse(readFileSync('.local-vehicles/catalog.json', 'utf8')) : {};
  expect(Object.keys(local).sort()).toEqual([...expected].sort());
  expect(readFileSync(join(dir, 'CREDITS.txt'), 'utf8').includes('Local preview')).toBe(personal);
  for (const id of Object.keys(catalog) as Body[]) {
    const file = readFileSync(join(dir, id + '.glb'));
    const source = local[id] ? '.local-vehicles/vehicle' : 'public/vehicle';
    expect(file.equals(readFileSync(join(source, id + '.glb')))).toBe(true);
    const data = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
    expect(data.asset.extras.license === 'Tesla App').toBe(expected.includes(id));
    if (local[id]) {
      expect(local[id].revision).toBe(createHash('sha256').update(file).digest('hex').slice(0, 12));
      expect(data.animations).toBeUndefined();
    }
    const hash = createHash('sha256');
    for (const i of posterGroups.keys()) hash.update(readFileSync(join(dir, `${id}-${i}.webp`)));
    const revision = hash.digest('hex').slice(0, 12);
    if (local[id]) {
      expect(revision).toBe(posters[id].revision);
      expect(vehicleAsset(id, 0)).not.toContain(revision);
    } else expect(vehicleAsset(id, 0)).toContain(revision);
  }
});

test('the standard Juniper keeps the 2025 light bar and recessed headlights separate', () => {
  const bytes = readFileSync('public/vehicle/juniper.glb');
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const { author, source, license } = data.asset.extras;
  expect(author).toContain(catalog.juniper.author);
  expect(source).toContain('tesla-model-y-2025-a66f7673a09d4fcb84d37111433f05a9');
  expect(license).toContain('CC-BY-4.0');
  expect(catalog.juniper.revision).toBe(createHash('sha256').update(bytes).digest('hex').slice(0, 12));
  for (const dir of ['public/vehicle', '../native/apple/Watch/Resources']) {
    const credits = readFileSync(join(dir, 'CREDITS.txt'), 'utf8');
    expect(credits).toContain(catalog.juniper.author);
    expect(credits).toContain(source);
  }

  // The previous retrofit put the low beams down by the intake. Check the
  // actual height bands above the tyres in the quantized, metre-scale model.
  const node = data.nodes[data.scenes[data.scene].nodes[0]];
  const parts = data.meshes[node.mesh].primitives;
  function bounds(name: string) {
    const part = parts.find((p: { material: number }) => data.materials[p.material].name === name);
    expect(part, name).toBeDefined();
    const accessor = data.accessors[part.attributes.POSITION];
    expect(accessor.normalized).toBe(true);
    expect(accessor.componentType).toBe(5122);
    return accessor;
  }
  const ground = bounds('tire').min[1];
  const height = (y: number) => ((y - ground) * node.scale[1]) / 32767;
  const lamps = bounds('projector');
  const bar = bounds('drl');
  expect(height(lamps.min[1])).toBeGreaterThan(0.56);
  expect(height(lamps.max[1])).toBeLessThan(0.7);
  expect(height(bar.min[1])).toBeGreaterThan(height(lamps.max[1]) + 0.05);
  expect(height(bar.max[1])).toBeLessThan(0.86);
});

test('the restored Highland mesh is identical in the application and offline design preview', () => {
  const bytes = readFileSync('public/vehicle/highland.glb');
  const hash = createHash('sha256').update(bytes).digest('hex');
  expect(hash).toBe('9df5abc3477f9f8265e2f61a3ec4e4585f1ca0d204aeb97c635377f11f2c5ff8');
  expect(catalog.highland.revision).toBe(hash.slice(0, 12));
  const offline = readFileSync('../doc/dashboard-design/assets/highland.js', 'utf8');
  const encoded = offline.match(/window\.CyberMesh="([A-Za-z0-9+/=]+)"/)?.[1];
  expect(
    createHash('sha256')
      .update(Buffer.from(encoded || '', 'base64'))
      .digest('hex')
  ).toBe(hash);
  for (const file of [
    'public/vehicle/CREDITS.txt',
    '../doc/dashboard-design/assets/CREDITS.md',
    '../native/apple/Watch/Resources/CREDITS.txt',
  ]) {
    const credits = readFileSync(file, 'utf8');
    expect(credits).toContain('RBLXSupercars');
    expect(credits).toContain('brandonleong28');
  }
});

test('the MIT generator never overwrites the imported Highland mesh', () => {
  const target = mkdtempSync(join(tmpdir(), 'cyberui-mesh-'));
  const digest = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
  try {
    execFileSync(process.execPath, ['scripts/vehicles/build.mjs', target]);
    const portable = join(target, 'portable');
    execFileSync(process.execPath, ['scripts/vehicles/build.mjs', '--portable', portable]);
    expect(existsSync(join(target, 'highland.glb'))).toBe(false);
    expect(existsSync(join(portable, 'highland.glb'))).toBe(false);
    for (const key of ['sedan-mit', 'cybertruck']) {
      const uncompressed = readFileSync(join(portable, key + '.glb'));
      const gltf = JSON.parse(uncompressed.toString('utf8', 20, 20 + uncompressed.readUInt32LE(12)));
      expect(gltf.asset.extras.license).toBe('MIT');
      expect(gltf.extensionsRequired ?? []).toHaveLength(0);
      const positions = gltf.meshes[0].primitives.map(
        (p: { attributes: { POSITION: number } }) => gltf.accessors[p.attributes.POSITION]
      );
      const extent = (axis: number) =>
        Math.max(...positions.map((a: { max: number[] }) => a.max[axis])) -
        Math.min(...positions.map((a: { min: number[] }) => a.min[axis]));
      expect(extent(0)).toBeCloseTo(key === 'sedan-mit' ? 4.72 : 5.6829, 2);
      expect(extent(1)).toBeCloseTo(key === 'sedan-mit' ? 1.44 : 1.7938, 2);
    }
    expect(digest(readFileSync(join(target, 'cybertruck.glb')))).toBe(
      digest(readFileSync('public/vehicle/cybertruck.glb'))
    );
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
  const terms = readFileSync('public/vehicle/VEHICLE-MIT.txt', 'utf8');
  expect(terms).toContain('Commercial use');
  expect(readFileSync('public/vehicle/CREDITS.txt', 'utf8')).toContain(terms.trim());
  expect(readFileSync('../native/apple/Watch/Resources/VEHICLE-MIT.txt', 'utf8')).toBe(terms);
  expect(readFileSync('../native/apple/CyberUI.xcodeproj/project.pbxproj', 'utf8')).toContain(
    'VEHICLE-MIT.txt in Resources'
  );
});
