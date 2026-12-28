import { Color, Vector3, Vector4 } from 'three';

/**
 * Valores da atmosfera para os shaders: um objeto só, dividido por todos os materiais da cena e
 * pelo céu, e atualizado por `Lighting`.
 */
export const ATMOSPHERE_UNIFORMS = {
  atmosphereZenith: { value: new Color() },
  atmosphereHorizon: { value: new Color() },
  /** Brilho em volta do astro, já com a força. */
  atmosphereGlow: { value: new Color() },
  /** Do mundo para o astro. */
  atmosphereSun: { value: new Vector3(0, 1, 0) },
  /** Cor da luz direta, já com a intensidade. */
  atmosphereSunLight: { value: new Color() },
  /** Quanto do astro está visível: apaga os brilhos com o céu encoberto. */
  atmosphereSunClear: { value: 1 },
  /** Luz média da cena, para o que não tem normal (cabos e jatos). */
  atmosphereFlatLight: { value: new Color(1, 1, 1) },
  /** Brilho das vidraças da lanterna de popa. */
  atmosphereLantern: { value: 0 },
  /** Densidade, altura, início e fim da névoa (ver `fogAt`, em `src/atmosphere`). */
  atmosphereFog: { value: new Vector4(0, 1, 1e4, 1e5) },
  /** Altura da câmera no mundo. */
  atmosphereEye: { value: 0 },
  /** 0 nos renders auxiliares da água, que recebem a névoa só no quadro final. */
  atmosphereAmount: { value: 1 },
};

/** Cor do céu e da névoa. A mesma função nos dois faz o mar sumir no horizonte sem linha. */
export const ATMOSPHERE_GLSL = /* glsl */ `
uniform vec3 atmosphereZenith;
uniform vec3 atmosphereHorizon;
uniform vec3 atmosphereGlow;
uniform vec3 atmosphereSun;
uniform vec3 atmosphereSunLight;
uniform float atmosphereSunClear;
uniform vec3 atmosphereFlatLight;
uniform float atmosphereLantern;
uniform vec4 atmosphereFog;
uniform float atmosphereEye;
uniform float atmosphereAmount;

/** Céu na direção \`dir\` (unitária), sem disco nem estrelas. Abaixo do horizonte, segue a cor dele. */
vec3 atmosphereSky(vec3 dir) {
  vec3 color = mix(atmosphereHorizon, atmosphereZenith, 1.0 - exp(-4.0 * max(dir.y, 0.0)));
  float facing = max(dot(dir, atmosphereSun), 0.0);
  return color + atmosphereGlow * (0.35 * pow(facing, 6.0) + 0.65 * pow(facing, 40.0));
}

/** Quanto a névoa encobre um ponto a \`ray\` da câmera; a mesma conta de \`fogAt\`. */
float atmosphereVeil(vec3 ray) {
  float distance = length(ray);
  float low = max(atmosphereEye, 0.0) / atmosphereFog.y;
  float high = max(atmosphereEye + ray.y, 0.0) / atmosphereFog.y;
  float thinning = abs(high - low) < 1e-3 ? exp(-low) : (exp(-low) - exp(-high)) / (high - low);
  float reach = atmosphereFog.x * distance;
  float veil = exp(-reach * reach * thinning) * (1.0 - smoothstep(atmosphereFog.z, atmosphereFog.w, distance));
  return atmosphereAmount * (1.0 - veil);
}

vec3 atmosphereFogged(vec3 color, vec3 ray) {
  return mix(color, atmosphereSky(normalize(ray)), atmosphereVeil(ray));
}
`;
