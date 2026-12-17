import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

// These wheel textures already have different dark base colors. Normalize in
// linear space, retaining the spokes, lettering and ambient occlusion.
const alloyBase: Record<string, number> = {
  Cyberstream: 0x131313,
  Arachnid21: 0x181818,
  Wheels: 0x2f2f2f,
  Semi_Front_Wheel: 0x2f2f2f,
};

function finishWheel(material: MeshStandardMaterial, tire: boolean) {
  if (material.map) {
    const base = tire ? 0x161616 : (alloyBase[material.name] ?? 0x303030);
    material.color.setHex(tire ? 0x1a1b1e : 0x3b3c40).multiplyScalar(1 / new Color(base).r);
    material.aoMapIntensity = tire ? 0.34 : 0.81;
    if (tire) material.emissive.setHex(0x080809);
  } else {
    material.color.setHex(tire ? 0x16171a : 0x303237);
  }
  material.side = DoubleSide;
  material.metalness = tire ? 0.03 : 0.67;
  material.roughness = tire ? 0.68 : material.roughnessMap ? 1 : 0.32;
}

// The local importer assigns generic slots but keeps the source materials
// and UVs in the GLB. Use the embedded maps when that wheel is recognized.
export function wheelMaps(parser: GLTFParser): GLTFLoaderPlugin {
  const materials: { name: string }[] = parser.json.materials;
  return {
    name: 'VehicleWheelMaps',
    loadMaterial(index) {
      const name = materials[index].name;
      const tire = name === 'tire';
      if (!tire && name !== 'alloy') return null;
      const match = tire
        ? /^(?:Tires?|Conti|Semi_Tires_F)$/
        : /^(?:GeminiDark|Wheels|Cyberstream|Arachnid21|Semi_Front_Wheel)$/;
      const original = materials.findIndex((entry) => match.test(entry.name));
      if (original < 0) return null;
      return parser.loadMaterial(original).then((material) => {
        if (material instanceof MeshStandardMaterial) finishWheel(material, tire);
        return material;
      });
    },
  };
}
