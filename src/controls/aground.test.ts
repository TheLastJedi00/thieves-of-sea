import { describe, expect, it } from 'vitest';
import { windAt } from '../climate/climate';
import { courseAt } from '../sea/ship-motion';
import { windHeading, wrapAngle } from '../sea/wind';
import type { Obstacle } from '../world/solids';
import { effortAt, KEDGE, waysOut, waysOutLabel } from './aground';
import { FLEET, underSail, underWay, type TestShip } from './arrival-suite';
import { seabedOf, type Grounding, type Seabed } from './grounding';
import { dropAnchor, raiseAnchor, steer, type ShipControls } from './ship-controls';
import { Stranding } from './stranding';
import { advance, postpone, startVoyage, type Voyage } from './voyage';

const NOW = 31_000_000;
const WIND = windHeading(windAt(0, 0, NOW));
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Fundo que sobe 0,15 m por metro no rumo `toward`: a água acaba a 80 m da origem. */
const beach = (toward: number): Seabed => seabedOf({ terrainAt: (x, z) => 0.15 * (x * Math.sin(toward) - z * Math.cos(toward)) - 12, obstaclesNear: () => [], clearanceAt: () => 0 });
const withStakes = (stakes: readonly Obstacle[], depth = 40): Seabed =>
  seabedOf({ terrainAt: () => -depth, obstaclesNear: (x, z, radius) => stakes.filter((o) => Math.hypot(o.x - x, o.z - z) <= radius + o.radius), clearanceAt: () => 0 });

type Order = readonly [at: number, order: (controls: ShipControls, t: number) => ShipControls];

/** Navega `seconds` a partir de `NOW`, com `fps` quadros por segundo e as ordens nos instantes delas. */
function run(ship: TestShip, seabed: Seabed, start: Voyage, controls: ShipControls, seconds: number, { fps = 20, orders = [], watch }: { fps?: number; orders?: readonly Order[]; watch?: (voyage: Voyage, t: number) => void } = {}) {
  const groundings: Grounding[] = [];
  let voyage = start;
  let next = 0;
  const go = (t: number): void => {
    const passage = advance(voyage, controls, ship, t, seabed);
    voyage = passage.voyage;
    groundings.push(...passage.groundings);
  };
  for (let frame = 1; frame <= seconds * fps; frame++) {
    const t = NOW + frame / fps;
    for (; next < orders.length && NOW + orders[next][0] <= t; next++) {
      go(NOW + orders[next][0]);
      controls = orders[next][1](controls, NOW + orders[next][0]);
    }
    go(t);
    watch?.(voyage, t);
  }
  return { voyage, controls, groundings, place: courseAt(voyage.course, NOW + seconds) };
}

/** Encalhado de proa numa praia no rumo `toward`, com as velas recolhidas. */
function stranded(ship: TestShip, toward: number, heading = toward) {
  const seabed = beach(toward);
  let voyage = underWay({ x: 0, z: 0, heading }, ship.motion.speed, NOW - 300);
  const controls = underSail(ship);
  for (let t = NOW - 300; !voyage.aground && t < NOW - 50; t += 0.5) voyage = advance(voyage, controls, ship, t, seabed).voyage;
  expect(voyage.aground).not.toBeNull();
  voyage = advance(voyage, underSail(ship, 0), ship, NOW, seabed).voyage;
  return { seabed, voyage, place: courseAt(voyage.course, NOW) };
}

it('o aviso das saídas é uma frase', () => {
  expect(waysOutLabel({ sail: true, helm: [1], anchor: true })).toBe('Encalhado · soltar e subir a âncora, abrir as velas ou timão a estibordo');
  expect(waysOutLabel({ sail: false, helm: [-1, 1], anchor: false })).toBe('Encalhado · girar o timão');
  expect(waysOutLabel({ sail: false, helm: [], anchor: false })).toBe('Encalhado · insista até a maré');
});

describe.each(FLEET.map((ship) => ({ name: ship.name, ship })))('encalhe: $name', ({ ship }) => {
  it('o timão mostra as saídas que valem ali', () => {
    const { seabed, voyage, place } = stranded(ship, WIND + Math.PI);
    const aground = voyage.aground!;
    // Vento para o mar: a vela e a âncora servem. Vento para a terra: a vela, não.
    expect(waysOut(seabed, ship.profile, place, aground, aground.seaward)).toMatchObject({ sail: true, anchor: true });
    expect(waysOut(seabed, ship.profile, place, aground, aground.seaward + Math.PI).sail).toBe(false);
    // De proa para o mar, girar não ajuda.
    expect(waysOut(beach(0), ship.profile, { x: 0, z: 0, heading: Math.PI }, { seaward: Math.PI }, 0).helm).toEqual([]);

    const notices = new Stranding(seabed);
    expect(notices.update({ ...voyage, aground: null }, ship.profile, NOW)).toBeNull();
    expect(notices.update(voyage, ship.profile, NOW)).toBe('Encalhamos!');
    expect(notices.update(voyage, ship.profile, NOW + 1)).toBeNull();
    expect(notices.label).toMatch(/^Encalhado · soltar e subir a âncora/);
    expect(notices.update({ ...voyage, aground: null }, ship.profile, NOW + 2)).toBe('O navio se soltou!');
    expect(notices.label).toBeNull();
  });

  const orders = (names: readonly Order[]): readonly Order[] => names;

  it('rota, choques e saída são os mesmos a 20, 60 e 144 quadros por segundo e com a aba parada', () => {
    const seabed = beach(WIND);
    const start = underWay({ x: 0, z: 0, heading: WIND + 0.3 }, ship.motion.speed, NOW);
    const play = (fps: number) =>
      run(ship, seabed, start, underSail(ship), 220, {
        fps,
        orders: orders([
          [3.31, (c, t) => steer(c, 1, t)],
          [4.02, (c, t) => steer(c, 0, t)],
          [90.7, (c) => ({ ...c, sails: underSail(ship, 0).sails })],
          [100.13, (c, t) => dropAnchor(c, t)],
          [104.9, (c, t) => raiseAnchor(c, ship.handling, 1, t)],
          [160.01, (c, t) => raiseAnchor(c, ship.handling, 0, t)],
        ]),
      });
    const [slow, middle, fast, still] = [20, 60, 144, 0.1].map(play);
    expect(slow.groundings.length).toBeGreaterThan(0);
    for (const other of [middle, fast, still]) {
      expect(other.voyage).toEqual(slow.voyage);
      expect(other.groundings).toEqual(slow.groundings);
    }
  });

  it('pular passos longe da terra não muda nada', () => {
    const stakes: Obstacle[] = [{ x: 60 * Math.sin(WIND), z: -60 * Math.cos(WIND), radius: 0.4, y0: -40, y1: 3 }];
    for (const seabed of [beach(WIND), withStakes(stakes)]) {
      const start = underWay({ x: 0, z: 0, heading: WIND }, ship.motion.speed, NOW);
      const [skipping, plain] = [seabed, { ...seabed, roomAround: () => 0 }].map((bed) => run(ship, bed, start, underSail(ship), 60));
      expect(skipping.voyage.aground).not.toBeNull();
      expect(skipping.voyage).toEqual(plain.voyage);
      expect(skipping.groundings).toEqual(plain.groundings);
    }
  });

  it('de proa, para no último passo livre e devolve um choque só', () => {
    const seabed = beach(WIND);
    let last = 0;
    const { voyage, groundings, place } = run(ship, seabed, underWay({ x: 0, z: 0, heading: WIND }, ship.motion.speed, NOW), underSail(ship), 40, {
      watch: ({ course }, t) => {
        const at = courseAt(course, t);
        expect(seabed.isFree(ship.profile, at)).toBe(true);
        last = Math.max(last, Math.hypot(at.x, at.z));
      },
    });
    expect(Math.hypot(place.x, place.z)).toBeCloseTo(last, 6);
    expect(groundings).toHaveLength(1);
    const [{ kind, point, normal, speed, strength }] = groundings;
    expect(kind).toBe('bottom');
    expect(point.z).toBeLessThan(0);
    expect(normal.z).toBeCloseTo(1, 1);
    expect(speed).toBeGreaterThan(ship.motion.speed * 0.3);
    expect(strength).toBeCloseTo(Math.min(1, speed / 7), 9);
    // A um passo dali, tocaria.
    expect(seabed.isFree(ship.profile, { ...place, x: place.x + 0.4 * Math.sin(WIND), z: place.z - 0.4 * Math.cos(WIND) })).toBe(false);
    expect(JSON.parse(JSON.stringify(voyage))).toEqual(voyage);
    expect(Math.abs(wrapAngle(voyage.aground!.seaward - WIND - Math.PI))).toBeLessThan(0.1);
  });

  it('a popa bate numa estaca ao girar', () => {
    // A estaca fica ao lado da popa: só o giro a alcança.
    const stake: Obstacle = { x: ship.hull.beam / 2 + 0.4, z: ship.hull.length * 0.42, radius: 0.2, y0: -40, y1: 3 };
    const seabed = withStakes([stake], 15);
    const start = { ...startVoyage({ x: 0, z: 0, heading: 0 }, NOW) };
    const helm = steer(underSail(ship, 0), -1, NOW);
    const { voyage, place } = run(ship, seabed, start, helm, 30, { watch: ({ course }, t) => expect(seabed.isFree(ship.profile, courseAt(course, t))).toBe(true) });
    expect(voyage.aground ?? 'livre').not.toBe('livre');
    expect(place.heading).toBeLessThan(0);
  });

  it('só a vela: com o vento para a água, o navio recua até a meio metro por segundo e volta a navegar', () => {
    const { seabed, voyage, place } = stranded(ship, WIND + Math.PI);
    let [freed, fastest] = [Infinity, 0];
    let before = place;
    run(ship, seabed, voyage, underSail(ship), 60, {
      watch: ({ course, aground }, t) => {
        const at = courseAt(course, t);
        if (!aground) freed = Math.min(freed, t - NOW);
        if (freed === Infinity) fastest = Math.max(fastest, Math.hypot(at.x - before.x, at.z - before.z) * 20);
        before = at;
      },
    });
    expect(freed).toBeLessThan(40);
    expect(fastest).toBeCloseTo(0.5, 2);
    // Contra o vento, elas não servem.
    const lee = stranded(ship, WIND);
    expect(run(ship, lee.seabed, lee.voyage, underSail(ship), 60).voyage.aground).not.toBeNull();
  });

  it('só o timão: encostado de lado, gira a um terço do normal até haver água livre', () => {
    // Uma estaca na bochecha de bombordo, encostada pelo vento.
    const { hull, handling } = ship;
    const beamOn = WIND + Math.PI / 2;
    const [sin, cos] = [Math.sin(beamOn), Math.cos(beamOn)];
    const [side, aft] = [-hull.beam / 2 - 0.7, -hull.length * 0.25];
    const stake: Obstacle = { x: side * cos - aft * sin, z: side * sin + aft * cos, radius: 0.3, y0: -40, y1: 3 };
    const seabed = withStakes([stake]);
    const drifted = run(ship, seabed, startVoyage({ x: 0, z: 0, heading: beamOn }, NOW), underSail(ship, 0), 30);
    expect(drifted.voyage.aground).not.toBeNull();
    expect(drifted.groundings).toEqual([]);
    const later = postpone(drifted.voyage, -30);
    let [freed, fastest] = [Infinity, 0];
    let last = drifted.place.heading;
    run(ship, seabed, later, steer(underSail(ship, 0), 1, NOW), 50, {
      watch: ({ course, aground }, t) => {
        const { heading } = courseAt(course, t);
        if (!aground) freed = Math.min(freed, t - NOW);
        if (freed === Infinity) fastest = Math.max(fastest, (heading - last) * 20);
        last = heading;
      },
    });
    expect(freed).toBeLessThan(50);
    expect(fastest).toBeCloseTo(handling.turn / 3, 3);
  });

  it('só a âncora: solta e subida, puxa o navio até 15 m para o mar, contra o vento', () => {
    const { seabed, voyage, place } = stranded(ship, WIND);
    const time = ship.handling.anchor.time;
    let home = Infinity;
    const { voyage: after } = run(ship, seabed, voyage, underSail(ship, 0), 5 + time, {
      orders: orders([[0.5, dropAnchor], [4, (c, t) => raiseAnchor(c, ship.handling, 1, t)]]),
      watch: ({ course, aground }, t) => {
        if (aground) return;
        const at = courseAt(course, t);
        if (home === Infinity) home = Math.hypot(at.x - place.x, at.z - place.z);
      },
    });
    expect(after.aground).toBeNull();
    expect(home).toBeCloseTo(KEDGE, 0);
  });

  it('numa enseada fechada, a maré vem depois de 60 s de esforço e leva o casco à água livre', () => {
    // Um cercado de estacas pouco maior que o navio.
    const [w, l] = [ship.hull.beam / 2 + 0.7, ship.hull.length / 2 + 3];
    const stakes: Obstacle[] = [];
    for (let z = -l; z <= l; z += 1) for (const x of [-w, w]) stakes.push({ x, z, radius: 0.4, y0: -40, y1: 3 });
    for (let x = -w; x <= w; x += 1) for (const z of [-l, l]) stakes.push({ x, z, radius: 0.4, y0: -40, y1: 3 });
    const seabed = withStakes(stakes);
    const first = run(ship, seabed, startVoyage({ x: 0, z: 0, heading: 0 }, NOW), underSail(ship, 0), 60);
    expect(first.voyage.aground).not.toBeNull();
    let start: number | null = null;
    let freed: { x: number; z: number } | null = null;
    run(ship, seabed, postpone(first.voyage, -60), steer(underSail(ship, 0), 1, NOW), 200, {
      watch: ({ course, aground }, t) => {
        if (aground?.tide != null) start ??= t - NOW;
        if (!aground) freed ??= courseAt(course, t);
      },
    });
    expect(start).toBeCloseTo(60, 0);
    expect(Math.hypot(freed!.x, freed!.z)).toBeGreaterThan(w);
  });

  it('o navio vazio não sai do lugar em uma hora, nem soma esforço', () => {
    const { seabed, voyage, place } = stranded(ship, WIND);
    const hour = run(ship, seabed, voyage, underSail(ship, 0), 3600, { fps: 1 });
    expect(hour.place).toEqual(place);
    expect(effortAt(hour.voyage.aground!, NOW + 3600)).toBe(0);
    expect(hour.voyage.aground).toBe(voyage.aground);
  });

  it('adiar a viagem conserva o encalhe', () => {
    const { seabed, voyage } = stranded(ship, WIND);
    const busy = run(ship, seabed, voyage, steer(underSail(ship, 0), 1, NOW), 10).voyage;
    const later = postpone(busy, 600);
    expect(effortAt(later.aground!, NOW + 610)).toBeCloseTo(effortAt(busy.aground!, NOW + 10), 6);
    expect(later.aground!.at).toBeCloseTo(busy.aground!.at + 600, 6);
  });
});

it('o vento dos testes não vira a ponto de mudar as praias', () => {
  expect(Math.abs(wrapAngle(windHeading(windAt(0, 0, NOW + 200)) - WIND))).toBeLessThan(rad(20));
});
