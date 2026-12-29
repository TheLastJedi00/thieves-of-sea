import { Ray, Vector3, type BufferGeometry, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import { SHIPS, buildShip } from './index';
import { HullShape } from './hull-shape';
import { buildHull } from './parts/hull';
import type { ShipUserData } from './build-ship';
import { boxesOverlap, PROP_SIZE, ShipLayout, type PropSpot } from './layout';

/** Pé-direito mínimo dos cômodos onde a tripulação anda em pé. */
const MIN_HEADROOM = 2.0;
const INTERIOR_ANCHORS = ['captain_cabin', 'map_table', 'hold', 'stove', 'ammo', 'supplies'];

const boxOf = (p: PropSpot) => {
  const size = PROP_SIZE[p.kind];
  return { x0: p.position.x - size.x / 2, x1: p.position.x + size.x / 2, z0: p.position.z - size.z / 2, z1: p.position.z + size.z / 2 };
};

describe.each(SHIPS.map((c) => [c.name, c] as const))('Interiores: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const ship = buildShip(config);

  it(`a sala do capitão e o porão têm pé-direito de pelo menos ${MIN_HEADROOM} m`, () => {
    expect(layout.cabinHeadroom()).toBeGreaterThanOrEqual(MIN_HEADROOM);
    const { from, to } = config.interior.hold;
    for (let k = 0; k <= 10; k++) expect(layout.holdHeadroom(from + ((to - from) * k) / 10)).toBeGreaterThanOrEqual(MIN_HEADROOM);
  });

  it('o piso da sala e o do porão ficam acima da quilha e dentro do casco', () => {
    for (const s of [0.02, layout.cabinRange.to / 2, layout.cabinRange.to]) {
      const y = layout.cabinFloorY(s);
      expect(y).toBeGreaterThan(-shape.keelDepth(s));
      expect(shape.innerHalfWidth(s, y + 0.01)).toBeGreaterThan(0.8);
    }
    const { from, to } = config.interior.hold;
    for (const s of [from, (from + to) / 2, to]) expect(shape.innerHalfWidth(s, layout.holdFloorY(s) + 0.01)).toBeGreaterThan(0.8);
  });

  it('expõe os pontos de referência dos interiores, dentro do casco', () => {
    for (const name of INTERIOR_ANCHORS) {
      const anchor = ship.getObjectByName(name);
      expect(anchor, name).toBeDefined();
      const { x, y, z } = anchor!.position;
      const s = 0.5 - z / shape.length;
      expect(s, name).toBeGreaterThan(0);
      expect(s, name).toBeLessThan(1);
      expect(Math.abs(x), name).toBeLessThan(shape.innerHalfWidth(s, y + 0.01));
    }
  });

  it('forro, objetos e escada do porão ficam dentro do casco na altura real de cada ponto', () => {
    const inside = (x: number, y: number, z: number, label: string) =>
      expect(Math.abs(x), `${label} em (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThan(shape.halfWidthAt(shape.sAtZ(z, y), y) - 0.02);
    const geometry = (ship.getObjectByName('hull') as Mesh).geometry;
    const position = geometry.getAttribute('position');
    const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
    const holdFrom = shape.z(config.interior.hold.from);
    let checked = 0;
    for (let i = 0; i < position.count; i++) {
      // O forro da popa segue o casco deformado abaixo do painel: aqui, só o porão.
      if (layer.getX(i) !== surfaceLayer('hullLining') || position.getZ(i) > holdFrom) continue;
      inside(position.getX(i), position.getY(i), position.getZ(i), 'forro');
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    for (const p of layout.holdProps) {
      const box = boxOf(p);
      for (const x of [box.x0, box.x1]) for (const z of [box.z0, box.z1]) for (const y of [p.position.y + 0.02, p.position.y + PROP_SIZE[p.kind].y]) inside(x, y, z, p.kind);
    }
    const { flight } = layout.companionway;
    for (let k = 0; k <= flight.steps; k++) {
      const p = flight.foot.clone().addScaledVector(flight.dir, Math.min(k, flight.steps - 1) * flight.tread);
      inside(Math.abs(p.x) + (1.02 * flight.width) / 2, p.y + k * flight.rise, p.z, 'escada do porão');
    }
  });

  it('o forro fica por dentro do costado e do espelho em toda a sua área', () => {
    // O costado inteiro, sem os vãos: as molduras, que o atravessam, têm teste próprio.
    const side = new MeshBuilder();
    buildHull(side, shape, config.colors);
    const triangles = (geometry: BufferGeometry, ...surfaces: ('hullLining' | 'hullPaint' | 'hullPlanks' | 'hullTar' | 'trim')[]) => {
      const position = geometry.getAttribute('position');
      const layer = geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE);
      const layers = new Set(surfaces.map(surfaceLayer));
      const list: Vector3[][] = [];
      for (let t = 0; t < position.count; t += 3) {
        const [a, b, c] = [t, t + 1, t + 2].map((i) => new Vector3().fromBufferAttribute(position, i));
        // As anteparas dos castelos são planos em z: não fazem parte do costado.
        if (layers.has(layer.getX(t)) && Math.max(a.z, b.z, c.z) - Math.min(a.z, b.z, c.z) > 1e-6) list.push([a, b, c]);
      }
      return list;
    };
    const skin = triangles(side.toGeometry(), 'hullPaint', 'hullPlanks', 'hullTar', 'trim');
    const ray = new Ray();
    const hit = new Vector3();
    const steps = 6;
    let clearance = Infinity;
    for (const [a, b, c] of triangles((ship.getObjectByName('hull') as Mesh).geometry, 'hullLining')) {
      // Para fora do casco, a partir de um ponto recuado para dentro do cômodo.
      ray.direction.crossVectors(c.clone().sub(a), b.clone().sub(a)).normalize();
      for (let i = 1; i < steps; i++) {
        for (let j = 1; j < steps - i; j++) {
          const p = a.clone().multiplyScalar(i).addScaledVector(b, j).addScaledVector(c, steps - i - j).divideScalar(steps);
          ray.origin.copy(p).addScaledVector(ray.direction, -0.3);
          for (const [d, e, f] of skin) if (ray.intersectTriangle(d, e, f, false, hit)) clearance = Math.min(clearance, hit.distanceTo(ray.origin) - 0.3);
        }
      }
    }
    expect(clearance).toBeGreaterThan(0.02);
    expect(clearance).toBeLessThan(0.1);
  });

  it('põe fogão, munição, comida e suprimentos no porão, e mesa de mapas e baú na sala', () => {
    const hold = new Set(layout.holdProps.map((p) => p.kind));
    for (const kind of ['stove', 'ammo', 'barrel', 'crate', 'chest', 'planks'] as const) expect(hold, kind).toContain(kind);
    const cabin = new Set(layout.cabinProps.map((p) => p.kind));
    expect(cabin).toContain('mapTable');
    expect(cabin).toContain('captainChest');
  });

  it('a mesa de mapas é um posto da sala, no tampo, e pode ficar na mira', () => {
    const { stations, parts } = ship.userData as ShipUserData;
    const tables = stations.filter(({ kind }) => kind === 'mapTable');
    expect(tables).toHaveLength(1);
    expect(tables[0]).toMatchObject({ index: 0, room: 'cabin' });
    expect(new Vector3().copy(tables[0].position).distanceTo(ship.getObjectByName('map_table')!.position)).toBeLessThan(1e-6);
    expect(() => parts.highlight(tables[0])).not.toThrow();
    parts.highlight(null);
  });

  it('os objetos não se sobrepõem, cabem no casco e ficam na faixa do cômodo', () => {
    for (const props of [layout.holdProps, layout.cabinProps]) {
      props.forEach((a, i) => props.slice(i + 1).forEach((b) => expect(boxesOverlap(boxOf(a), boxOf(b)), `${a.kind} × ${b.kind}`).toBe(false)));
      for (const p of props) {
        const box = boxOf(p);
        for (const z of [box.z0, box.z1]) {
          const s = 0.5 - z / shape.length;
          expect(Math.max(Math.abs(box.x0), Math.abs(box.x1)), p.kind).toBeLessThanOrEqual(shape.innerHalfWidth(s, p.position.y + 0.02) + 1e-6);
        }
      }
    }
    const { from, to } = config.interior.hold;
    for (const p of layout.holdProps) {
      const s = 0.5 - p.position.z / shape.length;
      expect(s).toBeGreaterThanOrEqual(from);
      expect(s).toBeLessThanOrEqual(to);
    }
  });

  it('os objetos do porão não ocupam o pé da escada nem os mastros', () => {
    const blockers = layout.footprints.filter((f) => f.level === -2 && f.kind !== 'prop');
    for (const p of layout.holdProps) for (const f of blockers) expect(boxesOverlap(boxOf(p), f), `${p.kind} × ${f.name}`).toBe(false);
  });
});
