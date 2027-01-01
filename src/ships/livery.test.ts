import { Color, Mesh, type BufferAttribute, type BufferGeometry, type Group, type Material } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { paintRunsOf } from '../core/mesh-builder';
import { PLAIN, wear, type Livery } from '../economy/livery';
import { emblemSpot } from '../textures/emblem-art';
import type { EmblemUniforms } from '../textures/surface-material';
import { disposeModel } from '../viewer/showcase';
import { applyLivery } from './livery';
import { EMBLEMS, SWATCHES } from './livery-looks';
import { SHIPS } from './index';
import { rungTint, type LiveryPaint } from './paints';
import { emblemSails } from './parts/rig';
import { NO_EMBLEM, SAIL_EMBLEM_ATTRIBUTE } from './sail-shape';
import { buildForeignShip } from './ship-levels';
import { outlineOf } from './ship-outline';
import { shipModel } from './ship-model';
import type { ShipConfig } from './types';

const LEVELS = ['hull', 'sails', 'moving', 'mid', 'far'] as const;
const meshOf = (ship: Group, name: string): Mesh => ship.getObjectByName(name) as Mesh;
const colorsOf = (geometry: BufferGeometry): Float32Array => geometry.getAttribute('color').array as Float32Array;
const plainOf = (config: ShipConfig, name: (typeof LEVELS)[number]): BufferGeometry =>
  name === 'mid' || name === 'far' ? outlineOf(config, name) : shipModel(config).geometries[name];
const emblemOf = (ship: Group, name: string): EmblemUniforms => (meshOf(ship, name).material as Material).userData.surfaceUniforms;

/** Para cada vértice, a parte da pintura em que ele está. */
function partsOf(geometry: BufferGeometry): (string | null)[] {
  const parts = Array.from<string | null>({ length: geometry.getAttribute('position').count }).fill(null);
  for (const { part, start, count } of paintRunsOf(geometry)) parts.fill(part, start, start + count);
  return parts;
}

describe.each(SHIPS)('pintura: $name', (config) => {
  let ship: Group;
  beforeAll(() => {
    ship = buildForeignShip(config);
  });

  it('cada nível sabe onde estão as partes que se pintam', () => {
    const wanted: Record<(typeof LEVELS)[number], LiveryPaint[]> = {
      hull: ['hull', 'trim', 'rungs'],
      sails: ['sails', 'flag'],
      moving: ['trim'],
      mid: ['hull', 'trim', 'sails', 'flag'],
      far: ['hull', 'sails', 'flag'],
    };
    for (const name of LEVELS) expect([...new Set(partsOf(plainOf(config, name)))], name).toEqual(expect.arrayContaining(wanted[name]));
  });

  it('a cor de graça é a da configuração, e não cria malha alguma', () => {
    const { paint, trim } = config.colors;
    const made = { hull: new Color(paint), trim: new Color(trim), rungs: rungTint(trim), sails: new Color('#ffffff') };
    applyLivery(ship, PLAIN);
    for (const name of LEVELS) {
      const geometry = plainOf(config, name);
      expect(meshOf(ship, name).geometry).toBe(geometry);
      const colors = geometry.getAttribute('color') as BufferAttribute;
      partsOf(geometry).forEach((part, i) => {
        if (!part || part === 'flag') return;
        const tint = made[part as keyof typeof made];
        if (Math.abs(colors.getX(i) - tint.r) + Math.abs(colors.getY(i) - tint.g) + Math.abs(colors.getZ(i) - tint.b) > 1e-5) throw new Error(`${name}: ${part} no vértice ${i}`);
      });
    }
  });

  it.each(['hull', 'trim', 'sails', 'flag'] as const)('trocar %s só muda as faces dela', (look) => {
    applyLivery(ship, wear(PLAIN, look, 1));
    const tint = new Color(SWATCHES[look][0].color);
    const wanted: Partial<Record<string, Color>> = look === 'trim' ? { trim: tint, rungs: rungTint(tint) } : { [look]: tint };
    for (const name of LEVELS) {
      const before = colorsOf(plainOf(config, name));
      const after = colorsOf(meshOf(ship, name).geometry);
      partsOf(plainOf(config, name)).forEach((part, i) => {
        const now = [...after.subarray(3 * i, 3 * i + 3)];
        const expected = (part && wanted[part]?.toArray()) || [...before.subarray(3 * i, 3 * i + 3)];
        if (now.some((value, k) => Math.abs(value - expected[k]) > 1e-5)) throw new Error(`${name}: ${part} no vértice ${i}`);
      });
    }
    applyLivery(ship, PLAIN);
    for (const name of LEVELS) expect(colorsOf(meshOf(ship, name).geometry)).toEqual(colorsOf(plainOf(config, name)));
  });

  it('a malha não se refaz: só a cor é deste navio, e sai da memória com ele', () => {
    const own = buildForeignShip(config);
    applyLivery(own, wear(PLAIN, 'set', 1));
    const first = LEVELS.map((name) => meshOf(own, name).geometry);
    applyLivery(own, wear(PLAIN, 'set', 2));
    LEVELS.forEach((name, i) => {
      const plain = plainOf(config, name);
      expect(meshOf(own, name).geometry).toBe(first[i]);
      expect(Object.keys(first[i].attributes).sort()).toEqual(Object.keys(plain.attributes).sort());
      for (const [key, attribute] of Object.entries(first[i].attributes)) expect(attribute === plain.attributes[key], key).toBe(key !== 'color');
    });
    // Quem ouve depois, como o Three.js, só encontra a cor: o resto é dos outros navios.
    const left: string[][] = [];
    for (const geometry of first) geometry.addEventListener('dispose', () => left.push(Object.keys(geometry.attributes)));
    disposeModel(own);
    expect(left).toEqual(LEVELS.map(() => ['color']));
    for (const name of LEVELS) expect(Object.keys(plainOf(config, name).attributes).length).toBeGreaterThan(5);
  });

  it('dois navios iguais têm cores e emblemas diferentes', () => {
    const other = buildForeignShip(config);
    applyLivery(ship, wear(wear(PLAIN, 'hull', 2), 'emblem', 3));
    applyLivery(other, wear(wear(PLAIN, 'hull', 5), 'emblem', 7));
    expect(colorsOf(meshOf(ship, 'hull').geometry)).not.toEqual(colorsOf(meshOf(other, 'hull').geometry));
    for (const name of ['sails', 'mid']) {
      expect(emblemOf(ship, name).sailEmblem.value.toArray()).toEqual([...emblemSpot('ray'), 1]);
      expect(emblemOf(other, name).sailEmblem.value.toArray()).toEqual([...emblemSpot('whale'), 1]);
      expect(emblemOf(other, name).sailEmblemInk.value).toEqual(new Color(EMBLEMS[6].color));
    }
    // No vulto, não há emblema.
    expect(emblemOf(other, 'far').sailEmblem.value.z).toBe(0);
    applyLivery(ship, PLAIN);
    expect(emblemOf(ship, 'sails').sailEmblem.value.z).toBe(0);
    disposeModel(other);
  });

  it('o emblema inteiro cabe nas velas dele, e só nelas: a maior ou, no Galeão, as duas gáveas', () => {
    for (const name of ['sails', 'mid'] as const) {
      const geometry = plainOf(config, name);
      const at = geometry.getAttribute(SAIL_EMBLEM_ATTRIBUTE) as BufferAttribute;
      const uv = geometry.getAttribute('surfaceUv') as BufferAttribute;
      const bySail = new Map<string, number[]>();
      for (let i = 0; i < at.count; i++) if (at.getX(i) !== NO_EMBLEM[0]) bySail.set(`${at.getX(i)},${at.getY(i)}`, [...(bySail.get(`${at.getX(i)},${at.getY(i)}`) ?? []), i]);
      expect(bySail.size).toBe(config.id === 'galleon' ? 2 : 1);
      for (const inside of bySail.values()) {
        // Os triângulos da vela cobrem os quatro cantos do emblema.
        const [cx, cy] = [at.getX(inside[0]), at.getY(inside[0])];
        for (const [dx, dy] of [[-1.25, -1.25], [1.25, -1.25], [1.25, 1.25], [-1.25, 1.25]]) {
          const [x, y] = [cx + dx, cy + dy];
          let covered = false;
          for (let k = 0; k < inside.length; k += 3) {
            const [a, b, c] = [0, 1, 2].map((j) => [uv.getX(inside[k + j]) - x, uv.getY(inside[k + j]) - y]);
            const sides = [a[0] * b[1] - a[1] * b[0], b[0] * c[1] - b[1] * c[0], c[0] * a[1] - c[1] * a[0]];
            covered ||= sides.every((s) => s >= -1e-6) || sides.every((s) => s <= 1e-6);
          }
          expect(covered, `${name}: canto ${dx}, ${dy}`).toBe(true);
        }
      }
    }
    expect(emblemSails(config).map(({ type }) => type)).toEqual(config.id === 'galleon' ? ['square', 'square'] : ['gaff']);
  });
});

it('vestir o Galeão inteiro leva até 5 ms', () => {
  const config = SHIPS.find(({ id }) => id === 'galleon')!;
  const ship = buildForeignShip(config);
  const sets: Livery[] = [1, 2, 3, 4].map((n) => wear(PLAIN, 'set', n));
  const times = Array.from({ length: 24 }, (_, i) => {
    const from = performance.now();
    applyLivery(ship, sets[i % 4]);
    return performance.now() - from;
  });
  const middle = [...times].sort((a, b) => a - b)[12];
  console.log(`Vestir o Galeão: ${times[0].toFixed(2)} ms na primeira vez, ${middle.toFixed(2)} ms nas seguintes`);
  expect(middle).toBeLessThan(5);
});
