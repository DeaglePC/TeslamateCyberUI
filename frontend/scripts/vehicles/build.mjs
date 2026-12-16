// SPDX-License-Identifier: MIT
// No model downloads or mesh inputs. The two designs are built from scalar
// dimensions, profile curves and shared wheel and panel primitives.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { makeGLB } from './export.mjs';
import { highland } from './highland.mjs';
import { cybertruck } from './cybertruck.mjs';

export async function buildVehicles(directory, options) {
  await mkdir(directory, { recursive: true });
  const write = async (key, create, filename) => {
    const bytes = await makeGLB(key, create(), options);
    await writeFile(resolve(directory, filename), bytes);
    console.log(filename, bytes.length, 'bytes');
  };
  await write('cybertruck', cybertruck, 'cybertruck.glb');
  // highland.glb is an imported CC BY asset. The optional MIT sedan
  // must never replace it, even when the export directory is public/vehicle.
  if (options?.portable) await write('highland', highland, 'sedan-mit.glb');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portable = process.argv[2] === '--portable';
  const directory = process.argv[portable ? 3 : 2];
  if (portable && !directory) throw new Error('Pass a destination after --portable');
  await buildVehicles(directory || fileURLToPath(new URL('../../public/vehicle/', import.meta.url)), {
    portable,
  });
}
