/**
 * Lampiões do Ultra dentro do navio, só nesta prévia: brilho que segue os veios (normal e rugosidade por texel, tiradas da
 * própria arte) e a luz suspensa no ar do cômodo. Usa as mesmas luminárias, por cômodo, que o jogo já manda ao shader.
 */
import { surfaceLayer } from '/src/textures/surfaces.ts';
import { KNOBS } from './sky.js';

export const LAMPS = { ultra: { value: 1 }, room: { value: 0 } };

const is = (...names) => names.map((name) => `abs(vSurfaceLayer - ${surfaceLayer(name)}.0) < 0.5`).join(' || ');

const shine = () => /* glsl */ `
if (pvOn > 0.5 && pvLamps > 0.5) {
  int pvRoom = int((gl_FrontFacing ? vSurfaceZones.x : vSurfaceZones.y) + 0.5);
  vec2 zone = surfaceLampZones[pvRoom];
  int first = int(zone.x + 0.5);
  int last = first + int(zone.y + 0.5);
  if (pvRoom > 0 && last > first) {
    // O centro do texel: brilho e halo saem nos pixels da madeira, e não nos da tela.
    vec2 texel = vSurfaceUv * 128.0;
    vec2 gap = floor(texel) + 0.5 - texel;
    vec2 ux = dFdx(texel), uy = dFdy(texel);
    float det = ux.x * uy.y - ux.y * uy.x;
    vec2 hop = abs(det) < 1e-8 ? vec2(0.0) : vec2(gap.x * uy.y - gap.y * uy.x, ux.x * gap.y - ux.y * gap.x) / det;
    hop *= 1.0 - smoothstep(0.5, 1.0, max(length(ux), length(uy)));
    vec3 at = vShipPosition + hop.x * dFdx(vShipPosition) + hop.y * dFdy(vShipPosition);
    vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 toEye = normalize((modelViewMatrix * vec4(eye - at, 0.0)).xyz);

    // Rugosidade pela arte: o veio claro é gasto e liso; a fresta e o veio escuro, foscos.
    vec3 art = texture(surfaceColorMap, vec3(vSurfaceUv, vSurfaceLayer)).rgb;
    float worn = smoothstep(0.08, 0.5, dot(art, vec3(0.3, 0.6, 0.1)));
    bool metal = ${is('iron')};
    float rough = metal ? 0.3 : mix(0.8, 0.5, worn);
    float gloss = metal ? 0.8 : mix(0.03, 0.8, worn);
    mat3 grain = surfaceTangentFrame(-vViewPosition, normal, vSurfaceUv);
    vec2 spread = metal ? vec2(rough) : vec2(rough * 0.7, rough * 1.2);
    spread *= spread;

    float shineSum = 0.0;
    for (int i = first; i < last; i++) {
      vec4 lamp = surfaceLamps[i];
      vec3 toLamp = lamp.xyz - at;
      float d2 = dot(toLamp, toLamp);
      float fade = max(1.0 - d2 / (lamp.w * lamp.w), 0.0);
      vec3 l = normalize((modelViewMatrix * vec4(toLamp, 0.0)).xyz);
      vec3 h = normalize(l + toEye);
      float nh = max(dot(normal, h), 0.02);
      vec2 along = vec2(dot(normalize(grain[0]), h), dot(normalize(grain[1]), h)) / spread;
      float lobe = exp(-dot(along, along) / (nh * nh)) * max(dot(normal, l), 0.0);
      float fresnel = 1.0 + 3.0 * pow(1.0 - max(dot(h, toEye), 0.0), 5.0);
      shineSum += gloss / (spread.x + spread.y) * lobe * fresnel * fade * fade / (1.0 + 0.3 * d2);
    }
    // Satura aos poucos e sai em 16 degraus finos: o centro não vira uma mancha chapada.
    shineSum = 0.2 * (1.0 - exp(-shineSum / 0.2));
    shineSum = floor(shineSum * 80.0 + 0.5) / 80.0;
    totalEmissiveRadiance += surfaceLampLight * shineSum * (0.1 + 2.8 * art);
  }
  // Luz espalhada no ar do cômodo de quem olha, entre o olho e o que se vê: a integral exata de um ponto de luz ao longo
  // do olhar. Conta também sobre o que está noutro cômodo, para o halo não ser cortado num vão.
  vec2 air = surfaceLampZones[int(pvRoomOfEye + 0.5)];
  if (pvRoomOfEye > 0.5 && air.y > 0.5) {
    vec3 eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 ray = vShipPosition - eye;
    float far = length(ray);
    ray /= max(far, 1e-4);
    float haze = 0.0;
    for (int i = int(air.x + 0.5); i < int(air.x + air.y + 0.5); i++) {
      vec4 lamp = surfaceLamps[i];
      vec3 off = lamp.xyz - eye;
      float mid = dot(off, ray);
      float miss = sqrt(max(dot(off, off) - mid * mid, 0.0) + 0.05);
      haze += (atan((far - mid) / miss) + atan(mid / miss)) / miss * max(1.0 - miss / lamp.w, 0.0);
    }
    totalEmissiveRadiance += surfaceLampLight * 0.005 * min(haze, 9.0);
  }
}
`;

export function patchShip(object) {
  object.traverse(({ material }) => {
    if (!material?.userData?.surfaceUniforms?.surfaceLamps || material.userData.pvLamps || material.transparent) return;
    material.userData.pvLamps = true;
    const compile = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, { pvOn: KNOBS.on, pvLamps: LAMPS.ultra, pvRoomOfEye: LAMPS.room });
      const end = 'vec3 outgoingLight = reflectedLight';
      if (!shader.fragmentShader.includes(end)) throw new Error('O shader do navio mudou');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float pvOn;\nuniform float pvLamps;\nuniform float pvRoomOfEye;\nvoid main() {').replace(end, () => `${shine()}\n${end}`);
    };
    material.customProgramCacheKey = () => `${key}|previa-lampioes`;
    material.needsUpdate = true;
  });
}
