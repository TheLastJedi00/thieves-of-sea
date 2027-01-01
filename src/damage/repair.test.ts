import { describe, expect, it } from 'vitest';
import { SHIPS } from '../ships';
import type { Station } from '../player/targeting';
import { hullOf } from '../ships/damage-model';
import { shipModel } from '../ships/ship-model';
import { BALANCE, FALL_TIME } from './balance';
import { bail, intact, levelAt, sinksAt, strike, waterAt, type Blow, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';
import { bilgeLabel, handOf, isFilling, jobAt, jobOf, mendTogether, noticesOf, progressOf, sailRoom, stationsOf, type Job, type Mender } from './repair';

const T = 31_400_000;
const blow = (over: Partial<Blow>): Blow => ({ id: `b${JSON.stringify(over)}`, source: 'ball', t: T, holes: [], masts: [], yards: [], helm: false, side: 1, ...over });
const config = (id: string) => SHIPS.find((ship) => ship.id === id)!;
const at = (seat: number, job: Job): Mender => ({ seat, job });

/** Trabalha até acabar o serviço ou os `limit` segundos, com quem larga a tábua gasta pegando outra na hora. */
function work(damage: ShipDamage, hull: DamagedHull, menders: readonly Mender[], step: number, limit = 200): { damage: ShipDamage; time: number; spent: number[] } {
  const spent: number[] = [];
  const start = Math.max(damage.water.since, T);
  let before: readonly Mender[] = [];
  for (let k = 0; ; k++) {
    const t = start + k * step;
    const done = mendTogether(damage, hull, before, menders, t);
    ({ damage } = done);
    spent.push(...done.spent);
    before = menders.filter(({ job }) => jobAt(damage, targetOf(job), t));
    if (before.length === 0 || k * step > limit) return { damage, time: k * step, spent };
  }
}
const targetOf = (job: Job): Pick<Station, 'kind' | 'index'> => (job.kind === 'hole' ? { kind: 'hole', index: job.slot } : job.kind === 'helm' ? { kind: 'helm', index: 0 } : { kind: job.kind === 'stump' ? 'stump' : 'sail', index: job.mast });

describe.each(['sloop', 'brigantine', 'galleon'] as const)('consertos: %s', (id) => {
  const hull = hullOf(config(id));
  const { holeTime, mastPlanks, mastHits } = BALANCE[id];
  const HOLE = { kind: 'hole', slot: 0 } as const;

  it('cada serviço leva o tempo da tabela e gasta uma tábua', () => {
    const cases: [string, Partial<Blow>, Job, number][] = [
      ['furo', { holes: [0] }, HOLE, holeTime],
      ['mastro rachado', { masts: [0] }, { kind: 'mast', mast: 0 }, 6],
      ['verga', { yards: [0] }, { kind: 'yard', mast: 0 }, 6],
      ['timão', { helm: true }, { kind: 'helm' }, 6],
    ];
    for (const [name, hurt, job, time] of cases) {
      const broken = strike(intact(hull, T), blow(hurt), hull);
      expect(jobAt(broken, targetOf(job), T), name).toEqual(job);
      const done = work(broken, hull, [at(3, job)], 0.05);
      expect(done.time, name).toBeCloseTo(time, 1);
      expect(done.spent, name).toEqual([3]);
      expect(jobAt(done.damage, targetOf(job), T + 100), name).toBeNull();
      expect(done.damage.masts.map(({ hits, yard }) => [hits, yard]), name).toEqual(done.damage.masts.map(() => [0, false]));
      expect(done.damage.helm.broken, name).toBe(false);
    }
  });

  it('o mastro caído pede as tábuas da tabela, a 8 s cada uma; em dois, a metade', () => {
    const fallen = strike(intact(hull, T), blow({ masts: Array.from({ length: mastHits }, () => 0) }), hull);
    const job = { kind: 'stump', mast: 0 } as const;
    expect(jobAt(fallen, targetOf(job), T + FALL_TIME - 0.1)).toBeNull();
    const down = { ...fallen, water: { amount: 0, since: T + FALL_TIME } };
    expect(jobAt(down, targetOf(job), T + FALL_TIME)).toEqual(job);
    const alone = work(down, hull, [at(0, job)], 0.05);
    // Quem pregou só recomeça no quadro seguinte, com outra tábua.
    expect(Math.abs(alone.time - 8 * mastPlanks)).toBeLessThanOrEqual(0.05 * mastPlanks + 1e-6);
    expect(alone.spent).toHaveLength(mastPlanks);
    const two = work(down, hull, [at(0, job), at(1, job), at(2, job)], 0.05);
    expect(Math.abs(two.time - 4 * mastPlanks)).toBeLessThanOrEqual(0.05 * mastPlanks + 1e-6);
    expect(two.spent).toHaveLength(mastPlanks);
    expect(two.damage.masts[0]).toMatchObject({ hits: 0, fell: null, planks: 0, yard: false });
    expect(Math.abs(two.damage.masts[0].raisedAt! - down.water.since - two.time)).toBeLessThan(0.06);
  });

  it('o furo aceita uma pessoa: a segunda não apressa nem gasta', () => {
    const broken = strike(intact(hull, T), blow({ holes: [0] }), hull);
    const done = work(broken, hull, [at(1, HOLE), at(0, HOLE)], 0.05);
    expect([Math.round(done.time * 10) / 10, done.spent]).toEqual([holeTime, [1]]);
  });

  it('largar guarda o progresso, e a tábua só se gasta no fim', () => {
    const broken = strike(intact(hull, T), blow({ holes: [0] }), hull);
    const some = mendTogether(broken, hull, [], [at(0, HOLE)], T);
    const left = mendTogether(some.damage, hull, [at(0, HOLE)], [], T + 3);
    expect(left.spent).toEqual([]);
    expect(progressOf(left.damage, HOLE, T + 60)).toBeCloseTo(3 / holeTime);
    const again = mendTogether(left.damage, hull, [], [at(1, HOLE)], T + 60);
    const done = mendTogether(again.damage, hull, [at(1, HOLE)], [at(1, HOLE)], T + 60 + holeTime - 3);
    expect(done.spent).toEqual([1]);
    expect(done.damage.patched).toEqual([0]);
  });

  it('o resultado não depende da taxa de quadros, nem com serviços simultâneos', () => {
    const hurt = strike(strike(intact(hull, T), blow({ holes: [0, 1, 2] }), hull), blow({ masts: [0], helm: true }), hull);
    const crew = [at(0, { kind: 'hole', slot: 0 }), at(1, { kind: 'helm' }), at(2, { kind: 'mast', mast: 0 }), at(3, { kind: 'hole', slot: 1 })];
    const end = T + 30;
    const run = (step: number) => {
      let damage = hurt;
      let before: readonly Mender[] = [];
      const gone = new Set<number>();
      for (let t = T; t <= end + 1e-6; t += step) {
        const done = mendTogether(damage, hull, before, (before = crew.filter(({ seat }) => !gone.has(seat))), t);
        ({ damage } = done);
        done.spent.forEach((seat) => gone.add(seat));
      }
      return damage;
    };
    const [fine, rough] = [run(1 / 60), run(1.5)];
    expect(rough.patched).toEqual(fine.patched);
    expect(waterAt(rough, hull, end)).toBeCloseTo(waterAt(fine, hull, end), 3);
    expect(sinksAt(rough, hull)! - sinksAt(fine, hull)!).toBeCloseTo(0, 2);
  });

  it('quem sozinho prega um mastro com tábuas de sobra não segue sem outra na mão', () => {
    const down = { ...strike(intact(hull, T), blow({ masts: Array.from({ length: mastHits }, () => 0) }), hull), water: { amount: 0, since: T + 10 } };
    const job = { kind: 'stump', mast: 0 } as const;
    const first = mendTogether(down, hull, [], [at(0, job)], T + 10);
    const late = mendTogether(first.damage, hull, [at(0, job)], [at(0, job)], T + 60);
    expect(late.spent).toEqual([0]);
    expect(late.damage.masts[0]).toMatchObject({ planks: 1, mend: { value: 0, rate: 0 } });
  });

  it('navio no fundo não se conserta, e quem nada faz não muda nada', () => {
    const broken = strike(intact(hull, T), blow({ holes: [0] }), hull);
    expect(mendTogether(broken, hull, [], [], T + 5).damage).toBe(broken);
    expect(mendTogether(broken, hull, [], [at(0, { kind: 'helm' })], T + 5).damage).toBe(broken);
    const sunk = bail(broken, hull, -1000, T);
    expect(mendTogether(sunk, hull, [], [at(0, HOLE)], T + 1).damage).toBe(sunk);
    const started = mendTogether(broken, hull, [], [at(0, HOLE)], T).damage;
    expect(mendTogether(started, hull, [at(0, HOLE)], [at(0, HOLE)], T + 1).damage).toBe(started);
  });

  it('com o mastro rachado e a verga quebrada, primeiro o mastro', () => {
    const broken = strike(intact(hull, T), blow({ masts: [0], yards: [0] }), hull);
    const both = work(broken, hull, [at(0, { kind: 'mast', mast: 0 })], 0.05);
    expect(jobAt(both.damage, { kind: 'sail', index: 0 }, T + 50)).toEqual({ kind: 'yard', mast: 0 });
    expect(sailRoom(broken, T)[0]).toBe(0.5);
  });

  it('os postos mostram o que há a consertar, e os de um mastro caído não respondem', () => {
    const stations = shipModel(config(id)).data.stations;
    expect(stationsOf(stations, intact(hull, T), hull)).toEqual(stations);
    const hurt = strike(strike(intact(hull, T), blow({ holes: [1], helm: true }), hull), blow({ masts: Array.from({ length: mastHits }, () => 0) }), hull);
    const now = stationsOf(stations, hurt, hull);
    expect(now.find(({ kind }) => kind === 'hole')).toMatchObject({ index: 1, room: 'hold', broken: 'Furo no costado' });
    expect(now.find(({ kind }) => kind === 'helm')!.broken).toBe('Timão quebrado');
    expect(now.find(({ kind }) => kind === 'stump')).toMatchObject({ index: 0, broken: `Mastro caído · 0/${mastPlanks}` });
    expect(now.some(({ kind, index }) => kind === 'sail' && index === 0)).toBe(false);
    expect(now.filter(({ kind, idle }) => kind === 'brace' && idle).map(({ index }) => index)).toEqual([0, 1]);
    expect(sailRoom(hurt, T + 1)[0]).toBe(1);
    expect(sailRoom(hurt, T + FALL_TIME)[0]).toBe(0);
  });

  it('o que a mão publica diz o serviço', () => {
    const hurt = strike(strike(intact(hull, T), blow({ holes: [2], yards: [0], helm: true }), hull), blow({ masts: [0] }), hull);
    const jobs: Job[] = [{ kind: 'hole', slot: 2 }, { kind: 'mast', mast: 0 }, { kind: 'yard', mast: 0 }, { kind: 'helm' }];
    for (const job of jobs) expect(jobOf(hurt, handOf(job))).toEqual(job);
    const fallen = strike(hurt, blow({ masts: Array.from({ length: mastHits }, () => 0) }), hull);
    expect(jobOf(fallen, handOf({ kind: 'mast', mast: 0 }))).toEqual({ kind: 'stump', mast: 0 });
    expect(jobOf(hurt, { post: 'sail', index: 0, dir: 1 })).toBeNull();
    expect(jobOf(hurt, { post: 'yard', index: 9, dir: 1 })).toBeNull();
  });

  it('o indicador diz o nível e os furos, e some com o porão seco e inteiro', () => {
    const whole = intact(hull, T);
    expect(bilgeLabel(whole, hull, T)).toBeNull();
    const wet = bail(whole, hull, -hull.capacity * 0.324, T);
    expect(bilgeLabel(wet, hull, T)).toBe('Porão 32%');
    expect(bilgeLabel(bail(whole, hull, -0.01, T), hull, T)).toBe('Porão 1%');
    expect(bilgeLabel(strike(whole, blow({ holes: [0] }), hull), hull, T)).toBe('Porão 0% · 1 furo');
    expect(bilgeLabel(strike(wet, blow({ holes: [0, 1] }), hull), hull, T)).toBe('Porão 32% · 2 furos');
  });

  it('o porão enche uma vez por subida, e só com furo aberto', () => {
    const holed = strike(intact(hull, T), blow({ holes: [0, 1] }), hull);
    let filling = false;
    const said: number[] = [];
    for (let t = T; levelAt(holed, hull, t) < 0.6; t++) {
      const next = isFilling(filling, holed, hull, t);
      if (next && !filling) said.push(levelAt(holed, hull, t));
      filling = next;
    }
    expect(said).toHaveLength(1);
    expect(said[0]).toBeGreaterThanOrEqual(0.25);
    expect(said[0]).toBeLessThan(0.3);
    const at = (level: number) => bail(holed, hull, -level * hull.capacity, T);
    expect([isFilling(true, at(0.2), hull, T), isFilling(true, at(0.1), hull, T), isFilling(false, at(0.2), hull, T)]).toEqual([true, false, false]);
    expect(isFilling(false, bail(intact(hull, T), hull, -hull.capacity / 2, T), hull, T)).toBe(false);
  });

  it('avisa o que mudou, uma vez', () => {
    const whole = intact(hull, T);
    const port = hull.slots.findIndex(({ side }) => side === -1);
    const holed = strike(whole, blow({ holes: [port] }), hull);
    expect(noticesOf(null, holed, hull)).toEqual(['Furo a bombordo!']);
    expect(noticesOf(holed, holed, hull)).toEqual([]);
    expect(noticesOf(whole, strike(whole, blow({ holes: [0, port] }), hull), hull)).toEqual(['Furos nos dois bordos!']);
    const cracked = strike(whole, blow({ masts: [0] }), hull);
    expect(noticesOf(whole, cracked, hull)).toEqual(['Mastro rachado']);
    expect(noticesOf(cracked, strike(cracked, blow({ masts: [0, 0], t: T + 1 }), hull), hull)).toEqual(['Mastro caído']);
    expect(noticesOf(whole, strike(whole, blow({ yards: [0], helm: true }), hull), hull)).toEqual(['Verga quebrada', 'Timão quebrado']);
    expect(noticesOf(holed, work(holed, hull, [at(0, { kind: 'hole', slot: port })], 0.1).damage, hull)).toEqual([]);
  });
});
