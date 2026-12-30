import { Matrix4, PerspectiveCamera, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { LANDMARK_SWAP, type LandmarkView } from '../atmosphere/landmark';
import { measure } from '../core/measure';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import { unpackHeight } from '../world/sheet';
import { finish } from '../world/work-queue';
import { Archipelago } from './archipelago';
import { groundOf } from './ground';
import { TOP_LEVEL } from './levels';
import { Silhouette } from './silhouette';

const island = ISLANDS.find(({ id }) => id === 'monte-trovao')!;
const silhouette = new Silhouette(island, LAND);
const mix = { coast: 1, open: 0, storm: 0 };
const atmosphereOf = (weather = mix) => atmosphereAt(shownDay(steadyHour('noon'), 0), weather);
const around = (weather = mix): LandmarkView => ({ atmosphere: atmosphereOf(weather), weather: { mix: weather, ash: 0 }, border: 0, cover: 0, eyeY: 5 });
const at = (turn: number, distance: number) => new Vector3(island.x + Math.sin(turn) * distance, 5, island.z - Math.cos(turn) * distance);

/** Contorno na tela, em pixels de 1.080: a altura mais alta de cada coluna, das arestas da malha. */
function skylineOf(points: Vector3[], edges: Iterable<readonly [number, number]>, eye: Vector3): Map<number, number> {
  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 20_000);
  camera.position.copy(eye);
  camera.lookAt(island.x, 5, island.z);
  camera.updateMatrixWorld();
  const toScreen = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const seen = points.map((point) => point.clone().applyMatrix4(toScreen)).map(({ x, y }) => [960 * x, 540 * y]);
  const top = new Map<number, number>();
  for (const [a, b] of edges) {
    const [[ax, ay], [bx, by]] = seen[a][0] < seen[b][0] ? [seen[a], seen[b]] : [seen[b], seen[a]];
    for (let x = Math.ceil(ax); x <= bx; x++) top.set(x, Math.max(top.get(x) ?? -Infinity, ay + ((by - ay) * (x - ax)) / Math.max(bx - ax, 1e-6)));
  }
  return top;
}

function edgesOf(geometry: BufferGeometry): [number, number][] {
  const index = geometry.index!.array;
  return Array.from({ length: index.length }, (_, i) => [index[i], index[i % 3 === 2 ? i - 2 : i + 1]]);
}

/** A forma mais distante da ilha, no maior nível, com o cume num vértice. */
function distantForm(): { points: Vector3[]; edges: [number, number][] } {
  const { nodes, spacing, heights, x, z } = finish(LAND.build(island, 17));
  const { every, shiftX, shiftZ } = groundOf(finish(LAND.build(island, 17)));
  const cells = 2 ** TOP_LEVEL / every;
  const side = (nodes - 1) / cells + 2;
  const node = (k: number, shift: number): number => Math.min(nodes - 1, Math.max(0, cells * k - shift / every));
  const points = Array.from({ length: side * side }, (_, i) => {
    const [column, row] = [node(i % side, shiftX), node(Math.floor(i / side), shiftZ)];
    return new Vector3(x + column * spacing, Math.max(0, unpackHeight(heights[row * nodes + column])), z + row * spacing);
  });
  const edges = points.flatMap((_, i) => {
    const [east, south] = [i % side < side - 1, i + side < side * side];
    return [east && 1, south && side, east && south && side + 1].flatMap((to): [number, number][] => (to ? [[i, i + to]] : []));
  });
  return { points, edges };
}

describe('silhueta do Monte Trovão', () => {
  it('240 triângulos em 1 draw call', () => {
    silhouette.update(around(), at(0, 8000), 0);
    expect(measure(silhouette)).toEqual({ triangles: 240, drawCalls: 1 });
  });

  it('tem o contorno da forma distante, a até 4 px', () => {
    const { points: far, edges: farEdges } = distantForm();
    const attribute = silhouette.geometry.getAttribute('position');
    const points = Array.from({ length: attribute.count }, (_, i) => new Vector3().fromBufferAttribute(attribute, i).add(silhouette.position));
    let worst = 0;
    for (let i = 0; i < 16; i++) {
      const eye = at((i * Math.PI) / 8, (LANDMARK_SWAP[0] + LANDMARK_SWAP[1]) / 2);
      const [own, real] = [skylineOf(points, edgesOf(silhouette.geometry), eye), skylineOf(far, farEdges, eye)];
      for (const [x, y] of real) {
        // Abaixo de 40 m, o pé se dissolve no ar.
        if (y < 7) continue;
        const gap = Math.min(...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((dx) => Math.hypot(dx, y - (own.get(x + dx) ?? -Infinity))));
        worst = Math.max(worst, gap);
      }
    }
    expect(worst).toBeLessThanOrEqual(4);
  });

  it('na troca, ela e a ilha real somam o pontilhado inteiro, também enquanto a ilha carrega', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    const view = around();
    const islands = new Archipelago({ piecesOf: () => [] });
    const step = (distance: number) => {
      const eye = at(1, distance);
      camera.position.copy(eye);
      camera.lookAt(island.x, 5, island.z);
      islands.terrain.landmark = { island, sight: silhouette.sightAt(view, eye) };
      islands.update(camera, atmosphereOf(), mix, 0, 1 / 60);
      const real = islands.terrain.sightOf(island);
      silhouette.update(view, eye, real);
      expect(silhouette.material.uniforms.share.value + real).toBe(1);
      expect(silhouette.visible).toBe(real < 1);
      return real;
    };
    expect(step(5200)).toBe(0);
    // As formas chegam em fatias, e a ilha surge aos poucos: a soma vale em cada quadro.
    for (let i = 0; i < 2000 && step(4750) < 0.5; i++);
    expect(step(4750)).toBeCloseTo(0.5, 5);
    expect(measure(islands.terrain).triangles).toBeGreaterThan(0);
    let last = 1;
    for (let i = 0; i < 200 && step(4390) < 1; i++);
    for (let distance = 4400; distance < 5100; distance += 10) {
      const real = step(distance);
      expect(real).toBeLessThanOrEqual(last);
      expect(last - real).toBeLessThan(0.03);
      last = real;
    }
    expect(last).toBe(0);
  });

  it('a névoa da região não a antecipa; na Tempestade, nenhuma das duas é desenhada', () => {
    const hazy = { coast: 0.35, open: 0.65, storm: 0 };
    expect(silhouette.sightAt(around(hazy), at(0, 4400))).toBe(1);
    const storm = around({ coast: 0, open: 0, storm: 1 });
    expect(silhouette.sightAt(storm, at(0, 3000))).toBe(0);
    silhouette.update(storm, at(0, 3000), 0);
    expect(silhouette.visible).toBe(false);
    expect(silhouette.sightAt(storm, at(0, 360))).toBeGreaterThanOrEqual(0);
  });

  it('o lado de cá é desenhado por último', () => {
    for (const turn of [0, 1.3, 3, 5.5]) {
      const eye = at(turn, 7000);
      silhouette.update(around(), eye, 0);
      const { index, attributes } = silhouette.geometry;
      const nearness = (from: number) => {
        const point = new Vector3().fromBufferAttribute(attributes.position, index!.getX(from));
        return point.setY(0).dot(eye.clone().sub(silhouette.position).setY(0));
      };
      expect(nearness(0)).toBeLessThan(0);
      expect(nearness(index!.count - 6)).toBeGreaterThan(0);
    }
  });
});
