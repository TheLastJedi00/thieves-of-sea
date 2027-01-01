import { describe, expect, it } from 'vitest';
import { intact, type ShipDamage } from '../damage/damage';
import { atRest } from '../controls/work';
import { Fleet, modelOf, nodes, OPEN, type Plan, type Sailor } from './test-fleet';
import { shotKey } from '../damage/sources';
import type { Blow } from '../damage/damage';
import { waterAt } from '../damage/damage';
import type { MemoryTransport } from './memory-transport';
import { seaTime } from './schema';

/** Dano, reparo e naufrágio entre jogadores, no transporte em memória. */

const holed = (t: number, slots: readonly number[] = [0]): ShipDamage => ({ ...intact(modelOf('sloop').hull, t), holes: slots.map((slot) => ({ slot, source: 'ball', mend: atRest(0) })) });
const write = (fleet: Fleet, slot: 0 | 1, damage: ShipDamage) => fleet.server.put({ [nodes.damage(slot).path]: nodes.damage(slot).write({ damage, tally: {} }) });

describe('quem escuta o dano', () => {
  it('a própria tripulação, de qualquer distância; os outros, a até 1.000 m', { timeout: 60_000 }, async () => {
    const far = await new Fleet([{ ship: 'sloop', crew: 1, place: OPEN }, { ship: 'sloop', crew: 2, place: { ...OPEN, x: OPEN.x + 1300 } }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 900 } }]).open();
    const [away, , mate, near] = far.sailors;
    // Um dos dois do navio atingido está com o outro.
    await far.run(1000);
    write(far, 1, holed(seaTime(far.server.now)));
    await far.run(1000);
    expect(away.shipOf(1).damage).toBeNull();
    expect(near.shipOf(1).damage?.holes).toHaveLength(1);
    Object.assign(mate, { ship: 0, body: { ...mate.body, frame: 'ship-0' } });
    write(far, 1, holed(seaTime(far.server.now), [0, 1]));
    await far.run(1000);
    expect(mate.shipOf().damage?.holes).toHaveLength(2);
  });
});

const PAIR: readonly Plan[] = [{ ship: 'galleon', crew: 3, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 150 } }];
const blowAt = (id: string, t: number, slot: number, over: Partial<Blow> = {}): Blow => ({ id, source: 'ball', t, holes: [slot], masts: [], yards: [], helm: false, side: 1, ...over });
/** Cada um da tripulação vê cada tiro acertar o navio dele 1 s depois do disparo, e fura a vaga da vez. */
const watches = (sailor: Sailor): void => {
  sailor.session.onEvent((event) => {
    if (event.kind !== 'shot' || event.seat === sailor.seat) return;
    const { id, shot } = event;
    sailor.session.damage.hurt(shot.t + 1, () => blowAt(shotKey({ id, t: shot.t }), shot.t + 1, shot.seq));
  });
};
const shoots = ({ session, t }: Sailor) => session.throwItem({ t, position: { x: OPEN.x + 150, y: 3, z: OPEN.z }, velocity: { x: -60, y: 2, z: 0 }, item: { kind: 'ball', litAt: null }, explodesAt: null, from: 1, thrown: false });
const leader = (fleet: Fleet): Sailor => fleet.sailors.find(({ slot, session }) => slot === 0 && session.responsible)!;
const officially = (fleet: Fleet, slot: 0 | 1 = 0): ShipDamage | undefined => nodes.damage(slot).read(fleet.server.peek(nodes.damage(slot).path))?.damage;

describe('dano pelo responsável', () => {
  const combat = async (): Promise<Fleet> => {
    const fleet = await new Fleet(PAIR).open((seat) => ({ delay: 80 + 40 * seat, jitter: 40 }));
    for (const sailor of fleet.sailors.slice(0, 3)) watches(sailor);
    await fleet.run(1000);
    return fleet;
  };

  it('um tiro que todos veem conta uma vez, e todos leem o mesmo dano e a mesma água', { timeout: 60_000 }, async () => {
    const fleet = await combat();
    const gunner = fleet.sailors[3];
    for (let i = 0; i < 4; i++) {
      shoots(gunner);
      await fleet.run(700);
    }
    await fleet.run(2000);
    const damage = officially(fleet)!;
    expect(damage.holes.map(({ slot }) => slot)).toEqual([0, 1, 2, 3]);
    const t = seaTime(fleet.server.now);
    const { hull } = modelOf('galleon');
    for (const sailor of fleet.sailors) expect(waterAt(sailor.shipOf(0).damage!, hull, t)).toBe(waterAt(damage, hull, t));
    // O navio com água anda menos do que o inteiro, também para quem o assumir.
    expect(waterAt(damage, hull, t)).toBeGreaterThan(0);
  });

  it('o responsável cai no meio do combate: o próximo conta o que o outro não gravou, e nada duas vezes', { timeout: 120_000 }, async () => {
    const fleet = await combat();
    const gunner = fleet.sailors[3];
    const first = leader(fleet);
    shoots(gunner);
    await fleet.run(2000);
    expect(officially(fleet)!.holes).toHaveLength(1);
    // Dois tiros enquanto não há responsável.
    (first.link as MemoryTransport).network = { ...first.link.network, noticeTime: 9000 };
    first.link.drop();
    shoots(gunner);
    await fleet.run(1500);
    shoots(gunner);
    await fleet.run(1500);
    expect(officially(fleet)!.holes).toHaveLength(1);
    await fleet.run(14_000);
    const second = leader(fleet);
    expect(second).not.toBe(first);
    expect(officially(fleet)!.holes.map(({ slot }) => slot).sort()).toEqual([0, 1, 2]);
    // O que caiu volta, escuta o anel de novo e o assume depois do outro.
    first.link.restore();
    await fleet.run(4000);
    second.link.drop();
    await fleet.run(16_000);
    shoots(gunner);
    await fleet.run(3000);
    expect(officially(fleet)!.holes.map(({ slot }) => slot).sort()).toEqual([0, 1, 2, 3]);
  });

  it('quem chega a bordo e assume conta os tiros dos últimos 12 s que ainda estão no anel', { timeout: 120_000 }, async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 150 } }]).open();
    const [ana, bia, gunner] = fleet.sailors;
    await fleet.run(1000);
    // Os dois param: o tiro não é contado por ninguém.
    ana.awake = bia.awake = false;
    shoots(gunner);
    await fleet.run(3000);
    ana.link.close();
    bia.link.close();
    const before = bia.seen('shot').length;
    const back = bia.open({ delay: 60 }, 'volta');
    // Quem escuta os eventos desde a entrada os recebe.
    await fleet.wait(back);
    bia.awake = true;
    watches(bia);
    await fleet.run(16_000);
    expect(bia.session.responsible).toBe(true);
    expect(bia.seen('shot')).toHaveLength(before + 1);
    expect(officially(fleet)!.holes).toHaveLength(1);
  });

  it('mastro caído recolhe a vela na mesma gravação, e a trégua acaba quando alguém se arma', { timeout: 60_000 }, async () => {
    const fleet = await combat();
    const captain = leader(fleet);
    const mate = fleet.sailors.find((it) => it !== captain && it.slot === 0)!;
    captain.session.work({ post: 'sail', index: 1, dir: 1 });
    await fleet.run(4000);
    captain.session.work(null);
    const t = captain.t;
    captain.session.damage.hurt(t, () => blowAt('3-9:a', t, 0, { holes: [], masts: [1, 1, 1] }));
    await fleet.run(5000);
    expect(officially(fleet)!.masts[1].fell).not.toBeNull();
    expect(mate.shipOf().controls.sails[1]).toMatchObject({ value: 0, rate: 0 });
    const calm = { ...officially(fleet)!, truceUntil: captain.t + 50 };
    fleet.server.put({ [nodes.damage(0).path]: nodes.damage(0).write({ damage: calm, tally: {} }) });
    await fleet.run(500);
    captain.session.damage.hurt(captain.t, () => blowAt('3-10:b', captain.t, 5));
    await fleet.run(500);
    expect(officially(fleet)!).toMatchObject({ holes: [] });
    mate.item = { kind: 'bomb', litAt: mate.t };
    await fleet.run(1000);
    expect(officially(fleet)!.truceUntil).toBeNull();
  });
});
