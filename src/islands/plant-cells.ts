import { Box3 } from 'three';
import type { Island } from '../world/islands';
import { PLANT_KINDS, plantsOf, type PlantKind } from '../world/plants';
import { PLANT_FORMS, PLANT_MODELS } from './plant-models';

/** Lado das células em que as plantas são descartadas fora da vista, em metros. */
export const CELL = 32;
/** Quanto uma planta passa do pé dela: copa para os lados e altura. */
const REACH = { side: 6, up: 12, down: 1 } as const;

/** Que malhas uma planta usa: as três, só a média ou só o cartão. */
export type Role = 'tree' | 'low' | 'blade';
export const ROLES = ['tree', 'low', 'blade'] as const satisfies readonly Role[];
export function roleOf(kind: PlantKind): Role {
  const { models } = PLANT_FORMS[kind];
  return models.length > 1 ? 'tree' : PLANT_MODELS[models[0]].size === 'card' ? 'blade' : 'low';
}

export interface PlantCell {
  readonly box: Box3;
  /** Trecho de `order` com as plantas de cada papel: de `starts[r]` a `starts[r + 1]`. */
  readonly starts: readonly [number, number, number, number];
}

/** As plantas de uma ilha, prontas para o desenho. */
export interface PlantGrid {
  readonly cells: readonly PlantCell[];
  /** Índices das plantas, célula a célula e, nela, por papel. */
  readonly order: Uint16Array;
  /** Coral e pedras com alguma parte debaixo d'água. As raízes do mangue ficam de fora: finas, virariam blocos de espuma. */
  readonly wet: readonly number[];
}

const GRIDS = new WeakMap<Island, PlantGrid>();

export function gridOf(island: Island): PlantGrid {
  let grid = GRIDS.get(island);
  if (!grid) GRIDS.set(island, (grid = build(island)));
  return grid;
}

function build(island: Island): PlantGrid {
  const plants = plantsOf(island);
  const bins = new Map<number, number[][]>();
  const wet: number[] = [];
  for (let i = 0; i < plants.count; i++) {
    const kind = PLANT_KINDS[plants.kind[i]];
    const role = roleOf(kind);
    if (plants.y[i] < 0.1 && role === 'low') wet.push(i);
    // O coral nunca sai da água: só entra no render submerso.
    if (kind === 'coral') continue;
    const key = Math.floor(plants.x[i] / CELL + 512) * 1024 + Math.floor(plants.z[i] / CELL + 512);
    let bin = bins.get(key);
    if (!bin) bins.set(key, (bin = [[], [], []]));
    bin[ROLES.indexOf(role)].push(i);
  }
  const order = new Uint16Array(plants.count);
  let at = 0;
  const cells = Array.from(bins.values(), (bin): PlantCell => {
    const box = new Box3();
    const starts = [at];
    for (const list of bin) {
      for (const i of list) {
        order[at++] = i;
        const [x, y, z] = [island.x + plants.x[i], plants.y[i], island.z + plants.z[i]];
        box.min.set(Math.min(box.min.x, x), Math.min(box.min.y, y), Math.min(box.min.z, z));
        box.max.set(Math.max(box.max.x, x), Math.max(box.max.y, y), Math.max(box.max.z, z));
      }
      starts.push(at);
    }
    box.min.x -= REACH.side;
    box.min.y -= REACH.down;
    box.min.z -= REACH.side;
    box.max.x += REACH.side;
    box.max.y += REACH.up;
    box.max.z += REACH.side;
    return { box, starts: starts as unknown as PlantCell['starts'] };
  });
  return { cells, order, wet };
}
