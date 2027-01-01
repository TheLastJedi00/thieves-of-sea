import { describe, expect, it } from 'vitest';
import { findId } from './schema';
import type { Found } from './salvage-keeper';
import { Fleet, MAP, nodes, OPEN, type Sailor } from './test-fleet';

const CYCLE = 10_764;
const found = (spot: string, cycle = CYCLE): Found => ({ spot, cycle, id: findId(MAP, spot, cycle), kind: 'silver' });
const open = (delay: (seat: number) => number = () => 60) => new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: { ...OPEN, x: OPEN.x + 60 } }]).open((seat) => ({ delay: delay(seat), jitter: 20 }));
const holders = ({ sailors }: Fleet, id: string): (string | null)[] => sailors.map(({ session }) => session.cargo.all.flatMap((it) => (it.id === id && it.at.in === 'hands' ? [it.at.player] : []))[0] ?? null);

describe('achados em rede', () => {
  it('quem pega fica com ele nas mãos, e todos veem', async () => {
    const fleet = await open();
    const [ana] = fleet.sailors;
    expect([ana.session.salvage.seed, ana.session.salvage.takenIn('mar.1')]).toEqual([7, null]);
    expect(await fleet.wait(ana.session.salvage.claim(found('mar.1')))).toBe(true);
    await fleet.run(500);
    expect(holders(fleet, found('mar.1').id)).toEqual(['0', '0', '0']);
    for (const { session } of fleet.sailors) expect(session.salvage.takenIn('mar.1')).toBe(CYCLE);
  });

  it('três ao mesmo tempo: um só, qualquer que seja a rede de cada um', async () => {
    for (let round = 0; round < 6; round++) {
      const fleet = await open((seat) => 30 + 120 * ((seat + round) % 3));
      const won = await fleet.wait(Promise.all(fleet.sailors.map(({ session }) => session.salvage.claim(found('mar.1')))));
      expect(won.filter(Boolean)).toHaveLength(1);
      await fleet.run(500);
      expect(new Set(holders(fleet, found('mar.1').id))).toEqual(new Set([String(won.indexOf(true))]));
    }
  });

  it('no mesmo ciclo ninguém o pega de novo; no seguinte, sim', async () => {
    const fleet = await open();
    const [ana, , caio] = fleet.sailors;
    const claim = ({ session }: Sailor, cycle = CYCLE) => fleet.wait(session.salvage.claim(found('mar.1', cycle)));
    expect(await claim(ana)).toBe(true);
    fleet.server.put({ [nodes.cargo(found('mar.1').id).path]: null });
    expect(await claim(caio)).toBe(false);
    expect(await claim(caio, CYCLE - 1)).toBe(false);
    expect(await claim(caio, CYCLE + 1)).toBe(true);
  });

  it('a conexão que oscila não o duplica nem o deixa sem dono', async () => {
    const fleet = await open();
    const [ana, , caio] = fleet.sailors;
    for (const [i, ms] of [30, 90, 150, 210, 270].entries()) {
      const it = found(`mar.${i + 1}`);
      const asked = ana.session.salvage.claim(it);
      await fleet.run(ms, 10);
      ana.link.drop();
      await fleet.run(1500);
      ana.link.restore();
      const mine = await fleet.wait(asked);
      await fleet.run(3000);
      const other = await fleet.wait(caio.session.salvage.claim(it));
      expect(mine && other).toBe(false);
      fleet.server.put({ [nodes.cargo(it.id).path]: null });
      await fleet.run(500);
    }
  });
});
