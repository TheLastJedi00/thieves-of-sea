import { describe, expect, it } from 'vitest';
import { FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { toWorld } from '../combat/flight';
import { anchorAt, sailAt } from '../controls/ship-controls';
import { freshItem } from '../items/items';
import { LIVE_SEA } from '../sea/sea-state';
import { courseAt, shipPose, topSpeed } from '../sea/ship-motion';
import type { Network } from './memory-transport';
import { seaTime, type Hand } from './schema';
import { Fleet, modelOf, nodes, OPEN, type Sailor } from './test-fleet';

const SAIL: Hand = { post: 'sail', index: 0, dir: 1 };
const HEAVE: Hand = { post: 'capstan', index: 0, dir: 1 };
const placeOf = (sailor: Sailor, t = sailor.t) => courseAt(sailor.shipOf(0).voyage.course, t);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Uma tripulação com as velas abertas, já em marcha. */
async function sailing(crew: number, network: (seat: number) => Partial<Network> = () => ({ delay: 80 }), extra: ConstructorParameters<typeof Fleet>[0] = []) {
  const fleet = await new Fleet([{ ship: crew > 2 ? 'brigantine' : 'sloop', crew, place: OPEN }, ...extra]).open(network);
  const [first] = fleet.sailors;
  await fleet.run(1000);
  first.session.work(SAIL);
  await fleet.run(12_000);
  first.session.work(null);
  await fleet.run(6000);
  return fleet;
}
const speedOf = (sailor: Sailor): number => topSpeed(sailor.shipOf(0).voyage.course, sailor.t);

describe('troca de responsável', () => {
  const ways: [string, (sailor: Sailor) => void, Partial<Network>][] = [
    ['saída', ({ session }) => session.close(), {}],
    ['queda notada na hora', ({ link }) => link.drop(), {}],
    ['queda que o servidor não nota', ({ link }) => link.drop(), { noticeTime: 60_000 }],
    ['aba escondida', (sailor) => {
      sailor.session.hide(true);
      sailor.awake = false;
    }, {}],
  ];
  it.each(ways)('por %s: o navio não salta, e as ordens voltam em até 14 s', async (_, leave, network) => {
    const fleet = await sailing(3, () => ({ delay: 80, ...network }));
    const [a, b, c] = fleet.sailors;
    expect(a.session.responsible).toBe(true);
    expect(speedOf(b)).toBeGreaterThan(0.5);
    leave(a);
    // A ordem é dada no pior momento: logo depois da queda.
    b.session.work({ post: 'helm', index: 0, dir: 1 });
    let before = placeOf(c);
    let worst = 0;
    let most = 0;
    const steered = await fleet.run(20_000, 50, () => {
      const here = placeOf(c);
      worst = Math.max(worst, gap(before, here));
      before = here;
      most = Math.max(most, [b, c].filter(({ session }) => session.responsible).length);
      return c.shipOf(0).controls.helm.rate !== 0;
    });
    expect(steered).toBeLessThanOrEqual(14_000);
    expect(most).toBeLessThanOrEqual(1);
    // Num quadro de 50 ms, a marcha não passa de 40 cm.
    expect(worst).toBeLessThan(0.5);
    expect(gap(placeOf(b), placeOf(c, b.t))).toBeLessThan(0.5);
  });

  /** Maior passo de 50 ms do navio, visto por `sailor`, em `ms`. */
  const worstStep = async (fleet: Fleet, sailor: Sailor, ms: number): Promise<number> => {
    let before = placeOf(sailor);
    let worst = 0;
    await fleet.run(ms, 50, () => {
      const here = placeOf(sailor);
      worst = Math.max(worst, gap(before, here));
      before = here;
      return false;
    });
    return worst;
  };
  const turning = async () => {
    const fleet = await sailing(3, () => ({ delay: 80, noticeTime: 60_000 }));
    fleet.sailors[0].session.work({ post: 'helm', index: 0, dir: 1 });
    await fleet.run(700);
    return fleet;
  };

  it('quem cai a meio de uma guinada deixa o navio onde os outros o veem', async () => {
    const fleet = await turning();
    const [a, b, c] = fleet.sailors;
    a.link.drop();
    // A marcha dá de 5 a 7 cm por passo; o resto seria correção.
    expect(await worstStep(fleet, c, 16_000)).toBeLessThan(0.1);
    expect([b, c].filter(({ session }) => session.responsible)).toHaveLength(1);
    // O timão ficou a girar: quem assume segue a guinada dali.
    expect(gap(placeOf(b), placeOf(c, b.t))).toBeLessThan(0.5);
  });

  it('a página do responsável que para por 8 s numa guinada também', async () => {
    const fleet = await turning();
    const [a, , c] = fleet.sailors;
    a.awake = false;
    const still = await worstStep(fleet, c, 8000);
    a.awake = true;
    expect(Math.max(still, await worstStep(fleet, c, 5000))).toBeLessThan(0.1);
    expect(a.session.responsible).toBe(true);
    expect(gap(placeOf(a), placeOf(c, a.t))).toBeLessThan(0.5);
  });

  it('a ordem de soltar a âncora não se perde', async () => {
    const fleet = await sailing(2, () => ({ delay: 80, noticeTime: 60_000 }));
    const [a, b] = fleet.sailors;
    a.link.drop();
    b.session.dropAnchor();
    // Quem mandou já a vê descer, e volta a vê-la em cima enquanto ninguém a solta.
    await fleet.run(1000);
    expect(anchorAt(b.shipOf().controls, b.t)).toBeGreaterThan(0.2);
    await fleet.run(18_000);
    expect(b.session.responsible).toBe(true);
    expect(anchorAt(b.shipOf().controls, b.t)).toBe(1);
  });

  it('quem cai solta a corda, e quem corre ou salta também', async () => {
    const fleet = await new Fleet([{ ship: 'brigantine', crew: 3, place: OPEN }]).open(() => ({ delay: 60, noticeTime: 500 }));
    const [a, b, c] = fleet.sailors;
    await fleet.run(1000);
    b.session.work(SAIL);
    c.session.work(SAIL);
    await fleet.run(1000);
    const two = a.shipOf().controls.sails[0].rate;
    b.link.drop();
    await fleet.run(1500);
    expect(a.shipOf().controls.sails[0].rate).toBeCloseTo(two / 2, 5);
    c.body = { ...c.body, running: true };
    await fleet.run(1000);
    expect(a.shipOf().controls.sails[0].rate).toBe(0);
    c.body = { ...c.body, running: false };
    c.session.work(SAIL);
    await fleet.run(500);
    c.body = { ...c.body, mode: 'air' };
    await fleet.run(500);
    expect(a.shipOf().controls.sails[0].rate).toBe(0);
  });
});

describe('mesmo mar', () => {
  it('com os relógios 5 s diferentes, os navios ficam a até 0,5 m e a até 0,1 m de altura', async () => {
    const fleet = await sailing(2, (seat) => ({ delay: 60 + 60 * seat, jitter: 30, clockError: seat ? 5000 : 0 }), [{ ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 200 } }]);
    const { length, beam, motion } = modelOf('sloop');
    for (let i = 0; i < 20; i++) {
      await fleet.run(1000);
      const poses = fleet.sailors.map((sailor) => shipPose({ length, beam, lag: motion.lag }, placeOf(sailor), LIVE_SEA, sailor.t));
      for (const pose of poses.slice(1)) {
        expect(gap(pose, poses[0])).toBeLessThan(0.5);
        expect(Math.abs(pose.y - poses[0].y)).toBeLessThan(0.1);
      }
    }
  });
});

describe('navio sem ninguém', () => {
  /** Dois a bordo, e dois observadores em navios próximos, com redes diferentes. */
  const abandoned = async (busy: (last: Sailor, fleet: Fleet) => Promise<unknown> = async () => undefined) => {
    const watchers = [150, -150].map((dx) => ({ ship: 'sloop' as const, crew: 1, place: { ...OPEN, x: OPEN.x + dx } }));
    const fleet = await sailing(2, (seat) => ({ delay: 50 + 30 * seat }), watchers);
    const [a, b, ...seers] = fleet.sailors;
    a.session.close();
    await fleet.run(5000);
    await busy(b, fleet);
    b.session.close();
    return { fleet, a, seers, left: seaTime(fleet.server.now) };
  };
  const sees = (sailor: Sailor): boolean => sailor.session.ships.some(({ slot }) => slot === 0);

  it('segue por 30 s e some no mesmo instante para todos, também para quem chega depois', async () => {
    const { fleet, seers, left } = await abandoned();
    const start = placeOf(seers[0]);
    await fleet.run(29_000);
    expect(seers.map(sees)).toEqual([true, true]);
    expect(gap(placeOf(seers[0]), start)).toBeGreaterThan(20);
    const gone = seers.map(() => 0);
    await fleet.run(3000, 20, () => {
      seers.forEach((seer, i) => (gone[i] ||= sees(seer) ? 0 : seer.t));
      return gone.every(Boolean);
    });
    for (const t of gone) expect(t).toBeCloseTo(left + 30, 0);
    expect(Math.abs(gone[0] - gone[1])).toBeLessThan(0.1);
    seers[1].session.close();
    await fleet.wait(seers[1].open({ delay: 200 }));
    await fleet.run(200);
    expect(sees(seers[1])).toBe(false);
  });

  it('quem volta em 9 min o encontra onde sumiu, parado e com as velas recolhidas, e todos o veem igual', async () => {
    const { fleet, a, seers } = await abandoned();
    await fleet.run(29_500);
    const last = placeOf(seers[0]);
    await fleet.run(9 * 60_000, 1000);
    await fleet.wait(a.open({ delay: 60 }));
    expect(sailAt(a.shipOf().controls, 0, a.t)).toBe(0);
    await fleet.run(3000);
    expect(a.session.responsible).toBe(true);
    for (const sailor of [a, ...seers]) {
      expect(gap(placeOf(sailor), last)).toBeLessThan(6);
      expect(gap(placeOf(sailor), placeOf(a))).toBeLessThan(0.5);
      expect(sailAt(sailor.shipOf(0).controls, 0, sailor.t)).toBe(0);
    }
    // E navega de novo.
    a.session.work(SAIL);
    await fleet.run(15_000);
    expect(speedOf(a)).toBeGreaterThan(0.5);
    expect(sees(seers[0])).toBe(true);
  });

  it('abandonado em curva, com a vela a recolher, volta onde os outros o viram sumir', async () => {
    const { fleet, a, seers } = await abandoned(async ({ session }, fleet) => {
      session.work({ post: 'helm', index: 0, dir: 1 });
      await fleet.run(2000);
      session.work({ post: 'sail', index: 0, dir: -1 });
      await fleet.run(500);
    });
    await fleet.run(29_500);
    const last = placeOf(seers[0]);
    await fleet.run(60_000, 1000);
    await fleet.wait(a.open({ delay: 60 }));
    await fleet.run(3000);
    for (const sailor of [a, ...seers]) expect(gap(placeOf(sailor), last)).toBeLessThan(6);
  });

  it('quem volta antes de ele sumir o encontra navegando', async () => {
    const { fleet, a, seers } = await abandoned();
    await fleet.run(15_000);
    await fleet.wait(a.open({ delay: 60 }));
    await fleet.run(30_000);
    expect(sees(seers[0])).toBe(true);
    expect(sailAt(a.shipOf().controls, 0, a.t)).toBeGreaterThan(0.9);
    expect(speedOf(a)).toBeGreaterThan(0.5);
  });
});

describe('rede ruim', () => {
  it('com 300 ± 100 ms e 5% retidas por 1 s, todas as ações se completam, cada tiro chega uma vez, e ninguém salta', async () => {
    const poor: Partial<Network> = { delay: 150, jitter: 50, holdRate: 0.05, holdTime: 1000 };
    const fleet = await new Fleet([{ ship: 'brigantine', crew: 3, place: OPEN }], 11).open(() => poor);
    const [a, b, c] = fleet.sailors;
    fleet.server.put({ [nodes.anchor(0).path]: nodes.anchor(0).write({ value: 1, rate: 0, since: 0 }) });
    await fleet.run(4000);
    // Quem anda no convés, visto pelos outros.
    let before: ReturnType<typeof toWorld> | null = null;
    let jump = 0;
    let steps = 0;
    const walk = (): boolean => {
      const speed = 2.5;
      const side = Math.floor(steps++ / 40) % 2 ? 1 : -1;
      c.body = { ...c.body, z: c.body.z + side * speed * 0.05, vz: side * speed };
      const place = a.session.mates.find(({ seat }) => seat === c.seat)?.place;
      if (place) {
        if (before) jump = Math.max(jump, Math.hypot(place.x - before.x, place.z - before.z));
        before = place;
      }
      return false;
    };
    const run = (ms: number) => {
      before = null;
      return fleet.run(ms, 50, walk);
    };
    b.session.work(HEAVE);
    await run(35_000);
    expect(anchorAt(a.shipOf().controls, a.t)).toBe(0);
    b.session.work(null);
    for (let i = 0; i < 6; i++) {
      const gun = i % 2;
      expect(await fleet.wait(b.session.takePost(`gun${gun}`))).toBe(true);
      expect(await fleet.wait(b.session.order({ kind: 'take', item: 'ball' }))).toEqual({ done: true, item: freshItem('ball') });
      expect(await fleet.wait(b.session.order({ kind: 'load', gun, item: freshItem('ball') }))).toEqual({ done: true, item: null });
      await run(LOAD_TIME * 1000 + 500);
      expect(await fleet.wait(b.session.order({ kind: 'light', gun }))).toEqual({ done: true, item: null });
      b.session.leavePost(`gun${gun}`);
      await run(FUSE_TIME * 1000 + 2500);
    }
    await run(3000);
    for (const sailor of [a, b, c]) {
      const ids = sailor.seen('shot').map(({ id }) => id);
      expect(ids).toHaveLength(6);
      expect(new Set(ids).size).toBe(6);
    }
    // Um quadro de 50 ms: no pior caso, anda como quem corre.
    expect(jump).toBeLessThan(0.4);
  });
});
