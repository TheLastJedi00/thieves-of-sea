import { describe, expect, it } from 'vitest';
import { armShot, enter } from '../combat/arm-shot';
import { Gunfire, type Scene } from '../combat/gunfire';
import type { ArmKind } from '../items/items';
import { damageFrom, type Blow } from '../player/damage';
import type { Vec3 } from '../player/nav';
import { hurtByShot } from '../player/vitals';
import type { Network } from './memory-transport';
import { Fleet, OPEN, type Sailor } from './test-fleet';

const SEA: Scene = { waterAt: () => 0, shipAt: () => null, groundAt: () => null };
const PLANS = [{ ship: 'brigantine', crew: 2, place: OPEN }, { ship: 'brigantine', crew: 2, place: { ...OPEN, x: OPEN.x + 12 } }] as const;

/** Uma tela: o que ela sabe dos tiros e o que eles fazem a quem está nela. */
class Screen {
  readonly gunfire = new Gunfire();
  readonly harms: Blow[] = [];
  constructor(readonly sailor: Sailor, readonly feet: Vec3) {
    sailor.session.onEvent((event) => {
      if (event.kind !== 'shot' || event.seat === sailor.seat) return;
      const home = sailor.session.mates.find(({ seat }) => seat === event.seat)?.ship ?? null;
      enter(this.gunfire, event.id, event.shot, { crew: home === null ? null : `ship-${home}`, by: event.seat }, null);
    });
  }

  use(arm: ArmKind, at: Screen): void {
    const { sailor, feet } = this;
    const eye = { ...feet, y: feet.y + 1.6 };
    const to = { x: at.feet.x - eye.x, y: at.feet.y + 1 - eye.y, z: at.feet.z - eye.z };
    const far = Math.hypot(to.x, to.y, to.z);
    const { id, shot } = sailor.session.throwItem(armShot(arm, { eye, look: { x: to.x / far, y: to.y / far, z: to.z / far } }, sailor.slot, sailor.t));
    enter(this.gunfire, id, shot, { crew: `ship-${sailor.slot}`, by: sailor.seat }, null);
  }

  step(): void {
    const { sailor, feet } = this;
    for (const blow of this.gunfire.advance(sailor.t, SEA, { crew: `ship-${sailor.slot}`, feet, place: { ship: null, room: null } }).harms) {
      this.harms.push(blow);
      sailor.vitals = hurtByShot(sailor.vitals, blow);
      if (sailor.vitals.death) sailor.killedBy = blow.by;
    }
  }
}

async function skirmish(network: Partial<Network>, seed = 1) {
  const fleet = await new Fleet(PLANS, seed).open(() => network);
  await fleet.run(1000);
  const screens = fleet.sailors.map((sailor, i) => new Screen(sailor, { x: OPEN.x + [0, 20, 1.5, 22][i], y: 3, z: OPEN.z }));
  const run = async (ms: number): Promise<void> => {
    for (let past = 0; past < ms; past += 50) {
      await fleet.run(50, 50);
      for (const screen of screens) screen.step();
    }
  };
  return { fleet, screens, run };
}

describe('armas em rede', () => {
  it('cada tiro e cada golpe ferem uma vez só, só a vítima os conta, e nenhum fere a própria tripulação', async () => {
    const { screens, run } = await skirmish({ delay: 90, jitter: 40 });
    const [ana, bia, caio] = screens;
    ana.use('sword', caio);
    await run(700);
    ana.use('revolver', caio);
    // A bala passa pelo inimigo e segue até a companheira.
    await run(700);
    expect(caio.harms.map(({ kind, by }) => [kind, by])).toEqual([['blade', 0], ['bullet', 0]]);
    expect(caio.harms.map(damageFrom)).toEqual([35, 30]);
    expect([ana, bia].flatMap(({ harms }) => harms)).toEqual([]);
  });

  it('com a rede caindo no meio, nada conta duas vezes', async () => {
    const { screens, run } = await skirmish({ delay: 120, jitter: 60 }, 5);
    const [ana, , caio] = screens;
    for (let i = 0; i < 3; i++) {
      ana.use('revolver', caio);
      await run(200);
      if (i === 1) caio.sailor.link.drop();
      await run(900);
    }
    await run(20_000);
    const ids = caio.harms.map(({ shot }) => shot);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(1);
    expect(ids.length).toBeLessThanOrEqual(3);
  });

  it('quem cai diz de quê e por quem, e a arma continua na mão de quem atirou', async () => {
    const { screens, run } = await skirmish({ delay: 60 });
    const [ana, bia, caio] = screens;
    ana.sailor.item = { kind: 'rifle' };
    await run(500);
    ana.use('rifle', caio);
    await run(400);
    expect(bia.sailor.session.mates.find(({ seat }) => seat === 0)?.item).toEqual({ kind: 'rifle' });
    ana.use('rifle', caio);
    await run(800);
    expect(caio.sailor.vitals.death?.cause).toBe('bullet');
    expect(ana.sailor.seen('died')).toMatchObject([{ seat: caio.sailor.seat, death: { cause: 'bullet', by: 0 } }]);
  });
});
