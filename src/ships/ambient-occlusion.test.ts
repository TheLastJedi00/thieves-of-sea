import { Color, Vector3, type BufferGeometry, type Group, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE, SURFACE_LAYER_ATTRIBUTE, v3 } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import { bakeAmbientOcclusion } from './ambient-occlusion';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';

const SIDES = [SURFACE_AO_ATTRIBUTE, SURFACE_AO_BACK_ATTRIBUTE];
const PAINT = { layer: 0, tint: new Color('#ffffff') };

const geometryOf = (ship: Group, name: string): BufferGeometry => (ship.getObjectByName(name) as Mesh).geometry;
const values = (geometry: BufferGeometry, name: string) => [...geometry.getAttribute(name).array];
const mean = (list: readonly number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;

describe('bakeAmbientOcclusion', () => {
  const bake = (build: (b: MeshBuilder) => void) => {
    const b = new MeshBuilder();
    build(b);
    const geometry = b.toGeometry();
    const before = [...geometry.getAttribute('position').array];
    bakeAmbientOcclusion(geometry.getAttribute('position').array, [geometry]);
    expect([...geometry.getAttribute('position').array]).toEqual(before);
    return SIDES.map((name) => values(geometry, name));
  };

  it('uma caixa fechada é clara por fora e escura por dentro', () => {
    const [front, back] = bake((b) => b.box(v3(0, 0, 0), v3(2, 2, 2), PAINT));
    expect(Math.min(...front)).toBe(1);
    expect(Math.max(...back)).toBe(0);
  });

  it('uma face solta vê o céu inteiro dos dois lados, em qualquer inclinação', () => {
    for (const lift of [0, 1, 5]) {
      const [front, back] = bake((b) => b.quad(v3(0, 0, 0), v3(2, 0, 0), v3(2, lift, 2), v3(0, lift, 2), PAINT));
      expect(Math.min(...front, ...back)).toBe(1);
    }
  });

  it('o pé de uma parede escurece o piso, e a outra ponta dele continua clara', () => {
    const [front] = bake((b) => {
      b.quad(v3(0, 0, 0), v3(0, 0, 2), v3(2, 0, 2), v3(2, 0, 0), PAINT);
      b.quad(v3(0, 0, -20), v3(0, 0, 20), v3(0, 20, 20), v3(0, 20, -20), PAINT);
    });
    expect(front[0]).toBeLessThan(0.65);
    expect(front[2]).toBeGreaterThan(front[0]);
  });
});

describe.each(SHIPS.map((c) => [c.name, c] as const))('Oclusão de ambiente: %s', (_name, config) => {
  const ship = buildShip(config);
  const hull = geometryOf(ship, 'hull');
  const { roomAt } = ship.userData as ShipUserData;

  it('tem valores entre 0 e 1 em todas as malhas; velas e vidros ficam a céu aberto', () => {
    for (const name of ['hull', 'moving', 'sails', 'glass']) {
      const geometry = geometryOf(ship, name);
      for (const side of SIDES) {
        const list = values(geometry, side);
        expect(list).toHaveLength(geometry.getAttribute('position').count);
        expect(list.every((v) => v >= 0 && v <= 1), `${name} ${side}`).toBe(true);
        if (name === 'sails' || name === 'glass') expect(Math.min(...list)).toBe(1);
      }
    }
  });

  it('o piso de cada cômodo é bem mais escuro que o convés aberto', () => {
    const position = hull.getAttribute('position');
    const normal = hull.getAttribute('normal');
    const layer = hull.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const front = hull.getAttribute(SURFACE_AO_ATTRIBUTE);
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    /** Por cômodo, a soma de área × oclusão e a de área: os vértices se juntam nas bordas do convés. */
    const rooms = new Map<string, [number, number]>();
    for (let i = 0; i < position.count; i += 3) {
      if (layer.getX(i) !== surfaceLayer('deck') || !(normal.getY(i) > 0.9)) continue;
      [a, b, c].forEach((p, k) => p.fromBufferAttribute(position, i + k));
      const middle = a.clone().add(b).add(c).divideScalar(3);
      const area = b.sub(a).cross(c.sub(a)).length() / 2;
      const id = roomAt(middle) ?? 'open';
      const [sum, total] = rooms.get(id) ?? [0, 0];
      rooms.set(id, [sum + area * mean([0, 1, 2].map((k) => front.getX(i + k))), total + area]);
    }
    const sky = (id: string) => rooms.get(id)![0] / rooms.get(id)![1];
    expect(sky('open')).toBeGreaterThan(0.4);
    for (const room of ['cabin', 'hold']) expect(rooms.has(room), room).toBe(true);
    for (const room of rooms.keys()) if (room !== 'open') expect(sky(room), room).toBeLessThan(sky('open') / 3);
  });

  it('o mesmo navio dá sempre o mesmo resultado', () => {
    const other = buildShip(config);
    for (const name of ['hull', 'moving']) for (const side of SIDES) expect(values(geometryOf(other, name), side)).toEqual(values(geometryOf(ship, name), side));
  });
});
