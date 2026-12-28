import { Box3, LineSegments, Mesh, Ray, Triangle, Vector3, type Group } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { measure } from '../core/measure';
import { SURFACES, surfaceLayer } from '../textures/surfaces';
import { SHIPS, buildShip } from './index';
import { HullShape, PLANK } from './hull-shape';
import { detailScale } from './layout';
import { PartContext } from './parts/context';
import { buildGroundTackle } from './parts/anchor';
import { HEAD_RAIL_S } from './parts/bow';
import { buildHull } from './parts/hull';
import { buildCannons } from './parts/cannons';
import { WHEEL, buildHelmAndRudder } from './parts/fittings';
import { mastTop } from './parts/rig';
import type { ShipConfig } from './types';

/** Orçamento de triângulos por navio (spec 006). */
const TRIANGLE_BUDGET: Record<string, number> = {
  sloop: 5000,
  brigantine: 8500,
  galleon: 15000,
};
const MAX_DRAW_CALLS = 5;

const geometryOf = (ship: Group, name: string) => (ship.getObjectByName(name) as Mesh).geometry;

/**
 * Razão entre o comprimento de cada aresta em UV (metros de textura) e no mundo. Com a
 * densidade fixa de 64 px/m, a razão ideal é 1 em todas as superfícies.
 */
function uvDensityRatios(ship: Group, name: string, include: (triangle: number) => boolean = () => true): number[] {
  const geometry = geometryOf(ship, name);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute(SURFACE_UV_ATTRIBUTE);
  const a = new Vector3();
  const b = new Vector3();
  const ratios: number[] = [];
  for (let t = 0; t < position.count; t += 3) {
    if (!include(t)) continue;
    for (const [i, j] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
      const world = a.fromBufferAttribute(position, i).distanceTo(b.fromBufferAttribute(position, j));
      if (world < 0.05) continue;
      ratios.push(Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j)) / world);
    }
  }
  return ratios.sort((x, y) => x - y);
}

const quantile = (sorted: number[], q: number) => sorted[Math.floor(q * (sorted.length - 1))];

/** Folga mínima entre qualquer vela e o convés abaixo dela. */
const SAIL_CLEARANCE = 0.3;

/** Volume do timoneiro: a roda do timão e o corpo de quem a segura. A origem é a roda, não o anchor `helm`. */
function helmsmanVolume(config: ShipConfig, shape: HullShape): Box3 {
  const y = shape.deckY(config.helm.s);
  const z = shape.z(config.helm.s);
  return new Box3(new Vector3(-0.85, y, z - 0.55), new Vector3(0.85, y + 2.25, z + 0.95));
}

/** Se o segmento de `a` a `b` atravessa a caixa (recorte do segmento pelos três pares de planos). */
function segmentHitsBox(a: Vector3, b: Vector3, box: Box3): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-9) {
      if (a[axis] < box.min[axis] || a[axis] > box.max[axis]) return false;
      continue;
    }
    const enter = (box.min[axis] - a[axis]) / d;
    const leave = (box.max[axis] - a[axis]) / d;
    t0 = Math.max(t0, Math.min(enter, leave));
    t1 = Math.min(t1, Math.max(enter, leave));
  }
  return t0 <= t1;
}

/**
 * Eixos das retrancas, caranguejas e vergas, derivados da configuração como em `parts/rig.ts`.
 * Na malha `hull` elas se misturam ao próprio timão, então não dá para testá-las pelos triângulos.
 */
function sparSegments(config: ShipConfig, shape: HullShape): { name: string; a: Vector3; b: Vector3 }[] {
  return config.masts.flatMap((mast, i) => {
    const base = shape.mainDeckY(mast.s);
    const z = shape.z(mast.s);
    return mast.sails.flatMap((sail) => {
      const y0 = base + sail.bottom;
      const y1 = base + sail.top;
      if (sail.type === 'square') {
        const half = sail.width / 2 + 0.3;
        const zYard = z - mast.radius - 0.15;
        return [{ name: `verga ${i}`, a: new Vector3(-half, y1, zYard), b: new Vector3(half, y1, zYard) }];
      }
      if (sail.type === 'lateen') {
        return [{ name: `verga latina ${i}`, a: new Vector3(0, y0, z - sail.length * 0.3), b: new Vector3(0, y1, z + sail.length * 0.7) }];
      }
      return [
        { name: `retranca ${i}`, a: new Vector3(0, y0, z), b: new Vector3(0, y0, z + sail.length + 0.3) },
        { name: `carangueja ${i}`, a: new Vector3(0, y1, z), b: new Vector3(0, y1 + sail.peakRise, z + sail.length * 0.85) },
      ];
    });
  });
}

const trianglesOf = (ship: Group, name: string): Triangle[] => {
  const position = geometryOf(ship, name).getAttribute('position');
  const at = (i: number) => new Vector3().fromBufferAttribute(position, i);
  return Array.from({ length: position.count / 3 }, (_, t) => new Triangle(at(3 * t), at(3 * t + 1), at(3 * t + 2)));
};

/** Posições das peças fixas e móveis de um contexto. */
const everything = (ctx: PartContext) => mergeGeometries([ctx.solid, ctx.moving].map((b) => b.toGeometry()));

const anchorNames = (ship: Group) => ship.getObjectByName('anchors')!.children.map((a) => a.name);

describe.each(SHIPS.map((config) => [config.name, config] as const))('%s', (_name, config) => {
  const ship = buildShip(config);
  const cost = measure(ship);

  it('respeita o orçamento de triângulos', () => {
    expect(TRIANGLE_BUDGET[config.id]).toBeDefined();
    expect(cost.triangles).toBeGreaterThan(0);
    expect(cost.triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET[config.id]);
  });

  it(`usa no máximo ${MAX_DRAW_CALLS} draw calls`, () => {
    expect(cost.drawCalls).toBeLessThanOrEqual(MAX_DRAW_CALLS);
    expect(ship.getObjectByName('hull')).toBeInstanceOf(Mesh);
    expect(ship.getObjectByName('sails')).toBeInstanceOf(Mesh);
    expect(ship.getObjectByName('rigging')).toBeInstanceOf(LineSegments);
  });

  it('expõe os pontos de referência', () => {
    const names = anchorNames(ship);
    expect(names).toContain('helm');
    expect(names).toContain('deck');
    expect(names).toContain('capstan');
    config.masts.forEach((_, i) => expect(names).toContain(`mast_top_${i}`));
    expect(names.filter((n) => n.startsWith('anchor_'))).toHaveLength(config.anchors);
    const cannons = names.filter((n) => n.startsWith('cannon_'));
    expect(cannons).toHaveLength(config.cannons.perSide * 2);
    expect(new Set(names).size).toBe(names.length);
  });

  it('toda face usa uma camada válida do catálogo', () => {
    for (const name of ['hull', 'sails', 'moving']) {
      const layers = Array.from(geometryOf(ship, name).getAttribute(SURFACE_LAYER_ATTRIBUTE).array);
      expect(layers.length).toBe(geometryOf(ship, name).getAttribute('position').count);
      expect(layers.every((l) => Number.isInteger(l) && l >= 0 && l < SURFACES.length), name).toBe(true);
    }
    const sailLayers = new Set(geometryOf(ship, 'sails').getAttribute(SURFACE_LAYER_ATTRIBUTE).array);
    expect(sailLayers.has(surfaceLayer('canvas'))).toBe(true);
  });

  it('mantém a densidade de textura em ~64 px/m', () => {
    for (const name of ['hull', 'sails', 'moving']) {
      // As carnes e a panela são pequenas e curvas, com a pele inteira num recorte: a distorção é aceita.
      const layer = geometryOf(ship, name).getAttribute(SURFACE_LAYER_ATTRIBUTE);
      const ratios = uvDensityRatios(ship, name, (t) => layer.getX(t) !== surfaceLayer('items'));
      expect(quantile(ratios, 0.5), `${name} mediana`).toBeGreaterThan(0.97);
      expect(quantile(ratios, 0.5), `${name} mediana`).toBeLessThan(1.03);
      expect(quantile(ratios, 0.05), `${name} p5`).toBeGreaterThan(0.85);
      expect(quantile(ratios, 0.95), `${name} p95`).toBeLessThan(1.15);
    }
  });

  it('mantém a densidade de textura nas bochechas da proa, acima d\'água', () => {
    const geometry = geometryOf(ship, 'hull');
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const side = new Set(['hullTar', 'hullPlanks', 'hullPaint'].map((n) => surfaceLayer(n as never)));
    const bow = new HullShape(config).z(0.75);
    // Abaixo d'água, as fiadas convergem na quilha e a distorção é aceita (skill threejs-modelagem, seção 4).
    const visible = (i: number) => position.getZ(i) < bow && position.getY(i) > -0.25;
    const ratios = uvDensityRatios(ship, 'hull', (t) => side.has(layer.getX(t)) && [t, t + 1, t + 2].every(visible));
    expect(ratios.length).toBeGreaterThan(100);
    expect(quantile(ratios, 0.5)).toBeGreaterThan(0.97);
    expect(quantile(ratios, 0.5)).toBeLessThan(1.03);
    expect(quantile(ratios, 0.05)).toBeGreaterThan(0.85);
    expect(quantile(ratios, 0.95)).toBeLessThan(1.15);
  });

  it('as normais da ponta da proa apontam para vante', () => {
    const shape = new HullShape(config);
    const geometry = geometryOf(ship, 'hull');
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const side = new Set(['hullPlanks', 'hullPaint'].map((n) => surfaceLayer(n as never)));
    let checked = 0;
    for (let i = 0; i < position.count; i++) {
      // Só o costado, à vante da antepara do castelo de proa.
      if (!side.has(layer.getX(i)) || shape.sAtZ(position.getZ(i), position.getY(i)) < 0.9) continue;
      expect(normal.getZ(i)).toBeLessThan(0);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('tem talhamar à frente da roda de proa, abaixo do gurupés', () => {
    const shape = new HullShape(config);
    const geometry = geometryOf(ship, 'hull');
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const wood = surfaceLayer('darkWood');
    const bowspritY = (z: number) => {
      const y = shape.mainDeckY(1) + 0.4;
      return y + (shape.zAt(1, y) - z) * Math.tan((config.bowsprit.angle * Math.PI) / 180);
    };
    let reach = 0;
    for (let i = 0; i < position.count; i++) {
      const [y, z] = [position.getY(i), position.getZ(i)];
      const ahead = shape.zAt(1, y) - z;
      if (layer.getX(i) !== wood || ahead < 0.4) continue;
      expect(y).toBeLessThan(bowspritY(z));
      reach = Math.max(reach, ahead);
    }
    expect(reach).toBeGreaterThanOrEqual(config.hull.bow.beak);
  });

  it('o costado tem normais voltadas para fora', () => {
    const geometry = geometryOf(ship, 'hull');
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const hullLayers = new Set([surfaceLayer('hullTar'), surfaceLayer('hullPlanks'), surfaceLayer('hullPaint')]);
    let checked = 0;
    for (let i = 0; i < position.count; i++) {
      if (!hullLayers.has(layer.getX(i)) || Math.abs(normal.getX(i)) < 0.3 || Math.abs(position.getX(i)) < 0.3) continue;
      expect(Math.sign(normal.getX(i))).toBe(Math.sign(position.getX(i)));
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('põe as arestas e as trocas de superfície do costado nas frestas das tábuas', () => {
    const shape = new HullShape(config);
    // Sem os vãos, que cortam as células que atravessam sem mexer nas outras.
    const side = new MeshBuilder();
    buildHull(side, shape, config.colors);
    const geometry = side.toGeometry();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute(SURFACE_UV_ATTRIBUTE);
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const sideLayers = new Set(['hullTar', 'hullPlanks', 'hullPaint', 'trim'].map((n) => surfaceLayer(n as never)));
    let checked = 0;
    for (let t = 0; t < position.count; t += 3) {
      const vertices = [t, t + 1, t + 2];
      const onSide = vertices.every((i) => {
        const s = (shape.length / 2 - position.getZ(i)) / shape.length;
        return sideLayers.has(layer.getX(i)) && s > 0.32 && s < 0.74 && Math.abs(position.getX(i)) > 0.3 && Math.abs(normal.getX(i)) > 0.3;
      });
      if (!onSide) continue;
      for (const i of vertices) {
        const s = (shape.length / 2 - position.getZ(i)) / shape.length;
        // O alcatrate é a borda presa do costado: não cai numa fresta.
        if (position.getY(i) > shape.gunwaleY(s) - 0.05) continue;
        const planks = uv.getY(i) / PLANK;
        expect(Math.abs(planks - Math.round(planks)), `v = ${uv.getY(i)}`).toBeLessThan(1e-3);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('a borda do piche corre pelas fiadas e pelas diagonais, sem degrau na vertical', () => {
    const geometry = geometryOf(ship, 'hull');
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((c) => c.toFixed(4)).join();
    const edgesOf = (surface: 'hullTar' | 'hullPlanks') => {
      const edges = new Map<string, { run: number; rise: number }>();
      for (let t = 0; t < position.count; t += 3) {
        if (layer.getX(t) !== surfaceLayer(surface)) continue;
        for (const [i, j] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
          const run = Math.abs(position.getZ(i) - position.getZ(j));
          edges.set([key(i), key(j)].sort().join('|'), { run, rise: Math.abs(position.getY(i) - position.getY(j)) });
        }
      }
      return edges;
    };
    const planks = edgesOf('hullPlanks');
    const border = [...edgesOf('hullTar')].filter(([edge]) => planks.has(edge));
    expect(border.length).toBeGreaterThan(20);
    // Um degrau seria uma aresta que sobe de uma fiada a outra dentro da mesma caverna.
    for (const [edge, { run, rise }] of border) expect(run, `degrau em ${edge}`).toBeGreaterThanOrEqual(rise * 0.35);
  });

  it('canhões apontam para fora do casco', () => {
    const anchors = ship.getObjectByName('anchors')!;
    for (const anchor of anchors.children.filter((a) => a.name.startsWith('cannon_'))) {
      const facing = new Vector3(0, 0, 1).applyQuaternion(anchor.quaternion);
      expect(Math.sign(facing.x)).toBe(Math.sign(anchor.position.x));
      expect(Math.abs(facing.x)).toBeCloseTo(1);
    }
  });

  it('nenhuma vela, retranca, verga ou cabo invade o volume do timoneiro', () => {
    const shape = new HullShape(config);
    const volume = helmsmanVolume(config, shape);
    const hits = trianglesOf(ship, 'sails').filter((triangle) => volume.intersectsTriangle(triangle));
    expect(hits.length, 'triângulos de velas').toBe(0);

    // Raio das vergas em `parts/rig.ts`: a caixa cresce o raio, e o eixo é testado como segmento.
    const radius = 0.07 + 0.04 * detailScale(config);
    const grown = volume.clone().expandByScalar(radius);
    const spars = sparSegments(config, shape);
    expect(spars.length).toBeGreaterThan(0);
    for (const { name, a, b } of spars) expect(segmentHitsBox(a, b, grown), name).toBe(false);

    const rope = (ship.getObjectByName('rigging') as LineSegments).geometry.getAttribute('position');
    for (let i = 0; i < rope.count; i += 2) {
      const a = new Vector3().fromBufferAttribute(rope, i);
      const b = new Vector3().fromBufferAttribute(rope, i + 1);
      expect(segmentHitsBox(a, b, volume), `cabo de z = ${a.z.toFixed(2)} a ${b.z.toFixed(2)}`).toBe(false);
    }
  });

  it('o timão deixa a vista da proa livre: aro até 1,55 m, manetes até 1,75 m e nada no meio acima do aro', () => {
    const shape = new HullShape(config);
    const ctx = new PartContext(config, shape);
    buildHelmAndRudder(ctx);
    const position = everything(ctx).getAttribute('position');
    const deck = shape.deckY(config.helm.s);
    const heights = (include: (x: number) => boolean) =>
      Array.from({ length: position.count }, (_, i) => i).filter((i) => include(Math.abs(position.getX(i)))).map((i) => position.getY(i) - deck);
    expect(WHEEL.hub + WHEEL.rim).toBeLessThanOrEqual(1.55 + 1e-9);
    expect(WHEEL.hub + WHEEL.handle).toBeLessThanOrEqual(1.75 + 1e-9);
    expect(Math.max(...heights(() => true))).toBeLessThanOrEqual(1.75);
    // Meia espessura do aro acima do eixo dele.
    expect(Math.max(...heights((x) => x < 0.15))).toBeLessThanOrEqual(1.55 + 0.04);
  });

  it('os canhões têm a culatra fechada e a carreta apoiada no piso, dentro do casco', () => {
    const shape = new HullShape(config);
    const ctx = new PartContext(config, shape);
    buildCannons(ctx);
    const geometry = ctx.moving.toGeometry();
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const floorAt = (s: number) => (config.cannons.style === 'deck' ? shape.mainDeckY(s) : ctx.layout.holdFloorY(s));
    const p = new Vector3();
    for (let i = 0; i < position.count; i++) {
      if (layer.getX(i) !== surfaceLayer('darkWood')) continue;
      p.fromBufferAttribute(position, i);
      const s = shape.sAtZ(p.z, p.y);
      expect(Math.abs(p.x)).toBeLessThan(shape.halfWidthAt(s, p.y) - 0.02);
      expect(p.y - floorAt(s)).toBeGreaterThan(-0.03);
    }
    const at = (i: number) => new Vector3().fromBufferAttribute(position, i);
    const triangles = Array.from({ length: position.count / 3 }, (_, t) => [at(3 * t), at(3 * t + 1), at(3 * t + 2)]);
    for (const { hullX, y, z, scale } of ctx.layout.cannons) {
      for (const side of [1, -1]) {
        // De dentro do navio, um pouco fora do eixo, o olhar para na culatra (e não no fundo do tubo).
        const ray = new Ray(new Vector3(side * (hullX - 2 * scale), y + 0.06 * scale, z + 0.01), new Vector3(side, 0, 0));
        const hits = triangles.flatMap(([a, b, c]) => (ray.intersectTriangle(a, b, c, false, p) ? [Math.abs(p.x)] : []));
        expect(Math.min(...hits)).toBeLessThan(hullX - 1.1 * scale);
      }
    }
  });

  it('as âncoras pendem para fora do costado, acima da água e à ré do beque', () => {
    const shape = new HullShape(config);
    const ctx = new PartContext(config, shape);
    buildGroundTackle(ctx);
    const position = everything(ctx).getAttribute('position');
    const { capstan } = ctx.layout;
    const p = new Vector3();
    let hanging = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      const s = shape.sAtZ(p.z, p.y);
      // O cabrestante fica no eixo do convés, e o turco atravessa a borda acima dele.
      const cathead = shape.underCastle(s) ? shape.deckY(s) : shape.gunwaleY(s) - 0.05;
      if (Math.hypot(p.x, p.z - capstan.position.z) < capstan.reach + 0.1 || p.y > cathead) continue;
      const where = `(${p.toArray().map((c) => c.toFixed(2)).join(', ')})`;
      expect(Math.abs(p.x) - shape.halfWidthAt(s, p.y), where).toBeGreaterThan(0.03);
      expect(p.y, where).toBeGreaterThan(0.5);
      expect(p.z, where).toBeGreaterThan(shape.zAt(HEAD_RAIL_S, p.y) + 0.1);
      hanging++;
    }
    expect(hanging).toBeGreaterThan(100 * config.anchors);
  });

  it('nenhuma vela atravessa o cesto da gávea nem o parapeito dele', () => {
    const shape = new HullShape(config);
    const sails = trianglesOf(ship, 'sails');
    for (const mast of config.masts) {
      const top = mastTop(mast, detailScale(config));
      if (!top) continue;
      const y = shape.mainDeckY(mast.s) + top.height;
      const z = shape.z(mast.s) + top.offset;
      const half = top.radius * Math.cos(Math.PI / 8);
      const box = new Box3(new Vector3(-half, y, z - half), new Vector3(half, y + top.rail, z + half));
      expect(sails.filter((triangle) => box.intersectsTriangle(triangle)).length, `cesto em s = ${mast.s}`).toBe(0);
    }
  });

  it('todo cabo começa e termina preso a uma peça ou vela', () => {
    const solids = [...trianglesOf(ship, 'hull'), ...trianglesOf(ship, 'moving'), ...trianglesOf(ship, 'sails')];
    const rope = (ship.getObjectByName('rigging') as LineSegments).geometry.getAttribute('position');
    const p = new Vector3();
    const closest = new Vector3();
    for (let i = 0; i < rope.count; i++) {
      p.fromBufferAttribute(rope, i);
      const gap = Math.min(...solids.map((triangle) => triangle.closestPointToPoint(p, closest).distanceTo(p)));
      expect(gap, `ponta em (${p.toArray().map((c) => c.toFixed(2)).join(', ')})`).toBeLessThan(0.15);
    }
  });

  it(`toda vela fica pelo menos ${SAIL_CLEARANCE} m acima do convés mais alto`, () => {
    const shape = new HullShape(config);
    // O convés tem degraus nos castelos: amostra o interior dos triângulos, não só os vértices.
    const steps = 12;
    const p = new Vector3();
    let lowest = Infinity;
    for (const { a, b, c } of trianglesOf(ship, 'sails')) {
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          p.copy(a).multiplyScalar(steps - i - j).addScaledVector(b, i).addScaledVector(c, j).divideScalar(steps);
          // Com a proa lançada, o convés passa de `z(1)`: o `s` sai da altura do convés ali.
          const s = shape.sAtZ(p.z, shape.deckY(shape.sAtZ(p.z)));
          if (p.z <= shape.length / 2 && p.z >= shape.zAt(1, shape.deckY(1))) lowest = Math.min(lowest, p.y - shape.deckY(s));
        }
      }
    }
    expect(lowest).toBeGreaterThanOrEqual(SAIL_CLEARANCE);
    expect(lowest).toBeLessThan(Infinity);
  });

  it('tem o tamanho previsto, com proa em -Z e geometria válida', () => {
    const hull = ship.getObjectByName('hull') as Mesh;
    const box = new Box3().setFromBufferAttribute(hull.geometry.getAttribute('position') as never);
    const { length, beam } = config.hull;
    // O gurupés passa da proa; o leme e a lanterna sobre o espelho inclinado, da popa.
    expect(box.max.z).toBeGreaterThanOrEqual(length / 2);
    expect(box.max.z).toBeLessThan(length / 2 + 2.25);
    expect(box.min.z).toBeLessThan(-length / 2);
    expect(box.max.x).toBeGreaterThanOrEqual(beam / 2 - 0.01);
    // As vergas das velas redondas passam do costado.
    const widestYard = Math.max(0, ...config.masts.flatMap((m) => m.sails.map((sail) => (sail.type === 'square' ? sail.width : 0))));
    expect(box.max.x).toBeLessThan(Math.max(beam / 2 + 1.5, widestYard / 2 + 0.5));
    for (const name of ['hull', 'sails', 'rigging']) {
      const positions = (ship.getObjectByName(name) as Mesh).geometry.getAttribute('position').array;
      expect(Array.from(positions).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('navios', () => {
  it('são distinguíveis pelo porte e número de mastros', () => {
    const lengths = SHIPS.map((s) => s.hull.length);
    const masts = SHIPS.map((s) => s.masts.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(new Set(masts).size).toBe(SHIPS.length);
  });

  it('informam triângulos de cada navio', () => {
    const report = Object.fromEntries(SHIPS.map((c) => [c.id, measure(buildShip(c)).triangles]));
    console.info('Triângulos por navio:', report);
    expect(Object.keys(report)).toHaveLength(SHIPS.length);
  });
});
