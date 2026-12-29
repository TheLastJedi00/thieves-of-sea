import { describe, expect, it } from 'vitest';
import { ISLANDS, type Island } from '../world/islands';
import { LAND, landWith } from '../world/land';
import type { Sheet } from '../world/sheet';
import { RANGES } from './levels';
import { FORMS, IslandLoader, type Seen } from './loader';

const island = (id: string): Island => ISLANDS.find((one) => one.id === id)!;

/** Carga com o terreno de mentira: anota o que é montado, guardado e largado. */
function fakeLoader() {
  const kept = new Set<Island>();
  const built: string[] = [];
  const written: string[] = [];
  let hour = 0;
  const land = {
    *build(one: Island, nodes: Sheet['nodes']) {
      for (let row = 0; row < 4; row++) {
        hour += 0.5;
        yield;
      }
      built.push(`${one.id}:${nodes}`);
      return { island: one, nodes, spacing: (2 * 256) / (nodes - 1), x: one.x - 256, z: one.z - 256, heights: new Int16Array(nodes ** 2), soil: new Uint8Array(((nodes + 1) / 2) ** 2) };
    },
    keep: (sheet: Sheet) => void kept.add(sheet.island),
    drop: (one: Island) => void kept.delete(one),
  };
  const loader = new IslandLoader(ISLANDS, land, { put: (size, slot) => void written.push(`${size}:${slot}`) }, () => hour);
  return { loader, kept, built, written, time: () => hour };
}
const load = (loader: IslandLoader, x: number, z: number): void => {
  loader.look(x, z);
  while (loader.pending > 0) loader.run(2);
};
const slotsOf = (seen: readonly Seen[], size: number): number[] => seen.flatMap(({ forms }) => forms[size]?.slot ?? []);

describe('carga das ilhas', () => {
  it('cabem na memória em todo ponto do mapa: 5 folhas, 24 e 48 formas distantes', () => {
    const { loader } = fakeLoader();
    const most = [0, 0, 0];
    for (let x = -5000; x <= 5000; x += 125) {
      for (let z = -5000; z <= 5000; z += 125) {
        const away = ISLANDS.map((one) => ({ one, away: Math.hypot(x - one.x, z - one.z) - one.radius }));
        const seen = away.filter((a) => a.away < Math.min(1000 + 70 * a.one.height, 5000));
        [away.filter((a) => a.away < RANGES.sheet), seen.filter((a) => a.away < RANGES.second), seen].forEach(({ length }, size) => (most[size] = Math.max(most[size], length)));
      }
    }
    console.info(`Ilhas em volta de um ponto, no pior caso: ${most.join(', ')}`);
    most.forEach((count, size) => expect(count).toBeLessThanOrEqual(FORMS[size].slots));
    // Num lugar cheio, toda ilha que se pode ver tem uma forma.
    load(loader, -2600, 2600);
    for (const { away, island: one, forms } of loader.seen) if (away < Math.min(1000 + 70 * one.height, 5000)) expect(forms[2]?.ground, one.name).toBeTruthy();
  });

  it('ir e voltar 50 vezes não aumenta a memória nem deixa folha para trás', () => {
    const { loader, kept, written } = fakeLoader();
    const here = island('papagaio-rei');
    const there = island('mata-do-tamarindo');
    // A primeira volta já conta as formas que esperam um pouco para sair.
    for (const { x, z } of [here, there, here]) load(loader, x, z);
    const before = FORMS.map((_, size) => loader.held(size));
    const uploads = written.length;
    for (let i = 0; i < 50; i++) {
      load(loader, there.x, there.z);
      load(loader, here.x, here.z);
      expect(FORMS.map((_, size) => loader.held(size))).toEqual(before);
    }
    expect(written.length).toBeGreaterThan(uploads);
    for (const size of [0, 1, 2]) {
      const slots = slotsOf(loader.seen, size);
      expect(new Set(slots).size).toBe(slots.length);
      expect(Math.max(...slots)).toBeLessThan(FORMS[size].slots);
    }
    expect([...kept].sort()).toEqual(loader.seen.filter(({ forms }) => forms[0]).map((seen) => seen.island).sort());
  });

  it('a folha entra a 600 m e só sai a 700 m, e desistir no meio não deixa nada', () => {
    const { loader, kept, built } = fakeLoader();
    const one = island('papagaio-rei');
    const at = (away: number): void => loader.look(one.x + one.radius + away, one.z);
    const own = loader.seen.find((seen) => seen.island === one)!;
    at(610);
    expect(own.forms[0]).toBeNull();
    at(590);
    expect(own.forms[0]).not.toBeNull();
    expect(own.forms[0]!.ground).toBeNull();
    at(710);
    while (loader.pending > 0) loader.run(2);
    expect(own.forms[0]).toBeNull();
    expect(built).not.toContain('papagaio-rei:257');
    expect(kept.has(one)).toBe(false);
    at(590);
    while (loader.pending > 0) loader.run(2);
    at(690);
    expect(own.forms[0]!.ground).toBeTruthy();
    at(710);
    expect(kept.has(one)).toBe(false);
  });

  it('gasta por quadro só o tempo dado, e na chegada monta de uma vez só a ilha mais próxima', () => {
    const { loader, built, time } = fakeLoader();
    const one = island('papagaio-rei');
    loader.look(one.x, one.z);
    const start = time();
    loader.run(2);
    expect(time() - start).toBeLessThanOrEqual(2);
    loader.settle();
    expect(built).toEqual(expect.arrayContaining(['papagaio-rei:257', 'papagaio-rei:33', 'papagaio-rei:17']));
    expect(loader.pending).toBeGreaterThan(10);
  });

  it('com o relevo do jogo, a folha guardada responde o mesmo que a conta direta', () => {
    const one = island('porto-palmeira');
    const loader = new IslandLoader([one], LAND, { put: () => undefined }, () => 0);
    loader.look(one.x, one.z);
    loader.settle();
    const fresh = landWith([one]);
    for (let i = 0; i < 200; i++) {
      const [x, z] = [one.x + ((i * 37.7) % 340) - 170, one.z + ((i * 91.3) % 340) - 170];
      expect(LAND.terrainAt(x, z)).toBeCloseTo(fresh.terrainAt(x, z), 9);
    }
    loader.look(5000, 5000);
    expect(loader.held(0)).toBe(0);
  });
});
