import { expect, test } from '@playwright/test';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { dragYaw, frameOrbit, homeAngle, measureOrbit, returnYaw, turnVehicle } from '../src/vehicle/orbit';

test('idle return follows the shortest arc across zero and ends exactly at the parked pose', () => {
  expect(homeAngle).toBe(41);
  for (const offset of [-720, -360, 0, 360, 720]) {
    const from = offset - 5;
    expect(returnYaw(from, 0)).toBe(from);
    expect(returnYaw(from, 0.5)).toBe(offset + 18);
    expect(returnYaw(offset + 79, 0.5)).toBe(offset + 60);
    expect(returnYaw(from, 1.01)).toBe(homeAngle);
  }
});

test('a point on the near side follows the finger in screen space, even across a full turn', () => {
  const turntable = new Group();
  const camera = new PerspectiveCamera(15, 1, 0.1, 70);
  frameOrbit(camera, { center: 0, halfWidth: 0.3, halfHeight: 0.1, posterAspect: 3 }, 2);
  camera.updateMatrixWorld();
  const near = camera.position.clone().setY(0).normalize();
  for (const start of [homeAngle, 0, 90, 180, 359, -359]) {
    turnVehicle(turntable, start);
    const grip = turntable.worldToLocal(near.clone());
    const screenX = (dx: number) => {
      turnVehicle(turntable, dragYaw(start, dx, 320));
      return turntable.localToWorld(grip.clone()).project(camera).x;
    };
    const center = screenX(0);
    expect(screenX(24)).toBeGreaterThan(center);
    expect(screenX(-24)).toBeLessThan(center);
    expect(screenX(0)).toBeCloseTo(center);
  }
});

test('an asymmetric vehicle rotates about a fixed point at a fixed scale without clipping', () => {
  const model = new Group();
  const base = new Mesh(new BoxGeometry(4.72, 0.9, 1.94));
  base.position.y = 0.45;
  const roof = new Mesh(new BoxGeometry(2.4, 0.6, 1.6));
  roof.position.set(-0.45, 1.2, 0);
  model.add(base, roof);
  const bounds = measureOrbit(model, 1.5);
  const camera = new PerspectiveCamera(15, 1, 0.1, 70);
  const point = new Vector3();
  const pivot = new Vector3(0, bounds.center, 0);
  const vertices: Vector3[] = [];
  for (const part of [base, roof]) {
    const positions = part.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++)
      vertices.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld));
  }
  const turntable = new Group();
  const shadow = new Group();
  turntable.add(model, shadow);
  for (const aspect of [0.8, 1.18, bounds.posterAspect, 2.25, 3.8]) {
    frameOrbit(camera, bounds, aspect);
    camera.updateMatrixWorld();
    const cameraPose = camera.matrixWorld.clone();
    const projection = camera.projectionMatrix.clone();
    let drift = 0,
      maxX = 0,
      maxY = 0;
    for (let yaw = -180; yaw < 180; yaw += 5) {
      turnVehicle(turntable, yaw);
      turntable.updateMatrixWorld();
      expect(model.matrixWorld.equals(shadow.matrixWorld)).toBe(true);
      point.copy(pivot).applyMatrix4(turntable.matrixWorld).project(camera);
      drift = Math.max(drift, Math.hypot(point.x, point.y));
      for (const v of vertices) {
        point.copy(v).applyMatrix4(turntable.matrixWorld);
        drift = Math.max(drift, Math.abs(point.y - v.y), Math.abs(point.length() - v.length()));
        point.project(camera);
        maxX = Math.max(maxX, Math.abs(point.x));
        maxY = Math.max(maxY, Math.abs(point.y));
      }
    }
    expect(camera.matrixWorld.equals(cameraPose)).toBe(true);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
    expect(drift).toBeLessThan(1e-10);
    expect(maxX).toBeLessThan(0.93);
    expect(maxY).toBeLessThan(0.91);
  }
});

test('the parked camera gives the nearer wheel a larger projected diameter', () => {
  const turntable = new Group();
  const camera = new PerspectiveCamera();
  frameOrbit(camera, { center: 0.52, halfWidth: 0.24, halfHeight: 0.1, posterAspect: 2.4 }, 2.4);
  camera.updateMatrixWorld();
  function wheel(x: number) {
    const project = (y: number) => turntable.localToWorld(new Vector3(x, y, -0.88)).project(camera);
    return project(0.69).y - project(0).y;
  }
  turnVehicle(turntable, homeAngle);
  const ratio = wheel(1.45) / wheel(-1.45);
  expect(ratio).toBeGreaterThan(1.15);
  expect(ratio).toBeLessThan(1.26);
  turnVehicle(turntable, 0);
  expect(wheel(1.45)).toBeCloseTo(wheel(-1.45), 6);
});
