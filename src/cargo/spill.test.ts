import { describe, expect, it } from 'vitest';
import { STAGES } from '../damage/sinking';
import { add, depthOf, fulfil, goneAt, type Cargo } from './cargo';
import { APART, spill, type Spilling } from './spill';

const T = 31_400_000;
const DEEP = () => -80;
const crate = (id: string, at: Cargo['at']): Cargo => ({ id, kind: 'crate', at });
const stowed = (spots: number, ship = 'ship-0'): Cargo[] => Array.from({ length: spots }, (_, spot) => crate(`${ship}:${spot}`, { in: 'ship', ship, spot }));
const wreck = (over: Partial<Spilling> = {}): Spilling => ({ ship: 'ship-0', aboard: [], x: 1500, z: -900, sinksAt: T, groundAt: DEEP, ...over });
const ids = (list: readonly Cargo[]) => list.map(({ id }) => id).sort();
const afloat = (list: readonly Cargo[]) => list.flatMap(({ at }) => (at.in === 'water' ? [at] : []));
const closest = (list: readonly Cargo[]) => {
  const all = afloat(list);
  return Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
};
const surfacing = (at: Cargo['at']) => goneAt(at) - 600;

describe('carga do navio que afunda', () => {
  it('o que está nos lugares sobe entre 12 e 20 s, em volta do ponto e a 1,5 m um do outro', () => {
    const list = [...stowed(16), crate('no convés', { in: 'ground', frame: 'ship-0', x: 1, y: 2, z: 3, since: T })];
    expect(spill(list, wreck(), T + STAGES.tilted - 0.01)).toBe(list);
    const out = spill(list, wreck(), T + STAGES.tilted);
    expect(ids(out)).toEqual(ids(list));
    expect(afloat(out)).toHaveLength(17);
    expect(closest(out)).toBeGreaterThanOrEqual(APART);
    for (const { at } of out) {
      expect(surfacing(at)).toBeGreaterThanOrEqual(T + STAGES.tilted);
      expect(surfacing(at)).toBeLessThanOrEqual(T + STAGES.gone);
      expect(at.in === 'water' && Math.hypot(at.x - 1500, at.z + 900)).toBeLessThan(10);
      expect(depthOf(at, T + STAGES.gone)).toBe(0);
    }
    // Sobem um a um, e não todos juntos.
    expect(new Set(out.map(({ at }) => Math.round(surfacing(at) - T))).size).toBeGreaterThan(5);
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
  });

  it('o que está nas mãos de quem está a bordo se solta aos 6 s, também nas de um inimigo; o resto fica como está', () => {
    const others = [crate('nadando', { in: 'hands', player: 'longe' }), crate('no fundo', { in: 'ground', frame: 'world', x: 0, y: -4, z: 0, since: T }), ...stowed(3, 'ship-1')];
    const list = [...stowed(4), crate('minha', { in: 'hands', player: 'eu' }), crate('dele', { in: 'hands', player: 'inimigo' }), ...others];
    const at = wreck({ aboard: ['eu', 'inimigo'] });
    expect(spill(list, at, T + STAGES.leave - 0.01)).toBe(list);
    const first = spill(list, at, T + STAGES.leave);
    expect(afloat(first)).toHaveLength(2);
    expect(surfacing(afloat(first)[0])).toBeGreaterThanOrEqual(T + STAGES.tilted);
    // Quem estava com a carga já não a tem, e ela só se pega em cima.
    expect(fulfil(first, { kind: 'take', id: 'minha', player: 'eu' }, T + 7)).toBeNull();
    expect(fulfil(first, { kind: 'take', id: 'minha', player: 'eu' }, T + STAGES.gone)).not.toBeNull();
    const all = spill(first, wreck(), T + STAGES.tilted);
    expect(ids(all)).toEqual(ids(list));
    expect(afloat(all)).toHaveLength(6);
    expect(closest(all)).toBeGreaterThanOrEqual(APART);
    for (const cargo of others) expect(all).toContain(cargo);
  });

  it('chamada de novo, não muda mais nada: nem depois de alguém pegar um volume, nem com outro naufrágio no mesmo lugar', () => {
    const once = spill(stowed(10), wreck(), T + STAGES.tilted);
    expect(spill(once, wreck(), T + 13)).toBe(once);
    const taken = fulfil(once, { kind: 'take', id: 'ship-0:3', player: 'eu' }, T + 21)!;
    expect(spill(taken, wreck(), T + 22)).toBe(taken);
    const again = stowed(8, 'ship-1').reduce<readonly Cargo[]>((list, cargo) => add(list, cargo, T + 30)!, taken);
    const both = spill(again, wreck({ ship: 'ship-1', sinksAt: T + 40 }), T + 60);
    expect(ids(both)).toEqual(ids(again));
    expect(afloat(both)).toHaveLength(17);
    expect(closest(both)).toBeGreaterThanOrEqual(APART);
  });

  it('junto da costa, nada sobe em terra', () => {
    const shore = (x: number) => (x > 1501 ? 3 : -2);
    const out = spill(stowed(16), wreck({ groundAt: shore }), T + STAGES.tilted);
    expect(afloat(out)).toHaveLength(16);
    for (const { x } of afloat(out)) expect(x).toBeLessThanOrEqual(1501);
    expect(closest(out)).toBeGreaterThanOrEqual(APART);
  });

  it('quem só chega depois a calcula igual, com o que já subiu na superfície', () => {
    const late = spill(stowed(6), wreck(), T + 100);
    expect(late).toEqual(spill(stowed(6), wreck(), T + STAGES.tilted));
    for (const { at } of late) expect(depthOf(at, T + 100)).toBe(0);
  });
});
