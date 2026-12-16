import type { Group, Mesh, OrthographicCamera } from 'three';

// Keep the lighting and fixed camera independent of the parked pose.
const cameraAngle = 41;
export const homeAngle = 37;
const radians = Math.PI / 180;
const elevation = 9 * radians;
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
export function measureOrbit(model: Group) {
  model.updateMatrixWorld(true);
  const point = model.position.clone();
  let radius = 0,
    top = -Infinity,
    bottom = Infinity;
  model.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      const r = Math.hypot(point.x, point.z);
      radius = Math.max(radius, r);
      top = Math.max(top, point.y * cos + r * sin);
      bottom = Math.min(bottom, point.y * cos - r * sin);
    }
  });
  const center = (top + bottom) / (2 * cos);
  const halfWidth = radius / 0.925;
  const halfHeight = (top - bottom) / (2 * 0.9);
  return { center, halfWidth, halfHeight, posterAspect: halfWidth / halfHeight };
}

// Reframe only for a different vehicle or viewport. The camera, lighting and
// environment stay fixed in the studio as the car turns underneath them.
export function frameOrbit(
  camera: OrthographicCamera,
  bounds: ReturnType<typeof measureOrbit>,
  aspect: number
) {
  const { center, halfWidth, halfHeight } = bounds;
  const height = Math.max(halfHeight, halfWidth / aspect);
  camera.left = -height * aspect;
  camera.right = height * aspect;
  camera.top = height;
  camera.bottom = -height;
  const azimuth = cameraAngle * radians;
  camera.position.set(10 * Math.sin(azimuth) * cos, center + 10 * sin, -10 * Math.cos(azimuth) * cos);
  camera.lookAt(0, center, 0);
  camera.updateProjectionMatrix();
}

export function turnVehicle(turntable: Group, angle: number) {
  turntable.rotation.y = (angle - cameraAngle) * radians;
}
