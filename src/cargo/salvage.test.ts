import { describe, expect, it } from 'vitest';
import { cycleStart, foundAt, LOOT_CYCLE, LOOT_GRACE, lootCycle, seaLootAt } from '../economy/loot';
import { findFrom, findId } from '../net/schema';
import type { Found, Salvage } from '../net/salvage-keeper';
import { landSpace } from '../world/land-space';
import { ISLANDS } from '../world/islands';
import { findSpotsOf } from '../world/places';
import { createBody } from '../player/frames';
import { LocalCargoDesk } from './desk';
import { lie } from './drop';
import { cargoStations } from './hands';
import { FIND_REACH, SalvageDesk, UNSEEN } from './salvage';

const MAP = 'aB3dE9';
const SEED = 7;
const T = 31_000_000;
const SPOTS = ISLANDS.flatMap((island) => findSpotsOf(island));
/** Um ponto com algo neste ciclo e no outro, conforme o pedido. */
const spotWith = (now: boolean, next: boolean) => SPOTS.find(({ id }) => (foundAt(SEED, id, lootCycle(id, T)) !== null) === now && (foundAt(SEED, id, lootCycle(id, T) + 1) !== null) === next)!;

function open() {
  const taken = new Map<string, number>();
  const claims: Found[] = [];
  let t = T;
  const base = new LocalCargoDesk(() => t);
  const salvage: Salvage = {
    seed: SEED,
    takenIn: (spot) => taken.get(spot) ?? null,
    claim: async (found) => {
      claims.push(found);
      if ((taken.get(found.spot) ?? -1) >= found.cycle) return false;
      taken.set(found.spot, found.cycle);
      return base.add({ id: found.id, kind: found.kind, at: found.rising ? { in: 'water', ...found.rising, since: t } : { in: 'hands', player: base.me } });
    },
  };
  const desk = new SalvageDesk(base, salvage, MAP);
  const look = (at: { x: number; z: number }, time: number, away = 0): readonly string[] => {
    t = time;
    desk.look({ x: at.x + away, z: at.z }, time);
    return desk.all.map(({ id }) => id);
  };
  return { desk, base, taken, claims, look };
}

describe('achados por perto', () => {
  it('o que há em cada ponto, até onde um volume se desenha', () => {
    const { look, desk } = open();
    for (const spot of SPOTS) {
      const cycle = lootCycle(spot.id, T);
      const id = findId(MAP, spot.id, cycle);
      const goods = foundAt(SEED, spot.id, cycle);
      desk.look({ x: 1e6, z: 1e6 }, T - 10);
      const all = look(spot, T);
      expect(all.includes(id), spot.id).toBe(goods !== null);
      if (goods) expect(desk.all.find((it) => it.id === id)).toMatchObject({ kind: goods.kind, at: { in: 'ground', x: spot.x, y: spot.y, z: spot.z } });
      for (const other of desk.all) expect(Math.hypot((other.at as { x: number }).x - spot.x, (other.at as { z: number }).z - spot.z)).toBeLessThanOrEqual(FIND_REACH);
    }
  });

  it('quem chega a um ponto o tem ao alcance das mãos', () => {
    const around = { ships: [], land: landSpace(), waterAt: () => 0 };
    for (const { id, x, y, z } of SPOTS) {
      const cargo = { id: 'a', kind: 'silver', at: { in: 'ground' as const, frame: 'world', x, y, z, since: T } };
      expect(lie(cargo.at, around, T), id).toMatchObject({ x, y, z });
      expect(cargoStations([cargo], { me: 'eu', body: createBody('world', x + 1, y, z) }, around, T), id).toHaveLength(1);
    }
  });

  it('o que boia no mar', () => {
    const { look, desk } = open();
    const cycle = lootCycle('mar.1', T);
    for (const { id, x, z, kind } of seaLootAt(SEED, cycle)) {
      desk.look({ x: 1e6, z: 1e6 }, T - 10);
      expect(look({ x, z }, T)).toContain(findId(MAP, id, cycle));
      const it = desk.all.find((cargo) => cargo.id === findId(MAP, id, cycle))!;
      expect(it).toMatchObject({ kind, at: { in: 'water', x, z, depth: 0 } });
      // Até o fim da folga, não some nem afunda.
      expect((it.at as { since: number }).since + 600).toBeCloseTo(cycleStart(id, cycle + 1) + LOOT_GRACE, 3);
    }
  });
});

describe('o ciclo vira', () => {
  const end = (spot: string): number => cycleStart(spot, lootCycle(spot, T) + 1);
  const has = (ids: readonly string[], spot: string, next: 0 | 1): boolean => ids.includes(findId(MAP, spot, lootCycle(spot, T) + next));

  it('ao lado do jogador, o que havia fica, e o novo espera ele se afastar', () => {
    const { look } = open();
    const spot = spotWith(true, true);
    expect(has(look(spot, end(spot.id) - 5), spot.id, 0)).toBe(true);
    const after = look(spot, end(spot.id) + 5, UNSEEN - 5);
    expect([has(after, spot.id, 0), has(after, spot.id, 1)]).toEqual([true, false]);
    const gone = look(spot, end(spot.id) + 10, UNSEEN + 5);
    expect([has(gone, spot.id, 0), has(gone, spot.id, 1)]).toEqual([false, true]);
    expect(has(look(spot, end(spot.id) + 15), spot.id, 1)).toBe(true);
  });

  it('um ponto vazio não se enche à vista, nem quando o que havia já foi pego', () => {
    const { look, taken } = open();
    const spot = spotWith(false, true);
    look(spot, end(spot.id) - 5);
    for (const wait of [5, 300, 1200]) expect(has(look(spot, end(spot.id) + wait), spot.id, 1)).toBe(false);
    expect(has(look(spot, end(spot.id) + 1210, UNSEEN + 1), spot.id, 1)).toBe(true);
    const full = spotWith(true, true);
    taken.set(full.id, lootCycle(full.id, T));
    expect(look(full, end(full.id) - 5).some((id) => findFrom(id)?.spot === full.id)).toBe(false);
    expect(look(full, end(full.id) + 5).some((id) => findFrom(id)?.spot === full.id)).toBe(false);
  });

  it('o que havia some passada a folga, e quem chega depois vê o novo', () => {
    const { look } = open();
    const spot = spotWith(true, true);
    look(spot, end(spot.id) - 5);
    expect(has(look(spot, end(spot.id) + LOOT_GRACE - 1), spot.id, 0)).toBe(true);
    expect(has(look(spot, end(spot.id) + LOOT_GRACE + 1), spot.id, 0)).toBe(false);
    const other = open();
    expect(has(other.look(spot, end(spot.id) + 5), spot.id, 1)).toBe(true);
    expect(LOOT_GRACE).toBeLessThan(LOOT_CYCLE);
  });
});

describe('pegar', () => {
  it('registra quem ficou, e o volume vira carga como as outras', async () => {
    const { desk, base, claims, look } = open();
    const spot = spotWith(true, true);
    const id = findId(MAP, spot.id, lootCycle(spot.id, T));
    look(spot, T);
    expect(await desk.ask({ kind: 'take', id, player: desk.me })).toBe(true);
    expect(claims).toMatchObject([{ spot: spot.id, id }]);
    expect(desk.all.filter((it) => it.id === id)).toMatchObject([{ at: { in: 'hands', player: desk.me } }]);
    expect(await desk.ask({ kind: 'put', player: desk.me, at: { in: 'ground', frame: 'world', x: spot.x, y: spot.y, z: spot.z, since: T } })).toBe(true);
    look(spot, T + 5);
    expect(desk.all.filter((it) => it.id === id)).toHaveLength(1);
    expect(await desk.ask({ kind: 'take', id, player: desk.me })).toBe(true);
    expect(claims).toHaveLength(1);
    expect(base.all).toHaveLength(1);
  });

  it('do fundo, ele sobe em vez de ir para as mãos', async () => {
    const { desk, look } = open();
    const spot = spotWith(true, true);
    const id = findId(MAP, spot.id, lootCycle(spot.id, T));
    look(spot, T);
    expect(await desk.ask({ kind: 'raise', id, x: spot.x, z: spot.z, depth: 5 })).toBe(true);
    expect(desk.all.find((it) => it.id === id)).toMatchObject({ at: { in: 'water', depth: 5 } });
  });

  it('se outro chegou antes, ele some', async () => {
    const { desk, taken, look } = open();
    const spot = spotWith(true, true);
    const cycle = lootCycle(spot.id, T);
    look(spot, T);
    taken.set(spot.id, cycle);
    expect(await desk.ask({ kind: 'take', id: findId(MAP, spot.id, cycle), player: desk.me })).toBe(false);
    expect(desk.all.some(({ id }) => id === findId(MAP, spot.id, cycle))).toBe(false);
  });
});
