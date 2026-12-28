import { CustomToneMapping, ShaderChunk, type ToneMapping } from 'three';

/** Luz a partir da qual a cor é comprimida: abaixo dela, a paleta sai como foi pintada. */
const KNEE = 0.76;

const PLACEHOLDER = 'vec3 CustomToneMapping( vec3 color ) { return color; }';

/**
 * Curva que só comprime os brilhos e os leva ao branco. É a do `NeutralToneMapping` sem a
 * subtração que ele faz nos tons escuros: ela satura a madeira e apaga os interiores e a noite.
 */
const CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < ${KNEE} ) return color;
  const float room = 1.0 - ${KNEE};
  float compressed = 1.0 - room * room / ( peak + room - ${KNEE} );
  color *= compressed / peak;
  return mix( vec3( compressed ), color, 1.0 / ( 0.15 * ( peak - compressed ) + 1.0 ) );
}
`;

/** Instala a curva no Three.js e devolve o modo a usar no renderer. Chamar antes do primeiro render. */
export function installToneMapping(): ToneMapping {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes(PLACEHOLDER)) ShaderChunk.tonemapping_pars_fragment = chunk.replace(PLACEHOLDER, CURVE);
  else if (!chunk.includes(CURVE)) throw new Error('O Three.js mudou o CustomToneMapping');
  return CustomToneMapping;
}
