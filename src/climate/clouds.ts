/**
 * Nuvens de bom tempo do mapa inteiro, só do relógio do mar e de tabelas fixas. Puro: nada passa pela rede.
 * Cada mar tem o seu campo de nuvens, que anda com o vento dominante dele. O céu inteiro é o do mar de quem olha,
 * até o horizonte: nuvem nenhuma denuncia outro mar ao longe, nem o tamanho do mapa. Na travessia, as de um mar
 * encolhem uma a uma, as do outro crescem, e a cor de todas muda junta. O céu e a sombra saem desta mesma lista.
 */
import { lerp, smoothstep } from '../core/math';
import type { RegionId } from '../world/map';
import { draw } from './lightning';
import { regionWeights, type RegionBlend } from './regions';
import { windOf } from './seas';

/** Altura da base das nuvens e quanto elas andam, em metros e m/s. */
export const CLOUD_HEIGHT = 1000;
const CLOUD_SPEED = 10;
/** Até onde as nuvens existem em volta do olho, em metros: dali em diante, a névoa já as cobre. */
export const CLOUD_REACH = 7000;
/** Lado da célula do campo: cada uma tem no máximo uma nuvem. */
const CELL = 720;
/** Uma nuvem com menos que isto do tamanho inteiro não existe. */
const SMALLEST = 0.1;
/** O céu passa de um mar a outro ao longo de 2.400 m, mais devagar que o vento. */
const SKY_BLEND: RegionBlend = { half: 1200, middle: [300, 1700] };
/** Parte da travessia em que cada nuvem cresce. */
const GROWTH = 0.1;

export type CloudColor = readonly [r: number, g: number, b: number];

export interface CloudLook {
  /** Parte das células com nuvem. */
  readonly share: number;
  /** Largura da menor e da maior, em metros, e a altura em relação a ela. */
  readonly width: readonly [number, number];
  readonly tall: number;
  /** Cor da nuvem em relação à luz da hora. */
  readonly tint: CloudColor;
  /** Cinza de vulcão: a base se avermelha com a luz baixa. */
  readonly ember: number;
}

/** Nuvens de cada mar. */
export const CLOUD_LOOKS: Readonly<Record<RegionId, CloudLook>> = {
  palms: { share: 0.48, width: [380, 760], tall: 0.44, tint: [1, 1, 0.98], ember: 0 },
  middle: { share: 0.74, width: [380, 800], tall: 0.42, tint: [0.95, 0.96, 0.97], ember: 0 },
  crags: { share: 0.94, width: [660, 1080], tall: 0.4, tint: [0.56, 0.63, 0.71], ember: 0 },
  embers: { share: 0.88, width: [620, 1020], tall: 0.4, tint: [0.44, 0.36, 0.31], ember: 1 },
};

export interface Cloud {
  /** Centro da base, no mundo. */
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  /** 0 a 1: de onde saem as bolas de que ela é feita. */
  readonly seed: number;
  readonly tint: CloudColor;
  readonly ember: number;
}

const FIELDS = (Object.keys(CLOUD_LOOKS) as RegionId[]).map((id, index) => {
  const { x, z } = windOf(id);
  return { id, index, look: CLOUD_LOOKS[id], dx: x * CLOUD_SPEED, dz: z * CLOUD_SPEED };
});

/** As nuvens que se veem do ponto, a até `reach` metros dele, sem ordem. */
export function cloudsAround(x: number, z: number, t: number, reach = CLOUD_REACH): Cloud[] {
  const clouds: Cloud[] = [];
  const weights = regionWeights(x, z, SKY_BLEND);
  const blend = (of: (look: CloudLook) => number): number => FIELDS.reduce((sum, { id, look }) => sum + weights[id] * of(look), 0);
  const tint: CloudColor = [blend((look) => look.tint[0]), blend((look) => look.tint[1]), blend((look) => look.tint[2])];
  const ember = blend((look) => look.ember);
  for (const { id, index, look, dx, dz } of FIELDS) {
    if (weights[id] === 0) continue;
    // O campo inteiro anda: a célula se conta a partir dele.
    const [fromX, fromZ] = [dx * t, dz * t];
    const first = Math.floor((x - fromX - reach) / CELL);
    const top = Math.floor((z - fromZ - reach) / CELL);
    const count = Math.ceil((2 * reach) / CELL) + 1;
    for (let n = 0; n < count * count; n++) {
      const [i, j] = [first + (n % count), top + Math.floor(n / count)];
      const pick = (what: number): number => draw(i, j, 16 * index + what);
      if (pick(0) >= look.share) continue;
      const cloud = { x: fromX + (i + lerp(0.2, 0.8, pick(1))) * CELL, z: fromZ + (j + lerp(0.2, 0.8, pick(2))) * CELL };
      if (Math.hypot(cloud.x - x, cloud.z - z) > reach) continue;
      // Cada uma tem a sua vez de crescer: o céu não muda todo de uma vez.
      const turn = (1 - GROWTH) * pick(6);
      const size = smoothstep(turn, turn + GROWTH, weights[id]);
      if (size < SMALLEST) continue;
      const width = size * lerp(...look.width, pick(3));
      clouds.push({ ...cloud, width, height: width * look.tall * lerp(0.8, 1.2, pick(4)), seed: pick(5), tint, ember });
    }
  }
  return clouds;
}
