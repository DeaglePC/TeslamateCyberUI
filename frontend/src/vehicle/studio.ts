// Original presentation for CyberUI. Model credit and modifications in public/vehicle/CREDITS.txt.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { finishCabin, hasCabinFinish, paneFor, paneMaterial } from './cabin';
import { aeroCovers } from './covers';
import { addHighlandGlow, separateDetails } from './details';
import { studioFloor } from './floor';
import { catalog, vehicleAsset, type Body } from './model';
import { frameOrbit, homeAngle, measureOrbit, turnVehicle } from './orbit';
import { paints, type Paint } from './paint';
import { shadeBody } from './surfaces';
import { wheelMaps } from './wheels';

// One environment for the whole turntable. The long upper bank tracks the
// shoulder, while the dimmer floor keeps the sill distinct from the doors.
function lightField() {
  const width = 512,
    height = width / 2;
  const data = new Float32Array(width * height * 4);
  const band = (d: number) => Math.exp(-(d * d));
  // Separate horizontal and vertical falloff. Only the final blend runs for
  // every texel, even when the phone constructs the environment on first use.
  const columns = Array.from({ length: width }, (_, x) => {
    const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
    const rear = Math.cos(azimuth - 2.21) - 1;
    return {
      bank: (0.87 + 0.16 * Math.cos(azimuth * 2 + 4.2)) * (1 - 0.985 * Math.exp(2.1 * rear)),
      strip: Math.exp(34 * rear),
      key: Math.exp(9 * (Math.cos(azimuth + 2.54) - 1)),
      edge: Math.exp(15 * (Math.cos(azimuth + 2.8) - 1)),
    };
  });
  for (let y = 0; y < height; ++y) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    const ceiling = 0.54 * band((elevation - 1.2) / 0.68);
    const bounce = 0.72 * band((elevation + 0.29) / 0.105);
    const bank = 4.5 * band((elevation - 0.28) / 0.156);
    const strip = 2 * band((elevation - 0.17) / 0.12);
    const key = 2.3 * band((elevation - 0.64) / 0.135);
    const edge = 4.8 * band((elevation - 1.01) / 0.145);
    for (let x = 0; x < width; ++x) {
      const c = columns[x];
      const level = 0.056 + ceiling + bounce + bank * c.bank + strip * c.strip + key * c.key + edge * c.edge;
      const i = (y * width + x) * 4;
      data[i] = level;
      data[i + 1] = level;
      data[i + 2] = level * 1.034;
      data[i + 3] = 1;
    }
  }
  // Let Three cache the filtered reflections and rebuild them on context restore.
  const sky = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.needsUpdate = true;
  return sky;
}
function contactShadow(key: Body) {
  const { axles, track } = catalog[key];
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 640),
    h = (canvas.height = 320);
  const context = canvas.getContext('2d'),
    image = context?.createImageData(w, h);
  if (!context || !image) throw new Error('No canvas');
  // Soft underbody occlusion and the four contact patches, baked once in model space.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = (i - w / 2) / 100,
        z = Math.abs((j - h / 2) / 100);
      const body = 0.66 * Math.exp(-((Math.abs(x) / 2.04) ** 6 + (z / 0.868) ** 4));
      const outer = 0.27 * Math.exp(-((Math.abs(x) / 2.28) ** 6 + (z / 1.02) ** 4));
      const core = 0.5 * Math.exp(-((Math.abs(x) / 1.88) ** 8 + (z / 0.685) ** 6));
      let axle = Infinity;
      for (const at of axles) axle = Math.min(axle, Math.abs(x - at));
      const contact = 0.96 * Math.exp(-((axle / 0.238) ** 2 + ((z - track) / 0.143) ** 2));
      const wheel = 0.64 * Math.exp(-((axle / 0.46) ** 2 + ((z - track) / 0.21) ** 2));
      image.data[(j * w + i) * 4 + 3] = Math.round(
        255 * (1 - (1 - body) * (1 - outer) * (1 - core) * (1 - contact) * (1 - wheel))
      );
    }
  context.putImageData(image, 0, 0);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 3.2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  shadow.renderOrder = -1;
  return shadow;
}
const coat = (color: number, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });
// Keep the environment and WebGL context when changing vehicles. Dispose of
// geometry, including texture bitmaps, once it can no longer be displayed.
function releaseMaterials(materials: Set<THREE.Material>) {
  const maps = new Set<THREE.Texture>();
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) maps.add(value);
    material.dispose();
  }
  for (const texture of maps) {
    texture.dispose();
    texture.image?.close?.();
  }
}

function releaseObject(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    for (const m of [child.material].flat()) materials.add(m);
  });
  root.removeFromParent();
  releaseMaterials(materials);
}

function materialFor(name: string, body: THREE.MeshPhysicalMaterial, key: Body) {
  const juniper = key === 'juniper' && catalog[key].license !== 'Tesla App';
  switch (name) {
    case 'paint':
      return body;
    case 'caliper':
      if (juniper) return coat(0x19191b, 0.39, 0.33);
      return coat(0x8f1213, 0.39, 0.33);
    case 'plastic':
      return coat(0x28292a, 0.04, 0.75);
    case 'tire':
      if (juniper) return coat(0x101012, 0.03, 0.9);
      return coat(0x151619, 0.08, 0.62);
    case 'seats':
      return coat(juniper ? 0x39393e : 0x47494e, 0, 0.77);
    case 'interior':
      if (juniper) return coat(0x222225, 0, 0.76);
      if (key === 'modelyl' && catalog[key].license !== 'Tesla App') return coat(0x353537, 0, 0.76);
      if (!hasCabinFinish(key)) return coat(0x313032, 0.25, 0.59);
      return coat(key === 'cybertruck' ? 0x53565a : 0x626160, 0, 0.76);
    case 'chrome':
      return coat(0xb9bdc0, 0.48, 0.44);
    case 'trim':
      return coat(0x17191b, 0.14, 0.54);
    case 'alloy':
      if (key === 'highland') return coat(0x34343a, 0.75, 0.21);
      if (juniper)
        return new THREE.MeshStandardMaterial({
          color: 0x616167,
          metalness: 0.87,
          roughness: 0.21,
          vertexColors: true,
        });
      return coat(0x3f4145, 0.62, 0.31);
    case 'amber':
      return coat(0xcb6722, 0.22, 0.42);
    case 'smoke':
      return coat(0x101720, 0.08, 0.45);
    case 'satin':
      return coat(0x383b41, 0.28, 0.48);
    case 'grille':
      if (juniper) return coat(0x060609, 0, 0.91);
      return coat(0x0e0f10, 0.08, 0.68);
    case 'diamond':
      return coat(0x989b9c, 0.48, 0.42);
    case 'windshield':
      return paneMaterial('windshield');
    case 'window':
    case 'glass':
    case 'roof':
      return paneMaterial(name === 'roof' ? 'sunroof' : 'sideWindow');
    case 'projector':
    case 'lens': {
      const smoked = name === 'projector';
      return new THREE.MeshPhysicalMaterial({
        color: smoked ? 0x040508 : 0x536276,
        transparent: true,
        opacity: smoked ? 0.625 : 0.115,
        roughness: smoked ? 0.23 : 0.21,
        metalness: smoked ? 0 : 0.04,
        specularIntensity: smoked ? 0.21 : 1,
        depthWrite: false,
      });
    }
    case 'tail':
    case 'rearLED':
      return new THREE.MeshPhysicalMaterial({
        color: 0x840510,
        metalness: 0.2,
        roughness: 0.42,
        emissive: 0x7a0606,
        emissiveIntensity: name === 'rearLED' ? 1.8 : 0.37,
        clearcoat: 0,
      });
    case 'drl':
    case 'light':
      return new THREE.MeshStandardMaterial({
        color: name === 'drl' ? 0xededed : 0x646870,
        metalness: 0.59,
        roughness: 0.22,
        emissive: 0xe5f0ff,
        emissiveIntensity: name === 'drl' ? 10 : 0.06,
      });
  }
}

export class Studio {
  yaw = homeAngle;
  private readonly turntable = new THREE.Group();
  paint: Paint;
  private shadow?: THREE.Mesh;
  private current?: Body;
  private pending?: { key: Body; controller: AbortController; promise: Promise<void> };
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  surface?: THREE.MeshPhysicalMaterial;
  model?: THREE.Group;
  private orbit?: ReturnType<typeof measureOrbit>;
  constructor() {
    this.paint = 'neutral';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    if (!context) throw new Error('WebGL 2 unavailable');
    this.renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    this.canvas = canvas;
    this.renderer.setClearColor(0, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const scene = (this.scene = new THREE.Scene());
    scene.add(this.turntable, studioFloor());
    this.camera = new THREE.PerspectiveCamera();
    scene.environment = lightField();
    scene.add(new THREE.HemisphereLight(0xfffcfa, 0x36363b, 0.84));
  }

  select(key: Body) {
    if (this.pending?.key === key) return this.pending.promise;
    this.pending?.controller.abort();
    this.pending = undefined;
    if (key === this.current) return Promise.resolve();
    const controller = new AbortController();
    const promise = this.load(key, controller.signal).finally(() => {
      if (this.pending?.controller === controller) this.pending = undefined;
    });
    this.pending = { key, controller, promise };
    return promise;
  }

  private async load(key: Body, signal: AbortSignal) {
    const response = await fetch(vehicleAsset(key), { signal });
    // WKURLSchemeHandler uses a non-HTTP response on iOS and macOS.
    if (!response.ok && response.status !== 0) throw new Error('Vehicle mesh unavailable');
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const personal = catalog[key].license === 'Tesla App';
    if (personal) loader.register(wheelMaps);
    const { scene: model } = await loader.parseAsync(bytes, '');
    if (signal.aborted) {
      releaseObject(model);
      signal.throwIfAborted();
    }
    const box = new THREE.Box3().setFromObject(model, true),
      center = box.getCenter(new THREE.Vector3());
    const factor = 4.72 / (box.max.x - box.min.x);
    model.scale.multiplyScalar(factor);
    model.position.set(-center.x * factor, -box.min.y * factor, -center.z * factor);
    model.updateMatrixWorld(true);
    const paint = new THREE.MeshPhysicalMaterial({ vertexColors: true });
    const originals = new Set<THREE.Material>();
    const materials = new Map<string, THREE.Material>();
    const resolve = (name: string, pane?: ReturnType<typeof paneFor>) => {
      const existing = materials.get(name);
      if (existing) return existing;
      const material = pane
        ? paneMaterial(pane, !personal && key === 'juniper')
        : materialFor(name, paint, key);
      if (material) {
        material.name = name;
        // The far pane must not tint the view through the windshield a second time.
        material.side =
          key === 'highland' && (name === 'glass' || name === 'windshield')
            ? THREE.FrontSide
            : THREE.DoubleSide;
        materials.set(name, material);
      }
      return material;
    };
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const original = child.material;
      const pane = paneFor(key, child.name, original.name);
      const name = pane ?? original.name;
      // Composite the outer glazing after the translucent headliner and cabin trim.
      if (pane) child.renderOrder = 1;
      if (name === 'paint') shadeBody(child, personal ? undefined : key);
      const parts = !personal && separateDetails(child, key, name);
      const material = parts ? parts.map((part) => resolve(part)!) : resolve(name, pane);
      if (material) {
        originals.add(original);
        child.material = material;
      } else if (name === 'tread') {
        original.color.setHex(original.map ? 0xbdbdbd : 0x17181a);
        original.roughness = 0.62;
        original.metalness = 0.04;
      } else {
        original.emissiveIntensity = 0.16;
        if (original instanceof THREE.MeshStandardMaterial) finishCabin(key, original);
      }
    });
    releaseMaterials(originals);
    if (!materials.has('paint')) {
      releaseObject(model);
      paint.dispose();
      throw new Error('Missing vehicle paint material');
    }
    if (this.model) releaseObject(this.model);
    if (this.shadow) releaseObject(this.shadow);
    this.shadow = contactShadow(key);
    this.orbit = measureOrbit(model, (box.max.y - box.min.y) * factor);
    frameOrbit(this.camera, this.orbit, this.orbit.posterAspect);
    // Attach the normalized details before the turntable can rotate the model.
    if (key === 'highland') {
      if (!personal) model.attach(aeroCovers());
      addHighlandGlow(model);
    }
    this.turntable.add(model, this.shadow);
    this.current = key;
    this.canvas.dataset.body = key;
    this.surface = paint;
    this.yaw = homeAngle;
    this.finish(this.paint);
    this.model = model;
  }
  finish(name: Paint) {
    this.paint = name;
    if (!this.surface) return;
    this.canvas.dataset.paint = name;
    const { base, metal, roughness } = paints[name];
    const steel = name === 'steel';
    this.surface.color.set(base);
    // Preserve each finish's actual metallic response. Only bare steel lacks lacquer.
    this.surface.metalness = metal;
    this.surface.roughness = roughness;
    this.surface.clearcoat = steel ? 0 : 0.19;
    this.surface.clearcoatRoughness = 0.19;
    this.surface.specularIntensity = 0.6;
  }

  get posterAspect() {
    if (!this.orbit) throw new Error('Select a vehicle before rendering its poster');
    return this.orbit.posterAspect;
  }

  draw(w: number, h: number, density?: number) {
    if (!w || !h || !this.orbit) return;
    const { camera, renderer } = this;
    const dpr = density ?? Math.min(3, Math.max(2.5, window.devicePixelRatio));
    // Match the poster's aspect. CSS contains both layers in the same box.
    const aspect = this.orbit.posterAspect;
    const width = Math.max(1, Math.min(1700, Math.round(Math.min(w, h * aspect) * dpr)));
    const height = Math.max(1, Math.round(width / aspect));
    if (this.canvas.width !== width || this.canvas.height !== height) renderer.setSize(width, height, false);

    turnVehicle(this.turntable, this.yaw);
    renderer.render(this.scene, camera);
  }
}
