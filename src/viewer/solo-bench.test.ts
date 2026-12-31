import { expect, it } from 'vitest';
import { createControls } from '../controls/ship-controls';
import { atRest } from '../controls/work';
import { createGear } from '../items/crew';
import { HARBORS } from '../world/harbors';
import { startVoyage } from '../controls/voyage';
import { LocalServer, openSolo } from '../net/local-transport';
import { seaTime } from '../net/schema';
import type { SelfReport, SessionEvent } from '../net/session';
import { deckOf, modelOf, OPEN } from '../net/test-fleet';
import { createBody } from '../player/frames';
import { createVitals } from '../player/vitals';
import { courseAt } from '../sea/ship-motion';
import { SoloBench } from './solo-bench';

it('o painel muda a viagem de quem está sozinho pelo banco dela, e a sessão segue dali', async () => {
  let now = Date.UTC(2027, 0, 1);
  const server = new LocalServer(() => now);
  const session = await openSolo({ ship: 'sloop', place: OPEN, deviceNow: () => now, modelOf }, server);
  const bench = new SoloBench(server);
  const events: SessionEvent[] = [];
  session.onEvent((event) => events.push(event));
  const self: SelfReport = { body: createBody('ship-0', 0, 3, 0), ship: 0, vitals: createVitals(), killedBy: null, item: null };
  const step = async (seconds = 0.05) => {
    now += seconds * 1000;
    session.update(seaTime(now), self);
    for (let i = 0; i < 400; i++) await Promise.resolve();
  };
  const own = () => session.ships[0];
  await step();

  bench.sail(startVoyage({ x: 1600, z: 1050, heading: 1 }, seaTime(now)));
  bench.rig({ sails: [{ value: 1, rate: 0, since: 0 }], anchor: { value: 0, rate: 0, since: 0 } });
  await step();
  await step();
  expect(courseAt(own().voyage.course, seaTime(now)).x).toBeCloseTo(1600, 0);
  for (let i = 0; i < 100; i++) await step();
  const { x, z } = courseAt(own().voyage.course, seaTime(now));
  expect(Math.hypot(x - 1600, z - 1050)).toBeGreaterThan(3);

  await session.order({ kind: 'take', item: 'ball' });
  bench.restock(deckOf('sloop').stores);
  bench.prime(own().gear.cannons, { kind: 'ball', litAt: null }, seaTime(now));
  bench.light(seaTime(now));
  bench.man({ gun0: 3 }, {});
  await step();
  await step();
  expect(own().gear.stock.fresh.ball).toBe(deckOf('sloop').stores.ball);
  expect(events.filter(({ kind }) => kind === 'shot').length).toBe(own().gear.cannons.length);
  expect(session.lighthouse).toBeCloseTo(seaTime(now), 0);
  expect(own().posts).toEqual({ gun0: 3 });
  bench.light(null);

  // Dois ajudantes baixam a mesma vela com o jogador, e somem com ela.
  const hand = { post: 'sail', index: 0, dir: -1 } as const;
  session.work(hand);
  bench.help(2, hand);
  await step();
  await step();
  expect(own().controls.sails[0].rate).toBeLessThan(0);
  const helped = own().controls.sails[0].rate;
  expect(session.mates.map(({ nickname }) => nickname)).toEqual(['Ajudante 1', 'Ajudante 2']);
  bench.help(0, null);
  await step();
  await step();
  expect(own().controls.sails[0].rate).toBeGreaterThan(helped);
  expect([session.mates.length, session.lighthouse]).toEqual([0, null]);
  session.close();
});

it('o navio que volta do naufrágio recomeça no porto, com a âncora no fundo e o estoque cheio', async () => {
  let now = Date.UTC(2027, 0, 1);
  const server = new LocalServer(() => now);
  const session = await openSolo({ ship: 'brigantine', place: OPEN, deviceNow: () => now, modelOf }, server);
  const bench = new SoloBench(server);
  const self: SelfReport = { body: createBody('ship-0', 0, 3, 0), ship: 0, vitals: createVitals(), killedBy: null, item: null };
  const step = async () => {
    now += 50;
    session.update(seaTime(now), self);
    for (let i = 0; i < 400; i++) await Promise.resolve();
  };
  const own = () => session.ships[0];
  await step();
  const { stores } = deckOf('brigantine');
  const first = own();
  bench.rig({ sails: first.controls.sails.map(() => atRest(1)), anchor: atRest(0) });
  bench.prime(first.gear.cannons, { kind: 'ball', litAt: null }, seaTime(now) + 100);
  bench.tend({ meat: { kind: 'pork', cooked: 3 }, since: seaTime(now) });
  await session.order({ kind: 'take', item: 'plank' });
  for (let i = 0; i < 40; i++) await step();
  expect([own().gear.stock.fresh.plank, own().controls.sails[0].value]).toEqual([stores.plank - 1, 1]);

  const place = HARBORS[2].place;
  bench.renew({ controls: { ...createControls({ masts: first.controls.sails }, first.controls.lamps.length), anchor: atRest(1) }, voyage: startVoyage(place, seaTime(now)), gear: createGear(stores, first.gear.cannons.length) }, stores);
  for (let i = 0; i < 100; i++) await step();
  const at = courseAt(own().voyage.course, seaTime(now));
  expect(Math.hypot(at.x - place.x, at.z - place.z)).toBeLessThan(0.5);
  expect(own().gear).toEqual(createGear(stores, first.gear.cannons.length));
  expect([...own().controls.sails.map(({ value }) => value), own().controls.anchor.value, own().controls.helm.value]).toEqual([...first.controls.sails.map(() => 0), 1, 0]);
  session.close();
});

it('o dano que se dá à sessão pesa na rota e na roda do timão (spec 018)', async () => {
  let now = Date.UTC(2027, 0, 1);
  let hurt = false;
  const server = new LocalServer(() => now);
  const session = await openSolo({ ship: 'sloop', place: OPEN, deviceNow: () => now, modelOf, wounds: () => (hurt ? { since: seaTime(now), speedAt: () => 0, turnAt: () => 0, sails: [1], wheel: 0.5 } : undefined) }, server);
  const bench = new SoloBench(server);
  const self: SelfReport = { body: createBody('ship-0', 0, 3, 0), ship: 0, vitals: createVitals(), killedBy: null, item: null };
  const run = async (seconds: number) => {
    for (let past = 0; past < seconds; past += 0.05) {
      now += 50;
      session.update(seaTime(now), self);
      for (let i = 0; i < 50; i++) await Promise.resolve();
    }
  };
  bench.rig({ sails: [atRest(1)], anchor: atRest(0) });
  await run(6);
  expect(session.ships[0].voyage.course.speed).toBeGreaterThan(0);
  hurt = true;
  await run(1.2);
  expect(session.ships[0].voyage.course.speed).toBe(0);
});
