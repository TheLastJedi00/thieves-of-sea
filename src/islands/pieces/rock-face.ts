import type { Vector3 } from 'three';
import { v3, type MeshBuilder, type Paint, type UV } from '../../core/mesh-builder';
import { mod } from '../../core/math';
import { JUT } from '../../world/cliffs';
import { strataAt, STRATA_COUNT, stratumOf } from '../../world/strata';
import type { SolidPiece } from '../../world/solids';
import type { PieceLevel } from './piece';

/**
 * Face de rocha em camadas: paredão, flanco de arco, lado de escada e agulha saem daqui. As fileiras de vértices
 * ficam nas bancadas mais salientes da região, e por isso se inclinam com elas e continuam de uma peça à outra; o
 * resto das camadas é pintado no shader (`strata-glsl.ts`), da mesma tabela.
 */

/** Uma coluna de vértices. As colunas vão da esquerda para a direita de quem olha a face de fora. */
export interface FaceColumn {
  /** No mundo: dizem em que altura cada camada passa. */
  readonly x: number;
  readonly z: number;
  readonly bottom: number;
  readonly top: number;
  /** Metros ao longo da face. */
  readonly u: number;
  /** Quanto a coluna inteira recua: alterna contrafortes e reentrâncias. Zero nas quinas. */
  readonly gully: number;
  /** Saliência da beira do topo. */
  readonly edge: number;
  /** Quina com a peça vizinha: nada sorteado. */
  readonly steady: boolean;
  /** Ponto da face à altura `y` do mundo, a `out` metros da linha dela. */
  place(y: number, out: number): Vector3;
}

export interface FaceOptions {
  readonly level: PieceLevel;
  readonly paint: Paint;
  readonly jitter: (...at: readonly number[]) => number;
  /** Laje saliente do topo. */
  readonly cap?: boolean;
  /** Até esta altura, a rocha fica perto da saliência máxima, onde o corpo encosta. */
  readonly foot?: number;
}

/** Saliência da rocha macia e da base. */
const SOFT = 0.6;
export const BASE = 1.35;
/** Camada que sai tanto assim forma bancada na malha; as outras são só pintura. */
const HARD = 1.3;
/** Espessura da laje do topo e da garganta debaixo de uma bancada. */
const CAP = 1.3;
const THROAT = 0.9;
/** Do pé até onde a rocha segue junto da saliência máxima: a altura do corpo. */
const SKIRT = 2.2;

/** Fileira: uma altura fixa numa camada. */
interface Row {
  readonly index: number;
  /** Da base (0) ou do topo (1) da camada, e quantos metros além. */
  readonly end: 0 | 1;
  readonly shift: number;
  readonly out: 'soft' | 'hard' | 'shelf';
}

const HARD_ROWS: Readonly<Record<PieceLevel, readonly Omit<Row, 'index'>[]>> = {
  0: [{ end: 0, shift: -THROAT, out: 'soft' }, { end: 0, shift: 0, out: 'hard' }, { end: 1, shift: 0, out: 'hard' }, { end: 1, shift: 0.12, out: 'shelf' }],
  1: [{ end: 0, shift: -THROAT, out: 'soft' }, { end: 1, shift: -0.3, out: 'hard' }],
  2: [],
};

/** Constrói a face. */
export function rockFace(b: MeshBuilder, columns: readonly FaceColumn[], options: FaceOptions): void {
  const grid = gridOf(columns, options);
  const { jitter, paint } = options;
  const rows = grid[0].length;
  for (let i = 0; i + 1 < columns.length; i++) {
    const [left, right] = [grid[i], grid[i + 1]];
    let arc = Math.min(left[0].y, right[0].y);
    // A textura salta em pixels inteiros de um trecho a outro.
    const key = Math.round(8 * columns[i].u);
    const u0 = Math.floor(128 * jitter(key, 60)) / 64;
    const v0 = Math.floor(128 * jitter(key, 61)) / 64;
    for (let j = 0; j + 1 < rows; j++) {
      const [a, c, d, e] = [left[j], right[j], right[j + 1], left[j + 1]];
      const [rise0, rise1] = [e.y - a.y, d.y - c.y];
      const long = Math.hypot((rise0 + rise1) / 2, (flatly(a.p, e.p) + flatly(c.p, d.p)) / 2);
      if (Math.max(rise0, rise1, long) < 0.02) continue;
      const next = arc + long;
      // Na quina, a face se alonga com a saliência: cada fileira tem a própria largura.
      const uv = (at: Knot, from: Knot, base: number, middle: number): UV => [u0 + flatly(at.p, from.p), v0 + base + at.y - middle];
      const [low, high] = [(a.y + c.y) / 2, (e.y + d.y) / 2];
      const [ua, uc, ud, ue] = [uv(a, a, arc, low), uv(c, a, arc, low), uv(d, e, next, high), uv(e, e, next, high)];
      const normal = d.p.clone().sub(a.p).cross(e.p.clone().sub(c.p)).normalize();
      // Cada trecho pega a luz como se virasse mais do que vira: o recuo cabe em pouco, e a falésia é grande.
      const across = c.p.clone().sub(a.p).normalize();
      normal.addScaledVector(across, Math.max(-0.4, Math.min(0.4, (3.5 * (columns[i + 1].gully - columns[i].gully)) / a.p.distanceTo(c.p)))).normalize();
      const normals = [normal, normal, normal];
      if (areaOf(a.p, c.p, d.p) > 1e-3) b.tri(a.p, c.p, d.p, paint, { uvs: [ua, uc, ud], normals });
      if (areaOf(a.p, d.p, e.p) > 1e-3) b.tri(a.p, d.p, e.p, paint, { uvs: [ua, ud, ue], normals });
      arc = next;
    }
  }
}

const flatly = (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
const areaOf = (a: Vector3, b: Vector3, c: Vector3): number => b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;

interface Knot {
  readonly y: number;
  readonly out: number;
  readonly p: Vector3;
}

/** Saliência de uma fileira, com o sorteio dela. */
const outOf = (out: Row['out'], jut: number, a: number, b: number): number => (out === 'hard' ? jut - 0.35 * a : SOFT + (out === 'shelf' ? 0.3 : 0.4 * (b - 0.5)));

/** Perfil de uma quina, o mesmo em todas as peças que passam por ela: a saliência em cada altura, só das camadas. */
function cornerOut(level: PieceLevel, x: number, z: number, roof: number, edge: number): (y: number) => number {
  return (y) => {
    const around = strataAt(x, y, z).index;
    let [y0, out0, y1, out1] = [-Infinity, BASE, roof, edge];
    // Entre duas camadas duras há no máximo três macias.
    for (let index = around - 5; index <= around + 5; index++) {
      const stratum = stratumOf(index, x, z);
      if (stratum.jut < HARD) continue;
      for (const { end, shift, out } of HARD_ROWS[level]) {
        const at = (end === 0 ? stratum.y0 : stratum.y1) + shift;
        const own = Math.max(0.15, outOf(out, stratum.jut, 0.5, 0.5));
        if (at <= y && at > y0) [y0, out0] = [at, own];
        if (at > y && at < y1) [y1, out1] = [at, own];
      }
    }
    return y0 === -Infinity ? out0 : out0 + ((out1 - out0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  };
}

/** Os vértices, por coluna e de baixo para cima. Toda coluna tem as mesmas fileiras: as que não cabem encolhem nas pontas. */
function gridOf(columns: readonly FaceColumn[], { level, jitter, cap = false, foot = -Infinity }: FaceOptions): Knot[][] {
  let [first, last] = [Infinity, -Infinity];
  for (const { x, z, bottom, top } of columns) {
    first = Math.min(first, strataAt(x, bottom, z).index);
    last = Math.max(last, strataAt(x, top, z).index);
  }
  const rows: Row[] = [];
  for (let index = first; index <= last; index++) if (stratumOf(index, 0, 0).jut >= HARD) for (const row of HARD_ROWS[level]) rows.push({ index, ...row });

  return columns.map(({ x, z, bottom, top, u, gully, edge, steady, place }) => {
    const roof = cap ? Math.max(bottom, top - Math.min(CAP, 0.4 * (top - bottom))) : top;
    const lot = (...at: number[]): number => (steady ? 0.5 : jitter(Math.round(8 * u), ...at));
    const knots: Knot[] = [];
    const add = (y: number, out: number): void => void knots.push({ y, out, p: place(y, out) });
    const skirt = level === 0 && !steady ? Math.min(roof, Math.max(bottom, foot + SKIRT)) : bottom;
    // Duas peças que se encontram numa quina têm pés diferentes: ali o perfil não pode depender dele.
    const eave = cap ? edge - 0.08 : edge;
    const low = steady ? cornerOut(level, x, z, roof, eave) : () => BASE;
    add(bottom, low(bottom));
    if (level === 0) add(skirt, low(skirt));
    for (const { index, end, shift, out } of rows) {
      const { jut, y0, y1 } = stratumOf(index, x, z);
      const own = Math.min(roof, Math.max(skirt, (end === 0 ? y0 : y1) + shift));
      const room = mod(index, STRATA_COUNT);
      // A camada que só começa acima do topo encolhe nele, com a saliência dele.
      add(own, own >= roof ? eave : own > skirt ? Math.max(0.15, outOf(out, jut, lot(room, index), lot(room, index, 1)) - gully) : low(skirt));
    }
    add(roof, eave);
    if (cap) add(top, edge);
    return knots;
  });
}

/** Colunas entre pontos fixos, com cerca de 8 m de uma a outra; cada nível usa uma parte das do anterior. */
export function columnCuts(fixed: readonly number[], level: PieceLevel, jitter: (...at: readonly number[]) => number, width = 8): number[] {
  const cuts: number[] = [fixed[0]];
  const stride = 2 ** level;
  for (let k = 1; k < fixed.length; k++) {
    const [from, to] = [fixed[k - 1], fixed[k]];
    const count = Math.max(1, Math.round((to - from) / width));
    for (let i = stride; i < count; i += stride) cuts.push(from + ((i + 0.5 * (jitter(k, i, 62) - 0.5)) * (to - from)) / count);
    cuts.push(to);
  }
  return cuts;
}

/** Recuo e beira de uma coluna, iguais nos três níveis. */
export const gullyAt = (u: number, jitter: (...at: readonly number[]) => number): Pick<FaceColumn, 'gully' | 'edge' | 'steady'> => ({
  gully: 0.8 * jitter(Math.round(8 * u), 63) ** 1.5,
  edge: JUT - 0.35 * jitter(Math.round(8 * u), 64),
  steady: false,
});
export const STEADY: Pick<FaceColumn, 'gully' | 'edge' | 'steady'> = { gully: 0, edge: JUT, steady: true };

/**
 * Face plana na altura `y` do mundo, com a textura presa ao mundo: a beirada, o forro, a escada e a ponte na mesma
 * altura mostram o mesmo desenho onde se cobrem. Pontos no espaço da peça; `sinks` desce cada um.
 */
export function topFace(b: MeshBuilder, { x: px, y: py, z: pz, heading }: SolidPiece, points: readonly (readonly [x: number, z: number])[], y: number, paint: Paint, sinks?: readonly number[]): void {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [mx, mz] = [2 * Math.round(px / 2), 2 * Math.round(pz / 2)];
  const at = points.map(([x, z], i): [Vector3, UV] => [v3(x, y - py - (sinks?.[i] ?? 0), z), [px + x * cos - z * sin - mx, mz - (pz + x * sin + z * cos)]]);
  for (let k = 1; k + 1 < at.length; k++) {
    const [p, q, r] = [at[0], at[k], at[k + 1]];
    if (areaOf(p[0], q[0], r[0]) < 5e-4) continue;
    b.tri(p[0], q[0], r[0], paint, { uvs: [p[1], q[1], r[1]] });
  }
}
