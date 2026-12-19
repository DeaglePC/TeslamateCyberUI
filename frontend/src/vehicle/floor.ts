import { PlaneGeometry, ShaderMaterial } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// The faint reflection is seen only below the tyres. Use a low resolution
// mirror without MSAA for a soft finish, even when the car is supersampled.
export function studioFloor() {
  const floor = new Reflector(new PlaneGeometry(10, 10), {
    textureWidth: 512,
    textureHeight: 224,
    multisample: 0,
    shader: {
      name: 'Studio floor',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 reflection;
        varying vec2 floorPoint;
        void main() {
          reflection = textureMatrix * vec4(position, 1.0);
          floorPoint = (modelViewMatrix * vec4(position, 0.0)).xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        varying vec4 reflection;
        varying vec2 floorPoint;
        void main() {
          vec2 uv = reflection.xy / reflection.w;
          vec2 texel = vec2(1.0) / vec2(textureSize(tDiffuse, 0));
          vec2 blur = texel * vec2(0.9, 1.25);
          vec4 car = 0.36 * texture2D(tDiffuse, uv)
            + 0.16 * (texture2D(tDiffuse, uv + blur) + texture2D(tDiffuse, uv - blur)
                    + texture2D(tDiffuse, uv + vec2(blur.x, -blur.y))
                    + texture2D(tDiffuse, uv + vec2(-blur.x, blur.y)));
          vec2 p = (floorPoint - vec2(-0.54, 1.0)) / vec2(3.25, 2.1);
          float light = 1.0 - smoothstep(0.0, 1.25, dot(p, p));
          float fade = smoothstep(0.0, 0.18, uv.y) * smoothstep(0.0, 0.115, min(uv.x, 1.0 - uv.x));
          vec3 reflected = mix(vec3(0.66, 0.68, 0.73), car.rgb, car.a * 0.98);
          gl_FragColor = vec4(reflected, fade * light * (0.32 + 0.11 * car.a));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  });
  const material = floor.material as ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -2;
  return floor;
}
