import { FLOOR, FOOT, landmarkClarity, type LandmarkView } from '../atmosphere/landmark';

/** O véu do marco do mapa, dividido pela ilha real, pela silhueta e pela coluna de fumaça. */
export const LANDMARK_UNIFORMS = {
  /** Quanto o clima do lugar deixa do contraste mínimo, sem as tempestades do caminho. */
  landmarkClarity: { value: 1 },
  /** Quanto as tempestades do caminho o encobrem: todas, e só as que o céu não desenha. */
  landmarkCover: { value: 0 },
  landmarkUnseenCover: { value: 0 },
};

/** Chamar uma vez por quadro. `unseen` é a parte de `cover` que não vem dos paredões à vista. */
export function setLandmark(view: LandmarkView, unseen: number): void {
  LANDMARK_UNIFORMS.landmarkClarity.value = landmarkClarity({ ...view, cover: 0 });
  LANDMARK_UNIFORMS.landmarkCover.value = view.cover;
  LANDMARK_UNIFORMS.landmarkUnseenCover.value = unseen;
}

const float = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));
/** Trechos retos de `landmarkFloor`; o último não tem fim. */
const floors = FLOOR.slice(1).map(([to, b], i) => {
  const [from, a] = FLOOR[i];
  return `${i < FLOOR.length - 2 ? `if (distance <= ${float(to)}) ` : ''}return max(${float(a)} + ${((b - a) / (to - from)).toFixed(9)} * (max(distance, ${float(FLOOR[0][0])}) - ${float(from)}), 0.0);`;
});

/** A mesma conta de `landmarkContrast`. Vem depois de `ATMOSPHERE_GLSL`. */
export const LANDMARK_GLSL = /* glsl */ `
uniform float landmarkClarity;
uniform float landmarkCover;
uniform float landmarkUnseenCover;

float landmarkFloor(float distance) {
  ${floors.join('\n  ')}
}

/** Contraste contra o céu, sem as tempestades do caminho, de um ponto a \`ray\` da câmera. */
float landmarkSeen(vec3 ray) {
  float least = landmarkFloor(length(ray)) * landmarkClarity * smoothstep(0.0, ${float(FOOT)}, atmosphereEye + ray.y);
  return max(1.0 - atmosphereVeil(ray), least);
}

/** O lugar de \`atmosphereFogged\` no que faz parte do marco. */
vec3 landmarkFogged(vec3 color, vec3 ray) {
  float distance = length(ray);
  vec3 dir = ray / distance;
  vec3 air = atmosphereSky(dir);
  float seen = landmarkSeen(ray) * (1.0 - atmosphereAmount * landmarkUnseenCover);
  return atmosphereStormed(mix(air, color, seen), air, dir, distance);
}
`;
