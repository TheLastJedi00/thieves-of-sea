import { describe, expect, it } from 'vitest';
import { ISLANDS, type Island } from './islands';
import { landWith, type Land } from './land';
import { describeLandNav, summitOf } from './land-suite';
import { lavaEdge } from './lava';
import { describePlants, plantProblems } from './plant-suite';
import { CAIRNS, canopyShade, CLEAR, HABITS, PASSAGE, PLANT_KINDS, plantsAmong, plantsOf, trunksOf, type PlantKind, type Plants } from './plants';
import { SAMPLE } from './sample-island';
import { CRAG_ISLE } from './sample-crags';
import { pathDistance } from './path';
import { GROTTO, inGrotto, SAMPLE_GROTTO, SAMPLE_SOLIDS } from './sample-solids';
import { soilNode } from './soil';
import { solidsOf, type SolidPiece } from './solids';
import { reliefOf } from './terrain';

const ALONE = { pieces: [], obstacles: [] };
const count = (plants: Plants, ...kinds: PlantKind[]): number => plants.kind.reduce((sum, kind) => sum + Number(kinds.includes(PLANT_KINDS[kind])), 0);
const nearest = (plants: Plants, x: number, z: number, keep = (_: PlantKind) => true): number =>
  plants.x.reduce((least, px, i) => (keep(PLANT_KINDS[plants.kind[i]]) ? Math.min(least, Math.hypot(SAMPLE.x + px - x, SAMPLE.z + plants.z[i] - z)) : least), Infinity);

describePlants('ilha de exemplo', [SAMPLE]);
const land = landWith([SAMPLE]);
describeLandNav('ilha de exemplo com plantas', [SAMPLE], {
  land,
  solids: solidsOf(reliefOf([SAMPLE]), land, { pieces: SAMPLE_SOLIDS.pieces, obstacles: [(island) => trunksOf(island, plantsAmong(island, SAMPLE_SOLIDS))] }),
  goals: (island) => [summitOf(island, land)],
});

describePlants('paredões de exemplo', [CRAG_ISLE]);

describe('plantas', () => {
  it('marcos de pedra ao longo do caminho principal, ao lado dele e nunca nele', () => {
    const plants = plantsOf(CRAG_ISLE);
    const cairns = Array.from(plants.x, (x, i) => ({ x, z: plants.z[i], kind: PLANT_KINDS[plants.kind[i]] })).filter(({ kind }) => kind === 'cairn');
    expect(cairns.length).toBeGreaterThan(5);
    for (const { x, z } of cairns) {
      const away = Math.min(...CRAG_ISLE.climbs!.map(({ path }) => pathDistance(path, x, z)));
      expect(away).toBeGreaterThan(CAIRNS.beside - 0.2);
      expect(away).toBeLessThan(CAIRNS.beside + 0.1);
    }
  });

  it('pedra larga e tronco caído nascem com chão andável em toda a volta', () => {
    const island: Island = { ...SAMPLE, id: 'pedras-largas', plants: { patches: [{ kinds: { boulder: 1, log: 1 }, x: 0, z: 0, radius: 200, every: 20 }] } };
    const [plants, land] = [plantsOf(island), landWith([island])];
    expect(plants.count).toBeGreaterThan(50);
    for (let i = 0; i < plants.count; i++) {
      const radius = HABITS[PLANT_KINDS[plants.kind[i]]].trunk!.radius * plants.size[i];
      for (let k = 0; k < 12 && radius > 0.5; k++) {
        const [dx, dz] = [(radius + 0.25) * Math.sin((Math.PI * k) / 6), (radius + 0.25) * Math.cos((Math.PI * k) / 6)];
        expect(land.slopeAt(island.x + plants.x[i] + dx, island.z + plants.z[i] + dz)).toBeLessThan((36 * Math.PI) / 180);
      }
    }
  });

  it('são as mesmas em toda carga', () => {
    const [once, again] = [plantsAmong(SAMPLE, ALONE), plantsAmong({ ...SAMPLE }, ALONE)];
    expect(again).toEqual(once);
    expect(plantsOf(SAMPLE)).toBe(plantsOf(SAMPLE));
    // Outra ilha, outro sorteio.
    expect(plantsAmong({ ...SAMPLE, id: 'outra' }, ALONE).x).not.toEqual(once.x);
  });

  it('a densidade é a da mancha', () => {
    const every = 60;
    const forest: Island = { ...SAMPLE, id: 'mata', trails: [], finds: [], digs: [], plaza: undefined, plants: { patches: [{ kinds: 'tree', x: 60, z: -60, radius: 60, every }] } };
    const area = Math.PI * 60 ** 2;
    const trees = count(plantsAmong(forest, ALONE), 'tree');
    expect(trees).toBeGreaterThan((0.7 * area) / every);
    expect(trees).toBeLessThan((1.05 * area) / every);
  });

  it('uma mancha sem lugar e uma planta que não coube são acusadas', () => {
    const wrong: Island = { ...SAMPLE, id: 'errada', plants: { patches: [{ kinds: 'coral', x: 20, z: -85, radius: 20, every: 20 }], spots: [{ kind: 'palm', x: 0, z: 0 }] } };
    expect(plantProblems(wrong)).toEqual([expect.stringContaining('posta em (0, 0)'), expect.stringContaining('mancha 0 vazia')]);
  });

  it('cada uma na altura em que vive, com os tamanhos pedidos', () => {
    const all = [plantsOf(SAMPLE), plantsOf(CRAG_ISLE)];
    for (const kind of PLANT_KINDS) expect(all.reduce((sum, plants) => sum + count(plants, kind), 0), kind).toBeGreaterThan(0);
    for (const plants of all) plants.kind.forEach((kind, i) => {
      const { lowest, highest, size } = HABITS[PLANT_KINDS[kind]];
      expect(plants.y[i]).toBeGreaterThanOrEqual(lowest - 1e-4);
      expect(plants.y[i]).toBeLessThanOrEqual(highest);
      expect(plants.size[i]).toBeGreaterThanOrEqual(Math.min(1, size[0]) - 1e-4);
      expect(plants.size[i]).toBeLessThanOrEqual(size[1] + 1e-4);
    });
  });

  it('nada nasce na boca da gruta, mas a mata cobre o salão, debaixo da terra', () => {
    const plants = plantsAmong(SAMPLE, SAMPLE_SOLIDS);
    const [mouth, hall] = [inGrotto(3), inGrotto((GROTTO.corridor + GROTTO.hall.end) / 2)];
    expect(nearest(plants, mouth.x, mouth.z)).toBeGreaterThan(3);
    expect(nearest(plants, hall.x, hall.z)).toBeLessThan(5);
  });

  it('nada nasce sobre uma ruína', () => {
    const ruin: SolidPiece = { ...SAMPLE_GROTTO, id: 'ilha-de-exemplo.ruina', kind: 'ruin', holes: [], x: SAMPLE.x + 60, z: SAMPLE.z - 70 };
    const sources = { pieces: [() => [ruin]], obstacles: [] };
    // A 20 m da origem, no meio do corredor.
    const [x, z] = [ruin.x + 20 * Math.sin(ruin.heading), ruin.z - 20 * Math.cos(ruin.heading)];
    expect(nearest(plantsAmong(SAMPLE, ALONE), x, z)).toBeLessThan(2);
    expect(nearest(plantsAmong(SAMPLE, sources), x, z)).toBeGreaterThan(GROTTO.half);
  });

  it('uma peça pode ler o solo, que traz a sombra das copas', () => {
    const sources = {
      pieces: [(_: Island, land: Land) => {
        land.soilAt(SAMPLE.x + 20, SAMPLE.z - 85);
        return [];
      }],
      obstacles: [],
    };
    expect(plantsAmong(SAMPLE, sources).kind).toEqual(plantsAmong(SAMPLE, ALONE).kind);
    // Numa ilha do mapa, com naufrágio e mata, o laço passaria pelo solo de verdade.
    const isle = ISLANDS.find(({ id }) => id === 'areia-mansa')!;
    expect(plantsOf(isle).kind.length).toBeGreaterThan(0);
  });

  it('troncos e pedras barram; folhagem e coral, não', () => {
    const plants = plantsOf(SAMPLE);
    const trunks = trunksOf(SAMPLE);
    expect(trunks).toHaveLength(plants.count - count(plants, 'fern', 'bush', 'grass', 'flowers', 'coral', 'burntGrass', 'redFern', 'heather', 'succulent', 'sulfur', 'moorHeather', 'heathGrass', 'kelp'));
    for (const { x, z, y0, y1, radius } of trunks) {
      const ground = land.terrainAt(x, z);
      expect(y0).toBeLessThan(ground);
      // Do chão, só se sobe em pedra larga; o que não tem lugar para o pé é alto demais para um salto.
      expect(radius > 0.5 || y1 - ground > 1.3).toBe(true);
    }
    expect(PASSAGE).toBeGreaterThan(0.5);
  });

  it('nada nasce a menos de 4 m da lava viva', () => {
    const lava = [{ points: [[30, -120], [50, -80]], width: 3 }, { points: [[0, -60]], width: 8 }] as const;
    const wild: Island = { ...SAMPLE, id: 'em-brasa', region: 'embers', soils: [], lava, plants: { patches: [{ kinds: { snag: 1, windTree: 1, heather: 3 }, x: 20, z: -85, radius: 60, every: 5 }] } };
    const plants = plantsAmong(wild, ALONE);
    let nearby = Infinity;
    plants.x.forEach((x, i) => (nearby = Math.min(nearby, lavaEdge(lava, x, plants.z[i]))));
    expect(nearby).toBeGreaterThanOrEqual(CLEAR.lava);
    expect(nearby).toBeLessThan(CLEAR.lava + 2);
  });

  it('o vento de sempre entorta uma mancha inteira para o mesmo lado', () => {
    const blown: Island = { ...SAMPLE, id: 'ventosa', plants: { patches: [{ kinds: 'windTree', x: 20, z: -85, radius: 60, every: 40, lean: 90 }] } };
    const { turn } = plantsAmong(blown, ALONE);
    expect(turn.length).toBeGreaterThan(50);
    for (const one of turn) expect(Math.abs(one - Math.PI / 2)).toBeLessThan(0.36);
  });

  it('as copas escurecem o solo embaixo delas, e só ele', () => {
    const paint = canopyShade(SAMPLE)!;
    const plants = plantsOf(SAMPLE);
    const sand = soilNode('palms', 'sand');
    const shadeAt = (x: number, z: number): number => (paint({ x, z, height: 3, slope: 0 }, sand) & 31) / 31;
    const tree = plants.kind.indexOf(PLANT_KINDS.indexOf('tree'));
    expect(shadeAt(SAMPLE.x + plants.x[tree], SAMPLE.z + plants.z[tree])).toBeGreaterThan(0.8);
    expect(shadeAt(SAMPLE.x, SAMPLE.z + 20)).toBe(0);
    expect(canopyShade({ ...SAMPLE, id: 'nua', plants: undefined })).toBeNull();
  });
});
