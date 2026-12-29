import { Box3, type Frustum, type Vector3 } from 'three';
import { PATCH_CELLS, TOP_LEVEL, lodAt } from './levels';
import { patchIndex, type Ground } from './ground';

/** Uma ilha pronta para ser desenhada. */
export interface Relief {
  readonly ground: Ground;
  /** Ponto mais alto, em metros: acima dele, o olho está mais longe de tudo. */
  readonly height: number;
  /** Menor nível de toda a malha. */
  readonly floor: number;
  /** E o maior. */
  readonly ceiling: number;
}

/** De onde se olha e o que interessa. */
export interface View {
  /** O que fica de fora não é desenhado. */
  readonly frustum: Frustum;
  readonly eye: Readonly<Vector3>;
  /** Células de `detail` vezes menos que a distância delas: o `k` da spec. */
  readonly detail: number;
  /** Distância além da qual nada é desenhado, em metros. */
  readonly farthest: number;
  /** Só entram retalhos com algo entre estas alturas. */
  readonly lowest: number;
  readonly highest: number;
}

/** Retalhos escolhidos: listas de números, para não criar objetos a cada quadro. */
export class PatchList {
  count = 0;
  /** Índice do relevo, quina em nós da folha, nível. */
  readonly relief: Uint8Array;
  readonly x: Int16Array;
  readonly z: Int16Array;
  readonly level: Uint8Array;

  constructor(readonly capacity: number) {
    this.relief = new Uint8Array(capacity);
    this.x = new Int16Array(capacity);
    this.z = new Int16Array(capacity);
    this.level = new Uint8Array(capacity);
  }

  push(relief: number, x: number, z: number, level: number): void {
    if (this.count === this.capacity) return;
    this.relief[this.count] = relief;
    this.x[this.count] = x;
    this.z[this.count] = z;
    this.level[this.count++] = level;
  }
}

/** Quanto a copa das árvores, ao longe, pode erguer o terreno, em metros. */
export const CANOPY_LIFT = 8;
/** Distância do olho, em metros, em que as copas deixam de ser plantas e passam ao terreno. */
export const CANOPY_RANGE = [900, 1000] as const;

/** Quanto o olho passa do alto da ilha, em metros: só o que sobra conta na distância, para o nível não depender da encosta. */
export const riseOver = (eyeY: number, height: number): number => Math.max(0, eyeY - height);

const box = new Box3();

/**
 * Escolhe os retalhos de um relevo, do mais perto ao mais longe. Um retalho é dividido enquanto algum
 * ponto dele pede um nível mais fino. Assim, onde dois níveis se encontram, os vértices do mais fino já
 * estão todos sobre os do mais grosso, e não há fresta.
 */
export function pickPatches(index: number, { ground, height, floor, ceiling }: Relief, view: View, into: PatchList): void {
  const { x, z, step, finest, low, high, shiftX, shiftZ } = ground;
  const { frustum, eye, detail, farthest, lowest, highest } = view;
  const rise = riseOver(eye.y, height);
  const reach = detail * step;

  const visit = (level: number, i: number, j: number): void => {
    const at = patchIndex(level, i, j);
    if (high[at] <= lowest || low[at] >= highest) return;
    const size = PATCH_CELLS << level;
    const across = size * step;
    const [west, north] = [x + i * across, z + j * across];
    const dx = Math.max(west - eye.x, 0, eye.x - west - across);
    const dz = Math.max(north - eye.z, 0, eye.z - north - across);
    const distance = Math.sqrt(dx * dx + dz * dz + rise * rise);
    if (distance > farthest) return;
    // Rumo ao nível mais alto, os vértices andam até o passo dele para oeste e para norte.
    const [slideX, slideZ] = level >= TOP_LEVEL - 1 ? [shiftX * step, shiftZ * step] : [0, 0];
    box.min.set(west - slideX, low[at], north - slideZ);
    box.max.set(west + across, high[at] + (distance + across > CANOPY_RANGE[0] ? CANOPY_LIFT : 0), north + across);
    if (!frustum.intersectsBox(box)) return;
    if (level > finest && Math.max(floor, Math.min(ceiling, lodAt(distance, reach))) < level) {
      const first = (eye.x > west + across / 2 ? 1 : 0) + (eye.z > north + across / 2 ? 2 : 0);
      for (let k = 0; k < 4; k++) visit(level - 1, 2 * i + ((first ^ k) & 1), 2 * j + ((first ^ k) >> 1));
      return;
    }
    into.push(index, level === TOP_LEVEL ? -shiftX : i * size, level === TOP_LEVEL ? -shiftZ : j * size, level);
  };
  visit(TOP_LEVEL, 0, 0);
}
