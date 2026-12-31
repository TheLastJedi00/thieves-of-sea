import type { MeshLambertMaterial, Texture } from 'three';
import { createSurfaceMaterial, dither, inject, LAMP_LIGHT } from './surface-material';

const VARYING = 'varying vec4 vCrowd;';

/** A luz da luminária mais perto, já somada na CPU: a do cômodo e do navio de cada um. Num cômodo, o sol não entra. */
const FRAGMENT_LAMP = /* glsl */ `
{
  float lamp = length(vCrowd.xyz);
  if (lamp > 0.0) {
    float facing = max(mix(dot(normal, (viewMatrix * vec4(vCrowd.xyz / lamp, 0.0)).xyz), 1.0, 0.25), 0.0);
    reflectedLight.indirectDiffuse += surfaceLampLight * lamp * facing * BRDF_Lambert(diffuseColor.rgb);
  }
}
`;
const FRAGMENT_SUN = 'reflectedLight.directDiffuse *= smoothstep(0.05, 0.3, vSurfaceAo.x);';

/** Gente: cada peça traz a sua luz de luminária e o quanto aparece (`PartPoses.shine`). */
export const createCrowdMaterial = (poses: Texture): MeshLambertMaterial =>
  createSurfaceMaterial({
    poses,
    extra: {
      name: 'crowd',
      uniforms: { surfaceLampLight: { value: LAMP_LIGHT } },
      apply: (shader) => {
        shader.vertexShader = inject(shader.vertexShader, 'common', VARYING, 'after');
        shader.vertexShader = inject(shader.vertexShader, 'begin_vertex', 'vCrowd = poseTexel(4);', 'after');
        shader.fragmentShader = inject(shader.fragmentShader, 'common', `${VARYING}\nuniform vec3 surfaceLampLight;`, 'after');
        shader.fragmentShader = inject(shader.fragmentShader, 'clipping_planes_fragment', dither('0.0', 'vCrowd.w'), 'after');
        shader.fragmentShader = inject(shader.fragmentShader, 'aomap_fragment', FRAGMENT_SUN + FRAGMENT_LAMP, 'after');
      },
    },
  });
