import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY, type QualityLevel } from '../atmosphere/quality';
import { IslandTextures } from '../textures/island-textures';
import { animalsAt, residentsOf } from '../world/animals';
import { ISLANDS, type Island } from '../world/islands';
import { SAMPLE } from '../world/sample-island';
import { ANIMAL_MODELS } from './animal-models';
import { Fauna } from './fauna';
import { Flora } from './flora';
import { MODEL_QUADS } from './models';

const { uniforms } = new IslandTextures();
const T = 31_000_320;
// A ilha de exemplo não está no mapa, e o chão dela aqui é o fundo do mar: só quem voa ou nada tem lugar.
const ISLAND: Island = { ...SAMPLE, id: 'revoada', plants: { patches: [] }, animals: [{ kind: 'gull', x: 0, z: 0, radius: 40, count: 12 }, { kind: 'fish', x: 0, z: 0, radius: 12, count: 8 }] };
const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);

function fly(level: QualityLevel, x: number, t = T): { flora: Flora; fauna: Fauna; next: (t: number) => void } {
  const flora = new Flora(uniforms);
  const fauna = new Fauna(flora);
  flora.limits = QUALITY[level].plants;
  flora.bedReach = QUALITY[level].seabedReach;
  residentsOf(ISLAND);
  camera.position.set(ISLAND.x + x, 5, ISLAND.z);
  const gardens = [{ island: ISLAND, away: Math.max(0, x - 50) }];
  const next = (at: number): void => {
    fauna.reserve(gardens);
    flora.update(camera, gardens, () => 1);
    fauna.update(camera, gardens, at, () => 1);
  };
  next(t);
  return { flora, fauna, next };
}

describe('animais nas malhas', () => {
  it('os modelos cabem na malha deles, com os pés no chão', () => {
    for (const [name, { size, quads }] of Object.entries(ANIMAL_MODELS)) {
      expect(quads.length, name).toBeLessThanOrEqual(MODEL_QUADS[size]);
      const lowest = Math.min(...quads.flatMap(({ corners }) => corners.map(({ at }) => at.y)));
      if (!name.endsWith('Fish')) expect(Math.abs(lowest), name).toBeLessThan(0.02);
      for (const { corners } of quads) for (const { normal, sway } of corners) expect([normal.length(), sway], name).toEqual([expect.closeTo(1, 5), 0]);
    }
  });

  it('gaivotas entram na malha média e os peixes no render submerso, no lugar do relógio', () => {
    const { flora, fauna, next } = fly('high', 30);
    expect(fauna.shown).toEqual({ large: 0, small: 12, wet: 8 });
    const [gull] = animalsAt(ISLAND, T);
    expect(flora.small.data[0]).toBeCloseTo(gull.x - flora.position.x, 3);
    // O quadro seguinte muda os animais, sem refazer as plantas nem somar instâncias.
    const { builds } = flora;
    next(T + 1);
    expect(flora.builds).toBe(builds);
    expect(flora.small.count).toBe(12);
    expect(flora.small.data[0]).toBeCloseTo(animalsAt(ISLAND, T + 1)[0].x - flora.position.x, 3);
  });

  it('no Mar das Brasas os peixes são escuros', () => {
    const tintOf = (island: Island): number => {
      const flora = new Flora(uniforms);
      const fauna = new Fauna(flora);
      flora.limits = QUALITY.high.plants;
      flora.bedReach = QUALITY.high.seabedReach;
      residentsOf(island);
      camera.position.set(island.x + 30, 5, island.z);
      const gardens = [{ island, away: 0 }];
      fauna.reserve(gardens);
      flora.update(camera, gardens, () => 1);
      fauna.update(camera, gardens, T, () => 1);
      expect(flora.wet.count).toBe(8);
      return flora.wet.data[8];
    };
    expect(tintOf({ ...ISLAND, id: 'peixes-escuros', region: 'embers' })).not.toBe(tintOf({ ...ISLAND, id: 'peixes-claros', region: 'palms' }));
  });

  it('o lagarto foge de quem chega perto, só neste cliente, e volta sozinho', () => {
    const island = ISLANDS.find(({ id }) => id === 'pedra-morna')!;
    const flora = new Flora(uniforms);
    const fauna = new Fauna(flora);
    flora.limits = QUALITY.high.plants;
    fauna.asleep = false;
    residentsOf(island);
    const lizard = animalsAt(island, T, false).find(({ kind }) => kind === 'lizard')!;
    const gardens = [{ island, away: 0 }];
    /** Distância do lagarto desenhado mais perto do lugar que o relógio dá a este. */
    const strayed = (away: number, seconds: number): number => {
      camera.position.set(lizard.x + away, lizard.y + 1.7, lizard.z);
      for (let t = 0; t < seconds; t += 1 / 30) {
        fauna.reserve(gardens);
        flora.update(camera, gardens, () => 1);
        fauna.update(camera, gardens, T, () => 1, 1 / 30);
      }
      const { data, count, stride } = flora.large;
      let least = Infinity;
      for (let i = 0; i < count; i++) least = Math.min(least, Math.hypot(data[i * stride] + flora.position.x - lizard.x, data[i * stride + 2] + flora.position.z - lizard.z));
      return least;
    };
    expect(strayed(6, 0.1)).toBeLessThan(0.01);
    expect(strayed(2, 1.5)).toBeGreaterThan(1);
    expect(strayed(14, 20)).toBeLessThan(0.01);
    expect(animalsAt(island, T, false).find(({ id }) => id === lizard.id)).toEqual(lizard);
  });

  it('a faixa enviada à placa de vídeo não se acumula com a malha fora da vista', () => {
    const { flora, next } = fly('high', 30);
    for (let i = 1; i < 50; i++) next(T + i / 60);
    const buffer = (flora.small.geometry.getAttribute('floraPlace') as unknown as { data: { updateRanges: unknown[] } }).data;
    expect(buffer.updateRanges).toHaveLength(1);
  });

  it.each(['low', 'medium', 'high'] as const)('no nível %s, os animais deixam a maior parte da malha para as plantas', (level) => {
    const { flora } = fly(level, 30);
    const { plants } = QUALITY[level];
    expect(flora.reserved.large).toBeLessThanOrEqual(plants.large / 4);
    expect(flora.reserved.small).toBeLessThanOrEqual(plants.small / 4);
    expect(flora.small.count + flora.wet.count).toBeLessThanOrEqual(plants.small);
  });

  it('a gaivota some além de 400 m', () => {
    expect(fly('high', 300).fauna.shown.small).toBeGreaterThan(0);
    expect(fly('high', 520).fauna.shown.small).toBe(0);
  });
});
