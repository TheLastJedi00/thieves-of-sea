import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { armShot } from '../combat/arm-shot';
import { freshItem } from '../items/items';
import { atRest } from '../controls/work';
import type { ShipSlot } from './position';
import { shotKey } from '../damage/sources';
import { isSunk } from '../damage/damage';
import { shipFrameId } from './schema';
import { Fleet, modelOf, nodes, OPEN, type Plan, type Sailor } from './test-fleet';

/** Limites do `context.md`, em MB por hora. */
const VOYAGE = 6;
const WORST = 35;
const WARMUP = 6000;
const near = (i: number) => ({ x: OPEN.x + 70 * (i % 2), z: OPEN.z + 70 * Math.floor(i / 2), heading: 0 });

/** Alguém que anda pelo convés mudando de rumo `rate` vezes por segundo, em média. */
function stroll({ body, seat, t }: Sailor, rate: number): Sailor['body'] {
  const leg = Math.floor(t * rate + seat * 0.37);
  const turn = ((leg * 7919 + seat * 104_729) % 628) / 100;
  const [vx, vz] = [2 * Math.sin(turn), 2 * Math.cos(turn)];
  // Fica perto do meio do convés.
  const [x, z] = [body.x + (vx - body.x * 0.5) * 0.1, body.z + (vz - body.z * 0.5) * 0.1];
  return { ...body, x, z, vx, vz, yaw: turn };
}

interface Scene {
  readonly plans: readonly Plan[];
  /** Mudanças de rumo por segundo de quem anda. */
  readonly rate: number;
  /** Trabalho com as cordas a cada tantos segundos, por pessoa. */
  readonly work: number;
  /** Artilheiros por navio, que carregam e disparam sem parar. */
  readonly gunners: number;
  /** Todos trocam tiros de revólver e golpes de espada, sem parar. */
  readonly brawl?: boolean;
}

/** MB por hora que cada um baixa, com dano, baldes e carga, e os tiros por minuto. */
async function measure({ plans, rate, work, gunners, brawl = false }: Scene, seconds = 30) {
  const fleet = new Fleet(plans);
  const { sailors, server } = fleet;
  // De velas abertas: parado, a rota não muda.
  plans.forEach(({ ship }, slot) => modelOf(ship).masts.forEach((_, mast) => server.put({ [nodes.sail(slot as ShipSlot, mast).path]: nodes.sail(0, 0).write(atRest(1)) })));
  await fleet.open(() => ({ delay: 70, jitter: 20 }));
  // Todo tiro acerta o navio seguinte, e quem é dele o vê. Uma bala acerta uma peça só: de cada quatro, uma dá num mastro.
  const targets = plans.length;
  for (const sailor of sailors) {
    sailor.session.onEvent((event) => {
      if (event.kind !== 'shot' || event.shot.thrown || event.shot.from === null || (event.shot.from + 1) % targets !== sailor.slot) return;
      const { id, shot: { t, seq } } = event;
      sailor.session.damage.hurt(t + 1, (hull) => ({ id: shotKey({ id, t }), source: 'ball', t: t + 1, holes: seq % 4 ? [(event.seat * 3 + seq) % hull.slots.length] : [], masts: seq % 4 ? [] : [seq % hull.masts], yards: [], helm: false, side: 1 }));
    });
  }
  if (gunners > 0) plans.forEach((_, slot) => server.put({ [nodes.cargo(`arca${slot}`).path]: nodes.cargo(`arca${slot}`).write({ id: `arca${slot}`, kind: 'chest', at: { in: 'ship', ship: shipFrameId(slot as ShipSlot), spot: 0 } }) }));
  const step = 100;
  let shots = 0;
  let carried = 0;
  /** Quem não atira despeja um balde a cada 5 s, o ritmo da tabela da spec, e pega ou larga uma arca a cada 10. */
  const toil = async (sailor: Sailor): Promise<void> => {
    for (let i = 0; ; i++) {
      await pause(5000);
      sailor.session.damage.dip(sailor.t);
      if (i % 2) continue;
      const ship = shipFrameId(sailor.slot);
      const player = sailor.session.cargo.me;
      const held = sailor.session.cargo.all.some(({ at }) => at.in === 'hands' && at.player === player);
      if (await sailor.session.cargo.ask(held ? { kind: 'put', player, at: { in: 'ship', ship, spot: 0 } } : { kind: 'take', id: `arca${sailor.slot}`, player })) carried++;
    }
  };
  const frame = async (): Promise<void> => {
    for (const sailor of sailors) {
      sailor.body = stroll(sailor, rate);
      const phase = (sailor.t + sailor.seat * 1.7) % work;
      // Num combate, o último de cada navio fica no timão, e o navio está quase sempre em curva.
      const steers = gunners > 0 && sailor.seat % 3 === 2;
      if (phase < step / 1000) sailor.session.work(steers ? { post: 'helm', index: 0, dir: Math.floor(sailor.t / work) % 2 ? 1 : -1 } : { post: 'brace', index: sailor.seat % 2, dir: 1 });
      else if (phase > 2) sailor.session.work(null);
    }
    await fleet.run(step, step);
  };
  const gun = async (sailor: Sailor, index: number): Promise<void> => {
    const { session } = sailor;
    if (!(await session.takePost(`gun${index}`))) throw new Error('Posto ocupado');
    for (let i = 0; ; i++) {
      const taken = await session.order({ kind: 'take', item: 'ball' });
      if (!taken.done || !taken.item) continue;
      sailor.item = taken.item;
      // O caminho do baú ao canhão, a carga e a mira.
      await pause(2500);
      sailor.item = null;
      await session.order({ kind: 'load', gun: index, item: freshItem('ball') });
      await pause(1100);
      session.aim(index, i % 2 ? 1 : -1, 0);
      await pause(400);
      session.aim(index, 0, 0);
      await session.order({ kind: 'light', gun: index });
      shots++;
      await pause(2000);
      if (i % 5 === 4) server.put({ [nodes.stock(sailor.slot, 'ball').path]: 20 });
    }
  };
  const pause = (ms: number): Promise<void> => new Promise((resolve) => server.schedule(server.now + ms, resolve));
  /** Um tambor de revólver, a recarga com a espada, e de novo. */
  const fight = async (sailor: Sailor): Promise<void> => {
    await pause(sailor.seat * 130);
    for (let i = 0; ; i++) {
      const arm = i % 10 < 5 ? 'revolver' : 'sword';
      sailor.item = { kind: arm };
      const look = { x: Math.sin(i), y: -0.1, z: Math.cos(i) };
      sailor.session.throwItem(armShot(arm, { eye: { x: sailor.body.x + OPEN.x, y: 4, z: sailor.body.z + OPEN.z }, look }, sailor.slot, sailor.t));
      shots++;
      await pause(arm === 'sword' ? 600 : 500);
    }
  };
  for (let i = 0; i < WARMUP / step; i++) await frame();
  if (brawl) for (const sailor of sailors) void fight(sailor);
  for (const slot of new Set(sailors.map((it) => it.slot))) sailors.filter((it) => it.slot === slot).slice(0, gunners).forEach((sailor, i) => void gun(sailor, i));
  if (gunners > 0) for (const sailor of sailors) if (sailor.seat % 3 === 2) void toil(sailor);
  const before = sailors.map(({ session }) => session.traffic.bytes);
  const base = shots;
  for (let i = 0; i < (seconds * 1000) / step; i++) await frame();
  const fired = shots - base;
  // A conta só vale se o dano correu até o fim: um navio afundado já não o muda.
  if (gunners > 0) {
    expect(carried).toBeGreaterThan(0);
    for (const sailor of sailors) {
      const { damage } = sailor.shipOf();
      expect(damage!.recent.length).toBeGreaterThan(0);
      expect(isSunk(damage!, modelOf(sailor.kind).hull, sailor.t)).toBe(false);
    }
  }
  return {
    rates: sailors.map(({ session }, i) => ((session.traffic.bytes - before[i]) / 1e6) * (3600 / seconds)),
    shots: (fired * 60) / seconds,
    messages: sailors[0].session.traffic.messages,
  };
}

const report = (name: string, { rates, shots, messages }: Awaited<ReturnType<typeof measure>>): number => {
  const most = Math.max(...rates);
  if (process.env.TRAFFIC_LOG) appendFileSync(process.env.TRAFFIC_LOG, `${name}: ${most.toFixed(2)} MB/h, ${shots.toFixed(0)} tiros/min, ${JSON.stringify(messages)}\n`);
  console.info(`${name}: até ${most.toFixed(1)} MB/h, ${shots.toFixed(0)} tiros/min, ${JSON.stringify(messages)}`);
  return most;
};

describe('tráfego por jogador e hora, com dano, baldes e carga', () => {
  it('sozinho no navio', async () => {
    expect(report('sozinho', await measure({ plans: [{ ship: 'sloop', crew: 1, place: OPEN }], rate: 3, work: 20, gunners: 0 }))).toBeLessThan(2.5);
  });

  it('viagem com três a bordo: até 6 MB', async () => {
    expect(report('viagem', await measure({ plans: [{ ship: 'brigantine', crew: 3, place: OPEN }], rate: 3, work: 15, gunners: 0 }))).toBeLessThan(VOYAGE);
  });

  it('encontro de dois navios', async () => {
    const plans: Plan[] = [0, 1].map((i) => ({ ship: 'brigantine', crew: 3, place: near(i) }));
    expect(report('encontro', await measure({ plans, rate: 4, work: 15, gunners: 1 }))).toBeLessThan(18);
  });

  // Com a mesma movimentação do encontro. Com todos mudando de rumo 6 vezes por segundo, são uns 20 MB.
  it('abordagem, seis pessoas trocando tiros e golpes: até 18 MB', async () => {
    const plans: Plan[] = [0, 1].map((i) => ({ ship: 'brigantine', crew: 3, place: near(i) }));
    expect(report('abordagem', await measure({ plans, rate: 4, work: 15, gunners: 0, brawl: true }))).toBeLessThan(18);
  });

  // São 5 s de conta com a máquina livre, e mais de 20 s com a suíte inteira em paralelo.
  it('pior caso, 12 juntos em combate contínuo: até 35 MB', async () => {
    const plans: Plan[] = [0, 1, 2, 3].map((i) => ({ ship: 'brigantine', crew: 3, place: near(i) }));
    expect(report('combate', await measure({ plans, rate: 6, work: 10, gunners: 2 }))).toBeLessThan(WORST);
  }, 90_000);
});
