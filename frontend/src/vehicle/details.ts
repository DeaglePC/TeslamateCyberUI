import * as THREE from 'three';
import type { Body } from './model';

// Several community meshes share one material between unrelated parts. Work in
// the studio's 4.72 m frame (+X forward) so the GLB itself stays untouched.
const highlandParts = new Map<string, [string, string]>([
  ['window', ['glass', 'lens']],
  ['light', ['seats', 'light']],
  ['amber', ['amber', 'drl']],
  ['chrome', ['chrome', 'drl']],
  ['roof', ['roof', 'windshield']],
]);

function isAccent(name: string, { x, y, z }: THREE.Vector3) {
  // The community Y L uses the same material on its running lights and low beams.
  if (name === 'drl') return y < 0.55;
  // The front edge of the roof follows the curved top of the windshield.
  if (name === 'roof') return x > 0.23 - 0.18 * z * z;
  // Follow the lower and outer edges of each lamp, leaving the badge and
  // projector housing unlit. "window" includes the rear light covers too.
  if (name === 'chrome') return x > 1.6 && Math.abs(z) > 0.4 && (y < 0.63 || Math.abs(z) > 0.812);
  return x > 1.6 || (name === 'window' && x < -1.6);
}

export function separateDetails(mesh: THREE.Mesh, key: Body, name: string) {
  let pair = key === 'highland' ? highlandParts.get(name) : undefined;
  if (key === 'modelyl' && name === 'drl') pair = ['drl', 'smoke'];
  const { geometry } = mesh;
  const index = geometry.index;
  if (!pair || !index) return;

  const main: number[] = [],
    accents: number[] = [];
  const positions = geometry.getAttribute('position');
  const center = new THREE.Vector3(),
    corner = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    center
      .fromBufferAttribute(positions, a)
      .add(corner.fromBufferAttribute(positions, b))
      .add(corner.fromBufferAttribute(positions, c))
      .multiplyScalar(1 / 3)
      .applyMatrix4(mesh.matrixWorld);
    (isAccent(name, center) ? accents : main).push(a, b, c);
  }
  if (!main.length || !accents.length) return;
  geometry.setIndex(main.concat(accents));
  geometry.clearGroups();
  geometry.addGroup(0, main.length, 0);
  geometry.addGroup(main.length, accents.length, 1);
  return pair;
}

export function addHighlandGlow(model: THREE.Group) {
  // Attach after measuring the original car. The halo should not change framing.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,.72)');
  glow.addColorStop(0.24, 'rgba(255,255,255,.43)');
  glow.addColorStop(0.53, 'rgba(255,255,255,.15)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);

  // Bloom only onto existing pixels. Preserve alpha so no glow floats outside
  // the body when the viewer looks across the lamps or turns to the rear.
  const material = new THREE.MeshBasicMaterial({
    color: 0xe8f1ff,
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.CustomBlending,
    premultipliedAlpha: true,
    blendSrc: THREE.DstAlphaFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  for (const side of [-1, 1]) {
    const light = new THREE.Mesh(new THREE.PlaneGeometry(0.73, 0.255), material);
    light.rotation.y = Math.PI / 2 - side * 0.76;
    light.rotateX(-0.32);
    light.position.set(2.115, 0.625, side * 0.767);
    light.renderOrder = 2;
    model.attach(light);
  }
}
