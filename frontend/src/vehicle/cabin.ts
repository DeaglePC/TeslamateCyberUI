import * as THREE from 'three';
import type { Body } from './model';

const panes = {
  windshield: 0.54,
  sideWindow: 0.56,
  rearWindow: 0.68,
  sunroof: 0.8,
};
type Pane = keyof typeof panes;

export function hasCabinFinish(body: Body) {
  return body !== 'highland' && body !== 'model3' && body !== 'roadster';
}

// Several exports reuse a material across the windshield, roof and rear
// quarter glass. Use a separate instance per tint, shared across the car.
export function paneFor(body: Body, part: string, material: string): Pane | undefined {
  if (!hasCabinFinish(body)) return;
  if (material === 'roof' || (body === 'modely' && material === 'smoke')) return 'sunroof';
  if (material === 'window') return 'sideWindow';
  if (material === 'tinted') {
    return /^(?:Windows_Top|Door_Top|Fade_)/i.test(part) ? 'sunroof' : 'rearWindow';
  }
  if (material !== 'glass') return;
  // On the long-wheelbase Y the small rear light lenses also use clear glass.
  if (body === 'modelyl' && /^(?:Trunk_Cover|Static_Exterior)/.test(part)) return;
  if (/^(?:Windows_Top|Fade_|Window_Front)/i.test(part) || body === 'cybertruck') return 'windshield';
  if (/^Windows?_(?:Rear|[LR]R)/i.test(part)) return 'rearWindow';
  return 'sideWindow';
}

export function paneMaterial(role: Pane) {
  const top = role === 'sunroof';
  return new THREE.MeshPhysicalMaterial({
    color: top ? 0x202833 : 0x1d2731,
    transparent: true,
    depthWrite: false,
    opacity: panes[role],
    roughness: top ? 0.21 : 0.165,
    metalness: 0.16,
    envMapIntensity: top ? 0.97 : 0.93,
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
    material.envMapIntensity = 0.86;
  } else if (name === 'Interior') {
    if (body === 'modelx' && map) material.color.setHex(0x373b40).multiplyScalar(1 / darkLeather);
    else material.color.setHex(0xaaaaaa);
  }
}
