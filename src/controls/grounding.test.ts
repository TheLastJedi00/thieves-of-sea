import { describe, expect, it } from 'vitest';
import type { ShipCourse, ShipPlace } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { HullShape } from '../ships/hull-shape';
import { hullProfile } from '../ships/hull-profile';
import type { Obstacle } from '../world/solids';
import { seabedOf, shockOf, type SeabedSource } from './grounding';

const HULLS = SHIPS.map((config) => ({ name: config.name, config, hull: hullProfile(new HullShape(config), config) }));
const at = (x: number, z: number, heading = 0): ShipPlace => ({ x, z, heading });
/** Mar com o fundo e os obstáculos dados, sem nada longe demais para olhar. */
const sea = (terrainAt: SeabedSource['terrainAt'], obstacles: readonly Obstacle[] = []) =>
  seabedOf({ terrainAt, obstaclesNear: (x, z, radius) => obstacles.filter((o) => Math.hypot(o.x - x, o.z - z) <= radius + o.radius), clearanceAt: () => 0 });

describe.each(HULLS)('contato do casco: $name', ({ config, hull }) => {
  const { length, beam, draft } = config.hull;

  it('precisa do calado mais 0,3 m de água, em qualquer rumo', () => {
    const need = draft + 0.3;
    for (const heading of [0, 0.7, 2, -1.3]) {
      expect(sea(() => -need - 0.01).isFree(hull, at(3, 5, heading))).toBe(true);
      expect(sea(() => -need + 0.01).isFree(hull, at(3, 5, heading))).toBe(false);
    }
    expect(need).toBeCloseTo({ sloop: 1.7, brigantine: 2.5, galleon: 3.5 }[config.id]!);
  });

  it('toca a sapata, a 1 m de profundidade, antes de o costado chegar a 0,5 m dela', () => {
    // Laje que começa em x = 0 e vai para leste, com o casco ao longo dela.
    const shelf = sea((x) => (x >= 0 ? -1 : -30));
    const wide = beam / 2;
    let x = -wide - 3;
    while (shelf.isFree(hull, at(x, 0))) x += 0.05;
    expect(x + wide).toBeGreaterThan(-0.1);
    expect(x + wide).toBeLessThan(0.6);
  });

  it('uma estaca fina não passa pelo casco em lugar nenhum dele', () => {
    const stake: Obstacle = { x: 0, z: 0, radius: 0.1, y0: -20, y1: 2 };
    const seabed = sea(() => -30, [stake]);
    for (const heading of [0, 0.4, 1.9]) {
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      for (let aft = -0.45 * length; aft <= 0.4 * length; aft += 0.17) {
        for (const side of [-0.2, 0, 0.2]) {
          // O navio posto de modo que a estaca caia no ponto (side, aft) dele.
          expect(seabed.isFree(hull, at(-(side * cos - aft * sin), -(side * sin + aft * cos), heading)), `${aft.toFixed(1)}`).toBe(false);
        }
      }
      const off = beam / 2 + 1;
      expect(seabed.isFree(hull, at(-off * cos, -off * sin, heading))).toBe(true);
    }
  });

  it('pedra funda, galho alto e pedra a ré não tocam; com o casco girado, tocam', () => {
    const aft = length / 2 - 1;
    const rock: Obstacle = { x: aft, z: 0, radius: 0.5, y0: -30, y1: 1 };
    expect(sea(() => -40, [rock]).isFree(hull, at(0, 0, 0))).toBe(true);
    expect(sea(() => -40, [rock]).isFree(hull, at(0, 0, Math.PI / 2))).toBe(false);
    expect(sea(() => -40, [{ ...rock, x: 0, y1: -draft - 0.1 }]).isFree(hull, at(0, 0))).toBe(true);
    expect(sea(() => -40, [{ ...rock, x: 0, y0: hull.top + 0.1, y1: 40 }]).isFree(hull, at(0, 0))).toBe(true);
  });

  it('a folga pedida alarga o casco para todos os lados', () => {
    const wall = (gap: number) => sea((x) => (x >= gap ? 5 : -30));
    // Os nós têm 4 m: a parede cai em um deles.
    const free = (x: number, room: number) => wall(0).isFree(hull, at(x, 0), room);
    const touching = -beam / 2 - 0.05;
    expect(free(touching, 0)).toBe(true);
    expect(free(touching, 1)).toBe(false);
    expect(free(touching - 1, 1)).toBe(true);
    const stake: Obstacle = { x: 0, z: 0, radius: 0.3, y0: -9, y1: 3 };
    const seabed = sea(() => -30, [stake]);
    expect(seabed.isFree(hull, at(-beam / 2 - 0.8, 0))).toBe(true);
    expect(seabed.isFree(hull, at(-beam / 2 - 0.8, 0), 1)).toBe(false);
  });

  it('a volta livre é um limite inferior: dentro dela, nenhum lugar nem rumo toca', () => {
    const rocks: Obstacle[] = [{ x: 40, z: 10, radius: 2, y0: -30, y1: 4 }];
    const seabed = sea((x, z) => -9 + 0.12 * Math.round((x + 0.5 * z) / 2) * 2, rocks);
    let checked = 0;
    for (let x = -90; x < 40; x += 3.7) {
      const room = seabed.roomAround(hull, at(x, 0));
      if (room <= 0) continue;
      checked++;
      for (let k = 0; k < 12; k++) expect(seabed.isFree(hull, at(x + room * 0.999 * Math.sin(k), room * 0.999 * Math.cos(k), k * 1.7)), `${x} ${room}`).toBe(true);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('o choque traz o ponto, a direção e a força', () => {
    const seabed = sea((_, z) => (z <= -100 ? 5 : -30));
    const course: ShipCourse = { x: 0, z: 0, heading: 0, fromSpeed: 7, speed: 7, startedAt: 0 };
    const place = at(0, -100 + length / 2 - 0.3);
    const contact = seabed.contactAt(hull, place)!;
    expect(contact.kind).toBe('bottom');
    const shock = shockOf(course, place, contact, 9)!;
    expect(shock.t).toBe(9);
    expect(shock.point.z).toBeLessThan(-length / 4);
    expect(Math.abs(shock.point.x)).toBeLessThan(0.6);
    // A proa bateu: o obstáculo empurra o casco para a popa.
    expect(shock.normal.z).toBeCloseTo(1, 6);
    expect(shock.speed).toBeCloseTo(7, 6);
    expect(shock.strength).toBeCloseTo(1, 6);
    expect(shockOf({ ...course, fromSpeed: 0.4, speed: 0.4 }, place, contact, 9)).toBeNull();
    // De lado, no rumo leste, contra uma pedra a bombordo.
    const side = sea(() => -30, [{ x: 0, z: -beam / 2 - 0.4, radius: 0.5, y0: -9, y1: 3 }]);
    const beamOn: ShipCourse = { ...course, heading: Math.PI / 2, fromSpeed: 0, speed: 0, driftX: 0, driftZ: -2 };
    const hit = shockOf(beamOn, at(0, 0, Math.PI / 2), side.contactAt(hull, at(0, 0, Math.PI / 2))!, 1)!;
    expect(hit.kind).toBe('obstacle');
    expect(hit.normal.x).toBeCloseTo(1, 1);
    expect(hit.point.x).toBeLessThan(-beam / 4);
    expect(hit.speed).toBeCloseTo(2, 1);
  });
});
