import { landDistance } from './coast';
import { MAP_HALF } from './map';
import { RELIEF, type Relief } from './terrain';

/**
 * Distância à costa da ilha mais próxima, em nós fixos do mundo: diz onde o mar é abrigado. Como na
 * profundidade (`shore-nodes.ts`), a CPU e o shader leem os mesmos nós com a mesma interpolação.
 */
export interface CoastNodes {
  /** Metros guardados no nó `(i, j)`, inteiros, de 0 (em terra e nas lagoas) a `COAST_REACH`. */
  coastNodeAt(i: number, j: number): number;
  /** Metros até a costa, interpolados. A mesma conta de `coastAway`, no shader. */
  coastAwayAt(x: number, z: number): number;
}

/** Distância entre os nós, em metros. */
export const COAST_STEP = 16;
/** Mais longe que isto, em metros, é tudo mar aberto. */
export const COAST_REACH = 128;

/** Nós lembrados por lado: 1.024 m, como a janela da costa. */
const KEPT = 64;
const EDGE = MAP_HALF / COAST_STEP;
/** O lado da grade, com um nó além de cada borda. */
const ROW = 2 * Math.ceil(EDGE) + 1;

export function coastNodesOf({ around }: Pick<Relief, 'around'>): CoastNodes {
  // Lembrar só poupa contas: o valor de um nó não depende de quem perguntou antes.
  const owners = new Int32Array(KEPT * KEPT).fill(-1);
  const values = new Uint8Array(KEPT * KEPT);

  const coastNodeAt = (i: number, j: number): number => {
    if (i <= -EDGE || i >= EDGE || j <= -EDGE || j >= EDGE) return COAST_REACH;
    const id = (j + Math.ceil(EDGE)) * ROW + i + Math.ceil(EDGE);
    const slot = (j & (KEPT - 1)) * KEPT + (i & (KEPT - 1));
    if (owners[slot] !== id) {
      const [x, z] = [i * COAST_STEP, j * COAST_STEP];
      let away = COAST_REACH;
      // O fundo de cada ilha vai além destes 128 m: todas as que importam estão aqui.
      for (const island of around(x, z)) {
        const [dx, dz] = [x - island.x, z - island.z];
        if (Math.hypot(dx, dz) < island.radius + COAST_REACH) away = Math.min(away, -landDistance(island, dx, dz));
      }
      owners[slot] = id;
      values[slot] = Math.round(Math.max(0, away));
    }
    return values[slot];
  };

  return {
    coastNodeAt,
    coastAwayAt(x, z) {
      const [i, j] = [Math.floor(x / COAST_STEP), Math.floor(z / COAST_STEP)];
      const [u, v] = [x / COAST_STEP - i, z / COAST_STEP - j];
      const north = coastNodeAt(i, j) * (1 - u) + coastNodeAt(i + 1, j) * u;
      const south = coastNodeAt(i, j + 1) * (1 - u) + coastNodeAt(i + 1, j + 1) * u;
      return north * (1 - v) + south * v;
    },
  };
}

/** Os nós do mapa. */
export const { coastNodeAt, coastAwayAt } = coastNodesOf(RELIEF);
