// Use the same self-contained project mesh in the file:// design preview.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const vehicle = name => new URL('../../../frontend/public/vehicle/' + name, import.meta.url);
const asset = name => new URL('../assets/' + name, import.meta.url);
if (fs.existsSync(vehicle('highland.glb'))) {
  const bytes = fs.readFileSync(vehicle('highland.glb'));
  if (createHash('sha256').update(bytes).digest('hex') !== '9df5abc3477f9f8265e2f61a3ec4e4585f1ca0d204aeb97c635377f11f2c5ff8') {
    throw new Error('Unexpected Model 3 mesh. Check its material order and credits before bundling.');
  }
  const header='/* 2024 Tesla Model 3 by RBLXSupercars / brandonleong28, CC BY 4.0. See assets/CREDITS.md. */\n';
  fs.writeFileSync(asset('highland.js'), header+'window.CyberMesh="'+bytes.toString('base64')+'";\n');
} else if (!fs.existsSync(asset('highland.js')) || !fs.existsSync(asset('CREDITS.md'))) {
  throw new Error('Missing the bundled Model 3 or its attribution.');
}

const local=f=>fileURLToPath(new URL(f,import.meta.url));
await build({
  entryPoints:[local('studio.mjs')],outfile:local('../assets/studio.js'),bundle:true,minify:true,
  format:'iife',target:['safari16','chrome105'],legalComments:'none',
  banner:{js:'/* CyberUI. Three.js and meshoptimizer, MIT. See assets/CREDITS.md. Source: source/studio.mjs */'}
});
