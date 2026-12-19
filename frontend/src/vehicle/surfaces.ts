import { BufferAttribute, MathUtils, Matrix3, Mesh, Vector3 } from 'three';
import type { Body } from './model';

const { smoothstep, lerp } = MathUtils;
const band = (d: number) => Math.exp(-d * d);

// Decimation of the community meshes left ripples in the broad door and
// bumper surfaces. Use their common cross section, offset for each body.
// We only blend normals on the outer panels, preserving seams and wheel arches.
type Profile = { door: number; lip: number; shoulder: number; lightBar?: boolean };
const profiles: Partial<Record<Body, Profile>> = {
  model3: { door: 0.085, lip: -0.062, shoulder: 0.78 },
  models: { door: 0.085, lip: -0.062, shoulder: 0.78 },
  modely: { door: -0.066, lip: 0.04, shoulder: 0.91 },
  modelx: { door: -0.066, lip: 0.04, shoulder: 0.91 },
  modelyl: { door: 0, lip: 0, shoulder: 0.91, lightBar: true },
};

function smoothPanel(normal: Vector3, { x, y, z }: Vector3, profile: Profile) {
  const lateral = Math.abs(z);
  // The Y L has a flatter fascia right up to the light bar, and
  // the upper crease sits by the door handles rather than mid-panel.
  const { lightBar } = profile;
  const door =
    smoothstep(lateral, 0.68, 0.81) *
    (1 - smoothstep(Math.abs(normal.x), 0.17, 0.4)) *
    (1 - smoothstep(Math.abs(normal.y), 0.37, 0.68)) *
    (1 - smoothstep(Math.abs(x), 0.83, 1.77)) *
    (1 - smoothstep(y, profile.shoulder, profile.shoulder + 0.12)) *
    smoothstep(y, 0.22, 0.37);
  const nose =
    smoothstep(x, 1.82, 2.11) *
    (1 - smoothstep(y, lightBar ? 0.64 : 0.52, 0.72)) *
    smoothstep(y, 0.19, 0.33) *
    (lightBar ? smoothstep(normal.x, 0.25, 0.61) : smoothstep(normal.x, 0.34, 0.77));
  const corner =
    smoothstep(x, 1.7, 1.94) *
    smoothstep(lateral, 0.4, 0.73) *
    (1 - (lightBar ? smoothstep(y, 0.64, 0.73) : smoothstep(y, 0.51, 0.76))) *
    smoothstep(y, 0.3, 0.38) *
    smoothstep(Math.sign(z) * normal.z, 0.23, 0.75);
  const bumper = Math.max(nose, corner * (lightBar ? 0.86 : 0.7));
  if (!door && !bumper) return false;

  if (door) {
    const h = y + 0.036 * x + profile.door;
    const slope =
      -0.24 +
      0.17 * smoothstep(h, 0.24, 0.54) +
      (lightBar ? 0.272 : 0.322) * band((h - 0.429) / 0.07) +
      0.071 * smoothstep(h, 0.51, 0.75) +
      0.39 * (lightBar ? smoothstep(h, 0.833, 0.964) : smoothstep(h, 0.688, 0.946)) +
      0.21 * smoothstep(h, 0.88, 1.1);
    const weight = door * (lightBar ? 0.945 : 0.89);
    normal.y = lerp(normal.y, slope, weight);
    normal.x = lerp(normal.x, -x * 0.021, weight);
  }
  if (bumper) {
    const h = y - profile.lip - 0.017 * lateral;
    const lip = 0.395 * band((h - 0.384) / 0.066) * (1 - smoothstep(lateral, 0.5, 0.93));
    const slope =
      -0.126 + 0.1 * smoothstep(h, 0.4, 0.6) + lip + (lightBar ? -0.01 : 0.2) * smoothstep(h, 0.5, 0.7);
    normal.y = lerp(normal.y, slope, bumper * 0.89);
    normal.z = lerp(normal.z, z * (0.61 + 0.55 * smoothstep(lateral, 0.57, 0.92)), bumper * 0.89);
    normal.x = Math.sqrt(Math.max(0.01, 1 - normal.z ** 2 - normal.y ** 2));
  } else {
    normal.z = Math.sign(z) * Math.sqrt(Math.max(0.01, 1 - normal.x ** 2 - normal.y ** 2));
  }
  return true;
}

// Bake the floor's occlusion on the sills once. Reuse it for every paint and yaw.
export function shadeBody(mesh: Mesh, body?: Body) {
  const profile = body && profiles[body];
  const { geometry, matrixWorld } = mesh;
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const occlusion = body === 'juniper' ? geometry.getAttribute('color') : undefined;
  const colors = new Uint8Array(positions.count * 3);
  const world = new Matrix3().getNormalMatrix(matrixWorld),
    local = world.clone().invert();
  const p = new Vector3(),
    n = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i).applyMatrix4(matrixWorld);
    const shade = Math.round(255 * (0.3 + 0.7 * smoothstep(p.y, 0.09, 0.63)));
    colors.fill(occlusion ? Math.round(shade * occlusion.getX(i)) : shade, i * 3, i * 3 + 3);
    if (profile && normals) {
      n.fromBufferAttribute(normals, i).applyNormalMatrix(world);
      if (smoothPanel(n, p, profile)) {
        n.applyNormalMatrix(local);
        normals.setXYZ(i, n.x, n.y, n.z);
      }
    }
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3, true));
}
