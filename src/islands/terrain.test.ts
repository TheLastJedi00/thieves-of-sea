import { PerspectiveCamera } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { measure } from '../core/measure';
import { underwater } from '../atmosphere/underwater';
import { SUBMERGED_LAYER } from '../ocean/water-passes';
import { ISLAND_DATA_BYTES } from '../textures/island-textures';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import { SOIL_KINDS } from '../world/soil';
import { finish } from '../world/work-queue';
import { Archipelago } from './archipelago';
import { FORMS } from './loader';
import { FORMS_WIDTH, SHEET_BYTES, SheetTextures } from './sheet-textures';
import { REGION_LOOKS, REGION_ORDER } from './soil-looks';
import { PATCH_TRIANGLES, washAt } from './terrain';

const noon = shownDay(steadyHour('noon'), 0);
const clear = atmosphereAt(noon, { coast: 1, open: 0, storm: 0 });
const storm = atmosphereAt(noon, { coast: 0, open: 0, storm: 1 });
const one = ISLANDS.find(({ id }) => id === 'papagaio-rei')!;

describe('texturas das folhas', () => {
  it('cada forma tem lugar próprio, dentro da textura', () => {
    let end = 0;
    for (const size of [1, 2]) {
      for (let slot = 0; slot < FORMS[size].slots; slot++) {
        const [heights] = SheetTextures.placeOf(size, slot);
        expect(heights).toBe(end);
        end = heights + FORMS[size].nodes ** 2;
      }
    }
    const { width, height } = new SheetTextures().uniforms.terrainForms.value.image;
    expect(width).toBe(FORMS_WIDTH);
    expect(end).toBeLessThanOrEqual(width * height);
  });

  it('gastam o que o orçamento das ilhas prevê', () => {
    expect(ISLAND_DATA_BYTES.sheets).toBe(SHEET_BYTES.sheets);
    expect(ISLAND_DATA_BYTES.distant).toBe(SHEET_BYTES.distant);
  });

  it('guardam as alturas e os solos no lugar que o shader lê', () => {
    const textures = new SheetTextures();
    for (const [size, { nodes, slots }] of FORMS.entries()) {
      const sheet = finish(LAND.build(one, nodes));
      const slot = slots - 1;
      textures.put(size, slot, sheet);
      const [heights, soils] = SheetTextures.placeOf(size, slot);
      const { terrainSheets, terrainForms, terrainSheetSoils, terrainFormSoils } = textures.uniforms;
      const [from, soilFrom] = size === 0 ? [heights * nodes ** 2, soils * sheet.soil.length] : [heights, soils];
      const stored = (size === 0 ? terrainSheets : terrainForms).value.image.data as Int16Array;
      const painted = (size === 0 ? terrainSheetSoils : terrainFormSoils).value.image.data as Uint8Array;
      expect(stored.subarray(from, from + nodes ** 2)).toEqual(sheet.heights);
      expect(painted.subarray(soilFrom, soilFrom + sheet.soil.length)).toEqual(sheet.soil);
    }
  });
});

describe('terreno', () => {
  let islands: Archipelago;
  const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
  const look = (away: number, atmosphere = clear): void => {
    camera.position.set(one.x + one.radius + away, 5, one.z);
    camera.lookAt(one.x, 5, one.z);
    islands.arrive();
    islands.update(camera, atmosphere, { coast: 1, open: 0, storm: 0 }, 31_000_000, 1 / 60);
  };
  const [ground, seabed] = [() => islands.terrain.getObjectByName('ground')!, () => islands.terrain.getObjectByName('seabed')!];

  beforeAll(() => {
    islands = new Archipelago();
  });

  it('é um draw call no quadro e outro no render submerso, com todas as instâncias contadas', () => {
    look(20);
    expect(measure(ground()).drawCalls).toBe(1);
    expect(measure(ground()).triangles % PATCH_TRIANGLES).toBe(0);
    expect(measure(ground()).triangles).toBeGreaterThan(5000);
    expect(measure(seabed()).drawCalls).toBe(1);
    // As peças da ilha, penduradas no terreno, têm os próprios.
    expect(measure(islands.terrain).drawCalls - measure(islands.pieces).drawCalls).toBe(2);
    expect(seabed().layers.mask).toBe(1 << SUBMERGED_LAYER);
    expect(ground().layers.mask).toBe(1);
  });

  it('o fundo do mar só entra no quadro com a câmera debaixo d\'água', () => {
    look(20);
    const above = measure(ground()).triangles;
    islands.terrain.underwater = true;
    look(20);
    expect(measure(ground()).triangles).toBeGreaterThan(above);
    // Além da costa ainda há baixio, e lá se vê o fundo, mesmo com 10 m de alcance.
    const murky = underwater(clear, { mix: { coast: 0, open: 0, storm: 1 }, color: [0, 0.1, 0.1] }, 2);
    look(one.shoal - 5, murky);
    expect(measure(ground()).triangles).toBeGreaterThan(0);
    look(one.shoal + 30, murky);
    expect(measure(ground()).triangles).toBe(0);
    islands.terrain.underwater = false;
    look(400);
    expect(measure(seabed()).triangles).toBe(0);
  });

  it('na Tempestade, a ilha além da névoa não custa nada', () => {
    look(300, storm);
    expect(measure(islands.terrain)).toEqual({ triangles: 0, drawCalls: 0 });
    expect(islands.terrain.sightOf(one)).toBe(0);
    look(60, storm);
    expect(islands.terrain.sightOf(one)).toBe(1);
  });

  it('a origem da malha fica junto do olho, em metro inteiro', () => {
    look(20);
    const { x, z } = islands.terrain.position;
    expect(Math.hypot(x - camera.position.x, z - camera.position.z)).toBeLessThan(1);
    expect([x, z].every(Number.isInteger)).toBe(true);
  });

  it('toda classe de solo tem aparência', () => {
    for (const region of REGION_ORDER) for (const kind of SOIL_KINDS[region]) expect(REGION_LOOKS[region].soils[kind], `${kind} em ${region}`).toBeDefined();
  });

  it('a areia molhada fica entre 0 e 0,35 m, e volta a cada 7 s', () => {
    for (let t = 31_000_000; t < 31_000_014; t += 0.1) {
      expect(washAt(t)).toBeGreaterThan(0);
      expect(washAt(t)).toBeLessThanOrEqual(0.351);
      expect(washAt(t + 7)).toBeCloseTo(washAt(t), 5);
    }
  });
});
