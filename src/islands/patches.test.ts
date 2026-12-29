import { Frustum, Matrix4, PerspectiveCamera, Plane, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { ISLANDS, type Island } from '../world/islands';
import { LAND, terrainAt } from '../world/land';
import { stepOf, unpackHeight, type Sheet } from '../world/sheet';
import { finish } from '../world/work-queue';
import { groundOf } from './ground';
import { PATCH_CELLS, SHEET_CELLS, TOP_LEVEL, ceilingAt, firstLevel, floorAt, lodAt } from './levels';
import { PatchList, pickPatches, riseOver, type Relief, type View } from './patches';

const EVERYWHERE = new Frustum(...Array.from({ length: 6 }, () => new Plane(new Vector3(0, 1, 0), 1e9)));
const island = (id: string): Island => ISLANDS.find((one) => one.id === id)!;
const reliefOf = (sheet: Sheet, floor = 0): Relief => ({ ground: groundOf(sheet), height: sheet.island.height, floor, ceiling: ceilingAt(sheet.island, floor) });
const viewFrom = (eye: Vector3, detail: number): View => ({ frustum: EVERYWHERE, eye, detail, farthest: Infinity, lowest: -Infinity, highest: Infinity });

/** Onde o vertex shader põe um vértice, em nós da folha: a mesma conta de `terrain-material.ts`. */
function placeVertex(node: readonly [number, number], level: number, { ground, height, floor, ceiling }: Relief, eye: Vector3, detail: number): readonly [number, number] {
  const lod = ([i, j]: readonly [number, number]): number => {
    const away = Math.hypot(ground.x + i * ground.step - eye.x, ground.z + j * ground.step - eye.z, riseOver(eye.y, height));
    return Math.max(floor, Math.min(ceiling, lodAt(away, detail * ground.step)));
  };
  for (; ; level++) {
    const morph = Math.min(1, Math.max(0, lod(node) - level));
    const [shiftX, shiftZ] = level + 1 === TOP_LEVEL ? [ground.shiftX, ground.shiftZ] : [0, 0];
    const size = 2 << level;
    const next = [Math.floor((node[0] - shiftX) / size) * size + shiftX, Math.floor((node[1] - shiftZ) / size) * size + shiftZ] as const;
    if (morph < 1) return [node[0] + (next[0] - node[0]) * morph, node[1] + (next[1] - node[1]) * morph];
    node = next;
  }
}

/** Triângulos desenhados, sem os que se fecharam num ponto ou numa linha. */
function trianglesOf(relief: Relief, eye: Vector3, detail: number): (readonly [number, number])[][] {
  const list = new PatchList(4096);
  pickPatches(0, relief, viewFrom(eye, detail), list);
  const triangles: (readonly [number, number])[][] = [];
  for (let k = 0; k < list.count; k++) {
    const cell = 1 << list.level[k];
    const at = (i: number, j: number) => placeVertex([list.x[k] + i * cell, list.z[k] + j * cell], list.level[k], relief, eye, detail);
    for (let j = 0; j < PATCH_CELLS; j++) {
      for (let i = 0; i < PATCH_CELLS; i++) {
        const [nw, ne, sw, se] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
        triangles.push([nw, sw, se], [nw, se, ne]);
      }
    }
  }
  return triangles.filter(([a, b, c]) => new Set([a, b, c].map(String)).size === 3);
}

describe('retalhos do terreno', () => {
  const grande = finish(LAND.build(island('papagaio-rei'), 257));
  const pequena = finish(LAND.build(ISLANDS.find((one) => one.kind === 'small')!, 257));

  it('o nível é contínuo e cresce com a distância', () => {
    let last = lodAt(0, 48);
    expect(last).toBe(0);
    for (let distance = 1; distance < 3000; distance += 0.5) {
      const level = lodAt(distance, 48);
      expect(level).toBeGreaterThanOrEqual(last);
      expect(level - last).toBeLessThan(0.06);
      // Uma célula de `c` metros vale até `k × c` metros do olho.
      if (level < TOP_LEVEL) expect(distance).toBeLessThanOrEqual(48 * 2 ** Math.floor(level));
      last = level;
    }
    expect(last).toBe(TOP_LEVEL);
  });

  it.each(Object.values(QUALITY).map(({ terrainDetail }) => terrainDetail))('se encaixam sem fresta entre níveis (k = %i)', (detail) => {
    for (const sheet of [grande, pequena]) {
      const { x, z, height } = sheet.island;
      for (const [dx, dy, dz] of [[0, 2, 0], [37.3, 40, -121.9], [-260, 5, 310], [600, 25, 90], [-333, 180, 12]]) {
        const relief = reliefOf(sheet);
        const eye = new Vector3(x + dx, height * 0.2 + dy, z + dz);
        const edges = new Map<string, number>();
        const triangles = trianglesOf(relief, eye, detail);
        for (const corners of triangles) {
          corners.forEach((a, i) => {
            const b = corners[(i + 1) % 3];
            // Sentidos opostos nos dois lados de uma aresta comum.
            const [from, to] = [a.join(), b.join()];
            const [key, way] = from < to ? [`${from}|${to}`, 1] : [`${to}|${from}`, -1];
            edges.set(key, (edges.get(key) ?? 0) + way);
          });
        }
        const open = [...edges].filter(([, balance]) => balance !== 0);
        for (const [key] of open) {
          const [a, b] = key.split('|').map((point) => point.split(',').map(Number));
          const onRim = [0, 1].some((axis) => a[axis] === b[axis] && (a[axis] <= 0 || a[axis] >= SHEET_CELLS - 16));
          if (!onRim) throw new Error(`fresta em ${key}, com o olho em ${dx}, ${dz}`);
        }
        expect(triangles.length).toBeGreaterThan(100);
      }
    }
  });

  it('perto do olho, a malha é a de terrainAt', () => {
    const relief = reliefOf(grande);
    const { ground } = relief;
    const eye = new Vector3(grande.island.x + 41, 6, grande.island.z + 73);
    let checked = 0;
    for (const corners of trianglesOf(relief, eye, 24)) {
      const middle = [0, 1].map((axis) => (corners[0][axis] + corners[1][axis] + corners[2][axis]) / 3);
      const [x, z] = [ground.x + middle[0] * ground.step, ground.z + middle[1] * ground.step];
      if (Math.hypot(x - eye.x, z - eye.z) > 60) continue;
      const heights = corners.map(([i, j]) => unpackHeight(grande.heights[j * grande.nodes + i]));
      expect(terrainAt(x, z)).toBeCloseTo((heights[0] + heights[1] + heights[2]) / 3, 6);
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('a caixa de cada retalho contém as alturas dele', () => {
    const { low, high } = groundOf(grande);
    expect(Math.min(...grande.heights.map(unpackHeight))).toBeCloseTo(low[low.length - 1], 3);
    expect(high[high.length - 1]).toBeGreaterThan(55);
  });
});

/** Lugares de olhar de uma ilha: três distâncias da costa e um ponto em terra, com o olho no convés ou de pé. */
function* eyesOf({ x, z, radius }: Island, bearings: number): Generator<Vector3> {
  for (let i = 0; i < bearings; i++) {
    const bearing = (2 * Math.PI * i) / bearings;
    for (const away of [15, 120, 300, -radius / 2]) {
      const [ex, ez] = [x + Math.sin(bearing) * (radius + away), z - Math.cos(bearing) * (radius + away)];
      yield new Vector3(ex, Math.max(terrainAt(ex, ez) + 1.7, 5), ez);
    }
  }
}

describe('orçamento do terreno', () => {
  // O pior caso de cada nível, medido aqui no catálogo inteiro. Os tetos são os da spec 013.
  it.each([
    { label: 'Baixo', detail: QUALITY.low.terrainDetail, bed: QUALITY.low.seabedReach, budget: 15_500 },
    { label: 'Médio', detail: QUALITY.medium.terrainDetail, bed: QUALITY.medium.seabedReach, budget: 24_000 },
    { label: 'Alto', detail: QUALITY.high.terrainDetail, bed: QUALITY.high.seabedReach, budget: 32_000 },
  ])('$label cabe em $budget triângulos, com o fundo do mar e as ilhas distantes', ({ label, detail, bed, budget }) => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    const frustum = new Frustum();
    const list = new PatchList(4096);
    let worst = { triangles: 0, island: '', far: 0 };
    for (const one of ISLANDS) {
      for (const eye of eyesOf(one, 8)) {
        const around = ISLANDS.map((other) => ({ other, away: Math.max(0, Math.hypot(eye.x - other.x, eye.z - other.z) - other.radius) })).filter(({ other, away }) => away < Math.min(1000 + 70 * other.height, 5000));
        const reliefs = around.map(({ other, away }) => ({ away, ...reliefAt(other, away) }));
        camera.position.copy(eye);
        for (let turn = 0; turn < 8; turn++) {
          camera.rotation.set(0, (Math.PI * turn) / 4, 0);
          camera.updateMatrixWorld();
          frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
          list.count = 0;
          reliefs.forEach((relief, i) => pickPatches(i, relief, { frustum, eye, detail, farthest: 5150, lowest: -1, highest: Infinity }, list));
          const far = Array.from({ length: list.count }, (_, i) => reliefs[list.relief[i]].away > 600).filter(Boolean).length;
          reliefs.forEach((relief, i) => pickPatches(i, relief, { frustum, eye, detail, farthest: bed, lowest: -12, highest: 1.5 }, list));
          const triangles = list.count * 2 * PATCH_CELLS ** 2;
          if (triangles > worst.triangles) worst = { triangles, island: one.name, far: far * 128 };
        }
      }
    }
    console.info(`Terreno, ${label}: ${worst.triangles} triângulos em ${worst.island}, ${worst.far} nas ilhas distantes`);
    expect(worst.triangles).toBeLessThanOrEqual(budget);
  });
});

const grounds = new Map<string, ReturnType<typeof groundOf>>();
/** O relevo como a carga o deixaria, com a forma própria da distância. */
function reliefAt(one: Island, away: number): Relief {
  const nodes = away < 600 ? 257 : away < 2000 ? 33 : 17;
  const key = `${one.id}:${nodes}`;
  if (!grounds.has(key)) grounds.set(key, groundOf(finish(LAND.build(one, nodes))));
  const floor = Math.max(floorAt(one, away), grounds.get(key)!.finest);
  return { ground: grounds.get(key)!, height: one.height, floor, ceiling: ceilingAt(one, floor) };
}

describe('ilha distante', () => {
  it('troca de forma sem salto: a mais simples serve a partir do nível em que ela entra', () => {
    for (const one of ISLANDS) {
      const at = (away: number): number => floorAt(one, away);
      expect(at(600)).toBeCloseTo(firstLevel(one), 6);
      expect(at(2000)).toBe(TOP_LEVEL);
      expect(at(1200)).toBe(4);
      for (let away = 0; away < 5000; away += 5) expect(at(away + 5) - at(away)).toBeLessThan(0.1);
      // De perto, o piso não prende a malha: a distância já pede mais.
      for (let away = 0; away <= 500; away += 10) expect(at(away)).toBeLessThanOrEqual(Math.max(0, lodAt(away, QUALITY.high.terrainDetail * stepOf(one))) + 1e-9);
    }
  });

  it('gasta 2.048, 512 e 128 triângulos', () => {
    const count = (one: Island, away: number): number => {
      const list = new PatchList(64);
      const eye = new Vector3(one.x + one.radius + away, 5, one.z);
      pickPatches(0, reliefAt(one, away), viewFrom(eye, 24), list);
      return list.count * 128;
    };
    const [wide, narrow] = [island('papagaio-rei'), ISLANDS.find((one) => stepOf(one) === 2)!];
    expect([700, 1300, 2100].map((away) => count(wide, away))).toEqual([2048, 512, 128]);
    expect([700, 1300, 2100].map((away) => count(narrow, away))).toEqual([512, 512, 128]);
  });

  it('o ponto mais alto da ilha é um vértice em todas as formas', () => {
    for (const one of ISLANDS) {
      const far = finish(LAND.build(one, 17));
      const { shiftX, shiftZ, high } = groundOf(far);
      let top = -Infinity;
      for (let j = shiftZ / 16; j < 17; j += 2) for (let i = shiftX / 16; i < 17; i += 2) top = Math.max(top, unpackHeight(far.heights[j * 17 + i]));
      expect(top, one.name).toBe(high[high.length - 1] === Math.fround(top) ? top : -1);
    }
  });
});
