import { describe, expect, it } from 'vitest';
import { courseAt } from '../sea/ship-motion';
import { lot, seedOf } from '../world/random';
import { DEEP, each, FLEET, gapOf, known, NOW, off, placeAt, sailing, together, type Sailing } from './ram-suite';
import { encounter } from './alongside';
import { steer } from './ship-controls';
import { advance } from './voyage';

/** Passos de atraso de 250 ms. */
const LATE = 5;
const shocksOf = ({ groundings }: Sailing) => groundings.filter(({ kind }) => kind === 'ship');

/** Dois navios que se cruzam, sorteados. */
function crossing(n: number, a: number, b: number): [Sailing, Sailing] {
  const draw = (k: number): number => lot(seedOf('metades'), n, k);
  const [one, two] = [FLEET[a], FLEET[b]];
  const toward = draw(0) * 2 * Math.PI;
  const start = off(off({ x: 0, z: 0 }, toward + Math.PI, one.profile.radius + two.profile.radius + 3), toward + Math.PI / 2, (draw(1) - 0.5) * two.hull.length * 0.8);
  return [
    sailing('0', one, { ...start, heading: toward }, one.motion.speed * (0.5 + 0.5 * draw(2)), 1),
    sailing('1', two, { x: 0, z: 0, heading: draw(3) * 2 * Math.PI }, two.motion.speed * draw(4), n % 2),
  ];
}

describe.each([0, 1, 2].flatMap((a) => [0, 1, 2].filter((b) => b >= a).map((b) => ({ name: `${FLEET[a].name} e ${FLEET[b].name}`, a, b }))))('duas metades em separado: $name', ({ a, b }) => {
  it('com as mesmas rotas, cada lado calcula o mesmo choque, sem nada chegar do outro', () => {
    let shocks = 0;
    for (let n = 0; n < 40; n++) {
      const pair = crossing(n, a, b);
      let t = NOW;
      while (gapOf(...pair, t) > 0.8 && t < NOW + 15) together(pair, (t += 0.05));
      if (t >= NOW + 15 || pair[0].voyage.touches) continue;
      // Dali em diante, nenhum sabe mais do outro.
      const [one, two] = pair;
      const [forOne, forTwo] = [known(two), known(one)];
      const [mine, his] = [
        advance(one.voyage, one.controls, one.ship, t + 0.8, DEEP, undefined, { id: '0', others: [forOne] }),
        advance(two.voyage, two.controls, two.ship, t + 0.8, DEEP, undefined, { id: '1', others: [forTwo] }),
      ];
      expect(mine.groundings.length, `${n}`).toBe(his.groundings.length);
      // Nem cada lado com o que adivinhou do outro, nem um com o outro, se sobrepõem.
      expect(gapOf({ ...one, voyage: mine.voyage }, { ...two, voyage: his.voyage }, t + 0.8), `${n}`).toBeGreaterThan(-0.02);
      if (mine.groundings.length === 0) continue;
      shocks++;
      const [p, q] = [mine.groundings[0], his.groundings[0]];
      expect(Math.abs(p.t - q.t), `${n}`).toBeLessThan(0.06);
      // A última ordem de cada um, do vento ou das velas, o outro ainda não a conhece: por centímetros, a aresta que dá a
      // normal pode ser a vizinha.
      expect(Math.abs(p.speed - q.speed), `${n}`).toBeLessThan(0.6);
      expect(p.jolt! + q.jolt!).toBeCloseTo(p.speed, 0);
    }
    expect(shocks).toBeGreaterThan(5);
  });

  it('com 250 ms de atraso, o mesmo choque nos dois, e as rotas não se sobrepõem', () => {
    let [shocks, worst, furthest] = [0, 0, 0];
    for (let n = 0; n < 40; n++) {
      const [one, two] = crossing(n, a, b);
      if (n % 4 === 0) two.controls = steer(two.controls, 1, NOW + 1);
      each([one, two], NOW + 15, LATE, DEEP, (t) => (worst = Math.min(worst, gapOf(one, two, t))));
      const [mine, his] = [shocksOf(one), shocksOf(two)];
      expect(Math.sign(mine.length), `${n}`).toBe(Math.sign(his.length));
      if (mine.length === 0) continue;
      shocks++;
      expect(Math.abs(mine[0].t - his[0].t), `${n}`).toBeLessThan(0.35);
      furthest = Math.max(furthest, Math.abs(mine[0].speed - his[0].speed));
    }
    console.info(`${FLEET[a].name} e ${FLEET[b].name}: ${shocks} choques, até ${(-worst).toFixed(2)} m de sobreposição e ${furthest.toFixed(2)} m/s de diferença`);
    expect(shocks).toBeGreaterThan(5);
    expect(worst).toBeGreaterThan(-0.5);
  });
});

it('com as mesmas rotas, quem calcula não importa: as duas metades saem idênticas', () => {
  for (let n = 0; n < 60; n++) {
    const [one, two] = crossing(n, n % 3, Math.floor(n / 3) % 3);
    const t = NOW + 2;
    const [a, b] = [one, two].map((it) => ({ id: it.id, profile: it.ship.profile, course: it.voyage.course, place: placeAt(it, t) }));
    const normal = { x: Math.sin(n), z: Math.cos(n) };
    const [mine, his] = encounter(a, b, normal, t);
    expect(encounter(b, a, { x: -normal.x, z: -normal.z }, t)).toEqual([his, mine]);
    if (mine.shock) expect(mine.shock.jolt! + his.shock!.jolt!).toBeCloseTo(mine.shock.speed, 9);
  }
});

it('um raspão visto por um só lado vale para os dois, uma vez', () => {
  // O segundo ainda não sabe do primeiro o que o levou ao choque: a rota que ele conhece passa ao largo.
  const one = sailing('0', FLEET[0], { x: 9.5, z: 18, heading: -0.2 }, 7, 1);
  const two = sailing('1', FLEET[2], { x: 0, z: 0, heading: 0 }, 0, 0);
  const wide = { ...known(one), voyage: { ...one.voyage, course: { ...one.voyage.course, x: 11.5 } } };
  const others = { id: '1', others: [wide] };
  const seen = advance(one.voyage, one.controls, one.ship, NOW + 4, DEEP, undefined, { id: '0', others: [known(two)] });
  const [shock] = seen.groundings;
  expect(advance(two.voyage, two.controls, two.ship, NOW + 4, DEEP, undefined, others).groundings).toEqual([]);
  // Agora chega a rota dele, com o choque.
  const at = Math.floor((shock.t - NOW) * 20) / 20 + 0.3;
  const before = advance(one.voyage, one.controls, one.ship, NOW + at, DEEP, undefined, { id: '0', others: [known(two)] });
  const told = { id: '1', others: [{ ...known(one), voyage: before.voyage }] };
  const first = advance(advance(two.voyage, two.controls, two.ship, NOW + at, DEEP, undefined, others).voyage, two.controls, two.ship, NOW + at + 0.1, DEEP, undefined, told);
  expect(first.groundings).toHaveLength(1);
  const [mirror] = first.groundings;
  expect(mirror.t).toBe(shock.t);
  expect(mirror.speed).toBe(shock.speed);
  expect(mirror.other).toBe('0');
  expect(mirror.jolt! + shock.jolt!).toBeCloseTo(shock.speed, 6);
  // O mesmo ponto do mundo, e a normal oposta.
  const [p, q] = [courseAt(before.voyage.course, shock.t), { x: 0, z: 0, heading: 0 }];
  const world = (place: typeof q, { x, z }: { x: number; z: number }, away = 1) => ({ x: place.x * away + x * Math.cos(place.heading) - z * Math.sin(place.heading), z: place.z * away + x * Math.sin(place.heading) + z * Math.cos(place.heading) });
  const [here, there] = [world(p, shock.point), world(q, mirror.point)];
  expect(Math.hypot(here.x - there.x, here.z - there.z)).toBeLessThan(0.5);
  const [out, back] = [world(p, shock.normal, 0), world(q, mirror.normal, 0)];
  expect(out.x + back.x).toBeCloseTo(0, 6);
  expect(out.z + back.z).toBeCloseTo(0, 6);
  expect(advance(first.voyage, two.controls, two.ship, NOW + at + 3, DEEP, undefined, told).groundings).toEqual([]);

  // Longe demais naquele instante, não vale.
  const far = { ...told, others: [{ ...told.others[0], voyage: { ...before.voyage, course: { ...before.voyage.course, x: before.voyage.course.x + 5 } } }] };
  expect(advance(two.voyage, two.controls, two.ship, NOW + at + 0.1, DEEP, undefined, far).groundings).toEqual([]);
});

it('um navio que segue a rota sem ninguém não prende o outro', () => {
  for (const [a, b] of [[0, 2], [2, 0], [1, 1]]) {
    // O segundo nunca responde: a rota dele continua por dentro do primeiro.
    const one = sailing('0', FLEET[a], { x: 0, z: 0, heading: 0 }, 0, 0);
    const ghost = sailing('1', FLEET[b], { x: -40, z: 0, heading: Math.PI / 2 }, 3, 1);
    const company = { id: '0', others: [known(ghost)] };
    const { voyage, groundings } = advance(one.voyage, one.controls, one.ship, NOW + 60, DEEP, undefined, company);
    expect(groundings.length).toBeGreaterThan(0);
    expect(voyage.touches).toBeUndefined();
    expect(gapOf({ ...one, voyage }, ghost, NOW + 60)).toBeGreaterThan(1);
    // De novo no comando, os dois voltam a colidir.
    const back = sailing('1', FLEET[b], { ...placeAt({ ...one, voyage }, NOW + 60), x: placeAt({ ...one, voyage }, NOW + 60).x - 40, heading: Math.PI / 2 }, 5, 1, NOW + 60);
    const again = { ...one, voyage, groundings: [] };
    together([again, back], NOW + 72);
    expect(again.groundings.length).toBeGreaterThan(0);
  }
});
