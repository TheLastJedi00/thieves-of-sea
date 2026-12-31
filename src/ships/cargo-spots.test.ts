import { Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { CARGO_SIZE } from '../cargo/kinds';
import { supportAt, type ShipNav } from '../player/nav';
import { OPEN_ANGLE } from '../player/doors';
import { EYE_HEIGHT } from '../player/player';
import { reachable, type Reach } from '../player/reach';
import { REACH } from '../player/targeting';
import type { ShipUserData } from './build-ship';
import { HOLE_SIZE } from './hole-slots';
import { HullShape } from './hull-shape';
import { SHIPS, buildShip } from './index';
import { boxesOverlap, HOLD, MAIN, ShipLayout, type Box2 } from './layout';
import { shipNav } from './nav';
import { doorLeaf, LEAF } from './openings';

const COUNTS: Record<string, number> = { sloop: 6, brigantine: 10, galleon: 16 };
const HALF = CARGO_SIZE.x / 2;
/** Folga do corpo ao alcance: de um lugar em que se está em pé, e não da ponta dos dedos. */
const COMFORT = REACH - 0.1;

describe.each(SHIPS.map((c) => [c.name, c] as const))('Lugares de carga: %s', (_name, config) => {
  const shape = new HullShape(config);
  const layout = new ShipLayout(config, shape);
  const { cargoSpots: spots, footprints, holeSlots, ladders, guns, capstan } = layout;
  const nav = shipNav(config, shape, layout);
  const ship = buildShip(config);
  const data = ship.userData as ShipUserData;
  const boxOf = ({ position: { x, z } }: (typeof spots)[number]): Box2 => ({ x0: x - HALF, x1: x + HALF, z0: z - HALF, z1: z + HALF });
  const levelOf = ({ position, room }: (typeof spots)[number]): number => (room === 'hold' ? HOLD : room === null ? layout.topLevel(shape.sAtZ(position.z)) : (layout.room(room)?.level ?? MAIN));

  it('tem a quantidade da spec, com lugares no porão, na sala e no convés', () => {
    expect(spots).toHaveLength(COUNTS[config.id]);
    for (const room of ['hold', 'cabin', null]) expect(spots.some((spot) => spot.room === room), String(room)).toBe(true);
    expect(data.cargoSpots).toEqual(spots);
  });

  it('cada um fica no piso do seu cômodo, inteiro em cima dele e dentro do costado', () => {
    for (const { position: { x, y, z }, room } of spots) {
      const where = `${room} em z = ${z.toFixed(2)}`;
      expect(data.roomAt({ x, y: y + 0.1, z }), where).toBe(room);
      for (const [dx, dz] of [[0, 0], [HALF, HALF], [HALF, -HALF], [-HALF, HALF], [-HALF, -HALF]]) {
        const floor = supportAt(nav, x + dx, z + dz, y, 0.12);
        expect(floor?.kind, where).toBe('floor');
        expect(Math.abs(floor!.y - y), where).toBeLessThan(0.07);
        for (const up of [0.02, CARGO_SIZE.y]) {
          const s = shape.sAtZ(z + dz, y + up);
          expect(Math.abs(x + dx), where).toBeLessThan(room === null ? shape.halfWidthAt(s, y + up) - 0.05 : shape.innerHalfWidth(s, y + up));
        }
      }
    }
  });

  it('nenhum toca outro, nem móvel, canhão, mastro, escada, porta ou parede', () => {
    spots.forEach((spot, i) => {
      const box = boxOf(spot);
      const { y } = spot.position;
      const where = `${spot.room} em z = ${spot.position.z.toFixed(2)}`;
      for (const other of spots.slice(i + 1)) expect(levelOf(other) === levelOf(spot) && boxesOverlap(box, boxOf(other), 0), where).toBe(false);
      // A pegada do canhão conta o que ele varre: vale o bloco, mais justo.
      for (const f of footprints) if (f.level === levelOf(spot) && f.kind !== 'cannon') expect(boxesOverlap(box, f, 0), `${where} × ${f.name}`).toBe(false);
      for (const b of nav.blocks) expect(b.y0 < y + CARGO_SIZE.y && b.y1 > y + 0.03 && boxesOverlap(box, b, 0), `${where} × bloco`).toBe(false);
      for (const { ax, az, bx, bz, y0, y1 } of nav.walls) {
        if (y0 >= y + CARGO_SIZE.y || y1 <= y + 0.05) continue;
        for (let k = 0; k <= 10; k++) {
          const [px, pz] = [ax + ((bx - ax) * k) / 10, az + ((bz - az) * k) / 10];
          expect(px > box.x0 && px < box.x1 && pz > box.z0 && pz < box.z1, `${where} × parede`).toBe(false);
        }
      }
    });
  });

  it('nenhum fica diante de uma vaga de furo, no lugar do artilheiro nem no pé da escada do costado', () => {
    for (const spot of spots) {
      const { x, y, z } = spot.position;
      const where = `${spot.room} em z = ${z.toFixed(2)}`;
      if (spot.room === 'hold') {
        for (const { side, position: hole } of holeSlots) {
          const covers = side * x > 0 && Math.abs(hole.z - z) < HALF + HOLE_SIZE / 2 && hole.y - HOLE_SIZE / 2 < y + CARGO_SIZE.y && Math.abs(hole.x) - Math.abs(x) < 1;
          expect(covers, `${where} na vaga em z = ${hole.z.toFixed(2)}`).toBe(false);
        }
      }
      for (const { post, name } of guns) expect(Math.abs(post.y - y) < 1 && Math.abs(post.x - x) < HALF + 0.2 && Math.abs(post.z - z) < HALF + 0.2, `${where} × ${name}`).toBe(false);
      for (const { landing } of ladders) expect(Math.abs(landing.y - y) < 1 && Math.abs(landing.x - x) < HALF + 0.3 && Math.abs(landing.z - z) < HALF + 0.3, where).toBe(false);
    }
  });

  it('nenhuma folha de porta passa por eles, em todo o giro', () => {
    for (const door of layout.wallOpenings.filter(({ kind }) => kind === 'door')) {
      const { at, pivot, sign } = doorLeaf(door);
      for (let turn = 0; turn <= 20; turn++) {
        for (let along = 0; along <= 10; along++) {
          const p = at((LEAF.width * along) / 10, 0.3, LEAF.thickness / 2).sub(pivot).applyAxisAngle(new Vector3(0, 1, 0), (sign * OPEN_ANGLE * turn) / 20).add(pivot);
          for (const { position: { x, y, z }, room } of spots) {
            const hit = Math.abs(p.y - y - 0.3) < 0.8 && Math.abs(p.x - x) < HALF && Math.abs(p.z - z) < HALF;
            expect(hit, `${door.name} × ${room} em z = ${z.toFixed(2)}`).toBe(false);
          }
        }
      }
    }
  });

  it('nenhuma vela desce até eles, em qualquer giro e abertura', () => {
    const { geometry } = ship.getObjectByName('sails') as Mesh;
    const p = new Vector3();
    const masts = config.masts.map(({ s }) => shape.z(s));
    for (const name of ['position', 'furledPosition']) {
      const points = geometry.getAttribute(name);
      for (let i = 0; i < points.count; i++) {
        p.fromBufferAttribute(points, i);
        for (const { position: { x, y, z } } of spots) {
          if (p.y > y + CARGO_SIZE.y + 0.1) continue;
          for (const mast of masts) expect(Math.abs(Math.hypot(p.x, p.z - mast) - Math.hypot(x, z - mast)), `vela em (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`).toBeGreaterThan(HALF);
        }
      }
    }
  });

  it('com todos cheios, e como se barrassem o corpo, ainda se chega a cada cômodo, posto, vaga de furo e lugar', () => {
    const start = { x: capstan.position.x + capstan.reach + 0.4, y: capstan.position.y, z: capstan.position.z };
    const full: ShipNav = { ...nav, blocks: [...nav.blocks, ...spots.map((spot) => ({ ...boxOf(spot), y0: spot.position.y, y1: spot.position.y + 2, perch: false }))] };
    const [empty, loaded] = [reachable(nav, start, 0.2), reachable(full, start, 0.2)];
    const sees = ({ positions }: Reach, at: { x: number; y: number; z: number }, room: string | null): boolean =>
      positions.some((q) => Math.hypot(q.x - at.x, q.y + EYE_HEIGHT - at.y, q.z - at.z) < COMFORT && data.roomAt(q) === room);
    for (const { kind, index, position, room } of data.stations) if (sees(empty, position, room)) expect(sees(loaded, position, room), `${kind} ${index}`).toBe(true);
    for (const { position } of holeSlots) expect(sees(loaded, position, 'hold'), `vaga em z = ${position.z.toFixed(2)}`).toBe(true);
    for (const { position, room } of spots) expect(sees(loaded, { ...position, y: position.y + CARGO_SIZE.y / 2 }, room), `${room} em z = ${position.z.toFixed(2)}`).toBe(true);
    const beside = (q: { x: number; y: number; z: number }) => spots.some(({ position: p }) => Math.abs(p.x - q.x) < HALF + 0.45 && Math.abs(p.z - q.z) < HALF + 0.45 && Math.abs(p.y - q.y) < 0.6);
    const lost = empty.positions.filter((q) => !beside(q) && !loaded.has(q.x, q.y, q.z, 0.4));
    expect(lost.length, JSON.stringify(lost.slice(0, 3))).toBeLessThan(6);
  }, 60_000);
});
