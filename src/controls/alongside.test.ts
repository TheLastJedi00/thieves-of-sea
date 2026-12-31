import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { anchored, DEEP, FLEET, gapOf, known, NOW, off, placeAt, sailing, SHELF, together, type Sailing } from './ram-suite';
import { companyOf } from './alongside';
import { steer } from './ship-controls';
import { advance, VOYAGE_TICK } from './voyage';
import { underSail } from './arrival-suite';

const [SLOOP, , GALLEON] = FLEET;
const broadside = (a: number, b: number, speed = FLEET[a].motion.speed): [Sailing, Sailing] => {
  const [one, two] = [FLEET[a], FLEET[b]];
  const start = off({ x: 0, z: 0 }, -Math.PI / 2, one.hull.length / 2 + two.hull.beam / 2 + 6);
  return [sailing('0', one, { ...start, heading: Math.PI / 2 }, speed, 1), sailing('1', two, { x: 0, z: 0, heading: 0 }, 0, 0)];
};
const PAIRS = FLEET.flatMap((_, a) => FLEET.map((_, b) => ({ name: `${FLEET[a].name} contra ${FLEET[b].name}`, a, b })));

describe.each(PAIRS)('de proa no costado: $name', ({ a, b }) => {
  it('para no último passo livre, com um choque em cada navio, e o par se afasta até meio metro', () => {
    const [one, two] = broadside(a, b);
    let least = Infinity;
    together([one, two], NOW + 12, DEEP, (t) => (least = Math.min(least, gapOf(one, two, t))));
    expect(least).toBeGreaterThan(0);
    expect(least).toBeLessThan(0.5);
    expect(gapOf(one, two, NOW + 12)).toBeGreaterThan(0.45);
    expect(gapOf(one, two, NOW + 12)).toBeLessThan(0.7);
    for (const [me, other] of [[one, two], [two, one]]) {
      expect(me.groundings).toHaveLength(1);
      const [shock] = me.groundings;
      expect(shock).toMatchObject({ kind: 'ship', other: other.id });
      expect(shock.speed).toBeCloseTo(FLEET[a].motion.speed, 0);
      expect(shock.jolt! / shock.speed).toBeCloseTo(other.ship.profile.bulk / (one.ship.profile.bulk + two.ship.profile.bulk), 6);
    }
    expect(one.groundings[0].t).toBe(two.groundings[0].t);
    // Um bate de proa; o outro, a bombordo.
    expect(one.groundings[0].point.z).toBeLessThan(-one.ship.hull.length * 0.4);
    expect(one.groundings[0].normal.z).toBeCloseTo(1, 2);
    expect(two.groundings[0].point.x).toBeLessThan(-two.ship.hull.beam * 0.4);
    expect(two.groundings[0].normal.x).toBeCloseTo(1, 2);
    expect(JSON.parse(JSON.stringify(one.voyage))).toEqual(one.voyage);
  });

  it('contra um navio ancorado, só o outro recua', () => {
    const [one, two] = broadside(a, b);
    const held = anchored(two);
    together([one, held], NOW + 12, SHELF);
    expect(placeAt(held, NOW + 12)).toEqual({ x: 0, z: 0, heading: 0 });
    expect(gapOf(one, held, NOW + 12)).toBeGreaterThan(0.45);
  });
});

it('o mais leve anda mais, na proporção das massas', () => {
  const [one, two] = broadside(0, 2);
  const paces: number[] = [];
  together([one, two], NOW + 6, DEEP, () => {
    const push = one.voyage.touches?.[0]?.push;
    if (push) paces.push(Math.hypot(push.x, push.z));
  });
  expect(Math.max(...paces)).toBeCloseTo(GALLEON.profile.bulk / (GALLEON.profile.bulk + SLOOP.profile.bulk), 3);
});

it('raspando, conserva 80% do andamento, quase sem choque, e segue ao longo do casco', () => {
  const one = sailing('0', SLOOP, { x: GALLEON.hull.beam / 2 + 5, z: 18, heading: -0.2 }, 7, 1);
  const two = sailing('1', GALLEON, { x: 0, z: 0, heading: 0 }, 0, 0);
  let slowest = Infinity;
  let far = 0;
  together([one, two], NOW + 12, DEEP, (t) => {
    if (!one.groundings.length || far) return;
    if (one.voyage.touches?.some(({ near }) => near)) slowest = Math.min(slowest, Math.hypot(one.voyage.course.fromSpeed, one.voyage.course.driftX ?? 0, one.voyage.course.driftZ ?? 0));
    if (t > NOW + 11) far = placeAt(one, t).z;
  });
  expect(one.groundings.length).toBeGreaterThan(0);
  expect(one.groundings[0].speed).toBeLessThan(2.5);
  expect(slowest).toBeGreaterThan(3.5);
  expect(placeAt(one, NOW + 12).z).toBeLessThan(-15);
});

it('com as velas empurrando contra o outro casco, não há outro choque; ao dobrar a ponta dele, só um encosto sem dano', () => {
  for (const { a, b } of PAIRS) {
    const [one, two] = broadside(a, b);
    together([one, two], NOW + 60);
    expect(one.groundings, `${a} ${b}`).toHaveLength(1);
    const [skew, still] = broadside(a, b);
    skew.voyage = { ...skew.voyage, course: { ...skew.voyage.course, heading: Math.PI / 2 + 0.4 } };
    together([skew, still], NOW + 90);
    for (const { groundings } of [skew, still]) for (const { t, jolt } of groundings.slice(1)) expect(jolt, `${a} ${b}, ${(t - NOW).toFixed(1)} s`).toBeLessThan(1);
  }
});

it('encostado, o timão responde a um terço', () => {
  const [one, two] = broadside(0, 2);
  together([one, two], NOW + 10);
  one.controls = steer(one.controls, 1, NOW + 10);
  const was = placeAt(one, NOW + 14).heading;
  let fastest = 0;
  together([one, two], NOW + 30, DEEP, () => {
    if (one.voyage.touches?.[0]?.near) fastest = Math.max(fastest, Math.abs(one.voyage.course.turn ?? 0));
  });
  expect(fastest).toBeCloseTo(SLOOP.handling.turn / 3, 6);
  expect(placeAt(one, NOW + 30).heading).toBeGreaterThan(was + 0.3);
});

it('navios que surgem sobrepostos se atravessam até haver 1 m entre eles, e aí voltam a colidir', () => {
  const one = sailing('0', SLOOP, { x: 1, z: 0, heading: Math.PI / 2 }, 0, 1);
  const two = sailing('1', GALLEON, { x: 0, z: 0, heading: 0 }, 0, 0);
  together([one, two], NOW + 1);
  expect(one.voyage.touches?.[0].off).toBe(true);
  together([one, two], NOW + 60);
  expect(gapOf(one, two, NOW + 60)).toBeGreaterThan(1);
  expect(one.voyage.touches).toBeUndefined();
  expect(one.groundings).toEqual([]);
});

it('a mesma rota a qualquer taxa de quadros, contra um navio parado e contra um que passa', () => {
  for (const { a, b } of PAIRS) {
    for (const speed of [0, FLEET[b].motion.speed]) {
      const [one, two] = broadside(a, b);
      const other = known({ ...two, voyage: { ...two.voyage, course: { ...two.voyage.course, fromSpeed: speed, speed, z: speed * 2 } } });
      const plays = [20, 60, 144, 0.3].map((fps) => {
        let voyage = one.voyage;
        const groundings = [];
        const end = NOW + 20;
        for (let frame = 1; frame <= 20 * fps; frame++) {
          const passage = advance(voyage, one.controls, one.ship, Math.min(NOW + frame / fps, end), DEEP, undefined, companyOf('0', [other]));
          voyage = passage.voyage;
          groundings.push(...passage.groundings);
        }
        const passage = advance(voyage, one.controls, one.ship, end, DEEP, undefined, companyOf('0', [other]));
        return { voyage: passage.voyage, groundings: [...groundings, ...passage.groundings] };
      });
      if (speed === 0) expect(plays[0].groundings.length).toBeGreaterThan(0);
      for (const play of plays) expect(play).toEqual(plays[0]);
    }
  }
});

it('sem navio por perto, a rota sai idêntica', () => {
  for (const ship of FLEET) {
    const controls = steer(underSail(ship), 1, NOW + 3);
    const start = sailing('0', ship, { x: 0, z: 0, heading: 0 }, 0, 1).voyage;
    const far = known(sailing('1', GALLEON, { x: 3000, z: 0, heading: 0 }, 5, 1));
    const alone = advance(start, controls, ship, NOW + 100, DEEP);
    expect(advance(start, controls, ship, NOW + 100, DEEP, undefined, companyOf('0', []))).toEqual(alone);
    expect(advance(start, controls, ship, NOW + 100, DEEP, undefined, companyOf('0', [far]))).toEqual(alone);
    expect(courseAt(alone.voyage.course, NOW + 100)).not.toEqual(courseAt(start.course, NOW));
  }
  expect(VOYAGE_TICK).toBe(0.05);
});
