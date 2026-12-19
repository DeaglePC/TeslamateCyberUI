import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { Body } from '../src/vehicle/model';
import { paneFor, paneMaterial, finishCabin } from '../src/vehicle/cabin';

test('front, side, rear and roof glazing keep different tints and reveal the cabin', () => {
  const roles = [
    paneFor('juniper', 'Fade_5', 'glass'),
    paneFor('modely', 'Window_LF', 'glass'),
    paneFor('modelyl', 'modelyl_5', 'tinted'),
    paneFor('modelx', 'Window_LR', 'tinted'),
    paneFor('models', 'Windows_Top_2', 'tinted'),
  ];
  expect(roles).toEqual(['windshield', 'sideWindow', 'combinedWindow', 'rearWindow', 'sunroof']);
  let previous = 0;
  for (const role of roles) {
    const pane = paneMaterial(role!);
    expect(pane.transparent).toBe(true);
    expect(pane.depthWrite).toBe(false);
    expect(pane.opacity).toBeGreaterThan(previous);
    expect(pane.opacity).toBeLessThan(1);
    previous = pane.opacity;
    pane.dispose();
  }
  expect(paneFor('modelyl', 'Trunk_Cover_7', 'glass')).toBeUndefined();
  expect(paneFor('modelx', 'Lights_Glass_Front', 'lens')).toBeUndefined();
  for (const body of ['highland', 'model3', 'roadster'] as const) {
    expect(paneFor(body, 'Window_LF', 'glass')).toBeUndefined();
  }
});

test('surface correction keeps seat texture and shadows, and does not compound on a shared material', () => {
  const seat = new THREE.MeshStandardMaterial({
    color: 0x0b0b0b,
    map: new THREE.Texture(),
    aoMap: new THREE.Texture(),
  });
  seat.name = 'Seats';
  const map = seat.map,
    ao = seat.aoMap;
  finishCabin('modelyl', seat);
  const lit = seat.color.clone();
  expect(lit.clone().multiply(new THREE.Color(0x484848)).getHex()).toBe(0x767471);
  finishCabin('modelyl', seat);
  expect(seat.color.equals(lit)).toBe(true);
  expect(seat.map).toBe(map);
  expect(seat.aoMap).toBe(ao);
  map?.dispose();
  ao?.dispose();
  seat.dispose();
});

test('the selected vehicle meshes contain windows and seats in their active scene', () => {
  const dir = process.env.CYBERUI_TEST_PERSONAL === '1' ? 'build/personal/vehicle' : 'dist/vehicle';
  const bodies: Body[] = ['models', 'modelx', 'modely', 'juniper', 'modelyl', 'semi', 'cybertruck'];
  for (const body of bodies) {
    const bytes = readFileSync(`${dir}/${body}.glb`);
    const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    const glazing = new Set<string>();
    let seats = 0;
    const visit = (i: number) => {
      const node = data.nodes[i];
      for (const part of data.meshes[node.mesh]?.primitives ?? []) {
        const name = data.materials[part.material].name;
        const pane = paneFor(body, node.name || '', name);
        if (pane) glazing.add(pane);
        if (
          ['interior', 'seats', 'InteriorSeats', 'Seats', 'Seats_Grey'].includes(name) ||
          (name === 'Interior' && /seat/i.test(node.name))
        )
          seats++;
      }
      node.children?.forEach(visit);
    };
    data.scenes[data.scene ?? 0].nodes.forEach(visit);
    expect(glazing.size, body).toBeGreaterThan(0);
    const combined = dir === 'dist/vehicle' && body === 'modelyl';
    if (dir === 'dist/vehicle' && body === 'juniper')
      expect(glazing).toEqual(new Set(['windshield', 'sideWindow', 'rearWindow', 'sunroof']));
    expect(glazing.has('combinedWindow'), body).toBe(combined);
    expect(seats, body).toBeGreaterThan(0);
  }
});
