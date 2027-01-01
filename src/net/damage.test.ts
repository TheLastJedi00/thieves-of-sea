import { describe, expect, it } from 'vitest';
import { intact, type ShipDamage } from '../damage/damage';
import { atRest } from '../controls/work';
import { Fleet, modelOf, nodes, OPEN, type Plan, type Sailor } from './test-fleet';
import { shotKey } from '../damage/sources';
import type { Blow } from '../damage/damage';
import { waterAt } from '../damage/damage';
import type { MemoryTransport, Network } from './memory-transport';
import type { Cargo } from '../cargo/cargo';
import { seaTime, type Hand } from './schema';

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

/** O navio do primeiro, com furos nestas vagas, já na tela de todos. */
const leaking = async (crew: number, slots: readonly number[], network: (seat: number) => Partial<Network> = () => ({ delay: 100, jitter: 40 })): Promise<Fleet> => {
  const fleet = await new Fleet([{ ship: 'galleon', crew, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 60 } }]).open(network);
  await fleet.run(1000);
  const t = seaTime(fleet.server.now);
  write(fleet, 0, { ...intact(modelOf('galleon').hull, t), water: { amount: 20, since: t }, holes: slots.map((slot) => ({ slot, source: 'ball', mend: atRest(0) })) });
  await fleet.run(500);
  return fleet;
};
const PLANK = { kind: 'plank' } as const;
const nailing = (slot: number): Hand => ({ post: 'hole', index: slot, dir: 1 });
/** As tábuas de cada um, como o jogo as tira da mão. */
const drains = (fleet: Fleet, used: number[]) => (): boolean => {
  for (const sailor of fleet.sailors) {
    if (!sailor.session.damage.nailed(sailor.item?.kind === 'plank')) continue;
    sailor.item = null;
    sailor.session.work(null);
    used.push(sailor.seat);
  }
  return false;
};

describe('a tripulação conserta', () => {
  it('dois no mesmo furo: um trabalha e gasta a tábua, e o outro fica com a dele', { timeout: 60_000 }, async () => {
    const fleet = await leaking(3, [0, 1]);
    const [, b, c] = fleet.sailors;
    for (const it of [b, c]) {
      it.item = PLANK;
      it.session.work(nailing(0));
    }
    const used: number[] = [];
    await fleet.run(modelOf('galleon').hull.holeTime * 1000 + 3000, 50, drains(fleet, used));
    expect(officially(fleet)).toMatchObject({ holes: [{ slot: 1 }], patched: [0] });
    expect(used).toHaveLength(1);
    expect([b, c].filter(({ item }) => item?.kind === 'plank')).toHaveLength(1);
    // Quem ficou com ela prega o outro.
    const left = [b, c].find(({ item }) => item)!;
    left.session.work(nailing(1));
    await fleet.run(modelOf('galleon').hull.holeTime * 1000 + 3000, 50, drains(fleet, used));
    expect(officially(fleet)!.holes).toEqual([]);
    expect(used).toHaveLength(2);
  });

  it('quem cai no meio deixa o serviço onde estava, e outro o termina no que falta', { timeout: 60_000 }, async () => {
    const fleet = await leaking(3, [0]);
    const [, b, c] = fleet.sailors;
    const { holeTime } = modelOf('galleon').hull;
    const used: number[] = [];
    b.item = PLANK;
    b.session.work(nailing(0));
    await fleet.run((holeTime * 1000) / 2);
    b.link.drop();
    await fleet.run(5000);
    const { mend } = officially(fleet)!.holes[0];
    expect(mend.rate).toBe(0);
    expect(mend.value).toBeGreaterThan(0.2);
    expect(mend.value).toBeLessThan(0.8);
    c.item = PLANK;
    c.session.work(nailing(0));
    const took = await fleet.run(holeTime * 1000, 50, () => drains(fleet, used)() || officially(fleet)!.holes.length === 0);
    expect(took).toBeLessThan((1 - mend.value) * holeTime * 1000 + 800);
    await fleet.run(500, 50, drains(fleet, used));
    expect(used).toEqual([c.seat]);
  });

  it('o responsável cai com outro a pregar: o serviço segue, e a tábua sai uma vez', { timeout: 60_000 }, async () => {
    const fleet = await leaking(3, [0]);
    const first = leader(fleet);
    const mate = fleet.sailors.find((it) => it !== first && it.slot === 0)!;
    const used: number[] = [];
    mate.item = PLANK;
    mate.session.work(nailing(0));
    await fleet.run(1000, 50, drains(fleet, used));
    first.link.drop();
    await fleet.run(20_000, 50, drains(fleet, used));
    expect(officially(fleet)!.holes).toEqual([]);
    expect(used).toEqual([mate.seat]);
    expect(officially(fleet, 0)!.patched).toEqual([0]);
  });

  it('baldes de dois ao mesmo tempo contam todos, também na troca de responsável e na volta de quem os encheu', { timeout: 120_000 }, async () => {
    const fleet = await leaking(3, []);
    const { hull } = modelOf('galleon');
    const first = leader(fleet);
    const [b, c] = fleet.sailors.filter((it) => it !== first && it.slot === 0);
    const scoop = (sailor: Sailor): number => sailor.session.damage.dip(sailor.t);
    expect([scoop(b), scoop(c)]).toEqual([1, 1]);
    await fleet.run(1500);
    const now = () => waterAt(officially(fleet)!, hull, seaTime(fleet.server.now));
    expect(now()).toBe(18);
    first.link.drop();
    expect([scoop(b), scoop(c)]).toEqual([1, 1]);
    b.session.damage.pourBack(1);
    await fleet.run(16_000);
    expect(now()).toBe(17);
    c.session.close();
    await fleet.wait(c.open({ delay: 60 }, 'volta'));
    await fleet.run(2000);
    expect(now()).toBe(17);
    expect(scoop(c)).toBe(1);
    await fleet.run(1500);
    expect(now()).toBe(16);
    // Um saldo que volta a zero também é dito.
    for (let i = 0; i < 2; i++) b.session.damage.pourBack(1);
    await fleet.run(1500);
    expect(now()).toBe(18);
  });

  it('ninguém tira mais água do que há, nem antes de o responsável descontar', { timeout: 60_000 }, async () => {
    const fleet = await leaking(3, [], () => ({ delay: 600 }));
    const t = seaTime(fleet.server.now);
    write(fleet, 0, { ...officially(fleet)!, water: { amount: 1.5, since: t } });
    await fleet.run(1500);
    const b = fleet.sailors.find((it) => !it.session.responsible && it.slot === 0)!;
    expect([1, 2, 3].map(() => b.session.damage.dip(b.t))).toEqual([1, 0.5, 0]);
  });

  it('o inimigo a bordo não conserta, não esvazia nem grava o dano, mas leva a carga', { timeout: 60_000 }, async () => {
    const fleet = await leaking(1, [0]);
    const [, enemy] = fleet.sailors;
    enemy.item = PLANK;
    enemy.ship = 0;
    enemy.body = { ...enemy.body, frame: 'ship-0' };
    enemy.session.work(nailing(0));
    expect(enemy.session.damage.dip(enemy.t)).toBe(0);
    await fleet.run(8000);
    expect(officially(fleet)!.holes).toHaveLength(1);
    await expect(fleet.wait(enemy.link.write({ [nodes.damage(0).path]: nodes.damage(0).write({ damage: intact(modelOf('galleon').hull, enemy.t), tally: {} }) }))).rejects.toThrow();
    put(fleet, { id: 'a', kind: 'chest', at: { in: 'ship', ship: 'ship-0', spot: 2 } });
    await fleet.run(500);
    expect(await fleet.wait(enemy.session.cargo.ask({ kind: 'take', id: 'a', player: enemy.session.cargo.me }))).toBe(true);
    await fleet.run(500);
    expect(cargoAt(fleet, 'a')).toEqual({ in: 'hands', player: String(enemy.seat) });
  });
});

const put = (fleet: Fleet, ...list: readonly Cargo[]): void => list.forEach((cargo) => fleet.server.put({ [nodes.cargo(cargo.id).path]: nodes.cargo(cargo.id).write(cargo) }));
const cargoAt = (fleet: Fleet, id: string) => nodes.cargo(id).read(fleet.server.peek(nodes.cargo(id).path))?.at ?? null;
const stowed = (id: string, spot: number, ship = 0): Cargo => ({ id, kind: 'chest', at: { in: 'ship', ship: `ship-${ship}`, spot } });
const tends = (fleet: Fleet) => (): boolean => {
  for (const { session, link } of fleet.sailors) if (link.status === 'online') session.cargo.tend(({ x, z }) => ({ in: 'water', x, z, depth: 0, since: seaTime(fleet.server.now) }));
  return false;
};

describe('a carga entre várias pessoas', () => {
  const pair = (network: (seat: number) => Partial<Network> = () => ({ delay: 120, jitter: 60 })) => new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 40 } }]).open(network);

  it('três pegam o mesmo volume: um só o leva, e todos o veem com ele', { timeout: 60_000 }, async () => {
    const fleet = await pair((seat) => ({ delay: 80 + 60 * seat, jitter: 60 }));
    put(fleet, stowed('a', 0), stowed('b', 1));
    await fleet.run(1000);
    const replies = await fleet.wait(Promise.all(fleet.sailors.map(({ session }) => session.cargo.ask({ kind: 'take', id: 'a', player: session.cargo.me }))));
    expect(replies.filter(Boolean)).toHaveLength(1);
    await fleet.run(1000);
    const winner = { in: 'hands', player: String(fleet.sailors[replies.indexOf(true)].seat) };
    for (const { session } of fleet.sailors) expect(session.cargo.all.find(({ id }) => id === 'a')?.at).toEqual(winner);
    // Com as mãos cheias, ele não leva outro.
    const { session } = fleet.sailors[replies.indexOf(true)];
    expect(await fleet.wait(session.cargo.ask({ kind: 'take', id: 'b', player: session.cargo.me }))).toBe(false);
  });

  it('dois pousam no mesmo lugar ao mesmo tempo: um deles passa ao lugar livre', { timeout: 60_000 }, async () => {
    const fleet = await pair();
    const [a, b] = fleet.sailors;
    put(fleet, { id: 'a', kind: 'chest', at: { in: 'hands', player: '0' } }, { id: 'b', kind: 'chest', at: { in: 'hands', player: '1' } });
    await fleet.run(1000);
    await fleet.wait(Promise.all([a, b].map(({ session: { cargo } }) => cargo.ask({ kind: 'put', player: cargo.me, at: { in: 'ship', ship: 'ship-0', spot: 0 } }))));
    await fleet.run(3000, 50, tends(fleet));
    const spots = ['a', 'b'].map((id) => cargoAt(fleet, id));
    expect(spots).toEqual([{ in: 'ship', ship: 'ship-0', spot: 0 }, { in: 'ship', ship: 'ship-0', spot: 1 }]);
  });

  it('quem cai da rede larga o que levava onde estava; quem só hesita, não', { timeout: 60_000 }, async () => {
    const fleet = await pair();
    const [, b] = fleet.sailors;
    put(fleet, { id: 'a', kind: 'chest', at: { in: 'hands', player: '1' } });
    await fleet.run(3000, 50, tends(fleet));
    expect(cargoAt(fleet, 'a')).toEqual({ in: 'hands', player: '1' });
    b.link.drop();
    await fleet.run(8000, 50, tends(fleet));
    expect(cargoAt(fleet, 'a')).toMatchObject({ in: 'water' });
    b.link.restore();
    await fleet.run(3000, 50, tends(fleet));
    expect(b.session.cargo.all[0].at).toMatchObject({ in: 'water' });
  });

  it('o volume vencido some do banco, uma vez', { timeout: 60_000 }, async () => {
    const fleet = await pair();
    put(fleet, { id: 'a', kind: 'chest', at: { in: 'water', x: 1500, z: 1000, depth: 0, since: seaTime(fleet.server.now) - 600 } });
    await fleet.run(500);
    expect(fleet.sailors[0].session.cargo.all).toEqual([]);
    await fleet.run(6000, 50, tends(fleet));
    expect(cargoAt(fleet, 'a')).toBeNull();
  });
});
