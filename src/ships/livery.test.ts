import { Color, type BufferAttribute, type BufferGeometry, type Group, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { paintRunsOf } from '../core/mesh-builder';
import { disposeModel } from '../viewer/showcase';
import { paintShip, type Tints } from './livery';
import { SHIPS } from './index';
import { rungTint } from './paints';
import { buildForeignShip } from './ship-levels';
import { outlineOf } from './ship-outline';
import { shipModel } from './ship-model';
import type { ShipConfig } from './types';

const LEVELS = ['hull', 'sails', 'moving', 'mid', 'far'] as const;
const PLAIN: Tints = { hull: null, trim: null, rungs: null, sails: null, flag: null };
const meshOf = (ship: Group, name: string): Mesh => ship.getObjectByName(name) as Mesh;
const plainOf = (config: ShipConfig, name: (typeof LEVELS)[number]): BufferGeometry =>
  name === 'mid' || name === 'far' ? outlineOf(config, name) : shipModel(config).geometries[name];
const hexAt = (geometry: BufferGeometry, i: number): string => new Color().fromBufferAttribute(geometry.getAttribute('color') as BufferAttribute, i).getHexString();

describe.each(SHIPS)('pintura: $name', (config) => {
  it('a cor de fábrica é a da configuração, e a malha é a de todos', () => {
    const ship = buildForeignShip(config);
    paintShip(ship, PLAIN);
    const { paint, trim } = config.colors;
    const made: Record<string, Color> = { hull: new Color(paint), trim: new Color(trim), rungs: rungTint(trim), sails: new Color('#ffffff') };
    for (const name of LEVELS) {
      const geometry = plainOf(config, name);
      expect(meshOf(ship, name).geometry).toBe(geometry);
      for (const { part, start, count } of paintRunsOf(geometry)) if (made[part]) for (const i of [start, start + count - 1]) expect(hexAt(geometry, i), `${name}: ${part}`).toBe(made[part].getHexString());
    }
    disposeModel(ship);
  });

  it('pintar o costado só muda as faces dele, sem refazer a malha nem tocar no navio igual', () => {
    const [ship, other] = [buildForeignShip(config), buildForeignShip(config)];
    paintShip(ship, { ...PLAIN, hull: new Color('#204060') });
    paintShip(other, { ...PLAIN, hull: new Color('#806020') });
    for (const name of LEVELS) {
      const [plain, own] = [plainOf(config, name), meshOf(ship, name).geometry];
      const painted = new Set(paintRunsOf(plain).filter(({ part }) => part === 'hull').flatMap(({ start, count }) => Array.from({ length: count }, (_, k) => start + k)));
      for (let i = 0; i < plain.getAttribute('color').count; i++) if (hexAt(own, i) !== (painted.has(i) ? '204060' : hexAt(plain, i))) throw new Error(`${name}: vértice ${i}`);
      if (painted.size) expect(hexAt(meshOf(other, name).geometry, [...painted][0])).toBe('806020');
      expect(own.getAttribute('position')).toBe(plain.getAttribute('position'));
    }
    disposeModel(ship);
    disposeModel(other);
  });
});
