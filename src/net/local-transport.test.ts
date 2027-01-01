import { describe, expect, it } from 'vitest';
import { BOMB_FUSE, settle as settleCannon, type Cannon } from '../combat/cannon';
import { Projectiles } from '../combat/projectiles';
import { braceYards, dropAnchor, haulSail, raiseAnchor, steer, type ShipControls } from '../controls/ship-controls';
import { advance, startVoyage, type Voyage } from '../controls/voyage';
import { trimsAt } from '../controls/sailing';
import { createGear, type Gear } from '../items/crew';
import { fulfil, type GearOrder } from '../items/orders';
import { freshItem } from '../items/items';
import { shotHarms } from '../player/crossfire';
import { damageFrom } from '../player/damage';
import { createBody } from '../player/frames';
import { createVitals } from '../player/vitals';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { LocalServer, openSolo } from './local-transport';
import type { MemoryTransport } from './memory-transport';
import { seaTime, type Hand, type ShipId, type ShotReport } from './schema';
import type { SelfReport, SessionEvent } from './session';
import { modelOf, OPEN } from './test-fleet';
import { describeTransport } from './transport-suite';

/** Um quadro: só promessas, sem relógio, porque nada pode ficar para o seguinte. */
const frame = async (): Promise<void> => {
  for (let i = 0; i < 400; i++) await Promise.resolve();
};

describeTransport('local', () => {
  let now = Date.UTC(2027, 0, 1);
  const server = new LocalServer(() => ++now);
  server.guard = ({ path }) => !path.startsWith('closed');
  return {
    root: 'open',
    forbidden: 'closed/x',
    connect: (id: string) => server.connect(id),
    settle: frame,
    drop: (client: unknown) => (client as MemoryTransport).drop(),
    restore: (client: unknown) => (client as MemoryTransport).restore(),
    close: async () => undefined,
  };
});

/** O jogo sozinho na sessão, quadro a quadro. */
async function solo(ship: ShipId, place: ShipPlace) {
  let now = Date.UTC(2027, 0, 1);
  const session = await openSolo({ ship, place, deviceNow: () => now, modelOf });
  const events: SessionEvent[] = [];
  session.onEvent((event) => events.push(event));
  const self: SelfReport = { body: createBody('ship-0', 0, 3, 0), ship: 0, vitals: createVitals(), killedBy: null, item: null };
  return {
    session, events, self,
    get t() {
      return seaTime(now);
    },
    async step(ms = 50) {
      now += ms;
      session.update(seaTime(now), self);
      await frame();
    },
  };
}

describe('sozinho', () => {
  it('sem conexão, responsável desde o primeiro quadro, e nada o encerra', async () => {
    const game = await solo('sloop', OPEN);
    await game.step();
    const { session } = game;
    expect([session.status, session.responsible, session.clockOffset]).toEqual(['alone', true, 0]);
    expect([session.ships.length, session.mates.length, session.lighthouse]).toEqual([1, 0, null]);
    session.hide(true);
    for (let i = 0; i < 20; i++) await game.step(60_000);
    expect(session.status).toBe('alone');
    expect(session.responsible).toBe(true);
    expect(game.events).toEqual([]);
    expect(await session.lightBeacon()).toBe(true);
    expect(await session.lightBeacon()).toBe(false);
  });

  it('o arremesso voa na hora com o que se pediu, e fere como o da 016', async () => {
    const game = await solo('sloop', OPEN);
    await game.step();
    const item = { kind: 'bomb', litAt: game.t - 7 } as const;
    const asked = { t: game.t, position: { x: 1500.1234, y: 4.5678, z: 1000 }, velocity: { x: 0, y: 9.12345, z: 0 }, item, explodesAt: item.litAt + BOMB_FUSE, from: null, thrown: true };
    const { id, shot } = game.session.throwItem(asked);
    const feet = { x: 1501.5, y: 6, z: 1000 };
    /** O dano a quem está perto, conforme de quem é a bomba. */
    const harm = (flown: Pick<ShotReport, 't' | 'position' | 'velocity' | 'explodesAt'>, crew: string) => {
      const projectiles = new Projectiles();
      projectiles.launch({ id, ammo: 'bomb', ...flown }, item, { from: 'world', crew, by: 0, thrown: true });
      const { flights } = projectiles;
      const landings = projectiles.advance(asked.t + 3, () => ({ waterAt: () => 0, strikeAt: () => null, groundAt: () => null }));
      return shotHarms({ flights, landings, from: asked.t, to: asked.t + 3 }, { crew: 'ship-0', feet, place: { ship: null, room: null } }, () => null, () => null).map(damageFrom);
    };
    const [before] = harm(asked, 'other');
    expect(before).toBeGreaterThan(10);
    expect(Math.abs(harm(shot, 'other')[0] - before)).toBeLessThan(0.5);
    expect(harm(shot, 'ship-0')).toEqual([]);
    expect(game.events).toEqual([]);
  });

  /** O navio como o jogo da spec 016 o leva, chamando as funções direto. */
  class Reference {
    voyage: Voyage;
    gear: Gear;
    shots = 0;
    constructor(private readonly ship: ShipId, place: ShipPlace, public controls: ShipControls, t: number) {
      const { stores, guns } = modelOf(ship);
      this.voyage = startVoyage(place, t);
      this.gear = createGear(stores, guns);
    }
    advance(t: number): void {
      this.voyage = advance(this.voyage, this.controls, modelOf(this.ship), t).voyage;
      const cannons = this.gear.cannons.map((cannon): Cannon => {
        const settled = settleCannon(cannon, t);
        if (settled.outcome?.kind === 'shot') this.shots++;
        return settled.cannon;
      });
      this.gear = { ...this.gear, cannons };
    }
    work({ post, index, dir }: Hand, on: boolean, t: number): void {
      const { handling, masts } = modelOf(this.ship);
      if (post === 'sail') this.controls = haulSail(this.controls, handling, index, on ? dir : 0, 1, t);
      else if (post === 'capstan') this.controls = raiseAnchor(this.controls, handling, on ? 1 : 0, t);
      else if (post === 'helm') this.controls = steer(this.controls, on ? dir : 0, t);
      else {
        const { ideal } = trimsAt(this.controls, masts, courseAt(this.voyage.course, t), t)[index >> 1];
        this.controls = braceYards(this.controls, handling, index >> 1, on ? dir : 0, ideal / masts[index >> 1].swing, t);
      }
    }
  }

  type Script = Readonly<Record<number, Hand | 'drop' | null>>;
  const DEPART: Script = { 1: { post: 'capstan', index: 0, dir: 1 }, 32: null, 33: { post: 'sail', index: 0, dir: 1 }, 45: null };
  const CRUISE: Script = {
    ...DEPART, 46: { post: 'brace', index: 1, dir: 1 }, 49: null, 55: { post: 'helm', index: 0, dir: -1 }, 57: null, 75: { post: 'helm', index: 0, dir: 1 }, 79: null,
    110: { post: 'sail', index: 0, dir: -1 }, 113: null, 130: 'drop',
  };
  /** Rumo à ilha do meio, longe do cais: numa estaca, o instante do choque depende do arredondamento. */
  const ASHORE: ShipPlace = { x: -14, z: 180, heading: 0 };

  it.each([['em viagem', 'sloop', OPEN, CRUISE, false], ['até encalhar', 'brigantine', ASHORE, DEPART, true]] as [string, ShipId, ShipPlace, Script, boolean][])('%s: rota, controles, baús e canhões seguem os da spec 016 no mesmo roteiro', async (_, ship, place, script, strands) => {
    const game = await solo(ship, place);
    const { session } = game;
    const reference = new Reference(ship, place, session.ships[0].controls, game.t);
    const orders: Record<number, GearOrder> = {
      10: { kind: 'take', item: 'ball' }, 11: { kind: 'load', gun: 0, item: freshItem('ball') }, 13: { kind: 'light', gun: 0 },
      20: { kind: 'take', item: 'pork' }, 21: { kind: 'cook', item: freshItem('pork') }, 60: { kind: 'takeRoast' }, 70: { kind: 'load', gun: 1, item: { kind: 'bomb', litAt: null } }, 72: { kind: 'light', gun: 1 },
    };
    let held: Hand | null = null;
    for (let i = 1; i <= 160 * 20; i++) {
      const stepping = game.step();
      const { t } = game;
      reference.advance(t);
      const second = i / 20;
      if (second in script) {
        const next = script[second];
        if (next === 'drop') {
          session.dropAnchor();
          reference.controls = dropAnchor(reference.controls, t);
        } else {
          session.work(next);
          if (held) reference.work(held, false, t);
          if (next) reference.work(next, true, t);
          held = next;
        }
      }
      const order = orders[second];
      if (order && order.kind !== 'lamp') {
        const [reply, done] = [await session.order(order), fulfil(reference.gear, order, t)!];
        const { item } = done;
        expect(reply).toEqual({ done: true, item: item && 'cooked' in item ? { ...item, cooked: expect.closeTo(item.cooked, 3) } : item });
        reference.gear = done.gear;
      }
      await stepping;
      if (i % 20) continue;
      const { voyage, controls, gear } = session.ships[0];
      const [mine, theirs] = [courseAt(voyage.course, t), courseAt(reference.voyage.course, t)];
      expect(Math.hypot(mine.x - theirs.x, mine.z - theirs.z), `aos ${second} s`).toBeLessThan(1);
      // Arredondado, o instante de uma ordem pode cair no passo vizinho da rota: 0,05 s de curva por ordem.
      expect(Math.abs(mine.heading - theirs.heading)).toBeLessThan(0.03);
      expect(voyage.aground === null).toBe(reference.voyage.aground === null);
      const plain = ({ sails, yards, helm, anchor }: ShipControls) => [...sails, ...yards, helm, anchor].flatMap(({ value, rate }) => [value, rate]);
      plain(controls).forEach((value, k) => expect(value).toBeCloseTo(plain(reference.controls)[k], 4));
      expect(gear.stock).toEqual(reference.gear.stock);
      expect(gear.stove.meat).toEqual(reference.gear.stove.meat);
      expect(gear.cannons.map((it) => [it.load?.ammo.kind, it.fuseAt !== null])).toEqual(reference.gear.cannons.map((it) => [it.load?.ammo.kind, it.fuseAt !== null]));
    }
    expect(game.events.some(({ kind }) => kind === 'grounding')).toBe(strands);
    expect(Math.hypot(courseAt(reference.voyage.course, game.t).x - place.x, courseAt(reference.voyage.course, game.t).z - place.z)).toBeGreaterThan(5);
    expect([game.events.filter(({ kind }) => kind === 'shot').length, reference.shots]).toEqual([2, 2]);
  });
});
