import { Box3, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY, type QualityLevel } from '../atmosphere/quality';
import { measure } from '../core/measure';
import { SUBMERGED_LAYER } from '../ocean/water-passes';
import { ISLAND_DATA_BYTES, IslandTextures } from '../textures/island-textures';
import type { Island } from '../world/islands';
import { HABITS, PLANT_KINDS, plantsOf } from '../world/plants';
import { SAMPLE } from '../world/sample-island';
import { Flora, packTint, type Instances } from './flora';
import { SWAP } from './flora-material';
import { MODEL_QUADS, SKINS, type Model, type SkinName } from './models';
import { PLANT_FORMS, PLANT_MODELS, type PlantModelName } from './plant-models';

const TRIANGLES = { large: 96, small: 24, card: 2 } as const;
const { uniforms } = new IslandTextures();
const models = Object.entries(PLANT_MODELS) as [PlantModelName, Model][];

/** Mata fechada até a praia, com capim por toda parte: pede mais do que cabe em qualquer nível. */
const JUNGLE: Island = {
  ...SAMPLE, id: 'mata-fechada', trails: [], finds: [], digs: [], plaza: undefined,
  plants: { patches: [{ kinds: 'tree', x: 0, z: 0, radius: 180, every: 40 }, { kinds: { fern: 2, bush: 1 }, x: 0, z: 0, radius: 180, every: 20 }, { kinds: 'grass', x: 0, z: 0, radius: 180, every: 12 }, { kinds: 'coral', x: 0, z: 0, radius: 230, every: 25 }] },
};
const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
const seeAll = () => 1;

function floraFor(level: QualityLevel): Flora {
  const flora = new Flora(uniforms);
  const { plants, plantReach, seabedReach } = QUALITY[level];
  flora.limits = plants;
  flora.reach = plantReach;
  flora.bedReach = seabedReach;
  return flora;
}
const look = (flora: Flora, dx: number, dz: number, y = 8, islands = [JUNGLE]): void => {
  camera.position.set(SAMPLE.x + dx, y, SAMPLE.z + dz);
  camera.lookAt(SAMPLE.x, y - 2, SAMPLE.z + 1);
  flora.jump();
  flora.update(camera, islands.map((island) => ({ island, away: 0 })), seeAll);
};
/** Lugar e alcance de cada instância. */
const listOf = ({ data, count, stride }: Instances) => Array.from({ length: count }, (_, i) => ({ x: data[i * stride], y: data[i * stride + 1], z: data[i * stride + 2], from: data[i * stride + 6], to: data[i * stride + 7] }));

describe('modelos', () => {
  it('cabem em 64 KiB, e cada um na sua malha', () => {
    const { book } = new Flora(uniforms);
    expect(book.bytes).toBeLessThanOrEqual(ISLAND_DATA_BYTES.models);
    console.info(`Modelos: ${(book.bytes / 1024).toFixed(1)} KiB, ${models.length} modelos`);
    for (const [name, { size, quads }] of models) {
      expect(quads.length, name).toBeGreaterThan(0);
      expect(quads.length, name).toBeLessThanOrEqual(MODEL_QUADS[size]);
    }
  });

  it('têm números que cabem na textura, normais unitárias e pele dentro do recorte', () => {
    for (const [name, { quads }] of models) {
      for (const { skin, corners } of quads) {
        const { w, h, wrap } = SKINS[skin];
        for (const { at, normal, u, v, sway, shade } of corners) {
          expect(at.toArray().every((n) => Math.abs(n) < 32), name).toBe(true);
          expect(normal.length(), name).toBeCloseTo(1, 5);
          expect(Math.max(Math.abs(u), Math.abs(v)), name).toBeLessThan(2047);
          if (wrap === 'clamp') expect(u >= 0 && u <= w && v >= 0 && v <= h, name).toBe(true);
          expect(sway >= 0 && sway <= 2.55 && shade >= 0 && shade <= 1, name).toBe(true);
          // O pé não se move.
          if (at.y <= 0) expect(sway, name).toBe(0);
        }
      }
    }
  });

  it('toda espécie tem forma, e as três de uma árvore têm a mesma altura e largura', () => {
    const boxOf = (name: PlantModelName): Box3 => new Box3().setFromPoints(PLANT_MODELS[name].quads.flatMap(({ corners }) => corners.map(({ at }) => at)));
    for (const kind of PLANT_KINDS) {
      const { models, seen } = PLANT_FORMS[kind];
      if (models.length === 1) {
        expect(seen, kind).toBeGreaterThan(0);
        continue;
      }
      expect(models.map((name) => PLANT_MODELS[name].size)).toEqual(['large', 'small', 'card']);
      const [near, ...others] = models.map(boxOf);
      for (const other of others) {
        expect(other.max.y / near.max.y, kind).toBeGreaterThan(0.85);
        expect(other.max.y / near.max.y, kind).toBeLessThan(1.25);
        expect((other.max.x - other.min.x) / (near.max.x - near.min.x), kind).toBeGreaterThan(0.75);
        expect((other.max.x - other.min.x) / (near.max.x - near.min.x), kind).toBeLessThan(1.25);
      }
      // O tronco que barra o corpo não passa do que se vê.
      expect(HABITS[kind].trunk!.height).toBeLessThan(near.max.y);
    }
  });

  it('a pele tingida guarda recorte, comportamento e tinta no mesmo lugar', () => {
    const { data } = new Flora(uniforms).book.texture.image as { data: Int16Array };
    const at = (name: SkinName): number => data[4 * (Object.keys(SKINS) as SkinName[]).indexOf(name) + 3] & 0xffff;
    expect(at('treeCrown')).toBe(0x8880);
    expect(at('windTreeFar')).toBe(0x8883);
    expect(at('scrubCrown')).toBe(0x76f0);
  });

  it('a tinta cabe num número só', () => {
    const packed = packTint(1, 0.5, 2);
    expect([packed % 256, Math.floor(packed / 256) % 256, Math.floor(packed / 65536)]).toEqual([128, 64, 255]);
    expect(Math.fround(packed)).toBe(packed);
  });
});

describe('malhas', () => {
  it.each(['low', 'medium', 'high'] as const)('no nível %s, nada passa do teto, com um draw call por malha', (level) => {
    const flora = floraFor(level);
    const { large, small, card } = QUALITY[level].plants;
    for (const [dx, dz, y] of [[0, 0, 3], [0, 60, 35], [150, 0, 4], [230, 0, 6], [600, 0, 6]]) {
      look(flora, dx, dz, y);
      expect(flora.large.count).toBeLessThanOrEqual(large);
      expect(flora.small.count + flora.wet.count).toBeLessThanOrEqual(small);
      expect(flora.card.count).toBeLessThanOrEqual(card);
      for (const [mesh, triangles] of [[flora.large, TRIANGLES.large], [flora.small, TRIANGLES.small], [flora.card, TRIANGLES.card]] as const) {
        if (mesh.count > 0) expect(measure(mesh)).toEqual({ triangles: mesh.count * triangles, drawCalls: 1 });
      }
    }
    look(flora, 0, 0, 3);
    expect(flora.large.count).toBeGreaterThan(large * 0.5);
    expect(measure(flora).drawCalls).toBeLessThanOrEqual(4);
  });

  it('passando do teto, saem as mais distantes, e toda árvore à vista tem ao menos uma forma', () => {
    const flora = floraFor('low');
    look(flora, 0, 60, 35);
    const forms = [flora.large, flora.small, flora.card].flatMap(listOf);
    const plants = plantsOf(JUNGLE);
    let trees = 0;
    const shown = new Set(forms.map(({ x, z }) => `${x.toFixed(2)} ${z.toFixed(2)}`));
    for (let i = 0; i < plants.count; i++) {
      if (PLANT_KINDS[plants.kind[i]] !== 'tree') continue;
      // Bem dentro da vista: à frente, num ângulo menor que o da câmera.
      const [x, z] = [plants.x[i], plants.z[i] - 60];
      if (z > -20 || Math.abs(x) > -z * 0.8) continue;
      trees++;
      expect(shown.has(`${x.toFixed(2)} ${z.toFixed(2)}`)).toBe(true);
    }
    expect(trees).toBeGreaterThan(100);
    // Onde uma forma acaba, a outra já está inteira.
    const { large, small } = flora.shown;
    expect(large).toBeLessThanOrEqual(QUALITY.low.plantReach.large);
    expect(small).toBeGreaterThanOrEqual(large);
    const away = ({ x, y, z }: { x: number; y: number; z: number }) => Math.hypot(x, y - 35, z);
    const near = new Map(listOf(flora.large).map((one) => [`${one.x} ${one.z}`, one]));
    for (const one of [...listOf(flora.small), ...listOf(flora.card)]) {
      if (one.from === 0 || away(one) >= one.from) continue;
      if (one.from === large) expect(away(one) < large - SWAP - 2 || near.has(`${one.x} ${one.z}`)).toBe(true);
    }
  });

  it('a lista só é refeita com 2 m andados ou 5° girados', () => {
    const flora = floraFor('high');
    look(flora, 100, 0);
    const garden = [{ island: JUNGLE, away: 0 }];
    const builds = flora.builds;
    camera.position.x += 1.5;
    camera.rotateY(0.05);
    expect(flora.update(camera, garden, seeAll)).toBe(false);
    camera.rotateY(0.05);
    expect(flora.update(camera, garden, seeAll)).toBe(true);
    camera.position.x += 2.5;
    expect(flora.update(camera, garden, seeAll)).toBe(true);
    expect(flora.builds).toBe(builds + 2);
    // A ilha que surge em pontilhado também pede lista nova.
    expect(flora.update(camera, garden, () => 0.5)).toBe(true);
  });

  it('o coral só entra no render submerso, até onde a água deixa ver', () => {
    const flora = floraFor('low');
    look(flora, 215, 0, 4);
    expect(flora.wet.layers.mask).toBe(1 << SUBMERGED_LAYER);
    expect(flora.wet.count).toBeGreaterThan(0);
    for (const { x, z } of listOf(flora.wet)) expect(Math.hypot(x, z)).toBeLessThan(QUALITY.low.seabedReach + 1);
    flora.underwater = true;
    expect(flora.wet.layers.isEnabled(0)).toBe(true);
  });

  it('longe do centro do mapa, a placa de vídeo só vê posições pequenas', () => {
    const flora = floraFor('high');
    look(flora, 230, 0);
    for (const { x, z } of listOf(flora.card)) expect(Math.hypot(x, z)).toBeLessThan(500);
    expect(flora.uniforms.floraEye.value.length()).toBeLessThan(10);
  });

  it('ilha fora da vista e ilha sem plantas não custam nada', () => {
    const flora = floraFor('high');
    look(flora, 100, 0, 8, [{ ...SAMPLE, plants: undefined }]);
    expect(measure(flora)).toEqual({ triangles: 0, drawCalls: 0 });
    flora.update(camera, [{ island: JUNGLE, away: 0 }], () => 0);
    expect(measure(flora)).toEqual({ triangles: 0, drawCalls: 0 });
  });
});
