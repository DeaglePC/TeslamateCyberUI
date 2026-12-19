import * as THREE from 'three';
import type { Body } from './model';

const panes = {
  windshield: { opacity: 0.35, color: 0x373b43, specularIntensity: 0.68 },
  sideWindow: { opacity: 0.46, color: 0x1c1f24, specularIntensity: 0.32 },
  combinedWindow: { opacity: 0.58, color: 0x292a30, specularIntensity: 0.5 },
  rearWindow: { opacity: 0.68, color: 0x1c1f24, specularIntensity: 0.32 },
  sunroof: { opacity: 0.87, color: 0x1c1f24, specularIntensity: 0.68 },
};
type Pane = keyof typeof panes;
// The 2025 community mesh carries the window tint gradient in COLOR_0.
const shadedPanes: Partial<Record<Pane, (typeof panes)[Pane]>> = {
  windshield: { opacity: 0.412, color: 0x77777b, specularIntensity: 0.41 },
  sideWindow: { opacity: 0.65, color: 0x54545a, specularIntensity: 0.25 },
  rearWindow: { opacity: 0.779, color: 0x54545a, specularIntensity: 0.25 },
};

export function hasCabinFinish(body: Body) {
  return body !== 'highland' && body !== 'model3' && body !== 'roadster';
}

// Several exports reuse a material across the windshield, roof and rear
// quarter glass. Use a separate instance per tint, shared across the car.
export function paneFor(body: Body, part: string, material: string): Pane | undefined {
  if (!hasCabinFinish(body)) return;
  if (material === 'windshield') return 'windshield';
  if (material === 'roof' || (body === 'modely' && material === 'smoke')) return 'sunroof';
  if (material === 'window') return 'sideWindow';
  if (material === 'tinted') {
    // The community Y L combines the front, side and rear glazing.
    if (body === 'modelyl' && /^modelyl(_|$)/.test(part)) return 'combinedWindow';
    return /^(?:Windows_Top|Door_Top|Fade_)/i.test(part) ? 'sunroof' : 'rearWindow';
  }
  if (material !== 'glass') return;
  // On the long-wheelbase Y the small rear light lenses also use clear glass.
  if (body === 'modelyl' && /^(?:Trunk_Cover|Static_Exterior)/.test(part)) return;
  if (/^(?:Windows_Top|Fade_|Window_Front)/i.test(part) || body === 'cybertruck') return 'windshield';
  if (/^Windows?_(?:Rear|[LR]R)/i.test(part)) return 'rearWindow';
  return 'sideWindow';
}

export function paneMaterial(role: Pane, shaded = false) {
  const tint = shaded ? shadedPanes[role] : undefined;
  return new THREE.MeshPhysicalMaterial({
    ...(tint ?? panes[role]),
    vertexColors: !!tint,
    transparent: true,
    depthWrite: false,
    roughness: role === 'sunroof' ? 0.23 : 0.22,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
}

// The app's seat maps already contain dark leather. Normalize their base
// shade in linear space, retaining the texture, seams and ambient occlusion.
const darkLeather = new THREE.Color(0x1d1d1d).r;
const wovenLeather = new THREE.Color(0x484848).r;
export function finishCabin(body: Body, material: THREE.MeshStandardMaterial) {
  if (!hasCabinFinish(body)) return;
  const { name, map } = material;
  const seats = /^(Seats|Seats_Grey|InteriorSeats)$/.test(name) || (body === 'models' && name === 'Interior');
  const trim = /^(Leather|Leather_uv0|Cloth_Grey|Plastic_Black_Seats|Seats_Black|Plastic_Dark_Grey)$/.test(
    name
  );
  if (seats || trim) {
    const base = !map ? 1 : name === 'Seats' ? wovenLeather : darkLeather;
    material.color.setHex(seats ? 0x767471 : 0x414448).multiplyScalar(1 / base);
    material.metalness = 0;
    material.roughness = seats ? 0.76 : 0.72;
    material.aoMapIntensity = 0.85;
  } else if (name === 'Interior') {
    if (body === 'modelx' && map) material.color.setHex(0x373b40).multiplyScalar(1 / darkLeather);
    else material.color.setHex(0xaaaaaa);
  }
}
