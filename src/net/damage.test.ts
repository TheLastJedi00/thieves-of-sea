import { describe, expect, it } from 'vitest';
import { intact, type ShipDamage } from '../damage/damage';
import { atRest } from '../controls/work';
import { Fleet, modelOf, nodes, OPEN } from './test-fleet';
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
