import type { Group, Mesh, PerspectiveCamera } from 'three';

// The camera stays fixed in the studio. Parked yaw also sets the return target.
const cameraAngle = 41;
export const homeAngle = 41;
const radians = Math.PI / 180;
// Camera distance and the bounds below use the normalized 4.72 m car.
const distance = 11.5;
const elevation = 4.5 * radians;
const sin = Math.sin(elevation);
const cos = Math.cos(elevation);

// Positive yaw moves the side facing the camera to screen right. Measure
// from pointer-down so reversing the drag retraces exactly the same arc.
export function dragYaw(start: number, dx: number, width: number) {
  return width > 0 ? (start + (235 * dx) / width) % 360 : start;
}

// Take the shorter arc even after wrapping around zero or multiple turns.
export function returnYaw(from: number, progress: number) {
  if (progress >= 1) return homeAngle;
  const delta = ((homeAngle - (from % 360) + 540) % 360) - 180;
  return from + delta * progress * progress * (3 - 2 * progress);
}

// A point at (x, y, z) travels on a horizontal circle at constant height.
// Measure the full revolution once, before adding the mesh to the turntable.
export function measureOrbit(model: Group, height: number) {
  model.updateMatrixWorld(true);
  const point = model.position.clone();
  // Aim below the midpoint to leave space for the reflection and nearer wheel.
  const center = height * 0.37;
  let halfWidth = 0,
    halfHeight = 0;
  model.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      const r = Math.hypot(point.x, point.z);
      const y = point.y - center;
      const depth = distance - y * sin;
      // The tangent to the projected circle gives peak width. Height is
      // monotonic in depth, so its extrema are at the near and far ends.
      const span = r * cos;
      const width = r / Math.sqrt(depth * depth - span * span);
      const near = (y * cos - r * sin) / (depth - span);
      const far = (y * cos + r * sin) / (depth + span);
      halfWidth = Math.max(halfWidth, width / 0.925);
      halfHeight = Math.max(halfHeight, Math.abs(near) / 0.87, Math.abs(far) / 0.9);
    }
  });
  return { center, halfWidth, halfHeight, posterAspect: halfWidth / halfHeight };
}

// Both the poster and the live canvas contain the same projection. A resize
// changes the buffer resolution without moving the camera.
export function frameOrbit(
  camera: PerspectiveCamera,
  bounds: ReturnType<typeof measureOrbit>,
  aspect: number
) {
  const { center, halfWidth, halfHeight } = bounds;
  const height = Math.max(halfHeight, halfWidth / aspect);
  camera.aspect = aspect;
  camera.fov = (2 * Math.atan(height)) / radians;
  const azimuth = cameraAngle * radians;
  camera.position.set(
    distance * Math.sin(azimuth) * cos,
    center + distance * sin,
    -distance * Math.cos(azimuth) * cos
  );
  camera.lookAt(0, center, 0);
  camera.updateProjectionMatrix();
}

export function turnVehicle(turntable: Group, angle: number) {
  turntable.rotation.y = (angle - cameraAngle) * radians;
}
