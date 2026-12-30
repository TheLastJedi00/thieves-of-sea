import { describe, expect, it } from 'vitest';
import { courseAt, haltAt, type ShipPlace } from '../sea/ship-motion';
import { archPieces } from '../world/pieces/arch';
import { ISLANDS } from '../world/islands';
import { harborOf } from '../world/places';
import { START } from '../world/start';
import { FLEET, MAP_SEABED, underSail, underWay, type TestShip } from './arrival-suite';
import { freeRun } from './grounding';
import { anchorGrip, dropAnchor, raiseAnchor, steer, type ShipControls } from './ship-controls';
import { wrapAngle } from '../sea/wind';
import { advance, type Voyage } from './voyage';

const NOW = 31_000_000;
const HARBOURS = ISLANDS.flatMap((island) => harborOf(island) ?? []);
const bearing = (from: ShipPlace, to: ShipPlace): number => Math.atan2(to.x - from.x, from.z - to.z);
const between = (a: ShipPlace, b: ShipPlace): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Timoneiro: a cada segundo, vira a roda para o destino. Sai com a viagem, os controles e o instante em que `done` disse que chega. */
function pilot(ship: TestShip, start: Voyage, sails: ShipControls, t: number, to: ShipPlace, done: (at: ShipPlace) => boolean) {
  let [voyage, controls] = [start, sails];
  const limit = t + 1500;
  const dir = (at: ShipPlace): number => {
    const off = wrapAngle(bearing(at, to) - at.heading);
    // A roda pedida, pela diferença de rumo.
    return Math.max(-1, Math.min(1, off * 3));
  };
  for (; t < limit; t += 0.5) {
    voyage = advance(voyage, controls, ship, t, MAP_SEABED).voyage;
    const at = courseAt(voyage.course, t);
    if (voyage.aground || done(at)) break;
    controls = { ...controls, helm: { value: dir(at), rate: 0, since: t } };
  }
  return { voyage, controls, t };
}

it('o navio nasce em água livre, e há dez portos e dois arcos de navio', () => {
  for (const { profile } of FLEET) expect(MAP_SEABED.isFree(profile, START, 10)).toBe(true);
  expect(HARBOURS).toHaveLength(10);
  expect(ISLANDS.flatMap((island) => archPieces(island).filter(({ rock }) => rock.ship))).toHaveLength(2);
});

describe.each(FLEET.map((ship) => ({ name: ship.name, ship })))('portos: $name', ({ ship }) => {
  it.each(HARBOURS.map((harbour) => ({ island: harbour.island, harbour })))('$island: entra, ancora, gira e sai sem encalhar', ({ harbour: { berth, approach } }) => {
    const inward = { ...approach, heading: bearing(approach, berth) };
    // Chega a um terço da marcha, com as velas recolhidas perto do lugar de parar.
    const enter = pilot(ship, underWay(inward, ship.motion.speed, NOW), underSail(ship, 0.5), NOW, berth, (at) => between(at, berth) < 12);
    expect(enter.voyage.aground).toBeNull();
    let t = enter.t;
    const down = dropAnchor(underSail(ship, 0), t);
    let voyage = advance(enter.voyage, down, ship, (t += 60), MAP_SEABED).voyage;
    expect(voyage.aground).toBeNull();
    const moored = courseAt(voyage.course, t);
    expect(between(moored, berth)).toBeLessThan(20);
    expect(anchorGrip(down, -MAP_SEABED.terrainAt(moored.x, moored.z), t)).toBe('hold');
    voyage = advance(voyage, down, ship, (t += 600), MAP_SEABED).voyage;
    expect(courseAt(voyage.course, t)).toEqual(moored);

    // Vira no lugar, com a âncora subindo, e sai pelo canal.
    let leaving: ShipControls = raiseAnchor(down, ship.handling, 1, t);
    leaving = steer(leaving, 1, t);
    const turned = (at: ShipPlace): boolean => Math.abs(wrapAngle(bearing(at, approach) - at.heading)) < 0.1;
    for (const limit = t + 200; t < limit && !turned(courseAt(voyage.course, t)); ) voyage = advance(voyage, leaving, ship, (t += 0.5), MAP_SEABED).voyage;
    expect(voyage.aground).toBeNull();
    const out = pilot(ship, voyage, { ...leaving, sails: underSail(ship).sails }, t, approach, (at) => between(at, approach) < 25);
    expect(out.voyage.aground).toBeNull();
    expect(between(courseAt(out.voyage.course, out.t), approach)).toBeLessThan(25);
  });
});

describe.each(FLEET.map((ship) => ({ name: ship.name, ship })))('arcos de navio: $name', ({ ship }) => {
  const arches = ISLANDS.flatMap((island) => archPieces(island).filter(({ rock }) => rock.ship));

  it.each(arches.map((arch) => ({ id: arch.id, arch })))('$id: passa por baixo, nos dois sentidos e a até 6 m do meio', ({ arch }) => {
    // A passagem corre no eixo X da peça.
    for (const way of [arch.heading + Math.PI / 2, arch.heading - Math.PI / 2]) {
      const [sin, cos] = [Math.sin(way), Math.cos(way)];
      for (const off of [-6, 0, 6]) {
        const start = { x: arch.x - 60 * sin + off * cos, z: arch.z + 60 * cos + off * sin, heading: way };
        expect(MAP_SEABED.isFree(ship.profile, start), `${off}`).toBe(true);
        expect(freeRun(MAP_SEABED, ship.profile, start, way, 120), `${off}`).toBe(120);
      }
    }
  });
});

it('o Galeão entra na lagoa da Caldeira Partida e fica parado nela', () => {
  const galleon = FLEET[2];
  const island = ISLANDS.find(({ name }) => name === 'Caldeira Partida')!;
  const channel = island.channels!.find(({ width }) => width >= 60)!;
  const path = channel.path.map(([x, z]) => ({ x: island.x + x, z: island.z + z, heading: 0 }));
  const far = (p: ShipPlace): number => Math.hypot(p.x - island.x, p.z - island.z);
  const route = far(path[0]) > far(path[path.length - 1]) ? path : [...path].reverse();
  const [mouth, inside] = [route[0], route[route.length - 1]];
  const start = { ...mouth, heading: bearing(mouth, inside) };
  const enter = pilot(galleon, underWay(start, galleon.motion.speed, NOW), underSail(galleon, 0.5), NOW, inside, (at) => between(at, inside) < 10);
  expect(enter.voyage.aground).toBeNull();
  const held = { ...enter.voyage, course: haltAt(enter.voyage.course, enter.t) };
  const place = courseAt(held.course, enter.t);
  expect(MAP_SEABED.isFree(galleon.profile, place, 1)).toBe(true);
  // Lá dentro, está cercado de terra: longe da lagoa do lado de fora.
  expect(far(place)).toBeLessThan(island.radius);
});
