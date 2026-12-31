import type { Object3D } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { workAt } from '../controls/work';
import { NO_ACTIONS, NO_INPUT, NO_LOOK, type InputActions } from '../input/actions';
import type { ShipId } from '../net/schema';
import type { ShipState } from '../net/session';
import { Fleet as Net, type Sailor } from '../net/test-fleet';
import { LIVE_SEA } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import type { StationKind } from '../player/targeting';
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
const HOLD = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
const stateOf = ({ controls, voyage, gear, chart, posts }: ShipState) => ({ controls, voyage, gear, chart, manned: posts });

/** As mãos de um tripulante, com o navio como a sessão dele o mostra. */
class Mate {
  readonly own: Vessel;
  readonly said: string[] = [];
  readonly deckhand: Deckhand;
  readonly player;
  readonly battle = { drop: vi.fn(), toss: vi.fn(), burstInHand: vi.fn(), fire: vi.fn() };
  readonly tower = { litAt: null as number | null };

  constructor(readonly sailor: Sailor) {
    this.own = createVessel(object, config, 0, false, stateOf(sailor.shipOf()), () => LIVE_SEA);
    this.player = { body: sailor.body, deck: this.own, room: null, busy: false, origin: {}, survival: { dead: false, pull: null }, view: { stand: vi.fn(), sight: { eye: { x: 0, y: 0, z: 0 } } } };
    this.deckhand = new Deckhand(this.player as unknown as Seafarer, this.battle as unknown as Battle, { announce: (text: string) => this.said.push(text) } as unknown as InteractionHud, this.tower as Lighthouse);
    this.deckhand.session = sailor.session;
  }

  frame(kind: StationKind | null = null, index = 0, actions = NO_ACTIONS, input: Partial<InputActions> = {}): void {
    Object.assign(this.own, stateOf(this.sailor.shipOf()));
    this.tower.litAt = this.sailor.session.lighthouse;
    const target: Target | null = kind && { kind, index, position: { x: 0, y: 0, z: 0 }, room: null, frame: kind === 'beacon' ? 'world' : this.own.frame.id };
    this.deckhand.update(this.own, { target, hands: actions, input: { ...NO_INPUT, ...input }, look: input.look ?? NO_LOOK, hungry: false }, this.sailor.t);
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

});
