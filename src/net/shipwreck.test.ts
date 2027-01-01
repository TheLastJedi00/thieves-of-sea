import { describe, expect, it } from 'vitest';
import { intact, isSunk, sinksAt, type ShipDamage } from '../damage/damage';
import { harborFor, HARBOR_ROOM } from '../damage/homecoming';
import { STAGES } from '../damage/sinking';
import { inTruce } from '../damage/truce';
import { freshItem, fullStock } from '../items/items';
import { courseAt } from '../sea/ship-motion';
import { HARBORS } from '../world/harbors';
import { startVoyage } from '../controls/voyage';
import { seaTime } from './schema';
import type { ShipSlot } from './position';
import { Fleet, modelOf, nodes, OPEN, type Sailor } from './test-fleet';

/** O naufrágio e a volta, com o banco em memória. */
const { hull } = modelOf('sloop');
const officially = (fleet: Fleet, slot: ShipSlot = 0): ShipDamage => nodes.damage(slot).read(fleet.server.peek(nodes.damage(slot).path))!.damage;
const fill = (fleet: Fleet, slot: ShipSlot = 0, after = 0): void => {
  const t = seaTime(fleet.server.now);
  const holes = after === 0 ? [] : [{ slot: 0, source: 'ball' as const, mend: { value: 0, rate: 0, since: 0 } }];
  const leak = { ...intact(hull, t, 3), holes };
  const flow = (hull.capacity - hull.capacity / 2) / (sinksAt({ holes, water: { amount: hull.capacity / 2, since: 0 } }, hull) ?? 1);
  fleet.server.put({ [nodes.damage(slot).path]: nodes.damage(slot).write({ damage: { ...leak, water: { amount: hull.capacity - flow * after, since: t } }, tally: { 1: { buckets: 4, planks: 2 } } }) });
};
const placeOf = (sailor: Sailor, slot: ShipSlot = 0) => courseAt(sailor.shipOf(slot).voyage.course, sailor.t);
const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('naufrágio e volta', () => {
  it('30 s depois de encher, volta inteiro no porto livre, com o básico e em trégua, igual para todos', { timeout: 60_000 }, async () => {
    const first = harborFor(OPEN, []).place;
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...first, x: first.x + 5 } }]).open((seat) => ({ delay: 100 + 40 * seat, jitter: 50 }));
    await fleet.run(1000);
    const [a, b, other] = fleet.sailors;
    expect(await fleet.wait(b.session.order({ kind: 'take', item: 'ball' }))).toMatchObject({ done: true });
    expect(await fleet.wait(b.session.order({ kind: 'cook', item: freshItem('pork') }))).toMatchObject({ done: true });
    // Comprado no Armazém, acima do básico, e a aparência: um se perde com o navio, a outra não.
    const ship = nodes.ship(0).read(fleet.server.peek(nodes.ship(0).path))!;
    const basic = fullStock(modelOf('sloop').stores).fresh.ball;
    fleet.server.put({ [nodes.stock(0, 'ball').path]: basic + 8, [nodes.ship(0).path]: nodes.ship(0).write({ ...ship, livery: '3.0.0.1.2' }) });
    await fleet.run(1000);
    expect(a.shipOf().gear.stock.fresh.ball).toBe(basic + 8);
    fill(fleet);
    await fleet.run(2000);
    const sunk = sinksAt(officially(fleet), hull)!;
    a.session.work({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(2000);
    // No fundo, nada responde.
    expect(a.shipOf().controls.sails[0].rate).toBe(0);
    a.session.work(null);
    await fleet.run((sunk + STAGES.back - 1 - seaTime(fleet.server.now)) * 1000);
    expect(officially(fleet).life).toBe(3);
    await fleet.run(3000);
    const harbor = harborFor(OPEN, [first]).place;
    expect(near(harbor, first)).toBeGreaterThan(HARBOR_ROOM);
    const damage = officially(fleet);
    expect(damage).toMatchObject({ life: 4, holes: [], water: { amount: 0 } });
    expect(nodes.damage(0).read(fleet.server.peek(nodes.damage(0).path))!.tally).toEqual({ 1: { buckets: 4, planks: 2 } });
    for (const sailor of [a, b, other]) {
      const ship = sailor.shipOf(0);
      expect(near(placeOf(sailor), harbor)).toBeLessThan(0.5);
      expect(ship.controls.sails.every(({ value, rate }) => value === 0 && rate === 0)).toBe(true);
    }
    expect(b.shipOf().gear).toMatchObject({ stock: { fresh: fullStock(modelOf('sloop').stores).fresh, cooked: [] }, stove: { meat: null } });
    expect(b.shipOf().livery).toBe('3.0.0.1.2');
    expect(inTruce(b.shipOf().damage, b.t)).toBe(true);
    // E volta a navegar.
    b.session.work({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(3000);
    expect(a.shipOf().controls.sails[0].rate).toBeGreaterThan(0);
  });

  it('o responsável cai com o navio no fundo: o outro o traz, uma vez só', { timeout: 60_000 }, async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    await fleet.run(1000);
    fill(fleet);
    await fleet.run(25_000);
    fleet.sailors.find(({ session }) => session.responsible)!.link.drop();
    await fleet.run(25_000);
    expect(officially(fleet)).toMatchObject({ life: 4 });
    expect(HARBORS.some(({ place }) => near(place, nodes.voyage(0).read(fleet.server.peek(nodes.voyage(0).path))!.course) < 1)).toBe(true);
  });

  it('enche nos 30 s depois de a última pessoa sair: quem volta o encontra no fundo, e ele volta ao porto', { timeout: 120_000 }, async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 1, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 300 } }]).open();
    const [a, watcher] = fleet.sailors;
    await fleet.run(1000);
    fill(fleet, 0, 12);
    a.session.close();
    await fleet.run(20_000);
    expect(isSunk(watcher.shipOf(0).damage!, hull, watcher.t)).toBe(true);
    await fleet.run(120_000, 250);
    await fleet.wait(a.open({ delay: 60 }, 'volta'));
    await fleet.run(3000);
    expect(officially(fleet)).toMatchObject({ life: 4, holes: [] });
    expect(HARBORS.some(({ place }) => near(place, placeOf(a)) < 1)).toBe(true);
  });

  it('a rota só salta com vida nova, num porto, e trinta segundos depois do porão cheio', { timeout: 60_000 }, async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 1, place: OPEN }]).open();
    const [a] = fleet.sailors;
    await fleet.run(1000);
    fill(fleet);
    await fleet.run(5000);
    const { place } = harborFor(OPEN, []);
    const t = a.t;
    const jump = (to: { x: number; z: number }, damage?: ShipDamage) => fleet.wait(a.link.write({ [nodes.voyage(0).path]: nodes.voyage(0).write(startVoyage({ ...place, ...to }, t)), ...(damage && { [nodes.damage(0).path]: nodes.damage(0).write({ damage, tally: {} }) }) }));
    const again = intact(hull, t, 4, t + 60);
    await expect(jump(place)).rejects.toThrow();
    // Cedo demais.
    await expect(jump(place, again)).rejects.toThrow();
    a.awake = false;
    await fleet.run(28_000);
    // O único responsável dorme: a concessão dele venceu, e nem no porto se escreve.
    await expect(jump(place, again)).rejects.toThrow();
  });

  it('a carga do navio que afunda vai à tona uma vez, pelo responsável, e a das mãos, por quem a leva', { timeout: 60_000 }, async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open((seat) => ({ delay: 80 + 60 * seat, jitter: 40 }));
    await fleet.run(1000);
    for (const [id, at] of [['a', { in: 'ship', ship: 'ship-0', spot: 0 }], ['b', { in: 'ship', ship: 'ship-0', spot: 1 }], ['c', { in: 'hands', player: '1' }]] as const) fleet.server.put({ [nodes.cargo(id).path]: nodes.cargo(id).write({ id, kind: 'chest', at }) });
    fill(fleet);
    await fleet.run(1000);
    const at = sinksAt(officially(fleet), hull)!;
    await fleet.run(25_000, 50, () => {
      for (const { session, t } of fleet.sailors) if (t >= at) session.cargo.spill({ ship: 'ship-0', aboard: [session.cargo.me], x: OPEN.x, z: OPEN.z, sinksAt: at, groundAt: () => -40 });
      return false;
    });
    const afloat = ['a', 'b', 'c'].map((id) => nodes.cargo(id).read(fleet.server.peek(nodes.cargo(id).path))!.at);
    expect(afloat.every((it) => it.in === 'water')).toBe(true);
    const spots = afloat as { x: number; z: number }[];
    for (const [i, one] of spots.entries()) for (const two of spots.slice(i + 1)) expect(near(one, two)).toBeGreaterThan(1);
    for (const { session } of fleet.sailors) expect(session.cargo.all).toHaveLength(3);
  });
});
