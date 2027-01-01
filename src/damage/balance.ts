import type { ShipId } from '../net/names';

/** Os números do dano, num lugar só. `balance.test.ts` confere o combate e as Águas Negras que saem deles. */

export interface ShipBalance {
  /** Baldes de água que afundam o navio. */
  readonly capacity: number;
  /** Baldes por segundo de um furo baixo. */
  readonly flow: number;
  /** Quanto o navio desce com o porão cheio, em metros. */
  readonly sinkage: number;
  /** Baldes de mão a bordo. */
  readonly buckets: number;
  /** Golpes que derrubam um mastro. */
  readonly mastHits: number;
  /** Tábuas com o estoque cheio, e as que um mastro caído pede. */
  readonly planks: number;
  readonly mastPlanks: number;
  /** Segundos para pregar um furo. */
  readonly holeTime: number;
}

export const BALANCE: Readonly<Record<ShipId, ShipBalance>> = {
  sloop: { capacity: 40, flow: 0.25, sinkage: 0.7, buckets: 2, mastHits: 2, planks: 10, mastPlanks: 2, holeTime: 4 },
  brigantine: { capacity: 70, flow: 0.35, sinkage: 0.9, buckets: 3, mastHits: 2, planks: 16, mastPlanks: 3, holeTime: 5 },
  galleon: { capacity: 110, flow: 0.45, sinkage: 1.2, buckets: 4, mastHits: 3, planks: 24, mastPlanks: 4, holeTime: 6 },
};

/** Parte da vazão de um furo alto com menos de meio porão de água. */
export const HIGH_FLOW = 0.3;
/** Água sobre o piso com o porão cheio, em metros. */
export const FULL_DEPTH = 1.5;
/** Segundos para pregar mastro rachado, verga ou timão, e cada tábua de um mastro caído. */
export const RIG_TIME = 6;
export const MAST_PLANK_TIME = 8;
/** Segundos da queda de um mastro, do estalo ao sumiço: só depois se prega no toco. */
export const FALL_TIME = 4;

/** Parte da borda livre até onde um acerto fura embaixo. */
export const LOW_SHARE = 0.45;
/** Além disto da vaga mais próxima, ao longo do casco, a ponta é maciça. */
export const SOLID_REACH = 3;
/** Alcance da bomba nas peças e, dentro do navio, nas vagas. */
export const BOMB_REACH = 2.5;
/** Golpes que uma bomba vale num mastro. */
export const BOMB_HITS = 2;

/** Velocidades, em m/s, a partir das quais um choque abre um furo e dois; e o descanso entre dois golpes, em segundos. */
export const GROUND = { obstacle: [2, 4.5], bottom: [4.5, Infinity], rest: 10 } as const;
/** Num choque entre navios: pancadas, em m/s, a partir das quais se abrem um, dois e três furos; a que quebra mastro e vergas, e o alcance dela ao longo do casco; e o descanso de cada par, em segundos. */
export const RAM = { holes: [1, 2.5, 4], rig: 2.5, reach: 4, rest: 3 } as const;
/** Parte de Tempestade no clima do lugar, força da batida, descanso e quantos furos dela ficam abertos. */
export const STORM = { share: 0.5, strength: 0.5, rest: 45, holes: 3 } as const;
/** Segundos entre dois golpes das Águas Negras, e a parte da faixa em que são dois furos. */
export const BLACK = { every: 5, deep: 0.5 } as const;

/** Parte da velocidade e do giro que o porão cheio tira. */
export const WATER_DRAG = { speed: 0.5, turn: 0.3 } as const;
/** Parte da velocidade da roda e do giro do navio que sobra com o timão quebrado. */
export const BROKEN_HELM = 0.5;
/** Até onde abre a vela de uma verga quebrada. */
export const BROKEN_YARD = 0.5;
