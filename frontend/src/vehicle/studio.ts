// Original presentation for CyberUI. Model credit and modifications in public/vehicle/CREDITS.txt.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { finishCabin, hasCabinFinish, paneFor, paneMaterial } from './cabin';
import { catalog, vehicleAsset, type Body } from './model';
import { frameOrbit, homeAngle, measureOrbit, turnVehicle } from './orbit';
import { paints, type Paint } from './paint';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (x: number, w: number) => clamp(0.5 + x / w, 0, 1);
function strip(x: number, r: number, falloff: number) {
  return smooth(r - Math.abs(x), falloff);
}
function lightField(renderer: THREE.WebGLRenderer) {
  // HDR studio cyclorama. The white cards sit at fixed world angles so that reflections
  // slide across the body as the car turns.
  const w = 768,
    h = w / 2,
    data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const az = ((x + 0.5) / w) * Math.PI * 2 - Math.PI,
        el = ((y + 0.5) / h) * Math.PI - Math.PI / 2;
      const i = (y * w + x) * 4;
      const val = (
        center: number,
        span: number,
        high: number,
        half: number,
        fuzz: number,
        energy: number
      ) => {
        const d = Math.abs(az - center);
        return strip(Math.min(d, 2 * Math.PI - d), span, 0.06) * strip(el - high, half, fuzz) * energy;
      };
      let k = 0.026 + smooth(-el - 0.16, 0.5) * 0.245 + smooth(el - 0.31, 1.5) * 0.4;
      k += val(-1.28, 0.86, 0.78, 0.24, 0.15, 2.05);
      k += val(1.8, 1.25, 0.47, 0.1, 0.042, 2.5);
      k += val(-2.71, 0.84, 0.35, 0.18, 0.054, 1.55);
      k += val(-0.43, 0.77, 0.29, 0.115, 0.17, 2.0);
      k += val(0.5, 0.8, 1.23, 0.15, 0.05, 3.15);
      k += val(-1.88, 0.6, 1.18, 0.055, 0.03, 2.75);
      k += val(2.74, 0.17, 0.12, 0.46, 0.12, 1.35);
      k += val(1.22, 0.44, -0.03, 0.062, 0.05, 0.75);
      k += val(-1.9, 0.36, -0.07, 0.055, 0.05, 0.45);
      k += val(-0.95, 1.21, 0.51, 0.018, 0.019, 2.2);
      const cool = el < 0 ? -0.03 : 0.036;
      data[i] = k * (1 - cool);
      data[i + 1] = k;
      data[i + 2] = k * (1 + cool);
      data[i + 3] = 1;
    }
  const sky = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.needsUpdate = true;
  const gen = new THREE.PMREMGenerator(renderer);
  const rt = gen.fromEquirectangular(sky);
  sky.dispose();
  gen.dispose();
  return rt;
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
  switch (name) {
    case 'paint':
      return body;
    case 'caliper':
      return coat(0x8f1213, 0.39, 0.33);
    case 'plastic':
      return coat(0x28292a, 0.04, 0.75);
    case 'tire':
      return coat(0x151619, 0.08, 0.62);
    case 'interior':
      if (!hasCabinFinish(key)) return coat(0x313032, 0.25, 0.59);
      return coat(key === 'cybertruck' ? 0x53565a : 0x626160, 0, 0.76);
    case 'chrome':
      return coat(0xb9bdc0, 0.82, 0.22);
    case 'trim':
      return coat(0x17191b, 0.26, 0.37);
    case 'alloy':
      return coat(0x696d73, 0.86, 0.255);
    case 'amber':
      return coat(0xcb6722, 0.38, 0.25);
    case 'smoke':
      return coat(0x101720, 0.23, 0.14);
    case 'satin':
      return coat(0x383b41, 0.53, 0.31);
    case 'grille':
      return coat(0x0e0f10, 0.1, 0.63);
    case 'diamond':
      return coat(0x989b9c, 0.79, 0.24);
    case 'glass':
    case 'window':
    case 'roof':
    case 'lens':
      return new THREE.MeshPhysicalMaterial({
        color: name === 'lens' ? 0x687b87 : name === 'window' ? 0x0d1215 : 0x11171e,
        transparent: true,
        opacity: { glass: 0.89, window: 0.8, roof: 0.82, lens: 0.24 }[name],
        roughness: name === 'lens' ? 0.085 : 0.14,
        metalness: 0.2,
        depthWrite: false,
      });
    case 'tail':
    case 'rearLED':
      return new THREE.MeshPhysicalMaterial({
        color: 0x840510,
        metalness: 0.38,
        roughness: 0.23,
        emissive: 0x7a0606,
        emissiveIntensity: name === 'rearLED' ? 1.8 : 0.37,
        clearcoat: 1,
      });
    case 'drl':
    case 'light':
      return new THREE.MeshStandardMaterial({
        color: 0xb8bec1,
        metalness: 0.59,
        roughness: 0.22,
        emissive: 0x97acbe,
        emissiveIntensity: name === 'drl' ? 2.45 : 0.22,
      });
  }
}

export class Studio {
  yaw = homeAngle;
  private readonly turntable = new THREE.Group();
  private aspect?: number;
  paint: Paint;
  private shadow?: THREE.Mesh;
  private current?: Body;
  private pending?: { key: Body; controller: AbortController; promise: Promise<void> };
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  env: THREE.WebGLRenderTarget;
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
    this.renderer.toneMappingExposure = 0.97;
    const scene = (this.scene = new THREE.Scene());
    scene.add(this.turntable);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 70);
    scene.environment = (this.env = lightField(this.renderer)).texture;
    scene.environmentIntensity = 1.13;
    function light(x: number, y: number, z: number, power: number, color = 0xffffff) {
      const l = new THREE.DirectionalLight(color, power);
      l.position.set(x, y, z);
      scene.add(l);
    }
    light(3, 5, -4, 0.63, 0xfff5ec);
    light(-2, 4, 2, 0.98, 0xf4f7ff);
    light(4, 2, 5, 0.36);
    scene.add(new THREE.HemisphereLight(0xfff9f1, 0xf1f3f6, 0.13));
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
    const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
    if (signal.aborted) {
      releaseObject(model);
      signal.throwIfAborted();
    }
    const box = new THREE.Box3().setFromObject(model, true),
      center = box.getCenter(new THREE.Vector3());
    const factor = 4.72 / (box.max.x - box.min.x);
    model.scale.multiplyScalar(factor);
    model.position.set(-center.x * factor, -box.min.y * factor, -center.z * factor);
    const paint = new THREE.MeshPhysicalMaterial();
    const originals = new Set<THREE.Material>();
    const materials = new Map<string, THREE.Material>();
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const original = child.material;
      const pane = paneFor(key, child.name, original.name);
      const name = pane ?? original.name;
      // Composite the outer glazing after the translucent headliner and cabin trim.
      if (pane) child.renderOrder = 1;
      const material = materials.get(name) || (pane ? paneMaterial(pane) : materialFor(name, paint, key));
      if (material) {
        originals.add(original);
        material.name = name;
        material.side = THREE.DoubleSide;
        materials.set(name, material);
        child.material = material;
      } else if (name === 'tread') {
        original.color.setHex(0xbdbdbd);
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
    this.orbit = measureOrbit(model);
    this.aspect = undefined;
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
    this.surface.color.set(base);
    this.surface.metalness = metal;
    this.surface.roughness = roughness;
    this.surface.clearcoat = name === 'steel' ? 0.05 : 0.68;
    this.surface.clearcoatRoughness = 0.19;
  }

  get posterAspect() {
    if (!this.orbit) throw new Error('Select a vehicle before rendering its poster');
    return this.orbit.posterAspect;
  }

  draw(w: number, h: number, density?: number) {
    if (!w || !h || !this.orbit) return;
    const { camera, renderer } = this;
    const dpr = Math.min(1700 / w, density ?? Math.min(3, Math.max(2, window.devicePixelRatio)));
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) renderer.setSize(width, height, false);
    if (this.aspect !== w / h) {
      this.aspect = w / h;
      frameOrbit(camera, this.orbit, this.aspect);
    }
    turnVehicle(this.turntable, this.yaw);
    renderer.render(this.scene, camera);
  }
}
