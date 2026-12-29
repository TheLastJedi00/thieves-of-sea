import { Matrix4, Vector3 } from 'three';
import { ELEVATION, RECOIL } from '../combat/cannon';

/**
 * Forma e movimento do canhão, com o que o tubo e a carreta varrem. O espaço local tem a origem no
 * costado, na altura do eixo do tubo, com +X para fora do navio e Z para a direita de quem aponta.
 * As medidas ao longo do tubo são em unidades de `scale`.
 */
export const BARREL_RADIUS = 0.15;

/**
 * Perfil do tubo, da culatra à boca: distância ao costado (negativa para dentro) e raio, em
 * múltiplos do raio de base. Culatra arredondada, reforço, degrau, bolada e o bocal mais grosso.
 */
export const BARREL: readonly (readonly [number, number])[] = [
  [-1.2, 0.6],
  [-1.14, 1.2],
  [-0.52, 1.15],
  [-0.48, 0.98],
  [0.3, 0.82],
  [0.4, 1.05],
  [0.45, 1],
];
export const MUZZLE = 0.45;
/** Ponta do botão da culatra. */
export const BREECH = -1.3;
/** Munhões, em que o tubo se inclina. */
export const TRUNNION = -0.5;
/** Eixo do giro da carreta, em metros: no meio da espessura do costado. */
export const TRAVERSE_PIVOT = -0.05;
/** Lados da carreta, em metros na escala 1: face de dentro, espessura e largura da roda. */
export const CARRIAGE = { back: -1.06, front: -0.42, inner: 0.2, cheek: 0.07, wheel: 0.07 } as const;
/** Folga em volta do tubo na portinhola, em metros. */
export const PORT_CLEARANCE = 0.05;
/** Espessura do costado, com forro e molduras, que o tubo atravessa. */
const WALL = [-0.2, 0.1] as const;

/** Meia-largura da carreta, com as rodas. */
export const carriageHalf = (scale: number): number => CARRIAGE.inner * scale + CARRIAGE.cheek + CARRIAGE.wheel;

/** Meia-largura e altura, acima e abaixo do eixo, que o tubo ocupa no costado em toda a mira e no recuo. */
export function portReach(scale: number, traverse: number): { side: number; above: number; below: number } {
  const reach = { side: 0, above: 0, below: 0 };
  const steps = 60;
  for (const recoil of [0, RECOIL.distance]) {
    for (const pitch of [ELEVATION.min, 0, ELEVATION.max]) {
      for (let i = 0; i <= steps; i++) {
        const u = BARREL[0][0] + (i / steps) * (MUZZLE - BARREL[0][0]);
        const k = BARREL.findIndex(([x], j) => j > 0 && u <= x + 1e-9);
        const [[x0, r0], [x1, r1]] = [BARREL[k - 1], BARREL[k]];
        const radius = (r0 + ((r1 - r0) * (u - x0)) / (x1 - x0)) * BARREL_RADIUS * scale;
        const along = TRUNNION * scale + (u - TRUNNION) * scale * Math.cos(pitch) - recoil;
        const y = (u - TRUNNION) * scale * Math.sin(pitch);
        const out = TRAVERSE_PIVOT + (along - TRAVERSE_PIVOT) * Math.cos(traverse);
        if (out < WALL[0] || out > WALL[1]) continue;
        reach.side = Math.max(reach.side, Math.abs(along - TRAVERSE_PIVOT) * Math.sin(traverse) + radius / Math.cos(traverse));
        reach.above = Math.max(reach.above, y + radius / Math.cos(pitch));
        reach.below = Math.max(reach.below, radius / Math.cos(pitch) - y);
      }
    }
  }
  return reach;
}

/** Área que a carreta varre ao girar, sem o recuo: meia-largura e quanto entra no navio. */
export function carriageSweep(scale: number, traverse: number): { half: number; depth: number } {
  const [sin, cos] = [Math.sin(traverse), Math.cos(traverse)];
  const back = -(CARRIAGE.back * scale) + TRAVERSE_PIVOT;
  const half = carriageHalf(scale);
  return { half: back * sin + half * cos, depth: Math.max(-BREECH * scale, back * cos + half * sin - TRAVERSE_PIVOT) };
}

export interface CannonPlace {
  /** 1 a estibordo, -1 a bombordo. */
  side: number;
  hullX: number;
  y: number;
  z: number;
  scale: number;
}
export interface CannonPose {
  /** Giro para a direita de quem aponta e inclinação para cima, em radianos; recuo em metros. */
  yaw: number;
  pitch: number;
  recoil: number;
}

/** Leva o espaço local do canhão ao do navio. */
export const cannonFrame = ({ side, hullX, y, z }: CannonPlace): Matrix4 => new Matrix4().makeRotationY(side > 0 ? 0 : Math.PI).setPosition(side * hullX, y, z);

/** Movimento da carreta e do tubo no espaço local. */
function localPoses(scale: number, { yaw, pitch, recoil }: CannonPose): { carriage: Matrix4; barrel: Matrix4 } {
  const at = (x: number) => new Matrix4().makeTranslation(x, 0, 0);
  const carriage = at(TRAVERSE_PIVOT).multiply(new Matrix4().makeRotationY(-yaw)).multiply(at(-TRAVERSE_PIVOT - recoil));
  const barrel = carriage.clone().multiply(at(TRUNNION * scale)).multiply(new Matrix4().makeRotationZ(pitch)).multiply(at(-TRUNNION * scale));
  return { carriage, barrel };
}

/** Transformações das duas peças, no espaço do navio, a partir de onde foram construídas. */
export function cannonPoses(place: CannonPlace, pose: CannonPose): { carriage: Matrix4; barrel: Matrix4 } {
  const frame = cannonFrame(place);
  const back = frame.clone().invert();
  const { carriage, barrel } = localPoses(place.scale, pose);
  return { carriage: frame.clone().multiply(carriage).multiply(back), barrel: frame.clone().multiply(barrel).multiply(back) };
}

/** Ponto do eixo do tubo, a `along` (em unidades de `scale`), e a direção do tiro, no espaço do navio. */
export function barrelAxis(place: CannonPlace, pose: CannonPose, along: number): { position: Vector3; direction: Vector3 } {
  const world = cannonFrame(place).multiply(localPoses(place.scale, pose).barrel);
  return { position: new Vector3(along * place.scale, 0, 0).applyMatrix4(world), direction: new Vector3(1, 0, 0).transformDirection(world) };
}

export const muzzleOf = (place: CannonPlace, pose: CannonPose): { position: Vector3; direction: Vector3 } => barrelAxis(place, pose, MUZZLE);
