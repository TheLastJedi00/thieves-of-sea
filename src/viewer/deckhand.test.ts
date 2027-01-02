import type { Object3D } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BOMB_FUSE, FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { workAt } from '../controls/work';
import { NO_ACTIONS, NO_INPUT, NO_LOOK, type InputActions } from '../input/actions';
import { KIT_GRIP } from '../items/crew';
import { pileInHand } from '../items/inventory';
import type { ItemKind } from '../items/items';
import type { ShipId } from '../net/schema';
import type { ShipState } from '../net/session';
import { Fleet as Net, type Sailor } from '../net/test-fleet';
import { LIVE_SEA } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import type { StationKind } from '../player/targeting';
import { WORLD } from '../player/frames';
import type { Target } from '../player/targets';
import type { Battle } from './battle';
import { Deckhand } from './deckhand';
import type { InteractionHud } from './interaction-hud';
import type { Lighthouse } from './lighthouse';
import type { Seafarer } from './seafarer';
import { createVessel, type Vessel } from './vessel';

const ship: ShipId = 'brigantine';
const config = SHIPS.find(({ id }) => id === ship)!;
let object: Object3D;
beforeAll(() => {
  object = buildShip(config);
}, 60_000);
const press = (key: 'interact' | 'interactAlt') => ({ ...NO_ACTIONS, [key]: { held: true, pressed: true } });
const E = press('interact');
const Q = press('interactAlt');
const HOLD = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
const stateOf = ({ controls, voyage, gear, chart, posts }: ShipState) => ({ controls, voyage, gear, chart, manned: posts });

/** As mãos de um tripulante, com o navio como a sessão dele o mostra. */
class Mate {
  readonly own: Vessel;
  readonly said: string[] = [];
  readonly deckhand: Deckhand;
  readonly player;
  readonly battle = { toss: vi.fn(), fire: vi.fn() };
  readonly tower = { litAt: null as number | null };

  constructor(readonly sailor: Sailor) {
    this.own = createVessel(object, config, 0, false, stateOf(sailor.shipOf()), () => LIVE_SEA);
    this.player = { body: sailor.body, deck: this.own as Vessel | null, room: null, busy: false, origin: WORLD, survival: { dead: false, pull: null }, view: { stand: vi.fn(), sight: { eye: { x: 0, y: 1.6, z: 0 }, look: { x: 0, y: 0, z: -1 } } } };
    this.deckhand = new Deckhand(this.player as unknown as Seafarer, this.battle as unknown as Battle, { announce: (text: string) => this.said.push(text) } as unknown as InteractionHud, this.tower as Lighthouse);
    this.deckhand.session = sailor.session;
  }

  frame(kind: StationKind | null = null, index = 0, actions = NO_ACTIONS, input: Partial<InputActions> = {}): void {
    Object.assign(this.own, stateOf(this.sailor.shipOf()));
    this.tower.litAt = this.sailor.session.lighthouse;
    const target: Target | null = kind && { kind, index, position: { x: 0, y: 0, z: 0 }, room: null, frame: kind === 'beacon' ? 'world' : this.own.frame.id };
    this.deckhand.update(this.own, { target, hands: actions, input: { ...NO_INPUT, ...input }, look: input.look ?? NO_LOOK, hungry: false }, this.sailor.t, 0.05);
    this.deckhand.tend(target, actions, this.sailor.t);
  }
}

async function crew(size = 2, delay = 60) {
  const net = await new Net([{ ship, crew: size }]).open(() => ({ delay }));
  await net.run(3000);
  const mates = net.sailors.map((sailor) => new Mate(sailor));
  /** Todos seguem com as mesmas mãos por este tempo. */
  const run = async (ms: number, act: (mate: Mate, i: number) => void = (mate) => mate.frame()) => {
    for (let past = 0; past < ms; past += 50) {
      mates.forEach(act);
      await net.run(50);
    }
  };
  return { net, mates, run };
}
const taking = (pick: number) => ({ choice: { pick, scroll: 0 } });

describe('a barra na sessão', () => {
  it('segurar completa a pilha num pedido só, e a corda guarda o item e o devolve', async () => {
    const { mates: [mate], run } = await crew(1, 100);
    const order = vi.spyOn(mate.sailor.session, 'order');
    const { plank } = mate.own.gear.stock.fresh;
    mate.frame('planks', 0, E);
    await run(900, (it) => it.frame('planks', 0, HOLD));
    await run(500);
    expect(order.mock.calls.map(([it]) => 'count' in it && it.count)).toEqual([false, 4]);
    expect([pileInHand(mate.deckhand.grip).length, mate.own.gear.stock.fresh.plank]).toEqual([5, plank - 5]);
    mate.frame('sail', 0, E);
    mate.frame('sail', 0, HOLD);
    expect([mate.deckhand.inHand, mate.deckhand.operator.task !== null]).toEqual([null, true]);
    mate.frame();
    expect(mate.deckhand.inHand?.kind).toBe('plank');
  });

  it('a casa por que só se passa não vai à rede, e quem leva um volume não troca', async () => {
    const { mates: [mate], run } = await crew(1);
    await run(500);
    mate.frame(null, 0, NO_ACTIONS, taking(1));
    expect([mate.deckhand.inHand?.kind, mate.deckhand.shown]).toEqual(['sword', null]);
    await run(300);
    expect(mate.deckhand.shown?.kind).toBe('sword');
  });
});

describe('mãos na sessão', () => {
  it('a mesma corda anda mais rápido a dois do que sozinho', async () => {
    const reach = async (size: number) => {
      const { mates, run } = await crew(size);
      await run(1000, (mate) => mate.frame('sail', 0, HOLD));
      const { sailor, own } = mates[0];
      return workAt(own.controls.sails[0], { min: 0, max: 1, stops: [], pause: 0 }, sailor.t);
    };
    const [alone, both] = [await reach(1), await reach(2)];
    expect(alone).toBeGreaterThan(0);
    expect(both).toBeGreaterThan(alone * 1.3);
  });

  it('a tábua que entra com a tecla apertada não abre a vela ao lado', async () => {
    const { mates: [mate] } = await crew(1);
    mate.deckhand.nailed = true;
    mate.frame('sail', 0, HOLD);
    expect(mate.deckhand.operator.task).toBeNull();
    mate.frame('sail');
    mate.frame('sail', 0, E);
    expect(mate.deckhand.operator.task).not.toBeNull();
  });

  it('um pedido da mão por vez: até a resposta, ela não pega outro nem puxa a corda', async () => {
    const { mates: [mate], run } = await crew(1, 200);
    const order = vi.spyOn(mate.sailor.session, 'order');
    mate.frame('foodChest', 0, E);
    mate.frame('foodChest', 0, NO_ACTIONS, taking(0));
    for (let i = 0; i < 3; i++) mate.frame('foodChest', 0, E, taking(0));
    mate.frame('sail', 0, HOLD);
    expect(order).toHaveBeenCalledTimes(1);
    expect([mate.deckhand.grip.item, mate.deckhand.operator.task]).toEqual([null, null]);
    await run(1000);
    expect(mate.deckhand.grip.item).not.toBeNull();
  });

  it('o último item é de um só, e o outro sabe que acabou', async () => {
    const { net, mates, run } = await crew();
    const { fresh } = mates[0].own.gear.stock;
    const last: ItemKind = 'pork';
    for (let i = fresh[last]; i > 1; i--) await net.wait(net.sailors[0].session.order({ kind: 'take', item: last }));
    await run(500);
    for (const mate of mates) mate.frame('foodChest', 0, E);
    for (const mate of mates) mate.frame('foodChest', 0, NO_ACTIONS, taking(0));
    await run(2000);
    expect(mates.filter(({ deckhand }) => deckhand.grip.item).length).toBe(1);
    expect(mates.flatMap(({ said }) => said)).toEqual(['Acabou']);
    expect(mates.map(({ own }) => own.gear.stock.fresh[last])).toEqual([0, 0]);
  });

  it('o timão é de quem chega antes, até ele o largar', async () => {
    const { mates, run } = await crew();
    const [first, second] = mates;
    first.frame('helm', 0, E);
    await run(500);
    expect(first.deckhand.operator.steering).toBe(true);
    expect(first.player.view.stand).toHaveBeenCalledTimes(1);
    second.frame('helm', 0, E);
    await run(500);
    expect([second.deckhand.operator.steering, second.said]).toEqual([false, ['Marujo 0 já está aí']]);
    first.frame('helm', 0, E);
    await run(500);
    second.frame('helm', 0, E);
    await run(500);
    expect(mates.map(({ deckhand }) => deckhand.operator.steering)).toEqual([false, true]);
  });

  it('carrega e assume o canhão, aponta para todos verem, e o tiro sai com ele largado', async () => {
    const { net, mates, run } = await crew();
    const [gunner, other] = mates;
    gunner.deckhand.grip = { ...KIT_GRIP, item: { kind: 'ball', litAt: null } };
    gunner.frame('cannon', 1, E);
    expect(gunner.deckhand.grip.item).toBeNull();
    await run(LOAD_TIME * 1000 + 500);
    gunner.frame('cannon', 1, E);
    await run(500);
    expect(gunner.deckhand.grip.gun).toBe(1);
    await run(1000, (mate) => mate.frame(null, 0, NO_ACTIONS, mate === gunner ? { move: { x: 1, y: 0 } } : {}));
    await run(500);
    expect(other.own.gear.cannons[1].yaw.value).toBeGreaterThan(0.05);
    expect(other.own.gear.cannons[1].yaw.value).toBeCloseTo(gunner.own.gear.cannons[1].yaw.value, 3);
    gunner.frame(null, 0, Q);
    gunner.frame(null, 0, E);
    await run(FUSE_TIME * 1000 + 1000);
    expect([gunner.deckhand.grip.gun, other.own.manned.gun1]).toEqual([null, undefined]);
    expect(net.sailors.map((sailor) => sailor.seen('shot').length)).toEqual([1, 1]);
  });

  it('a mesa mostra ao outro a vista e o marcador de quem a lê', async () => {
    const { mates, run } = await crew();
    const [reader, other] = mates;
    reader.frame('mapTable', 0, E);
    await run(500);
    expect(reader.deckhand.operator.reading).toBe(true);
    await run(500, (mate) => mate.frame(null, 0, NO_ACTIONS, mate === reader ? { move: { x: 1, y: 0 } } : {}));
    reader.frame(null, 0, Q);
    await run(1000);
    const [seen, view] = [other.own.chart.view!, reader.own.chart.view!];
    expect([seen.x, seen.z, seen.zoom]).toEqual([expect.closeTo(view.x, 1), expect.closeTo(view.z, 1), view.zoom]);
    expect(other.own.chart.markers).toHaveLength(1);
  });

  it('a luminária e o farol acendem para todos', async () => {
    const { mates, run } = await crew();
    const lit = mates[0].own.controls.lamps[0];
    mates[0].frame('lamp', 0, E);
    mates[1].frame('beacon', 0, E);
    await run(4000, (mate, i) => mate.frame(i === 1 ? 'beacon' : null, 0, i === 1 ? HOLD : NO_ACTIONS));
    expect(mates.map(({ own }) => own.controls.lamps[0])).toEqual([!lit, !lit]);
    expect(mates[0].tower.litAt).not.toBeNull();
    expect(mates[1].tower.litAt).toBe(mates[0].tower.litAt);
  });

  it('quem perde o posto numa queda o larga ao voltar', async () => {
    const { net, mates, run } = await crew();
    mates[0].frame('helm', 0, E);
    await run(500);
    net.sailors[0].link.drop();
    await run(3000);
    net.sailors[0].link.restore();
    await run(12_000);
    const { operator } = mates[0].deckhand;
    expect(operator.steering).toBe(mates[1].own.manned.helm === 0);
    mates[1].frame('helm', 0, E);
    await run(500);
    expect(mates[1].deckhand.operator.steering).toBe(!operator.steering);
  });

  it('quem morre à espera do item o deixa cair e solta o posto', async () => {
    const { mates: [mate], run } = await crew(1, 200);
    mate.frame('ammoChest', 0, E);
    mate.frame('ammoChest', 0, NO_ACTIONS, taking(0));
    mate.player.survival.dead = true;
    mate.deckhand.fallDead(mate.own, mate.sailor.t);
    expect(mate.battle.toss).not.toHaveBeenCalled();
    await run(1000);
    expect(mate.deckhand.grip).toEqual(KIT_GRIP);
    expect(mate.battle.toss).toHaveBeenCalledTimes(1);
  });
  it('o arremesso voa aqui com o valor e a identidade que os outros recebem, e o item some da mão no mesmo envio', async () => {
    const { mates: [mate, other], run } = await crew();
    mate.frame('ammoChest', 0, E);
    mate.frame('ammoChest', 0, NO_ACTIONS, taking(0));
    await run(500);
    const { item } = mate.deckhand.grip;
    expect(item).not.toBeNull();
    mate.player.deck = null;
    mate.frame(null, 0, Q);
    expect(mate.deckhand.grip.item).toBeNull();
    await run(500);
    const [[id, shot, source]] = mate.battle.toss.mock.calls;
    expect(source).toEqual({ crew: 'ship-0', by: 0 });
    expect(shot).toMatchObject({ item, from: null, thrown: true, explodesAt: null });
    expect(other.sailor.seen('shot')).toEqual([{ kind: 'shot', id, seat: 0, shot }]);
  });

  it('a bomba que acaba na mão sai como um arremesso que explode ali', async () => {
    const { mates: [mate, other], run } = await crew();
    mate.deckhand.grip = { ...KIT_GRIP, item: { kind: 'bomb', litAt: mate.sailor.t - BOMB_FUSE - 0.01 } };
    mate.frame();
    await run(500);
    const [{ shot }] = other.sailor.seen('shot');
    expect(shot.explodesAt).toBe(shot.t);
    expect(mate.battle.toss).toHaveBeenCalledTimes(1);
  });
});
