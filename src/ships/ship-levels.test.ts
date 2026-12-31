import { Matrix4, Vector3, type BufferGeometry, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { measure } from '../core/measure';
import { surfaceLayer } from '../textures/surfaces';
import { buildShip, SHIPS } from './index';
import type { ShipUserData } from './build-ship';
import { FURLED_ATTRIBUTE } from './parts/context';
import { PART_ATTRIBUTE } from './part-poses';
import { SAIL_BULGE_ATTRIBUTE } from './sail-shape';
import { chooseLevels, LEVEL_REACH, LEVEL_SLACK, type SeenShip, type ShipLevel } from './ship-level';
import { buildForeignShip, LEVEL_FADE } from './ship-levels';
import { shipModel } from './ship-model';
import { outlineOf, prepareModels } from './ship-outline';
import type { ShipConfig } from './types';

const BUDGET = { mid: 2500, far: 400 } as const;
/** Pixels por radiano numa tela de 1080 linhas, com o FOV do jogo. */
const PIXELS = 1080 / 2 / Math.tan(((75 / 2) * Math.PI) / 180);

/** Os vértices de pano, como texto: lugar aberto, lugar recolhido, bojo e peça. */
function canvasOf(geometry: BufferGeometry): Set<string> {
  const layers = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
  const attributes = ['position', FURLED_ATTRIBUTE, SAIL_BULGE_ATTRIBUTE, PART_ATTRIBUTE].map((name) => geometry.getAttribute(name));
  const points = new Set<string>();
  for (let i = 0; i < layers.count; i++) {
    if (layers.getX(i) !== surfaceLayer('canvas')) continue;
    points.add(attributes.map((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k).toFixed(3)).join()).join(' '));
  }
  return points;
}

/** O vulto de lado, em blocos de `size` metros: quais têm alguma coisa. */
function shadowOf(geometries: readonly BufferGeometry[], size: number): Set<string> {
  const filled = new Set<string>();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const geometry of geometries) {
    const p = geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, i + k).divideScalar(size));
      const area = (b.z - a.z) * (c.y - a.y) - (c.z - a.z) * (b.y - a.y);
      if (Math.abs(area) < 1e-9) continue;
      for (let z = Math.floor(Math.min(a.z, b.z, c.z)); z <= Math.max(a.z, b.z, c.z); z++) {
        for (let y = Math.max(Math.floor(Math.min(a.y, b.y, c.y)), 0); y <= Math.max(a.y, b.y, c.y); y++) {
          const [pz, py] = [z + 0.5, y + 0.5];
          const u = ((pz - a.z) * (c.y - a.y) - (c.z - a.z) * (py - a.y)) / area;
          const v = ((b.z - a.z) * (py - a.y) - (pz - a.z) * (b.y - a.y)) / area;
          if (u >= 0 && v >= 0 && u + v <= 1) filled.add(`${z},${y}`);
        }
      }
    }
  }
  return filled;
}

const solids = (config: ShipConfig): BufferGeometry[] => {
  const { hull, sails, moving } = shipModel(config).geometries;
  return [hull, sails, moving];
};

describe.each(SHIPS.map((config) => [config.name, config] as const))('%s visto de longe', (_, config) => {
  it('cabe no orçamento de cada nível, com 1 draw call', () => {
    const ship = buildForeignShip(config);
    const { levels } = ship.userData as ShipUserData;
    for (const level of ['mid', 'far'] as const) {
      levels!.level = null;
      levels!.show(0, level, 0);
      levels!.show(1, level, 0);
      const { triangles, drawCalls } = measure(ship);
      console.log(`${config.name} ${level}: ${triangles} triângulos`);
      expect(triangles).toBeLessThanOrEqual(BUDGET[level]);
      expect(drawCalls).toBe(1);
    }
  });

  it('no nível médio, tem as velas do navio inteiro: abertas, recolhidas e com o vento', () => {
    const full = canvasOf(shipModel(config).geometries.sails);
    const mid = canvasOf(outlineOf(config, 'mid'));
    expect(mid.size).toBeGreaterThan(20);
    expect([...full].filter((point) => !mid.has(point))).toEqual([]);
    expect(mid.size).toBe(full.size);
  });

  it('no vulto, cada vela vai de canto a canto como a do navio inteiro', () => {
    const far = canvasOf(outlineOf(config, 'far'));
    const full = canvasOf(shipModel(config).geometries.sails);
    const corners = [...far].filter((point) => full.has(point));
    const count = config.masts.reduce((sum, { sails }) => sum + sails.reduce((n, { type }) => n + (type === 'lateen' ? 3 : 4), 0), 0) + (config.jib ? 3 : 0);
    expect(corners.length).toBeGreaterThanOrEqual(count);
  });

  it('usa só peças móveis do navio inteiro e não deixa vértice inválido', () => {
    const { partNames } = shipModel(config);
    for (const level of ['mid', 'far'] as const) {
      const geometry = outlineOf(config, level);
      for (const name of ['position', 'normal', SURFACE_UV_ATTRIBUTE, FURLED_ATTRIBUTE, SAIL_BULGE_ATTRIBUTE]) {
        expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite), `${level} ${name}`).toBe(true);
      }
      const rows = geometry.getAttribute(PART_ATTRIBUTE).array;
      expect(Math.max(...rows)).toBeLessThan(partNames.length);
    }
  });

  // O erro de um bloco no contorno é o do próprio bloco: abaixo do pixel, ninguém o vê.
  it.each([
    ['mid', LEVEL_REACH.full, 0.93],
    ['far', LEVEL_REACH.mid, 0.88],
    ['far', 1000, 0.92],
    ['far', 2400, 0.94],
  ] as const)('o nível %s, a %i m, tem a silhueta do inteiro', (level, distance, alike) => {
    const block = Math.max((1.5 * distance) / PIXELS, 0.3);
    const full = shadowOf(solids(config), block);
    const seen = shadowOf([outlineOf(config, level)], block);
    const both = [...full].filter((key) => seen.has(key)).length;
    const overlap = both / (full.size + seen.size - both);
    console.log(`${config.name} ${level} a ${distance} m: ${(overlap * 100).toFixed(1)}%`);
    expect(overlap).toBeGreaterThan(alike);
  });
});

describe('modelos divididos', () => {
  it('navios do mesmo tipo usam as mesmas malhas, com poses, luzes e pontos próprios', () => {
    const [config] = SHIPS;
    const [a, b] = [buildShip(config), buildForeignShip(config)];
    const meshOf = (ship: typeof a, name: string) => ship.getObjectByName(name) as Mesh;
    for (const name of ['hull', 'sails', 'moving', 'glass']) {
      expect(meshOf(a, name).geometry).toBe(meshOf(b, name).geometry);
      expect(meshOf(a, name).material).not.toBe(meshOf(b, name).material);
    }
    const [mine, theirs] = [a, b].map((ship) => (ship.userData as ShipUserData).parts);
    mine.poses.move('helm_wheel', new Matrix4().makeScale(2, 2, 2));
    expect(theirs.poses.matrix('helm_wheel').elements[0]).toBe(1);
    const [here, there] = [a, b].map((ship) => ship.getObjectByName('helm')!);
    expect(here).not.toBe(there);
    expect(there.userData.direction).toBeInstanceOf(Vector3);
  });

  it('a preparação anda em passos e deixa tudo pronto', () => {
    expect([...prepareModels(SHIPS)]).toHaveLength(SHIPS.length * 3);
    const started = performance.now();
    buildForeignShip(SHIPS[2]);
    expect(performance.now() - started, 'ms para um navio que chega').toBeLessThan(30);
  });
});

describe('nível de cada navio', () => {
  const ship = (distance: number, level: ShipLevel | null = null, aboard = false): SeenShip => ({ distance, level, aboard });

  it('segue a distância', () => {
    expect(chooseLevels([ship(100), ship(300), ship(900)])).toEqual(['full', 'mid', 'far']);
    expect(chooseLevels([])).toEqual([]);
  });

  it('só um navio é inteiro: o mais próximo', () => {
    expect(chooseLevels([ship(90), ship(40), ship(60)])).toEqual(['mid', 'full', 'mid']);
  });

  it('ou aquele em que o jogador está, mesmo com outro ao lado', () => {
    expect(chooseLevels([ship(10, 'full'), ship(25, 'mid', true)])).toEqual(['mid', 'full']);
  });

  it('tem folga na volta: na beira do limite, não troca a cada quadro', () => {
    const edge = LEVEL_REACH.full * (1 + (LEVEL_SLACK - 1) / 2);
    expect(chooseLevels([ship(edge, 'full')])).toEqual(['full']);
    expect(chooseLevels([ship(edge, 'mid')])).toEqual(['mid']);
    expect(chooseLevels([ship(LEVEL_REACH.full * LEVEL_SLACK + 1, 'full')])).toEqual(['mid']);
    const verge = LEVEL_REACH.mid * (1 + (LEVEL_SLACK - 1) / 2);
    expect(chooseLevels([ship(verge, 'mid')])).toEqual(['mid']);
    expect(chooseLevels([ship(verge, 'far')])).toEqual(['far']);
    expect(chooseLevels([ship(LEVEL_REACH.mid * LEVEL_SLACK + 1, 'mid')])).toEqual(['far']);
  });

  it('o inteiro só cede a vez a um bem mais perto', () => {
    expect(chooseLevels([ship(50, 'full'), ship(47, 'mid')])).toEqual(['full', 'mid']);
    expect(chooseLevels([ship(50, 'full'), ship(40, 'mid')])).toEqual(['mid', 'full']);
  });
});

describe('troca de nível', () => {
  const levelsOf = () => (buildForeignShip(SHIPS[0]).userData as ShipUserData).levels!;
  const shown = (levels: ReturnType<typeof levelsOf>) => (['full', 'mid', 'far'] as const).filter((level) => levels.draws(level));

  it('começa direto no nível e, ao trocar, mostra os dois só enquanto um dá lugar ao outro', () => {
    const levels = levelsOf();
    levels.show(1, 'mid', 0);
    expect(shown(levels)).toEqual(['mid']);
    levels.show(1, 'far', 0.01);
    levels.show(1, 'far', LEVEL_FADE / 2);
    expect(shown(levels)).toEqual(['mid', 'far']);
    levels.show(1, 'far', LEVEL_FADE);
    expect(shown(levels)).toEqual(['far']);
  });

  it('some por inteiro na névoa e, sem ser visto, troca na hora', () => {
    const levels = levelsOf();
    levels.show(1, 'far', 0);
    levels.show(0, 'far', 0.1);
    expect(shown(levels)).toEqual([]);
    levels.show(0.5, 'mid', 0.01);
    expect(shown(levels)).toEqual(['mid']);
  });
});
